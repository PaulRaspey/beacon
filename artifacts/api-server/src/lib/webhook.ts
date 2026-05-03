import crypto from "crypto";
import { logger } from "./logger";
import { getDb } from "./db";
import { getPublicKeyB64 } from "./signing";

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 1000;
const TIMEOUT_MS = 10_000;

export interface WebhookPayload {
  event: "agent.death";
  certificate: Record<string, unknown>;
  server_public_key: string;
}

function signPayload(body: string): string {
  // HMAC-SHA256 over the raw JSON body using the server's public key as the secret
  // (simple, stateless, verifiable by anyone with the public key)
  const secret = getPublicKeyB64();
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

async function attemptDelivery(url: string, body: string, sig: string): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Beacon-Signature": `sha256=${sig}`,
        "X-Beacon-Event": "agent.death",
        "User-Agent": "Beacon/0.1",
      },
      body,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return { ok: res.ok, status: res.status };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: msg };
  }
}

export async function fireWebhook(
  agentId: string,
  webhookUrl: string,
  certificate: Record<string, unknown>,
): Promise<void> {
  const payload: WebhookPayload = {
    event: "agent.death",
    certificate,
    server_public_key: getPublicKeyB64(),
  };
  const body = JSON.stringify(payload);
  const sig = signPayload(body);

  const db = getDb();

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      const backoff = BASE_BACKOFF_MS * Math.pow(2, attempt - 2);
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }

    const result = await attemptDelivery(webhookUrl, body, sig);

    db.prepare(
      `INSERT INTO webhook_deliveries
         (agent_id, webhook_url, attempt, http_status, success, error, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      agentId,
      webhookUrl,
      attempt,
      result.status,
      result.ok ? 1 : 0,
      result.error ?? null,
      new Date().toISOString(),
    );

    if (result.ok) {
      logger.info({ agentId, webhookUrl, attempt }, "Webhook delivered");
      return;
    }

    logger.warn({ agentId, webhookUrl, attempt, status: result.status, error: result.error }, "Webhook delivery failed");
  }

  logger.error({ agentId, webhookUrl }, "Webhook exhausted all retry attempts");
}
