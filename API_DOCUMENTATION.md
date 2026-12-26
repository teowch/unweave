# Unweave API reference

The [Flask app](backend/api.py) serves the local library and runs one separation at a time. In development the base URL is `http://127.0.0.1:5000/api`. In the installed app, append `/api` to `window.electronAPI.backendUrl`. Electron chooses a loopback port and a session path at launch.

Paths below are relative to that base. Send JSON for request bodies except for the multipart file upload. File, ZIP, WAV and event responses use their own content types.

[Projects and files](#projects-and-files) · [Collections](#library-collections) · [Processing](#processing) · [Recovery](#recovery) · [Events](#server-sent-events) · [System](#settings-and-hardware)

## Health

### `GET /health`

Returns `{"status":"ok"}` in development. The packaged backend also returns `pid` and the verified `device`, such as `"cpu"` or `"cuda"`.

## Projects and files

### `GET /history`

Returns an array of songs. Each entry has `id`, `name`, `date` and `stems`, with `original` and `thumbnail` when available. Use `id` for both `<project_id>` and `<folder_id>` below. Use the returned filenames, including extensions, for downloads and exports.

### `GET /project/<project_id>`

Returns `project` (metadata), `files` (tracked paths and roles), `history` (the library entry), `state` (derived from the files) and `status`. The mixer's selected tracks and controls live in the local renderer profile.

### `GET /project/<project_id>/status`

Returns just `id`, `executed_modules`, `available_modules` and `original_file`. Use the available modules to populate **Separate more**.

### `PATCH /project/<project_id>`

Send `{"name":"Night Drive"}`. The trimmed display name must contain 1 to 80 printable characters. Returns `id` and `name` and keeps the original filename. An unfinished job on the song blocks renaming and deletion with HTTP 409.

### `DELETE /delete/<folder_id>`

Deletes the song's folder, project records, processing history and collection memberships. Confirm the user's intent before sending this request.

### `GET /waveform/<project_id>/<stem_name>`

Returns JSON with `duration`, `sample_rate`, `channels` and `peaks`. Each channel has a flat array of alternating minimum and maximum values. The server can compute missing waveform data from the audio.

### `GET /download/<folder_id>/<filename>`

Streams one tracked file. Untracked filenames return HTTP 404. If a tracked file is missing on disk, file, waveform and export requests can return HTTP 409 with `consistency_checking: true`. Refresh the project after the [repair event](#server-sent-events).

### `GET /zip/<folder_id>`

Downloads all tracked files in the project, including any tracked waveforms.

### `POST /zip-selected`

Downloads a ZIP of selected full-length files, preserving their original bytes.

```json
{
  "id": "project_id",
  "tracks": ["vocals_htdemucs_6s.vocal.flac", "drums_htdemucs_6s.drums.flac"]
}
```

### `POST /project/<project_id>/export`

Send a nonempty `parts` array with unique names from `history.stems`. Optional `range` is `[start, end]` in seconds. Omit it to render the full song.

```json
{
  "kind": "wav",
  "parts": [
    { "name": "bass_htdemucs_6s.bass.flac", "gain": 0.84, "pan": 0.2 }
  ],
  "range": [4, 12]
}
```

| `kind` | Per-part fields | Response |
| --- | --- | --- |
| `wav` | `name`, `gain` from 0 to 1, `pan` from −1 to 1. Omit inaudible parts. | One 24-bit stereo WAV with the supplied gains and pans |
| `zip` | `name` only | A ZIP of separate 24-bit WAVs without mix changes |

The renderer uses `/zip-selected` for full-length ZIPs and `/export` for loop ZIPs and mixed WAVs. Invalid parts, gains, pans or ranges can return HTTP 400.

### `POST /unify`

Send the same `id` and `tracks` fields as `/zip-selected`. This combines the tracks into a new `.unified.wav` file in the project and returns `message` and `new_track`. Use `/export` to download a rendered mix.

## Library collections

### `GET /collections`

Returns an array of collections with `id`, `name` and ordered `songIds`. The built-in `favorites` collection comes first and supports adding and removing songs. The renderer builds **All songs** from `/history`. Each entry in `songIds` refers to a project ID.

### `POST /collections`

Send `{"name":"Friday set","songIds":["project_id"]}`. The song list is optional. Names must be unique ignoring case and contain 1 to 60 printable characters after trimming. **All songs** and **Favorites** are reserved. Returns HTTP 201 with the new collection.

### `PATCH /collections`

Send `{"order":["second_collection_id","first_collection_id"]}` to change the sidebar order. Include each custom collection ID exactly once. All songs and Favorites stay pinned. The response is HTTP 204. New collections appear at the end.

### `PATCH /collections/<collection_id>`

Send one change per request. The response contains the updated collection.

| Request body | Effect |
| --- | --- |
| `{"name":"Sunday set"}` | Renames a custom collection. |
| `{"add":["project_id"]}` | Appends new members. Existing members keep their positions. |
| `{"remove":["project_id"]}` | Removes memberships. Removing a nonmember has no effect. |
| `{"order":["second_id","first_id"]}` | Reorders the songs. Include every current member exactly once. |

### `DELETE /collections/<collection_id>`

Returns HTTP 204. Removing a collection preserves all projects and audio. Favorites cannot be renamed or deleted.

### Collection errors

Invalid edits and incomplete or duplicate orders return HTTP 400. An unknown collection returns HTTP 404. A name conflict or an attempt to add a missing song returns HTTP 409. Changes in a failed request roll back together.

## Processing

The renderer owns the waiting queue. The API runs one separation at a time. A typical client reads `/modules`, submits an import and monitors `/active` while the request is open. After success, refresh the project and [acknowledge completion](#recovery) before submitting the next job.

| Identifier | Where it comes from | Where to use it |
| --- | --- | --- |
| `temp_project_id` | Client-generated unique string for one new import | Initial event stream |
| Project ID | Import response `id`, event `new_id` or `active_job.job.project_id` | Library, files, additional modules and project event stream |
| Job ID | `active_job.job.id` | Cancel, recover, discard and acknowledge |

### `GET /modules`

Returns a JSON object with a `modules` array. Each module has `id`, `description`, `welcomeText`, `category`, `model`, `outputs`, `dependsOn` and `scores`. The [registry](backend/modules.py) defines the module IDs and dependencies.

| Module ID | Result | Requires |
| --- | --- | --- |
| `htdemucs_6s` | Vocals, drums, bass, guitar, piano and other | Original |
| `htdemucs_4s` | Vocals, drums, bass and other | Original |
| `vocal_instrumental` | Vocals and instrumental | Original |
| `lead_backing` | Lead and backing vocals | Vocals from `vocal_instrumental` |
| `male_female`, `male_female_secondary` | Two alternative duet splits | Vocals from `vocal_instrumental` |

### `POST /process`

Send `multipart/form-data`. The request stays open through separation.

| Field | Value |
| --- | --- |
| `file` | One audio file with a filename |
| `modules` | JSON array encoded as a form string, e.g. `["htdemucs_6s"]` |
| `temp_project_id` | Unique temporary channel ID, e.g. a UUID |
| `name` | Optional display title. Defaults to the filename without its extension. |

### `POST /process-url`

Send an HTTP or HTTPS link and a nonempty array of module IDs. Optional `name` overrides the title from the link. The server downloads one recording and runs separation in the same request.

```json
{
  "url": "https://example.com/audio.wav",
  "modules": ["htdemucs_6s"],
  "temp_project_id": "import-001"
}
```

A YouTube sign-in challenge returns HTTP 422 with `code: "youtube_verification_required"`. A local client can replace the source with a file or retry the link with optional `youtube_cookies`. This field contains Netscape-format text for the current attempt, never a file path. The server accepts up to 131,072 characters, only YouTube cookie domains and at least one current entry. Invalid input or a non-YouTube link with this field returns HTTP 400 with the same code. Keep cookie contents out of logs, examples and saved jobs.

For a direct YouTube video, the authenticated desktop response also lists available `youtube_browsers`. A user can retry with one `youtube_browser` value (`firefox`, `chrome` or `edge`). This requires the per-launch `X-Unweave-Desktop` header and cannot be combined with `youtube_cookies`. The engine opens a fresh temporary profile. The active snapshot includes `waiting_for_sign_in` while the browser is open. Cancellation releases the queue immediately. Ordinary retries and recovery do not reopen a browser.

### `POST /project/<project_id>/run-modules`

Send `{"modules":["htdemucs_4s"]}` to separate additional parts from the saved recording. The server skips completed modules. If work remains, it creates a new processing job and uses the existing project ID for events.

### Separation responses

| Status | Meaning and next step |
| --- | --- |
| 200 | File, URL and additional module requests return `message`, `id`, `stems`, `executed_modules` and `thumbnail` after separation. |
| 409 with `code: "job_already_active"` | Check `active_job`. If it is null, another operation may still be starting or cleaning up. Poll `/active` again. |
| 409 with `cancelled: true` | The server removed the cancelled import. |
| 422 with `unavailable: true` | A dependent vocal pass received silence. Open `project_id` to use the completed parts. |
| 500 with `recovery_job_id` | Refresh `/active` and recover the saved job to avoid duplicating the import. |

### `GET /active`

Returns `{"active_job":null}` when idle. Otherwise `active_job` contains `job`, `project`, `steps`, `overall_progress` and ordered `batches`. It can also include `model_download`, `can_cancel` and a `recovery` decision. A completed job remains visible until acknowledged. Waiting requests are local to the renderer.

### `POST /processing/<job_id>/cancel`

When `active_job.can_cancel` is true, request cancellation of a running new import. HTTP 202 with `{"stopping":true}` means cancellation will take effect at a processing boundary. Other jobs and finished imports return HTTP 409.

## Recovery

### `POST /processing/<job_id>/recover`

Read `active_job.recovery` before offering recovery. Send `{"recoveryMode":"safe_resume"}` or `{"recoveryMode":"rerun_from_source"}`.

- `canSafeResume` allows `safe_resume`. Keep completed batches and rerun the interrupted step.
- `canRerunFromSource` allows `rerun_from_source`. Remove the job's generated outputs and restart its saved plan. The worker reuses a saved original or downloads the persisted URL again if needed.

HTTP 200 returns the snapshot and recovery decision as the background worker starts. Follow `/active` for completion. An invalid mode returns HTTP 400, an unknown job returns HTTP 404 and an unavailable recovery choice returns HTTP 409.

### `POST /processing/<job_id>/discard`

For an interrupted **new import**, this deletes the project and its folder. For an interrupted **Separate more** job, this discards unfinished additions and preserves the existing song and completed parts. Returns `{"discarded":true}` on success.

### `POST /processing/<job_id>/acknowledge`

Acknowledges a completed job and returns its snapshot. This clears the completion from `/active` and keeps the song.

## Server-sent events

### `GET /sse/<job_id>`

Despite the route parameter name, the stream uses a **project channel**. Use `temp_project_id` for a new import and reconnect with `new_id` on `id_changed`. Use the project ID directly for **Separate more**, recovery and repair.

The response is `text/event-stream`. [SSEManager](backend/services/SSEManager.py) uses one queue per channel. Use a single reader and refresh `/active` after reconnecting.

| Event | Client action |
| --- | --- |
| `id_changed` | Reconnect to `/sse/<new_id>`. |
| `processing_updated` | Read `job_id`, `project_id` and `state`, then fetch `/active` for progress. |
| `repair_started`, `repair_completed`, `repair_failed` | Track consistency checks and reload the project after repair. |
| `error` | An unknown channel emits `{"message":"unknown job_id"}`. Check the latest project ID and snapshot. |
| `done` | Close the stream. Check the request or snapshot for the job outcome. |

## Settings and hardware

### `GET /settings/system-info`

Reports the running separator's `execution_provider`, `gpu_accelerated`, `gpu_name` and `acceleration_message` alongside runtime versions, FFmpeg availability and disk space.

### `GET /gpu/setup-status`

Returns the last in-memory compatibility check. The desktop setup page receives installation progress over Electron IPC.

### `POST /gpu/re-setup`

Returns `detected`, `current` and `change_needed` for the running engine. To detect hardware and switch engines, use **Settings → System → GPU setup** in the installed app.

[Project overview](README.md) · [Backend guide](backend/README.md) · [Frontend guide](frontend/README.md)
