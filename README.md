# Unweave

Unweave is a local-first desktop app for separating songs into parts, practising a loop and exporting a mix. Choose **Add song** to open a file or link, or try **Night Drive**, the built-in demo.

![Unweave mixer with the Night Drive demo](docs/screenshots/studio/mix.png)

## Windows beta

[Download Unweave Studio for Windows x64](https://github.com/teowch/unweave/releases/tag/v0.2.0-beta.2) · [Setup, compatibility and release checks](docs/desktop-release.md)

The 133 MB installer includes Python. On first launch choose CPU (399 MB) or NVIDIA CUDA (3.16 GB). Each model downloads once on first use. This unsigned beta installs alongside the alpha with a separate local library.

## What It Does

- Separate uploaded audio files into stems with `audio-separator` and related model backends.
- Download and process supported URLs, including video/audio sources handled by `yt-dlp`.
- Keep project and file state locally so the editor, library, and recovery flows can operate without cloud services.
- Follow the current separation, reorder waiting requests and open completed mixes in **Processes**.
- Loop a passage, adjust each part and compare the result with the original recording.
- Export a stereo WAV or a ZIP of selected parts.
- Package the frontend, backend, Python runtime, and supporting assets into an Electron build.

## Project Layout

- `frontend/`: React 19 + Vite renderer UI.
- `backend/`: Flask API, audio pipeline, project services, and utilities.
- `electron/`: desktop shell, backend sidecar startup, preload bridge, packaging config.
- `dist-electron/`: packaged Electron outputs.
- `docs/`: screenshots and supporting project assets.

## Documentation Index

- [Songs, separation, mixer and settings](docs/ui-redesign.md)

- [Backend Guide](backend/README.md)
- [Frontend Guide](frontend/README.md)
- [API Reference](API_DOCUMENTATION.md)

## Prerequisites

- Node.js 22.12+ and npm
- Python 3.12 and a virtual environment at `backend/.venv`
- FFmpeg and ffprobe on PATH or in the backend vendor folder
- An appropriate graphics driver for hardware acceleration

## Development Setup

### 1. Install Node Dependencies

At the repo root:

```bash
npm install
```

In the frontend:

```bash
cd frontend
npm install
```

In Electron:

```bash
cd electron
npm install
```

### 2. Set Up the Backend Environment

```bash
cd backend
python -m venv .venv
```

Activate it:

```bash
# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate
```

Install backend dependencies:

```bash
# Choose one in a fresh environment
pip install -r requirements.txt            # Windows or Linux CPU
pip install -r requirements-win-linux.txt  # NVIDIA CUDA
pip install -r requirements-macos.txt      # Apple Silicon
pip install -r requirements-rocm.txt       # AMD ROCm on Linux
```

These platform files include the shared backend dependency set from `requirements-base.txt`.

## Running in Development

From the repository root, run the desktop app with one command.

```bash
npm run dev
```

The launcher starts Flask on `http://127.0.0.1:5000` and Vite on `http://localhost:5173`, then opens Electron when both respond. Close the window on Windows or press Ctrl+C to stop the session. If either port is busy, the launcher exits and leaves existing processes alone.

Development uses the repository's `Library/` folder and a separate Electron profile (`%APPDATA%\unweave-studio-dev` on Windows). Set `UNWEAVE_DEVTOOLS=1` to open detached Chromium DevTools at startup.

For a Git Bash shortcut, run this once from the repository root and add the printed alias to `~/.bashrc`.

```bash
printf "alias unweave='node \"%s/scripts/dev.cjs\"'\n" "$PWD"
```

### Start with an empty development library

Close the development app and run `unweave --reset` in Git Bash or `npm run dev -- --reset` from the repository root. Check the displayed path and enter `y` to confirm. Press Enter to cancel.

**Reset permanently deletes the development `Library/` folder without creating a backup.** This removes the songs, separated tracks and SQLite database in that folder. The app then opens with a new, empty library. Preferences and the installed app's library stay intact. Reset is disabled when `LIBRARY_PATH` is set.

### Running the servers and desktop separately

To keep both servers running between desktop restarts, run `npm start` from the repository root. Once both servers are ready, run the Electron shell in a second terminal.

```bash
cd electron
npm run dev
```

## Desktop E2E Test

Run `npm run test:e2e:smoke` for the generated-audio desktop smoke test, or
`npm run test:e2e:recovery` to download generated audio from a local URL, interrupt
inference, and verify safe resume, rerun from source, and discard.
`npm run test:e2e` runs these tests and the Songs queue and preferences scenario. Use `npm run test:e2e:youtube` for optional
live YouTube coverage. Cached model weights are required to run without internet.
See [E2E setup and diagnostics](tests/e2e/README.md) for prerequisites, isolation,
and failure artifacts.

## Production Builds

Use Node 24, PowerShell 7 and Windows x64. From the repository root run the following commands.

```powershell
npm ci
npm --prefix frontend ci
npm --prefix electron ci
npm --prefix electron run dist:win
```

The installer is written to `dist-electron/release/`. See the [release guide](docs/desktop-release.md) for tests, dependency locks and experimental builds.

## Architecture Summary

- `frontend/` handles library, upload, editor, and settings UI.
- `backend/` exposes REST and SSE endpoints for project state, processing, downloads, recovery, and system info.
- `electron/` manages the desktop window, startup mode, backend sidecar lifecycle, and custom protocol/file access.

The current migration direction is to use SQLite as the source of truth for project and file metadata while audio artifacts remain on disk.

## Notes

- The root `npm run start` command is for backend + frontend development, not packaged Electron output.
- The Electron package version is defined in [electron/package.json](electron/package.json).
- API endpoints are documented in [API_DOCUMENTATION.md](API_DOCUMENTATION.md).
