"use strict";
// The AI endpoint key, encrypted with macOS Keychain-backed safeStorage and sealed to the
// endpoint origin it was saved for. A key is never released to any other server.

const fs = require("node:fs");
const path = require("node:path");
const { safeStorage } = require("electron");
const { originOf } = require("./endpointPolicy");

class SecretStore {
  constructor(directory) {
    this.file = path.join(directory, "endpoint-key.bin");
  }

  read() {
    try {
      const sealed = JSON.parse(safeStorage.decryptString(fs.readFileSync(this.file)));
      return typeof sealed?.origin === "string" && typeof sealed?.key === "string" ? sealed : null;
    } catch (error) {
      if (error.code !== "ENOENT") console.warn("[secrets] could not read the saved key", error.message);
      return null;
    }
  }

  /** The key for `baseUrl`, or "" when none is saved for that exact origin. */
  keyFor(baseUrl) {
    const sealed = this.read();
    return sealed && sealed.origin === originOf(baseUrl) ? sealed.key : "";
  }

  hasKeyFor(baseUrl) {
    try {
      return this.keyFor(baseUrl) !== "";
    } catch {
      return false;
    }
  }

  save(baseUrl, key) {
    const trimmed = String(key || "").trim();
    if (!trimmed) return this.clear();
    if (trimmed.length > 4096 || /[\r\n]/.test(trimmed)) throw new Error("That key doesn't look right.");
    if (!safeStorage.isEncryptionAvailable()) throw new Error("macOS Keychain encryption is not available.");
    const sealed = safeStorage.encryptString(JSON.stringify({ origin: originOf(baseUrl), key: trimmed }));
    fs.writeFileSync(this.file, sealed, { mode: 0o600 });
  }

  clear() {
    fs.rmSync(this.file, { force: true });
  }
}

module.exports = { SecretStore };
