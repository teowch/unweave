# Unweave API Reference

All backend endpoints are served from the Flask app under the `/api` prefix.

Base URL in development:

```text
http://127.0.0.1:5000/api
```

## Health

### `GET /health`

Simple backend health check used by Electron startup and local development checks.

## Project and File Endpoints

### `GET /history`

Returns the library/history list from the current project store.

### `GET /project/<project_id>/status`

Returns the lightweight status payload for a project, including executed and available modules.

### `GET /project/<project_id>`

Returns the canonical project snapshot used by the editor.

Typical response includes:

- `history`
- `files`
- `project`
- `state`
- `status`

### `GET /waveform/<project_id>/<stem_name>`

Returns waveform JSON for a tracked file. If a tracked file is missing on disk, the backend may respond with `409` and a `consistency_checking` payload while repair is triggered.

### `GET /download/<folder_id>/<filename>`

Streams a tracked project file.

### `GET /zip/<folder_id>`

Creates and downloads a ZIP archive for the full project.

### `POST /zip-selected`

Creates and downloads a ZIP archive for selected tracks.

Payload:

```json
{
  "id": "project_id",
  "tracks": ["vocals.wav", "drums.wav"]
}
```

### `PATCH /project/<project_id>`

Send `{"name":"Night Drive"}` to rename a song. The display name must have 1 to 80 printable characters after trimming. The source filename stays unchanged. A project being processed returns HTTP 409.

### `POST /project/<project_id>/export`

Send a list of unique stem names from the project snapshot. For a WAV mix, set a gain between 0 and 1 and a pan between −1 and 1 on each part. Omit muted parts. The optional range contains start and end times in seconds.

```json
{
  "kind": "wav",
  "parts": [
    { "name": "bass_htdemucs_6s.bass.flac", "gain": 0.84, "pan": 0.2 }
  ],
  "range": [4, 12]
}
```

The response is 24-bit stereo WAV audio. Use `"kind": "zip"` for separate WAV files with no mix changes. The existing selected-stem download endpoint preserves the original bytes for full-length exports.

### `DELETE /delete/<folder_id>`

Deletes a project.

## Processing Endpoints

### `GET /modules`

Returns the available module list in API-friendly format.

### `GET /active`

Returns the current active processing snapshot:

```json
{
  "active_job": {}
}
```

### `POST /processing/<job_id>/cancel`

When the active snapshot reports `can_cancel`, a POST requests cancellation of a new import at the next processing boundary. HTTP 202 means the request was accepted. Other jobs and finished imports return HTTP 409.

### `POST /process`

Starts processing for an uploaded audio file.

Content type:

```text
multipart/form-data
```

Form fields:

- `file`
- `modules`: JSON array string
- `temp_project_id`
- Optional `name` for the display title

### `POST /process-url`

Starts processing from a remote URL. The optional `name` overrides the title from the link.

Payload:

```json
{
  "url": "https://example.com/audio",
  "modules": ["htdemucs_6s"],
  "temp_project_id": "temp_job_id"
}
```

### `POST /project/<project_id>/run-modules`

Runs additional modules against an existing project.

Payload:

```json
{
  "modules": ["htdemucs_4s"]
}
```

### `POST /unify`

Creates a unified file from selected tracks.

Payload:

```json
{
  "id": "project_id",
  "tracks": ["vocals.wav", "drums.wav"]
}
```

## Processing Recovery Endpoints

### `POST /processing/<job_id>/recover`

Recovers an interrupted processing job.

Payload:

```json
{
  "recoveryMode": "safe_resume"
}
```

Allowed values:

- `safe_resume`
- `rerun_from_source`

### `POST /processing/<job_id>/discard`

Discards a recoverable processing job and deletes its backing project state when appropriate.

### `POST /processing/<job_id>/acknowledge`

Acknowledge a completed processing job so it no longer appears in the global active-processing surface.

## SSE

### `GET /sse/<job_id>`

Subscribes to the processing event stream for a specific job ID.

Response type:

```text
text/event-stream
```

The exact event set is driven by the backend SSE manager, but this stream is used for progress, state transitions, and completion updates during processing and recovery flows.

## Settings and Hardware

### `GET /settings/system-info`

Returns runtime and hardware information used by the settings UI.

Typical fields include:

- `gpu_accelerated`
- `execution_provider`
- `gpu_name`
- `acceleration_message`

### `GET /gpu/setup-status`

Returns the last in-memory compatibility check. The desktop setup page receives installation progress over Electron IPC.

### `POST /gpu/re-setup`

Returns the running separator's verified device. To detect hardware and switch engines, use **Settings → System → GPU setup** in the installed desktop app.

## Related Docs

- [Project Overview](README.md)
- [Backend Guide](backend/README.md)
- [Frontend Guide](frontend/README.md)
