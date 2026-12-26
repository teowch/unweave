# Unweave Studio

Unweave separates a recording into tracks you can mix, loop and export on your computer. Mute the guitar to practise with the band, compare your mix with the original or take individual tracks into another audio editor.

[Download for Windows x64 or Apple Silicon](https://github.com/teowch/unweave/releases/tag/v0.2.0-beta.3) · [Installation and disk space](docs/desktop-release.md) · [User guide](docs/ui-redesign.md) · [Run from source](#development-setup)

![Unweave mixer with the Night Drive demo](docs/screenshots/studio/mix.png)

## Unweave Studio 0.2.0 beta 3

- **Windows x64** · The installer includes Python. On first launch, choose CPU (399 MB) or, on a compatible NVIDIA system, CUDA (3.16 GB).
- **Apple Silicon** · The experimental DMG includes Python and the engine. [Install FFmpeg](docs/desktop-release.md#installing-on-apple-silicon) first and start with the recommended CPU setting. Apple GPU acceleration is experimental.

Both downloads are unsigned. Check the SHA-256 digest against the release checksum file. The beta uses a separate library from the alpha. See the [release guide](docs/desktop-release.md) for driver requirements and backup instructions.

Models download on first use. Once the engine and models are installed, you can separate local files offline. Importing a link requires a network connection and depends on the source website.

## Try a first mix

1. Open **Songs → Add song** and choose **Use demo** for *Night Drive*, a 16-second recording. You can also choose one file or paste a link.
2. Leave **Six parts** selected and choose **Separate song**. The first run downloads about 55 MB of model files.
3. In **Processes**, open the song under **Completed**. Mute a track, set a **Loop** and switch between **My mix** and **Original**.
4. Open **Export**. Choose **My mix · WAV** for one stereo file with your changes or **Separate stems · ZIP** for individual tracks without mix changes.

See the user guide for [Favorites and ordered collections](docs/ui-redesign.md#favorites-and-collections) and [one-time YouTube verification](docs/ui-redesign.md#when-a-link-needs-verification).

## Repository guide

| Area | Where to start |
| --- | --- |
| Songs, import, playback and export | [User guide](docs/ui-redesign.md) and [React renderer](frontend/README.md) |
| Local processing, SQLite and recovery | [Flask backend](backend/README.md) and [HTTP and event reference](API_DOCUMENTATION.md) |
| Desktop startup and packaging | [Electron shell](electron/) and [release guide](docs/desktop-release.md) |
| Automated checks | [CI workflow](.github/workflows/ci.yml) and [desktop tests](tests/e2e/README.md) |

## Development setup

For desktop development, use Node.js 24 with npm, Python 3.12 and both FFmpeg and ffprobe. Make the audio tools available on `PATH` or use a [local FFmpeg directory](backend/README.md#configuration). GPU acceleration is optional.

- On Apple Silicon, use native arm64 Python and install libsamplerate. See the [Mac build notes](docs/desktop-release.md#apple-silicon).
- On Ubuntu, the [CI workflow](.github/workflows/ci.yml) installs `ffmpeg`, `libsndfile1` and `libsamplerate0-dev` before the Python dependencies.

Run the following commands from the **repository root**. Use `python3.12` in place of `python` if needed.

```sh
npm ci
npm --prefix frontend ci
npm --prefix electron ci
python -m venv backend/.venv
```

Activate the environment in your shell.

| Shell | Command |
| --- | --- |
| Windows PowerShell | `.\backend\.venv\Scripts\Activate.ps1` |
| Windows Command Prompt | `backend\.venv\Scripts\activate.bat` |
| macOS or Linux | `source backend/.venv/bin/activate` |

Install **one** dependency set in the fresh environment. The CPU test set includes the CPU runtime and pytest.

| Target | Command from the repository root |
| --- | --- |
| Windows or Linux CPU | `python -m pip install -r backend/requirements.txt` |
| Windows or Linux CPU with tests | `python -m pip install -r backend/requirements-test.txt` |
| Windows or Linux NVIDIA CUDA | `python -m pip install -r backend/requirements-win-linux.txt` |
| Apple Silicon, CPU by default, experimental MPS | `python -m pip install -r backend/requirements-macos.txt` |
| Linux x86-64 AMD ROCm | `python -m pip install -r backend/requirements-rocm.txt` |

## Running in development

```sh
npm run dev
```

The [launcher](scripts/dev.cjs) starts Flask at `http://127.0.0.1:5000` and Vite at `http://localhost:5173`. It opens Electron after [API health](http://127.0.0.1:5000/api/health) and the renderer respond. If either port is busy, it exits without stopping existing processes. Press Ctrl+C to stop the session. Set `UNWEAVE_DEVTOOLS=1` to open detached Chromium DevTools.

To restart Electron without restarting the servers, run `npm start` on Windows. On macOS or Linux, use separate terminals for `python backend/api.py` with the environment active and `npm --prefix frontend run dev`. Once both servers are ready, run `npm --prefix electron run dev` in another terminal.

For a Git Bash shortcut, run this once from the repository root and add the printed alias to `~/.bashrc`.

```bash
printf "alias unweave='node \"%s/scripts/dev.cjs\"'\n" "$PWD"
```

### Where your work is stored

- **Library** holds originals, separated tracks and waveforms in project folders. SQLite stores project metadata, collection membership and order, and processing records in `Library/.unweave/metadata.db`. Include this hidden directory when backing up the library.
- **Profile** holds mixes, playback positions, preferences and recent results. Development uses the repository's `Library/` and a separate Electron profile (`%APPDATA%\unweave-studio-dev` on Windows). The installed Windows app keeps its library and profile under `%APPDATA%\unweave-studio`.
- **Waiting requests** live in the open app. Quitting clears them. Work that has already started may be [recoverable](docs/ui-redesign.md#processes-and-recovery).

### Start with an empty development library

Close the development app and run `npm run dev -- --reset` or `unweave --reset` with the Git Bash alias. Check the displayed path and enter `y` to confirm. Press Enter to cancel.

**Reset permanently deletes the development `Library/` folder without a backup.** This removes songs, tracks, collections and the SQLite database. The app then opens with a new, empty library. Profile preferences and the installed app's library stay intact. Reset is disabled when `LIBRARY_PATH` is set.

## Tests

Run these checks from the repository root with the CPU test environment active. The unit tests simulate inference and downloads. See [backend test isolation](backend/README.md#tests) to keep startup separate from your development library.

```sh
npm --prefix frontend run lint -- --max-warnings=0
npm --prefix frontend test
npm --prefix frontend run build
node --test tests/engine.test.cjs tests/queue-close.test.cjs
python -m pytest backend/tests -q
```

Desktop tests run Electron and real separation. Uncached models download on demand. See [E2E setup and diagnostics](tests/e2e/README.md) for isolation, screenshots and traces.

| Command | Coverage |
| --- | --- |
| `npm run test:e2e:smoke` | Generated WAV, separation, playback, restart and recovery |
| `npm run test:e2e:recovery` | Interrupted link imports from a local server, resume, rerun and discard |
| `npm run test:e2e` | Full desktop suite, including both checks above, the queue, mixer and settings |
| `npm run test:e2e:youtube` | Optional live YouTube recovery scenarios |

## Production builds

Use Node.js 24, PowerShell 7 and Windows x64. From the repository root, install the three npm dependency sets as shown in [Development setup](#development-setup), then run the build.

```powershell
npm --prefix electron run dist:win
```

The build stages its own Python runtime and writes the installer to `dist-electron/release/`. See [release checks and experimental native builds](docs/desktop-release.md#building-and-testing) for packaging details and hardware tests.
