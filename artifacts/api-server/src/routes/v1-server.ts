import { Router, Request, Response } from "express";
import { getDb } from "../lib/db";
import { getPublicKeyB64 } from "../lib/signing";

export const serverRouter = Router();

const _startTime = Date.now();

// GET /v1/server/public-key
serverRouter.get("/public-key", (_req: Request, res: Response) => {
  res.json({ public_key: getPublicKeyB64() });
});

// GET /v1/health
export const healthRouter = Router();

healthRouter.get("/", (_req: Request, res: Response) => {
  const db = getDb();
  const uptime = Math.round((Date.now() - _startTime) / 1000);
  const total = (db.prepare("SELECT COUNT(*) as cnt FROM agents").get() as { cnt: number }).cnt;
  const alive = (db.prepare("SELECT COUNT(*) as cnt FROM agents WHERE status = 'alive'").get() as { cnt: number }).cnt;
  const degraded = (db.prepare("SELECT COUNT(*) as cnt FROM agents WHERE status = 'degraded'").get() as { cnt: number }).cnt;
  const dead = (db.prepare("SELECT COUNT(*) as cnt FROM agents WHERE status = 'dead'").get() as { cnt: number }).cnt;
  const certs = (db.prepare("SELECT COUNT(*) as cnt FROM death_certificates").get() as { cnt: number }).cnt;

  res.json({
    status: "ok",
    uptime_seconds: uptime,
    agents_total: total,
    alive_count: alive,
    degraded_count: degraded,
    dead_count: dead,
    certificates_issued: certs,
    timestamp: new Date().toISOString(),
  });
});
