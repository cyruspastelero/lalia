import { useState, type FormEvent } from "react";
import type { DeepPartial, Settings } from "../../lib/api";
import { Button, TextInput } from "../components/ui";

interface DictionaryProps {
  settings: Settings;
  update: (patch: DeepPartial<Settings>) => Promise<void>;
}

export function Dictionary({ settings, update }: DictionaryProps) {
  const { words, replacements } = settings.dictionary;
  const [word, setWord] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const addWord = async (event: FormEvent) => {
    event.preventDefault();
    const additions = word.split(",").map((item) => item.trim()).filter(Boolean);
    if (!additions.length) return;
    await update({ dictionary: { words: [...words, ...additions] } });
    setWord("");
  };

  const addReplacement = async (event: FormEvent) => {
    event.preventDefault();
    if (!from.trim()) return;
    await update({ dictionary: { replacements: [...replacements.filter((item) => item.from.toLowerCase() !== from.trim().toLowerCase()), { from: from.trim(), to }] } });
    setFrom("");
    setTo("");
  };

  return (
    <div className="pt-6">
      <h1 className="text-[24px] font-semibold tracking-[-0.03em]">Dictionary</h1>
      <p className="mt-1 max-w-[54ch] text-[13px] text-muted">Teach Lalia the names and terms you use, and fix words it keeps getting wrong.</p>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Words to listen for</h2>
        <p className="mt-1 max-w-[54ch] text-[13px] text-muted">Names, product terms, jargon. These are given to the speech model as hints, spelled the way you want them.</p>
        <form onSubmit={addWord} className="mt-3 flex gap-2">
          <TextInput className="flex-1" placeholder="Kubernetes, Siobhan, LiteLLM" value={word} onChange={(event) => setWord(event.target.value)} aria-label="New word" />
          <Button type="submit" disabled={!word.trim()}>
            Add
          </Button>
        </form>
        {words.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {words.map((item) => (
              <li key={item} className="flex items-center gap-1 rounded-md border border-line py-0.5 pr-1 pl-2 text-[13px]">
                {item}
                <button
                  className="grid size-5 place-items-center rounded text-faint hover:bg-wash hover:text-ink"
                  aria-label={`Remove ${item}`}
                  onClick={() => update({ dictionary: { words: words.filter((entry) => entry !== item) } })}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[13px] text-faint">No words yet.</p>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Always replace</h2>
        <p className="mt-1 max-w-[54ch] text-[13px] text-muted">When Lalia hears the first, it writes the second. Matches whole words and ignores case.</p>
        <form onSubmit={addReplacement} className="mt-3 flex items-center gap-2">
          <TextInput className="flex-1" placeholder="Heard as" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Heard as" />
          <span className="text-faint" aria-hidden>
            →
          </span>
          <TextInput className="flex-1" placeholder="Write as" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Write as" />
          <Button type="submit" disabled={!from.trim()}>
            Add
          </Button>
        </form>
        {replacements.length > 0 ? (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {replacements.map((item) => (
              <li key={item.from} className="group flex items-center gap-3 py-2.5 text-[13.5px]">
                <span className="flex-1 text-muted">{item.from}</span>
                <span className="text-faint" aria-hidden>
                  →
                </span>
                <span className="flex-1">{item.to || <em className="text-faint">nothing</em>}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                  onClick={() => update({ dictionary: { replacements: replacements.filter((entry) => entry.from !== item.from) } })}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[13px] text-faint">No replacements yet.</p>
        )}
      </section>
    </div>
  );
}
