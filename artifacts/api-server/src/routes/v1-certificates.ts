import { Router, Request, Response } from "express";
import { getDb } from "../lib/db";
import { verifyBody } from "../lib/signing";

export const certificatesRouter = Router();

interface CertRow {
  id: string;
  agent_id: string;
  body_json: string;
  signature: string;
  issued_at: string;
}

// GET /v1/certificates/:certId
certificatesRouter.get("/:certId", (req: Request, res: Response) => {
  const { certId } = req.params;
  const db = getDb();
  const cert = db.prepare("SELECT * FROM death_certificates WHERE id = ?").get(certId) as CertRow | undefined;
  if (!cert) {
    res.status(404).json({ error: "not_found", message: "Certificate not found" });
    return;
  }
  const body = JSON.parse(cert.body_json) as Record<string, unknown>;
  res.json({ ...body, signature: cert.signature });
});

// POST /v1/certificates/:certId/verify
certificatesRouter.post("/:certId/verify", (req: Request, res: Response) => {
  const { certId } = req.params;
  const db = getDb();
  const cert = db.prepare("SELECT * FROM death_certificates WHERE id = ?").get(certId) as CertRow | undefined;
  if (!cert) {
    res.status(404).json({ error: "not_found", message: "Certificate not found" });
    return;
  }
  const body = JSON.parse(cert.body_json) as Record<string, unknown>;
  const valid = verifyBody(body, cert.signature);
  res.json({
    valid,
    reason: valid ? "Signature verified successfully against Beacon's Ed25519 public key" : "Signature verification failed",
  });
});
