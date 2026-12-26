# Practice and remixing: implementation brief

Songs, local mixer sessions, looping, WAV rendering and ZIP export are implemented. See [Songs and mixer](ui-redesign.md) for current behavior and verification. The brief below retains the original goals. The current implementation stores mix settings in the local app profile. SQLite-backed listening sessions remain a potential follow-up.

## 1. Import with deliberate output choices

The [current picker](ui-redesign.md#add-song) combines a mixer preset with optional extra parts. Changing the preset keeps compatible extras. The desktop tests verify the selection, the initial mix after recovery, and the layout at normal and minimum window sizes.

The original import goals follow.

- Default to the six-stem preset (`htdemucs_6s`), showing Vocals, Drums, Bass, Guitar, Piano, Other. This default was explicitly selected by the owner.
- Offer Vocals + instrumental (`vocal_instrumental`) and Four stems (`htdemucs_4s`). List actual output names before submission.
- Advanced expands the existing module picker. Editing it switches the selection to Custom. Returning to a preset replaces the selection explicitly, including removing unrelated modules.
- Resolve dependencies through one shared helper. Fetch the available modules from the backend; a preset cannot submit a module that is unavailable.
- Preserve file and URL import. Show loading, load failure with Retry, empty options, invalid source, submitting, and active-processing states.
- Disable duplicate submission immediately. Preserve backend admission and recovery gating.
- Keep the existing HTTP and SSE contracts. Replace internal progress copy with the song name, current stage, and completed work.

Acceptance: a default import submits exactly `htdemucs_6s`; each preset submits its intended modules; Custom respects dependencies; unavailable options cannot silently produce a different request. Validate dependency behavior with small unit tests and the real import flow with the existing E2E harness.

## 2. Listening workspace and saved session

Open the outputs of the selected separation together on first completion. The original track is an exclusive comparison source, not another track mixed over the stems. Switching comparison must preserve mixer settings and the transport position.

Retain mute, solo, volume, pan, seeking, and master volume. Put less frequent result management and additional separation behind secondary actions. Keep alternate model results identifiable so users do not unknowingly combine duplicate vocals or instruments.

Define a versioned session containing project ID, selected output set, visible stem file IDs, per-stem gain/pan/mute/solo, and master gain. Persist it in SQLite through a focused project-session endpoint. Do not persist transient playback resources or automatically start playback on reopen. Restore only valid file references; new or removed outputs must not corrupt the saved session.

Mute wins over solo. When any selected stem is soloed, non-solo stems are silent. Comparison never mutates this state. Hidden stems are excluded from the current mix; the interface must make that audible-set rule clear. Saving errors need visible feedback rather than a false “Saved” indicator.

Extract active-job synchronization from `App.jsx` only in a separate behavior-preserving change if the screen work requires it. A component split by itself is not a reason to rewrite recovery.

Acceptance: reopen restores a mix; compare-original returns to the same settings and time; switching projects cannot retain another project's mixer state; existing recovery tests continue passing.

## 3. Two export paths

**Individual stems:** select files and save originals, using a ZIP for multiple files. Volume, pan, mute, solo, and master gain do not alter this export. Default selection should come from the chosen output set, not every alternate result. Use readable, collision-safe filenames. Keep model identity available when multiple results contain the same instrument.

**Backing mix:** render one stereo WAV from the current audible stem set, applying per-stem gain/pan and master gain. The UI states these settings apply. Comparison mode must not export the original by accident. Capture the session at export start so subsequent slider movement cannot change a partially rendered file.

Before implementing the renderer, specify sample-rate conversion, duration alignment, stereo pan law, and clipping policy. Match playback's actual gain and pan semantics rather than assuming a percentage-to-decibel conversion. Avoid silently adding normalization or limiting. If a peak exceeds the supported output range, offer an explicit adjustment or a suitable format and explain its effect. Do not promise audio parity until it has been measured.

Use a save-location flow appropriate to Electron. Write to a temporary destination and finalize only on success. Surface cancellation, full disk, invalid destination, and render failure without claiming success or leaving a misleading final artifact. Show the saved location with an action to reveal it.

Acceptance: selected-stem export preserves decoded audio; mix export excludes muted stems, respects solo and gain/pan, has the expected duration, and decodes successfully. Extend the desktop smoke through a real saved export. A small synthetic multi-stem audio test should verify rendering behavior separately from the long separation test.

## Runtime audit checklist

Pending, not completed by the source review:

- Inspect Library, Add song, progress, recovery, listening, and export at 1400×900 and 900×600.
- Check long song and stem names, visible focus, keyboard input, empty library versus empty search, module-load failure, and processing errors.
- Verify the existing single-stem download in Electron; source inspection alone does not prove the custom audio URL downloads successfully.
- Check that the transport remains reachable with six stems and additional model results.
- Reconfirm recovery action availability and destructive-discard copy after any layout changes.

## Scope boundary

No framework migration, cloud service, renamed application, or new inference engine is needed for this milestone. Looping is next for practice; deeper model comparison can follow if actual usage calls for it. Packaging validation remains a separate release task.
