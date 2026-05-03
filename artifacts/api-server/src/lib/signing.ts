import crypto from "crypto";
import path from "path";
import fs from "fs";

const DATA_DIR = process.env["BEACON_DATA_DIR"] ?? path.join(process.cwd(), "data");
const KEYS_DIR = path.join(DATA_DIR, "keys");
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, "server.pem");
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, "server.pub");

let _privateKey: crypto.KeyObject | null = null;
let _publicKeyB64: string | null = null;

export function initKeys(): void {
  fs.mkdirSync(KEYS_DIR, { recursive: true });

  if (fs.existsSync(PRIVATE_KEY_PATH)) {
    const pem = fs.readFileSync(PRIVATE_KEY_PATH, "utf8");
    _privateKey = crypto.createPrivateKey(pem);
  } else {
    const { privateKey } = crypto.generateKeyPairSync("ed25519");
    _privateKey = privateKey;
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    fs.writeFileSync(PRIVATE_KEY_PATH, pem, { mode: 0o600 });
  }

  const pubKey = crypto.createPublicKey(_privateKey);
  const pub = pubKey.export({ type: "spki", format: "der" }) as Buffer;
  // Ed25519 SPKI DER has a 12-byte header; raw key is the last 32 bytes
  const rawPub = pub.subarray(pub.length - 32);
  _publicKeyB64 = rawPub.toString("base64");
  fs.writeFileSync(PUBLIC_KEY_PATH, _publicKeyB64, "utf8");
}

export function getPublicKeyB64(): string {
  if (!_publicKeyB64) throw new Error("Keys not initialized");
  return _publicKeyB64;
}

// Deep canonicalizer: recursively sort object keys at every level so
// signatures match cross-implementation (Python `json.dumps(sort_keys=True)`,
// Go canonicaljson, etc.). Arrays preserve order; primitives pass through.
function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort()) {
    sorted[k] = canonicalize(obj[k]);
  }
  return sorted;
}

export function canonicalJson(body: Record<string, unknown>): Buffer {
  return Buffer.from(JSON.stringify(canonicalize(body)));
}

function sortedJson(obj: Record<string, unknown>): string {
  return JSON.stringify(canonicalize(obj));
}

export function signBody(body: Record<string, unknown>): string {
  if (!_privateKey) throw new Error("Keys not initialized");
  const data = Buffer.from(sortedJson(body));
  const sig = crypto.sign(null, data, _privateKey);
  return sig.toString("base64");
}

export function verifyBody(body: Record<string, unknown>, signatureB64: string): boolean {
  if (!_privateKey) throw new Error("Keys not initialized");
  try {
    const pubKey = crypto.createPublicKey(_privateKey);
    const data = Buffer.from(sortedJson(body));
    const sig = Buffer.from(signatureB64, "base64");
    return crypto.verify(null, data, pubKey, sig);
  } catch {
    return false;
  }
}
