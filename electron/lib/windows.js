"use strict";
// The two windows: the recording pill (a non-activating panel, so the app you're typing
// in keeps focus) and the main Lalia window. Both load from the private lalia:// scheme.

const path = require("node:path");
const { BrowserWindow, screen, nativeTheme, app } = require("electron");

const PILL_WIDTH = 280;
const PILL_HEIGHT = 72;

function pageUrl(page) {
  const dev = process.env.LALIA_DEV_SERVER;
  return dev ? `${dev}/${page}.html` : `lalia://app/${page}.html`;
}

function securePreferences(preload) {
  return {
    preload,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    spellcheck: false,
    devTools: !app.isPackaged,
    navigateOnDragDrop: false,
  };
}

function lockDown(window) {
  if (process.env.LALIA_DEV) {
    window.webContents.on("console-message", (details) => process.stderr.write(`[renderer] ${details.message}\n`));
  }
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) => event.preventDefault());
}

class Overlay {
  constructor(preload) {
    this.preload = preload;
    this.window = null;
    this.hideTimer = null;
    this.ready = null;
  }

  create() {
    const window = new BrowserWindow({
      width: PILL_WIDTH,
      height: PILL_HEIGHT,
      type: "panel",
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      show: false,
      fullscreenable: false,
      webPreferences: securePreferences(this.preload),
    });
    window.setAlwaysOnTop(true, "screen-saver");
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.setIgnoreMouseEvents(false);
    lockDown(window);
    this.ready = new Promise((resolve) => window.webContents.once("did-finish-load", resolve));
    window.loadURL(pageUrl("pill"));
    this.window = window;
  }

  place() {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const { x, y, width, height } = display.workArea;
    this.window.setPosition(Math.round(x + (width - PILL_WIDTH) / 2), Math.round(y + height - PILL_HEIGHT - 24));
  }

  show() {
    if (!this.window || this.window.isDestroyed()) this.create();
    clearTimeout(this.hideTimer);
    this.place();
    this.window.showInactive();
  }

  async send(message) {
    if (!this.window || this.window.isDestroyed()) this.create();
    await this.ready;
    this.window.webContents.send("pill:command", message);
  }

  hideSoon(delayMs) {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.window?.hide(), delayMs);
  }

  owns(webContents) {
    return this.window && !this.window.isDestroyed() && this.window.webContents === webContents;
  }
}

class MainWindow {
  constructor(preload) {
    this.preload = preload;
    this.window = null;
  }

  open(section) {
    if (this.window && !this.window.isDestroyed()) {
      if (section) this.window.webContents.send("app:navigate", section);
      this.window.show();
      this.window.focus();
      return this.window;
    }
    const window = new BrowserWindow({
      width: 920,
      height: 640,
      minWidth: 760,
      minHeight: 520,
      show: false,
      title: "Lalia",
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 18, y: 18 },
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#0a0a0a" : "#ffffff",
      webPreferences: securePreferences(this.preload),
    });
    lockDown(window);
    window.loadURL(pageUrl("app") + (section ? `#${encodeURIComponent(section)}` : ""));
    window.once("ready-to-show", () => {
      app.dock?.show();
      window.show();
    });
    window.on("closed", () => {
      this.window = null;
      app.dock?.hide();
    });
    this.window = window;
    return window;
  }

  send(channel, payload) {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send(channel, payload);
  }

  owns(webContents) {
    return this.window && !this.window.isDestroyed() && this.window.webContents === webContents;
  }
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/** Serves the built renderer from dist/ under lalia://app/, refusing any path outside it. */
function serveRenderer(protocol) {
  const fs = require("node:fs/promises");
  const root = path.join(__dirname, "..", "..", "dist");
  protocol.handle("lalia", async (request) => {
    const url = new URL(request.url);
    const target = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
    const type = CONTENT_TYPES[path.extname(target)];
    if (url.host !== "app" || !target.startsWith(root + path.sep) || !type) {
      return new Response("Not found", { status: 404 });
    }
    try {
      return new Response(await fs.readFile(target), {
        headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff" },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

module.exports = { Overlay, MainWindow, serveRenderer };
