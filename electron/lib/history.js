"use strict";
// Transcript history in a local SQLite file (Node's built-in driver, no native module).
// Deleted rows are overwritten on disk (secure_delete), and old rows expire by retention.

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DAY_MS = 24 * 60 * 60 * 1000;

class HistoryStore {
  constructor(directory) {
    this.file = path.join(directory, "history.sqlite3");
    this.db = new DatabaseSync(this.file);
    fs.chmodSync(this.file, 0o600);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS transcripts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at INTEGER NOT NULL,
        text TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        engine TEXT NOT NULL,
        cleaned INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS transcripts_created_at ON transcripts (created_at DESC);
    `);
  }

  add({ text, rawText, durationMs, engine, cleaned }) {
    const result = this.db
      .prepare("INSERT INTO transcripts (created_at, text, raw_text, duration_ms, engine, cleaned) VALUES (?, ?, ?, ?, ?, ?)")
      .run(Date.now(), text, rawText, Math.round(durationMs || 0), engine, cleaned ? 1 : 0);
    return Number(result.lastInsertRowid);
  }

  list({ query = "", limit = 200 } = {}) {
    const capped = Math.min(Math.max(1, Number(limit) || 200), 1000);
    const rows = query
      ? this.db
          .prepare("SELECT * FROM transcripts WHERE text LIKE ? ESCAPE '\\' ORDER BY created_at DESC, id DESC LIMIT ?")
          .all(`%${String(query).replace(/[\\%_]/g, (c) => `\\${c}`)}%`, capped)
      : this.db.prepare("SELECT * FROM transcripts ORDER BY created_at DESC, id DESC LIMIT ?").all(capped);
    return rows.map(toTranscript);
  }

  latest() {
    const row = this.db.prepare("SELECT * FROM transcripts ORDER BY created_at DESC, id DESC LIMIT 1").get();
    return row ? toTranscript(row) : null;
  }

  stats() {
    const row = this.db
      .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(duration_ms), 0) AS ms, COALESCE(SUM(LENGTH(text) - LENGTH(REPLACE(text, ' ', '')) + 1), 0) AS words FROM transcripts")
      .get();
    return { count: Number(row.count), durationMs: Number(row.ms), words: Number(row.words) };
  }

  remove(id) {
    this.db.prepare("DELETE FROM transcripts WHERE id = ?").run(Number(id));
  }

  clear() {
    this.db.exec("DELETE FROM transcripts; PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
  }

  prune(retentionDays) {
    if (!retentionDays) return 0;
    const result = this.db.prepare("DELETE FROM transcripts WHERE created_at < ?").run(Date.now() - retentionDays * DAY_MS);
    return Number(result.changes);
  }

  close() {
    this.db.close();
  }
}

function toTranscript(row) {
  return {
    id: Number(row.id),
    createdAt: Number(row.created_at),
    text: row.text,
    rawText: row.raw_text,
    durationMs: Number(row.duration_ms),
    engine: row.engine,
    cleaned: Boolean(row.cleaned),
  };
}

module.exports = { HistoryStore };
