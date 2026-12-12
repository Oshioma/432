# 432 Studio — Simplification & UX audit (Stage 54)

This document records the audit (Stage 1 of the brief), how each request was classified, and the plan that was
implemented. The guiding rule: *make simple things effortless and complex things possible* — refine what works,
don't rebuild it.

## 1. What the app already is

- **Layout.** A top bar (song menu, transport, position, BPM, loop, metronome, computer keyboard, undo/redo, import,
  export, backup status, Library, account, 432 badge, a ⋯ overflow menu below 1280 px). Under it the arrangement
  (track headers + timeline + song sections + automation lanes) and a resizable bottom editor with tabs.
  Phones get a bottom tab bar (Song / Edit / Mixer / Library).
- **The bottom editor is already contextual.** The last selected clip decides the editor: MIDI → piano roll,
  drums → Drums page (kit, step grid, patterns, per-drum sounds), audio → waveform editor (trim, fades, gain,
  pitch analysis, 440→432 conversion). Instrument / Effects / Mixer / Tuner are tabs.
- **Engine and state.** One project store with undo/redo (`commit`, coalescing), one audio engine, one render path
  shared by playback and export. UI state is a separate small store.
- **Saving.** IndexedDB autosave, Supabase backup with revisions, conflict resolution and original audio assets
  (a project is marked backed up only after `save_project` succeeds, and that RPC refuses with `missing_assets`
  until every referenced audio asset is uploaded). Project backup ZIP download. Save As, folders, demos.
- **432.** Project tuning A4 = 432, all instruments on the 432 grid, per-clip source tuning (unknown / 432 / 440),
  pitch analysis with confidence, non-destructive duration-preserving 440→432 conversion, a whole-song badge,
  a tuning dialog listing what still needs checking. Export warns when sounds are unconfirmed.
- **Tests.** 77 unit tests (vitest) and 39 Playwright stage suites (`scripts/stages`).

## 2. Classification of the brief

| Brief item | Status | Notes |
|---|---|---|
| Create / Arrange / Mix modes | **Not appropriate** (as separate modes) | The arrangement + contextual editor already *is* Create+Arrange on one screen; Mix is one tab (⇧M). Three modes would add a switch step and duplicate panels. Refined instead: collapsible, remembered editor + Focus. |
| Resize / collapse / restore panels, remembered | **Requires refinement** | Editor height was resizable but not remembered and could not collapse. |
| Toolbar priorities | **Mostly implemented** → refined | Every priority control was already there. Import moved to Add track; tooltips now carry shortcuts; save status wording simplified. |
| Single Add Track button | **Requires implementation** | Five separate buttons under the last track, partly off-screen at 1440×900. |
| Drag audio/MIDI files to create tracks | **Already implemented** | Drop on a lane or below the tracks. |
| Contextual editors | **Already implemented** | Kept; the empty-state text is shorter. |
| Pin editors | **Not appropriate** now | Only one editor is ever open, so nothing competes; Focus covers "keep this editor big". |
| Four 432 statuses | **Requires refinement** | Clip tags were `432`, `440→432`, `?`, `unpitched`. Now *Aligned to 432 / Converted to 432 / Tuning unverified / Unpitched*, with colour + icon + text. |
| One-action conversion | **Requires refinement** | Was: select clip → editor → Convert. Now also one click on the clip's "440" tag, and in the clip's right-click menu. |
| Advanced tuning controls | **Already implemented** | Source tuning, analysis, cents, revert stay in the waveform editor. |
| Simplified effect macros | **Mostly implemented** → refined | Effects were already eight plain-language knobs (Drive, Crush, Filter, Resonance, Chorus, Delay, Reverb, Width) with 100+ presets; Warmth = Drive, Space = Reverb, Echo = Delay, Width = Width. The Mixer also has a 3-band EQ and a compressor, so **Brightness** (the high EQ shelf, up to +12 dB) and **Punch** (the compressor with a slow attack) were added as two Tone knobs that drive those real controls and always show what the Mixer holds. *Human feel* and *Tightness* already exist where they act — Humanize / Quantize / Swing in the piano roll and drums — so they were not duplicated as fake effects. |
| Templates | **Requires implementation** → done | Only "New empty project" and demos existed. The song menu now has *Start from*: Empty studio, Make a beat, Write a song, Record vocals, Ambient music, Import existing music. |
| Standard interactions | **Mostly implemented** | Space, Delete, ⌘D/Z/⇧Z, Esc, drag/trim, shift/marquee select, double-click existed. **Right-click menus were missing** (only the piano roll deleted notes on right-click). |
| Searchable shortcut reference | **Requires refinement** | Help listed shortcuts but could not be searched. |
| Save statuses | **Requires refinement** | Wording now: Saved locally · Backing up · Saved to cloud · Offline · Backup needs attention. The underlying rule (never "cloud" before project + assets are saved) was already right and is unchanged. |
| Export vs project backup | **Already implemented** | Export WAV / export dialog vs "Download project backup" in the song menu. |
| Distraction-free mode | **Requires implementation** | Focus: the editor takes the whole workspace; leaving restores the layout. |
| Visual hierarchy | **Requires refinement** | Track headers clipped their Vol/Pan row; a permanent "MIDI: unavailable…" line sat in the editor tab bar; delete ✕ on every header. |
| Performance | **Audited** | See §5. No new dependencies. |

## 3. Unnecessary complexity found

