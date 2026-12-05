# 432 Studio

A desktop-first browser music studio where every project is tuned to **A4 = 432 Hz** (12-tone equal
temperament). Make a complete song with virtual instruments, MIDI, imported samples and microphone
recordings, then export a stereo WAV. Work saves to the browser as you go; signing in adds automatic
cloud backup through Supabase.

Intended production URL: **https://432.oshioma.com** (Vercel project `432-studio`).

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (tuning maths, 440→432 duration, scheduling, clip edits)
npm run build && npm run preview   # production build on http://localhost:4173
npm run e2e          # browser end-to-end check against the preview server (needs Playwright + Chromium)
```

`npm run e2e:cloud` runs the cloud backup flow; it needs two existing test accounts in
`A_EMAIL`/`A_PASS`/`B_EMAIL`/`B_PASS`.

## What's inside

| Area | Where |
| --- | --- |
| Tuning maths (`432 × 2^((n − 69)/12)`, sampler rate, 440/432 analysis) | `src/core/tuning.ts` |
| Project model, clip edits (split/trim/duplicate) | `src/core/types.ts`, `src/core/project.ts` |
| Pure scheduler shared by playback and export | `src/core/schedule.ts` |
| Tuning status claims | `src/core/tuningStatus.ts` |
| Duration-preserving pitch shift (WSOLA + resampling), YIN pitch detection, WAV | `src/dsp/*` (runs in a Web Worker) |
| Web Audio engine (lookahead scheduler, mixer, voices), offline export | `src/audio/engine.ts`, `src/audio/render.ts` |
| Instruments: polyphonic synth, melodic sampler, 8-pad drum kit | `src/audio/instruments.ts` |
| Mic recording (AudioWorklet, sample-accurate placement), MIDI input | `src/audio/recorder.ts`, `public/recorder-worklet.js`, `src/audio/midiInput.ts` |
| IndexedDB storage, undo/redo + autosave, backup zip | `src/store/*` |
| Supabase auth + backup sync | `src/cloud/*`, `supabase/migrations/*` |
| UI | `src/ui/*` |

### Tuning rules

* MIDI notes stay standard note numbers; tuning is applied when sound is generated.
* Synth and pitched drum voices (tom, 808, pitched kick/snare) use the 432 grid.
* The sampler uses each sample's root note, source tuning (432 / 440 / unknown) and fine cents.
* Audio clips can be labelled 432 Hz, 440 Hz or unknown. 440 Hz material gets a one-click
  −31.77 ¢ conversion that keeps duration, timing and tempo; the original audio is never modified, so
  the conversion can be reverted, and a manual cents adjustment can be added on top. A fixed shift keeps
  the performance's own bends and vibrato.
* “Estimate pitch” analyses a clean single note and *suggests* 432 or 440. The user confirms or
  corrects it. Chords, noise and unstable material are left unverified.
* The **A4 = 432 Hz** badge opens a per-track / per-clip status list and a “Verify note 69” check
  that measures live playback and the export render.

### Saving, backups and the cloud

* Every edit and recording is written to IndexedDB immediately (200 ms debounce), offline included.
* **Download project backup** (project menu) writes `<name>.432studio.zip`: `project.json` (arrangement,
  tuning, mixer, non-destructive edits) plus every original audio file. **Restore backup** brings it back
  on any device or domain. This is separate from **Export WAV**.
* Signed-in users get automatic backup: project data goes to Postgres (`projects`), original audio to
  the private `audio` Storage bucket at `<user id>/<sha-256>`. Each original uploads once; trims,
  fades and pitch changes only update project data. The server's `save_project` function accepts a
  revision only when all of its audio files exist in storage, so “Backed up” always includes the audio.
  Queued backups retry when the connection returns. When two devices change the same project,
  both versions are kept until the user chooses (keep this device / keep cloud / keep both).
* Row-level security and storage policies limit every row and file to its owner. The browser only
  ever has the publishable key.
* A Supabase `pg_cron` job purges cloud projects that were deleted more than 30 days ago.

See [DEPLOY.md](DEPLOY.md) for hosting.
