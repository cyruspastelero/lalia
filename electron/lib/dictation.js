"use strict";
// The dictation state machine: idle → recording → processing → idle.
// Keys and the menu drive it; the pill window records; this decides what happens next.

const { EventEmitter } = require("node:events");
const { globalShortcut } = require("electron");
const { cleanTranscript, applyReplacements, applySpelling, vocabularyPrompt, finishForPaste, plausibleCleanup } = require("./text");
const { stripWrapping } = require("./litellm");

const TAP_TO_LOCK_MS = 300; // a quick tap on a hold key starts hands-free recording
const MIN_AUDIO_MS = 300;
const SILENCE_PEAK = 0.004; // RMS; quieter than this throughout means nobody spoke
const MAX_RECORDING_MS = 10 * 60 * 1000;
const AUDIO_HANDOFF_MS = 15_000;

class Dictation extends EventEmitter {
  constructor({ settings, history, models, whisper, endpoint, apple, paste, overlay, log }) {
    super();
    Object.assign(this, { settings, history, models, whisper, endpoint, apple, paste, overlay, log });
    this.appleStatus = { cleanup: "", speech: "" };
    this.state = "idle";
    this.locked = false;
    this.pressedAt = 0;
    this.maxTimer = null;
    this.processing = null;
  }

  setState(state, detail = {}) {
    this.log.info("dictation state", { from: this.state, to: state, locked: this.locked });
    this.state = state;
    this.emit("state", { state, locked: this.locked, ...detail });
  }

  // ---- key events -------------------------------------------------------

  press() {
    if (this.state === "recording" && this.locked) return this.stop();
    if (this.state === "idle") this.start({ locked: false });
  }

  release() {
    if (this.state !== "recording" || this.locked) return;
    if (Date.now() - this.pressedAt < TAP_TO_LOCK_MS) {
      this.locked = true;
      this.overlay.send({ type: "locked" });
      this.setState("recording");
      return;
    }
    this.stop();
  }

  interrupt() {
    // Fn was used for a shortcut (Fn+Arrow and the like), not to talk.
    if (this.state === "recording" && !this.locked) this.cancel();
  }

  toggle() {
    if (this.state === "idle") this.start({ locked: true });
    else if (this.state === "recording") this.stop();
  }

  // ---- lifecycle --------------------------------------------------------

  readiness() {
    const { transcription, cleanup, litellm } = this.settings.get();
    const usesEndpoint = transcription.engine === "litellm" || (cleanup.enabled && cleanup.provider === "litellm");
    if (transcription.engine === "local" && !this.models.isInstalled(transcription.localModel)) {
      return "Download a speech model first.";
    }
    if (transcription.engine === "apple" && this.appleStatus.speech !== "available") {
      return this.appleStatus.speech || "Apple on-device speech isn't available.";
    }
    if (transcription.engine === "litellm" && !transcription.remoteModel) {
      return "Pick a transcription model for your endpoint.";
    }
    if (usesEndpoint && !litellm.baseUrl) {
      return "Set your LiteLLM endpoint in Settings.";
    }
    return "";
  }

  /** The configured cleanup, on Apple Intelligence or the LiteLLM endpoint. */
  cleanUp(text, signal) {
    const { cleanup } = this.settings.get();
    if (cleanup.provider === "apple") {
      if (this.appleStatus.cleanup !== "available") throw new Error(this.appleStatus.cleanup || "Apple Intelligence isn't available.");
      return this.apple.cleanup({ instructions: cleanup.prompt, text, signal });
    }
    return this.endpoint.cleanup({ model: cleanup.model, instructions: cleanup.prompt, text, signal });
  }

  start({ locked }) {
    const problem = this.readiness();
    if (problem) {
      this.overlay.show();
      this.overlay.send({ type: "error", message: problem });
      this.overlay.hideSoon(3500);
      this.emit("needs-setup", problem);
      return;
    }
    const { transcription, audio } = this.settings.get();
    this.locked = locked;
    this.pressedAt = Date.now();
    this.setState("recording");
    this.overlay.show();
    this.overlay.send({ type: "start", locked, microphoneId: audio.microphoneId, sounds: audio.sounds });
    globalShortcut.register("Escape", () => this.cancel());
    this.maxTimer = setTimeout(() => this.stop(), MAX_RECORDING_MS);
    if (transcription.engine === "local") {
      // Load the model while the user talks, so it's warm when they stop.
      this.models.verifiedPath(transcription.localModel).then((model) => this.whisper.ensure(model)).catch((error) => {
        this.log.warn("speech engine warm-up failed", { error: error.logMessage || error.message });
      });
    }
  }

  endRecording() {
    clearTimeout(this.maxTimer);
    clearTimeout(this.audioTimer);
    globalShortcut.unregister("Escape");
  }

  stop() {
    if (this.state !== "recording") return;
    this.endRecording();
    this.setState("processing");
    this.overlay.send({ type: "stop" });
    // If the pill never hands the recording over, don't leave the hotkey dead.
    this.audioTimer = setTimeout(() => {
      if (this.state === "processing" && !this.processing) this.recordingFailed("The recording didn't come through. Try again.");
    }, AUDIO_HANDOFF_MS);
  }

