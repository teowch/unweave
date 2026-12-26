# Unweave Studio user guide

Start in **Songs**. For a first mix, choose **Add song → Use demo**. *Night Drive* is a generated 16-second recording that goes through the same local separation process as a file you import. A model may download on first use.

[Organize songs](#songs) · [Add a song](#add-song) · [Manage the queue](#processes-and-recovery) · [Mix and export](#listening-and-export) · [Settings](#identity-and-preferences)

This guide covers [beta 3 for Windows x64 and Apple Silicon](desktop-release.md). Some screenshots show earlier layouts.

## Desktop navigation

On Windows and Linux, drag the open space in [the title bar](screenshots/studio/window.png) to move the window. The Unweave logo and the icon-only Settings button stay in the top row on every screen. The second row pairs the page title with its actions. The back arrow sits beside the page title or song artwork. In the player, this row groups the song title, **My mix**, **Original** and **Export** above the waveform. Click a long title to read it in full and press Escape to collapse it.

On [Settings](screenshots/studio/settings-small.png), the second row shows **Settings** on the left and **Done** on the right. Changes apply immediately. Click **Done**, press Escape or click the gear again to return to the previous screen. Opening Settings pauses playback and preserves the import draft, mix controls and export selections. During desktop setup and interrupted job recovery, the gear stays visible while navigation is locked.

[Songs](screenshots/studio/songs.png) · [Add song](screenshots/studio/review.png) · [Separation](screenshots/studio/queue.png) · [Mixer](screenshots/studio/mix.png) · [Loop](screenshots/studio/loop.png) · [Original](screenshots/studio/original.png) · [Settings](screenshots/studio/settings.png)

## Songs

**All songs** shows the full library. Search by title or sort by date added, title or recently opened. Click a song to open its mix. **Mixer** returns to your last opened song.

Right-click a song, touch and hold it, or focus it and press **Shift+F10** to open its menu. Renaming changes the title everywhere and keeps the audio filenames. **Delete** removes the song and its files from the library and all collections after confirmation.

### Favorites and collections

Use the heart beside a song to save it to **Favorites**. Choose **+** beside **Collections** to create a set. Each collection has its own order, and a song shares one mix across all its collections.

- **Add a song.** Drag it onto a collection or open its menu and hover over **Add to collection**. Tap or press the right arrow to open the submenu. Checkmarks show where the song belongs. Click each collection to add or remove the song, then move away to close the submenu.
- **Select songs.** Use **Select** or **Ctrl+click** (**Command+click** on Mac) to pick individual songs. **Shift+click** selects a range from the last song you picked, or from the first displayed song if you haven't picked one yet. Hold **Ctrl** or **Command** with **Shift** to add a range. Press **Esc** to exit selection.
- **Add several songs.** Drag any checked song onto a collection. **Undo** removes only the new additions. You can also open **Add to collection** in the toolbar or right-click a checked song. Click a dash to add the remaining songs or a checkmark to remove the whole selection from that collection.
- **Edit a set.** Inside a custom collection, **Add songs** picks from your library. To import a new recording, use **Add song** in **All songs** or **Processes**. Use the pencil to rename or delete a collection. **Remove from collection** and deleting a collection both leave the songs and their mixes intact.
- **Copy a set.** Right-click a collection in the sidebar, touch and hold it, or focus it and press **Shift+F10**. Choose **Duplicate** to copy the songs in order. In **Favorites**, choose **Save as collection**. You can change the copy independently.

### Change the order

To reorder songs in a custom collection, clear the search, exit **Select** and choose **Set order**. Drag a song or click its handle for **Move up** and **Move down**. Other sorts and searches leave the saved order intact.

Drag a collection up or down the sidebar to reorder it. On touchscreens, drag the grip on its right edge. With a keyboard, focus the collection and press **Alt+↑** or **Alt+↓**. Unweave saves the order and offers **Undo** after a move. **All songs** and **Favorites** stay at the top.

## Add song

Choose one MP3, WAV, FLAC or OGG file, or select **Link**, paste an HTTP or HTTPS audio or video URL and choose **Use link**. Review the title before starting. Leave the title blank for a link to use the title from the source.

| Goal | Choose | Tracks in the initial mix |
| --- | --- | --- |
| Practise guitar or piano separately | **Six parts** (default) | Vocals, drums, bass, guitar, piano and other |
| Isolate rhythm parts | **Four parts** | Vocals, drums, bass and other, with guitar and piano grouped in other |
| Sing over a backing track | **Vocals and instrumental** | Vocals and instrumental |

Open [Compare separations](screenshots/studio/models.png) from **Add song** or **Separate more**. The [Tracks view](screenshots/studio/models-dark.png) shows one waveform per adjustable track. [Model details](screenshots/studio/model-details.png) compares filenames, required steps and reported scores, including the alternate duet model. Browsing downloads nothing. Use the back arrow or Escape to return to your selections.

Expand [Extra parts](screenshots/studio/advanced-separation.png) for an instrumental, lead and backing vocals, or male and female vocals. Both vocal splits use the vocal track from **Vocals and instrumental**, so Unweave includes that pass and its instrumental automatically. The [summary](screenshots/studio/custom-separation.png) updates as you choose. Switching presets keeps compatible extras. **Clear extras** keeps the preset.

Your preset determines which instruments open in the mixer. [This example](screenshots/studio/extra-parts-small.png) starts with four parts and makes all ten files available in **Manage stems**. Choose **Separate song** or, if another job is active, **Add to queue**.

## Processes and recovery

**Processes** shows the [current pass](screenshots/studio/advanced-progress.png) and overall progress. Expand **Details** to see the download and separation steps. You can open another mix while you wait.

- **Up next** combines new imports and **Separate more** requests. Drag to reorder waiting items or choose **Process next**. **Cancel** removes a waiting item immediately. On a running new import, cancellation finishes the current step and removes the partial import.
- **Stopped** offers **Retry** for failed requests. If a vocal track was silent, choose **Open saved parts** to use the completed tracks.
- **Completed** lists up to 25 recent results. Click a song to open the mix. **Show tracks** lists the [available parts](screenshots/studio/advanced-ready.png) and counts their versions. **Clear list** keeps the songs in the library.

### When a link needs verification

If YouTube asks for sign-in, open **Processes → Stopped**. For a direct video link in the desktop app, choose **Sign in to YouTube** and pick an available browser. Unweave opens YouTube in a new, temporary Firefox, Chrome or Edge profile. Sign in on YouTube, then close that window to retry once. On macOS, quit the temporary browser instance if closing its window leaves it running.

Use that window only for YouTube. The downloader reads cookies from the temporary profile and discards other domains before downloading. Unweave removes the profile after the download attempt. If you cancel, close the window to finish cleanup. Your usual browser profile stays separate. [yt-dlp warns that YouTube may restrict accounts](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies).

If the browser protects its session or YouTube still requires verification, choose **Use audio file** to keep your title and separation choices with a local recording. **Retry** tries the link again without cookies.

With a local engine, **Retry with cookies** lets you select your own Netscape-format YouTube `cookies.txt` for one attempt. The app reads files up to 1 MiB, filters out other sites and sends only YouTube entries to the local engine. The engine uses them in memory for that download. Keep the file private. Using your account this way may lead to YouTube restrictions.

### When separation is interrupted

In the desktop quit prompt, choose **Keep open** or press Escape to continue. **Quit now** interrupts the current separation and drops all waiting requests. When a recovery record exists, Unweave offers the available actions on the next launch.

| Action | What happens |
| --- | --- |
| **Recover Project** | Keeps completed steps and repeats the interrupted step before continuing. |
| **Rerun From Source** | Regenerates the results of this job from the original recording. A link may need another download if the original is unavailable. |
| **Discard → Delete Project Folder** | Permanently removes an interrupted new import and its files. |
| **Stop separation → Keep song and stop** | For **Separate more**, discards unfinished additions and keeps your song, mix and completed parts. |

## Listening and export

- The overview combines the active parts’ peak envelopes with their mixer gains. It is a visual guide. Phase cancellation and pan are calculated during audio playback and rendering.
- The original recording and the mix share a playback clock. **Original** keeps the mix intact. The panel below it returns to **My mix**.
- Mute, solo, volume and pan are available directly. Double-click a pan dial or tap its value to center it. **Reset mix** restores unity gain and centered pan for active parts and clears mute and solo. **Undo reset** brings the previous mix back.
- **Loop** places a range on the waveform. Drag the handles or move the range as a unit. Seeking outside it leaves the loop. Slow playback to 0.9×, 0.75× or 0.5× to practise a passage.
- Select an instrument under **Add to mix** to bring it into the mixer. Hover over a track and click **×** to remove it. Unlock a track before removing it or changing its version.
- Click the mix summary under the song title to open **Manage stems**. Use the checkboxes to change several tracks or download individual stems and the original recording.
- Choose **Separate more** in the mixer to try another version, such as a four-part split after a six-part import or an alternate duet model. Required steps are included automatically. If you close the dialog, progress stays visible in the mixer. The mix summary marks new results without changing the active tracks.
- [Version selectors](screenshots/studio/part-versions.png) appear only where alternatives exist. When several sources are available, the defaults are **Vocal isolation** for vocals and the six-part versions for drums and bass. Use the selector below an instrument to switch versions while keeping its controls. Previously saved mixes with multiple versions playing together retain individual controls until only one remains. ZIP export keeps each version selectable.

### Export a song or loop

Open **Export**. If a loop is active, the preview starts with **Loop** selected. Choose **Full song** to export the entire recording. Preview and export run at normal speed. Listening volume and practice speed have no effect on the file.

| Export choice | What you get |
| --- | --- |
| **My mix · WAV** | One 24-bit stereo WAV with the audible tracks, including volume, pan, mute and solo decisions. |
| **Separate stems · ZIP** with **Full song** | The selected files with their original bytes, without mix changes. |
| **Separate stems · ZIP** with **Loop** | A separate cropped 24-bit WAV for each selected track, without mix changes. |

Unweave saves position, mix controls, selected parts, speed and loop in the current browser or Electron profile. Copying only the [library](../README.md#where-your-work-is-stored) to another device leaves these settings behind.

## Identity and preferences

Under **Settings → Appearance → Theme**, **Auto** follows your system by default. Choose [Light](screenshots/studio/settings-light.png) or [Dark](screenshots/studio/settings-dark.png) to keep a fixed theme. The interface and window controls update together. Unweave remembers the theme and accent separately when you reopen the app.

The Ribbon symbol and lowercase wordmark use dark ink in light mode and near-white in dark mode. The [app icon](screenshots/studio/ribbon.png) uses a white Ribbon on a charcoal tile with a fine gray edge. It stays monochrome across themes and accent colors.

Under **Mixer**, choose the pan control and row spacing, and turn instrument icons on or off. The framed [mixer preview](screenshots/studio/settings.png) reflects these choices along with the theme and accent. It uses sample waveforms and has no playback or mixing controls.

Open [System](screenshots/studio/system.png) to check GPU acceleration, FFmpeg, disk space, device information and software versions. **Refresh** reads the latest information. The desktop app keeps **Re-detect GPU** inside **GPU setup** because running setup can reinstall packages. Finish any active separation first.

The header and icons share the geometry in `frontend/src/assets/ribbon.js`. Run `node scripts/build-icons.cjs` to regenerate the browser icon in `frontend/public/unweave.svg` and the desktop icons in `electron/assets`. Set `ICON_BROWSER=chrome` to use an installed Chrome with Playwright.

## Verification

See the [development checks](../README.md#tests) and [desktop test guide](../tests/e2e/README.md). To keep previous test results, use a dedicated output directory such as `npm run test:e2e -- --output test-results/studio`.

## Earlier listening workspace

<details>
<summary>September 2026 design notes and test results, before the current mixer and export workflow</summary>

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

</details>
