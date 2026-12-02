import { useEffect, useMemo, useState } from "react";
import { lalia, type Settings, type Transcript } from "../../lib/api";
import { Button, TextInput } from "../components/ui";

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export function History({ settings }: { settings: Settings }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Transcript[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const load = () => lalia().history.list(query).then(setItems);
    const timer = setTimeout(load, 120);
    const off = lalia().history.onChange(load);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [query]);

  const groups = useMemo(() => {
    const byDay = new Map<string, Transcript[]>();
    for (const item of items) {
      const label = dayLabel(item.createdAt);
      byDay.set(label, [...(byDay.get(label) ?? []), item]);
    }
    return [...byDay.entries()];
  }, [items]);

  const copy = async (item: Transcript) => {
    await lalia().history.copy(item.text);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="pt-6">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.03em]">History</h1>
          <p className="mt-1 text-[13px] text-muted">
            {!settings.history.enabled
              ? "History is off, so new dictations aren't saved."
              : settings.history.retentionDays
                ? `Kept on this Mac for ${settings.history.retentionDays} days, then erased.`
                : "Kept on this Mac until you delete it."}
          </p>
        </div>
        {items.length > 0 &&
          (confirmClear ? (
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                Keep
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  await lalia().history.clear();
                  setConfirmClear(false);
                  setItems([]);
                }}
              >
                Erase all history
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)}>
              Erase all…
            </Button>
          ))}
      </div>

      <TextInput className="mt-6 w-full" placeholder="Search what you said" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search history" />

      {groups.length === 0 && (
        <p className="mt-10 text-[14px] text-muted">{query ? `Nothing matches “${query}”.` : "Your dictations will show up here."}</p>
      )}

      {groups.map(([label, entries]) => (
        <section key={label} className="mt-8">
          <h2 className="text-[12.5px] font-medium text-muted">{label}</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {entries.map((item) => (
              <li key={item.id} className="group flex gap-5 py-3.5">
                <time className="w-14 shrink-0 pt-px font-mono text-[11.5px] text-faint">
                  {new Date(item.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                </time>
                <p className="min-w-0 flex-1 text-[14px] leading-[1.55] select-text">{item.text}</p>
                <div className="flex shrink-0 items-start gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button size="sm" variant="ghost" onClick={() => copy(item)}>
                    {copiedId === item.id ? "Copied" : "Copy"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete this dictation"
                    onClick={async () => {
                      await lalia().history.remove(item.id);
                      setItems((current) => current.filter((entry) => entry.id !== item.id));
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
