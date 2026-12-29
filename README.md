# ScreenVault

**Free, Unlimited, Cross-Platform AI Screen Recorder & Meeting Assistant** for **Windows, macOS, and Linux** — inspired by ScreenApp.io, built local-first with zero watermarks, zero time limits, and zero required subscriptions.

---

## Features

### 1. Screen, Camera & Audio Recording
- **Unlimited Duration** — streams chunks straight to disk via Node `fs.WriteStream` (tiny RAM footprint even for multi-hour 4K recordings).
- **Zero Watermarks** — clean exports up to **4K (60 fps)**.
- **Capture Modes:**
  - Full screen or specific window + **System Audio Loopback** (Windows / macOS / Linux) + Microphone + **Webcam Picture-in-Picture Bubble** (circle / rounded / square, corner selector, mirror toggle — baked directly into the recording).
  - Camera Only.
  - Audio / Voice Memo Only with live VU meter.
- **Studio Controls:** Pause & resume, live mic mute, live camera toggle, countdown timer (0/3/5s), floating HUD bar, system tray, and **global hotkeys** (`Ctrl/Cmd+Shift+R` stop/start, `Ctrl/Cmd+Shift+P` pause/resume).

### 2. Automatic Transcription & Speaker Diarization
- **100% Free Local Offline Whisper** powered by `@huggingface/transformers` (ONNX q8 — no API key, no C++ compiler, runs on Win/Mac/Linux!).
  - Models: `tiny`, `tiny.en`, `base`, `base.en`, `small`, `small.en`.
- **Optional Cloud Whisper:** OpenAI Whisper, Groq Whisper Large v3 Turbo, or any OpenAI-compatible endpoint.
- **100+ Languages** + Translate-to-English mode.
- **Speaker Diarization** with inline speaker renaming & switching.
- **Timestamped & Auto-Synced** — click any sentence to jump straight to that moment in the video/audio; inline editing & manual line insertion.

### 3. AI Summaries, Meeting Notes, Chapters & Ask AI Chat
- **Works 100% Offline out of the box** via the built-in NLP engine (TL;DR, Key Highlights, checkable Action Items, Decisions, Open Questions, automatic Chapters, Sentiment, and Markdown Meeting Minutes).
- **Optional LLM Upgrade:** Connect **Ollama** (100% free local LLMs including vision models like `llava`), **Google Gemini**, **OpenAI GPT-4o**, **Groq**, or any OpenAI-compatible endpoint.
- **Interactive "Ask the Recording" Chat** with clickable `[MM:SS]` timestamp citations.
- **Visual Frame Analyzer:** Extract video keyframes via bundled FFmpeg and analyze slides/code/UI screens with multimodal AI.

### 4. Editing, Library & Search
- **Full-Text Search** across titles, tags, notes, AI summaries, and spoken transcript lines.
- **Folders, Tags, Starred, Trash & Restore**, Grid/List views, drag-and-drop import.
- **Timeline Trimmer** with visual audio waveform, playhead snapping, Save Trimmed Copy or Replace Original.
- **Custom Player** with playback speed (0.75×–2.5×), live CC subtitle overlay, and timeline bookmarks.

### 5. Imports, Exports & Instant Sharing
- **Import** local video/audio files (`MP4, WebM, MOV, MKV, AVI, MP3, WAV, M4A, OGG, FLAC`) or public direct URLs (+ automatic `yt-dlp` support for YouTube/Vimeo/Loom links if installed).
- **Media Exports (Bundled FFmpeg):** `MP4 (H.264)`, `WebM (VP9)`, `GIF`, `MP3`, `WAV` — with optional **burned-in subtitles** and resolution scaling.
- **Document & Subtitle Exports:** `PDF`, `Word (.docx)`, `SRT`, `VTT`, `TXT`, `Markdown (.md)`, `JSON`, and **Standalone Interactive Web Player (.html)**.
- **Instant Local Share Server:** Toggle sharing on any recording to spin up a LAN share link with byte-range video streaming + synced clickable transcript — zero cloud uploads.

---

## Quick Start (Development)

```bash
npm install
# Ensure Electron, FFmpeg, and esbuild binaries are downloaded (npm 11+):
node node_modules/electron/install.js
node node_modules/ffmpeg-static/install.js
node node_modules/esbuild/install.js

# Run in production mode
npm start

# Or run with hot reload
npm run dev
```

## Building Standalone Installers

```bash
# Windows (NSIS installer + Portable .exe)
npm run dist:win

# macOS (DMG + ZIP for Intel & Apple Silicon)
npm run dist:mac

# Linux (AppImage + .deb)
npm run dist:linux
```

Installers are written to the `release/` folder. A ready-to-use GitHub Actions workflow is also included at `.github/workflows/build.yml` to build all three platforms automatically.

---

## Platform Permissions Notes

- **Windows:** Screen capture and system audio loopback work out of the box.
- **macOS (14.2+):** Grant **Screen Recording**, **Microphone**, **Camera**, and **System Audio** in *System Settings → Privacy & Security*. Required `Info.plist` usage descriptions are pre-configured in `electron-builder.yml`.
- **Linux:** X11 works natively; Wayland uses PipeWire / `xdg-desktop-portal`.

## License

MIT — Free forever for personal and commercial use.
