# Unweave · Songs and mixer

The working app opens on Songs. Choose **Add song** to import a local file or link, or use **Night Drive** to try the full flow with a generated 16-second recording. The demo goes through the same local separation pipeline as an upload. A model may download on first use.

### Desktop captures

On Windows and Linux, drag the open space in [the title bar](screenshots/studio/window.png) to move the window. The Unweave logo and the icon-only Settings button stay in the top row on every screen. The second row pairs the page title with its actions. The back arrow sits beside the page title or song artwork. In the player, this row groups the song title, **My mix**, **Original** and **Export** above the waveform. Click a long title to read it in full and press Escape to collapse it.

On [Settings](screenshots/studio/settings-small.png), the second row shows **Settings** on the left and **Done** on the right. Changes apply immediately. Click **Done**, press Escape or click the gear again to return to the previous screen. Opening Settings pauses playback and preserves the import draft, mix controls and export selections. During desktop setup and interrupted job recovery, the gear stays visible while navigation is locked.

[Songs](screenshots/studio/songs.png) · [Add song](screenshots/studio/review.png) · [Separation](screenshots/studio/queue.png) · [Mixer](screenshots/studio/mix.png) · [Loop](screenshots/studio/loop.png) · [Original](screenshots/studio/original.png) · [Settings](screenshots/studio/settings.png)

## Songs

- Review the title and instruments before starting. **Six parts** is selected by default. Choose **Four parts** or **Vocals and instrumental** to change the preview. Leave the name blank for a link to use its title.
- Open [Compare separations](screenshots/studio/models.png) from **Add song** or **Parts → Separate more**. Start with the instrument or vocal part you want to practice. Each column in the [Tracks view](screenshots/studio/models-dark.png) explains why a preset fits that goal. **Six parts** lets you mute guitar or piano individually. **Four parts** keeps drums and bass separate while grouping guitar and piano in **Other**. Each sample waveform represents one adjustable track.
- Switch to [Model details](screenshots/studio/model-details.png) to compare filenames, required steps and reported scores, including the alternate duet model. Browsing leaves the mix untouched and downloads nothing. Use the back arrow or press Escape to return to your selections.
- Choose **Vocals and instrumental** for karaoke or to hear the voices alone. To sing lead while keeping the harmonies, add **Lead and backing vocal separation**. For a duet, **Male and female vocal separation** lets you practice one part with the other voice. Both splits use the vocal track from **Vocals and instrumental**. Unweave runs it automatically if needed, even when you choose a four- or six-part mix.
- Expand [Extra parts](screenshots/studio/advanced-separation.png) to add lead and backing vocals, male and female vocals, or an instrumental. Either vocal split includes the instrumental automatically. The instrumental option disappears if the preset already includes it. The file count and [summary](screenshots/studio/custom-separation.png) update as you choose. **Clear extras** keeps the preset.
- The selected preset opens in the mixer. [This example](screenshots/studio/extra-parts-small.png) opens four parts and makes all ten files available in **Parts**. Switching presets keeps compatible extras.
- Choose **Separate song** to start. For combinations, Songs shows the [current separation and pass number](screenshots/studio/advanced-progress.png). When the [song is ready](screenshots/studio/advanced-ready.png), a count beside an instrument indicates how many versions are available.
- Follow progress on Songs, or open an existing mix. Extra imports wait for the current job. Waiting files live in the open app and leave the queue when the window closes. The backend retains its recovery flow for interrupted work already underway.
- **Cancel** removes a waiting item immediately. For a new separation already running, cancellation finishes the current download or inference step, then removes the partial import. Existing projects and recovery jobs are excluded.
- Open a song anywhere on its row. Right-click, touch and hold, or press **Shift+F10** for rename and delete. The hint changes with the input method. Renaming changes the SQLite title and keeps the audio filenames intact.

## Listening and export

