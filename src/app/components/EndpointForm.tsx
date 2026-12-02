import { useState } from "react";
import { errorMessage, lalia, type Settings, type Status } from "../../lib/api";
import { Button, Row, TextInput } from "./ui";

interface EndpointFormProps {
  settings: Settings;
  status: Status;
  onModels: (models: string[]) => void;
}

/** Where LiteLLM (or any OpenAI-compatible server) lives, and its key. */
export function EndpointForm({ settings, status, onModels }: EndpointFormProps) {
  const [baseUrl, setBaseUrl] = useState(settings.litellm.baseUrl);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const changedUrl = baseUrl.trim() !== settings.litellm.baseUrl;

  const connect = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await lalia().endpoint.save({ baseUrl, key: key || (changedUrl ? "" : undefined) });
      setKey("");
      const models = await lalia().endpoint.models();
      onModels(models);
      setMessage({ tone: "ok", text: models.length ? `Connected. ${models.length} ${models.length === 1 ? "model" : "models"} available.` : "Connected, but the endpoint lists no models." });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row label="Endpoint" hint="Your LiteLLM proxy, or any OpenAI-compatible server. HTTPS, or plain HTTP on this Mac." stacked>
        <TextInput className="w-full" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="http://localhost:4000" aria-label="Endpoint URL" />
      </Row>
      <Row
        label="API key"
        hint={
          status.endpointKeySaved && !changedUrl
            ? "A key is saved in your Keychain for this endpoint. Type a new one to replace it."
            : "Optional for a local proxy. Stored in your Keychain and only ever sent to this endpoint."
        }
        stacked
      >
        <div className="flex gap-2">
          <TextInput
            className="flex-1"
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={status.endpointKeySaved && !changedUrl ? "••••••••••••" : "sk-…"}
            aria-label="API key"
          />
          <Button variant="primary" onClick={connect} disabled={busy}>
            {busy ? "Connecting…" : "Save and connect"}
          </Button>
        </div>
        {message && <p className={`text-[12.5px] ${message.tone === "error" ? "text-danger" : "text-muted"}`}>{message.text}</p>}
        <button className="text-[12.5px] text-muted underline decoration-line underline-offset-4 hover:text-ink" onClick={() => lalia().app.openLink("litellm")}>
          How to run a LiteLLM proxy
        </button>
      </Row>
    </>
  );
}
