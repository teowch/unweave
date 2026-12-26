# Desktop E2E tests

Follow [Development setup](../../README.md#development-setup) first. Use Node.js 24, the repository's Electron executable and a desktop session. On headless Linux, run under a display such as Xvfb. Playwright launches Electron directly, so you can skip the browser download.

Run the commands from the repository root. The full suite uses real inference and may download uncached models. The default URL recovery cases use generated audio from a local server.

| Command | What runs |
| --- | --- |
| `npm run test:e2e` | All desktop specs with one worker |
| `npm run test:e2e:smoke` | Generated WAV, six stems, playback, restart and seeded recovery |
| `npm run test:e2e:recovery` | Three real interruptions during local URL processing |
| `npm run test:e2e -- youtube-verification.spec.cjs` | Mocked verification and replacement file flow without an account or model |
| `npm run test:e2e:youtube` | Optional live YouTube versions of the three interruption cases |

To preserve older results, choose a new output directory before starting a run, for example `npm run test:e2e -- processes.spec.cjs --output test-results/processes`.

| Variable | Default |
| --- | --- |
| `E2E_PYTHON` | `backend/.venv/Scripts/python.exe` on Windows or `backend/.venv/bin/python` elsewhere |
| `E2E_BACKEND_PORT` | `15000` for Flask |
| `E2E_FRONTEND_PORT` | `15173` for Vite |

These ports let the development app stay open. Tests refuse to reuse existing servers.

## What it verifies

`window.spec.cjs` runs only on Windows and checks the integrated Windows title bar, including the
space reserved for native controls, the draggable region, navigation at
900 × 600, maximize, minimize, restore and shutdown. It checks that the
Settings gear stays in the title bar and that the page title and Done button
share the second row. It checks Auto, Light and Dark against the page and
native window colors, verifies that the selected theme survives reload, and
confirms that Ribbon stays monochrome as the accent changes.

`settings.spec.cjs` checks System and the comparison page at 900 × 600.
It opens **Compare separations** from Add song, checks alignment across presets,
track labels, selection indicators and the separate Model details table. It verifies
that Back and Escape restore the draft and its selected extras.
It also checks keyboard navigation, CPU and missing-data states, retry, and
the GPU setup explanation without running the installer.

`songs.spec.cjs` separates the bundled demo and queues another recording.
It checks draggable loop handles, appearance changes, saved mix controls,
rename and delete gestures, and cancellation. The mixer preview in Settings
must reflect the appearance choices without any interactive elements.
An analyser reads the Web Audio graph after panning to verify audio from
both the mix and the original. The original WAV must also be seekable and
report the expected 16-second duration through the Electron protocol.
Opening Settings pauses playback. Returning to the mixer or Export preserves
the mix and the selected tracks. The desktop test also checks WAV rendering and verifies that the selected
ZIP entry matches the stored stem byte for byte.

`import.spec.cjs` checks mixer presets, inline extra parts, the automatic
instrumental and the live preview. It verifies that alternate models stay out
of Add song, that extras survive a preset change and that they can be cleared
separately. It also checks multiple file drops, the full set of options in a
900 × 600 window, and the draft and scroll position after a visit to Settings.

`youtube-verification.spec.cjs` intercepts the link and file endpoints. It checks
that the initial request is anonymous, choosing a browser sends only its name,
invalid exports stay local, a cookie file retry sends
only synthetic YouTube entries and a subsequent plain retry omits them. Choosing
a replacement audio file preserves the title and preset. This test uses no live
YouTube service or real credentials.

`processes.spec.cjs` queues new songs and a Separate more request together. It
checks that window close and app quit both show the waiting count, that Escape
and Keep open preserve the queue, and that promoting or cancelling a request
works. It verifies the default vocal source, a manual override after restart,
and the player's position when the tracks scroll.

`parts.spec.cjs` uses the demo recording and runs the six-part and four-part models in sequence.
It checks that returning from **Compare separations** restores the Separate more dialog
with its selections and dependencies. It also checks background separation, version
changes, mix persistence, and independent ZIP choices in a temporary library.

`desktop.spec.cjs` starts the real Flask API, Vite renderer, and Electron application. It
generates a four-second stereo WAV, uploads it through the UI, selects the
default `htdemucs_6s` preset, and runs real inference. It reads `/api/active` while the
job runs to exercise the recovery/hydration regression, checks the six expected
stem files, opens the editor, loads a waveform, and exercises playback, mute,
and the Remove from mix action (including its locked state).

It then restarts both Flask and Electron and verifies the project persists and
can still be opened and played. Finally it seeds an interrupted job in the test
database, clicks Rerun From Source in the actual recovery dialog, and verifies
real inference completes and playback still works. Uncaught renderer errors fail the test.

Before processing, the smoke test temporarily mocks only the module catalog to
verify load failure, retry, an empty catalog, and a missing default preset. It
then restores the real endpoint, checks presets, extra parts and
invalid URL feedback, and captures import screenshots at 900×600 and 1400×900.
Processing, separation outputs, playback, and recovery are not mocked. The synthetic tone
checks pipeline integration, not perceptual separation quality. The test allows
15 minutes for processing and 20 minutes overall; the first run may download
model weights. Existing model caches are reused, so this is not a guaranteed
cold-download test. The recovery fixture does not simulate an actual crash;
packaged installers and abrupt-termination cleanup are not covered.

Development Electron skips packaged engine setup and uses the Python environment above. See [release checks](../../docs/desktop-release.md#building-and-testing) for installer and packaged engine coverage.

## URL interruption scenarios

`url-recovery.spec.cjs` runs three independent tests against a temporary HTTP
server bound to loopback on an automatically assigned port. It serves a generated
90-second stereo WAV, with enough inference segments to observe a real interruption.
Each test submits the URL through Electron, downloads and
converts the entire track, selects four parts with an extra instrumental, and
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
real interruption. Recovered projects must contain all six stems and waveform
JSON files, show five distinct parts with two vocal versions under **Show tracks**, and open the
four-part mix with vocal isolation selected. Immediately after the forced stop, the test reads a copy of the database
and its journal so SQLite can roll back an unfinished write without changing
the test library. Snapshots, checksums, screenshots, logs and traces are kept
in the selected output directory for diagnosis.

The default suite needs no external audio service. Model weights must already be
cached to run without internet; uncached weights are downloaded by the real runtime.
`npm run test:e2e:youtube` uses `https://www.youtube.com/watch?v=433S3tuuB94` and
requires internet and working YouTube extraction. Set `E2E_SONG_URL` to override
the source in either mode. Upstream failures fail the live tests rather than being
skipped. Both modes allow 40 minutes per case. The GPU installer is excluded.

## Isolation and debugging

Each test creates a `workspace/` under its output directory for the library, SQLite database, uploads, fixtures and Electron profile. Model downloads use the shared audio-separator cache. Teardown stops the processes the test started.

Depending on the spec, results include `runtime.log` (backend, Vite, Electron, renderer),
`renderer-errors.json`, a final screenshot when a window is available, and
Playwright traces for each Electron launch. The workspace is retained for
inspection. Playwright clears the selected output directory at the start of a run.

```sh
npm run test:e2e:report
npx playwright show-trace test-results/<test-directory>/trace-1.zip
```

Electron automation uses [Playwright's experimental Electron support](https://playwright.dev/docs/api/class-electron).
