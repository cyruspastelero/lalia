"use strict";
// Talks to one OpenAI-compatible endpoint (LiteLLM first, but Ollama, LM Studio and others
// work too). Every request re-checks the endpoint policy, refuses redirects (so a key can't
// follow one to another host) and caps how much it will read back.

const { endpointUrl, validateEndpoint } = require("./endpointPolicy");

const MAX_RESPONSE_BYTES = 1024 * 1024;

class EndpointClient {
  /** @param {{ baseUrl: () => string, apiKey: () => string }} source */
  constructor(source) {
    this.source = source;
  }

  headers() {
    const key = this.source.apiKey();
    return key ? { Authorization: `Bearer ${key}` } : {};
  }

  async request(path, { method = "GET", body, json, timeoutMs = 30_000, signal } = {}) {
    const base = this.source.baseUrl();
    validateEndpoint(base);
    const headers = { ...this.headers(), Accept: "application/json" };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    const timeout = AbortSignal.timeout(timeoutMs);
    let response;
    try {
      response = await fetch(endpointUrl(base, path), {
        method,
        headers,
        body: json !== undefined ? JSON.stringify(json) : body,
        redirect: "manual",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("The AI endpoint didn't answer in time.");
      if (error.name === "AbortError") throw error;
      throw new Error(`Couldn't reach the AI endpoint at ${new URL(base).host}. Is LiteLLM running?`);
    }
    if (response.status >= 300 && response.status < 400) {
      throw new Error("The AI endpoint tried to redirect. Lalia doesn't follow redirects; use the final URL.");
    }
    const text = await readCapped(response);
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // keep data null; reported below
    }
    if (!response.ok) {
      const detail = data?.error?.message || data?.error || data?.detail || "";
      const hint = response.status === 401 ? " Check the API key." : "";
      const error = new Error(`The AI endpoint answered ${response.status}.${hint} ${typeof detail === "string" ? detail.slice(0, 300) : ""}`.trim());
      // The server's own words can quote the dictation back, so the log gets the status only.
      error.logMessage = `The AI endpoint answered ${response.status}.`;
      throw error;
    }
    if (data === null) throw new Error("The AI endpoint sent something that isn't JSON.");
    return data;
  }

  async listModels() {
    const data = await this.request("models", { timeoutMs: 10_000 });
    const ids = Array.isArray(data?.data) ? data.data.map((model) => model?.id).filter((id) => typeof id === "string") : [];
    return [...new Set(ids)].sort();
  }

  async cleanup({ model, instructions, text, signal }) {
    if (!model) throw new Error("Pick a model for AI cleanup in Settings.");
    const data = await this.request("chat/completions", {
      method: "POST",
      signal,
      json: {
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: `<dictation>\n${text.replace(/<\/?dictation>/gi, "")}\n</dictation>` },
        ],
      },
    });
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new Error("The AI endpoint returned an empty answer.");
    return stripWrapping(content);
  }

  async transcribe({ model, wav, language, prompt, signal }) {
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "dictation.wav");
    form.append("model", model);
    form.append("response_format", "json");
    if (language && language !== "auto") form.append("language", language);
    if (prompt) form.append("prompt", prompt);
    const data = await this.request("audio/transcriptions", { method: "POST", body: form, timeoutMs: 120_000, signal });
    if (typeof data?.text !== "string") throw new Error("The AI endpoint returned no transcript.");
    return data.text;
  }
}

async function readCapped(response) {
  if (!response.body) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_RESPONSE_BYTES) throw new Error("The AI endpoint's answer was too large.");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** Models sometimes echo our wrapper tags or wrap the answer in quotes; take those off. */
function stripWrapping(content) {
  let text = content.trim().replace(/^<dictation>\s*/i, "").replace(/\s*<\/dictation>$/i, "").trim();
  if (text.length > 1 && /^["“].*["”]$/s.test(text)) text = text.slice(1, -1).trim();
  return text;
}

module.exports = { EndpointClient, stripWrapping };
