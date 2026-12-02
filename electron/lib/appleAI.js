"use strict";
// Apple's on-device models through lalia-apple (native/apple-ai.swift). Present only when
// Lalia was built with the macOS 26 SDK; available only when the Mac says so.

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const UNAVAILABLE = { cleanup: "Needs macOS 26 with Apple Intelligence.", speech: "Needs macOS 26." };

class AppleAI {
  constructor(binaryPath) {
    this.binaryPath = binaryPath;
    this.cached = null;
  }

  installed() {
    return fs.existsSync(this.binaryPath);
  }

  /** {cleanup, speech}: "available" or the reason it isn't. Asked once per launch. */
  status() {
    if (!this.installed()) return Promise.resolve(UNAVAILABLE);
    if (this.cached) return this.cached;
    this.cached = new Promise((resolve) => {
      execFile(this.binaryPath, ["status"], { timeout: 10_000 }, (error, stdout) => {
        try {
          if (error) throw error;
          const parsed = JSON.parse(stdout);
          resolve({ cleanup: String(parsed.cleanup), speech: String(parsed.speech) });
        } catch {
          resolve(UNAVAILABLE);
        }
      });
    });
    return this.cached;
  }

  run(args, input, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new Error("Cancelled."));
      const child = spawn(this.binaryPath, args, { stdio: ["pipe", "pipe", "pipe"] });
      const abort = () => child.kill("SIGKILL");
      signal?.addEventListener("abort", abort, { once: true });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("exit", (code, killedBy) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (signal?.aborted) return reject(new Error("Cancelled."));
        if (killedBy) return reject(new Error("Apple's on-device model took too long."));
        if (code !== 0) {
          const error = new Error(stderr.trim().slice(0, 300) || "Apple's on-device model failed.");
          error.logMessage = `Apple's on-device model failed (exit ${code}).`;
          return reject(error);
        }
        try {
          const text = JSON.parse(stdout).text;
          if (typeof text !== "string") throw new Error("no text");
          resolve(text);
        } catch {
          reject(new Error("Apple's on-device model returned nothing usable."));
        }
      });
      child.stdin.end(input ?? "");
    });
  }

  cleanup({ instructions, text, signal }) {
    return this.run(["cleanup"], JSON.stringify({ instructions, text }), 30_000, signal);
  }

  /** Writes the WAV to an owner-only temp folder for the helper, and removes it afterwards. */
  async transcribe({ wav, locale, signal }) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lalia-"));
    const file = path.join(folder, "dictation.wav");
    try {
      fs.writeFileSync(file, wav, { mode: 0o600 });
      return await this.run(["transcribe", file, locale], "", 120_000, signal);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }
}

module.exports = { AppleAI };
