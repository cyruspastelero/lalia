import { useEffect, useState } from "react";
import { lalia } from "../lib/api";
import { Mark } from "./components/ui";
import { useSettings, useStatus } from "./hooks";
import { Home } from "./pages/Home";
import { History } from "./pages/History";
import { Dictionary } from "./pages/Dictionary";
import { SettingsPage } from "./pages/Settings";
import { Welcome } from "./pages/Welcome";

type Page = "home" | "history" | "dictionary" | "settings" | "welcome";

const NAV: { id: Exclude<Page, "welcome">; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "M3 8.5 10 3l7 5.5V17H3z" },
  { id: "history", label: "History", icon: "M10 3.5a6.5 6.5 0 1 1-6.5 6.5M10 6.5V10l2.5 1.5M3.5 4v3h3" },
  { id: "dictionary", label: "Dictionary", icon: "M4.5 3.5h9a1 1 0 0 1 1 1v12h-9a1 1 0 0 1-1-1zM4.5 15.5a1 1 0 0 1 1-1h9M7.5 7h4" },
  { id: "settings", label: "Settings", icon: "M3 6h8M14 6h3M3 14h3M9 14h8M11 4v4M6 12v4" },
];

function pageFromHash(): Page {
  const hash = decodeURIComponent(window.location.hash.slice(1));
  return (["home", "history", "dictionary", "settings", "welcome"] as const).find((page) => hash.startsWith(page)) ?? "home";
}

export function App() {
  const [page, setPage] = useState<Page>(pageFromHash);
  const { settings, update } = useSettings();
  const status = useStatus();

  useEffect(() => lalia().app.onNavigate((section) => setPage((section as Page) || "home")), []);

  if (!settings || !status) return <div className="drag h-screen" />;

  if (page === "welcome" || !settings.onboarded) {
    return (
      <Welcome
        settings={settings}
        status={status}
        update={update}
        onDone={async () => {
          await lalia().app.completeOnboarding();
          await update({ onboarded: true });
          setPage("home");
        }}
      />
    );
  }

  return (
    <div className="flex h-screen">
      <nav className="drag flex w-[196px] shrink-0 flex-col border-r border-line bg-wash px-3 pt-12 pb-4" aria-label="Sections">
        <div className="mb-5 flex items-center gap-2 px-2">
          <Mark className="size-[18px]" />
          <span className="text-[15px] font-semibold tracking-[-0.02em]">Lalia</span>
        </div>
        <ul className="no-drag space-y-0.5">
          {NAV.map((item) => (
            <li key={item.id}>
              <button
                onClick={() => setPage(item.id)}
                aria-current={page === item.id ? "page" : undefined}
                className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-[13.5px] ${page === item.id ? "bg-paper font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-muted hover:text-ink"}`}
              >
                <svg viewBox="0 0 20 20" className="size-4" aria-hidden>
                  <path d={item.icon} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-auto px-2 text-[12px] text-faint">
          {status.state === "recording" ? (
            <span className="flex items-center gap-1.5 text-ink">
              <span className="size-1.5 rounded-full bg-live" /> Listening
            </span>
          ) : status.engineLoaded ? (
            "Speech model loaded"
          ) : (
            "On this Mac"
          )}
        </div>
      </nav>
      <main className="flex-1 overflow-y-auto">
        <div className="drag sticky top-0 z-10 h-10 bg-paper/80 backdrop-blur" />
        <div className="mx-auto max-w-[640px] px-10 pb-12">
          {page === "home" && <Home settings={settings} status={status} onNavigate={setPage} />}
          {page === "history" && <History settings={settings} />}
          {page === "dictionary" && <Dictionary settings={settings} update={update} />}
          {page === "settings" && <SettingsPage settings={settings} status={status} update={update} />}
        </div>
      </main>
    </div>
  );
}
