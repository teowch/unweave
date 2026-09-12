---
status: regression_tests_added
trigger: "Investigate issue: recovery-prompt-during-model-download"
created: 2026-04-02T00:00:00-03:00
updated: 2026-09-11
---

## Current Focus

hypothesis: fixed; live processing jobs are now tracked in-process so recovery promotion only applies to orphaned running rows
test: confirm the first-time model download flow no longer opens recovery in the real app
expecting: active-job hydration should keep the job state as `running` during download and processing, while stale rows still become recoverable after restart
next_action: optional cold-cache model-download verification; cached-model desktop and real interruption tests now cover the processing/recovery flow

## Symptoms

expected: Starting a process that triggers a first-time model download should keep the project in a valid in-progress/download state and should not show the recovery prompt.
actual: Once model download starts, the recovery prompt appears because the backend sees the project as interrupted.
errors: No explicit stack trace provided yet. Main known signal is backend interruption detection firing during model download.
reproduction: Use a model that has not been downloaded before, start processing, wait until the model download begins, observe recovery prompt appearing.
started: Current bug. User believes the download-model path was never mapped in interruption/recovery handling.

## Eliminated

## Evidence

- timestamp: 2026-04-02T00:08:00-03:00
  checked: backend/persistence/processing_job_repository.py, backend/services/ProjectService.py, backend/routes/audio_routes.py, frontend/src/App.jsx
  found: `GET /api/active` calls `ProjectService.get_active_processing_job_snapshot()`, which calls `get_recoverable_job_snapshot()` before returning an active running job.
  implication: simply hydrating active processing can trigger recovery classification.

- timestamp: 2026-04-02T00:09:00-03:00
  checked: backend/persistence/processing_job_repository.py
  found: `get_recoverable_job_snapshot()` updates the newest job with `state = 'running'` to `awaiting_recovery` unconditionally, with no heartbeat, timeout, or process-liveness check.
  implication: any in-flight job can be marked recoverable even when still executing.

- timestamp: 2026-04-02T00:09:30-03:00
  checked: backend/tests/test_recovery_service.py
  found: existing coverage explicitly expects a stale running job to be promoted, but the fixture/setup does not encode a staleness threshold; promotion currently happens on any read.
  implication: the current tests lock in the buggy behavior and will need to be narrowed to true stale jobs.

- timestamp: 2026-04-02T00:16:00-03:00
  checked: backend/services/ProjectService.py, backend/services/AudioService.py, backend/routes/audio_routes.py, backend/persistence/processing_job_repository.py
  found: introducing a process-local active-job registry lets the backend distinguish live work in this process from orphaned persisted `running` rows left behind after restart/crash.
  implication: recovery promotion can remain available for stale jobs without interrupting first-time model downloads or active processing.

- timestamp: 2026-04-02T00:21:00-03:00
  checked: backend/tests/test_recovery_service.py, backend/tests/test_processing_jobs.py, backend/tests/test_audio_service_sqlite.py
  found: focused backend tests passed after the change, including new coverage that a live running job with download progress remains `running`, and existing stale-running recovery coverage still passes.
  implication: the code-level regression is fixed and the stale-job recovery path still works.

## Resolution

September follow-up: automated desktop tests now verify live processing stays out
of recovery, then interrupt real inference and exercise safe resume, rerun, and
discard. These tests reuse model caches; a fresh model download remains outside
their guarantees. Concurrent polling tests also cover the interval between a
running-row commit and registration of its live owner.

root_cause: `ProjectService.get_active_processing_job_snapshot()` read through repository recovery logic that unconditionally promoted the latest persisted `running` job to `awaiting_recovery`. During first-time model download, the frontend hydrates `/api/active` while the job is legitimately still running, so that read path falsely marked it interrupted and opened the recovery prompt.
fix: Added process-local tracking for live job IDs in `ProjectService`, marked jobs active for URL download and module processing execution, and changed active snapshot resolution to promote `running` jobs into recovery only when they are not active in the current backend process. Added regression coverage for live-running and stale-running cases.
verification: `backend/.venv/Scripts/python.exe -m pytest backend/tests/test_recovery_service.py`; `backend/.venv/Scripts/python.exe -m pytest backend/tests/test_processing_jobs.py`; `backend/.venv/Scripts/python.exe -m pytest backend/tests/test_audio_service_sqlite.py`
files_changed: ["backend/services/ProjectService.py", "backend/persistence/processing_job_repository.py", "backend/services/AudioService.py", "backend/routes/audio_routes.py", "backend/tests/test_recovery_service.py", "backend/tests/test_processing_jobs.py"]
