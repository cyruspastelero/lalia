"use strict";
// Turns key events into "press" / "release" / "interrupt" / "toggle" for the dictation
// controller. Hold keys (Fn, right-side modifiers) come from lalia-keys, the Globe key
// listener kept from OpenWhispr; a toggle shortcut uses Electron's globalShortcut.

const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const { EventEmitter } = require("node:events");
const path = require("node:path");
const { globalShortcut } = require("electron");

const MAX_RESTARTS = 5;

class Hotkeys extends EventEmitter {
  constructor({ listenerPath, stateDirectory, log }) {
    super();
    this.listenerPath = listenerPath;
    this.globeStatePath = path.join(stateDirectory, "globe-key-state.json");
    this.log = log;
    this.listener = null;
    this.config = null;
    this.registeredShortcut = null;
    this.restarts = 0;
    this.error = "";
  }

  /** Applies the hotkey settings. Returns an error message, or "" when it worked. */
  configure(hotkey) {
    this.config = hotkey;
    this.error = "";
    this.unregisterShortcut();
    if (hotkey.mode === "toggle") {
      this.stopListener();
      this.restoreLeftoverGlobePreference();
      return this.registerShortcut(hotkey.toggleShortcut);
    }
    this.restarts = 0;
    if (this.listener) {
      this.sendListenerConfig();
    } else {
      this.startListener();
    }
    return this.error;
  }

  registerShortcut(accelerator) {
    try {
      const ok = globalShortcut.register(accelerator, () => this.emit("toggle"));
      if (!ok) {
        this.error = `${accelerator} is taken by another app. Pick a different shortcut.`;
        return this.error;
      }
      this.registeredShortcut = accelerator;
      return "";
    } catch {
      this.error = `"${accelerator}" isn't a shortcut Lalia can use.`;
      return this.error;
    }
  }

  unregisterShortcut() {
    if (this.registeredShortcut) globalShortcut.unregister(this.registeredShortcut);
    this.registeredShortcut = null;
  }

  wantsGlobeSuppressed() {
    return this.config?.holdKey === "fn" && this.config?.suppressGlobeAction;
  }

  /**
   * If a listener was killed while it had the Globe key's system action switched off, the
   * marker it left says what to put back. The running listener does this itself on start,
   * so this is for when none will run.
   */
  restoreLeftoverGlobePreference() {
    if (!fs.existsSync(this.globeStatePath)) return;
    execFile(this.listenerPath, ["--restore-leftover-globe-preference", "--globe-preference-state", this.globeStatePath], { timeout: 10_000 }, (error) => {
      if (error) this.log.warn("couldn't restore the Globe key setting", { error: error.message });
      else this.log.info("restored the Globe key setting left by an earlier run");
    });
  }

  startListener() {
    const args = ["--globe-preference-state", this.globeStatePath];
    if (this.wantsGlobeSuppressed()) args.unshift("--suppress-system-globe-action");
    const child = spawn(this.listenerPath, args, { stdio: ["pipe", "pipe", "pipe"] });
    this.listener = child;
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        this.handleLine(buffer.slice(0, newline).trim());
        buffer = buffer.slice(newline + 1);
      }
    });
    child.stderr.on("data", (chunk) => this.log.warn("key listener", { message: String(chunk).trim() }));
    child.on("error", (error) => this.log.error("key listener failed to start", { error: error.message }));
    child.on("exit", (code) => {
      if (this.listener !== child) return;
      this.listener = null;
      if (this.config?.mode !== "hold") return;
      if (this.restarts >= MAX_RESTARTS) {
        this.error = "Lalia can't watch the keyboard. Check Accessibility access in System Settings.";
        this.emit("error", this.error);
        return;
      }
      this.restarts += 1;
      this.log.warn("key listener exited, restarting", { code, attempt: this.restarts });
      setTimeout(() => this.config?.mode === "hold" && !this.listener && this.startListener(), 1000 * this.restarts);
    });
  }

  sendListenerConfig() {
    this.listener?.stdin.write(`${JSON.stringify({ mouseButtons: [], suppressGlobeAction: Boolean(this.wantsGlobeSuppressed()) })}\n`);
  }

  handleLine(line) {
    const holdKey = this.config?.holdKey;
    if (this.config?.mode !== "hold" || !line) return;
    if (holdKey === "fn") {
      if (line === "FN_DOWN") this.emit("press");
      else if (line === "FN_UP") this.emit("release");
      else if (line === "FN_INTERRUPTED") this.emit("interrupt");
      return;
    }
    if (line === `RIGHT_MOD_DOWN:${holdKey}`) this.emit("press");
    else if (line === `RIGHT_MOD_UP:${holdKey}`) this.emit("release");
  }

  stopListener() {
    const child = this.listener;
    this.listener = null;
    // Closing stdin makes the listener give the Globe key back before it exits.
    child?.stdin.end();
    if (child) setTimeout(() => child.exitCode === null && child.kill("SIGTERM"), 1000).unref();
  }

  dispose() {
    this.config = null;
    this.unregisterShortcut();
    this.stopListener();
  }
}

module.exports = { Hotkeys };
