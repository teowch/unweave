# Unweave backend

[api.py](api.py) starts a single Flask process for the library, audio separation, exports and recovery. The [API reference](../API_DOCUMENTATION.md) describes the HTTP requests, job states and server-sent events (SSE).

## Run the API

Follow the Python and FFmpeg steps in [Development setup](../README.md#development-setup). With `backend/.venv` active, run the server from the repository root.

```sh
python backend/api.py
```

Open [the health endpoint](http://127.0.0.1:5000/api/health) and check for `{"status":"ok"}`. To start Flask, Vite and Electron together, use `npm run dev` from the root instead.

### Configuration

| Variable | Development behavior |
| --- | --- |
| `PORT` | Flask port, default `5000`. The desktop development launcher sets this to `5000`. |
| `FRONTEND_PORT` | Adds the renderer's local port to the allowed origins. Defaults to `5173`. |
| `FLASK_DEBUG` | Set to `true` for standalone development. The launcher disables debug mode. |
| `LIBRARY_PATH` | Defaults to `Library/` at the repository root. Use an absolute path for a separate library. |
| `UPLOAD_PATH` | Defaults to `backend/uploads/`. **Use a dedicated scratch directory.** The file service removes files in this directory on startup. |
| `AUDIO_SEPARATOR_MODEL_DIR` | Optional existing directory for cached model files. |
| `UNWEAVE_FFMPEG` | Directory containing both FFmpeg and ffprobe. Setting it disables the `PATH` fallback. |
| `UNWEAVE_DEVICE` | Use `cpu` to force CPU or request `cuda`, `rocm` or `mps` with the matching runtime. Startup verifies the device. |

Without `UNWEAVE_FFMPEG`, [FFmpeg discovery](utils/ffmpeg_setup.py) checks `backend/vendor/ffmpeg/<platform>/` first and then `PATH`. Platform directories include `win32`, `darwin_arm64` and `linux`. Missing either executable stops startup.

The [packaged sidecar](../electron/sidecar.js) sets `ELECTRON_MODE=1`, `UNWEAVE_SESSION`, a loopback port and profile-specific paths. Leave these desktop startup settings to Electron. [engine.py](engine.py) starts the packaged interpreter with the selected runtime. See the [release guide](../docs/desktop-release.md) for engine installation and diagnostics.

## Library and persistence

[services/container.py](services/container.py) creates the repositories, applies [schema migrations](persistence/db.py) and wires the services used by the [route blueprints](routes/).

| Location | Contents |
| --- | --- |
| `Library/.unweave/metadata.db` | SQLite projects, tracked files, collections, memberships, processing jobs and batches |
| `Library/<project_id>/` | Original audio and separated tracks, FLAC by default for new stems |
| `Library/<project_id>/waveforms/` | Precomputed waveform peaks |
| Renderer profile | Mix controls, loop, playback position, preferences and recent results |

When the projects table is empty, the [legacy importer](persistence/import_legacy.py) reads existing project folders and optional `metadata.json` files. Subsequent library and project requests use [SQLite snapshots](persistence/project_catalog.py). If a tracked file goes missing, the [project routes](routes/projects_routes.py) can start a consistency check and return HTTP 409. Repair refreshes the file inventory from disk. It cannot recreate deleted audio.

The [collection repository](persistence/collection_repository.py) stores sidebar order and per-collection song order separately. **Favorites** has a permanent row. **All songs** comes from history. Removing a collection deletes its memberships, and deleting a project removes it from every collection. Reorders require a complete list of current IDs and run under a write lock.

On Windows, a successful ZIP download can log `Failed to clean up ZIP` with `WinError 32` while the response still has the temporary archive open. [FileService](services/FileService.py) retries cleanup of leftover files in `UPLOAD_PATH` at the next startup. The project's audio stays in the library.

## Separation and recovery

1. [Audio routes](routes/audio_routes.py) validate imports and allocate a project ID. The renderer keeps waiting requests in memory and submits them one at a time.
2. [AudioService](services/AudioService.py) resolves dependencies from [modules.py](modules.py) and records the batch plan. For links it saves the plan before download and marks the download complete only after the original and its metadata are in the project.
3. [AudioProcessor](AudioProcessor.py) loads one model per pass, verifies the outputs and releases the model even on failure. All six models run on PyTorch. ONNX Runtime is installed for compatibility. [model-lock.json](model-lock.json) specifies the download URL, size and digest for each model file.
4. The service updates batch progress and project files as work proceeds. A `processing_updated` event tells the renderer to fetch `GET /api/active`. The event channel uses the project ID after the temporary import ID changes. [Processing actions](../API_DOCUMENTATION.md#recovery) use the persisted job ID.

Initial download failures and ordinary **Separate more** errors release the active slot. A silent prerequisite vocal track also leaves completed parts available. Interrupted work and recoverable separation failures use the saved batch plan. Safe resume keeps completed steps. Rerunning from source resets this job's batches. Discarding an interrupted new import removes its project, while stopping an interrupted **Separate more** request preserves the song.

### Link imports

The downloader uses `yt-dlp[default]` from [requirements-base.txt](requirements-base.txt). For YouTube, put Node.js 22+ or Deno 2.3+ on `PATH`. Both are enabled in the downloader. See the [yt-dlp runtime guide](https://github.com/yt-dlp/yt-dlp/wiki/EJS).

[YouTube verification](services/youtube.py) supports one-time desktop browser sign-in and a manual cookie file. Run the desktop app with `npm run dev` to enable browser sign-in during development. The [window helper](services/youtube_window.py) creates a fresh temporary profile and opens YouTube. After the browser closes, yt-dlp uses only this profile. The helper removes it when the download finishes or its connection to the engine closes. On cancellation, an open browser window must close before the helper can remove the profile. A forced shutdown of the helper can leave temporary files behind.

The saved job contains the source URL. Recovery can reuse a downloaded original or retry that URL anonymously. See [link import responses](../API_DOCUMENTATION.md#processing).

## Processing concurrency

Processing routes reserve admission before creating folders or SSE channels.
Concurrent file/URL submissions, additional modules, recovery, and discard return
HTTP 409 while another operation is starting, running, or finishing cleanup.
Recovery shares the reservation between its HTTP response and worker, releasing
it only after both finish. Project IDs include a random suffix so same-second
uploads cannot reuse an earlier project folder.

Each live processing attempt also has an ownership token. Nested failure handlers
and final cleanup only modify or release their own attempt. They cannot overwrite
or unregister a newer retry of the same persisted job.
SSE retries likewise receive a fresh channel. A delayed subscriber from an older
attempt cannot remove the replacement channel when its stream closes.

Admission and ownership are process-local, matching the desktop application's
single backend process. SQLite's unique-active-job constraint remains the durable
backstop. Multiple backend worker processes would require shared admission.

## Tests

Use [requirements-test.txt](requirements-test.txt) in a fresh CPU environment on Windows or Linux. It includes the CPU dependency set. Run from the repository root with the environment active.

```sh
python -m pytest backend/tests -q
```

Tests use temporary fixtures and substitute inference and URL downloads. Importing the routes still initializes the service container. To isolate startup too, point `LIBRARY_PATH` and `UPLOAD_PATH` at separate temporary directories as [CI](../.github/workflows/ci.yml) does. For real inference and forced interruption, see the [desktop tests](../tests/e2e/README.md).

[Project overview](../README.md) · [Frontend guide](../frontend/README.md) · [API reference](../API_DOCUMENTATION.md)