- The overview combines the active parts’ peak envelopes with their mixer gains. It is a visual guide. Phase cancellation and pan are calculated during audio playback and rendering.
- The original recording and the mix share a playback clock. **Original** keeps the mix intact. The panel below it returns to **My mix**.
- Mute, solo, volume and pan are available directly. Double-click a pan dial or tap its value to center it. **Reset mix** restores unity gain and centered pan for active parts and clears mute and solo. **Undo reset** brings the previous mix back.
- **Loop** places a range on the waveform. Drag the handles or move the range as a unit. Seeking outside it leaves the loop. There are no inferred verse or chorus labels.
- [Parts](screenshots/studio/parts.png) shows one row per instrument. Check a part to add it to the mix or uncheck it to remove it. The mixer menu calls this **Remove from mix**. Files stay available for download and ZIP export. A locked row must be unlocked in the mixer before removal or a version change.
- Use [Separate more](screenshots/studio/separate-more.png) in **Parts** to try another version, such as a four-part split after a six-part import or an alternate duet model. Required steps are included automatically. You can close the panel during processing. Progress appears next to Parts. When separation finishes, new results are available without changing the current mix.
- [Version selectors](screenshots/studio/part-versions.png) appear only where alternatives exist. Switching versions retains the current instrument controls. Previously saved mixes with multiple versions playing together retain individual controls until only one remains. ZIP export keeps each version selectable.
- **Export** previews the full song or the loop at normal speed. WAV renders the audible parts to 24-bit stereo with their gains and pans. Listening volume and practice speed are local playback preferences. Full-length ZIP files preserve the selected source bytes. Loop ZIP files contain cropped 24-bit WAVs without mix effects.
- The app saves position, mix controls, selected parts, speed and loop in the current browser or Electron profile. Copying a library to another device does not transfer these settings.

## Identity and preferences

Under **Settings → Appearance → Theme**, **Auto** follows your system by default. Choose [Light](screenshots/studio/settings-light.png) or [Dark](screenshots/studio/settings-dark.png) to keep a fixed theme. The interface and window controls update together. Unweave remembers the theme and accent separately when you reopen the app.

The Ribbon symbol and lowercase wordmark use dark ink in light mode and near-white in dark mode. The [app icon](screenshots/studio/ribbon.png) uses a white Ribbon on a charcoal tile with a fine gray edge. It stays monochrome across themes and accent colors.

Under **Mixer**, choose the pan control and row spacing, and turn instrument icons on or off. The framed [mixer preview](screenshots/studio/settings.png) reflects these choices along with the theme and accent. It uses sample waveforms and has no playback or mixing controls.

Open [System](screenshots/studio/system.png) to check GPU acceleration, FFmpeg, disk space, device information and software versions. **Refresh** reads the latest information. The desktop app keeps **Re-detect GPU** inside **GPU setup** because running setup can reinstall packages. Finish any active separation first.

The header and icons share the geometry in `frontend/src/assets/ribbon.js`. Run `node scripts/build-icons.cjs` to regenerate the browser icon in `frontend/public/unweave.svg` and the desktop icons in `electron/assets`. Set `ICON_BROWSER=chrome` to use an installed Chrome with Playwright.

## Verification

Run the frontend build, lint and unit tests from `frontend`. Run pytest against `backend/tests` using the backend environment. From the repository root, `npm run test:e2e -- --output test-results/studio` runs the desktop, Add song, Songs, Parts, Settings, window and URL recovery tests in isolated libraries. The default link tests use a local audio server.

## Earlier listening workspace

The following notes and screenshots document the September 2026 design before the current rebrand.

Implemented 2026-09-12. This is the first working redesign of the Library → Add song → Listen → Save stems journey. It retains the Unweave name, local processing architecture, and existing recovery contracts.

### Visual system

Charcoal surfaces, warm white text, one lavender action color, and muted instrument colors replace the neon treatment. The wordmark now uses a small branching-strand symbol, shared with the application favicon. Navigation becomes a compact rail in smaller windows. Library uses project rows, with readable dates and an explicit Open project affordance.

