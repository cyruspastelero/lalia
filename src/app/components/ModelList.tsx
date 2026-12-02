import { useEffect, useState } from "react";
import { errorMessage, lalia, type Model } from "../../lib/api";
import { Button, formatBytes } from "./ui";

interface ModelListProps {
  selected: string;
  onSelect: (id: string) => void;
  compact?: boolean;
}

export function ModelList({ selected, onSelect, compact }: ModelListProps) {
  const [models, setModels] = useState<Model[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(!compact);

  useEffect(() => {
    lalia().models.list().then(setModels);
    return lalia().models.onProgress(({ id, received, total }) => setProgress((current) => ({ ...current, [id]: received / total })));
  }, []);

  const download = async (id: string) => {
    setError("");
    setModels((current) => current.map((model) => (model.id === id ? { ...model, downloading: true } : model)));
    try {
      setModels(await lalia().models.download(id));
      onSelect(id);
    } catch (caught) {
      setError(errorMessage(caught));
      setModels(await lalia().models.list());
    } finally {
      setProgress(({ [id]: _done, ...rest }) => rest);
    }
  };

  const visible = showAll ? models : models.filter((model) => ["base.en", "base", "small.en", "large-v3-turbo-q5_0"].includes(model.id) || model.installed);

  return (
    <div>
      <ul className="divide-y divide-line border-y border-line" role="radiogroup" aria-label="Speech model">
        {visible.map((model) => {
          const active = model.id === selected;
          const fraction = progress[model.id];
          return (
            <li key={model.id} className="flex items-center gap-4 py-3">
              <button
                role="radio"
                aria-checked={active}
                disabled={!model.installed}
                onClick={() => onSelect(model.id)}
                className="grid size-4 shrink-0 place-items-center rounded-full border border-line disabled:opacity-30 aria-checked:border-ink"
              >
                {active && <span className="size-2 rounded-full bg-ink" />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-[13.5px] font-medium">
                  {model.name}
                  <span className="font-normal text-faint">{formatBytes(model.bytes)}</span>
                </div>
                <div className="text-[12.5px] text-muted">{model.detail}</div>
                {model.downloading && (
                  <div className="mt-2 h-[3px] w-full max-w-[280px] overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round((fraction ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-ink transition-[width]" style={{ width: `${(fraction ?? 0) * 100}%` }} />
                  </div>
                )}
              </div>
              {model.downloading ? (
                <Button size="sm" variant="ghost" onClick={() => lalia().models.cancel(model.id)}>
                  Cancel
                </Button>
              ) : model.installed ? (
                !active && (
                  <Button size="sm" variant="ghost" onClick={async () => setModels(await lalia().models.remove(model.id))}>
                    Delete
                  </Button>
                )
              ) : (
                <Button size="sm" onClick={() => download(model.id)}>
                  Download
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!showAll && (
        <button className="mt-2 text-[12.5px] text-muted hover:text-ink" onClick={() => setShowAll(true)}>
          Show all models
        </button>
      )}
      {error && <p className="mt-2 text-[12.5px] text-danger">{error}</p>}
    </div>
  );
}
