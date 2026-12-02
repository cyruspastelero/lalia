"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { HistoryStore } = require("../electron/lib/history");

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lalia-history-"));
  return { dir, history: new HistoryStore(dir) };
}

test("saves and lists newest first, owner-only on disk", () => {
  const { dir, history } = store();
  history.add({ text: "first", rawText: "first", durationMs: 1000, engine: "local", cleaned: false });
  history.add({ text: "second", rawText: "second", durationMs: 1500, engine: "local", cleaned: true });
  assert.deepEqual(history.list().map((item) => item.text), ["second", "first"]);
  assert.equal(history.latest().cleaned, true);
  assert.equal(fs.statSync(path.join(dir, "history.sqlite3")).mode & 0o777, 0o600);
  history.close();
});

test("search treats % and _ literally", () => {
  const { history } = store();
  history.add({ text: "100% done", rawText: "", durationMs: 0, engine: "local" });
  history.add({ text: "100 percent", rawText: "", durationMs: 0, engine: "local" });
  history.add({ text: "a_b", rawText: "", durationMs: 0, engine: "local" });
  assert.deepEqual(history.list({ query: "100%" }).map((item) => item.text), ["100% done"]);
  assert.deepEqual(history.list({ query: "_" }).map((item) => item.text), ["a_b"]);
  history.close();
});

test("old dictations expire and erase-all leaves nothing behind", () => {
  const { dir, history } = store();
  history.add({ text: "secret plan", rawText: "secret plan", durationMs: 0, engine: "local" });
  history.db.prepare("UPDATE transcripts SET created_at = ?").run(Date.now() - 40 * 86_400_000);
  history.add({ text: "fresh", rawText: "fresh", durationMs: 0, engine: "local" });
  assert.equal(history.prune(30), 1);
  assert.deepEqual(history.list().map((item) => item.text), ["fresh"]);
  history.clear();
  assert.equal(history.stats().count, 0);
  history.close();
  const bytes = fs.readFileSync(path.join(dir, "history.sqlite3"));
  assert.equal(bytes.includes(Buffer.from("secret plan")), false);
});

test("retention 0 keeps everything", () => {
  const { history } = store();
  history.add({ text: "keep", rawText: "", durationMs: 0, engine: "local" });
  history.db.prepare("UPDATE transcripts SET created_at = 0").run();
  assert.equal(history.prune(0), 0);
  assert.equal(history.list().length, 1);
  history.close();
});
