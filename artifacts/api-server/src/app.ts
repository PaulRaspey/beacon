import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { getDb } from "./lib/db";
import { initKeys } from "./lib/signing";
import { startReaper } from "./lib/reaper";

// Initialize everything on startup
function bootstrap(): void {
  getDb(); // creates tables
  initKeys(); // loads or generates Ed25519 keypair
  const issuer = process.env["BEACON_ISSUER"] ?? "beacon.localhost";
  startReaper(issuer);
  logger.info("Beacon bootstrap complete");
}

bootstrap();

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);
app.use("/v1", router);

export default app;
