"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SettingsStore, sanitize, DEFAULTS } = require("../electron/lib/settings");

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "lalia-settings-"));

test("unknown keys are dropped and wrong types fall back to defaults", () => {
  const result = sanitize({ evil: true, onboarded: "yes", hotkey: { mode: "hold", holdKey: 42 }, history: { retentionDays: "7" } });
  assert.equal(result.evil, undefined);
  assert.equal(result.onboarded, false);
  assert.equal(result.hotkey.holdKey, DEFAULTS.hotkey.holdKey);
  assert.equal(result.history.retentionDays, DEFAULTS.history.retentionDays);
});

test("enums only accept known values", () => {
  const result = sanitize({ transcription: { engine: "cloud" }, cleanup: { provider: "somewhere" }, hotkey: { mode: "toggle" } });
  assert.equal(result.transcription.engine, "local");
  assert.equal(result.cleanup.provider, "apple");
  assert.equal(result.hotkey.mode, "toggle");
});

test("numbers are clamped and lists are cleaned", () => {
  const result = sanitize({
    history: { retentionDays: 999999 },
    dictionary: { words: [" Kubernetes ", "Kubernetes", 7, ""], replacements: [{ from: " teh ", to: "the" }, { from: "", to: "x" }, "bad"] },
  });
  assert.equal(result.history.retentionDays, 3650);
  assert.deepEqual(result.dictionary.words, ["Kubernetes"]);
  assert.deepEqual(result.dictionary.replacements, [{ from: "teh", to: "the" }]);
});

test("ai cleanup is off and nothing points off this Mac by default", () => {
  assert.equal(DEFAULTS.cleanup.enabled, false);
  assert.equal(DEFAULTS.transcription.engine, "local");
  assert.match(DEFAULTS.litellm.baseUrl, /^http:\/\/localhost/);
});

test("the settings file is owner-only and survives a hand-edited bad value", () => {
  const dir = tempDir();
  const store = new SettingsStore(dir);
  store.update({ hotkey: { holdKey: "RightOption" } });
  const file = path.join(dir, "settings.json");
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.writeFileSync(file, JSON.stringify({ hotkey: { holdKey: "Escape" }, output: { autoPaste: false } }));
  const reread = new SettingsStore(dir).get();
  assert.equal(reread.hotkey.holdKey, "fn");
  assert.equal(reread.output.autoPaste, false);
});

test("a corrupt settings file falls back to defaults instead of crashing", () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "settings.json"), "{not json");
  assert.deepEqual(new SettingsStore(dir).get(), sanitize({}));
});

test("an endpoint that breaks the https-or-localhost rule is never stored", () => {
  assert.equal(sanitize({ litellm: { baseUrl: "http://llm.example.com" } }).litellm.baseUrl, DEFAULTS.litellm.baseUrl);
  assert.equal(sanitize({ litellm: { baseUrl: "https://user:pw@llm.example.com" } }).litellm.baseUrl, DEFAULTS.litellm.baseUrl);
  assert.equal(sanitize({ litellm: { baseUrl: "https://llm.example.com/v1" } }).litellm.baseUrl, "https://llm.example.com/v1");
});

test("history is kept for a week unless the user picks otherwise", () => {
  assert.equal(DEFAULTS.history.retentionDays, 7);
});
