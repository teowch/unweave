# Unweave Backend

The backend is a Flask API that owns audio processing, project/file lookup, waveform access, download/export endpoints, recovery flows, and SSE updates for the renderer.

## Responsibilities

- Accept file and URL processing requests
- Coordinate stem separation and follow-up module runs
- Expose the project library and project snapshots
- Serve tracked files, waveform JSON, and ZIP exports
- Publish long-running job progress over SSE
- Report system and GPU status to the desktop UI

## Important Directories

- `routes/`: Flask blueprints for projects, audio processing, SSE, and settings
- `services/`: orchestration, project/file access, SSE, and processing services
- `utils/`: FFmpeg, hardware, waveform, sanitization, and related helpers
- `requirements*.txt`: platform-specific dependency definitions

## Environment

- Python 3.12 and FFmpeg with ffprobe
- Virtual environment expected at `backend/.venv`

Set up:

```bash
cd backend
python -m venv .venv
```

Activate:

```bash
# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate
```

Choose a single accelerator for the environment. The shared requirements include CPU ONNX Runtime for compatibility. All six separation models run on PyTorch.

| Target | Command |
| --- | --- |
| CPU on Windows or Linux | `pip install -r requirements.txt` |
| NVIDIA CUDA | `pip install -r requirements-win-linux.txt` |
| Apple Silicon MPS | `pip install -r requirements-macos.txt` |
| AMD ROCm on Linux | `pip install -r requirements-rocm.txt` |

The Windows installer has its own [verified engine lock](../docs/desktop-release.md). For tests, install `requirements-test.txt` in a CPU environment.

## Running the API

```bash
python api.py
```

Defaults:

- Host: Flask default host
- Port: `5000`
- Health endpoint: `GET /api/health`

Optional environment variables:

- `PORT`: override the backend port
- `FLASK_DEBUG=true`: enable debug mode
- `ELECTRON_MODE=1`: marks packaged/sidecar execution and changes FFmpeg path resolution

## Core Route Groups

- `projects_routes.py`
  - history, project status, project snapshot, downloads, waveform, ZIP export, delete
- `audio_routes.py`
  - modules, active processing snapshot, process file, process URL, run modules, unify, recovery actions
- `sse_routes.py`
  - SSE stream subscription by job ID
- `settings_routes.py`
  - system info, GPU setup status, GPU re-detection

## Runtime Notes

- URL routes validate input and manage the HTTP/SSE boundary. `AudioService.process_url`
  owns the job, saves its batch plan before download, and delegates inference to
  `process_separation`. Recovery uses the same download-to-project helper.
- A download is complete only after its source file is in the project and its
  metadata is persisted. Nested execution failures finalize a job once, preserving
  the batch error. Initial download failures release the active slot; failures
  during separation or recovery return the job to the recovery flow.

- YouTube downloads require a supported JavaScript runtime on `PATH`: Node.js
  22+ or Deno 2.3+. Both are enabled in the downloader. Install or update the
  Python components with `python -m pip install -U "yt-dlp[default]"`; the default
  extras include YouTube's JavaScript challenge solver. See the
  [yt-dlp runtime guide](https://github.com/yt-dlp/yt-dlp/wiki/EJS).

- FFmpeg is resolved from bundled/vendor paths first, with a dev fallback to `static_ffmpeg`.
- The backend now reads project state from the current service layer instead of relying on ad hoc folder scans alone.
- Consistency repair is triggered on concrete missing tracked files, returning a `409` with `consistency_checking` metadata when applicable.

## Processing concurrency

Processing routes reserve admission before creating folders or SSE channels.
Concurrent file/URL submissions, additional modules, recovery, and discard return
HTTP 409 while another operation is starting, running, or finishing cleanup.
Recovery shares the reservation between its HTTP response and worker, releasing
it only after both finish. Project IDs include a random suffix so same-second
uploads cannot reuse an earlier project folder.

Each live processing attempt also has an ownership token. Nested failure handlers
and final cleanup only modify or release their own attempt; they cannot overwrite
or unregister a newer retry of the same persisted job.
SSE retries likewise receive a fresh channel; a delayed subscriber from an older
attempt cannot remove the replacement channel when its stream closes.

Admission and ownership are process-local, matching the desktop application's
single backend process. SQLite's unique-active-job constraint remains the durable
backstop. Multiple backend worker processes would require shared admission.

## Related Docs

- [Project Overview](../README.md)
- [Frontend Guide](../frontend/README.md)
- [API Reference](../API_DOCUMENTATION.md)
