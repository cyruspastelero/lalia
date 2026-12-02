"use strict";
// Real whisper-server, real model, real speech. Skips when the binary or model is missing.
// LALIA_TEST_MODEL=/path/to/ggml-base.en.bin npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { WhisperServer } = require("../electron/lib/whisperServer");
const { applySpelling, cleanTranscript } = require("../electron/lib/text");

const binary = path.join(__dirname, "..", "build", "bin", "whisper-server");
const model = process.env.LALIA_TEST_MODEL || path.join(os.homedir(), "Library/Application Support/Lalia/models/ggml-base.en.bin");
const ready = fs.existsSync(binary) && fs.existsSync(model) && process.platform === "darwin";
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

function speech(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lalia-speech-"));
  execFileSync("say", ["-o", path.join(dir, "a.aiff"), text]);
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16@16000", "-c", "1", path.join(dir, "a.aiff"), path.join(dir, "a.wav")]);
  return fs.readFileSync(path.join(dir, "a.wav"));
}

test("transcribes speech on this Mac and refuses callers without the token", { skip: !ready && "whisper-server or model missing", timeout: 240_000 }, async () => {
  const whisper = new WhisperServer({ binaryPath: binary, log: quiet });
  try {
    const text = await whisper.transcribe(model, speech("The quick brown fox jumps over the lazy dog."), { language: "en" });
    assert.match(text.toLowerCase(), /quick brown fox jumps over the lazy dog/);

    const stranger = new FormData();
    stranger.append("file", new Blob([speech("hello")]), "a.wav");
    const response = await fetch(`http://127.0.0.1:${whisper.port}/inference`, { method: "POST", body: stranger });
    assert.notEqual(response.status, 200);
    const load = await fetch(`http://127.0.0.1:${whisper.port}/load`, { method: "POST", body: new FormData() });
    assert.notEqual(load.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  } finally {
    await whisper.stop();
  }
});

test("dictionary words reach the transcript in the user's spelling", { skip: !ready && "whisper-server or model missing", timeout: 240_000 }, async () => {
  const whisper = new WhisperServer({ binaryPath: binary, log: quiet });
  try {
    // The prompt gets whisper close (it wrote "LiTELLM" in testing); the spelling pass finishes it.
    const raw = await whisper.transcribe(model, speech("Send the build to LiteLLM."), { language: "en", prompt: "LiteLLM" });
    assert.match(applySpelling(cleanTranscript(raw), ["LiteLLM"]), /\bLiteLLM\b/);
  } finally {
    await whisper.stop();
  }
});
