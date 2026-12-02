// Types for window.lalia, the bridge exposed by electron/preload.js.

export type HoldKey = "fn" | "RightOption" | "RightCommand" | "RightControl";

export interface Replacement {
  from: string;
  to: string;
}

export interface Settings {
  onboarded: boolean;
  hotkey: { mode: "hold" | "toggle"; holdKey: HoldKey; toggleShortcut: string; suppressGlobeAction: boolean };
  transcription: { engine: "local" | "apple" | "litellm"; localModel: string; language: string; remoteModel: string };
  cleanup: { enabled: boolean; provider: "apple" | "litellm"; model: string; prompt: string };
  litellm: { baseUrl: string };
  output: { autoPaste: boolean; restoreClipboard: boolean; addTrailingSpace: boolean };
  history: { enabled: boolean; retentionDays: number };
  audio: { microphoneId: string; sounds: boolean };
  dictionary: { words: string[]; replacements: Replacement[] };
  launchAtLogin: boolean;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };

export type DictationState = "idle" | "recording" | "processing";

export interface Status {
  state: DictationState;
  locked: boolean;
  ready: string;
  hotkeyError: string;
  engineLoaded: boolean;
  permissions: { microphone: string; accessibility: boolean };
  endpointKeySaved: boolean;
  /** "available", or why Apple's on-device model can't be used on this Mac. */
  apple: { cleanup: string; speech: string };
  version: string;
}

export interface Model {
  id: string;
  name: string;
  detail: string;
  bytes: number;
  english: boolean;
  installed: boolean;
  downloading: boolean;
}

export interface Transcript {
  id: number;
  createdAt: number;
  text: string;
  rawText: string;
  durationMs: number;
  engine: string;
  cleaned: boolean;
}

export interface DictationEvent {
  state: DictationState;
  locked: boolean;
  error?: string;
  last?: { text: string; pasted: boolean; notice: string };
}

export type PillCommand =
  | { type: "start"; locked: boolean; microphoneId: string; sounds: boolean }
  | { type: "locked" }
  | { type: "stop" }
  | { type: "cancel" }
  | { type: "cleaning" }
  | { type: "done"; text: string; pasted: boolean; notice: string }
  | { type: "error"; message: string };

type Unsubscribe = () => void;

export interface LaliaBridge {
  settings: { get(): Promise<Settings>; update(patch: DeepPartial<Settings>): Promise<Settings> };
  app: {
    status(): Promise<Status>;
    completeOnboarding(): Promise<void>;
    openLink(name: "litellm" | "source"): Promise<void>;
    onStatus(callback: (status: Status) => void): Unsubscribe;
    onNavigate(callback: (section: string) => void): Unsubscribe;
  };
  permissions: {
    requestMicrophone(): Promise<boolean>;
    requestAccessibility(): Promise<boolean>;
    open(pane: "microphone" | "accessibility"): Promise<void>;
  };
  models: {
    list(): Promise<Model[]>;
    download(id: string): Promise<Model[]>;
    cancel(id: string): Promise<void>;
    remove(id: string): Promise<Model[]>;
    warmUp(): Promise<void>;
    onProgress(callback: (progress: { id: string; received: number; total: number }) => void): Unsubscribe;
  };
  endpoint: {
    save(input: { baseUrl: string; key?: string }): Promise<Status>;
    models(): Promise<string[]>;
  };
  cleanup: { test(text: string): Promise<string> };
  history: {
    list(query?: string): Promise<Transcript[]>;
    stats(): Promise<{ count: number; durationMs: number; words: number }>;
    remove(id: number): Promise<void>;
    clear(): Promise<void>;
    copy(text: string): Promise<void>;
    onChange(callback: () => void): Unsubscribe;
  };
  dictation: { toggle(): Promise<void>; onState(callback: (event: DictationEvent) => void): Unsubscribe };
  pill: {
    onCommand(callback: (command: PillCommand) => void): Unsubscribe;
    sendAudio(wav: Uint8Array, durationMs: number, peak: number): Promise<void>;
    recordingFailed(message: string): Promise<void>;
    cancel(): Promise<void>;
  };
}

declare global {
  interface Window {
    lalia: LaliaBridge;
  }
}

export const lalia = (): LaliaBridge => window.lalia;

/** Electron prefixes errors thrown in the main process; show people only the message. */
export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
}
