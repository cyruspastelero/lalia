"use strict";
// Whisper models: a fixed catalog with pinned SHA-256 sums. A download is kept only if its
// hash matches, so a swapped file on the mirror can never reach whisper.cpp.

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const SOURCE = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main";

/** @type {ReadonlyArray<{id: string, name: string, detail: string, bytes: number, sha256: string, english: boolean}>} */
const CATALOG = Object.freeze([
  { id: "tiny.en", name: "Tiny", detail: "Fastest. Fine for short notes in English.", bytes: 77704715, sha256: "921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f", english: true },
  { id: "base.en", name: "Base", detail: "Quick and accurate for everyday English. Recommended.", bytes: 147964211, sha256: "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002", english: true },
  { id: "base", name: "Base, multilingual", detail: "Quick, 99 languages.", bytes: 147951465, sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe", english: false },
  { id: "small.en", name: "Small", detail: "More accurate English, a bit slower.", bytes: 487614201, sha256: "c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d", english: true },
  { id: "small", name: "Small, multilingual", detail: "More accurate, 99 languages.", bytes: 487601967, sha256: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b", english: false },
  { id: "large-v3-turbo-q5_0", name: "Large Turbo, compact", detail: "Near-best accuracy, 99 languages. Needs 8 GB of memory.", bytes: 574041195, sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2", english: false },
  { id: "large-v3-turbo", name: "Large Turbo", detail: "Best accuracy, 99 languages. Needs 16 GB of memory.", bytes: 1624555275, sha256: "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69", english: false },
]);

function findModel(id) {
  return CATALOG.find((model) => model.id === id) || null;
}

class ModelStore {
  constructor(directory) {
    this.directory = path.join(directory, "models");
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    this.downloads = new Map(); // id -> AbortController
    this.verified = new Map(); // id -> Promise<path>, checked once per launch
  }

  /**
   * The model's path, after checking its SHA-256 against the catalog once per launch, so a
   * file swapped on disk since the download is never handed to whisper.cpp.
   */
  verifiedPath(id) {
    if (!this.verified.has(id)) {
      const check = this.checkHash(id).catch((error) => {
        this.verified.delete(id);
        throw error;
      });
      this.verified.set(id, check);
    }
    return this.verified.get(id);
  }

  async checkHash(id) {
    const model = findModel(id);
    if (!model) throw new Error(`Unknown model "${id}".`);
    const file = this.pathFor(id);
    const hash = createHash("sha256");
    try {
      for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    } catch (error) {
      throw new Error(`Couldn't read the ${model.name} model: ${error.code || error.message}`);
    }
    if (hash.digest("hex") !== model.sha256) {
      fs.rmSync(file, { force: true });
      throw new Error(`The ${model.name} model on disk was changed, so Lalia deleted it. Download it again in Settings.`);
    }
    return file;
  }

  pathFor(id) {
    const model = findModel(id);
    if (!model) throw new Error(`Unknown model "${id}".`);
    return path.join(this.directory, `ggml-${model.id}.bin`);
  }

  isInstalled(id) {
    const model = findModel(id);
    if (!model) return false;
    try {
      return fs.statSync(this.pathFor(id)).size === model.bytes;
    } catch {
      return false;
    }
  }

  list() {
    return CATALOG.map((model) => ({
      ...model,
      installed: this.isInstalled(model.id),
      downloading: this.downloads.has(model.id),
    }));
  }

  /** Downloads a catalog model, reporting progress as (receivedBytes, totalBytes). */
  async download(id, onProgress) {
    const model = findModel(id);
    if (!model) throw new Error(`Unknown model "${id}".`);
    if (this.isInstalled(id)) return;
    if (this.downloads.has(id)) throw new Error(`${model.name} is already downloading.`);

    const controller = new AbortController();
    this.downloads.set(id, controller);
    const target = this.pathFor(id);
    const partial = `${target}.part`;
    try {
      // Node's fetch, not Electron's net.fetch: that one runs on the default session, whose
      // request filter (lockDownSession in main.js) blocks everything but lalia:// pages.
      const response = await fetch(`${SOURCE}/ggml-${model.id}.bin`, { signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(`The download server answered ${response.status}.`);

      const hash = createHash("sha256");
      const file = fs.createWriteStream(partial, { mode: 0o600 });
      let received = 0;
      let lastReport = 0;
      try {
        for await (const chunk of response.body) {
          received += chunk.length;
          if (received > model.bytes) throw new Error("The download is larger than expected. Stopped.");
          hash.update(chunk);
          if (!file.write(chunk)) await new Promise((resolve) => file.once("drain", resolve));
          if (Date.now() - lastReport > 100) {
            lastReport = Date.now();
            onProgress?.(received, model.bytes);
          }
        }
      } finally {
        await new Promise((resolve, reject) => file.end((error) => (error ? reject(error) : resolve())));
      }
      if (hash.digest("hex") !== model.sha256) {
        throw new Error("The downloaded model failed its checksum, so it was discarded.");
      }
      fs.renameSync(partial, target);
      onProgress?.(model.bytes, model.bytes);
    } catch (error) {
      fs.rmSync(partial, { force: true });
      if (error.name === "AbortError") throw new Error("Download cancelled.");
      throw new Error(`Downloading ${model.name} failed: ${error.message}`);
    } finally {
      this.downloads.delete(id);
    }
  }

  cancel(id) {
    this.downloads.get(id)?.abort();
  }

  remove(id) {
    this.verified.delete(id);
    fs.rmSync(this.pathFor(id), { force: true });
  }
}

module.exports = { ModelStore };
