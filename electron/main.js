"use strict";

const path = require("node:path");
const { app, ipcMain, protocol, session, systemPreferences, shell, Menu, Tray, nativeImage, globalShortcut } = require("electron");
const { SettingsStore } = require("./lib/settings");
const { SecretStore } = require("./lib/secrets");
const { HistoryStore } = require("./lib/history");
const { ModelStore } = require("./lib/models");
const { WhisperServer } = require("./lib/whisperServer");
const { EndpointClient } = require("./lib/litellm");
const { Hotkeys } = require("./lib/hotkeys");
const { Dictation } = require("./lib/dictation");
const { pasteText, copyText } = require("./lib/paste");
const { Overlay, MainWindow, serveRenderer } = require("./lib/windows");
const { createLog } = require("./lib/log");
const { validateEndpoint } = require("./lib/endpointPolicy");
const { AppleAI } = require("./lib/appleAI");

protocol.registerSchemesAsPrivileged([
  { scheme: "lalia", privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const userData = app.getPath("userData");
const binDirectory = app.isPackaged ? path.join(process.resourcesPath, "bin") : path.join(__dirname, "..", "build", "bin");
const preload = path.join(__dirname, "preload.js");
// LALIA_DEV (debug logs, renderer console on stderr) is for source builds only.
if (app.isPackaged) delete process.env.LALIA_DEV;
const log = createLog(userData, { minimum: process.env.LALIA_DEV ? "debug" : "info" });
const helper = (name) => path.join(binDirectory, name);
const copyPrivately = (text) => copyText(helper("lalia-paste"), text);

let settings, secrets, history, models, whisper, endpoint, apple, hotkeys, dictation, overlay, mainWindow, tray;

// ---- security -------------------------------------------------------------

function lockDownSession() {
  const allowedPrefixes = ["lalia://", "devtools://"];
  // Pages never reach the network. Everything online goes through the main process.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed = allowedPrefixes.some((prefix) => details.url.startsWith(prefix)) || details.url.startsWith("data:");
    if (!allowed) log.warn("blocked renderer request", { url: new URL(details.url).origin });
    callback({ cancel: !allowed });
  });
  // The only permission a page may have is the microphone, and only the pill uses it.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media" && overlay.owns(webContents));
  });
  // The check (not the request) also passes for the app window, so Settings can show
  // microphone names; it can't open the microphone.
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return permission === "media" && Boolean(webContents) && (overlay.owns(webContents) || mainWindow.owns(webContents));
  });
}

/** Registers an IPC handler that only our own windows may call. */
function handle(channel, handler, { from = "app" } = {}) {
  ipcMain.handle(channel, async (event, ...args) => {
    const owner = from === "pill" ? overlay.owns(event.sender) : mainWindow.owns(event.sender);
    const allowed = owner && String(event.senderFrame?.url || "").startsWith("lalia://app/");
    if (!allowed) throw new Error(`"${channel}" isn't available here.`);
    return handler(...args);
  });
}

// ---- status for the app window ---------------------------------------------

function permissions() {
  return {
    microphone: systemPreferences.getMediaAccessStatus("microphone"),
    accessibility: systemPreferences.isTrustedAccessibilityClient(false),
  };
}

function status() {
  const current = settings.get();
  let endpointKeySaved = false;
  try {
    endpointKeySaved = secrets.hasKeyFor(current.litellm.baseUrl);
  } catch {
    endpointKeySaved = false;
  }
  return {
    state: dictation.state,
    locked: dictation.locked,
    ready: dictation.readiness(),
    hotkeyError: hotkeys.error,
    engineLoaded: whisper.running,
    permissions: permissions(),
    endpointKeySaved,
    apple: dictation.appleStatus,
    version: app.getVersion(),
  };
}

function broadcastStatus() {
  mainWindow?.send("app:status", status());
  updateTray();
}

// ---- tray ------------------------------------------------------------------

function hotkeyLabel(hotkey) {
  if (hotkey.mode === "toggle") return `Press ${hotkey.toggleShortcut.replace(/\+/g, " ")} to start and stop`;
  const names = { fn: "Fn", RightOption: "Right ⌥", RightCommand: "Right ⌘", RightControl: "Right ⌃" };
  return `Hold ${names[hotkey.holdKey]} to talk · tap for hands-free`;
}

