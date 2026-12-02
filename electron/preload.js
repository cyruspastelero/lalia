"use strict";
// The only bridge between pages and the app. Each call maps to one checked IPC handler;
// pages get no Node, no Electron and no raw ipcRenderer.

const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld("lalia", {
  settings: { get: invoke("settings:get"), update: invoke("settings:update") },
  app: {
    status: invoke("app:status"),
    completeOnboarding: invoke("app:complete-onboarding"),
    openLink: invoke("app:open-link"),
    onStatus: (callback) => subscribe("app:status", callback),
    onNavigate: (callback) => subscribe("app:navigate", callback),
  },
  permissions: {
    requestMicrophone: invoke("permissions:request-microphone"),
    requestAccessibility: invoke("permissions:request-accessibility"),
    open: invoke("permissions:open"),
  },
  models: {
    list: invoke("models:list"),
    download: invoke("models:download"),
    cancel: invoke("models:cancel"),
    remove: invoke("models:remove"),
    warmUp: invoke("models:warm-up"),
    onProgress: (callback) => subscribe("models:progress", callback),
  },
  endpoint: {
    save: invoke("endpoint:save"),
    models: invoke("endpoint:models"),
  },
  cleanup: { test: invoke("cleanup:test") },
  history: {
    list: invoke("history:list"),
    stats: invoke("history:stats"),
    remove: invoke("history:remove"),
    clear: invoke("history:clear"),
    copy: invoke("history:copy"),
    onChange: (callback) => subscribe("history:changed", callback),
  },
  dictation: {
    toggle: invoke("dictation:toggle"),
    onState: (callback) => subscribe("dictation:state", callback),
  },
  pill: {
    onCommand: (callback) => subscribe("pill:command", callback),
    sendAudio: (wav, durationMs, peak) => ipcRenderer.invoke("dictation:audio", wav, durationMs, peak),
    recordingFailed: invoke("dictation:recording-failed"),
    cancel: invoke("dictation:cancel"),
  },
});
