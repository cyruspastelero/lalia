import { useEffect, useRef, useState } from "react";
import { lalia, errorMessage, type PillCommand } from "../lib/api";
import { Recorder, cue } from "./recorder";

type Phase =
  | { kind: "hidden" }
  | { kind: "listening"; locked: boolean }
  | { kind: "transcribing" }
  | { kind: "cleaning" }
  | { kind: "done"; notice: string; pasted: boolean }
  | { kind: "error"; message: string };

const BARS = 11;

/** The mark's dot, stretched by your voice: at rest every bar is a dot. */
function Voice({ recorder, active }: { recorder: Recorder; active: boolean }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (!active) return;
    const history = new Array(BARS).fill(0);
    let frame = 0;
    let tick = 0;
    const draw = () => {
      tick += 1;
      if (tick % 3 === 0) {
        history.shift();
        history.push(recorder.level());
      }
      bars.current.forEach((bar, index) => {
        if (!bar) return;
        const centre = 1 - Math.abs(index - (BARS - 1) / 2) / BARS;
        bar.style.height = `${6 + Math.round(history[index] * 22 * (0.55 + centre))}px`;
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [active, recorder]);

  return (
    <div className="flex h-7 items-center gap-[3px]" aria-hidden>
      {Array.from({ length: BARS }, (_, index) => (
        <span
          key={index}
          ref={(element) => {
            bars.current[index] = element;
          }}
          className="block w-[5px] rounded-full bg-white transition-[height] duration-75"
          style={{ height: 6 }}
        />
      ))}
    </div>
  );
}

function Spinner() {
  return (
    <svg className="size-4 animate-spin text-white/70" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Pill() {
  const recorder = useRef(new Recorder()).current;
  const sounds = useRef(true);
  const [phase, setPhase] = useState<Phase>({ kind: "hidden" });

  useEffect(() => {
    return lalia().pill.onCommand(async (command: PillCommand) => {
      switch (command.type) {
        case "start":
          sounds.current = command.sounds;
          setPhase({ kind: "listening", locked: command.locked });
          try {
            await recorder.start(command.microphoneId);
            if (sounds.current) cue("start");
          } catch (error) {
            await recorder.release();
            const message =
              error instanceof DOMException && error.name === "NotAllowedError"
                ? "Lalia can't use the microphone. Allow it in System Settings."
                : `The microphone didn't start: ${errorMessage(error)}`;
            setPhase({ kind: "error", message });
            lalia().pill.recordingFailed(message);
          }
          return;
        case "locked":
          setPhase({ kind: "listening", locked: true });
          return;
        case "stop": {
          setPhase({ kind: "transcribing" });
          if (sounds.current) cue("stop");
          const recording = await recorder.stop();
          lalia()
            .pill.sendAudio(recording.wav, recording.durationMs, recording.peak)
            .catch((error) => console.error("handing over the recording failed", errorMessage(error)));
          return;
        }
        case "cancel":
          await recorder.release();
          setPhase({ kind: "hidden" });
          return;
        case "cleaning":
          setPhase({ kind: "cleaning" });
          return;
        case "done":
          setPhase({ kind: "done", notice: command.notice, pasted: command.pasted });
          return;
        case "error":
          await recorder.release();
          setPhase({ kind: "error", message: command.message });
          return;
      }
    });
  }, [recorder]);

  if (phase.kind === "hidden") return null;

  const wide = phase.kind === "error" || (phase.kind === "done" && phase.notice);
  return (
    <div className="flex h-screen items-center justify-center p-2">
      <div
        role="status"
        aria-live="polite"
        className={`flex h-11 items-center gap-3 rounded-full bg-black pl-4 pr-3 text-[13px] font-medium text-white shadow-[0_0_0_1px_rgba(255,255,255,.14),0_8px_24px_rgba(0,0,0,.35)] ${wide ? "max-w-[264px]" : ""}`}
      >
        {phase.kind === "listening" && (
          <>
            <span className="size-2 shrink-0 rounded-full bg-live [animation:live-dot_1.4s_ease-in-out_infinite]" />
            <Voice recorder={recorder} active />
            {phase.locked ? (
              <button
                className="no-drag ml-1 rounded-full px-2 py-0.5 font-mono text-[11px] text-white/60 hover:bg-white/10 hover:text-white"
                onClick={() => lalia().pill.cancel()}
                title="Cancel (Esc)"
              >
                esc
              </button>
            ) : (
              <span className="w-1" />
            )}
          </>
        )}
        {(phase.kind === "transcribing" || phase.kind === "cleaning") && (
          <>
            <Spinner />
            <span className="pr-1 text-white/80">{phase.kind === "transcribing" ? "Transcribing" : "Tidying up"}</span>
          </>
        )}
        {phase.kind === "done" && (
          <>
            <svg className="size-4 shrink-0" viewBox="0 0 16 16" aria-hidden>
              <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="truncate pr-1">{phase.notice || (phase.pasted ? "Pasted" : "Done")}</span>
          </>
        )}
        {phase.kind === "error" && (
          <>
            <span className="size-2 shrink-0 rounded-full bg-live" />
            <span className="line-clamp-2 pr-1 leading-tight text-white/90">{phase.message}</span>
          </>
        )}
      </div>
    </div>
  );
}
