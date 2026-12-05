<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.png">
  <img alt="Lalia" src="docs/brand/banner-light.png">
</picture>

Lalia is dictation for macOS that stays on your Mac. Hold <kbd>fn</kbd>, say what you want to write, let go, and the text appears wherever your cursor is: an email, a chat, a code editor, a terminal.

There's no account and no subscription. Lalia doesn't send telemetry or check for updates. Your voice is turned into text on your own Mac, by [whisper.cpp](https://github.com/ggml-org/whisper.cpp) running on its GPU. The app only goes online when you ask it to: to download a speech model, to reach an AI endpoint of your own, or, if you pick Apple's speech engine, for macOS to fetch Apple's speech model the first time.

The name is Greek: *λαλιά* means speech.

## What it does

- **Hold to talk.** Hold <kbd>fn</kbd> (or right <kbd>⌥</kbd>, <kbd>⌘</kbd> or <kbd>⌃</kbd>) while you speak. Let go and the text is pasted.
- **Hands-free.** Tap the key once instead of holding it. Lalia keeps listening until you tap again. <kbd>Esc</kbd> cancels.
- **Or a shortcut.** If you'd rather not hold a key, set a shortcut such as <kbd>⌥</kbd> <kbd>Space</kbd>: press it once to start and again to stop.
- **Your clipboard is put back.** After pasting, Lalia restores what you had copied before, images included. The one exception is anything an app marked private, like a password from your password manager: Lalia never reads that, so it isn't restored either.
- **Dictionary.** Teach it names and terms ("Siobhan", "Kubernetes"), spelled the way you want them, and set fixes for words it keeps mishearing.
- **History.** Recent dictations are kept on your Mac so you can copy one again. They're erased after a week by default; you can keep them longer, shorter, or turn history off.
- **Optional AI cleanup.** A language model can tidy up punctuation and remove "um"s. It's off until you turn it on. It can run on your Mac with Apple Intelligence, or through your own [LiteLLM](https://docs.litellm.ai) proxy.

## Privacy and security

Lalia was written to be safe to run on a work laptop. Here is what that means in practice:

- **Nothing leaves your Mac by default.** Speech-to-text runs locally, and the app never contacts a server on its own: no update checks, no analytics, no crash reports.
- **The microphone is on only while you dictate.** It opens when you press the key and closes when you let go, so the orange microphone dot in the menu bar always tells the truth.
- **The speech engine is private to Lalia.** `whisper-server` is built from pinned whisper.cpp source, not downloaded as a binary. It listens on `127.0.0.1` only, on a random port, and Lalia patches it so every request must carry a secret that changes at each launch. A web page in your browser can't use it, and Lalia checks that the server answering is really its own.
- **Models are checked.** Each speech model has a pinned SHA-256. It's checked when the model downloads and again the first time it's used after each launch. A file that doesn't match is deleted, never loaded.
- **Your own AI endpoint, on your terms.** Endpoints must use HTTPS. Plain HTTP is allowed only for `localhost`. The API key is stored encrypted, with a key macOS keeps in your Keychain, and it's tied to the server you saved it for: if the endpoint address changes, the key isn't sent. Redirects aren't followed, so a key can't be passed on to another host.
- **The windows can't reach the internet.** The interface runs in Chromium's sandbox with a strict Content Security Policy, and every network request a window makes is blocked. The few things that go online (model downloads, your endpoint) are handled in one place, in the main process.
- **Locked-down runtime.** The packaged app turns off Electron's Node.js entry points (`RunAsNode`, `NODE_OPTIONS`, the inspector) and checks the integrity of its own code. It ships with no npm packages at runtime.
- **Files stay yours.** Settings, history and the encrypted key are readable only by your user account. Deleted history is overwritten on disk, not just unlinked.
- **What you dictate isn't logged.** The log records what happened ("dictation done, 4.5 s"), never what you said.
- **Pasting stays safe.** Lalia puts the text on the clipboard marked as temporary, so clipboard managers skip it and it doesn't sync to your other Apple devices. If an AI cleanup comes back looking like an answer instead of your words (much longer, or with new line breaks a terminal could run), Lalia pastes your original transcript instead. Press <kbd>Esc</kbd> while it's working and nothing is pasted.

If AI cleanup is on, the text of each dictation (never the audio) goes to the model you picked. With Apple Intelligence that model is on your Mac. With LiteLLM it's wherever your proxy sends it. If you also pick LiteLLM for transcription, the audio goes to your endpoint too.

## Requirements

- A Mac with Apple silicon (M1 or later), macOS 13 Ventura or later.
- About 150 MB of disk for the recommended speech model.
- For the Apple Intelligence options: macOS 26 with Apple Intelligence turned on, and Lalia built with the macOS 26 SDK (Xcode 26 or later). Elsewhere those options are greyed out, with the reason, and the rest of Lalia works as usual.

## Install

There are no signed downloads yet, so build Lalia yourself. It takes about five minutes.

You'll need Node.js 24 or later, the Xcode Command Line Tools (`xcode-select --install`) and CMake (`brew install cmake`).

```sh
git clone https://github.com/cyruspastelero/lalia.git
cd lalia
npm ci
npm run dist
```

This compiles whisper.cpp and Lalia's small Swift helpers, builds the app, and puts a `.dmg` in `release/`. Open it and drag Lalia to Applications.

The build is signed ad hoc, not with an Apple Developer ID. A Mac you built it on opens it without fuss. If you copy it to another Mac and macOS refuses, open System Settings → Privacy & Security and click **Open Anyway**.

## First run

Lalia opens a short setup:

1. **Microphone.** macOS asks once.
2. **Accessibility.** Lalia needs this to notice the <kbd>fn</kbd> key and to paste for you. Switch Lalia on in System Settings → Privacy & Security → Accessibility.
3. **Speech model.** Pick one and download it. **Base** (148 MB) is quick and accurate for English. The very first start prepares the GPU, which can take half a minute. After that it's ready in a fraction of a second.
4. **Try it** in the box on screen.

Lalia then lives in the menu bar. Click the λ for your last dictation, settings, or to quit.

### Speech models

| Model | Size | Good for |
|---|---|---|
| Tiny | 78 MB | The fastest. Fine for short English notes. |
| Base | 148 MB | Everyday English. Recommended. |
| Base, multilingual | 148 MB | 99 languages. |
| Small / Small, multilingual | 488 MB | More accurate, a little slower. |
| Large Turbo, compact | 574 MB | Close to the best accuracy, 99 languages. Needs 8 GB of memory. |
| Large Turbo | 1.6 GB | The best accuracy, 99 languages. Needs 16 GB of memory. |

Models load when you start talking and unload after ten quiet minutes to free memory.

## Using Apple Intelligence

On macOS 26 with Apple Intelligence on, Lalia can use Apple's on-device models:

- **Cleanup:** Settings → AI cleanup → Model runs → *On this Mac (Apple Intelligence)*.
- **Transcription:** Settings → Speech to text → Transcribe → *On this Mac, with Apple*. macOS downloads its speech model the first time, the same way built-in Dictation does.

Both run on your Mac. Lalia asks macOS at launch whether they're ready and only lets you pick them when they are. These options are new and haven't been tried on a macOS 26 Mac yet; if one misbehaves, switch back to Whisper and please open an issue.

## Using LiteLLM

[LiteLLM](https://docs.litellm.ai/docs/simple_proxy) is a small proxy that gives many model providers, local or hosted, one OpenAI-style API. Point Lalia at it and you choose where cleanup (and, if you like, transcription) happens.

A local setup with [Ollama](https://ollama.com):

```yaml
# litellm.yaml
model_list:
  - model_name: cleanup
    litellm_params:
      model: ollama/llama3.2
      api_base: http://localhost:11434
```

```sh
pip install 'litellm[proxy]'
litellm --config litellm.yaml --port 4000
```

Then, in Lalia, turn on **AI cleanup**, set **Model runs** to *With LiteLLM*, enter `http://localhost:4000`, click **Save and connect**, and pick `cleanup`. If your proxy has a master key, put it in the API key field.

Any OpenAI-compatible server works the same way: Ollama itself (`http://localhost:11434/v1`), LM Studio, vLLM, or a hosted API over HTTPS.

## Development

```sh
npm ci
npm run build:native    # Swift helpers into build/bin
npm run build:whisper   # whisper-server from pinned source into build/bin
npm start               # build the pages and run the app
npm run check           # typecheck and tests
```

The tests run against real dependencies: a real local HTTP server for the endpoint client, real SQLite for history, and the real `whisper-server` with a real model transcribing speech made with `say`. Set `LALIA_TEST_MODEL` to a `ggml-*.bin` file, or download Base in the app first. Without a model, the whisper tests are skipped. Set `LALIA_TEST_DOWNLOAD=1` to also test a real model download (78 MB).

How the code is laid out:

| Path | What's there |
|---|---|
| `electron/main.js` | Startup, windows, menu bar, and the IPC handlers, each checked against the window that's allowed to call it |
| `electron/lib/` | One file per job: `dictation` (the state machine), `whisperServer`, `models`, `litellm`, `appleAI`, `paste`, `hotkeys`, `history`, `settings`, `secrets`, `endpointPolicy` |
| `src/pill/` | The recording pill: microphone capture as 16 kHz WAV, the level meter |
| `src/app/` | The Lalia window: Home, History, Dictionary, Settings and the first-run setup |
| `native/` | Swift helpers: key listener, paste, and the Apple Intelligence bridge |
| `scripts/` | Builds for whisper.cpp and the Swift helpers, and Lalia's one patch to whisper.cpp |

## Credits

Lalia began as a fork of [OpenWhispr](https://github.com/OpenWhispr/openwhispr) by the OpenWhispr team. Its Globe-key listener and paste helper are still here, and much of what Lalia knows about dictation on macOS came from reading their code. Speech recognition is [whisper.cpp](https://github.com/ggml-org/whisper.cpp) by the ggml authors, running OpenAI's Whisper models. The typeface is [Geist](https://vercel.com/font). Full notices are in [NOTICE.md](NOTICE.md).

## License

[MIT](LICENSE).