function updateTray() {
  if (!tray) return;
  const latest = settings.get().history.enabled ? history.latest() : null;
  const recording = dictation.state === "recording";
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: dictation.readiness() || hotkeyLabel(settings.get().hotkey), enabled: false },
      { type: "separator" },
      { label: recording ? "Stop dictation" : "Start dictation", click: () => dictation.toggle(), enabled: dictation.state !== "processing" },
      { label: "Paste last transcript", enabled: Boolean(latest), click: () => latest && pasteText(helper("lalia-paste"), latest.text, { restore: settings.get().output.restoreClipboard }) },
      { label: "Copy last transcript", enabled: Boolean(latest), click: () => latest && copyPrivately(latest.text) },
      { type: "separator" },
      { label: "Open Lalia…", click: () => mainWindow.open("home") },
      { label: "Settings…", accelerator: "Command+,", click: () => mainWindow.open("settings") },
      { type: "separator" },
      { label: "Quit Lalia", accelerator: "Command+Q", click: () => app.quit() },
    ]),
  );
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "..", "assets", "trayTemplate.png"));
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip("Lalia");
  updateTray();
}

function createAppMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu", submenu: [{ role: "about" }, { type: "separator" }, { label: "Settings…", accelerator: "Command+,", click: () => mainWindow.open("settings") }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { type: "separator" }, { role: "quit" }] },
      { role: "editMenu" },
      { role: "windowMenu" },
    ]),
  );
}

// ---- IPC -----------------------------------------------------------------

