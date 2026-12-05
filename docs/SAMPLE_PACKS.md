# Sample packs (e.g. the future original Zanzibar percussion pack)

A sample pack is a `.zip` with a `pack.json` at its root (or inside one top-level folder) plus the audio
files it lists. Drop it on the timeline, or use **Instrument → Pads → Load sample pack…** on a drum track.
The first pads of the track are replaced by the pack's pads (up to 16); any extra pads (e.g. slices) and all
existing patterns are kept. Audio is stored once (content-hashed) and included in backups and cloud copies.

## pack.json

```json
{
  "format": "432studio-pack",
  "name": "Zanzibar Percussion Vol. 1",
  "author": "Your name",
  "provenance": "original",
  "license": "All rights reserved",
  "source": "Recorded in Stone Town, 2027",
  "pads": [
    { "file": "ngoma-low.wav",  "name": "Ngoma Low",  "pitched": true,  "rootNote": 45, "sourceTuning": "432", "gain": 0.9 },
    { "file": "ngoma-high.wav", "name": "Ngoma High", "pitched": true,  "rootNote": 52, "sourceTuning": "432" },
    { "file": "msondo.wav",     "name": "Msondo",     "pitched": true,  "rootNote": 40, "sourceTuning": "unknown" },
    { "file": "kayamba.wav",    "name": "Kayamba",    "pitched": false },
    { "file": "rattle.wav",     "name": "Rattle",     "pitched": false, "start": 0.0, "end": 0.35 }
  ]
}
```

| Field | Meaning |
|---|---|
| `format` | must be `432studio-pack` |
| `provenance` | `original` (you recorded it), `licensed` (third-party — `license` required) or `synthesized` |
| `pads[].pitched` | pitched pads follow the 432 Hz grid via `rootNote`; unpitched pads play exactly as recorded |
| `pads[].rootNote` | MIDI note the recording sounds at (69 = A4) |
| `pads[].sourceTuning` | `432`, `440` (converted non-destructively, −31.77 ¢) or `unknown` (play as recorded; set later in pad settings) |
| `pads[].gain`, `start`, `end` | optional level (0–1.5) and a slice of the file in seconds |

Supported audio: WAV, MP3, OGG, FLAC, M4A/AAC, AIFF (whatever the browser can decode). A missing or
undecodable file is reported and skipped; the rest of the pack still loads.

## Recording tips for an in-tune pack
* Record pitched drums, then check each hit in the **Tuner** tab; write the nearest note as `rootNote`.
* If the instrument was tuned against A = 440, set `"sourceTuning": "440"`; if it was tuned by ear with no
  reference, use `"unknown"` and correct it per pad (±1200 ¢) after loading.
* Trim silence, 44.1 or 48 kHz, 24-bit WAV, peaks around −6 dBFS.

A ready-to-fill template is in [`docs/zanzibar-pack-template/pack.json`](zanzibar-pack-template/pack.json).
Zip the folder (with your WAV files next to `pack.json`) and load it.