Following owner feedback, the player restores the original control-rich approach: 148px stem rows with instrument icons and visible volume, pan, mute, solo, lock, download, and remove controls. The colored waveforms and stem accents are retained. Filenames remain available in the browser, name tooltips, and export selection. Volume, pan, and seeking retain keyboard support. Mute and solo expose their pressed state.

### Behavior delivered

- A project opens with one coherent output set: six stems, four stems, or vocals/instrumental when available. Unknown results remain individual choices rather than being automatically combined. The grouping follows the current backend filename contracts; new naming formats require updating the resolver.
- The Outputs selector has been removed. The instrument browser is open by default, with instrument groups expanded and direct add/remove actions. It stays alongside the player even at the minimum supported window size and can be collapsed manually. The original track can also be compared from the browser.
- The transport is sticky above the stem rows, inside the same scroll viewport. Its timeline and every waveform share the same controls-column width, borders, and horizontal bounds. The playheads therefore align across scrolling, resizing, and browser visibility changes.
- Compare original exclusively plays the original audio while preserving the stem controls and play position. Returning to the mix restores its audible gains. Playback restarts from the beginning after reaching the end.
- Save stems defaults to the active stem set and downloads selected original files through the existing ZIP endpoint. It explicitly states that mixer controls do not alter those files. Failures are visible; the UI says a download was requested rather than claiming a confirmed save location.
- Library distinguishes loading, load failure, an empty library, and unmatched search. Import retains explicit presets, module dependency resolution, source validation, and recovery admission. Its main action remains accessible in a short window.

### Deliberately remaining work

Rendered mix export and durable mixer-session persistence are not implemented by this UI change. Mixer settings still reset when leaving and reopening a project. SQLite-backed sessions and a validated audio renderer should follow the existing implementation brief. There is no inert Export Mix button in this version.

Settings, model browsing, setup, and recovery inherit the new global colors but retain their existing layouts. Their deeper layout and copy pass remains separate. Practice looping is also still pending.

### Verification

The desktop smoke test covers real six-stem separation, default activation, actual audio advancement, mute/solo, keyboard volume adjustment, original comparison, seeking, lock/remove, output browsing, selected ZIP export, restart, and recovery rerun. Export checks that the ZIP contains exactly the selected file and that its bytes match the source stem. Normal (1400×900) and minimum (900×600) window screenshots cover import and listening; the native window decorations reduce the available renderer area.

The URL recovery suite exercises forced interruption followed by safe resume, rerun from source, and discard. See the task's final report for the latest run outcome. The UI test assertions use the new labels and verify transport reachability in the minimum window size.

Latest verification, 2026-09-12: production build, ESLint, and all 10 frontend unit tests pass. All three URL interruption-recovery cases pass. The final desktop smoke rerun passes after the dialog focus-restoration fix (32 seconds), including Escape/focus return and playback completion/restart. No renderer exceptions were reported by that run. Packaging and rendered mix audio parity were not evaluated.

Reviewed screenshots: [Listening](screenshots/redesign/listening-1400x900.png), [minimum window](screenshots/redesign/listening-900x600.png), [Library](screenshots/redesign/library.png), [Add song](screenshots/redesign/import-1400x900.png), and [Save stems](screenshots/redesign/save-stems.png). Screenshots use the smoke test's generated audio project.


Player revision, 2026-09-12: the owner preferred always-visible controls, instrument icons, and direct stem management over the compact rows and Outputs selector. This feedback supersedes the earlier compact-player direction. The extended desktop check verifies visible controls, keyboard pan/volume, pointer seeking, and timeline/waveform/playhead alignment at multiple positions with the browser open and closed and at 1400x900 and 900x600.

Revision verification: ESLint, production build, and the extended real desktop smoke test pass (34 seconds; no renderer exceptions). The smoke test also retains playback, mute/solo, original comparison, lock/remove, ZIP byte verification, reopening, and recovery-rerun coverage. Updated player screenshots replace the earlier compact-player previews.
