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
