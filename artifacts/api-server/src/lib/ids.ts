import crypto from "crypto";

export function newAgentId(): string {
  return "agt_" + crypto.randomBytes(8).toString("hex");
}

export function newCertId(): string {
  return "cert_" + crypto.randomBytes(8).toString("hex");
}

export function newApiKey(): string {
  return "bk_" + crypto.randomBytes(24).toString("base64url");
}

export function hashApiKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex");
}
