import { useEffect, useState, type ReactNode } from "react";
import { errorMessage, lalia, type DeepPartial, type Settings, type Status } from "../../lib/api";
import { ModelList } from "../components/ModelList";
import { Button, HOLD_KEY_NAMES, Keycap, Mark } from "../components/ui";

interface WelcomeProps {
  settings: Settings;
  status: Status;
  update: (patch: DeepPartial<Settings>) => Promise<void>;
  onDone: () => void;
}

function Step({ number, title, done, active, children }: { number: number; title: string; done: boolean; active: boolean; children: ReactNode }) {
  return (
    <li className={`flex gap-4 py-5 ${active || done ? "" : "opacity-45"}`}>
      <span
        className={`grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold ${done ? "bg-ink text-paper" : "border border-line text-muted"}`}
        aria-hidden
      >
        {done ? "✓" : number}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        {(active || done) && <div className="mt-1.5 text-[13.5px] text-muted">{children}</div>}
      </div>
    </li>
  );
}

export function Welcome({ settings, status, update, onDone }: WelcomeProps) {
  const [modelReady, setModelReady] = useState(false);
  const [warming, setWarming] = useState<"idle" | "busy" | "done">("idle");
  const [warmError, setWarmError] = useState("");
  const [tried, setTried] = useState("");

  useEffect(() => {
    lalia().models.list().then((models) => setModelReady(models.some((model) => model.installed && model.id === settings.transcription.localModel)));
  }, [settings.transcription.localModel]);

  const microphoneDone = status.permissions.microphone === "granted";
  const accessibilityDone = status.permissions.accessibility;
  const modelDone = modelReady && warming === "done";
  const hold = settings.hotkey.mode === "hold";
  const keyName = hold ? HOLD_KEY_NAMES[settings.hotkey.holdKey] : settings.hotkey.toggleShortcut;

  const warmUp = async () => {
    setWarming("busy");
    setWarmError("");
    try {
      await lalia().models.warmUp();
      setWarming("done");
    } catch (error) {
      setWarmError(errorMessage(error));
      setWarming("idle");
    }
  };

  return (
    <div className="h-screen overflow-y-auto">
      <div className="drag sticky top-0 h-10 bg-paper" />
      <div className="mx-auto max-w-[560px] px-8 pb-16">
        <Mark className="size-9" />
        <h1 className="mt-6 text-[30px] leading-[1.15] font-semibold tracking-[-0.035em]">Talk, and it types.</h1>
        <p className="mt-3 max-w-[48ch] text-[15px] text-muted">
          Lalia turns your voice into text in any app. It runs on this Mac: no account, nothing sent anywhere unless you connect your own AI endpoint.
        </p>

        <ol className="mt-8 divide-y divide-line border-y border-line">
          <Step number={1} title="Let Lalia hear you" done={microphoneDone} active>
            {microphoneDone ? (
              "Microphone allowed. Lalia only listens while you hold the key."
            ) : (
              <div className="space-y-3">
                <p>macOS will ask once. The microphone is only on while you're dictating.</p>
                <div className="flex gap-2">
                  <Button variant="primary" onClick={() => lalia().permissions.requestMicrophone().then(() => lalia().app.status())}>
                    Allow microphone
                  </Button>
                  {status.permissions.microphone === "denied" && <Button onClick={() => lalia().permissions.open("microphone")}>Open System Settings</Button>}
                </div>
              </div>
            )}
          </Step>

          <Step number={2} title="Let Lalia type for you" done={accessibilityDone} active={microphoneDone}>
            {accessibilityDone ? (
              "Accessibility allowed. Lalia can paste where your cursor is and listen for the key."
            ) : (
              <div className="space-y-3">
                <p>
                  Accessibility lets Lalia notice the {keyName} key and paste your words. In System Settings, switch Lalia on, then come back.
                </p>
                <div className="flex gap-2">
                  <Button variant="primary" onClick={() => lalia().permissions.requestAccessibility()}>
                    Allow Accessibility
                  </Button>
                  <Button variant="ghost" onClick={() => lalia().permissions.open("accessibility")}>
                    Open System Settings
                  </Button>
                </div>
              </div>
            )}
          </Step>

          <Step number={3} title="Get a speech model" done={modelDone} active={microphoneDone}>
            {modelDone ? (
              "Ready. Transcription runs on this Mac's GPU."
            ) : !modelReady ? (
              <div className="space-y-3">
                <p>Download once, then it works offline. Base is a good start; you can switch any time.</p>
                <ModelList
                  compact
                  selected={settings.transcription.localModel}
                  onSelect={async (id) => {
                    await update({ transcription: { localModel: id } });
                    setModelReady(true);
                  }}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <p>The first start prepares the GPU, which takes about half a minute. After that it starts instantly.</p>
                <Button variant="primary" onClick={warmUp} disabled={warming === "busy"}>
                  {warming === "busy" ? "Preparing…" : "Prepare speech model"}
                </Button>
                {warmError && <p className="text-[12.5px] text-danger">{warmError}</p>}
              </div>
            )}
          </Step>

          <Step number={4} title="Try it" done={Boolean(tried.trim())} active={modelDone}>
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span>Click the box, then {hold ? "hold" : "press"}</span>
                <Keycap pressed={status.state === "recording"}>{keyName}</Keycap>
                <span>{hold ? "and say something." : "and say something, then press it again."}</span>
              </div>
              <textarea
                className="h-24 w-full resize-none rounded-md border border-line bg-paper p-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                placeholder="Your words land here"
                value={tried}
                onChange={(event) => setTried(event.target.value)}
                aria-label="Try dictation here"
              />
            </div>
          </Step>
        </ol>

        <div className="mt-8 flex items-center justify-between">
          <span className="text-[12.5px] text-faint">Lalia lives in the menu bar. Settings are there too.</span>
          <Button variant={tried.trim() ? "primary" : "secondary"} onClick={onDone}>
            {tried.trim() ? "Done" : "Skip for now"}
          </Button>
        </div>
      </div>
    </div>
  );
}
