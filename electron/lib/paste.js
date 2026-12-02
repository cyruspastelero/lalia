"use strict";
// Puts text into the frontmost app with lalia-paste (the fast-paste helper kept from
// OpenWhispr), then gives the user's clipboard back once the app has read the transcript.

const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { clipboard, ClipboardItem, systemPreferences } = require("electron");

// Keep in sync with pasteSessionType in native/fast-paste.swift.
const PASTE_SESSION_TYPE = "app.lalia.paste-session";
const READ_BUDGET_MS = 1500;

async function holdsOurTranscript() {
  const items = await clipboard.read();
  return items.some((item) => item.types.some((type) => type.includes(PASTE_SESSION_TYPE)));
}

/** Every item and every type on the clipboard, so it can be put back exactly. */
async function snapshotClipboard() {
  const items = await clipboard.read();
  if (items.some((item) => item.types.some((type) => type.includes(PASTE_SESSION_TYPE)))) return null;
  return Promise.all(
    items.map(async (item) => {
      const record = {};
      for (const type of item.types) record[type] = await item.getType(type);
      return record;
    }),
  );
}

async function restoreClipboard(snapshot) {
  if (!snapshot) return;
  if (snapshot.length) await clipboard.write(snapshot.map((record) => new ClipboardItem(record)));
  else clipboard.clear();
}

/**
 * @returns {Promise<{ pasted: boolean, copied: boolean, reason?: string }>}
 */
async function pasteText(helperPath, text, { restore = true } = {}) {
  if (!systemPreferences.isTrustedAccessibilityClient(false)) {
    await clipboard.writeText(text);
    return { pasted: false, copied: true, reason: "accessibility" };
  }

  let snapshot = null;
  if (restore) {
    try {
      snapshot = await snapshotClipboard();
    } catch {
      snapshot = null; // an unreadable clipboard just isn't restored
    }
  }
  return new Promise((resolve) => {
    const child = spawn(helperPath, ["--await-read", String(READ_BUDGET_MS), "--session", randomUUID()], {
      stdio: ["pipe", "pipe", "ignore"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", () => {
      clipboard.writeText(text);
      resolve({ pasted: false, copied: true, reason: "helper" });
    });
    child.on("exit", (code) => {
      const outcome = output.split("\n").map((line) => line.trim()).filter(Boolean).pop() || "";
      if (code === 2) {
        clipboard.writeText(text);
        return resolve({ pasted: false, copied: true, reason: "accessibility" });
      }
      if (code !== 0) {
        clipboard.writeText(text);
        return resolve({ pasted: false, copied: true, reason: "helper" });
      }
      if (outcome.startsWith("PASTE_READ")) {
        // Give the app a moment to finish reading before the clipboard changes under it.
        setTimeout(async () => {
          try {
            if (restore && (await holdsOurTranscript())) await restoreClipboard(snapshot);
            if (!restore) await clipboard.writeText(text);
          } catch {
            // the paste landed; a clipboard we can't put back is not worth failing over
          }
        }, 150);
        return resolve({ pasted: true, copied: !restore });
      }
      if (outcome === "PASTE_TYPED") {
        if (!restore) clipboard.writeText(text);
        return resolve({ pasted: true, copied: !restore });
      }
      if (outcome === "PASTE_REPLACED") return resolve({ pasted: true, copied: false });
      // PASTE_NOT_READ: nothing took it, so the helper left the transcript on the clipboard.
      return resolve({ pasted: false, copied: true, reason: "no-target" });
    });
    child.stdin.end(text);
  });
}

module.exports = { pasteText, PASTE_SESSION_TYPE };
