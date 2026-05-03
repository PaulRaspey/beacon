import { Router, Request, Response } from "express";
import { getDb } from "../lib/db";
import { hashApiKey, newAgentId, newApiKey } from "../lib/ids";
import { logger } from "../lib/logger";

export const agentsRouter = Router();

function computeStatus(
  lastHeartbeatAt: string | null,
  registeredAt: string,
  intervalSecs: number,
  graceSecs: number,
): "alive" | "degraded" | "dead" {
  const refTime = lastHeartbeatAt
    ? new Date(lastHeartbeatAt).getTime()
    : new Date(registeredAt).getTime();
  const secondsSince = (Date.now() - refTime) / 1000;
  if (secondsSince < intervalSecs) return "alive";
  if (secondsSince < intervalSecs + graceSecs) return "degraded";
  return "dead";
}

interface AgentRow {
  id: string;
  name: string;
  description: string | null;
  heartbeat_interval_seconds: number;
  grace_period_seconds: number;
  metadata_json: string;
  registered_at: string;
  last_heartbeat_at: string | null;
  total_heartbeats: number;
  status: string;
  death_certificate_id: string | null;
  webhook_url: string | null;
}

function agentResponse(agent: AgentRow): object {
  const liveStatus = computeStatus(
    agent.last_heartbeat_at,
    agent.registered_at,
    agent.heartbeat_interval_seconds,
    agent.grace_period_seconds,
  );
  const refTime = agent.last_heartbeat_at
    ? new Date(agent.last_heartbeat_at).getTime()
    : new Date(agent.registered_at).getTime();
  const secondsSince = (Date.now() - refTime) / 1000;

  return {
    agent_id: agent.id,
    name: agent.name,
    description: agent.description,
    status: agent.status === "dead" ? "dead" : liveStatus,
    last_heartbeat: agent.last_heartbeat_at,
    seconds_since_last: Math.round(secondsSince * 10) / 10,
    heartbeat_interval_seconds: agent.heartbeat_interval_seconds,
    grace_period_seconds: agent.grace_period_seconds,
    registered_at: agent.registered_at,
    total_heartbeats: agent.total_heartbeats,
    death_certificate_url: agent.death_certificate_id
      ? `/v1/certificates/${agent.death_certificate_id}`
      : null,
    webhook_url: agent.webhook_url ?? null,
    metadata: JSON.parse(agent.metadata_json),
  };
}

// POST /v1/agents/register
agentsRouter.post("/register", (req: Request, res: Response) => {
  const {
    name,
    description,
    heartbeat_interval_seconds = 30,
    grace_period_seconds = 15,
    metadata = {},
    webhook_url,
  } = req.body as {
    name?: string;
    description?: string;
    heartbeat_interval_seconds?: number;
    grace_period_seconds?: number;
    metadata?: Record<string, unknown>;
    webhook_url?: string | null;
  };

  if (!name || typeof name !== "string" || name.trim() === "") {
    res.status(400).json({ error: "validation_error", message: "name is required" });
    return;
  }

  if (webhook_url && typeof webhook_url === "string") {
    try {
      const u = new URL(webhook_url);
      if (u.protocol !== "https:" && u.protocol !== "http:") {
        res.status(400).json({ error: "validation_error", message: "webhook_url must be http or https" });
        return;
      }
    } catch {
      res.status(400).json({ error: "validation_error", message: "webhook_url must be a valid URL" });
      return;
    }
  }

  const db = getDb();
  const agentId = newAgentId();
  const apiKey = newApiKey();
  const keyHash = hashApiKey(apiKey);
  const now = new Date().toISOString();
  const safeWebhook = webhook_url && typeof webhook_url === "string" ? webhook_url : null;

  db.prepare(
    `INSERT INTO agents (id, api_key_hash, name, description, heartbeat_interval_seconds, grace_period_seconds, metadata_json, registered_at, status, total_heartbeats, webhook_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'alive', 0, ?)`
  ).run(agentId, keyHash, name.trim(), description ?? null, heartbeat_interval_seconds, grace_period_seconds, JSON.stringify(metadata), now, safeWebhook);

  db.prepare(
    `INSERT INTO events (type, agent_id, agent_name, timestamp) VALUES ('registered', ?, ?, ?)`
  ).run(agentId, name.trim(), now);

  req.log.info({ agentId, hasWebhook: !!safeWebhook }, "Agent registered");
  res.json({ agent_id: agentId, api_key: apiKey, registered_at: now, status: "alive" });
});

