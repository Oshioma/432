# 432 Studio — build progress

Run checks locally:

```bash
npm install && npm test && npm run build
npx vite preview --port 4173 &
node scripts/e2e.cjs http://localhost:4173 test-results     # original end-to-end workflow (20 checks)
node scripts/stages.cjs all http://localhost:4173            # per-stage checks
```

## Stage 1 — Playable studio and 432 Hz engine · ✅ complete

Already built in the first pass (not redone): workspace layout (top bar / mixer strip / timeline / contextual editor),
transport (play, stop, record, BPM, loop, export, A4 = 432 Hz badge), audio + MIDI + drum clips on a bars/beats timeline,
volume/pan/mute/solo, Web Audio lookahead scheduling on the audio clock, voice release on stop/seek, 12-TET at 432 for all
pitched instruments, polyphonic synth (bass/keys presets), drums + 16-step sequencer, computer-keyboard playing, demo.

Checks run (headless Chromium, `scripts/stages.cjs 1`, 10/10 pass):
- transport restarts from beats 0, 8, 20, 4 with audible output; seek while playing; no voices left after stop; loop wraps
- computer keyboard plays the selected synth
- MIDI note 69 measures 432.02 Hz in live playback and 432.02 Hz in the offline export render
- original `scripts/e2e.cjs` 20/20 pass; `npm test` 22/22

Unverified: audible quality on real speakers (headless measurement only).

## Stage 2 — MIDI, audio editing and sampler · ✅ complete

Already built (kept): piano roll (add/move/resize/delete/velocity/snap), MIDI file import, Web MIDI input, audio import
(picker + drag-drop) with real waveforms, clip select/move/duplicate/trim/split/delete/fades/gain/audition, melodic
sampler with root note + source tuning, originals preserved (content-addressed, never modified).

Added in this stage:
- **Controller robustness** — disconnecting a MIDI controller (or CC 120/123) releases every note it was holding and
  shows a toast; a repeated note-on without note-off no longer leaks a voice; a note-off that arrives while a sample is
  still loading releases that voice when it starts (`audio/midiInput.ts`, `engine.noteOn` generation guard).
- **Render specs** (`core/audioSpec.ts`, `dsp/pitchShift.ts#renderAudio`) — one non-destructive render path for
  duration-preserving pitch, tempo stretch and per-region cents, cached per (asset, spec) in memory + IndexedDB and
  shared by playback and export.
