import { Router, type IRouter } from "express";
import healthRouter from "./health";
import { agentsRouter } from "./v1-agents";
import { certificatesRouter } from "./v1-certificates";
import { serverRouter, healthRouter as beaconHealthRouter } from "./v1-server";
import { eventsRouter } from "./v1-events";

const router: IRouter = Router();

// Legacy health check (kept for backward compat)
router.use(healthRouter);

// Beacon API routes (mounted without /v1 prefix — the app adds it)
router.use("/agents", agentsRouter);
router.use("/certificates", certificatesRouter);
router.use("/server", serverRouter);
router.use("/health", beaconHealthRouter);
router.use("/events", eventsRouter);

export default router;
