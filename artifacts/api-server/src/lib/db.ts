import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DATA_DIR = process.env["BEACON_DATA_DIR"] ?? path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "beacon.db");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  _db = new Database(DB_PATH);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  initSchema(_db);
  return _db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      api_key_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      heartbeat_interval_seconds INTEGER NOT NULL DEFAULT 30,
      grace_period_seconds INTEGER NOT NULL DEFAULT 15,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      registered_at TEXT NOT NULL,
      last_heartbeat_at TEXT,
      total_heartbeats INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'alive',
      death_certificate_id TEXT,
      webhook_url TEXT
    );

    CREATE TABLE IF NOT EXISTS heartbeats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL REFERENCES agents(id),
      received_at TEXT NOT NULL,
      status_note TEXT,
      metrics_json TEXT
    );

    CREATE TABLE IF NOT EXISTS death_certificates (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id),
      body_json TEXT NOT NULL,
      signature TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      certificate_id TEXT
    );

    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL,
      webhook_url TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      http_status INTEGER NOT NULL DEFAULT 0,
      success INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      delivered_at TEXT NOT NULL
    );
  `);

  // Migrate existing databases — add webhook_url column if missing
  const cols = (db.prepare("PRAGMA table_info(agents)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes("webhook_url")) {
    db.exec("ALTER TABLE agents ADD COLUMN webhook_url TEXT");
  }
}
