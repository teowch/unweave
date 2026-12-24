# Product direction and initial workflow audit

Date: 2026-09-11

See [Songs and mixer](ui-redesign.md) for the current Unweave design, separation queue, playback controls and export formats. The original audit below records the earlier state.

Status: source-code audit, interactive screen proposal, and implemented import presets. The import screen has now been inspected through desktop E2E screenshots at 1400x900 and 900x600; its file processing and URL recovery paths passed. The owner selected music practice AND stem extraction for remixing. Runtime visual and keyboard verification remains pending: this session's browser inventory was empty and creating a local preview tab returned "Browser is not available: iab". The broader desktop audit and export verification remain pending.

## Product decision

Keep Unweave as the working name and retain the Electron/React/Flask architecture, SQLite metadata, on-disk audio, and tested processing/recovery pipeline. Build the next milestone around one complete journey: import a song, choose an outcome, separate, listen, and save usable audio.

The agreed audience and feature priorities are:

| Primary use | Main outcome | Subsequent priority |
| --- | --- | --- |
| Music practice | Hear or remove a part and play along | Loop a section, then evaluate speed controls |
| Remixing | Take selected stems into another tool | Convenient stem export and clear filenames |

Practice and remixing share one listening workspace. Do not introduce separate product modes. Model comparison remains an advanced capability rather than the main product identity. Section looping follows the complete import-to-export milestone; playback-speed changes need a separate audio-quality investigation.

## Findings grounded in current code

| Area | Evidence | Proposed change |
| --- | --- | --- |
| Import | `UploadView.jsx` selects every returned module on mount, including alternative models. | Present explicit output presets and put the dependency-aware module picker under Advanced. Never silently run all models. |
| Import failure | Failure to load modules is only logged to the console. | Show an actionable loading/error state with Retry; disable submission until options are available. |
| Progress | Upload copy says “Live progress is synced from the backend snapshot.” | Describe the actual stage and retained progress; put diagnostics behind Details. |
| Recovery | `RecoveryPrompt.jsx` provides resume, rerun, and destructive discard, with availability driven by backend data. | Preserve this behavior and confirmation; use consistent labels and explain what each action keeps or deletes. |
| Library | `LibraryView.jsx` shows “No tracks found.” both for an empty library and an unmatched search. | Give the empty library an import action; give unmatched search a clear-search action. |
| Listening | The editor already supports playback, seeking, volume, pan, mute, solo, and adding/hiding stems. | Make these existing controls the central experience; show the relevant output set together. |
| Session continuity | Mixer state lives in `EditorView` React state; active stems live in `useProjectData` state. | Define and persist a versioned per-project listening session if returning to a mix is part of the selected workflow. Keep durable metadata in SQLite. |
| Export | `EditorView.jsx` renders an “Export Mix” button without a handler. Individual stem downloads use available audio URLs. | Finish a real export flow. Clearly distinguish original stem files from a rendered mix that applies mixer controls. |
| Advanced browsing | `StemBrowser.jsx` combines result browsing and additional module execution. | Separate result selection from the command to generate more results, keeping access to existing capabilities. |

## Proposed first redesigned journey

1. **Library:** recent projects plus a prominent “Add song” action. A fresh install explains what the first separation produces.
2. **Add song:** file or URL input, then an outcome preset with its actual outputs. Initial candidates map to existing modules: vocals/instrumental, four stems, or six stems. Six stems (`htdemucs_6s`) is the owner-selected default. Advanced retains the current module choices and dependencies.
3. **Separate:** show the song name, current stage, overall progress, and completed steps. Avoid estimated completion times until there is credible timing data. An interruption preserves the tested recovery choices.
4. **Listen:** open the chosen output set, offer original-track comparison without unintentionally mixing the original over all stems, and keep transport and mute/solo controls prominent.
5. **Export:** choose original stem files or a rendered mix. Explain whether volume, pan, mute, solo, and master volume affect the chosen output. A successful export identifies the saved artifact and location.

Visual direction to test in the walkthrough: restrained surfaces, readable type, one accent for primary actions, consistent icons, and stable stem labels. Keep technical model names in Advanced and result details. `unweave-workflow.html` is an interactive proposal with import, listening, and export views. It uses sample data and illustrative waveforms; it neither processes nor plays audio nor writes exports. Normal desktop size is 1400×900 and minimum is 900×600 per `electron/config.js`; import screenshots at both sizes have since been inspected; other screens remain pending. The proposal is provisional pending that check.

## Refactors tied to the work

1. Extract active-job synchronization and recovery actions from `App.jsx` into a focused hook/controller. Preserve backend snapshot authority and current recovery contracts; cover out-of-order refreshes and reconnects if changing this logic.
2. Share preset/module dependency resolution between initial import and additional separation. Presets are explicit module selections, not another processing pipeline.
3. Define one mixer-session representation used by listening, persistence, and mix export. Specify effective gain and pan once to prevent exported audio disagreeing with playback.
4. Split result browsing from module execution inside the stem browser as those interfaces are redesigned.
5. Introduce shared spacing, color, focus, and control styles incrementally with the new screens.

Avoid a framework migration or backend rewrite without evidence of a problem those changes solve.

## Delivery and verification

The audience decision is complete. Use the screen proposal and [implementation brief](workflow-implementation.md) to deliver the journey in small increments, retaining the existing recovery E2E suite. Finish the runtime UI audit as soon as a browser or desktop surface is available.

The milestone is complete when a user can import a file or URL, deliberately choose outputs, recover an interrupted run, hear the desired parts, and save a usable result without inert controls. Extend the desktop smoke test through actual export, verifying the artifact exists and decodes; for rendered mixes, add a small deterministic audio test that proves muted stems and gain changes affect the result. Check keyboard access and small-window layout during visual verification.
