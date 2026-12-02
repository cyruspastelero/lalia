import { useEffect, useState, type KeyboardEvent } from "react";
import { errorMessage, lalia, type DeepPartial, type HoldKey, type Settings, type Status } from "../../lib/api";
import { EndpointForm } from "../components/EndpointForm";
import { ModelList } from "../components/ModelList";
import { Button, HOLD_KEY_NAMES, Keycap, Row, Section, Select, Switch, TextInput } from "../components/ui";

interface SettingsProps {
  settings: Settings;
  status: Status;
  update: (patch: DeepPartial<Settings>) => Promise<void>;
}

const LANGUAGES: [string, string][] = [
  ["auto", "Detect automatically"], ["en", "English"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["it", "Italian"],
  ["pt", "Portuguese"], ["nl", "Dutch"], ["tl", "Tagalog"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"],
  ["hi", "Hindi"], ["ar", "Arabic"], ["ru", "Russian"], ["uk", "Ukrainian"], ["pl", "Polish"], ["tr", "Turkish"],
  ["vi", "Vietnamese"], ["id", "Indonesian"], ["sv", "Swedish"],
];

const MODIFIERS: Record<string, string> = { Meta: "Command", Control: "Control", Alt: "Alt", Shift: "Shift" };

/** Turns a key press into an Electron accelerator, or "" while only modifiers are held. */
function acceleratorFrom(event: KeyboardEvent): string {
  if (MODIFIERS[event.key]) return "";
  const parts = [event.metaKey && "Command", event.ctrlKey && "Control", event.altKey && "Alt", event.shiftKey && "Shift"].filter(Boolean) as string[];
  if (!parts.length) return "";
  const code = event.code;
  const key = code.startsWith("Key") ? code.slice(3) : code.startsWith("Digit") ? code.slice(5) : code === "Space" ? "Space" : /^F\d+$/.test(code) ? code : "";
  return key ? [...parts, key].join("+") : "";
}

function ShortcutRecorder({ value, onChange }: { value: string; onChange: (accelerator: string) => void }) {
  const [listening, setListening] = useState(false);
  return (
    <button
      className={`flex h-8 items-center gap-1 rounded-md border px-2 ${listening ? "border-ink" : "border-line"}`}
      onClick={() => setListening(true)}
      onBlur={() => setListening(false)}
      onKeyDown={(event) => {
        if (!listening) return;
        event.preventDefault();
        if (event.key === "Escape") return setListening(false);
        const accelerator = acceleratorFrom(event);
        if (accelerator) {
          onChange(accelerator);
          setListening(false);
        }
      }}
      aria-label="Record a new shortcut"
    >
      {listening ? (
        <span className="px-1 text-[12.5px] text-muted">Press keys…</span>
      ) : (
        value.split("+").map((key) => <Keycap key={key}>{{ Command: "⌘", Control: "⌃", Alt: "⌥", Shift: "⇧", Space: "space" }[key] ?? key}</Keycap>)
      )}
    </button>
  );
}

function ModelPicker({ value, models, onChange, label }: { value: string; models: string[]; onChange: (model: string) => void; label: string }) {
  if (!models.length) {
    return <TextInput className="w-56" value={value} onChange={(event) => onChange(event.target.value)} placeholder="model name" aria-label={label} />;
  }
  return (
    <Select className="w-56" value={models.includes(value) ? value : ""} onChange={(event) => onChange(event.target.value)} aria-label={label}>
      <option value="" disabled>
        Choose a model
      </option>
      {models.map((model) => (
        <option key={model} value={model}>
          {model}
        </option>
      ))}
    </Select>
  );
}

function Microphones({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    navigator.mediaDevices.enumerateDevices().then((all) => setDevices(all.filter((device) => device.kind === "audioinput" && device.deviceId !== "default")));
  }, []);
  return (
    <Select className="w-56" value={value} onChange={(event) => onChange(event.target.value)} aria-label="Microphone">
      <option value="default">System default</option>
      {devices.map((device) => (
        <option key={device.deviceId} value={device.deviceId}>
          {device.label || "Microphone"}
        </option>
      ))}
    </Select>
  );
}

export function SettingsPage({ settings, status, update }: SettingsProps) {
  const [endpointModels, setEndpointModels] = useState<string[]>([]);
  const [prompt, setPrompt] = useState(settings.cleanup.prompt);
  const [sample, setSample] = useState("um so i think we should uh ship it on friday if the tests pass");
  const [preview, setPreview] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const usesEndpoint = settings.transcription.engine === "litellm" || (settings.cleanup.enabled && settings.cleanup.provider === "litellm");
  const appleSpeech = status.apple.speech === "available";
  const appleCleanup = status.apple.cleanup === "available";

  useEffect(() => {
    if (usesEndpoint) lalia().endpoint.models().then(setEndpointModels).catch(() => setEndpointModels([]));
  }, [usesEndpoint]);

  return (
    <div className="pt-6">
      <h1 className="mb-8 text-[24px] font-semibold tracking-[-0.03em]">Settings</h1>

      <Section id="shortcut" title="Shortcut">
        <Row label="How you start dictating">
          <Select value={settings.hotkey.mode} onChange={(event) => update({ hotkey: { mode: event.target.value as "hold" | "toggle" } })} aria-label="Shortcut style">
            <option value="hold">Hold a key</option>
            <option value="toggle">Press a shortcut</option>
          </Select>
        </Row>
        {settings.hotkey.mode === "hold" ? (
          <>
            <Row label="Key to hold" hint="Hold to talk, let go to paste. Tap it once for hands-free.">
              <Select value={settings.hotkey.holdKey} onChange={(event) => update({ hotkey: { holdKey: event.target.value as HoldKey } })} aria-label="Key to hold">
                {(Object.keys(HOLD_KEY_NAMES) as HoldKey[]).map((key) => (
                  <option key={key} value={key}>
                    {{ fn: "fn / Globe", RightOption: "Right Option", RightCommand: "Right Command", RightControl: "Right Control" }[key]}
                  </option>
                ))}
              </Select>
            </Row>
            {settings.hotkey.holdKey === "fn" && (
              <Row label="Stop fn from opening emoji or input sources" hint="Only while Lalia is running. Your macOS setting comes back when you quit.">
                <Switch label="Stop fn system action" checked={settings.hotkey.suppressGlobeAction} onChange={(value) => update({ hotkey: { suppressGlobeAction: value } })} />
              </Row>
            )}
          </>
        ) : (
          <Row label="Shortcut" hint="Press once to start, again to finish.">
            <ShortcutRecorder value={settings.hotkey.toggleShortcut} onChange={(value) => update({ hotkey: { toggleShortcut: value } })} />
          </Row>
        )}
        {status.hotkeyError && <p className="py-3 text-[12.5px] text-danger">{status.hotkeyError}</p>}
      </Section>

      <Section id="speech" title="Speech to text" description="On this Mac, your voice never leaves it. With LiteLLM, audio goes to the endpoint you set below.">
        <Row
          label="Transcribe"
          hint={
            settings.transcription.engine === "apple"
              ? "Apple's on-device speech model. No download from Lalia; macOS fetches it once."
              : !appleSpeech && status.apple.speech
                ? `Apple on-device speech: ${status.apple.speech}`
                : undefined
          }
        >
          <Select value={settings.transcription.engine} onChange={(event) => update({ transcription: { engine: event.target.value as "local" | "apple" | "litellm" } })} aria-label="Transcription engine">
            <option value="local">On this Mac, with Whisper</option>
            <option value="apple" disabled={!appleSpeech}>
              On this Mac, with Apple
            </option>
            <option value="litellm">With LiteLLM</option>
          </Select>
        </Row>
        <Row label="Language" hint={settings.transcription.engine === "local" && settings.transcription.localModel.endsWith(".en") ? "English-only models always write English. Pick a multilingual model for other languages." : undefined}>
          <Select value={settings.transcription.language} onChange={(event) => update({ transcription: { language: event.target.value } })} aria-label="Language">
            {LANGUAGES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        </Row>
        {settings.transcription.engine === "apple" ? null : settings.transcription.engine === "local" ? (
          <div className="py-3.5">
            <ModelList selected={settings.transcription.localModel} onSelect={(id) => update({ transcription: { localModel: id } })} />
          </div>
        ) : (
          <Row label="Transcription model" hint="A speech model your endpoint serves, such as whisper-1.">
            <ModelPicker label="Transcription model" value={settings.transcription.remoteModel} models={endpointModels} onChange={(model) => update({ transcription: { remoteModel: model } })} />
          </Row>
        )}
      </Section>

      <Section id="cleanup" title="AI cleanup" description="Optionally have a language model fix punctuation and remove filler words. Only the text is used, never the audio. Off by default.">
        <Row label="Clean up with AI">
          <Switch label="Clean up with AI" checked={settings.cleanup.enabled} onChange={(value) => update({ cleanup: { enabled: value } })} />
        </Row>
        {settings.cleanup.enabled && (
          <>
            <Row label="Model runs" hint={settings.cleanup.provider === "apple" && !appleCleanup ? status.apple.cleanup : settings.cleanup.provider === "apple" ? "Apple Intelligence, on this Mac. Nothing leaves it." : undefined}>
              <Select value={settings.cleanup.provider} onChange={(event) => update({ cleanup: { provider: event.target.value as "apple" | "litellm" } })} aria-label="Cleanup model location">
                <option value="apple">On this Mac (Apple Intelligence)</option>
                <option value="litellm">With LiteLLM</option>
              </Select>
            </Row>
            {settings.cleanup.provider === "litellm" && (
              <Row label="Model">
                <ModelPicker label="Cleanup model" value={settings.cleanup.model} models={endpointModels} onChange={(model) => update({ cleanup: { model } })} />
              </Row>
            )}
            <Row label="Instructions" hint="What the model is told to do with your words." stacked>
              <textarea
                className="h-28 w-full resize-none rounded-md border border-line bg-paper p-2.5 text-[13px] leading-[1.5] focus:border-ink focus:outline-none"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onBlur={() => prompt !== settings.cleanup.prompt && update({ cleanup: { prompt } })}
                aria-label="Cleanup instructions"
              />
            </Row>
            <Row label="Try it" stacked>
              <div className="flex gap-2">
                <TextInput className="flex-1" value={sample} onChange={(event) => setSample(event.target.value)} aria-label="Sample text" />
                <Button
                  onClick={async () => {
                    setPreview(null);
                    try {
                      setPreview({ tone: "ok", text: await lalia().cleanup.test(sample) });
                    } catch (error) {
                      setPreview({ tone: "error", text: errorMessage(error) });
                    }
                  }}
                  disabled={settings.cleanup.provider === "litellm" ? !settings.cleanup.model : !appleCleanup}
                >
                  Clean up
                </Button>
              </div>
              {preview && <p className={`text-[13px] ${preview.tone === "error" ? "text-danger" : "text-ink"}`}>{preview.text}</p>}
            </Row>
          </>
        )}
      </Section>

      {usesEndpoint && (
        <Section id="endpoint" title="LiteLLM endpoint">
          <EndpointForm settings={settings} status={status} onModels={setEndpointModels} />
        </Section>
      )}

      <Section id="output" title="Typing it in">
        <Row label="Paste into the app you're using" hint="Off copies to the clipboard instead.">
          <Switch label="Paste automatically" checked={settings.output.autoPaste} onChange={(value) => update({ output: { autoPaste: value } })} />
        </Row>
        <Row label="Put my clipboard back afterwards">
          <Switch label="Restore clipboard" checked={settings.output.restoreClipboard} onChange={(value) => update({ output: { restoreClipboard: value } })} disabled={!settings.output.autoPaste} />
        </Row>
        <Row label="Add a space after each dictation" hint="So the next one doesn't run into it.">
          <Switch label="Trailing space" checked={settings.output.addTrailingSpace} onChange={(value) => update({ output: { addTrailingSpace: value } })} />
        </Row>
        <Row label="Accessibility" hint="Needed to paste for you.">
          {status.permissions.accessibility ? (
            <span className="text-[13px] text-muted">Allowed</span>
          ) : (
            <Button size="sm" onClick={() => lalia().permissions.requestAccessibility()}>
              Allow
            </Button>
          )}
        </Row>
      </Section>

      <Section id="audio" title="Microphone">
        <Row label="Microphone">
          <Microphones value={settings.audio.microphoneId} onChange={(id) => update({ audio: { microphoneId: id } })} />
        </Row>
        <Row label="Play a sound when listening starts and stops">
          <Switch label="Sounds" checked={settings.audio.sounds} onChange={(value) => update({ audio: { sounds: value } })} />
        </Row>
      </Section>

      <Section id="privacy" title="History and startup">
        <Row label="Save my dictations">
          <Switch label="Save history" checked={settings.history.enabled} onChange={(value) => update({ history: { enabled: value } })} />
        </Row>
        <Row label="Erase dictations older than">
          <Select value={String(settings.history.retentionDays)} onChange={(event) => update({ history: { retentionDays: Number(event.target.value) } })} disabled={!settings.history.enabled} aria-label="History retention">
            <option value="1">1 day</option>
            <option value="7">1 week</option>
            <option value="30">30 days</option>
            <option value="365">1 year</option>
            <option value="0">Never erase</option>
          </Select>
        </Row>
        <Row label="Open Lalia when I log in">
          <Switch label="Launch at login" checked={settings.launchAtLogin} onChange={(value) => update({ launchAtLogin: value })} />
        </Row>
      </Section>

      <Section id="about" title="About">
        <Row label={`Lalia ${status.version}`} hint="Private dictation for macOS. MIT licensed. Built on OpenWhispr and whisper.cpp.">
          <Button size="sm" variant="ghost" onClick={() => lalia().app.openLink("source")}>
            Source code
          </Button>
        </Row>
      </Section>
    </div>
  );
}