// POST /v1/agents/:agentId/heartbeat
agentsRouter.post("/:agentId/heartbeat", (req: Request, res: Response) => {
  const { agentId } = req.params;
  const auth = req.headers["authorization"] ?? "";
  if (!auth.startsWith("Bearer ")) {
    res.status(401).json({ error: "unauthorized", message: "Missing Bearer token" });
    return;
  }
  const providedKey = auth.slice(7);

  const db = getDb();
  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as AgentRow | undefined;

  if (!agent) {
    res.status(404).json({ error: "not_found", message: "Agent not found" });
    return;
  }
  if (agent.api_key_hash !== hashApiKey(providedKey)) {
    res.status(401).json({ error: "unauthorized", message: "Invalid API key" });
    return;
  }
  if (agent.status === "dead") {
    res.status(409).json({ error: "conflict", message: "Agent is dead — heartbeats no longer accepted" });
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const { status_note, metrics } = req.body as { status_note?: string; metrics?: Record<string, unknown> };

  db.prepare(
    `UPDATE agents SET last_heartbeat_at = ?, total_heartbeats = total_heartbeats + 1, status = 'alive' WHERE id = ?`
  ).run(nowIso, agentId);

  db.prepare(
    `INSERT INTO heartbeats (agent_id, received_at, status_note, metrics_json) VALUES (?, ?, ?, ?)`
  ).run(agentId, nowIso, status_note ?? null, metrics ? JSON.stringify(metrics) : null);

  db.prepare(
    `INSERT INTO events (type, agent_id, agent_name, timestamp) VALUES ('heartbeat', ?, ?, ?)`
  ).run(agentId, agent.name, nowIso);

  const nextExpected = new Date(now.getTime() + agent.heartbeat_interval_seconds * 1000).toISOString();
  res.json({ received_at: nowIso, next_expected_by: nextExpected });
});

// GET /v1/agents/:agentId/status
agentsRouter.get("/:agentId/status", (req: Request, res: Response) => {
  const { agentId } = req.params;
  const db = getDb();
  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as AgentRow | undefined;
  if (!agent) {
    res.status(404).json({ error: "not_found", message: "Agent not found" });
    return;
  }
  res.json(agentResponse(agent));
});

// GET /v1/agents/:agentId/heartbeats
agentsRouter.get("/:agentId/heartbeats", (req: Request, res: Response) => {
  const { agentId } = req.params;
  const limit = Math.min(Number(req.query["limit"] ?? 100), 500);
  const db = getDb();
  const agent = db.prepare("SELECT id FROM agents WHERE id = ?").get(agentId);
  if (!agent) {
    res.status(404).json({ error: "not_found", message: "Agent not found" });
    return;
  }
  const heartbeats = db.prepare(
    `SELECT id, agent_id, received_at, status_note, metrics_json FROM heartbeats WHERE agent_id = ? ORDER BY received_at DESC LIMIT ?`
  ).all(agentId, limit) as Array<{ id: number; agent_id: string; received_at: string; status_note: string | null; metrics_json: string | null }>;
  const total = (db.prepare("SELECT COUNT(*) as cnt FROM heartbeats WHERE agent_id = ?").get(agentId) as { cnt: number }).cnt;
  res.json({
    heartbeats: heartbeats.map((h) => ({
      id: h.id,
      agent_id: h.agent_id,
      received_at: h.received_at,
      status_note: h.status_note,
      metrics: h.metrics_json ? JSON.parse(h.metrics_json) : null,
    })),
    total,
  });
});

// PATCH /v1/agents/:agentId
agentsRouter.patch("/:agentId", (req: Request, res: Response) => {
  const { agentId } = req.params;
  const db = getDb();
  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as AgentRow | undefined;
  if (!agent) {
    res.status(404).json({ error: "not_found", message: "Agent not found" });
    return;
  }

  const body = req.body as { webhook_url?: string | null };
  const fields: Record<string, unknown> = {};

  if ("webhook_url" in body) {
    const wh = body.webhook_url;
    if (wh === null || wh === "") {
      fields["webhook_url"] = null;
    } else if (typeof wh === "string") {
      try {
        const u = new URL(wh);
        if (u.protocol !== "https:" && u.protocol !== "http:") {
          res.status(400).json({ error: "validation_error", message: "webhook_url must be http or https" });
          return;
        }
        fields["webhook_url"] = wh;
      } catch {
        res.status(400).json({ error: "validation_error", message: "webhook_url must be a valid URL" });
        return;
      }
    }
  }

  if (Object.keys(fields).length === 0) {
    res.json(agentResponse(agent));
    return;
  }

  const setClauses = Object.keys(fields).map((k) => `${k} = ?`).join(", ");
  db.prepare(`UPDATE agents SET ${setClauses} WHERE id = ?`).run(...Object.values(fields), agentId);
  req.log.info({ agentId, fields }, "Agent updated");

  const updated = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as AgentRow;
  res.json(agentResponse(updated));
});

// GET /v1/agents/:agentId/webhook-deliveries
agentsRouter.get("/:agentId/webhook-deliveries", (req: Request, res: Response) => {
  const { agentId } = req.params;
  const limit = Math.min(Number(req.query["limit"] ?? 20), 100);
  const db = getDb();
  const agent = db.prepare("SELECT id FROM agents WHERE id = ?").get(agentId);
  if (!agent) {
    res.status(404).json({ error: "not_found", message: "Agent not found" });
    return;
  }
  const deliveries = db.prepare(
    `SELECT id, agent_id, webhook_url, attempt, http_status, success, error, delivered_at
     FROM webhook_deliveries WHERE agent_id = ? ORDER BY delivered_at DESC LIMIT ?`
  ).all(agentId, limit) as Array<{
    id: number; agent_id: string; webhook_url: string;
    attempt: number; http_status: number; success: number;
    error: string | null; delivered_at: string;
  }>;
  res.json({
    deliveries: deliveries.map((d) => ({
      id: d.id,
      webhook_url: d.webhook_url,
      attempt: d.attempt,
      http_status: d.http_status,
      success: d.success === 1,
      error: d.error,
      delivered_at: d.delivered_at,
    })),
  });
});

// GET /v1/agents
agentsRouter.get("/", (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query["limit"] ?? 50), 200);
  const offset = Number(req.query["offset"] ?? 0);
  const db = getDb();
  const total = (db.prepare("SELECT COUNT(*) as cnt FROM agents").get() as { cnt: number }).cnt;
  const agents = db.prepare(`SELECT * FROM agents ORDER BY registered_at DESC LIMIT ? OFFSET ?`).all(limit, offset) as AgentRow[];
  res.json({ agents: agents.map(agentResponse), total, limit, offset });
});
