import { useEffect, useState } from "react";
import { lalia, type Settings, type Status, type Transcript } from "../../lib/api";
import { Button, HOLD_KEY_NAMES, Keycap } from "../components/ui";

interface HomeProps {
  settings: Settings;
  status: Status;
  onNavigate: (page: "settings" | "history") => void;
}

function Shortcut({ settings, pressed }: { settings: Settings; pressed: boolean }) {
  if (settings.hotkey.mode === "hold") {
    return <Keycap size="xl" pressed={pressed}>{HOLD_KEY_NAMES[settings.hotkey.holdKey]}</Keycap>;
  }
  const keys = settings.hotkey.toggleShortcut.split("+").map((key) => ({ Alt: "⌥", Option: "⌥", Command: "⌘", CommandOrControl: "⌘", Control: "⌃", Shift: "⇧", Space: "space" })[key] ?? key.toLowerCase());
  return (
    <div className="flex gap-3">
      {keys.map((key) => (
        <Keycap key={key} size="xl" pressed={pressed}>
          {key}
        </Keycap>
      ))}
    </div>
  );
}

export function Home({ settings, status, onNavigate }: HomeProps) {
  const [latest, setLatest] = useState<Transcript | null>(null);
  const [stats, setStats] = useState({ count: 0, words: 0 });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLatest((await lalia().history.list())[0] ?? null);
      setStats(await lalia().history.stats());
    };
    load();
    return lalia().history.onChange(load);
  }, []);

  const hold = settings.hotkey.mode === "hold";
  const keyName = hold ? HOLD_KEY_NAMES[settings.hotkey.holdKey] : settings.hotkey.toggleShortcut.replace(/\+/g, " ");
  const recording = status.state === "recording";

  return (
    <div className="pt-6">
      <div className="flex flex-col items-start gap-7 pb-10">
        <Shortcut settings={settings} pressed={recording} />
        <div>
          <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.035em]">
            {recording ? "Listening…" : status.state === "processing" ? "Writing it down…" : hold ? `Hold ${keyName} and talk.` : `Press ${keyName} and talk.`}
          </h1>
          <p className="mt-3 max-w-[46ch] text-[15px] text-muted">
            {hold
              ? "Let go and your words appear where the cursor is. Tap the key once to keep listening hands-free, then tap again to finish."
              : "Press it again to finish, and your words appear where the cursor is."}{" "}
            Esc cancels.
          </p>
        </div>
      </div>

      {(status.ready || status.hotkeyError || !status.permissions.accessibility) && (
        <div className="mb-10 divide-y divide-line border-y border-line">
          {status.ready && (
            <div className="flex items-center justify-between gap-6 py-3.5">
              <span className="text-[13.5px]">{status.ready}</span>
              <Button variant="primary" size="sm" onClick={() => onNavigate("settings")}>
                Open settings
              </Button>
            </div>
          )}
          {status.hotkeyError && (
            <div className="flex items-center justify-between gap-6 py-3.5">
              <span className="text-[13.5px] text-danger">{status.hotkeyError}</span>
              <Button size="sm" onClick={() => onNavigate("settings")}>
                Change shortcut
              </Button>
            </div>
          )}
          {!status.permissions.accessibility && (
            <div className="flex items-center justify-between gap-6 py-3.5">
              <span className="text-[13.5px]">Without Accessibility access, Lalia copies your words instead of typing them in.</span>
              <Button size="sm" onClick={() => lalia().permissions.requestAccessibility()}>
                Allow
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="flex items-baseline justify-between">
        <h2 className="text-[13px] font-medium text-muted">Last dictation</h2>
        {latest && (
          <button className="text-[12.5px] text-muted hover:text-ink" onClick={() => onNavigate("history")}>
            See all
          </button>
        )}
      </div>
      {latest ? (
        <figure className="group mt-3 border-l-2 border-ink pl-5">
          <blockquote className="text-[19px] leading-[1.45] tracking-[-0.01em] text-ink select-text">{latest.text}</blockquote>
          <figcaption className="mt-3 flex items-center gap-3 text-[12.5px] text-muted">
            <time>{new Date(latest.createdAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</time>
            <button
              className="hover:text-ink"
              onClick={async () => {
                await lalia().history.copy(latest.text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </figcaption>
        </figure>
      ) : (
        <p className="mt-3 text-[14px] text-muted">
          Nothing yet. Click into any text field, {hold ? `hold ${keyName}` : `press ${keyName}`} and say something.
        </p>
      )}

      {stats.count > 0 && settings.history.enabled && (
        <p className="mt-12 text-[12.5px] text-faint">
          {stats.count.toLocaleString()} {stats.count === 1 ? "dictation" : "dictations"}, about {stats.words.toLocaleString()} words, kept on this Mac
          {settings.history.retentionDays ? ` for ${settings.history.retentionDays} days` : ""}.
        </p>
      )}
    </div>
  );
}
