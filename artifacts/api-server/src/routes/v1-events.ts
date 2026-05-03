import { Router, Request, Response } from "express";
import { getDb } from "../lib/db";

export const eventsRouter = Router();

interface EventRow {
  id: number;
  type: string;
  agent_id: string;
  agent_name: string;
  timestamp: string;
  certificate_id: string | null;
}

// GET /v1/events/recent
eventsRouter.get("/recent", (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query["limit"] ?? 20), 100);
  const db = getDb();
  const events = db
    .prepare(`SELECT * FROM events ORDER BY timestamp DESC LIMIT ?`)
    .all(limit) as EventRow[];

  res.json({
    events: events.map((e) => ({
      type: e.type,
      agent_id: e.agent_id,
      agent_name: e.agent_name,
      timestamp: e.timestamp,
      certificate_id: e.certificate_id ?? undefined,
    })),
  });
});
