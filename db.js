import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export function openDb(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS patches (
      id TEXT PRIMARY KEY,
      origin TEXT NOT NULL,
      kind TEXT NOT NULL,
      description TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      css TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      installs INTEGER NOT NULL DEFAULT 0,
      reports INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS patches_origin ON patches(origin);
    CREATE TABLE IF NOT EXISTS reports (patch_id TEXT NOT NULL, ip TEXT NOT NULL, PRIMARY KEY (patch_id, ip));
    CREATE TABLE IF NOT EXISTS installs (patch_id TEXT NOT NULL, ip TEXT NOT NULL, PRIMARY KEY (patch_id, ip));
  `);
  return db;
}