1. Five add-track buttons (+ Synth, + Bells, + Sampler, + Drums, + Audio) at the bottom of the track list — the last two below the fold on a 900 px screen, and no "voice" or "import" option there.
2. Track headers: 66 px rows holding three rows of controls; the Vol/Pan row was cut off at the bottom. A destructive ✕ on every track.
3. "MIDI: unavailable (Permission to use Web MIDI API was not granted.)" permanently in the editor tab bar.
4. The editor opened at 43 % of the window every session, whatever the user last chose; no way to tuck it away.
5. Import sat in the top bar next to Export, though it is a track-creation action.
6. Clip tuning tags (`?`, `432`) were cryptic and the same colour as the clip name.
7. No right-click anywhere on the timeline.
8. Save status words mixed device/cloud jargon ("Saved on this device", "Backed up", "Changed on two devices · Choose").

## 4. Plan (implemented in this order)

- **A — Workspace & toolbar:** one *+ Add track* button with a menu (Instrument, Bass, Pad, Drums, Bells, Sampler,
  Voice / audio recording, Import audio or MIDI…); editor collapse/expand (button, double-click the divider, `\`),
  height and collapsed state remembered; MIDI status only shown when a controller is connected; tooltips with
  shortcuts; clear save statuses; track header fits its row; ✕ moves into the track menu.
- **B — Interactions & 432:** right-click menus for clips, tracks and empty lanes (using the existing `Menu`);
  four tuning statuses on clips; one-click convert on the "440" tag; searchable shortcut reference; Focus mode.
- **C — Templates:** Empty studio, Make a beat, Write a song, Record vocals, Ambient, Import existing music — built
  from the existing track types, sounds and patterns (no new project format, no migration).
- **D — Measure:** a Playwright stage that runs the beginner workflows and counts interactions and time.

## 5. Performance notes

- Store subscriptions are selector-based (`useStore(store, selector)`) with shallow comparison, so the top bar and
  editors re-render only on the fields they read. The playhead is the hottest value; it is read by `Position`,
  `Playhead` and the editors' own playheads only.
- Clip canvases redraw only on their own props / asset ticks; very long audio is capped at 8000 px of canvas.
- Audio scheduling is look-ahead on the audio clock (unchanged). Export uses the same render code as playback.
- Recorded instruments load per zone on demand and are cached (stage 16 checks each file downloads once).
- Nothing here needed a new dependency. Further ideas are in the final report (virtualising very long track
  lists, an offscreen waveform peak cache).

## 6. Before / after workflows

Measured by `scripts/stages/40.cjs` (headless Chromium, 1440×900, local production build). An *action* is one click,
key press or file pick. Times are the machine's, not a person's; they show that nothing waits on a spinner.

| Workflow | Before | After | Time |
|---|---|---|---|
| Make a beat and hear it | New project → + Drums → open Drums page → pick a genre → pick a pattern → Space (6+) | Song menu → Make a beat → Space (**3**) | ~1.6 s (incl. sample load) |
| Start a song with a band and sections | New project, add 4–5 tracks one by one, add 6 sections by hand (15+) | Song menu → Write a song (**2**) | ~0.1 s |
| Add an instrument | + Synth (1, but the button was below the fold at 900 px; then change sound for bass/pad) | + Add track → Bass (**2**) | ~0.1 s |
| Get ready to record a voice | + Audio (scroll) → rename → arm (3–4) | + Add track → Voice (**2**, armed and selected) | ~0.1 s |
| Import existing music as a song | New project → Import (top bar) → pick file (3) | Song menu → Import existing music → pick file (**3**, named after the file) | ~0.1 s |
| Convert a 440 clip to 432 | Select clip → editor → Convert (3) | Click the clip’s “! 440 · convert” tag (**1**) | <0.1 s |
| Export the song | Export WAV (1) | Export WAV (**1**, unchanged) | ~0.3 s for 2 s of audio |
| Duplicate a clip | Select → Ctrl/⌘ D (2, needed the shortcut) | Right-click → Duplicate (**2**, discoverable) | ~0.1 s |
| Find a shortcut | Help → scroll a long list (2+) | ? → type “undo” (**2**) | <0.1 s |
| Focus on one editor | not possible | ⤢ Focus → Esc (**2**) | <0.1 s |
| Hide the editor, keep the layout | not possible; height reset every session | `\` (**1**), kept after reload | ~0.2 s |

## 7. Test results

See BUILD_PROGRESS Stage 54 and the release notes in the final report: `tsc --noEmit` clean, 77/77 unit tests,
production build, every Playwright stage suite (1–3, 5–40), and Stage 40’s 13 workflow / tone checks.

## 8. Remaining issues

- Create / Arrange / Mix were not built as separate modes (see §2); the Mixer remains a tab (⇧M).
- Editor pinning was not built: only one editor is ever open. Revisit if a second simultaneous editor is added.
- The shortcut list is hand-maintained (`SHORTCUTS` in `Dialogs.tsx`); a new key binding must be added there too.
- Templates are built in code; there is no “save this song as my template” yet.
- Tone knobs write the same EQ / compressor the Mixer shows, so a careful Mixer compressor setting is replaced if
  Punch is turned (the Mixer stays the place for detailed settings).
- The workflow measurements are scripted, not observed with people; real first-time users will be slower and may
  find other friction.

## 9. Recommendations

1. Run a short moderated test with 3–5 first-time musicians on the Stage 40 workflows and compare.
2. “Save as template” in the song menu (a song stored with a template flag; no format change needed).
3. Generate the shortcut reference from the key handler’s table so the two cannot drift.
4. Virtualise the track list and cache waveform peaks offscreen once songs grow past ~40 tracks.
5. A first-run hint pointing at *Start from* in the song menu for brand-new users.
