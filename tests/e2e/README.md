# Desktop E2E tests

From the repository root:

```sh
npm install
npm run test:e2e
```

Run `npm run test:e2e:smoke` for the short generated-audio test, or
`npm run test:e2e:recovery` for the three local URL interruption scenarios below.
Use `npm run test:e2e:youtube` for the same scenarios with a live YouTube song.

Use Node.js 20 or newer. Install the frontend and Electron dependencies and the backend Python runtime
as described in the root README first. The default interpreter is
`backend/.venv/Scripts/python.exe` on Windows or `backend/.venv/bin/python`
elsewhere; `E2E_PYTHON` can override it. No Playwright browser download is needed:
the test uses the project's Electron executable.

The test uses separate ports (15000 for Flask, 15173 for Vite), so the development
app can stay open. Override them with `E2E_BACKEND_PORT` and `E2E_FRONTEND_PORT`
if needed. The test refuses to reuse existing servers. Run on a desktop session (Linux CI requires a display,
for example Xvfb).

## What it verifies

One test starts the real Flask API, Vite renderer, and Electron application. It
generates a four-second stereo WAV, uploads it through the UI, selects the
default `htdemucs_6s` preset, and runs real inference. It reads `/api/active` while the
job runs to exercise the recovery/hydration regression, checks the six expected
stem files, opens the editor, loads a waveform, and exercises playback, mute,
and the Hide context-menu action (including its locked state).
It then restarts both Flask and Electron and verifies the project persists and
can still be opened and played. Finally it seeds an interrupted job in the test
database, clicks Rerun From Source in the actual recovery dialog, and verifies
real inference completes and playback still works. Uncaught renderer errors fail the test.

Before processing, the smoke test temporarily mocks only the module catalog to
verify load failure, retry, an empty catalog, and a missing default preset. It
then restores the real endpoint, checks preset/Custom dependency selection and
invalid URL feedback, and captures import screenshots at 900×600 and 1400×900.
Processing, separation outputs, playback, and recovery are not mocked. The synthetic tone
checks pipeline integration, not perceptual separation quality. The test allows
15 minutes for processing and 20 minutes overall; the first run may download
model weights. Existing model caches are reused, so this is not a guaranteed
cold-download test. The recovery fixture does not simulate an actual crash;
packaged installers and abrupt-termination cleanup are not covered.

The GPU installer is deliberately outside this test: an isolated setup marker
selects the already-installed runtime. Missing/broken runtime dependencies still
fail backend startup or inference.

## URL interruption scenarios

`url-recovery.spec.cjs` runs three independent tests against a temporary HTTP
server bound to loopback on an automatically assigned port. It serves a generated
90-second stereo WAV, with enough inference segments to observe a real interruption.
Each test submits the URL through Electron, downloads and
converts the entire track, selects four-stem then six-stem separation, and
force-kills only its own Flask process after the first module completes and the
second reports nonzero inference progress. It then closes Electron and restarts
both processes using the same isolated library. No job state is seeded or
rewritten by these tests.

- **Safe resume:** click Recover Project, finish processing, and prove the
  completed first batch and its output hashes/mtimes are unchanged.
- **Rerun from source:** click Rerun From Source, finish both modules, and prove
  the first batch and its output files were regenerated while the downloaded
  original remained unchanged.
- **Discard:** click Discard and confirm Delete Project Folder, then verify the
  project directory, SQLite project/file/job/batch records, active job, and
  library card are gone.

All three assert that both recovery choices and Discard are offered after the
real interruption. Recovered projects must contain all ten stems and waveform
JSON files and open in the editor. Read-only SQLite snapshots, checksums,
screenshots, logs, and traces are kept in `test-results` for diagnosis.

The default suite needs no external audio service. Model weights must already be
cached to run without internet; uncached weights are downloaded by the real runtime.
`npm run test:e2e:youtube` uses `https://www.youtube.com/watch?v=433S3tuuB94` and
requires internet and working YouTube extraction. Set `E2E_SONG_URL` to override
the source in either mode. Upstream failures fail the live tests rather than being
skipped. Both modes allow 40 minutes per case. The GPU installer is excluded.

## Isolation and debugging

The library, SQLite database, uploads, audio fixture, setup marker, and Electron
profile live under the test's `test-results/.../workspace` directory. The app's
normal library, uploads, and setup marker are not used. Model downloads use the
audio-separator cache. Processes started by the test are stopped in teardown.

Results include `runtime.log` (backend, Vite, Electron, renderer),
`renderer-errors.json`, a final screenshot when a window is available, and
Playwright traces for each Electron launch. The workspace is retained for
inspection; Playwright clears the previous output directory on the next run.

```sh
npm run test:e2e:report
npx playwright show-trace test-results/<test-directory>/trace-1.zip
```

Electron automation uses Playwright's experimental Electron support:
https://playwright.dev/docs/api/class-electron
