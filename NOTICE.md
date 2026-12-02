# Notices

Lalia is a fork of [OpenWhispr](https://github.com/OpenWhispr/openwhispr), MIT License,
Copyright (c) 2024 OpenWhispr Team. Two of its macOS helpers live on in `native/`:
the Globe key listener (`globe-listener.swift`) and the fast-paste helper
(`fast-paste.swift`). Everything else was rewritten.

Lalia builds and bundles these third-party works:

| Work | License | Where |
|---|---|---|
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) v1.9.6, with one patch (`scripts/patches/`) | MIT, Copyright (c) 2023-2026 The ggml authors | `whisper-server`, built from source |
| [Electron](https://www.electronjs.org) | MIT | the app runtime |
| [React](https://react.dev) | MIT | bundled into the pages |
| [Geist and Geist Mono](https://vercel.com/font) | SIL Open Font License 1.1 | bundled fonts |

Speech models are downloaded on request from
[ggerganov/whisper.cpp on Hugging Face](https://huggingface.co/ggerganov/whisper.cpp)
(OpenAI Whisper weights, MIT License) and checked against pinned SHA-256 sums.