- **Pad sampler / slicer** (`core/slicer.ts`, `ui/SlicerPanel.tsx`) — load a loop or “Chop to pads” from any audio clip;
  transient / beat / 8 / 16 auto-slicing; markers editable on the waveform (shift-click add, drag, double-click remove);
  slices map onto pads after the kit (re-mapping replaces only that loop's slice pads); per-pad slice selector and
  editable start/end; “Build pattern” writes one drum clip per bar that replays the loop.
- **Pad playback** — computer keys play 8 pads per bank (X/Z switch bank), MIDI controllers use the GM pad layout from C1.
- **Tempo matching** — slice pads stretch from the loop's detected/typed BPM to the project BPM; audio clips get
  “Match project tempo” with source BPM + detect. Split/trim/waveform maths follow the stretch.
- **Independent pitch** — sample-pad pitch is duration-preserving, so tuning a slice never changes its timing.
- **Compatibility** — `core/migrate.ts` upgrades v1 projects (local, backup zip, cloud) to v2 by adding optional fields
  only; a migrated v1 project plays identically.

Checks run:
- `npm test` 33/33 (new: stretch keeps pitch, stretch + cents, region-only cents, transient detection within 4 ms,
  loop BPM, slice bounds/patterns, comp segments, stretched split/trim, idempotent v1 → v2 migration)
- `scripts/stages.cjs 2` 18/18 in Chromium: MIDI stuck-note + disconnect release; drum loop loaded through the UI →
  16 slices, 120 BPM / 2 bars detected; marker drag; 16 slices mapped to pads 9–24; pattern of 2 bars built; slices
  stretched ×1.333 for 90 BPM; pad pitch −31.77 ¢ → 432.05 Hz with identical length; pad start/end edits; pads from
  keys and MIDI; MIDI bassline imported; demo + slices + bassline play together live and in export; audio clip
  tempo-matched to exactly 2 bars; original file bytes unchanged.
- Regression: Stage 1 10/10, `scripts/e2e.cjs` 20/20.

Unverified: a physical MIDI controller being unplugged (simulated through the same handler the Web MIDI
`statechange` event calls); slicing accuracy on dense real-world loops (synthetic loop only).

Next: Stage 3 — recording controls, take lanes and comping, tuning view, region cents and note correction.

## Stage 3 — Recording, takes and tuning view · ✅ complete

Already built (kept): arming, microphone capture through an AudioWorklet (sample-accurate start), live input meter,
metronome, denied/unsupported/busy input messages, live tuner at 432, Tuning View with per-track/clip status, one-click
440 → 432 (−31.77 ¢) with duration preserved and original-vs-adjusted audition, 432 sources untouched, unknown-source
pitch estimate with confirm/correct, manual cents per clip, unpitched sounds unchanged, 808/tom root notes.

Added in this stage:
- **Recording setup** (⚙ next to Record, `ui/RecordDialog.tsx`): input selection (falls back to the default input with a
  notice if the chosen one is gone), live input test meter, count-in (off / 1 / 2 bars, clicks even with the metronome
  off, countdown shown in the top bar), metronome, optional input monitoring through the armed track's channel
  (headphone warning), loop-recording toggle.
- **Latency** — placement uses browser-reported output + input latency, or a **measured** round trip (“Measure latency”
  plays clicks and listens for them; `clickDelays`), plus a manual offset in ms.
- **Disconnected input** — if the input device disappears mid-take, recording stops, the captured audio is kept as a
  take, and the user is told. A new take waits for the previous one to finish saving.
- **Takes** — loop recording splits one continuous capture into one take lane per pass (passes < 75 % / last < 50 %
  dropped); recording over an earlier recorded clip (overdub) adds a take lane to it. Takes are offsets into the original
  files — nothing is cut or copied.
- **Comping** (`ui/TakeLanes.tsx`) — drag across any lane to use that section; highlighted areas show what plays;
  8 ms crossfades between sections; audition a single take or the comp; “Main” take fills uncomped parts; clear comp.
  Comps play and export through the same segment code (`audioSegments`).
- **Tuning View** — project key (tonic + major/minor) with reference buttons: tonic, tonic chord, A4 = 432.
- **Region cents** — shift-drag a region on the waveform and apply cents to just that region (duration preserved,
  crossfaded); list/remove regions.
- **Monophonic correction** — off by default; “Analyse notes” finds notes per take; each note gets one constant shift
  toward the 432 grid (trimmed-mean centre), so bends and vibrato inside a note are preserved; adjustable strength.
- **Ambiguous material stays unknown** — estimates whose fundamental region has almost no energy (chords) are rejected.

Checks run:
- `npm test` 37/37 (new: latency from clicks, null without clicks, correction with ±15 ¢ vibrato, chord → no estimate)
- `scripts/stages.cjs 3` 23/23 in Chromium with a fake microphone: denied permission message; inputs listed + meter;
  input + count-in saved; count-in 4-3-2-1; **3 loop takes exactly 2.000 s apart in one comp clip; phrase comped from
  take 2 in beats 1–2 with aligned source times**; take and comp audition; comp renders in export; overdub → 2 take
  lanes; monitoring on is heard / off is silent; simulated unplug keeps the take and tells the user; D4 reference =
  288.33 Hz; **440 test tone → 432.00 Hz with 132300 = 132300 samples, export 3.000 s**; region −100 ¢ only inside the
  region; 3 sharp notes corrected to within 3 ¢ with vibrato kept; chord stays unknown.
- Regression: Stages 1–2 28/28, `scripts/e2e.cjs` 20/20.

Unverified (needs real hardware): latency measurement with real speakers/mic or a loopback cable (headless has no
acoustic path); physically unplugging a USB interface (simulated by the same `ended` event the browser fires); real
vocal takes for correction quality.

Next: Stage 4 — revision manifests in Postgres, preview isolation, backup/restore checks.

## Stage 4 — Local saves and Supabase backup · ✅ complete

Already built (kept): IndexedDB projects + original audio, reload restore, undo/redo (200 steps), guests get the full
studio, email (magic-link) sign-in with explicit “Back up” for guest projects, Postgres metadata + private Storage
(`audio/<uid>/<sha256>`), RLS on every table and bucket path, idempotent content-addressed uploads, local-first auto
backup with offline queue + retry, the four states (“Saved on this device” / “Backing up” / “Backed up” / “Backup failed
· Retry”) plus “Changed on two devices · Choose”, server-side refusal of revisions with missing audio, conflict
detection keeping both versions, open in a fresh profile, downloadable backup zip with verified restore, pg_cron purge
of soft-deleted projects. Only the publishable key ships to the browser.

Added in this stage:
- **Revision manifests** (`supabase/migrations/20261205140000_revision_manifests.sql`, applied to the project):
  `project_revisions` (revision, asset ids, bpm, track/clip counts, schema version, device) written atomically inside
  `save_project` only after every asset is confirmed in storage; owner-only RLS; Supabase cron
  `432studio-prune-revision-manifests` keeps the newest 50 per project and anything from the last 30 days. Projects
  dialog shows per-project cloud history.
- **v2 data in the cloud** — take lanes, slicer assets and pad slices are referenced assets, uploaded once and listed in
  the manifest; v1 rows open and are migrated client-side.
- **Preview isolation** — Vercel `VITE_SUPABASE_*` variables are now scoped to **production only**; the committed
  `.env.production` is removed; and the build itself disables the cloud client when `VERCEL_ENV=preview` (shows
  “Preview · cloud off”). Local builds read `.env.local` (gitignored, see `.env.example`).
- Upload counter test hook to prove edits do not re-upload audio.

Checks run (local preview build against the real Supabase project, temporary accounts created then deleted):
- `scripts/cloud-stage4.cjs` 11/11: guest project with slicer + takes; sign in; explicit back-up; manifest lists every
  original and all are in private storage; trim, MIDI and mixer edits create revisions 2–4 with **0 extra uploads**;
  upload interrupted by going offline is not reported as backed up and completes after reconnecting; fresh profile
  restores takes, comp, slices, mixer and audio (renders non-silent); a v1 project row is accepted; preview build has
  no cloud client and shows the preview badge.
- `scripts/cloud-e2e.cjs` 15/15 (original checkpoint: guest → sign in → back up → fresh profile plays → offline edit
  recovers → conflict keeps both → account B cannot read/list/change/delete/overwrite A's projects, **manifests** or
  recordings, and cannot forge a manifest).
- Cleanup: 0 users, 0 projects, 0 manifests, 0 storage objects; cron jobs: purge-deleted-projects, prune-revision-manifests.

Unverified: real magic-link email delivery (needs the Supabase Auth Site URL / redirect URLs and SMTP set in the
dashboard — see DEPLOY.md); a Vercel preview deployment built from a branch (verified with a local
`VERCEL_ENV=preview` build).

Next: Stage 5 — sections, groove, mixer FX, automation, sounds, sample packs, demos.

## Stage 5 — Arrangement, groove, mixing, sounds and demos · ✅ complete

Added (all v2 fields optional; v1/earlier-stage projects open unchanged and sound identical with neutral FX):
- **Mixer graph** (`src/audio/mixer.ts`), one implementation used by live playback, WAV export and stems:
  per track EQ (low shelf 180 Hz · peaking mid with frequency · high shelf 5.5 kHz) → compressor (threshold, ratio,
  attack/release, makeup; true bypass when off) → fader → pan → mute/solo gate, post-fader **reverb** and **delay**
  sends into a shared generated-impulse reverb (decay time) and a tempo-synced delay (1/16 … 1/2, feedback, damping);
  master volume → limiter → ceiling stage that guarantees no sample above 0 dBFS. Channel meters, master pre-limiter
  meter, limiter gain reduction and a sticky **CLIP** indicator. **Mixer** tab in the bottom editor.
- **Automation** (`src/core/automation.ts`): lanes for volume, pan, reverb send, delay send, EQ low, EQ high (the
  high shelf doubles as the "filter" sweep). Click to add, drag to move, double-click to delete; automated controls are
  locked in the mixer. Scheduled on AudioParams from the transport (play, seek, loop jump, tempo or lane edits while
  playing) and identically in export.
- **Sections** (`src/core/arrange.ts`): named, coloured strip above the tracks; add from the loop region; drag to
  reorder; duplicate (inserts a copy and pushes later material); delete (closes the gap); loop/jump; Sections dialog for
  rename/length/up/down. Clips crossing an edge are split (comps, slices, fades preserved) and automation is pinned at
  edges, so content and automation move together.
- **Groove**: per-clip swing (MIDI and drums, off-beat 16ths, 100 % = triplet), quantise with grid + strength (100/75/
  50/25 %), 5 ms nudge, humanise (seeded ±ms/±velocity), per-note velocity (existing), drum step velocities.
- **Sounds**: Warm Keys (FM), Round Sub / Solid Bass / Pluck Bass, **Acoustic** and **Hand Percussion** kits (kit
  selector on drum tracks). Provenance documented in `SOUNDS.md` (all synthesized, nothing licensed).
- **Sample packs** (`src/store/samplePack.ts`, `docs/SAMPLE_PACKS.md`, `docs/zanzibar-pack-template/`): zip +
  `pack.json` with provenance/licence, pitched pads on the 432 grid (440-tuned recordings converted), missing files
  reported. Drop on the timeline or "Load sample pack…".
- **Demos** (project menu): Golden Hour (440→432 conversion), Spice Route (hand percussion, swing, sections, automated
  transition), Chop Shop (synthesized break sliced to pads), Late Night (warm keys, pluck bass, acoustic kit, comp/
  reverb/delay sends).

Checks run:
- Unit tests 42/42 (`tests/stage5.test.ts`: automation interpolation; duplicate/reorder/delete sections move clips and
  automation; swing; v1 → v2 migration keeps every event).
- `node scripts/stages.cjs 5` **31/31** in headless Chromium — checkpoint: empty project → 8-bar loop → section →
  duplicate → rename (dialog) → drag-reorder to Intro/Verse/Chorus (24 bars, clips follow); volume automation drawn and
  dragged in the lane; playback gain matches the ramp (0.462 vs 0.461); moving a section moves its automation; WAV
  export follows the automation; mixer EQ/comp/sends/pan/delay stored and live in the graph; meters move; overload lights
  CLIP while the output stays ≤ 0 dBFS; reset; export includes 3.35 s of reverb/delay tail; dry vs processed stems;
  quantise 50 %, nudge and velocity; both new kits sound on every pad; sample pack with a 440-tuned conga plays at
  323.66 Hz (432-grid target 323.63 Hz); reload keeps the project byte-for-byte and rebuilds the mixer; all four demos
  render without clipping; no page errors.
- Regression: Stages 1–3 (`stages.cjs all`) 82/82 total and the original `scripts/e2e.cjs` 20/20 with the new mixer.

Unverified: how the mixer sounds on studio monitors / headphones (judged by meters and renders only); CPU headroom of
the mixer with many tracks on low-end machines.

Next: Stage 6 — stems/MIDI export with tuning info, playback/export consistency tests, session robustness, shortcuts,
error feedback, deployment.

## Stage 6 — Export, performance and hosted release · ✅ complete

Built:
- **Export dialog** (`src/ui/ExportDialog.tsx`, Ctrl+Shift+E, “Export…” in the top bar; choices survive a refresh):
  - **Stereo mix WAV**, 44.1/48 kHz, 16/24-bit, with the reverb/delay tail. A RIFF `LIST/INFO` chunk carries
    “Tuning: A4 = 432 Hz” (`src/dsp/wav.ts`).
  - **Stems** (zip, one WAV per track, all from bar 1 and the same length, README explaining how shared effects
    are handled):
    - *processed*: each track with its own share of the shared reverb/delay; the stems sum to the mix before the
      limiter;
    - *dry*: channel strip only, plus one “FX returns” stem.
    - Mute/solo is ignored for stems, and the README lists what was muted.
  - **Standard MIDI File** (`src/core/midiExport.ts`): built from the same event collector as playback, so sections,
    swing and trims match what you hear. Includes tempo, time signature and section markers; drums go to GM channel 10.
    Tuning is written three ways: a text/marker “A4 = 432 Hz”, an MTS master-fine-tuning SysEx, and an RPN 1 fine-tune
    of −31.77 ¢ on each channel. A “How to open it at 432 Hz” dialog gives Logic, Ableton, other-DAW and hardware steps.
- **Playback/export consistency:** one mix graph (`src/audio/mixer.ts`) is used live and offline. Noise voices use a
  deterministic start offset, so a stem null-test and playback-vs-export comparison are exact.
- **Reliability:**
  - Save failures (e.g. storage full) raise an explained toast and retry with backoff.
  - A localStorage journal written on pagehide recovers an edit made just before a reload.
  - A reload during recording reopens the project intact.
- **Feedback** (`src/lib/errors.ts`): unsupported file types, failed decodes, corrupt MIDI, a denied microphone, and
  an incomplete backup (names the missing audio).
- **Shortcuts** (listed under `?`): Ctrl+Shift+E, Ctrl+S, Home/Enter, End, ←/→ (⇧ = beat), M (metronome),
  ⇧M (mixer), Q (quantise), L (loop).
- **Deployment** (`DEPLOY.md`):
  - Supabase URL/key set for Production only; preview builds disable the cloud client.
  - Migrations and the two Supabase cron jobs.
  - Auth Site URL / redirect URLs.
  - Custom domain 432.oshioma.com, plus run and deploy commands.

Checks run:
- Unit tests 47/47 (`tests/stage6.test.ts`):
  - MIDI tempo/notes/swing/GM drums;
  - tuning text, SysEx 5590 and RPN;
  - round-trip note 69;
  - the WAV INFO chunk leaves readers unaffected;
  - unsupported-file messages.
- `node scripts/stages.cjs 6` **30/30** in headless Chromium:
  - **Exports:**
    - the mix WAV includes a 4 s tail;
    - processed stems null against the mix at 115 dB;
    - dry stems plus FX returns null at 51 dB;
    - exported note 69 renders at 432.02 / 432.07 / 432.31 Hz on three instruments.
  - **WAV respects** trims, fades, volume/pan, mute/solo, automation and EQ/compressor.
  - **Playback vs export:** 16th-note envelope correlation 0.90, level difference 0.28 dB.
  - **Session:** seeking in a 9-track session, loop wraps, Space ×16 stop/restart, every shortcut.
  - **Errors and recovery:** all six error messages above; a 62 s recording; reload recovery (including mid-recording).
- Regression: Stages 1, 2, 3 and 5 (10/10, 18/18, 23/23, 31/31) and `scripts/e2e.cjs` 20/20.
- `scripts/cloud-stage4.cjs` **10/10** against the live Supabase project, with a temporary account deleted afterwards.
  It covers the interrupted upload (offline mid-backup is not reported “Backed up”; the retry finishes after
  reconnecting), uploads that don't repeat for edits, and a fresh-profile restore.

## Final acceptance session · ✅ 15/15

`scripts/acceptance.cjs`, headless Chromium with a fake microphone, local production build against the live Supabase
project. The temporary account and all its rows and storage objects were deleted afterwards; the project was verified
at 0 users, projects and objects, with 2 cron jobs.

1. Empty project.
2. Imported a 120 BPM drum loop, tempo-matched to 8 beats.
3. Recorded live percussion from the mic.
4. Chopped it into 9 pads and built a pattern.
5. Wrote a 10-note MIDI bassline.
6. Recorded 3 vocal takes and comped them (1 → 3 → 2).
7. Retuned a known 440 Hz sample: measured 432.00 Hz, duration kept.
8. Built sections Intro → Groove → Groove 2 → Vocal and automated the transition (2 lanes).
9. Signed in and backed up. The revision manifest lists all 4 originals.
10. Reopened in a fresh browser profile. The project is identical (canonical JSON), with 3 takes and 3 comp segments,
    and renders audio.
11. Exported from the fresh profile:
    - stereo WAV, 5.5 MB, tagged;
    - 5 processed stems with identical audio length, plus README;
    - MIDI with the bassline (the repeated section adds 4 notes, 14 total), drums and the 432 tuning data.

No page errors in either profile.

Hosted: commit aec8b7b deployed to production on Vercel. https://432.oshioma.com and https://432-studio.vercel.app return
200 over HTTPS with valid certificates, and http redirects 308 to https. Headless Chromium on the live site shows the
A4 = 432 Hz badge, the export dialog opens with Ctrl+Shift+E, the cloud client is on, and there are no page errors.

Unverified (needs a person, a device or the dashboard):
- a real microphone/audio interface and latency on hardware;
- a physical MIDI controller (hot-plug, stuck notes);
- ~~magic-link email / SMTP~~ done. The Auth Site URL and redirect URLs are set to https://432.oshioma.com.
  Custom SMTP through ImprovMX is configured. A real magic-link sign-in on https://432.oshioma.com worked
  (auth log: email sent, link verified, login). The first attempts failed with ImprovMX “535 credentials invalid”
  until the SMTP password was re-saved in Supabase;
- a real Vercel preview deployment from a branch (isolation verified at build level only);
- the exports opened in Logic/Ableton;
- how the mix sounds on monitors;
- performance on low-end machines.

Next: none — all six stages and the acceptance session are complete. Remaining work is the device and production
checks above.

## Fix — short recordings with the loop on were discarded

Reported on the live site: with the loop on, recording an audio track for less than most of one loop pass showed
“Loop recording was too short for a full pass” and **dropped the recording**. Loop recording only kept passes covering
≥ 75 % of the loop (≥ 50 % for the last pass). Now nothing is thrown away: if no pass qualifies, the longest
partial pass is kept as a take, aligned to where it was played. The message says “Recorded 1.5 s — shorter than the
loop, kept as a take where you played it”.

Checks: reproduced on the old build (0 clips plus the error), fixed build keeps 1 take that plays back (peak 0.76).
New Stage 6 check added; `stages.cjs 3,6` 54/54, unit tests 47/47.

## Fix — false “changed on two devices” after New project

Reported on the live site with several studio tabs open: New project showed the conflict dialog, both columns identical
and edited 1 s apart. Backups of one project could run concurrently: two tabs (they share IndexedDB) or a new-project
backup racing the first-edit backup in one tab. They sent the same base revision, so the slower one was refused as a
conflict. Fix (`src/cloud/sync.ts`):
- Backups take a cross-tab Web Lock per project and re-check the shared state inside it.
- A refused save whose cloud copy was written by this same browser (same device id) is rebased and retried. A refused
  save with identical content (ignoring the edit time) is accepted. `pull()` on focus applies the same rule.
- `healFalseConflicts()` at start-up clears false conflicts already stored in a browser. The dialog closes if the
  conflict clears.
- Real conflicts (another browser or device with different content) still show the choose dialog.

Checks: new `scripts/cloud-multitab.cjs` (one profile, 4 tabs, New project ×3). Old build: 3/3 rounds showed the false
conflict and the cloud missed the last edit. Fixed build: 3/3 clean, cloud has every edit. A stored false conflict
(old build) is cleared on load by the fixed build. Regression: `cloud-e2e.cjs` 15/15 (a real two-device conflict is still
detected, “Keep both” still works, account isolation holds) and `cloud-stage4.cjs` 10/10. Unit tests 47/47.
The two temporary accounts and their rows/objects were deleted; 1 real user and 2 cron jobs remain.

## Stage 7 — Drum pitch on the 432 grid, and a pre-export tuning check · ✅

Requested after Stage 6: make it obvious which note a drum sits on, and stop a song from being exported with sounds
that aren't at A4 = 432 Hz.

Built:
- **Drum pitch** (`src/core/drumPitch.ts`): one table of designed pitches (synth kick 48 Hz, synth snare 185 Hz,
  acoustic kick 58 Hz), used by the sound engine and the pad panel. The pad panel:
  - shows the drum's own pitch and the closest 432 note while unpitched: “about 48 Hz … closest 432 note: G1
    (48.11 Hz)”;
  - when you tick Pitched, starts at that nearest note instead of C2, so the sound doesn't jump and only snaps to the
    grid;
  - adds **Match song key**: the key note (from the Tuning View; A minor when unset) nearest the drum's pitch;
  - disables the checkbox with an explanation for drums with no definite pitch (hats, claps, shakers, cymbals, rim,
    acoustic snare, tambourine);
  - labels tuned drums (toms, 808, congas, bongos, djembe, clave, cowbell) as always playing their root on the grid.
- **Bug fixed:** the acoustic kit's kick ignored its Pitched checkbox (hard-wired to 58 Hz). It now follows its root
  note. Existing projects are unaffected, because it defaults to unpitched.
- **Pre-export tuning check** (`src/core/tuningCheck.ts`, top of the Export dialog). It lists every pitched sound not
  confirmed at 432 Hz, by the Tuning View's rules:
  - audio labelled 440 Hz but not converted;
  - audio of unknown source tuning;
  - samplers or pitched sample pads of unknown tuning.

  Muted tracks, unused instruments, unpitched audio and built-in synths are skipped. Each item has one-click fixes
  (440 → convert · It's 432 · Unpitched) plus **Fix all**: imported audio is treated as 440 and converted, recordings
  made here are marked 432. The top-bar **Export WAV** opens the dialog when anything needs attention and exports
  straight away otherwise. Exporting without fixing stays possible from the dialog.

Checks run:
- Unit tests 53/53 (`tests/tuningCheck.test.ts`: G1 nearest to 48 Hz, key-note matching, which drums can be pitched;
  the check finds unconverted 440 and unknown audio and skips unpitched, synth and muted; Fix all leaves nothing;
  samplers and pads are flagged only when used).
- `node scripts/stages.cjs 7` **11/11**, with pitch measured on the export render:
  - synth kick 48.00 Hz unpitched → 48.11 Hz (G1) when ticked;
  - Match song key in D minor → D1 36.04 Hz; unticking → 48 Hz;
  - acoustic kick 58.00 → 54.00 Hz (A1);
  - hi-hat checkbox disabled;
  - a 440 Hz sample makes Export WAV open the check (no download); Fix all → renders at 431.98 Hz; export then runs,
    and the top-bar button exports directly.
- Regression: stages 1, 2, 3, 5, 6 (10/10, 18/18, 23/23, 31/31, 31/31); `scripts/e2e.cjs` 21/21 (it now confirms the
  tuning check before exporting).

### Stage 7 follow-up — “All beats at 432” confirmation

- Beside the Pitched checkbox, on the right: “✓ on 432 · G1” as soon as a pad is on the grid; “+20 ¢ off the 432 grid”
  when Tune moves it off; “source tuning?” for a pitched sample of unknown tuning.
- At the top right of the pad panel, a kit badge: **“✓ All beats at 432”**, or “2 beats not at 432: Kick, Snare” with
  **Snap all to 432**. Snapping ticks Pitched at each drum's nearest note and zeroes Tune, so the sound doesn't change.
  Hats, claps and unpitched slices count as fine.
- A pop-up “✓ All beats on Drums are at A4 = 432 Hz” when a change puts the last beat on the grid.
- Rule in `kitTuning()` / `snapPadTo432()` (`src/core/drumPitch.ts`).

Checks: unit tests 55/55; `stages.cjs 7` 14/14 (badge lists Kick, Snare → ticking Kick shows “✓ on 432 · G1” and
leaves Snare → Snap all: kick measured 48.11 Hz, snare on F#3, badge and pop-up confirm); stages 2 and 5 still 18/18
and 31/31.

### Stage 7 follow-up — whole-song 432 badge

- The top-bar **A4 = 432 Hz** badge shows the song's state:
  - green **“✓ A4 = 432 Hz · whole song”**: every sound with a musical note is set to play on the 432 grid;
  - amber **“A4 = 432 Hz · N to check”**: the tooltip names what is unconfirmed;
  - neutral: nothing with a note yet.

  Clicking opens the Tuning View with a **To check** list and the same one-click fixes as the export check. Turning
  green pops up **“✓ Whole song at A4 = 432 Hz”**, but not when switching songs.
- One rule (`songTuning()` / `tuningIssues()` in `src/core/tuningCheck.ts`) drives the badge, the Tuning View list
  and the export check, so a green badge means Export WAV goes straight through. It now also covers drum kits that
  aren't “All beats at 432” (fix: Snap to 432).
- Audio is judged by its label (432, or 440 converted), not measured. The tooltip says so.
- **New kits start with all beats at 432:** electronic kick G1 (4 ¢ from its designed 48 Hz), snare F#3 (32 ¢ from
  185 Hz, body tone under the noise), acoustic kick A#1 (8 ¢ from 58 Hz). Kits in saved projects are unchanged; the
  badge offers Snap to 432. Pads are triggered by position, not root note, so keyboard/MIDI mapping is unaffected.

Checks: unit tests 58/58 (empty → ok → check → fixed; unpitched-only and muted 440 audio stay neutral; all three new
kits pass). `stages.cjs 7` 18/18: badge neutral on an empty song, green once a beat is added, amber “2 to check” with an
older kit; clicking lists Kick and Snare in the Tuning View; Fix all turns it green with the pop-up; plus the earlier
drum and export checks. Regression: stages 1, 2, 3, 5, 6 (10, 18, 23, 31, 31 — all pass), `e2e.cjs` 21/21. All four
demos show the green badge.

## Stage 8 — Copy and paste clips (Ctrl+C / Ctrl+V) · ✅

- **Ctrl/⌘+C** copies the selected clips: audio, MIDI or drum patterns, one or several across rows.
- **Ctrl/⌘+V** pastes them right after the copied block, on the same rows. Each further Ctrl+V continues after the
  previous paste (C, V, V, V → three copies in a row). Clips from several rows keep their relative positions.
- Audio copies reference the same original recording (nothing re-stored, nothing re-uploaded); MIDI notes get new ids,
  so copies are independent. Undo removes a paste. With nothing selected, Ctrl+C is left to the browser (text copy).
  Listed in the help (?). In-app clipboard (`copySelected` / `pasteClipboard` in `src/app/controller.ts`).

Checks: `node scripts/stages.cjs 8` **8/8**, using real key presses:
- MIDI: C then V ×3 → copies at beats 4, 8, 12 with identical, independent notes;
- audio (2 s at 120 BPM): V ×2 → beats 4 and 8 on the same recording (stored count unchanged), each copy renders as
  loud as the original;
- a two-row copy pastes both at beat 4; undo removes the paste; the help lists the shortcut.

Regression: unit tests 58/58, stages 2 and 6 (18/18, 31/31).

## Stage 9 — Kick sound list (pick a different kick)

- Selecting a kick pad shows 9 kick sounds on the right: Classic, Punchy, Tight, Boom, Sub, Hard, Lo-fi, Acoustic, 808 Long. Every one sits on a 432-grid note.
- **Single click = preview.** The sound is heard in the beat (live playback) and on pad hits, but the project is not changed. Esc, Cancel or switching pads goes back to the kept sound.
- **Double click = keep.** The pad is committed (undoable with Ctrl+Z), saved, and used by WAV export. A toast confirms it.
- Preview runs only in the live engine (`engine.padPreview`); offline export never sees a preview.
- Files: `src/core/padSounds.ts` (new), `KickShape` in `src/core/types.ts`, kick shape params in `src/audio/instruments.ts`, preview in `src/audio/engine.ts`, UI in `src/ui/StepSequencer.tsx`.
- Test: `node scripts/stages.cjs 9` — 8/8. Regression: unit tests 58/58, stages 2/5/6/7/8, e2e 21/21.

### Stage 9 follow-up — sound pads
- The kick sounds moved out of the settings column into their own panel to the right (the empty space beside the pad settings), shown as 104 px square pads: name, short description, and the 432 note in the corner. “✓ in use” has a green border; the one you're hearing has a gold glow. Click and double-click work the same as before.

### Stage 9 follow-up — 18 kicks
- 9 more kicks: House, Techno, Rumble, Gabber, Soft, Knock, Thud, Room, Trap 808. A new `knock` shape control (a short mid tap an octave above the body) gives Techno and Knock their character. All are synthesized and sit on 432-grid notes.
- The pad grid fills the width it has. On wide screens pads are 88 px with a description (2 rows of 9 at 1920). Below about 620 px of panel width they are 74 px, with the description in the tooltip (4 rows at 1440).
- Fixed: the “Previewing …” line used to widen the panel, which reflowed the grid between the two clicks of a double-click, so the wrong kick could be kept. The status text can no longer affect the width.
- Stage 9 now keeps and exports every one of the 18 kicks and measures its pitch against its 432 note (9/9).

### Stage 9 follow-up — kick categories + Custom
- Category chips across the top of the kick pads: **Classic · 808 · Techno · House · Hip Hop · Custom**. Each built-in category has 9 kicks (45 in total, 27 of them new), all synthesized and on the 432 grid. The chip holding the kick in use shows a ✓. The panel opens on that category.
- The 808 voice now reads the same `shape` controls (start ratio, slide time, drive, click). With no shape set it sounds exactly as before. This gives 808 Short, Punch, Dirty, Deep, Boomy and Slide.
- **Custom**: 9 slots, stored on this device in IndexedDB (`store/customKicks.ts`). They survive a refresh and are shared by every project here. “+ Save here” saves the kick you're hearing: the preview, or the kick in use with its Tune / Level / Decay settings or loaded sample. You name it, then preview, keep or remove it (×, with a confirm) like any other. A pad using a custom kick carries all its settings, so the project stays complete even if the slot is removed. Custom slots don't sync to the cloud.
- Stage 9: 12/12. It checks the chips, 9 per category, all 45 kicks kept, exported and measured on their note, and Custom save / refresh / keep / remove.

## Stage 10 — Save As

- Project menu → **Save As…** (also **Ctrl/⌘ ⇧ S**). It asks for a name (default “<name> copy”), saves the current work, copies the whole project to a new id, and switches to the copy. The original stays exactly as it was. Cancel does nothing.
- Audio isn't duplicated: the copy points at the same stored recordings. Deleting either project never deletes audio, so both keep working. Cloud backup of the copy starts automatically when you're signed in.
- `saveProjectAs()` in `src/app/controller.ts`; menu item in `TopBar.tsx`; shortcut in `App.tsx`; listed in help.
- Test: `node scripts/stages.cjs 10` — 10/10.

## Stage 11 — Snare library, synced custom sounds, background Save

- **Snares**: same chips as the kick (Classic · 808 · Techno · House · Hip Hop · Custom), 9 snares each (45). The snare voice reads `shape` controls: body level and length, wire noise level / filter / type, an octave “ring”, a clap layer, stick click and drive. With no shape it sounds as before. Every pitched snare body sits on its 432 note. “Acoustic” uses the acoustic kit snare, which has no set pitch.
- **Custom sounds sync across devices** (kick and snare, 9 slots each). Supabase table `custom_sounds`: one row per owner, family and slot, owner-only RLS, `data = null` marks a cleared slot so clears sync too. Each slot merges on its own and the newest change wins. A sample-based sound uploads its audio once to the user's private audio storage (FK to `audio_assets`); other devices download it. Sync runs at sign-in, on window focus, every 60 s, and on every save or remove. Sounds made while signed out join the account at sign-in. Signing out removes the account's sounds from that device (they stay in the cloud). Another account never receives them. Migration: `supabase/migrations/20261206120000_custom_sounds.sql`.
- Fixed: loading a sample onto the kick or snare pad renamed the pad, and that removed its sound library. Pads now keep a `role` (kick or snare).
- **Save in the project menu** (Ctrl+S) next to Save As (Ctrl+⇧+S). Saving never interrupts playback. Save As now swaps to the copy in place: the music keeps playing and the playhead, selection and open editor stay as they were.
- Tests: stage 11 5/5 (45 snares measured on their notes). Stage 10 11/11 (includes save while playing). `scripts/cloud-custom-sounds.cjs` 10/10 with two throwaway accounts, which were deleted afterwards with their rows and files: guest → sign-in merge, device 1 → device 2 including sample audio, remove/save on device 2 reaches device 1, sign-out clears, account B sees nothing.

## Stage 12 — Clap & hat libraries, own names per instrument, 8 categories each

- **Every instrument has its own names.** Kick: Classic · 808 · Techno · House · Hip Hop · Synthwave · Drum & Bass · Latin. Snare: Studio · Machine · Concrete · Club · Street · Gated 80s · Jungle · Reggaeton. Clap: Hands · Retro · Rave · Groove · Block Party · Arena · Breakbeat · Amapiano. Closed Hat: Crisp · Circuit · Steel · Swing · Cypher · Electro · Liquid · Dancehall. Open Hat: Air · Analog · Wash · Offbeat · Boombox · Neon · Rollers · Carnival. Plus Custom on each. Sound names are unique across all instruments, which the unit test `tests/padSoundNames.test.ts` enforces. Snare presets saved under the earlier names still resolve (`LEGACY` map).
- **72 sounds per instrument** (9 per category; 360 in total). The new categories take ideas from common drum-machine and software kit styles (80s / synthwave, drum & bass, latin, electro, dancehall, amapiano…), with original names and no brands.
- Clap voice `shape`: burst count and spacing, filter type / frequency / Q, tail level, click, metallic layer, drive. Hat / open-hat `shape`: noise filter and level, metallic layer level and pitch, click, drive. With no shape, both sound exactly as before. Claps and hats are noise, so they show no note and need no tuning. Pitched kick and snare bodies stay on 432 notes; Pad Snare's slide was shortened so its body settles on A3.
- Custom slots and cross-device sync now cover clap, closed hat and open hat too (`custom_sounds_family_check` widened; migration `20261206150000_custom_sounds_more_families.sql`).
- Fixed: switching from a pad showing a category the next pad doesn't have (e.g. Kick “Latin” → Snare) briefly crashed the panel; it now falls back to that pad's own category. Long names no longer split mid-word on small pads.
- Tests: stage 12 13/13 (all 216 clap/hat sounds kept and exported audibly). Stage 9 12/12 (72 kicks on their notes). Stage 11 5/5 (72 snares on their notes). Unit tests 59/59.

## Stage 13 — Shaker, tom & 808 libraries

- **Shaker:** Egg · Maraca · Jingle · Grain · Club Shake · Tape Shake · Samba Shake · Rainmaker. **Tom:** Rack Toms · Floor Toms · Electro Toms · Tribal · Concert · Disco Drops · Dub Toms · Taiko. **808:** Trap Bass · Drill Bass · Deep Sub · Fuzz Bass · Punch Bass · Phonk · Jersey · Slide Bass. Each has 9 sounds per category (72 each) plus Custom. All names are unique across the 8 instruments (576 sounds).
- The original sounds are unchanged as the first pad of each instrument: Eggshell, Rack Tom and Original 808.
- New voice `shape`s:
  - shaker: attack (swell), bursts and spacing, noise filter, jingles (metal), click, drive;
  - tom: start ratio and slide time, sine/triangle body, octave ring, skin noise, stick click, drive;
  - 808: adds wave and an octave knock to the existing slide, click and drive.
  - With no shape, each sounds exactly as before.
- Toms and 808s are always pitched: every one is on a 432 grid note (808 E1–D2, toms C2–C4), measured after the slide lands. Shakers show no note.
- Custom slots and cross-device sync now cover shaker, tom and 808 (family `bass808`; migration `20261206180000_custom_sounds_shaker_tom_808.sql`).
- Tests:
  - stage 13 passes 13/13: all 216 shakers, toms and 808s are kept and exported audibly, and 144 toms and 808s are measured within ±35 ¢ of their note;
  - stages 9–12 pass 41/41;
  - unit tests 59/59;
  - e2e is green.

## Stage 14 — Retro & Reggae everywhere, Reggae kit, Bass / Keys / Pad browser

- **Retro** and **Reggae** categories on all 8 drum instruments (144 new synthesized sounds, original names). Clap's earlier “Retro” category is now “Machine Hands”.
- **Reggae kit** in the kit picker: One Drop kick, Cross Stick, Skank Clap, Steppers Hat, Flying Hat, Nyah Shaker, Funde tom and Dub Sub 808. All beats at 432.
- **Synth tracks browse sounds like the drum pads.** There are three libraries: Bass, Keys and Pad. Each has 8 categories, plus Retro and Reggae, with 9 sounds per category. That is 270 sounds, all with unique names.
  - Reggae sounds include Dub Bass, Steppers Bass, Skank Organ, Bubble Organ, Skank Piano, Melodica and Dub Pad.
  - Click to preview: the song keeps playing with the new sound, and nothing is saved.
  - Double-click to keep.
  - Each library has a Custom row with 9 slots. A saved slot keeps the knob settings and syncs to your account.
  - A dropdown switches a track between Bass, Keys and Pad. The old presets keep their names and sound.
- Fixed: a synth or sampler note shorter than its attack stayed silent until its release. The envelope is now rebuilt up to the release point.
- Database: `custom_sounds_family_check` widened to `synthbass`, `keys`, `synthpad` (migration `20261206200000_custom_sounds_synth_families.sql`).

## Stage 15 — Recorded drums (CC0)

- A **Recorded** category on every drum instrument, holding 9 real recordings each (72 files, 3.2 MB):
  - concert and muted bass drums, and a cajon;
  - modern and rope-tension snares, including a real cross-stick;
  - group and solo claps, and a slapstick;
  - closed, open and loose hi-hats, and cymbals;
  - shakers, cabasa, tambourine and sleigh bells;
  - toms, congas and bongos;
  - five timpani, and deep drums on the 808 pad.
- Source: the Versilian Community Sample Library, CC0 (public domain). See `public/samples/recorded/LICENSE.txt` and SOUNDS.md.
  - No brand names are used. Public-domain audio wouldn't make brand names safe to use: those are trademarks, not copyright.
  - No public-domain reggae or drum-machine recordings exist, so the reggae and retro sounds are synthesized.
- Kicks, toms and 808s were retuned onto exact 432 notes. Stage 15 measures each one in the app's own export: all are within ±0.2 Hz.
- Each file downloads the first time it is previewed and is then stored like a sample (same content-hash id). It then works offline, exports, and travels with the project.
- Tests:
  - stage 15 passes 18/18;
  - stages 9–14 are updated for 11 chips per drum instrument;
  - the two-device sync test passes 11/11. It now includes a Keys slot, using throwaway accounts deleted afterwards along with their rows and files.

## Stage 16 — Recorded Bass and Keys (CC0)

- A **Recorded** category in the Bass and Keys libraries: 9 real instruments each, multisampled; Bass now has 11 (242 zones, 238 distinct files, 25.3 MB).
  - Bass: Concert Grand Low, Upright Piano Low, Lever Harp Low, Chapel Organ Bass, Concert Harp Low, Marimba Low, Tenor Sax Low, Soft Pedal Organ, Harpsichord Low.
  - Keys: Concert Grand, Upright Piano, Harpsichord, Concert Harp, Chapel Organ, Vibraphone, FM Tine Piano, Hand Bells, Dan Tranh Zither.
  - A recording every 2 semitones where the library has one (pianos, harpsichords, organs, sax); otherwise as sampled (harps, vibraphone and FM piano every 3–4, marimba every 4–7).
  - Up to 4 s per zone. Organs and sax loop seamlessly (a whole number of cycles, crossfaded), so held notes keep sounding.
- Source: VCSL, CC0 — see `public/samples/recorded-keys/LICENSE.txt` and SOUNDS.md. Built by `scripts/samples/build_recorded_keys.py` from `recorded_keys.json`.
- Pitch: each zone's sounding pitch is measured from its harmonic series, then the zone is resampled onto the exact 432 note.
  - The library's file names are often an octave off (the "middle C = C3" convention, and register breaks). The build ignores the labels' octave and drops zones that disagree with the rest of their instrument.
  - Two pipe-organ sets were left out because their recordings are inconsistent.
  - A bass recorder was left out because it sounds F3–F5, too high for Bass.
- How it plays: `SynthParams.sample.zones`; a note plays the nearest zone, shifted by the semitones between them. The envelope and filter knobs still apply.
  - Zones are referenced assets, so they export, sync and travel with the project.
  - Files are fetched the first time a sound is clicked (or a project needs them) and stored like any sample.
- Tests:
  - stage 16 passes 10/10. Each instrument is measured in the export at its lowest zone, between two zones and its highest zone: all within ±2.5 ¢, with an octave guard. Held notes keep sounding past 4 s; Custom keeps the zones; each file downloads once;
  - unit tests pass 61/61;
  - stage 14 now expects the Recorded chip.
- Two more real basses in Bass › Recorded, which now has 11 sounds:
  - **Fingered Electric Bass**: Karoryfer "Black and Blue Basses", CC0. The library has a note on every semitone, so there is a zone every 2 semitones, E1–F#3.
  - **Upright Double Bass**: plucked, from VSCO 2 Community Edition, CC0.
  - Both libraries' licence files were read. Both are credited in `public/samples/recorded-keys/LICENSE.txt` and SOUNDS.md, though CC0 needs no credit.
  - The build reads recordings from several libraries (`vcsl=… karoryfer=… vsco2=…`). It now also understands flat note names ("bb2") and never takes a pitch below 27 Hz.
- **Pad › Recorded** (9 sounds, all looping so notes can be held):
  - Violin Ensemble, Viola Ensemble, Cello Ensemble, French Horn, Concert Flute, Clarinet, Oboe: VSCO 2 CE, CC0.
  - Soft Chamber Organ (4-foot stop) and Recorder Consort: VCSL, CC0.
  - Same processing as the other recorded sounds, with a longer release (0.9 s) so pads fade out.
  - The VSCO organ was left out: it is the same pipe-organ set whose octaves are inconsistent.
  - Ensembles and vibrato: each harmonic is a cluster of peaks, so the build counts a cluster once and takes its energy-weighted centre (`"vibrato": true`). The string sections keep every zone; cello is now every 2–4 semitones.
  - Pads keep the instrument's balance but no note sits more than 12 dB below the loudest (`"balance": 12`). The flute's soft low register was too quiet to use otherwise.
  - Totals for all recorded Bass, Keys and Pads: 340 zones, 41 MB, downloaded only when a sound is clicked.
  - Stage 16 now also covers Pad: it passes 14/14, all pads within ±2 ¢ in the export. Stage 14 expects the Recorded chip on Pad.

## Stage 17 — Recorded drum kits

- Four new kits in the Kit menu, each made only of real recordings (one from each pad's Recorded category, CC0 VCSL):
  - **Recorded Studio**: muted bass drum, live snare, group claps, live hats, shaker, high tom, deep bass drum.
  - **Recorded Orchestra**: concert bass drum, rope-tension snare, slapstick, foot hat, suspended cymbal, sleigh bells, mallet tom, timpani.
  - **Recorded Hand Drums**: cajon, side-stick, room claps, ghost hat, finger cymbal, cabasa, conga, frame drum.
  - **Recorded Roots Reggae**: round bass drum, real cross-stick, single clap, soft hat, loose open hat, tambourine, quinto (funde-style), timpani.
- Choosing a kit downloads its 8 files once (a "Loading…" note shows while it does), then plays them from the device.
- The kit line credits "Versilian Community Sample Library (VCSL) · CC0 1.0". The kit stays "All beats at 432": the pitched recordings are already retuned.
- `kitFrom()` builds the Reggae kit and the recorded kits from sound names, and fails loudly if a name is missing. The unit test `tests/drumKits.test.ts` checks every kit.
- Tests:
  - stage 17 passes 7/7;
  - stages 5, 7, 14 and 15 pass 81/81;
  - unit tests pass 62/62.

## Stage 16b — More recorded instruments, and Lo-fi

- The Sampler stays as it is: load your own audio. Recorded instruments live in the Sounds browsers.
- **Keys › Recorded** (16): adds Rosewood Xylophone, Bright Glockenspiel, Gourd Balafon, Thumb Kalimba (named apart from the synth Xylophone, Glockenspiel, Balafon and Kalimba), Plucked Psaltery, Wine Glasses (4 notes, all the library has) and Clavisynth.
  - Bars and tines (balafon, kalimba, glockenspiel) have overtones that aren't a harmonic series, so the build takes their strongest low peak as the pitch (`"mode": "bar"`).
  - Tubular bells were left out: the pitch you hear from a chime is created by the ear and isn't present as a peak, so it can't be measured and retuned reliably.
- **Pad › Recorded** (13): adds Trumpet, Trombone, Harmonica and Ocarina, all looping.
  - Bowed psaltery was left out: every recorded bow stroke fades within the 4 s, so no clean sustain loop exists.
- **Bass › Recorded** (12): adds Bassoon, looping.
  - A low tuba was left out: the free library has a 9-semitone hole in its low notes (too big a stretch), so tuba is left out of Pad too.
- **Lo-fi** (9 in Keys, 9 in Pad): each is one recording stretched over the whole keyboard (the classic sampler wobble), softened at 5.5 kHz.
  - They reuse the recorded files, so there is nothing extra to download, except the didgeridoo drone. It is one unlabelled VCSL recording; the build measures its pitch and retunes it to 432.
  - They are still exactly on the 432 grid, because the recording sits on its 432 note.
- Build: file patterns can use `*`, and a sound can be a single named file (`"file"` plus a `"label"` guess).

## Stage 18 — Step-sequencer row Mute / Solo

- Every row of the step sequencer has **M** (mute) and **S** (solo) buttons, right of the drum name, styled like the track buttons in the arrangement.
  - A muted row is silent. If any row is soloed, only the soloed rows play; a row that is both muted and soloed stays silent.
  - Rows that won't be heard are dimmed.
- Mute and solo are stored on the pad (`DrumPad.mute` / `solo`), so they are saved with the project and undo with Ctrl/Cmd+Z.
  - Choosing a different sound for a pad keeps its mute or solo. Saving a pad to a Custom slot does not copy them.
- They are applied where drum events are collected (`collectEvents`), so they take effect within the scheduler's 120 ms lookahead and apply to exports.
  - Stems also follow them: a muted row is part of the drum programming, not a mixer setting.
- Clicking a pad name to audition it still plays, even when the row is muted.
- Checks:
  - unit test in `tests/schedule.test.ts`;
  - stage 18 passes 6/6: buttons on every row, mute and solo heard in an export render, stored on the pads, undo;
  - unit tests pass 64/64; stages 5, 7, 11 and 17 pass 61/61.

## Stage 19 — Lo-fi drums

- Every drum instrument has a **Lo-fi** category (9 sounds each, 72 in all), after Recorded.
- Each one is a Recorded hit put through an old-sampler treatment, from gently dusty to heavily crunched (`scripts/samples/build_lofi_drums.py`):
  - slowed down by 0, 2, 5, 7 or 12 semitones;
  - tape-style saturation;
  - bit depth (12 down to 6 bits) and sample-rate reduction (sample-and-hold, aliasing kept on purpose);
  - a low-pass filter (9 kHz down to 3.5 kHz).
- Names follow the treatment: Tape, Dusty, Worn, Crushed, Faded, Grit, Murky, Warped and Bit, plus the source, e.g. "Faded Round Drum".
- Kicks, toms and 808s land on another note of the 432 grid, never below F1 (kick and 808) or C2 (tom).
  - The build measures each one again over the same part of the hit, stretched by the slow-down: all are within ±5 ¢.
  - Stage 19 measures them in the app's export: all are within ±10 ¢.
- Kit menu: **Lo-fi Tape**:
  - Kick: Faded Round Drum
  - Snare: Dusty Soft Snare
  - Clap: Tape Claps
  - Closed Hat: Dusty Pedal Hat
  - Open Hat: Tape Open Hat
  - Shaker: Dusty Fast Shaker
  - Tom: Faded Conga
  - 808: Warped Frame Drum
- Size: 72 files, 3.5 MB in `public/samples/lofi-drums/`, fetched only when used.
- Checks:
  - stage 19 (the stage 15 run, on Lo-fi) passes 18/18;
  - stage 17 now includes Lo-fi Tape;
  - stages 9, 11, 12 and 13 now expect 12 categories;
  - unit tests pass 64/64;
  - stages 5, 7, 9–19 pass.
- The ffmpeg `acrusher` filter produced NaN samples, so the bit and rate reduction is done in numpy.

## Stage 20 — One Drums page

- A drum track has a single editor tab, **Drums**, instead of the "Step sequencer" and "Instrument · Drums" pages. Both showed the same drum settings, which was confusing.
- Layout:
  - **Top:** Kit menu, Load sample pack…, kit credit, tuning status.
  - **Left:** the step grid. Each row's name chooses that drum (it also plays it), followed by its M/S buttons. The separate Kick/Snare/… buttons are gone.
  - **Under the grid:** Clear pattern, Swing, Clip length, and **Slice a loop onto the pads ▸**. The slicer is folded; it opens by itself when the track already has a loop loaded.
  - **Right:** the chosen drum. Its name and 432 status, ▶ Hit, Load sample… and **Adjust ▸**.
    - Its sound browser comes first. Below it, Adjust opens the settings: Pitched, Root note, Match song key, Tune, Level, Decay, sample start/end.
    - Adjust stays open or closed as you move between drums.
    - Drums without a sound list (slices) always show their settings.
- No clip selected: the grid is greyed, with **+ Add a clip**, which adds a one-bar drum clip at the playhead's bar and selects it.
- The selected drum, the Adjust state and the slicer state live in the UI store (`drumPad`, `drumAdjust`, `drumSlicer`).
- Browser checks:
  - Selecting a drum now uses the row names (`padsel-<i>`) instead of pad buttons.
  - Stage 2 opens the slicer, and stage 7 opens Adjust.
  - Stage 20 passes 7/7.
- Unit tests pass 64/64.

## Stage 21 — Per-drum FX

- Each drum has **FX ▸** next to Adjust on the Drums page: up to 3 effects, applied in order to every hit.
  - Each effect has presets plus knobs. Moving a knob turns the preset into "Custom".
  - An effect can be switched off without losing its settings, moved earlier in the chain (↑) or removed.
  - The FX button shows how many effects are on.
- The 12 effects are inspired by what the SP-404 MKII offers for one-shots, under our own names and settings (`core/padFx.ts`, `audio/padFx.ts`):

| Effect | Knobs | Presets |
|---|---|---|
| Tone | type (low-pass, high-pass, band-pass), cutoff, resonance, drive | Dull, Thin, Telephone, Squelch |
| Crush | bits, rate, mix (AudioWorklet sample-and-hold, `public/padfx-worklet.js`) | 12-bit Classic, Dusty, Crunchy, Broken |
| Drive | type (warm, hard, fuzz), amount, tone | Warm Tape, Hot, Fuzz, Destroy |
| Vinyl / Tape | crackle, hiss, age, wobble | Clean Vinyl, Dusty Record, Old Cassette, Worn Out |
| Resonator | note on the 432 grid, ring, harmonics, mix | Hollow, Metal Ring, Bell, Drone |
| Ring | note on the 432 grid, mix | Subtle, Bell, Robot |
| Space | size, damping, pre-delay, mix (synthesised impulse) | Small Room, Plate, Hall, Huge |
| Echo | time (1/16 … 1/4, tempo-synced), feedback, tone, mix | Slap, Tape, Dub, Quarter |
| Motion | type (chorus, flanger, phaser), rate, depth, mix | Chorus, Jet, Slow Phase, Wobble |
| Punch | attack, sustain, low, mid, high | Snap, Fat, Tight, Boom |
| Pitch Drop | drop to (full stop, octave, fifth, fourth, whole tone), start, length | Tape Stop, Record Brake, Octave Dive, Slow Sag |
| Chop / Pan | mode (gate, pan, both), rate (tempo-synced), depth | Stutter, Gate, Auto-Pan, Ping-Pong |

- Tuning:
  - Resonator and Ring start on the drum's own note, or the song key for unpitched drums. Their note is a 432 note, and presets keep it.
  - Pitch Drop slides with a delay line and ends exactly on a 432 note.
- Saved on the pad (`DrumPad.fx`):
  - They go with the project, undo, and are saved with the drum to a Custom slot.
  - Choosing another sound keeps the drum's effects; a Custom sound with its own effects brings those instead.
  - Choosing a kit puts in that kit's own effects; your edits of the kit you leave are kept (Stage 24).
- Playback and export use the same per-hit chain. Exports add the longest effect tail.
  - Vinyl/Tape wobble moves the pitch around its note (it averages on the note).
  - The crusher's hold phase can differ by a few samples between live playback and the export.
- Reverse came in Stage 22.
- Checks:
  - stage 21 passes 9/9:
    - every effect changes the exported hit;
    - echo and space tails are in the export;
    - the Resonator on A4 measures 432.00 Hz;
    - a Pitch Drop by a fifth lands on its note within ±1 ¢;
    - the crusher holds 92% of samples at 4 kHz;
    - the UI adds 3 effects, changes presets and knobs, switches off, removes, keeps effects across a sound change, and undoes;
  - new unit tests in `tests/padFx.test.ts`; unit tests pass 68/68;
  - full browser suite (stages 1–3, 5–21): 290/291. The one failure was a timing flake in stage 13 (a Lo-fi file still downloading); stages 12 and 13 now wait for the sound, and pass 26/26.

## Stage 22 — Reverse, Intensity dials, ↺ resets, all effects listed

- **FX shows all 13 effects, every one off by default**, in chain order:
  - Reverse → Tone → Punch → Drive → Crush → Vinyl/Tape → Resonator → Ring → Pitch Drop → Motion → Chop/Pan → Echo → Space.
  - Tick an effect to switch it on; its preset, dials and Reset then appear.
  - Switching it off keeps its settings. The 3-effect limit, the add menu, ↑ and × are gone.
  - `activeFx` in `core/padFx.ts` picks the effects that are on, in chain order.
- **Reverse** (13th effect):
  - Knobs: length, fade-in. Presets: Swell, Suck, Full, Backwards Hit.
  - How it works:
    - the hit is rendered offline once, then reversed and cached (`prepareReverse` in `audio/render.ts`, the `REVERSED` cache);
    - live, the engine prepares it on load, when you hit the drum, and when the project changes while playing;
    - the export prepares it at the export's sample rate.
  - Playback takes the last `length` seconds of the reversed hit, so it swells into the attack; it can't be longer than the hit itself.
- **Intensity dial** on every effect:
  - It blends the effect's input with its output: 0% bypasses it, 100% is the full effect.
  - Default 100%. For Reverse it blends the forward and reversed hits.
- **↺ resets**:
  - Every effect dial and menu has its own ↺, and so does Intensity. Double-clicking a dial does the same.
  - A dial's default is its preset's value. A tuned note's default is the drum's note, or the song key.
  - "edited" marks a moved effect, and Reset puts the whole effect back on its preset.
  - The Adjust dials (Tune, Level, Decay, Pitch, Root) have ↺ back to the chosen sound's own values.
- Checks:
  - stage 21 now passes 12/12:
    - all 13 listed and off;
    - switching on adds effects in chain order;
    - preset, edited, ↺ and Reset;
    - off keeps the settings;
    - Reverse peaks at the end of the reversed clap;
    - Intensity 0% is identical to dry, and 50% halves the echo;
    - Adjust ↺.
  - unit tests pass 71/71.

## Stage 23 — Sound FX on every track, 7 new effects, tabs

- **Every instrument and audio track has an FX panel**:
  - It sits under Instrument › FX (Show/Hide, with the count of effects on). The effects are stored as `Track.soundFx`.
  - Every note (synth, recorded instrument, sampler) or audio clip the track plays goes through them, live and in the export.
  - The chain is built per note (`audio/soundFx.ts`), so Swell, Vibrato, Pitch Drop and Auto-Filter start with each note.
  - Reverse on a note:
    - plays the note's first Length seconds backwards, swelling into it;
    - each distinct note is rendered once ahead (`prepareNoteReverses`); a live key renders on first press.
  - Reverse on an audio clip plays the clip backwards.
- **7 new effects (20 in all)**, each with presets, its own dials, an Intensity dial and ↺:

| Effect | Kind | Knobs | Presets |
|---|---|---|---|
| Swell | Shape | time, curve, start level | Soft Bow, Slow Swell, Backwards Feel, Ease In |
| Compress | Shape | threshold, ratio, attack, release, makeup | Gentle, Even, Squash, Keep the Attack |
| Octave | Pitch | adds (below, above, both, two below), level, original | Sub, Sparkle, Organ, Deep |
| Harmony | Pitch | voice 1, voice 2 (3rds … octave, above or below), level, original | Fifths, Major, Minor, Power, Sus |
| Vibrato | Movement | rate, depth (cents), comes in | Gentle, Singer, Wide, Warble |
| Tremolo | Movement | rate (tempo-synced), shape, depth | Soft Pulse, Choppy, Slow Wave, Triplet |
| Auto-Filter | Movement | moves (back and forth, opens up, closes down), speed (synced), cutoff, range, resonance | Wah Wah, Slow Sweep, Open Up, Close Down, Funk |

  - Octave and Harmony use a pitch-shift AudioWorklet (`pad-shift` in `public/padfx-worklet.js`).
    - It uses exact ratios, so a 432 note moves to another 432 note.
    - Measured: A4 an octave down = 215.3 Hz (−5 ¢); a fifth up = 647.9 Hz.
- **Tabs by kind** on both FX panels (drums and tracks):
  - All · Shape · Grit · Pitch · Movement · Space; each tab shows how many effects are on.
  - Each effect carries a tag: 🥁 drum (the 13 from the drum set, made for hits) or ♪ notes (made for notes and held sounds).
  - Every effect works on anything, drums included.
- Chain order: Reverse → Swell → Tone → Punch → Compress → Drive → Crush → Vinyl → Resonator → Ring → Octave → Harmony → Pitch Drop → Vibrato → Tremolo → Auto-Filter → Motion → Chop → Echo → Space.
- Checks:
  - new stage 22 passes 10/10:
    - all 20 effects change a synth note;
    - Octave and Harmony land on 432 notes;
    - Swell and Tremolo;
    - Reverse on a note and on an audio clip;
    - tabs, tags, switch on and ↺;
    - live keys through the chain;
    - the audio-track panel.
  - stage 21 now checks all 20 effects on a drum hit.

## Stage 24 — Kits keep your edits on the project

- Switching kits no longer throws away your edits. The kit you leave keeps everything you changed:
  - sounds, samples, tuning, levels and decay;
  - effects.
- The edits are stored on the drum track (`drums.kitEdits`, see `core/kitEdits.ts`) and saved with the project, locally and in the cloud.
- Their samples count as used, so they're kept and backed up.
- Choosing that kit again brings the edits back, with a toast.
- The kit menu marks edited kits "· edited".
- **Reset kit** appears when the current kit differs from the kit as it comes. It puts the kit back, and Undo brings the edits back.
- Row mute and solo belong to the rows, so they stay put when you switch kits.
- Sample packs aren't kept this way: their pads are the pack.
- Checks:
  - new stage 23 passes 6/6:
    - marked edited and Reset kit offered;
    - switching keeps the edits and the row's mute;
    - the edits survive a reload and come back;
    - Reset kit and Undo;
    - a freshly chosen recorded kit isn't marked edited.
  - stages 2, 5, 7, 14, 17 and 21 pass 101/101; unit tests pass 71/71.

## Stage 25 — Bass, Keys and Pad sounds keep your edits on the project

- Works like the drum kits. Picking another sound stores the settings of the one you leave on the track (`Track.synthEdits`, see `core/synthEdits.ts`), keyed by library and sound.
- Picking it again brings your settings back, with a toast. Single-click previews also play your edited version.
- The edits are saved with the project, and their recorded-instrument samples count as used.
- Edited sounds show "edited" on their pad. "In use: … (edited)" offers **Reset sound**, and Undo brings the edits back.
- Changing Osc 1 or Osc 2 no longer renames the sound to "Custom", so the edited sound keeps its name.
- Checks:
  - new stage 24 passes 5/5;
  - stages 2, 7, 14, 15 and 16 pass;
  - unit tests pass 71/71.

## Stage 26 — Save your own kits and drum patterns

- **Save kit as…** (Drums page, kit bar) saves every drum under a name you choose:
  - sound, sample, tuning, level, decay and effects;
  - the kit's credits/licence info.
- The kit appears in the Kit menu under **My kits**, in any project, and the track switches to it.
  - **Save** writes your later changes into it, and Reset kit goes back to the saved version.
  - **Rename** and **Delete** are there too. Deleting it leaves tracks using it with their drums.
  - Kept edits (Stage 24) work for your kits too, as `my:<id>` refs in `drums.kitEdits` (see `core/kitEdits.ts`).
- **Patterns:**
  - **Save pattern as…** stores the clip's 16 steps per row (soft hits too) and its swing.
  - **Load into this clip… / Load into a new clip…** puts one in the selected clip (Undo puts the old steps back), or in a new one-bar clip at the playhead.
  - Rows are matched by drum type (kick, snare, hat…), then name, then row. Rows with no matching drum are named in a toast.
  - **Manage** has Rename and Delete.
- **Storage** (`store/library.ts`):
  - Kept on this device (IndexedDB) and, when signed in, synced to the account in the new table `library_items`. Each user can only read and change their own rows.
  - Migration `20261208120000_library_items.sql`.
  - Rules are like Custom sounds:
    - items merge one at a time, and the newest change wins;
    - deletes sync as tombstones;
    - a kit's samples upload once;
    - account items leave the device on sign-out.
  - **Supabase cron** `purge-library-tombstones` runs nightly at 03:17 and removes tombstones older than 90 days.
- Checks:
  - new stage 25 passes 5/5:
    - Save kit as, the My kits menu and Save;
    - the kit comes back with level, tuning and effect;
    - after a reload, in a new project with another kit, the pattern loads into a new clip with rows matched, soft hit and swing kept;
    - rename and delete.
  - Stages 17, 23 and 24 pass; unit tests pass 71/71.
  - The cloud sync path wasn't exercised: that needs a test account, and the cloud scripts create accounts.

## Stage 27 — Save Bass, Keys and Pad sounds as your own

- Buttons on the "In use" line of the Bass, Keys and Pad sound browser:
  - **Save sound as…** saves the sound in use, with all its knob settings, into the first free **Custom** slot under a name you choose. The track then switches to it.
    - Custom is unlimited (Stage 28).
  - **Save** (on one of your sounds, once you've changed it) writes the changes into it.
  - **Rename** renames it.
- These use the same Custom slots as before: on this device, and synced to your account (`custom_sounds`). `saveCustomSynth` now takes an `id` so Save and Rename keep the sound.
- Checks: stage 24 now passes 7/7, with Save sound as, Save, Rename and the sound coming back. Stage 14 passes; unit tests pass 71/71.

## Stage 28 — Custom is unlimited

- Every Custom chip has no limit any more: the drum sounds and the Bass, Keys and Pad libraries.
  - It shows your saved sounds followed by one **+ Save here**.
  - A removed sound leaves a free slot that the next save reuses. Slots are numbered, so deletions still sync.
- The store (`store/customSounds.ts`) grows each family's slot list as needed. Sync covers every slot either side has.
- Supabase: `custom_sounds.slot` now allows 0–9999 instead of 0–8 (migration `20261208150000_custom_sounds_unlimited.sql`).
- Checks: stage 24 saves 10 more Bass sounds and checks that all 11 show with one "Save here".

## Stage 29 — The Library page

- A **Library** button at the right of the top bar opens a page with everything you've saved, in place of the arrangement. **← Back to project** or Esc returns.
- Side menu: Everything, Kits, Drum patterns, Sounds, each with a count. It also shows whether the library is synced to your account or only on this device.
- Search box and sort (recently changed, or name). The search, section and sort are kept in `localStorage` so they survive a refresh (nothing private in them).
- **My kits** cards: each drum with its 432 note when pitched and an FX mark when it has effects on.
  - **Use on drum track** puts the kit on the selected drum track (else the first one; a drum track is added if there is none).
  - **▶ Play all** plays every drum once.
  - ⋯ Rename, Duplicate, Delete.
- **My patterns** cards: a mini step grid (full and soft hits) with drum count and swing.
  - **Load into clip** loads into the selected drum clip, else a new one-bar clip at the playhead (same matching as the Drums page).
  - **▶ Preview** plays two bars on the drum track's kit.
  - ⋯ Rename, Delete.
- **My sounds**: every Custom sound, drums and Bass / Keys / Pad, with its library.
  - **Use on …** puts a Bass / Keys / Pad sound on a synth track of that kind (the sound it leaves keeps its edits), and a drum sound on the drum of its kind.
  - **▶** previews it; ⋯ Rename, Delete.
- Previews render offline through the same code as playback (`app/libraryActions.ts`), using the open project's tempo and master, then play once. The project is not touched.
- While the page is open, shortcuts that edit the arrangement (Delete, keyboard piano, etc.) are off; Space still plays and stops.
- Checks: stage 26, 8/8 — the button and empty page, listing and counts, search after refresh, using each kind on the project, previews, rename / duplicate / delete, shortcuts and Esc.
- Top bar tightened so it fits without scrolling from 1280 px wide; the full wording stays in each tooltip.
  - Up to 1700 px: the brand name and "· whole song" are hidden, "Export…" becomes ▾, and the backup pill says Saved / Backed up.
  - Up to 1380 px: icons only for the backup pill (its dot) and Library, and the badge reads "432".

## Stage 30 — Tablets and phones

- **Tablets** keep the desktop layout. Below 1280 px the top bar moves undo, redo, Import and Export options into a **⋯** menu. Below 900 px it also moves the tempo, loop, metronome and computer keyboard there. The bar fits without scrolling on an iPad held either way.
- **Phones** (narrower than 760 px, or a short touch screen held sideways) show one full-screen view at a time, chosen from a tab bar at the bottom:
  - **Song**: the arrangement, with narrow track headers (name, M, S, arm). Volume and pan are on the Mixer tab.
  - **Edit**: the selected clip or track (Drums page, piano roll, sound browser, waveform), full screen.
  - **Mixer** and **Library**.
- On phones the top bar has the logo, the song, ⏮ ▶ ■ ●, the position and the ⋯ menu. The ⋯ menu holds the tempo, loop, metronome, undo and redo, import, export, recording setup, the 432 check, backup status and sign-in.
- In portrait the drum grid fits the width: the M and S columns are hidden, and they show when the phone is held sideways. The sound list and drum settings stack under the grid.
- Dialogs fill the screen, toasts sit above the tab bar, and inputs use 16 px text so phones don't zoom in on focus.
- **Touch**:
  - Tap a clip to select it, then drag the selected clip to move it or its edges to trim. A finger that starts on an unselected clip still scrolls the arrangement.
  - Notes, note edges, velocity bars and the ruler drag with a finger. These drags now use pointer events, so mouse and touch share the same code.
  - Double-tap works as double-click everywhere: choose a sound, make a clip, delete a note, rename a track. `lib/doubleTap.ts` sends one double-click when the browser doesn't, and never two.
  - Fixed a bug found along the way: on touch, the browser's follow-up mouse event reached the lane under a clip and cleared the selection.
- Also fixed: mixer channel names and faders were squashed when the editor was short, on desktop too.
- Checks: stage 27, 7/7. Covers an iPad in portrait and landscape, and an iPhone in portrait and landscape: the top bar and page fit, tabs, tap to select, step taps, double-tap a sound, the Mixer, the Library and the ⋯ menu tempo.

## Stage 31 — Name on save, My songs, back up everything on sign-in

- **Saving an untitled song asks for its name.** Saving a song still called "Untitled song" (Ctrl/⌘ S, or Save in My songs) asks "Name this song" first. Cancel saves it as it is; the song autosaves anyway. Save As and Rename on an untitled song start with an empty name.
- **My songs.** Clicking the song name in the top bar opens a folder of every song, newest first:
  - songs on this device, plus, when signed in, songs in your cloud backup that aren't on this device yet;
  - each row shows when it was last changed, its tracks and tempo, and a cloud mark when it's backed up;
  - one click opens a song, and a song only in the cloud downloads first.
- Inside My songs:
  - a search box (a draft, so it survives a refresh and clears on sign-out);
  - **+ New empty project**, Save, Save As…, Rename… and the demos;
  - Manage songs & backups… (the full Projects window, with delete and revision history), Download backup, Restore backup, and help.
- It fills the width on a phone.
- **Signed in = everything backs up.** At sign-in, and when the app starts signed in, every song on this device turns on cloud backup. That includes songs made while signed out. Songs that belong to another account are left alone.
- Your sounds, kits and patterns load when the app starts, so they sync at sign-in too, not only once their panel has been opened.
- The Library's search is now a draft too, cleared on sign-out like every other form.
- Checks: stage 28, 6/6 — naming on save (and Cancel), no prompt for a named song, My songs listing, opening and search after a refresh, and the folder on a phone. Stages 5, 6 and 10 still pass. Auto backup at sign-in needs an account, and the cloud scripts create accounts, so it wasn't run here.

## Stage 32 — My songs as a tree: Recent, folders

- **The list is a tree now**, so it stays short however many songs you have:
  - **▾ Recent** — the last 5 songs opened on this device, newest first;
  - **▾ My songs** — your folders (📁, each opens and closes, with a count), then the songs that aren't in a folder, newest first.
- **Folders:** **+ Folder** next to My songs makes one. Each song has a **⋯** menu: *Move to* a folder, back to *My songs (no folder)*, or *+ New folder…*. On a computer you can also drag a song onto a folder (or onto My songs to take it out). A folder's ⋯ renames or deletes it; deleting a folder never deletes songs, they go back to My songs. Save As puts the copy in the same folder as the original.
- **What you left open stays open:** which groups and folders are open or closed is remembered on this device across refreshes. Folders start closed; a closed folder shows a gold dot when the open song is inside it.
- **Search** flattens the tree and says which folder each match is in.
- Folders are library items (`kind = 'folder'`, data = the song ids), so signed in they sync to your account like kits and patterns: newest change wins, a deleted folder is a tombstone removed by the nightly cron. Migration `20261208190000_library_song_folders.sql` allows the new kind.
- On a phone the ⋯ buttons are finger-sized and the panel still fits the screen.
- Checks: stage 29, 10/10 (Recent order, make a folder, ⋯ move, drag into a folder, Save As into the same folder, open state remembered after a refresh, search across closed folders, delete folder keeps songs, open from Recent, phone). Stage 28 is updated for the tree, 6/6. Folder sync to an account needs a signed-in account, so it wasn't run here.

## Stage 33 — Bells: 72 bells and gongs from around the world

- **New instrument: Bells.** “+ Bells” (next to + Synth) adds a track that starts on the tower bell and browses its own library. Any synth track can switch to it with the “Bells sounds” menu. Custom slots work and sync like the other instruments (migration `20261208210000_custom_sounds_bells.sql`).
- **8 categories of 9 (72 sounds), 2 of them gongs:**
  - **Recorded Bells** (real recordings): Orchestra / Tower / Old Chimes (three sets of tubular bells), Tubular Glockenspiel, Tuned Bell Tree, Soft Glockenspiel, Agogo Pair, Pasture Cowbells, Nepalese Hand Bells.
  - **Ancient Bells**: Bianzhong and Bianzhong Side (the two-tone bronze chime bells of the Zhou dynasty, c. 433 BC), Bonsho (Japanese temple bell, struck by a log), Emille Bell (Korea's Divine Bell of King Seongdeok, 771 AD, and its slow pulse), Struck Bowl and Rubbed Bowl (Himalayan singing bowl), Rin (Japanese prayer bowl), Ghanta (Hindu temple bell), Celtic Iron Bell (early Irish monks, c. 600 AD).
  - **Temples & Towers**: Carillon, Cathedral Bourdon, Zvon (Russian Orthodox), Change Ringing, Ship's Bell, Sanctus Bell, Major Third Bell, Tolling Bell, Village Chapel.
  - **World Bells**: Gankogui (Ewe double bell, Ghana), Tingsha (Tibet), Tintinnabulum (Rome), Ghungroo (Indian ankle bells), Camel Bell (Silk Road), Alpine Cowbell, Furin (Japanese wind bell), Ching (Thailand), Sistrum (ancient Egypt).
  - **Recorded Gongs** (real recordings): Great, Thunder, Soft, Second and Whisper Gong, Gong Roll, Gong Scrape, Gong Smack, Low Gong Smack.
  - **World Gongs**: Gong Ageng, Kempul, Kenong, Bonang (Javanese gamelan), Balinese Shimmer (paired gongs that beat), Chau Gong (Chinese tam-tam that blooms), Opera Gong Rising / Falling (Peking opera gongs that bend), Kulintang (Philippines).
  - **Struck Metal** (real recordings): Forge Anvil, Brake Drum, Bowed Brake Drum, Orchestra Triangle, Finger Cymbals, Mark Tree Sweep, Sleigh Bell Shake, Himalayan Bell Ring, Singing Metal.
  - **Dream Bells**: Wind-up Music Box, Celesta, Crystal Bowl, Ice Bell, Halo Bell, Glass Harmonica (1761), Space Chime, Toy Piano Rods, Deep Space Gong.
- **How they sound:**
  - **Modal bells** (new in the engine, used live and in exports): each bell is its own partials, at the ratios the real instrument rings with, hanging off the 432 note you play. Each partial has its own ring time; bells can beat (the slow “wah” of big bells, the fast Balinese shimmer), bloom (tam-tam, rubbed bowl) and bend (opera gongs). A filtered strike marks the hit. Harder playing brings out the high partials, and low notes ring longer than high ones.
  - **Recordings:** 27 sounds from the CC0 libraries (VCSL, VSCO 2 CE), each zone resampled onto its 432 note. They're fetched the first time a sound is clicked (9.3 MB in all).
- Checks: stage 30, 8/8:
  - the track and its 8 × 9 browser;
  - Carillon's nominal on the grid (0.0 ¢) with its minor-third tierce, still ringing after 2 s;
  - the opera gong climbing ~280 ¢; the rubbed bowl blooming;
  - the recorded Great Gong striking on 432's D3 (1.2 ¢), then gliding up as real big gongs do; the chimes loading;
  - all 45 modelled sounds rendering audible and finite; the sound kept after a refresh.
- Unit tests: 72 names unique across every instrument, recorded zones fetched from bells-*.flac, modelled partials valid.

## Stage 34 — Built-in drum patterns by genre

Status: done.

- The Drums page's **Patterns → Load into…** menu now lists 35 built-in one-bar grooves, grouped by genre under your own patterns. Each option shows a suggested BPM, and hovering shows a short description.
  - Reggae: One Drop, Steppers, Rockers, Rub-a-Dub, and Lion Heartbeat (made here: a Nyabinghi heartbeat on the tom under a one drop, with a dub sub).
  - Hip Hop, House, Techno, R&B, Jazz, Afrobeats, Funk and Drum & Bass.
- Rows match drums by type, so a pattern works with any kit. With the Reggae kit, the snare row plays the cross-stick.
- Loading a pattern replaces the selected clip's steps and swing (Undo puts them back). With no clip selected, it makes a new clip at the playhead. The toast says which tempo the groove suits best when the song's tempo is far from it.
- Code: src/core/patternLibrary.ts. Checks: tests/patternLibrary.test.ts and scripts/stages/31.cjs. Stage 25 now expects the menu to stay enabled once your own patterns are gone.

### Stage 34b — More grooves, and the menu shows which one you're on

- Added 30 more patterns, for 65 in all:
  - Reggae: Dancehall, Dub, Ska, Lovers Rock, Digital Riddim (10 in all).
  - Hip Hop: Old School Break, G-Funk, Jazzy Hop, Phonk.
  - House: Tech House, Chicago Jack, Afro House.
  - Techno: Detroit, Acid, Hard Techno.
  - R&B: 90s R&B, Quiet Storm, Alt R&B.
  - Jazz: Shuffle, Songo, Fusion.
  - Afrobeats: Afroswing, Highlife, Gqom.
  - Funk: Disco, Breakbeat, Syncopated Funk.
  - Drum & Bass: Halftime, Neurofunk, Jump Up.
- The Patterns menu shows the pattern the selected clip is on, with a tick, and the browser highlights it when the menu opens.
  - It is the last pattern loaded into the clip (stored as `patternId` on the clip). For older clips, it is any pattern whose steps and swing match exactly, your own included.
  - Changing a step marks it “(edited)” and shows a “↺ Back to …” button that reloads it (Undo brings your edits back).
- Code: `patternSteps` and `clipPattern` in src/app/controller.ts. The unit test checks that no two built-ins are the same groove. Stages 25 and 31 check the tick.

### Stage 34c — Dub

- The Patterns menu has a new Dub section with 8 grooves: Classic Dub (the earlier Reggae “Dub”, moved here), Roots Dub, Rockers Dub, Dubwise Rim, Echo Chamber, Digital Dub, UK Steppers Dub and Dubstep.
- Each leaves room for the echo: rim pickups, open-hat splashes and tom drops for the delay to throw back.
- There are now 72 built-in patterns in 10 genres.

## Stage 35 — Box select (like a marquee in an image editor)

Status: done.

- **Timeline:** drag on empty lane space to draw a dashed box. Every clip it touches is selected, across tracks.
  - Shift, Ctrl or Cmd while dragging adds to the selection.
  - The view scrolls when you drag past an edge.
  - A plain click still selects the track and moves the playhead.
  - Touch still scrolls the timeline.
  - The selected clips then move, copy (Ctrl/Cmd+C, V, D) and delete together, as before.
- The drum grid stays click-to-toggle. Box select there was added and then taken out on request.
- Checks: scripts/stages/32.cjs, using real mouse drags.

### Stage 35b — Box select in the piano roll

- Drag on empty grid to draw a box. It selects every note it touches, and Shift, Ctrl or Cmd adds to the selection. The view scrolls past the edges.
- The selected notes then move together (drag, Alt-drag copies), delete, quantize, humanize and nudge, as before.
- Arrow keys move the selection: up/down a semitone (Shift: an octave), left/right one grid step. They no longer move the playhead while notes are selected.
- A click on empty grid still adds a note. Drawing a long note in one go is now Alt + drag (previously a plain drag). On touch, a drag still draws a note.
- Checks: scripts/stages/33.cjs.

## Stage 36 — Reorder tracks by dragging

Status: done.

- Drag a track header up or down: anywhere on it except its buttons, sliders and name field, or by the ⋮⋮ grip next to the colour strip. The grip also works with a finger.
- A glowing line shows where the track will land, and the timeline scrolls when you drag past the edge.
- The track's clips, mixer strip, effects and automation go with it. Each move is one Undo step.
- A plain click still just selects the track.
- Code: `moveTrack` in src/app/controller.ts and `startTrackMove` in src/ui/Arrangement.tsx. Checks: scripts/stages/34.cjs.

### Stage 35c — Piano roll clicks

- With notes selected, a click on empty grid (or past the clip's end) only deselects them and adds no note. The next click adds one.
- Clicking a note that's already selected deletes it, so a note you've just made goes with one more click. An unselected note is selected by the first click and deleted by the second.
- In a box-selected group, a click picks just that note. Dragging still moves notes, a tiny jiggle counts as a click, and double-click and right-click still delete.

## Stage 37 — Timeline navigation: wheel zoom, zoom to fit, Follow modes

Status: done.

- **Zoom with the wheel or a pinch:** Ctrl/Cmd + scroll, or a trackpad pinch, zooms the timeline around the pointer, so the beat under it stays put. A plain scroll or two-finger swipe still scrolls. The − and + buttons zoom around the middle of the view.
- **Zoom to fit:** Shift+Z or the ⤢ button fits the selected clips to the view and scrolls their tracks into sight. With nothing selected, it fits the whole song.
- **Follow** (menu by the zoom buttons, or Shift+F):
  - Page (the default) turns the page when the playhead reaches the edge.
  - Smooth keeps the playhead a third of the way in and scrolls the song under it.
  - Off leaves the view alone, so you can work elsewhere while it plays.
  - Shift+F flips between Off and the last mode you used. The choice is remembered on this device.
  - On phones the menu is hidden and it follows by page.
- The shortcuts use Shift because plain Z and F are musical-typing keys. They're listed in the Help (?) dialog.
- To make room in the ruler corner, the snap menu shows just its value (e.g. “1/16”); its tooltip says what it is.
- Checks: scripts/stages/35.cjs.

## Stage 38 — Double-click a clip to loop it; classic loop icon

Status: done.

- Double-clicking a clip sets the loop to it, turns looping on and starts playing. If you double-click one of several selected clips, the loop covers all of them.
  - When stopped, or when the playhead is outside the new loop, it jumps to the loop start and plays. Already playing inside it, it just carries on looping.
  - The same double-click again (or L) turns the loop off, and playback carries on. Undo puts the old loop back.
  - Double-click still opens the clip's editor (on phones, the Edit view).
- The loop button (top bar and the ⋯ menu) shows the classic loop sign: two arrows chasing each other round a rounded box, drawn as an SVG. It replaces the “⟳” refresh arrow.
- Code: `loopClips` in src/app/controller.ts and `LoopIcon` in src/ui/TopBar.tsx. Checks: scripts/stages/36.cjs.

### Stage 34d — Browse drum patterns with ◀ ▶ and the arrow keys

- ◀ ▶ buttons beside the Patterns menu load the previous or next pattern into the clip, in menu order (yours, then each genre), wrapping round. With no clip selected, the first press makes a new clip, and the rest load into it.
- After picking a pattern from the menu or with ◀ ▶, the arrow keys browse too (→/↓ next, ←/↑ previous). The menu gets a gold outline and a “← → to browse · Esc to stop” hint.
  - Esc or a click anywhere else hands the arrows back to the playhead.
- Browsing loads quietly, with no toast for each one: the menu shows which pattern is on. Undo still steps back through them.
- Checks: added to scripts/stages/31.cjs.

### Stage 34e — Browse drum kits with ◀ ▶ and the arrow keys

- The Kit menu gets the same ◀ ▶ buttons, stepping through built-in kits then My kits and wrapping round.
- After picking a kit from the menu or with ◀ ▶, the arrow keys browse kits, with the same gold outline and hint. Esc or a click elsewhere stops. Kit and pattern browsing share the arrow keys: whichever you used last owns them.
- Recorded kits load their files first, so a quick run of presses could finish out of order. `setDrumKit` now keeps only the newest choice per track.
- Checks: added to scripts/stages/31.cjs.

## Stage 39 — Browse instrument sounds with ◀ ▶ and the arrow keys

Status: done.

- ◀ ▶ beside the sound-library menu (Bass, Keys, Pads, Bells) switch the track to the previous or next sound: every category in order, then Custom, wrapping round.
  - The category tab follows, and the sound's pad shows as in use.
  - When the song is stopped, each new sound plays a short audition. There's no toast for each one.
- After ◀ ▶ or a double-click on a sound, the arrow keys browse too, with a hint shown. Esc or a click outside the panel stops (Esc still cancels a preview, as before).
- Recorded sounds load first; only the newest choice is applied. Your edits to a sound are kept as you browse past it.
- Checks: scripts/stages/37.cjs.

## Stage 40 — Effects tab: eight knobs in two rows

Status: done.

- A new **Effects** editor tab (next to Instrument / Drums, Mixer and Tuner) for any track: instruments, drums and audio.
- Round knobs, each off at 0:
  - Top row: Drive, Crush, Filter, Resonance.
  - Bottom row: Chorus, Delay, Reverb, Width.
- Controls: drag up or down (Shift for fine), scroll over a knob, arrow keys, Page Up/Down or Home/End when focused, double-click for off. “All off” clears the track. A whole drag is one Undo step.
- Sound: Drive, Crush, Filter, Resonance, Chorus and Width run in the track's channel, in front of its EQ (src/audio/mixer.ts, `buildMacro` / `applyMacro`). That is the same channel the live engine and exports use, so a mixdown matches what you hear.
  - Delay and Reverb are the track's existing sends, the same values as in the Mixer.
  - Every stage is bypassed at 0, so a track with the knobs at 0 renders exactly as before (checked sample by sample).
  - Drive turns its level back down as it saturates, so it doesn't just get louder.
  - Width adds side signal plus a short delayed copy of the middle, so mono sounds widen too. It is kept at about half the middle's level at full, so the sound stays solid in mono.
  - Crush is a bit-depth reduction (16 down to 3 bits). The Filter is a resonant low-pass from wide open down to 150 Hz.
- Checks: scripts/stages/38.cjs. It renders each knob alone against all-off and confirms the change: level, brightness, stereo width, echoes.

## Stage 41 — 73 effect presets, 30 more bells, 20 more drum patterns

Status: done.

- **Effects presets** (src/core/effectPresets.ts): 73 starting points for the eight knobs, in 9 categories:
  - Space, Lo-fi & Grit, Filter, Width & Motion, Dub & Echo, Bass, Drums, Keys & Pads, Creative.
  - They are modelled on the channel-effect presets common in DAW and groove-box browsers, written here, with no brand names.
  - Category chips, a grid of preset buttons (each with a one-line description), and ◀ ▶ to step through them all.
  - The panel shows which preset the knobs are on. Turning any knob after that shows “Custom”.
  - Picking a preset sets all eight knobs (Delay and Reverb are the Mixer sends) as one Undo step.
- **Bells**: 30 new modelled bells in three new categories, ten each. That makes 102 bells and gongs in 11 categories (75 modelled).
  - Hand & Orchestral: tubular bell (strike note from modes 4–6 of a free bar), English handbell, handchime, crotale, glockenspiel bar, motor vibes, jingle harness, desk bell, bicycle bell, door chime.
  - Chimes & Gongs: aluminium and bamboo wind chimes, drilbu, steel triangle, steel plate bell, agung, khong wong, wind gong, water gong, Burmese gong row.
  - Synth Bells: FM bell, glass FM bell, tine bell, ring-mod bell, digital chime, chiptune bell, bell pad swell, shimmer bell, vapor bell, sine ping.
  - No pitch bends that would end off the 432 grid.
- **Drum patterns**: 20 more, in three new genres, for 92 patterns in 13 genres.
  - Latin (7): Dembow, Son Clave Groove, Bossa Nova, Samba, Cumbia, Baile Funk, Salsa Cascara.
  - Breaks & Electro (7): Electro Funk, Big Beat, Nu Skool Breaks, Miami Bass, UK Garage, Footwork, Amen-Style Break.
  - Trip Hop & Lo-fi (6): Trip Hop, Lo-fi Study, Chillhop, Downtempo, Boom Bap Dust, Rainy Window.
- Checks:
  - tests/effectPresets.test.ts, tests/patternLibrary.test.ts, tests/synthSoundNames.test.ts.
  - Stages 30 (102 bells; all 75 modelled ones render cleanly), 31 (92 patterns load and play), 38 (presets).

## Stage 42 — The song menu: My Tunes ▸ and Demo songs ▸ fly-outs

Status: done.

- Clicking the song name opens a classic menu:
  - **My Tunes ▸** at the top. Hovering it opens your songs to the right: search, Recent, then All tunes with your folders, the same tree as before.
  - **Demo songs ▸** below it. Hovering it opens the demo songs to the right, each with its description.
  - Then New empty project, Save, Save As…, Rename…, and below those Manage songs & backups, Download backup, Restore, Help and Sign in.
- Hover intent: a fly-out opens at once, but switching to another item waits a moment. A slightly diagonal move from My Tunes over to its songs doesn't flick to Demo songs.
- Clicking (or tapping) My Tunes or Demo songs opens the fly-out too. Esc closes the fly-out first, then the menu.
- Without room on the right, the fly-out opens to the left. On a phone it opens in place of the menu, with a ‹ Back button.
- Checks: scripts/stages/28.cjs (menu order, hover, Esc, phone Back) and 29.cjs (folders inside My Tunes).

## Stage 43 — Save your own Effects presets; demo songs out of My Tunes

Status: done.

- **Save preset…** on the Effects tab stores the eight knobs (Drive, Crush, Filter, Resonance, Chorus, Delay, Reverb, Width) under a name you give it.
  - Your presets appear under a new **My presets** category, on every track and in every song. ◀ ▶ step through them after the built-in ones. The panel lights up yours when the knobs match it.
  - ✎ renames a preset. ✕ deletes it: tracks keep their knob settings.
  - Saving under the name of one of yours asks before replacing it.
  - They're library items (`fxpreset`), kept on this device and synced to your account like kits and patterns. The database's allowed library kinds now include `fxpreset` (supabase/migrations/20261212100000_library_effect_presets.sql).
- **Demo songs are no longer listed in My Tunes** (Recent, All tunes or search). They're under Demo songs. A demo you give a name of your own with Save As or Rename shows up in My Tunes like any other song.
- Checks: scripts/stages/38.cjs (save, refresh, use on another track, rename, delete), 28.cjs and 29.cjs (no demo in My Tunes).

## Stage 44 — 30 more bells (132 in all)

Status: done.

- Three new modelled categories, ten each. That makes 132 bells and gongs in 14 categories (105 modelled).
  - **Folk & Ritual:** Atoke, Ogan, Cencerro, Mambo Bell, Manjira, Suzu, Shepherd's Bell, Goat Bell, Prayer Bell, Kane.
  - **Clocks & Signals:** Grandfather Clock, Mantel Clock, Pocket Watch Chime, Boxing Ring Bell, Typewriter Bell, Trolley Bell, Fire Station Bell, Elevator Ding, Kitchen Timer, School Hand Bell.
  - **Ambient Bells:** Frozen Lake, Starfield, Aurora Bell, Bell Drone, Deep Sea Bell, Sunrise Bell, Prism Bell, Lullaby Bell, Meditation Bell, Cloud Chime.
- None of them bends in pitch, so every note stays on the 432 grid.
- Checks: tests/synthSoundNames.test.ts and stage 30 (all 105 modelled bells render: audible, finite, none too loud).

## Stage 45 — 20 more drum patterns (112 in all)

Status: done.

- Three new genres, for 112 patterns in 16 genres:
  - **Rock & Pop (7):** Rock Beat, Pop Four, Half-time Rock, Motorik, Punk, Shuffle Rock, Ballad.
  - **Trap & Drill (7):** Trap, Trap Rolls, UK Drill, NY Drill, Rage, Plugg, Phonk.
  - **World Grooves (6):** Amapiano, Gqom, Soca, Kuduro, Bhangra, Zouk.
- Checks: tests/patternLibrary.test.ts (unique grooves, at least 6 per genre) and stage 31 (all 112 load and play; ◀ from the first wraps to Zouk).

## Stage 46 — 20 more drum patterns (132) and 20 more bells (152)

Status: done.

- **Patterns:** three new genres, for 132 patterns in 19 genres.
  - **UK Bass & Club (7):** Grime, Bassline, UK Funky, Jersey Club, Baltimore Club, Speed Garage, Breakstep.
  - **Soul & Disco (7):** Motown, Philly Soul, Nu-Disco, Italo, Boogie, Northern Soul, Gospel Shuffle.
  - **Metal & Hard (6):** Metal Gallop, Double Kick, Blast Beat, Industrial, Hardstyle, Breakdown.
- **Bells:** two new modelled categories, ten each, for 152 bells and gongs in 16 categories (125 modelled).
  - **Steel & Glass:** Pan Bell, Handpan, Tongue Drum, Glass Bottle, Wine Glass Ping, Brass Bowl, Saw Blade, Pipe Chime, Oil Drum, Spoon on Glass.
  - **Fantasy Bells:** Fairy Bell, Wizard Chime, Crystal Cave, Moon Bell, Dragon Gong, Elven Chime, Snowfall Bells, Clockwork Fairy, Haunted Bell, Portal Chime.
- Checks: unit tests (unique grooves and names), stage 30 (all 125 modelled bells render cleanly) and stage 31 (all 132 patterns load and play).

## Stage 47 — 20 more synth sounds

Status: done.

- A new category in each Synth track library, placed before Retro:
  - **Bass · Modern Bass (7):** Neuro Reese, Hoover Bass, Wobble Bass, Bubble Bass, Talking Bass, Supersaw Bass, Drawbar Bass.
  - **Keys · Synthwave (7):** Neon Arp, Outrun Lead, Poly Brass, Sunset Keys, Chrome Pluck, Tape Poly, Midnight Lead.
  - **Pad · Cinematic (6):** Trailer Rise, Epic Strings Pad, Tension Drone, Hope Pad, Frozen Pad, Underworld.
- Every sound plays on the 432 grid. Levels are matched to the existing sounds in each library.
- Checks: tests/synthSoundNames.test.ts (names unique across every library) and stage 14 (categories and counts; every sound keeps and renders).
- Later: Modern Bass was removed in Stage 48. It is replaced by the LFO box and 20 more recorded basses.

## Stage 48 — LFO, and 20 more recorded basses

Status: done.

- **LFO** in the synth panel, for every Bass, Keys and Pad sound (built-in, recorded or custom).
  - **Moves:** Off, Filter (wobble), Pitch (vibrato) or Volume (tremolo).
  - **Wave:** sine, triangle, square or saw.
  - **Speed:** in time with the song (1 bar down to 1/32, with triplets), or Free with a Rate knob in Hz.
  - **Depth** knob.
  - The LFO is saved with the sound, so Custom slots keep it. Playback and export (`renderProject`) both follow the song's tempo.
  - Switching it to Filter starts at 1/8 with depth 0.75, which gives a classic wobble bass.
  - Tape Poly (Keys › Synthwave) uses a gentle pitch LFO.
- **Modern Bass removed**, at the user's request. The Bass library is back to 90 built-in sounds.
- **Bass › Recorded: 20 more real instruments**, for 32 in total. All are CC0, retuned to A4 = 432 and multisampled.
  - Electric bass, from Karoryfer Black and Blue Basses: Soft, Round, Warm, Firm, Staccato, Bright and Punchy Electric Bass, and Bridge Pluck Bass.
  - Strings, from VSCO 2 CE: Bowed Double Bass, Double Bass Vibrato, Double Bass Short, Cello Pizzicato, Cello Short and Low Cellos.
  - Brass and winds, from VSCO 2 CE: Tuba, Low Trombone, Vintage Trombone Low, Low French Horn, Bassoon Staccato and Bassoon Vibrato.
  - Sustaining instruments loop seamlessly.
- **Checks:**
  - Unit tests: at least 4 zones and gaps of 7 semitones or less in every recorded sound.
  - Stage 16: all 32 recorded basses play their 432 notes within ±10 ¢ in the export.
  - Stage 14: the Bass categories and counts.
  - Stage 39 (new): Filter on the LFO box makes the bass wobble every eighth note, at 0.25 s at 120 BPM and 0.5 s at 60 BPM. A volume LFO pulses at its free rate. The box switches on, off and between speeds.

## Stage 49 — 20 more recorded keys

Status: done.

- **Keys › Recorded: 20 more real instruments**, for 36 in total. All are CC0, retuned to A4 = 432 and multisampled.
  - **Pianos:** Lively Grand, Soft Grand (pedal down), Bold Grand (played hard), Studio Upright, Parlour Upright, and FM Grand (a recorded 80s FM piano).
  - **Harpsichords and organs:** Flemish, French and Italian Harpsichord, Pipe Organ (open principal), and Soft Pipe Organ (quiet flute stop). Both organs loop seamlessly.
  - **Plucked:** Folk Harp, Strumstick and Violin Pizzicato.
  - **Mallets and thumb pianos:** Concert Marimba, Soft Vibes, Soft Xylophone, Low Mbira, Nyamaropa Mbira and Nyunga Nyunga.
- **Sources:** VCSL, and VSCO 2 CE for Parlour Upright and Violin Pizzicato.
- **Left out:**
  - A Tanzanian kalimba, whose keys are in their own tuning and whose pitch reads an octave off.
  - The two lowest Pipe Organ recordings, which sound mostly an octave up. Pipe Organ starts at F3.
- **Checks:**
  - Unit tests: unique names, at least 4 zones and gaps of 7 semitones or less in every recorded sound.
  - Stage 16: all 36 recorded keys play their 432 notes within ±10 ¢, in the right octave, in the export.

## Stage 50 — 20 more recorded pads

Status: done.

- **Pad › Recorded: 20 more real sustained instruments**, for 33 in total. All are CC0, retuned to A4 = 432, multisampled and looped seamlessly so held chords never fade.
  - **Strings:** Solo Violin.
  - **Woodwinds:** Flute Vibrato, Breathy Flute, Singing Oboe, Tenor Sax, Saxello and Singing Saxello.
  - **Brass:** Trumpet Vibrato, Muted Trumpet, Harmon Trumpet, Muted Horn, Trombone Vibrato and Crooner Trombone.
  - **Recorders:** Alto, Soprano and Bass Recorder.
  - **Free reeds and others:** Chromatic Harmonica, Blues Harmonica, Small Ocarina and Warm Chamber Organ.
- **Sources:** VSCO 2 CE (strings and brass, flute, oboe) and VCSL (saxophones, recorders, harmonicas, ocarina, organ).
- **Left out:** the violin, viola and cello section tremolos. The trembling bow blurs the pitch too much to tune.
- **Checks:**
  - Unit tests: unique names, at least 4 zones and gaps of 7 semitones or less in every recorded sound.
  - Stage 16: all 33 recorded pads play their 432 notes within ±10 ¢ in the right octave, and keep sounding past the end of the recordings.

## Stage 51 — 20 more bells

Status: done.

- **Two new modelled categories, ten each**, for 172 bells and gongs in 18 categories (145 modelled).
  - **Keyboards & Combs:** Bell Lyra, Tubaphone, Dulcitone, Tuning Fork, Music Box Comb, Typophone, Keyed Glockenspiel, Gender Wayang, Stone Chime and Glass Marimba.
    - These use the overtone ratios of their real vibrating parts: free bars (2.76, 5.4), forks and comb tines (6.27, 17.55), and stone and glass slabs.
  - **Sea & Sky:** Buoy Bell, Lighthouse Bell, Raindrop Chime, Seashell Chime, Tide Bell, Comet Ping, Twinkle Star, Nebula Gong, Rainbow Bell and Sunset Chime.
    - Comet Ping glides up 500 ¢ after the strike. Tide Bell and Nebula Gong swell in.
- Every bell's partials hang off the note played, so it lands on the A4 = 432 grid.
- **Checks:**
  - Unit tests: 18 categories, unique names, at least 3 partials per modelled bell.
  - Stage 30: 18 categories and 172 bells; all 145 modelled bells render audibly, finite and not too loud.

## Stage 52 — 20 more drum patterns

Status: done.

- **Three new genres**, for 152 built-in patterns in 22 genres.
  - **Country & Folk (7):** Train Beat, Country Two-Step, Country Shuffle, Bluegrass Chop, Folk Stomp, Polka, Cajun Two-Step.
  - **Pop & Indie (7):** Indie Disco, Dance-Punk, Synth-Pop, Hi-NRG, Surf Beat, Bedroom Pop, Stadium Stomp.
  - **Blues & Gospel (6):** Slow Blues, Chicago Shuffle, Texas Shuffle, Boogie Woogie, Gospel Chops, Praise Break.
- Shuffles and blues use the pattern swing (0.55–0.66) for their triplet feel.
- Later: Country & Folk and Pop & Indie were removed in Stage 53, at the user's request.
- **Checks:**
  - Unit tests: 152 unique patterns, 22 genres.
  - Stage 31: all 152 load and play; ◀ from the first pattern wraps to Praise Break.

## Stage 53 — More Reggae, Hip Hop, House and Techno patterns

Status: done.

- **Removed** Country & Folk and Pop & Indie (14 patterns), at the user's request.
- **Added five patterns to each of four genres**, for 158 built-in patterns in 20 genres:
  - **Reggae (14):** Rocksteady, Flying Cymbal, Early Reggae, Militant Steppers, Ragga.
  - **Hip Hop (14):** Golden Era, Dirty South, Crunk, Chopped & Screwed, Underground.
  - **House (12):** Acid House, Soulful House, Funky House, Progressive House, Ghetto House.
  - **Techno (12):** Dub Techno, Peak Time, Hypnotic, Broken Techno, Melodic Techno.
- **Checks:**
  - Unit tests: 158 unique patterns, 20 genres, the Reggae list.
  - Stage 31: all 158 load and play.


## Stage 54 — Simplification and UX optimisation

Status: done. The full audit, classification, before/after workflows and recommendations are in `docs/UX_AUDIT.md`.
No new dependencies, no database migration, no project-format change (old projects open unchanged).

- **One “+ Add track” button** replaces five: Instrument (keys), Bass, Pad, Drums, Bells, Sampler, Voice (an audio
  track, armed and selected), Import audio or MIDI…. Import moved here from the top bar. New tracks get free names
  (Keys, Keys 2…) and open the editor.
- **Editor layout:** collapse / expand (▾ button, double-click the divider, `\`); height and collapsed state are
  remembered between sessions (`localStorage 432.layout`). **Focus** gives the editor the whole screen; Esc leaves.
- **Right-click menus** on clips (Edit, Convert to 432 / Undo conversion, Duplicate, Copy, Split at playhead, Loop,
  Delete), empty lanes (New clip here, Paste here, Move playhead here) and tracks (Rename, Instrument, Effects, Arm,
  Delete). The track ✕ became a ⋯ menu button. Menus close on Esc and flip above their anchor near the bottom.
- **432 statuses on clips:** ✓ Aligned to 432 · ⇄ Converted to 432 · ! 440 · convert · ? Unverified · ◌ Unpitched,
  with colour, icon and words (icon only on short clips, full words on hover). The 440 tag converts in one click,
  non-destructively (duration kept, original preserved). Nothing is labelled 432 without evidence.
- **Templates** in the song menu (*Start from*): Empty studio, Make a beat (Boom Bap groove + bass at 90 BPM),
  Write a song (drums, bass, keys, pad, voice; Intro/Verse/Chorus/Verse 2/Chorus 2/Outro sections), Record vocals
  (armed voice + keys), Ambient music (pad, bells, keys with reverb), Import existing music (opens files as a new song).
- **Tone knobs:** Brightness (the Mixer’s high EQ, up to +12 dB) and Punch (the Mixer’s compressor, slow attack)
  under the eight effect knobs — shortcuts to real processing, not new effects.
- **Toolbar & status:** tooltips carry shortcuts; a ? button opens a **searchable shortcut reference**; save status
  reads Saved locally · Backing up… · Saved to cloud · Offline · saved locally · Backup needs attention (cloud success
  is still only shown once the project and every audio asset are saved).
- **Visual fixes:** track headers fit their Vol/Pan row; the permanent “MIDI: unavailable” line only appears when a
  controller is connected (and in the record dialog).
- **Bugs found by the new tests:** Esc in the help search did nothing; `?` typed itself into the search box; the 432
  tag was hidden on short clips.
- **Checks:** Stage 40 (`scripts/stages/40.cjs`) runs 11 workflows by clicks and keys and measures actions and time
  against targets, plus the tone knobs in a render. Stages 2, 3, 5, 6, 8, 28, 30, 32–34, 37, 38 updated for the
  Add-track menu and the new wording.

## Stage 55 — Save as template, and favourite sounds

Status: done.

- **Save as template** (song menu, under Rename): keeps the open song exactly as it is — tracks, sounds, effects, mix,
  tempo, sections, drum and MIDI parts, and audio — under *Start from* as a ◆ template of your own. Picking it opens
  a new song (a full copy with its own identity, named after the template); the template never changes. Same name
  asks before replacing; ✎ renames and ✕ deletes (on hover). Templates are library items (kind `template`), so they
  work signed out and, signed in, back up to the account with every audio file they use, like kits.
- **Favourite sounds:** a ☆ on every instrument sound (Keys, Bass, Pads, Synth, Bells, Custom) and every drum sound
  (per drum: kicks, snares…). Starred sounds get a **★ Favourites** tab, first in the row, with a count. Favourites
  are library items (kind `favourite`) with an id derived from the sound, so starring on two devices makes one
  favourite; unstarring leaves a tombstone so it un-stars everywhere.
- **Database:** migration `20261212150000_library_templates_favourites.sql` allows the two kinds, up to 1024 audio
  files per item, and 4 MB for a template (other items keep the 128 KB cap). Owner-only RLS unchanged.
- **Checks:** Stage 41 — template save / list / new song (copy, plays) / reload / rename / replace / delete;
  favourites on an instrument and a drum, the tab, picking from it, reload, unstar and tombstone.

## Stage 56 — Work offline: the installable app and sound downloads

Status: done. No database change, no project-format change, no new dependency.

- **The app on the device.** A service worker (`src/sw/sw.template.js`, made into `dist/sw.js` at build time with
  that build's file list, ~1.5 MB) keeps the studio's files, so it opens with no connection. Pages: network first
  (4 s), then the stored copy; hashed `/assets/*`: stored copy first. Supabase and other sites, and `/samples/*`, are
  never touched by it. A new version takes over at once; the previous version's files stay one release so a page that
  was already open can still load its parts offline. `vercel.json`: `sw.js` and the manifest are `no-cache`.
- **Installable:** `manifest.webmanifest` (standalone, 192/512 PNG icons from the logo), Apple home-screen tags.
- **Work offline… dialog** (song menu, ⋯ menu): each library (Bass 31 MB, Keys 43 MB, Pad 60 MB, Bells 9 MB,
  Drums 7 MB — 1265 recordings, 148 MB) with what is left, Download per library or **Download all**, a progress bar,
  Stop, a storage-space check first, and a request that the browser keep the studio's storage. Never automatic.
  Downloads store each file exactly as when a sound is first picked (same checked content id), so nothing is kept twice;
  a bulk download does not hold decoded audio in memory (`addAsset(…, { keep: false })`). Sizes come from
  `sound-sizes.json`, written at build time.
- **Offline behaviour:** recorded sounds not on the device are dimmed with ⤓ (only while offline), and picking one says
  it needs the internet once. Downloads switch off with a reason. Songs and edits save as always; backup waits.
- **Tests:** unit — the sound catalogue covers every shipped recording. Stage 42 — service worker installs and
  controls the page; manifest; the dialog's sizes; download a library; offline reload opens with the song; offline
  edits survive a reload; a downloaded recorded sound renders offline; undownloaded ones are marked and explain;
  back online they are not; Download all (local build) — 148 MB in ~7 s with ~60 MB of JS memory.
  Automated browsers skip the service worker unless `localStorage 432.sw = on`, so the other stages are unaffected.
- **Bug fixed on the way:** sound panels did not re-draw when the set of downloaded sounds changed.

## Stage 57 — Keep these songs offline

Status: done. No database change.

- **⤓ Keep on this device** on every song in My Tunes that is only in your account: copies the arrangement and every
  audio file onto this device (checked), without opening it or interrupting what you are doing.
- **Work offline… → Songs:** how many songs are only in your account, and one button to keep them all here, with
  progress. Signed out it says every song you make is already on this device.
- **Kept songs stay current:** at sign-in, on start and whenever the connection comes back, any song on this device
  that changed on another device — and has no unsaved changes here — is refreshed from your account
  (`keepSongsCurrent` in `src/cloud/sync.ts`). The open song keeps using the existing pull + conflict flow.
- **Bug fixed:** if the audio-processing worker could not start (e.g. its file could not load with no connection), any
  render or conversion waited for ever. It now fails at once with a reason and starts afresh next time.
- **Checks:** Stage 43 — with a simulated account (Supabase answered inside the test, no real account touched):
  ⤓ copies one song without opening it; the dialog copies the rest; offline both open and their audio plays; a song
  changed elsewhere while offline is updated when the connection returns.

## Stage 58 — Per-drum pan, choke groups, FX badge, grouped effects

Status: done. No database change.

- **Pan per drum:** a Pan knob in each drum's Adjust section (L100 … C … R100, double-click for centre). Saved with
  the kit and kept when you pick another sound for that drum. Applied in playback, live pad taps and the export.
- **Choke groups:** Adjust → Choke group (None, Group 1–4). A hit of any other drum in the same group cuts the ringing
  one off with a 12 ms fade — put Closed Hat and Open Hat in one group so the closed hat stops the open one. The hint
  names the other drums in the group. Works the same in playback and export. **Every built-in kit with hats comes with
  its closed and open hat in Group 1** (Hand Percussion has no hats). Songs saved before choke groups keep sounding as
  they did and don't count as an edited kit; choosing None stores 0 so it stays None.
- **FX badge:** a step-grid row whose drum has effects switched on shows “FX n” (hover lists them); clicking it picks
  that drum and opens its effects.
- **Effects grouped:** the All view of the drum and instrument effects is in sections with headings — **Reverb & Echo**
  first, then Shape, Grit, Pitch, Movement. Effects that are off take one line. The sound still always runs Shape →
  Grit → Pitch → Movement → Reverb & Echo.
- **Reverb easy to find:** the reverb effect (was “Space”, listed last of 20) is now called **Reverb**, in the first
  group and the first tab.
- **Checks:** Stage 44 — pan measured as left / right energy in the export; the closed hat cuts the open hat's tail only
  when they share a group; Pan and Choke controls set the drum and undo; the badge counts only effects that are on and
  opens them; groups and headings in order; the Reverb & Echo tab shows Echo and Reverb. Stage 21's list-order check
  updated for the grouping.

## Stage 59 — Glued Mix kits (a kit that comes mixed)

Status: done. No database change.

- **Three new kits** in the Kit menu, each with the same mix on different sounds: **Glued Mix** (electronic),
  **Glued Mix Studio** (real recordings) and **Glued Mix Acoustic**.
  - Kick: **Drive** (Hot) — distortion.
  - Snare: **Reverb** (Plate) — the only drum with reverb.
  - Closed and open hat: **Tone** set to **High-pass** (Thin, about 480 Hz) — takes the thud and mud out of the hats.
  - Hats also in choke group 1, as on every kit.
- **Glue:** choosing one of these kits switches the drum track's **compressor** on as gentle bus glue (2:1, −20 dB
  threshold, 30 ms attack so the hits keep their punch, 250 ms release, +2 dB makeup) — **only if that compressor is
  untouched** (as a new track has it, or already set by another Glued Mix kit). A toast says what happened; if you had
  your own compressor settings they are kept and the toast says that too. Ctrl+Z puts back kit and compressor.
  Kits carry the glue in `KIT_GLUE` (src/core/project.ts).
- **Checks:** Stage 45 — every kit has exactly that mix; choosing it sets the glue and isn't counted as an edited kit;
  undo; your own compressor is kept; the recorded version loads; in the export the snare has a reverb tail, the kick's
  peaks are flatter (driven) with no tail, and the hats' low end drops to about a quarter.
- **Bug fixed:** choosing a recorded kit (or any new recording) while the song was playing left those drums silent
  until stop + play — the engine only loaded audio when playback started. It now loads anything new in the background
  while playing (`missingAudio` in src/audio/render.ts) and the drums come in a moment later.

## Stage 60 — Patterns by genre

Status: done. No database change.

- The Patterns row on the Drums page now has a **Genre** menu (My patterns, then the 20 genres, each with its count)
  and a **Pattern** menu that lists only that genre's patterns — instead of one menu of all 158.
- Choosing a genre loads its first pattern straight away (Undo puts the old steps back), so you can start browsing.
- **◀ ▶ and ← → keep going across genres:** after the last pattern of a genre comes the first of the next, and the Genre
  menu follows; before the first comes the last of the genre before; the very end wraps to the start.
- **n/N** next to the arrows shows where you are in the genre.
- **Checks:** Stage 31 updated — the Genre menu (20 genres, 158 grooves), choosing a genre loads its first groove and
  lists only that genre, browsing past the last groove of Reggae lands on the first of Dub with the Genre menu
  following, and back; every groove still loads and plays. Stage 25 updated for My patterns in the Genre menu.

## Stage 61 — 40 more patterns: Hip Hop and House

Status: done. No database change.

- **Hip Hop +20 (now 34):** fresh takes on its styles — Boom Bap Head Nod / Dusty / Breakbeat, Lo-fi Rainy Day / Tape
  Loop, Trap Rollout / Bounce / Soul, Drill Slide / Night, West Coast Cruise, Old School Electro, G-Funk Lowrider,
  Jazzy Hop Brushes, Phonk Drift, Golden Era Jazz Loop, Dirty South Stomp, Crunk Chant, Screwed Slow Motion,
  Underground Grit.
- **House +20 (now 32):** Classic House Jack / Piano Era, Deep House Late Night / Groove, UK Garage Shuffle / Skippy,
  Disco House Strut / Filtered, Tech House Rolling / Minimal, Chicago Jack Raw, Afro House Ritual / Sunset, Acid House
  Squelch, Soulful House Gospel, Funky House Conga, Progressive House Drive, Ghetto House Footwork, Garage House,
  Jackin House Swing.
- Written here (not copied from records), each with a suggested tempo and swing; 198 built-in patterns in all.
- **Checks:** unit test (198 unique, 16-step rows); Stage 31 — Hip Hop 34, House 32, all 198 load and play.

## Stage 62 — 40 more patterns: Techno and Drum & Bass

Status: done. No database change.

- **Techno +20 (now 32):** Driving Techno Tunnel / Pulse, Minimal Click / Groove, Industrial Grind / Factory, Rolling
  Warehouse, Detroit Strings Era / Electro Tech, Acid Techno Rave, Hard Techno Stomp / Rumble, Dub Techno Fog / Chord
  Space, Peak Time Anthem, Hypnotic Loop, Broken Techno Skip, Melodic Techno Drift, Raw Techno, Tribal Techno.
- **Drum & Bass +20 (now 26):** Two-Step Roller / Steppa, Jungle Amen Chop / Ragga / Rolling Break, Liquid Soul / Rain,
  Halftime Heavy / Swagger, Neurofunk Machine / Twitch, Jump Up Wobble / Bounce, Dancefloor D&B, Minimal D&B,
  Techstep, Drumfunk, Footwork D&B, Atmospheric D&B, Rollers.
- Written here, each with a suggested tempo; 238 built-in patterns in all.
- **Checks:** unit test (238 unique, 16-step rows); Stage 31 — Techno 32, Drum & Bass 26, all 238 load and play.

## Stage 63 — 40 more patterns: R&B and Afrobeats

Status: done. No database change.

- **R&B +20 (now 27):** New Jack Swing Party / Bounce, Neo-Soul Pocket / Sunday, Slow Jam Candlelight / Ballad, Modern
  R&B Glide / Late Night, 90s R&B Smooth / Bump, Quiet Storm Velvet, Alt R&B Haze / Glitch, Contemporary R&B, R&B
  Two-Step, Gospel R&B, Funky R&B, Trap Soul R&B, Bedroom R&B, R&B Ballad Build.
- **Afrobeats +20 (now 26):** Afrobeats Lagos Night / Bounce / Pop / Street, Afrobeat Fela Era / Groove, Amapiano Log
  Drum / Private School / Deep, Afroswing Wave / Roadman, Highlife Palmwine / Dance, Gqom Dark / Tribal, Afro Fusion,
  Azonto, Afro Drill, Afro Piano Groove, Afro House Crossover.
- Written here, each with a suggested tempo and swing; 278 built-in patterns in all.
- **Checks:** unit test (278 unique, 16-step rows); Stage 31 — R&B 27, Afrobeats 26, all 278 load and play.

## Stage 64 — MIDI octave −/+ and what the keyboard sends

Status: done. No database change.

- Reported: a Keystation Mini 32's keys work but its octave button doesn't change the pitch. Measured: the app plays
  whatever note arrives (the same key an octave up sounds exactly double), so the keyboard wasn't sending shifted notes.
- **MIDI octave −/+** in the 🎹 pill (shown while a MIDI keyboard is connected): shifts every note from the keyboard by
  up to 4 octaves on melodic tracks; drum pads stay on their keys. Remembered on this device. A key held while the
  octave changes still stops the note it started.
- **What the keyboard sends:** the pill shows the last message in words — “Note C4 (60) → C5 · velocity 114”,
  “Control 102 = 127”, “Program change 3”, “Pitch bend” — so you can see what any button or knob does.
- **Checks:** Stage 46 (MIDI simulated through the app's handler) — +1 doubles the pitch, −1 halves it, the label and
  readout; a held key stops after an octave change; remembered after a reload; drums unaffected; other messages shown.

## Stage 65 — R to record, notes appear as you play

Status: done. No database change.

- **R records straight away:** with no track armed, R arms the selected track and starts recording (a message says
  which); R again stops. Arming with ● still works as before (several tracks at once, audio).
- **Live take on the timeline:** while recording, a red “● Recording… n notes” clip grows with the playhead on each
  recording track, and every note from the MIDI keyboard (or computer keys) is drawn the moment it's played — notes on
  melodic tracks, hits on their pad rows on drum tracks. On stop it's replaced by the recorded clip.
- **Bug fixed:** a note played in the instant between pressing R and playback starting was dropped; it now counts from
  the start of the take.
- **Checks:** Stage 47 — R with nothing armed arms and records; three MIDI notes show 1, 2, 3 as played and are drawn;
  the take widens; R stops and the clip has the same notes; drum hits show too. Stages 3 and 6 (recording) still pass.

## Stage 66 — Speaker in the top bar, Export WAV icon, MIDI pill on one line

Status: done. No database change.

- **Speaker (🔊):** click to mute what you hear, hover (tap on a touch screen) for a volume slider. It's a listening
  level only — the song's master, the meters and every export are unchanged. The volume is remembered on this device;
  mute isn't (a reload always comes back with sound). On phones it's in the ⋯ menu (Sound / Volume).
- **Export WAV** is now a download icon; hovering says “Export WAV”. The ▾ beside it still has stems, MIDI and formats.
- **MIDI pill stays on one line:** long keyboard names and messages are cut with “…” instead of pushing the editor
  tabs onto two lines.
- **Checks:** Stage 48 — mute sends nothing to the speakers while the meters still move; 50% on the slider is a quarter
  of the power with the master and an export unchanged; the volume survives a reload, mute doesn't; the pill and tab
  bar keep one height across messages at 1280 and 1024 px; the export button is an icon with the hover text.
  Stage 27 (phone/tablet layout) still passes.

## Stage 67 — Projects in the Library, folder icon, the volume slider really shows

Status: done. No database change.

- **Projects live in the Library:** a new Projects section (first in the list) has everything the Projects window had —
  new empty / demo project, restore a backup, open or delete songs on this device, cloud backups and revision history.
  “Manage songs & backups…” and “Restore backup…” in the song menu, and Projects in the ⋯ menu, open it there.
- **Backup dot removed from the top bar** while all is well (the status is in Library → Projects). It still appears
  when it needs you: a backup failed, a conflict between devices, or offline with a backup.
- **Library button is a folder** (top bar and the phone tab bar).
- **New speaker icon:** a line-drawn speaker in the same style as the folder and download icons — 3, 2 or 1 waves
  for the volume, a red cross when muted (was an emoji).
- **Bug fixed — the volume slider never appeared on hover**, only a tooltip: the top bar clipped anything hanging
  below it. The slider (with Mute and a one-line note) now floats over the page; no tooltip on the speaker.
- **Checks:** Stage 48 — the slider is on screen and under the pointer when hovering, with no native tooltip; the
  Library has the folder icon and the Projects section with the open song; the backup dot is hidden while all is well;
  “Manage songs & backups…” opens Library → Projects.

## Stage 68 — Sound that cuts out mid-song repairs itself; Restart audio; help icon

Status: done. No database change.

- **The problem:** in Chrome, playback sometimes went silent mid-song while the playhead kept moving; stop/play
  didn't help, only a refresh did — the sign of a node in the mix getting stuck (a filter, compressor or the master
  limiter fed a broken value stays silent for good) or the output device being lost.
- **Self-repair:** while playing, the engine compares what goes into the master with what comes out (every 0.4 s).
  Sound in but nothing out, or a broken value anywhere, for two checks in a row → the whole mix (master, effects, every
  track channel) is rebuilt and playback carries on from the same beat, with a message. At most 3 times in 30 s, so a
  fault that keeps coming back can't loop. A microphone being monitored while recording is reconnected.
- **Restart audio** (speaker pop-up and ⋯ menu): the same rebuild plus reopening the speakers/interface — what a
  refresh did, without losing your place. For the case the app can't see (the device itself going quiet).
- The context is resumed if the system suspends it while playing. The Crush / Octave drum effects can no longer pass
  a broken value on.
- **? help** is a line icon like the speaker, folder and download icons.
- **Checks:** Stage 49 — normal playing (master at 0, speaker muted) never triggers it; unplugging the limiter
  mid-song is noticed and repaired with playback continuing; Restart audio keeps playing from the same place; the mixer
  drives the rebuilt channels; help icon.
- **Selected track is obvious (added after):** the selected row is framed and tinted in the track's own colour, with
  a white name and coloured sound label; its lane on the timeline is tinted and outlined in the same colour.
  Checked in Stage 49 (only one row looks selected).

## Stage 69 — Drums from any octave of a MIDI keyboard

Status: done. No database change.

- **The problem:** on a drum track only keys from C2 (MIDI 36) up reached the drums, one drum per key — a small
  keyboard like a 32-key one sits higher, so its keys played nothing (and the MIDI octave −/+ doesn't move drums).
- **Now every octave plays the kit:** C = the first drum (usually the kick), C# the second, D the third … wherever
  the keys are; C2 upwards is unchanged. Kits with more than 12 drums repeat every two octaves.
- The MIDI pill says which drum a key played (“Note C4 (60) → Kick”), or “no drum on this key”.
- **Checks:** Stage 46 — C3, C4 and C5 play the kick, C#4 the snare, and the pill names them; C2 still plays the kick.

## Stage 70 — Playback keeps up when the computer is busy

Status: done. No database change.

- **The problem:** short gaps and crackles while playing (no message, not stuck) — the computer not keeping up,
  made worse by many browser tabs. Measured: the Glued Mix kit with a busy pattern needed 233% of real time, because
  **every drum hit built its own copy of its effects — a whole reverb per snare hit**.
- **Shared reverb / echo:** a Space (Reverb) or Echo at the end of a drum's (or a track's) effects is now one shared
  reverb/echo that every hit feeds; the dry hit stays per hit (stops and chokes as before). Same sound (reverb is
  linear: the same level to 5 digits), 233% → ~90% on the same test; the shared tails are cleared on stop.
- **More slack in the scheduler:** notes are planned 0.2 s ahead (was 0.12), and up to 0.6 s for a while after the
  page stalls (busy tabs, garbage collection), so a hiccup no longer leaves a gap. The scheduler's clock runs in a
  worker, which the browser doesn't slow down when you switch tabs.
- **Smoother playback** (speaker pop-up and ⋯ menu): a bigger sound buffer so Chrome doesn't crackle when the
  computer is busy; live keys play ~15–20 ms later. Remembered; applies after a reload (offered straight away).
- Measured for reference (this test machine): FM Tine Piano 8%, Soul EP 11%, Carillon bells 45% of real time;
  live notes start in under 4 ms.
- **Checks:** Stage 50 — Glued Mix with effects costs under 2× the kit without (was ~4×) and the reverb is still heard;
  all snare hits share one reverb, cleared on stop; after a 300 ms stall the lookahead grows past 0.4 s and playback
  carries on; Smoother playback is remembered after a reload.

## Stage 71 — Lighter bells

Status: done. No database change.

- **The problem:** the modal bells (Carillon and the rest of the Bells library) build each note from ~10 sine
  partials with their own decays plus a strike — a run of notes kept ~20 bells × 11 sources running (Carillon: ~5× the
  cost of a plain synth).
- **Calculated once, played back:** each bell note (per loudness step) is rendered once in the background and then
  played like a recorded instrument — one source per note. Notes in the song are prepared before playback and export;
  a note played live for the first time rings straight away from the live partials and is ready from then on.
  Cached notes: up to 64 (≈ 1 MB each at most), oldest dropped first.
- Same sound: level within 0.1 dB of the live partials on the same passage; all bell checks (pitch on the 432 grid,
  partials, beating, bends) pass unchanged. Partials that have rung out also stop by themselves now.
- Cost on the test passage: 13.5 s → 3.3 s; Carillon now costs about the same as a plain synth (0.78×).
- **Checks:** Stage 50 — a run of Carillon notes costs under 2.5× a plain synth (was ~5×) and rings; a brand-new
  live note still sounds straight away and is then cached. Stages 30, 34, 37 and 42 (bells) still pass.

## Stage 72 — Sign-in remembers your email

Status: done. No database change.

- The sign-in box is filled in with the email you last used on this device (saved when you ask for a sign-in link
  or are signed in). It stays after signing out — signing back in is one click — and “Forget” next to it removes it.
- Only the email is kept (sign-in is by emailed link: there is no password to save). The typed-but-not-sent draft
  still behaves like every form: restored after a refresh, cleared on submit and on sign-out.
- **Checks:** Stage 51 — the box is filled from the remembered email after a reload and after drafts are cleared;
  Forget empties the box and removes it from the device.
- **Fix (after the full suite):** the shared reverb/echo skipped the Intensity dial — an Echo or Reverb at less than
  100% played at full strength. Intensity now scales the shared send and the dry level exactly as before
  (Stage 21: 0% leaves the hit untouched, 50% halves the echo). Full suite on the shared-effects build: 507/509, the
  other being a timing-sensitive pad check now waiting for the sample to load.

## Stage 73 — One-click drum looks at the end of every step row

Status: done. No database change.

- **Looks:** after each drum's 16 steps, a row of one-click looks — each a ready-made chain of the existing effect
  presets, chosen for that drum (core/drumLooks.ts):
  - Kick: Punch, Boom, Sub (Grit swapped for Sub at the user's request) · Snare: Crack, Plate, Gated · Clap: Wide, Plate, Slap
  - Hats: Thin, Crisp, Wide · 808: Boom, Grit, Slide · others: Room, Punch, Lo-fi
  - (First built with 5–7 per drum; trimmed to the three most useful each at the user's request.)
- **Swap, not stack:** clicking a look replaces that drum's effects (one lit at a time); clicking the lit one puts
  back what it had before (e.g. Glued Mix's Drive on the kick). A kit whose effects are exactly a look shows it lit
  (Glued Mix: Plate on the snare, Thin hats). Ctrl+Z undoes; the effects open in the FX panel like any others, and
  tweaking them there makes them yours (no look lit).
- Fits at 1440 px; below 1350 px each row has one compact Look menu instead; hidden on phones (the grid keeps the width).
- **Checks:** Stage 52 — looks on every row (7 for the kick), Glued Mix shows Plate/Thin lit; Punch swaps the kick's
  effects and changes its sound, Grit swaps again, clicking Grit again restores Drive Hot; Ctrl+Z; FX badge; an edit
  unlights it; the Look menu at 1280 px. Stages 7, 26, 27, 40, 44, 45 still pass.

## Stage 74 — Live waveform while recording audio

Status: done. No database change.

- While recording on an audio track, the red “Recording…” take on the timeline draws the input's waveform as it
  comes in (about 94 points a second, one column per pixel, mirrored about the middle), growing with the playhead.
- Placed where the audio will land: each point is put at its song beat after the recording latency, and the count-in
  is left out. With loop recording the picture starts again on each pass (every pass is still kept as a take lane).
- Recorder (audio/recorder.ts) keeps the running peaks; the controller turns them into the live take; stopping swaps
  the picture for the recorded clip, as before.
- Test: scripts/stages/53.cjs (Chrome's fake microphone): the picture fills in and grows; stopping leaves the clip.

## Stage 75 — Auto-level recorded takes

Status: done. No database change (a new `autoLevel` flag in the project's recording settings; missing = on).

- The mic is opened without the browser's automatic gain (so recordings are faithful), which left quiet inputs
  recording very low. Now each new take is raised so its loudest moment sits at −3 dBFS: never turned down, at most
  +24 dB, and a take that is only background noise (peak under −50 dBFS) is left alone. The boost is applied to the
  recorded file before it is saved (24-bit, so nothing is lost), so loop passes, overdub lanes and comps all match;
  the clip's Gain knob still works on top. The toast says how much it was raised ("levelled up 18.0 dB").
- The live waveform while recording is drawn at the level it will be saved at.
- Recording setup has an “Auto-level takes” switch (on by default).
- Test: stage 53 (the rule on quiet / very quiet / noise / loud takes, the saved file's peak, the switch).

## Stage 76 — Recording starts on a bar

Status: done. No database change.

- Pressing record with the playhead partway through a bar now starts the take at the start of that bar. If the next
  bar is less than a beat away it waits for that one instead: the song plays from the playhead up to it, so you hear
  it coming. Count-in, when on, counts in before that bar. Loop recording still starts inside the loop.
- Test: stage 53 (from 2 beats into a bar → back to its start; half a beat before the next bar → that bar).