function registerIpc() {
  handle("settings:get", () => settings.get());
  handle("settings:update", (patch) => {
    settings.update(patch);
    return settings.get();
  });
  handle("app:status", () => status());
  handle("app:complete-onboarding", () => settings.update({ onboarded: true }));

  handle("permissions:request-microphone", async () => {
    const granted = await systemPreferences.askForMediaAccess("microphone");
    broadcastStatus();
    return granted;
  });
  handle("permissions:request-accessibility", () => systemPreferences.isTrustedAccessibilityClient(true));
  handle("permissions:open", (pane) => {
    const panes = { microphone: "Privacy_Microphone", accessibility: "Privacy_Accessibility" };
    if (!panes[pane]) throw new Error("Unknown settings pane.");
    return shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${panes[pane]}`);
  });

  handle("models:list", () => models.list());
  handle("models:download", async (id) => {
    await models.download(String(id), (received, total) => mainWindow.send("models:progress", { id, received, total }));
    broadcastStatus();
    return models.list();
  });
  handle("models:cancel", (id) => models.cancel(String(id)));
  handle("models:remove", async (id) => {
    if (settings.get().transcription.localModel === id) await whisper.stop();
    models.remove(String(id));
    broadcastStatus();
    return models.list();
  });
  handle("models:warm-up", async () => {
    const { localModel } = settings.get().transcription;
    await whisper.ensure(await models.verifiedPath(localModel));
    broadcastStatus();
  });

  handle("endpoint:save", (input) => {
    const { baseUrl, key } = input ?? {};
    if (key !== undefined && typeof key !== "string") throw new Error("The API key must be text.");
    const url = validateEndpoint(String(baseUrl)).toString().replace(/\/$/, "");
    if (key !== undefined) secrets.save(url, key);
    settings.update({ litellm: { baseUrl: url } });
    return status();
  });
  handle("endpoint:models", () => endpoint.listModels());
  handle("cleanup:test", (text) => dictation.cleanUp(String(text).slice(0, 2000)));

  handle("history:list", (query) => history.list({ query: String(query || "") }));
  handle("history:stats", () => history.stats());
  handle("history:remove", (id) => history.remove(Number(id)));
  handle("history:clear", () => history.clear());
  handle("history:copy", (text) => copyPrivately(String(text)));

  handle("dictation:toggle", () => dictation.toggle());
  handle("app:open-link", (name) => {
    const links = { litellm: "https://docs.litellm.ai/docs/simple_proxy", source: "https://github.com/cyruspastelero/lalia" };
    if (!links[name]) throw new Error("Unknown link.");
    return shell.openExternal(links[name]);
  });

  // From the pill.
  handle("dictation:audio", (wav, durationMs, peak) => {
    if (!(wav instanceof Uint8Array) || wav.byteLength > 200 * 1024 * 1024) throw new Error("Bad recording.");
    return dictation.handleAudio(wav, Number(durationMs) || 0, Number(peak) || 0);
  }, { from: "pill" });
  handle("dictation:recording-failed", (message) => dictation.recordingFailed(String(message).slice(0, 300)), { from: "pill" });
  handle("dictation:cancel", () => dictation.cancel(), { from: "pill" });
}

// ---- startup -------------------------------------------------------------

function applyHotkeys() {
  const error = hotkeys.configure(settings.get().hotkey);
  if (error) log.warn("hotkey not available", { error });
  broadcastStatus();
}

app.whenReady().then(() => {
  app.dock?.hide();
  serveRenderer(protocol);

  settings = new SettingsStore(userData);
  secrets = new SecretStore(userData);
  history = new HistoryStore(userData);
  models = new ModelStore(userData);
  whisper = new WhisperServer({ binaryPath: path.join(binDirectory, "whisper-server"), log });
  endpoint = new EndpointClient({
    baseUrl: () => settings.get().litellm.baseUrl,
    apiKey: () => secrets.keyFor(settings.get().litellm.baseUrl),
  });
  apple = new AppleAI(path.join(binDirectory, "lalia-apple"));
  overlay = new Overlay(preload);
  mainWindow = new MainWindow(preload);
  const paste = (text, options) => pasteText(helper("lalia-paste"), text, options);
  paste.copy = copyPrivately;
  dictation = new Dictation({ settings, history, models, whisper, endpoint, apple, paste, overlay, log });
  apple.status().then((appleStatus) => {
    dictation.appleStatus = appleStatus;
    log.info("apple on-device models", appleStatus);
    broadcastStatus();
  });
  hotkeys = new Hotkeys({ listenerPath: path.join(binDirectory, "lalia-keys"), stateDirectory: userData, log });

  lockDownSession();
  registerIpc();
  createAppMenu();
  createTray();
  overlay.create();

  hotkeys.on("press", () => dictation.press());
  hotkeys.on("release", () => dictation.release());
  hotkeys.on("interrupt", () => dictation.interrupt());
  hotkeys.on("toggle", () => dictation.toggle());
  hotkeys.on("error", () => broadcastStatus());
  dictation.on("state", (event) => {
    mainWindow.send("dictation:state", event);
    broadcastStatus();
  });
  dictation.on("history", () => mainWindow.send("history:changed"));
  dictation.on("needs-setup", () => broadcastStatus());

  let previousHotkey = JSON.stringify(settings.get().hotkey);
  settings.onChange((next, previous) => {
    if (JSON.stringify(next.hotkey) !== previousHotkey) {
      previousHotkey = JSON.stringify(next.hotkey);
      applyHotkeys();
    }
    if (next.launchAtLogin !== previous.launchAtLogin) app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
    if (next.transcription.localModel !== previous.transcription.localModel) whisper.stop();
    if (next.history.retentionDays !== previous.history.retentionDays) history.prune(next.history.retentionDays);
    broadcastStatus();
  });

  history.prune(settings.get().history.retentionDays);
  setInterval(() => history.prune(settings.get().history.retentionDays), 6 * 60 * 60 * 1000).unref();
  applyHotkeys();
  systemPreferences.subscribeNotification?.("com.apple.accessibility.api", () => setTimeout(broadcastStatus, 500));

  if (!settings.get().onboarded) mainWindow.open("welcome");
  log.info("Lalia started", { version: app.getVersion() });
});

app.on("second-instance", () => mainWindow?.open("home"));
app.on("activate", () => mainWindow?.open("home"));
app.on("window-all-closed", () => {
  // Lalia lives in the menu bar; closing the window doesn't quit.
});
app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  hotkeys?.dispose();
  whisper?.stop();
  history?.close();
});