  cancel() {
    if (this.state === "idle") return;
    this.endRecording();
    this.processing?.abort();
    this.overlay.send({ type: "cancel" });
    this.overlay.hideSoon(0);
    this.locked = false;
    this.setState("idle");
  }

  recordingFailed(message) {
    this.endRecording();
    this.locked = false;
    this.overlay.send({ type: "error", message });
    this.overlay.hideSoon(3500);
    this.setState("idle", { error: message });
  }

  /** The pill hands over the finished recording as a 16 kHz mono WAV. */
  async handleAudio(wav, durationMs, peak = 1) {
    this.log.debug("recording received", { bytes: wav.byteLength, durationMs, peak: Number(peak.toFixed(4)), state: this.state });
    if (this.state !== "processing") return;
    clearTimeout(this.audioTimer);
    this.locked = false;
    if (durationMs < MIN_AUDIO_MS) {
      this.overlay.hideSoon(0);
      return this.setState("idle");
    }
    if (peak < SILENCE_PEAK) {
      // Whisper invents phrases ("Thank you.") from silence, so silence never reaches it.
      this.overlay.send({ type: "done", text: "", pasted: false, notice: "Didn't hear anything. Is the right microphone selected?" });
      this.overlay.hideSoon(2600);
      return this.setState("idle");
    }
    const controller = new AbortController();
    this.processing = controller;
    try {
      const result = await this.process(wav, durationMs, controller.signal);
      if (controller.signal.aborted) return;
      this.overlay.send({ type: "done", ...result });
      this.overlay.hideSoon(result.notice ? 2600 : 700);
      this.setState("idle", { last: result });
    } catch (error) {
      if (controller.signal.aborted) return;
      this.log.error("dictation failed", { error: error.logMessage || error.message });
      this.overlay.send({ type: "error", message: error.message });
      this.overlay.hideSoon(4000);
      this.setState("idle", { error: error.logMessage || error.message });
    } finally {
      if (this.processing === controller) this.processing = null;
    }
  }

  transcribe(wav, transcription, prompt, signal) {
    if (transcription.engine === "local") {
      return this.models.verifiedPath(transcription.localModel).then((model) => this.whisper.transcribe(model, wav, { language: transcription.language, prompt, signal }));
    }
    if (transcription.engine === "apple") {
      const locale = transcription.language === "auto" ? Intl.DateTimeFormat().resolvedOptions().locale : transcription.language;
      return this.apple.transcribe({ wav, locale, signal });
    }
    return this.endpoint.transcribe({ model: transcription.remoteModel, wav, language: transcription.language, prompt, signal });
  }

  async process(wav, durationMs, signal) {
    const settings = this.settings.get();
    const { transcription, dictionary, cleanup, output, history } = settings;
    const prompt = vocabularyPrompt(dictionary.words);
    const started = Date.now();

    const raw = await this.transcribe(wav, transcription, prompt, signal);

    const polish = (value) => applyReplacements(applySpelling(value, dictionary.words), dictionary.replacements);
    let text = polish(cleanTranscript(raw));
    if (!text) return { text: "", pasted: false, notice: "Didn't catch anything." };

    let notice = "";
    let cleaned = false;
    if (cleanup.enabled) {
      this.overlay.send({ type: "cleaning" });
      try {
        const candidate = polish(stripWrapping(await this.cleanUp(text, signal)));
        if (!plausibleCleanup(text, candidate)) throw new Error("the model rewrote the dictation instead of cleaning it");
        text = candidate;
        cleaned = true;
      } catch (error) {
        if (signal.aborted) throw error;
        this.log.warn("cleanup failed, pasting the raw transcript", { error: error.logMessage || error.message });
        notice = "AI cleanup failed, so this is the raw transcript.";
      }
    }

    // Esc while the model was working: nothing may land in whatever app is in front now.
    if (signal.aborted) throw new Error("Cancelled.");
    const finalText = finishForPaste(text, output);
    let pasted = false;
    if (output.autoPaste) {
      const result = await this.paste(finalText, { restore: output.restoreClipboard });
      pasted = result.pasted;
      if (!result.pasted) {
        notice =
          result.reason === "accessibility"
            ? "Copied. Allow Accessibility so Lalia can paste for you."
            : "Copied. Press ⌘V to paste.";
        if (result.reason === "accessibility") this.emit("needs-setup", "accessibility");
      }
    } else {
      await this.paste.copy(finalText);
      notice = "Copied to the clipboard.";
    }

    if (history.enabled) {
      this.history.add({ text: text.trim(), rawText: raw.trim(), durationMs, engine: transcription.engine, cleaned });
      this.emit("history");
    }
    this.log.info("dictation done", { durationMs, processMs: Date.now() - started, engine: transcription.engine, cleaned, pasted });
    return { text: text.trim(), pasted, notice };
  }
}

module.exports = { Dictation };
