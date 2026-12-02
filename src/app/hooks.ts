import { useCallback, useEffect, useState } from "react";
import { lalia, type DeepPartial, type Settings, type Status } from "../lib/api";

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    lalia().settings.get().then(setSettings);
  }, []);
  const update = useCallback(async (patch: DeepPartial<Settings>) => {
    setSettings(await lalia().settings.update(patch));
  }, []);
  return { settings, update };
}

export function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    lalia().app.status().then(setStatus);
    const offStatus = lalia().app.onStatus(setStatus);
    const refresh = () => lalia().app.status().then(setStatus);
    window.addEventListener("focus", refresh);
    return () => {
      offStatus();
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return status;
}
