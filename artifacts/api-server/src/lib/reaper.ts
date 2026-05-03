import { logger } from "./logger";
import { getDb } from "./db";
import { newCertId } from "./ids";
import { signBody, getPublicKeyB64 } from "./signing";
import { fireWebhook } from "./webhook";

let _reaperTimer: ReturnType<typeof setInterval> | null = null;
let _issuer = "beacon.localhost";

interface AgentRow {
  id: string;
  name: string;
  status: string;
  registered_at: string;
  last_heartbeat_at: string | null;
  heartbeat_interval_seconds: number;
  grace_period_seconds: number;
  total_heartbeats: number;
  death_certificate_id: string | null;
  webhook_url: string | null;
}

function computeStatus(agent: AgentRow, nowMs: number): "alive" | "degraded" | "dead" {
  const refTime = agent.last_heartbeat_at
    ? new Date(agent.last_heartbeat_at).getTime()
    : new Date(agent.registered_at).getTime();
  const secondsSince = (nowMs - refTime) / 1000;
  const interval = agent.heartbeat_interval_seconds;
  const grace = agent.grace_period_seconds;

  if (secondsSince < interval) return "alive";
  if (secondsSince < interval + grace) return "degraded";
  return "dead";
}

function runReaper(): void {
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  const agents = db
    .prepare("SELECT * FROM agents WHERE status != 'dead'")
    .all() as AgentRow[];

  for (const agent of agents) {
    const newStatus = computeStatus(agent, nowMs);

    if (newStatus === "dead" && agent.status !== "dead") {
      // Issue death certificate
      const certId = newCertId();
      const regTime = new Date(agent.registered_at).getTime();
      const lifetimeSecs = Math.round((nowMs - regTime) / 1000);

      const body: Record<string, unknown> = {
        certificate_id: certId,
        agent_id: agent.id,
        agent_name: agent.name,
        time_of_registration: agent.registered_at,
        time_of_death: nowIso,
        lifetime_seconds: lifetimeSecs,
        total_heartbeats: agent.total_heartbeats,
        last_heartbeat: agent.last_heartbeat_at,
        issuer: _issuer,
        issuer_public_key: getPublicKeyB64(),
        spec_version: "uahp-beacon-v0.1",
      };

      const bodyJson = JSON.stringify(body, Object.keys(body).sort());
      const signature = signBody(body);

      db.prepare(
        `INSERT INTO death_certificates (id, agent_id, body_json, signature, issued_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(certId, agent.id, bodyJson, signature, nowIso);

      db.prepare(
        `UPDATE agents SET status = 'dead', death_certificate_id = ? WHERE id = ?`
      ).run(certId, agent.id);

      db.prepare(
        `INSERT INTO events (type, agent_id, agent_name, timestamp, certificate_id)
         VALUES ('death', ?, ?, ?, ?)`
      ).run(agent.id, agent.name, nowIso, certId);

      logger.info({ agentId: agent.id, certId }, "Agent declared dead");

      // Fire webhook asynchronously — don't block the reaper loop
      if (agent.webhook_url) {
        fireWebhook(agent.id, agent.webhook_url, { ...body, signature }).catch((err: unknown) => {
          logger.error({ err, agentId: agent.id }, "Unexpected webhook error");
        });
      }
    } else if (newStatus !== agent.status) {
      db.prepare("UPDATE agents SET status = ? WHERE id = ?").run(newStatus, agent.id);
      logger.info({ agentId: agent.id, from: agent.status, to: newStatus }, "Agent status changed");
    }
  }
}

export function startReaper(issuer: string): void {
  _issuer = issuer;
  _reaperTimer = setInterval(() => {
    try {
      runReaper();
    } catch (err) {
      logger.error({ err }, "Reaper error");
    }
  }, 5000);
  logger.info("Beacon reaper started");
}

export function stopReaper(): void {
  if (_reaperTimer) {
    clearInterval(_reaperTimer);
    _reaperTimer = null;
  }
}
