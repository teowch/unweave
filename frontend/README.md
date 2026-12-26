# Unweave frontend

The React 19 renderer runs in Electron and in a browser during development. See the [user guide](../docs/ui-redesign.md) for the workflow and the [API reference](../API_DOCUMENTATION.md) for request and event formats.

## Development

For the complete desktop app, follow [Development setup](../README.md#development-setup) and run `npm run dev` at the repository root. To work in a browser, start the [Flask API](../backend/README.md#run-the-api) separately and run these commands from the repository root.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://localhost:5173`. [api.js](src/services/api.js) uses `http://127.0.0.1:5000` by default. For a different backend port, set `VITE_BACKEND_URL` to the server origin without `/api` before starting Vite. Packaged Electron supplies its per-launch backend address through the [preload bridge](../electron/preload.js).

[main.jsx](src/main.jsx) uses browser history for Vite in a browser and hash routing in Electron. [App.jsx](src/App.jsx) owns navigation, library refreshes, processing state and recovery. Settings pauses playback while preserving the underlying screen and its selections.

## Feature map

| Screen | Route | Start here |
| --- | --- | --- |
| Songs | `/library` | [LibraryView](src/components/LibraryView/LibraryView.jsx) and [library helpers](src/services/library.js) |
| Add song | `/split` | [UploadView](src/components/UploadView/UploadView.jsx) and [module selection](src/services/moduleSelection.js) |
| Processes | `/processes` | [ProcessesView](src/components/CurrentProcessing/ProcessesView.jsx) and [queue hook](src/hooks/useSeparationQueue.js) |
| Mixer | `/mixer` opens the last song, `/library/:id` opens one song | [EditorView](src/components/EditorView/EditorView.jsx) and [track sources](src/services/parts.js) |
| Settings | `/settings` and `/system` | [Preferences](src/components/SettingsView/Preferences.jsx) and [system information](src/components/SettingsView/SettingsView.jsx) |

### Library and local state

- **Songs and collections** come from `/history` and `/collections`. The renderer joins them by project ID. [useCollections](src/components/LibraryView/useCollections.js) serializes edits and handles undo. Searching and sorting change the visible rows. Only explicit reorders change the saved order.
- **Mix and preferences** use the `unweave:` local storage keys in [studio.js](src/services/studio.js). Each project has one mix across all collections. The profile also stores recent songs and up to 25 completed results. A browser and Electron can share the development library while keeping different mixes.
- **Waiting requests** stay in renderer memory, including any selected files. The [quit prompt](src/components/common/QueueCloseDialog.jsx) works with [Electron's close handler](../electron/queue-close.js) to warn before losing them.

### Import and progress

**Six parts** (`htdemucs_6s`) is the default. **Four parts** and **Vocals and instrumental** are the other initial presets. The module selector retains compatible extras and inserts required passes. The first preset in the saved batch order determines the initial instruments, including after recovery. Use **Separate more** for alternate models.

New imports and [additional separations](src/hooks/useAdditionalSeparation.js) share a queue. [sse.js](src/services/sse.js) follows the temporary channel to the assigned project ID. Processing events and periodic polling refresh `/active`. [separationQueue.js](src/services/separationQueue.js) keeps jobs awaiting recovery out of the retry list to avoid duplicate imports.

For a YouTube verification error, **Stopped** offers a replacement file or a one-time retry with a local engine. The desktop app shows available browsers for a direct video link. Choosing one asks the engine to open a temporary profile. For manual retries, [youtube.js](src/services/youtube.js) checks the engine address and filters the chosen file to YouTube entries. The queue clears the browser choice and file reference after the attempt.

### Playback and export

[useProjectData](src/hooks/useProjectData.js) fetches waveform peaks through Flask. Electron streams audio from disk through [`unweave://audio`](../electron/protocol.js) with byte-range support for seeking. Browser development uses object URLs for downloaded blobs.

[useAudioPlayer](src/hooks/useAudioPlayer.js) keeps the original and stems on a shared playback clock. The mixer uses [listening.js](src/services/listening.js) to calculate audible levels and [parts.js](src/services/parts.js) to group versions by instrument. If backend output names change, check both helpers against [modules.py](../backend/modules.py).

[Export](src/components/EditorView/SaveStemsDialog.jsx) sends audible gains and pans to the WAV renderer. ZIP selection is independent of mute and solo. A full-song ZIP preserves the stored files through `/zip-selected`, while a loop ZIP uses `/project/<id>/export` for cropped WAVs.

## Checks

Run from the repository root. The build writes `frontend/dist/` for Electron packaging.

```sh
npm --prefix frontend run lint -- --max-warnings=0
npm --prefix frontend test
npm --prefix frontend run build
```

The Node tests cover service logic, including collection membership and ordering, import choices, queue handling, source selection and waveforms. [Desktop tests](../tests/e2e/README.md) exercise the UI, real separation, playback, export and recovery.
