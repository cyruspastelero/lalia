// Records the microphone as 16 kHz mono and hands back a WAV. The microphone is opened
// only while recording, so the macOS mic indicator means Lalia is listening right now.
import workletUrl from "./capture-worklet.js?url";

export const SAMPLE_RATE = 16000;

export interface Recording {
  wav: Uint8Array;
  durationMs: number;
  /** Loudest moment, 0..1 RMS of one audio block. Near zero means nobody spoke. */
  peak: number;
}

export class Recorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: Float32Array[] = [];
  private levels = new Float32Array(256);
  private peak = 0;

  async start(microphoneId: string): Promise<void> {
    const deviceConstraint = microphoneId && microphoneId !== "default" ? { deviceId: { exact: microphoneId } } : {};
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { ...deviceConstraint, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
    await this.context.audioWorklet.addModule(workletUrl);
    const source = this.context.createMediaStreamSource(this.stream);
    const capture = new AudioWorkletNode(this.context, "lalia-capture");
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 512;
    this.chunks = [];
    this.peak = 0;
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
      this.chunks.push(event.data);
      this.peak = Math.max(this.peak, rms(event.data));
    };
    source.connect(this.analyser);
    source.connect(capture);
  }

  /** Loudness 0..1 right now, for the waveform. */
  level(): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.levels);
    let sum = 0;
    for (const sample of this.levels) sum += sample * sample;
    return Math.min(1, Math.sqrt(sum / this.levels.length) * 6);
  }

  async stop(): Promise<Recording> {
    const chunks = this.chunks;
    const peak = this.peak;
    await this.release();
    const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
    const samples = new Float32Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }
    return { wav: encodeWav(samples), durationMs: Math.round((length / SAMPLE_RATE) * 1000), peak };
  }

  async release(): Promise<void> {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.analyser = null;
    this.chunks = [];
    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") await context.close();
  }
}

function rms(block: Float32Array): number {
  let sum = 0;
  for (const sample of block) sum += sample * sample;
  return Math.sqrt(sum / Math.max(1, block.length));
}

/** 16-bit PCM WAV, the format whisper.cpp reads without conversion. */
export function encodeWav(samples: Float32Array): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

/** Two short soft tones: up when listening starts, down when it stops. */
export function cue(kind: "start" | "stop"): void {
  const context = new AudioContext();
  const gain = context.createGain();
  gain.connect(context.destination);
  const now = context.currentTime;
  const notes = kind === "start" ? [660, 880] : [880, 660];
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(now + index * 0.07);
    oscillator.stop(now + index * 0.07 + 0.06);
  });
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  setTimeout(() => context.close(), 400);
}
