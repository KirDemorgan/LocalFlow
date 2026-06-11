<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="LocalFlow" width="420">
  </picture>
</p>

> Local-first voice dictation with smart formatting. Hold a key, speak, release — polished text appears at your cursor in any app. No cloud, no subscription, your voice never leaves your machine.

[![CI](https://github.com/OWNER/localflow/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/localflow/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/OWNER/localflow?include_prereleases)](https://github.com/OWNER/localflow/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS-lightgrey)

*Read this in [Russian / по-русски](README.ru.md).*

## Why

[Wispr Flow](https://wisprflow.ai) nailed the UX of voice dictation — but it is cloud-based and subscription-only. LocalFlow reproduces that experience entirely offline:

- **Mixed Russian + English speech** is a first-class scenario: say «запусти докер композ» and get `Запусти docker compose.`
- **Smart formatting** by a local LLM: punctuation, paragraphs, direct speech, removal of filler words, spoken commands ("new line", "comma").
- **Personal dictionary**: your terms (libraries, products, names) are hinted to the recognizer, passed to the formatter, and deterministically enforced in the output.
- **Private by design**: the only network requests are model downloads from Hugging Face.

## How it works

```
   hold F9          release
      |                |
      v                v
 +---------+      +---------+      +-----------------+      +------------+
 |  mic    | ---> |  ASR    | ---> |  LLM formatter  | ---> |  paste at  |
 | capture |      | Whisper |      |  Qwen3 + guard  |      |  cursor    |
 +---------+      +---------+      +-----------------+      +------------+
                       ^                   ^
                       |                   |
                  +----------------------------+
                  |     your dictionary        |
                  +----------------------------+
```

Electron UI + Python sidecar (faster-whisper, llama.cpp). Models run on NVIDIA GPU when available, CPU otherwise — selected automatically.

## Installation

Grab the installer for your OS from [Releases](https://github.com/OWNER/localflow/releases):

- **Windows 10/11**: `LocalFlow-Setup-x.y.z.exe`
- **macOS (Apple Silicon)**: `LocalFlow-x.y.z.dmg` — unsigned for now: right-click → Open on first launch, and grant Microphone + Accessibility permissions.

On first run, open the **Models** tab and download a recognition model (recommended: Whisper Large v3 Turbo) and optionally the Qwen3 formatter.

### Build from source

```bash
# engine (Python 3.12/3.13)
cd engine
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"

# app (Node 22+)
cd ../app
npm ci && npm run build && npx electron .
```

## Usage

| Action | How |
|---|---|
| Dictate | **Hold F9**, speak, release |
| Long dictation | **Tap F9** to start, tap again to stop |
| Cancel | **Esc** while recording |
| Add a term | Dictionary tab, or speak it and fix once |

## Models

| Model | Purpose | Size | Notes |
|---|---|---|---|
| Qwen3-ASR 1.7B | speech-to-text | ~2.5 GB | recommended on GPU: best ru/en code-switching, built-in punctuation, dictionary terms biased right in ASR |
| Qwen3-ASR 0.6B | speech-to-text | ~1.0 GB | lighter Qwen3-ASR for weaker hardware |
| Whisper Large v3 Turbo | speech-to-text | ~1.6 GB | recommended on CPU, good ru/en code-switching |
| Whisper Medium / Small | speech-to-text | 1.5 / 0.5 GB | for weaker hardware |
| Qwen3 1.7B | formatting | ~1.1 GB | punctuation, paragraphs, spoken commands |
| Qwen3 4B | formatting | ~2.5 GB | better Russian punctuation |

Qwen3-ASR runs on a bundled llama.cpp runtime (downloaded once, ~260 MB). Planned: **GigaAM-v3** (best pure-Russian quality).

## Privacy

- Audio is processed in memory and never written to disk.
- Dictation history is a local SQLite database; retention is configurable, one-click wipe.
- No telemetry. Network access only for model downloads and (optional) update checks.

## Status & roadmap

Active development. Done: core dictation, model manager, Qwen3-ASR engine, LLM formatting, dictionary, settings UI, history, onboarding. Next: GigaAM-v3 engine, installers, macOS port, streaming preview. Details: [docs/TZ.md](docs/TZ.md) (Russian).

## License

MIT
