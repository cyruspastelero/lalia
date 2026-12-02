"use strict";
// Structured, levelled log lines to userData/logs/lalia.log. Never pass transcript text,
// keys or audio here: log what happened, not what was said.

const fs = require("node:fs");
const path = require("node:path");

const MAX_BYTES = 1024 * 1024;
const LEVELS = ["debug", "info", "warn", "error"];

function createLog(directory, { minimum = "info" } = {}) {
  const folder = path.join(directory, "logs");
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = path.join(folder, "lalia.log");
  const threshold = LEVELS.indexOf(minimum);

  function write(level, message, fields = {}) {
    if (LEVELS.indexOf(level) < threshold) return;
    const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${line}\n`, { mode: 0o600 });
    } catch {
      // logging must never take the app down
    }
    if (process.env.LALIA_DEV) process.stderr.write(`${line}\n`);
  }

  return Object.fromEntries(LEVELS.map((level) => [level, (message, fields) => write(level, message, fields)]));
}

module.exports = { createLog };
