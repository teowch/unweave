# Unweave desktop UX review

**Keep the current player. Redesign Parts first.** A musician can see the full song, isolate an instrument and set a loop in one place. The most consequential ambiguity appears when someone tries to make a backing track. Two commands called “Hide” produce different WAV previews, and the song says “All parts” in both cases.

**Update** · The [rebuilt Parts panel](ui-redesign.md#listening-and-export) addresses the first finding. The walkthrough below records the behavior before that change.

## What to keep

The monochrome Ribbon leaves the accent color free for actions and playback. The two header rows separate window controls from song controls. At 900 × 600, the combined waveform, loop handles and all six compact mixer rows fit together. Keep the full-row song targets, input-specific rename/delete hint, pan reset hint, Original return panel and [noninteractive Settings preview](screenshots/ux-review/preferences.png).

![Compact player showing all six parts and the selected loop](screenshots/ux-review/compact.png)

## First priority · Make the mix predictable

### 1. Give each part one clear place in the mix

In [Parts](screenshots/ux-review/parts.png), a single vocal take gets a group, a count of one, a model filename, an “In mix” badge and three icons. The mixer calls it “Vocals”. The browser calls it “Vocal” and then shows `vocals_htdemucs_6s.vocal`. A musician has to interpret the file structure to answer a simple question.

| Action tested on Vocals | Mixer row | WAV preview | Song caption |
| --- | --- | --- | --- |
| Parts → Hide Stem | Remains | Includes vocals | All parts |
| Vocals → Hide | Disappears | Excludes vocals | All parts |

[The mixer after removing Vocals](screenshots/ux-review/hidden-vocal.png) shows five rows. With the other rows at their defaults, Reset mix is disabled.

**Proposed interaction**

- Use one row per instrument in Parts, with the same name, icon and color as the mixer. A checked box means **In mix**. Show a version selector only when multiple versions exist. Keep filenames and model details available on demand.
- Keep **Mute** for quickly practicing without a part. Use **Remove from mix** consistently for taking a row out of the mixer. It remains available to add back. Reserve **Hide from list** for an optional browser-only action if that capability is still needed.
- Keep **Original** in the player. Its plus icon in Parts currently switches to comparison mode, which looks like adding another track. Label that action **Compare original** if it stays.
- Use the existing caption for an exception such as **Vocals removed**. Keep the default view quiet. Preserve separate ZIP selection since people may want the isolated vocal even when practicing without it.

**Check** · Remove Vocals, reopen the song and add it back. At each step, the mixer, summary and WAV preview should agree. The source vocal should remain available for ZIP export.

### 2. Respect locks during bulk changes

I set Vocals to [42% and locked it](screenshots/ux-review/locked.png). Reset mix moved it to [100% with the lock still shown](screenshots/ux-review/reset.png). Undo reset restored it.

**Recommendation** · Reset mix and Clear solos should skip locked parts. Disable a bulk action when it has nothing eligible to change. Keep Undo reset.

**Check** · Lock Vocals at 42%, adjust Drums and reset. Only Drums should change. Undo should bring the previous mix back.

### 3. Keep Export explicit and reachable

Opening Export from Original switched the preview to My mix. Closing it left My mix selected. With a loop active, the default was the loop at normal speed. At 900 × 600, [WAV fits](screenshots/ux-review/export-small.png) but the [ZIP actions fall below the fold](screenshots/ux-review/zip-small.png).

**Recommendation** · Show **Export mix** when comparing, restore the previous listening mode on return and keep the export actions visible while the part list scrolls. Use the existing summary to say **Loop · 8 seconds · 1×** and name the button **Download loop WAV** when applicable. In ZIP mode the checked list already identifies the parts, so remove the duplicate list of names.

**Check** · Enter from Original at 0.75× with a loop. Verify the range, normal export speed and download action are visible in both formats. Returning should restore Original, position, loop and practice speed.

## Next priority · Keep practice and navigation uninterrupted

| Moment | Observed behavior | Recommended change |
| --- | --- | --- |
| Adjusting a loop | [Dragging a handle](screenshots/ux-review/drag.png) replaces precise endpoints with a whole-second pointer time. Seeking outside the loop clears the range. | Keep both endpoints visible during drag. Let users audition outside the loop and restore the previous range with one click. Keep the single Loop control. |
| Playing with the keyboard | Space did nothing immediately after opening a mix. After clicking Mute Vocals, Space unmuted it. | Support Space for playback on the player background and after pointer adjustments. Preserve normal keyboard activation for keyboard-focused buttons, fields and dialogs. |
| Finding another take | In a 16-song test list, [search](screenshots/ux-review/collection.png) moved up 174 px as [results appeared](screenshots/ux-review/filter.png). Opening a result and returning cleared the query and showed all 16 songs again. | Place search beside Add song in the Songs content area. Keep its position stable and restore the query, scroll position and focused result on return. |
| Adding the first song | The [empty library](screenshots/ux-review/empty.png) describes the action in the center, with the only button in the upper right. | Put the single Add song button in the empty state alongside “Separate a song into vocals, drums and other parts.” Offer **Try Night Drive** beneath it. Use the upper-right button once the library has songs. |
| Dropping two files | Songs silently opened the first file. Add song asked for one file at a time. | Apply the same validation to both entry points. Until batch review exists, show “Choose one song at a time” before accepting either file. |
| Leaving a queue | The [waiting song](screenshots/ux-review/queue.png) says “Next in queue”. Source inspection shows that waiting files live only in memory. Active work has a separate recovery flow. | When closing with waiting items, state how many will leave the queue and offer **Keep open** or **Close anyway**. Keep this warning out of routine mixing. |

## How to validate the next design

1. **Practice** · Ask a musician to remove the singer, repeat a phrase, slow it down and listen to the original for comparison. Watch whether they can return to the same phrase without rebuilding the loop.
2. **Export** · Ask them to save a backing track and then export the isolated vocal. Before each download, ask which instruments and time range they expect in the file.
3. **Find another take** · Ask them to compare two similarly named recordings. Check whether they can return directly to the second result.

## Evidence and limits

This was a product walkthrough of the Windows Electron development app with a separate profile and library. It covered the real Night Drive demo separation, a queued second import that was canceled while waiting, mixer controls, export previews and Settings. The library search check used the demo and 15 simulated entries. Captures use 1366 × 768 and 900 × 600 windows with the Ocean accent. The test did not modify the personal library or app preferences.

This review covers observed behavior and design judgment. It did not include user interviews, a fresh installer or GPU setup, a forced shutdown with queued files, or audio verification of new downloads.
