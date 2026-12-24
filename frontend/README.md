# Unweave Frontend

The frontend is a React 19 application built with Vite. It is the renderer UI used both in browser-based development and inside the Electron desktop shell.

## Responsibilities

- Upload files and submit URL processing requests
- Display the project library and project detail views
- Render the editor workspace for stems, waveform playback, volume, mute/solo, and pan controls
- Subscribe to backend SSE updates for long-running processing
- Surface settings and hardware/runtime information

## Setup

```bash
cd frontend
npm install
```

## Development

Run the Vite dev server:

```bash
npm run dev
```

Default URL:

- `http://localhost:5173`

In desktop development, Electron points at this renderer while the backend runs separately on `http://127.0.0.1:5000`.

## Production Build

```bash
npm run build
```

Build output goes to `frontend/dist/` and is bundled into Electron packages from there.

## Main Areas

- `src/App.jsx`: top-level route composition and app shell
- `src/components/`: feature UI such as upload, library, editor, settings, and current-processing views
- `src/hooks/`: playback and project data hooks
- `src/services/api.js`: REST client and environment-aware URL helpers
- `src/services/sse.js`: SSE subscription logic

## Import and selection checks

New imports default to **Six parts** (`htdemucs_6s`). The **In the mixer** selector
also offers **Four parts** and **Vocals and instrumental**. Expand **Extra parts**
to add vocal splits or an instrumental. The preview updates immediately and
required steps are automatic. Switching presets keeps compatible extras.
Use **Parts → Separate more** to try alternate models after import.
The selected preset runs first and opens in the mixer, including after recovery.
The app keeps the initial mix in the local profile alongside other mix settings.

Run `npm test` for dependency selection, previews and source validation. CI runs
these alongside lint and build. The desktop tests cover option loading,
retry, unavailable presets, extra parts, invalid URLs and actual
six-stem file processing. See [desktop E2E coverage](../tests/e2e/README.md).

## Editor Notes

The editor currently supports:

- a combined overview and per-part waveforms on a shared playback clock
- draggable loop ranges, practice speed and original comparison
- per-part volume, mute, solo, pan and lock controls with reset and undo
- local mix recall, waveform seeking and selection through the Parts dialog
- stereo WAV and selected ZIP downloads for a song or loop

## Related Docs

- [Songs and mixer](../docs/ui-redesign.md)

- [Project Overview](../README.md)
- [Backend Guide](../backend/README.md)
- [API Reference](../API_DOCUMENTATION.md)
