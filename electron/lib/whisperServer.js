"use strict";
// Runs whisper.cpp's server as a private sidecar: loopback only, a random port, and a
// per-launch token (our patched build refuses every request without it). The model stays
// loaded between dictations and is unloaded after a quiet spell to give memory back.

const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const net = require("node:net");
const os = require("node:os");

const IDLE_UNLOAD_MS = 10 * 60 * 1000;
const START_TIMEOUT_MS = 180 * 1000; // the first launch compiles Metal shaders (~20 s on an M2)

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function performanceCores() {
  return Math.max(2, Math.min(8, os.availableParallelism() - 2));
}

class WhisperServer {
  constructor({ binaryPath, log }) {
    this.binaryPath = binaryPath;
    this.log = log;
    this.process = null;
    this.modelPath = null;
    this.port = 0;
    this.token = "";
    this.starting = null;
    this.idleTimer = null;
  }

  get running() {
    return Boolean(this.process) && !this.starting;
  }

  /** Starts the server for `modelPath`, or reuses it if that model is already loaded. */
  async ensure(modelPath) {
    if (this.starting && this.modelPath === modelPath) return this.starting;
    if (this.process && this.modelPath === modelPath) return;
    await this.stop();
    this.modelPath = modelPath;
    this.starting = this.start(modelPath).finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  async start(modelPath) {
    this.port = await freePort();
    this.token = randomBytes(32).toString("hex");
    // Never sent to the server, only echoed by it: proof that the port is really ours.
    this.proof = randomBytes(16).toString("hex");
    const args = ["-m", modelPath, "--host", "127.0.0.1", "--port", String(this.port), "-nt", "-t", String(performanceCores())];
    const child = spawn(this.binaryPath, args, {
      env: { LALIA_SERVER_TOKEN: this.token, LALIA_SERVER_PROOF: this.proof, TMPDIR: os.tmpdir() },
      stdio: ["ignore", "ignore", "pipe"],
    });
    this.process = child;
    let tail = "";
    child.stderr.on("data", (chunk) => {
      tail = (tail + chunk).slice(-2000);
    });
    child.on("exit", (code, signal) => {
      if (this.process === child) {
        this.process = null;
        this.log.warn("whisper-server exited", { code, signal });
      }
    });

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (this.process !== child) {
        throw new Error(`The speech engine stopped while starting. ${tail.split("\n").filter(Boolean).pop() || ""}`.trim());
      }
      try {
        const response = await fetch(`http://127.0.0.1:${this.port}/`, { headers: this.authHeader() });
        if (response.ok && !this.isOurs(response)) {
          await this.stop();
          throw new Error("Another program answered on the speech engine's port. Try again.");
        }
        if (response.ok) {
          this.log.info("whisper-server ready", { port: this.port });
          this.touch();
          return;
        }
      } catch (error) {
        if (!this.process) throw error;
        // not listening yet
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await this.stop();
    throw new Error("The speech engine took too long to start.");
  }

  isOurs(response) {
    return response.headers.get("x-lalia-proof") === this.proof;
  }

  authHeader() {
    return { Authorization: `Bearer ${this.token}` };
  }

  touch() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.log.info("unloading idle speech model");
      this.stop();
    }, IDLE_UNLOAD_MS);
    this.idleTimer.unref();
  }

  /** Transcribes a 16 kHz mono WAV. */
  async transcribe(modelPath, wav, { language = "auto", prompt = "", signal } = {}) {
    await this.ensure(modelPath);
    this.touch();
    // Confirm it's still our server on that port before any audio goes to it.
    const probe = await fetch(`http://127.0.0.1:${this.port}/`, { headers: this.authHeader(), signal: AbortSignal.timeout(5000) });
    if (!probe.ok || !this.isOurs(probe)) {
      await this.stop();
      throw new Error("The speech engine's port was taken by another program. Try again.");
    }
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "dictation.wav");
    form.append("response_format", "json");
    form.append("temperature", "0");
    form.append("language", language || "auto");
    if (prompt) form.append("prompt", prompt);
    const response = await fetch(`http://127.0.0.1:${this.port}/inference`, {
      method: "POST",
      body: form,
      headers: this.authHeader(),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`The speech engine answered ${response.status}.`);
    if (!this.isOurs(response)) throw new Error("The speech engine's port was taken by another program.");
    const body = await response.json();
    if (body.error) {
      const error = new Error(`The speech engine failed: ${String(body.error).slice(0, 200)}`);
      error.logMessage = "The speech engine reported an error.";
      throw error;
    }
    return String(body.text || "");
  }

  async stop() {
    clearTimeout(this.idleTimer);
    const child = this.process;
    this.process = null;
    if (!child) return;
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 2000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

module.exports = { WhisperServer };
