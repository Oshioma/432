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
