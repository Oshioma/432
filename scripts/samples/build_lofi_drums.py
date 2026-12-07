#!/usr/bin/env python3
"""Build the drum “Lo-fi” sounds: the Recorded drum hits (CC0, VCSL) put through an old-sampler treatment.

Each family has 9 Lo-fi sounds, one per Recorded sound, each with its own treatment, from gently dusty to heavily
crunched (TREATMENTS below):
  1. slow down by whole semitones (played slower, like a sampler pitched down). Pitched families (kick, tom, 808)
     land on another note of the A4 = 432 Hz grid, never below the family's lowest note;
  2. tape-style saturation (tanh);
  3. bit depth and sample-rate reduction (sample-and-hold, no anti-aliasing: the aliasing is the character);
  4. a low-pass filter (the dull top end).
Then normalise to -1 dBFS, cut at the family length with a fade-out, and save as 16-bit FLAC in
public/samples/lofi-drums/. Pitched ones are measured again (strongest peak in the family's band) to confirm the note.
Writes src/core/lofiDrums.ts (names, notes, content hashes = the app's asset ids).

Usage: python3 scripts/samples/build_lofi_drums.py   (reads public/samples/recorded/ and src/core/recordedSounds.ts)
"""
import hashlib, json, math, os, re, subprocess
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'public')
OUT = os.path.join(ROOT, 'public', 'samples', 'lofi-drums')
man = json.load(open(os.path.join(ROOT, 'scripts', 'samples', 'recorded.json')))
rs = open(os.path.join(ROOT, 'src', 'core', 'recordedSounds.ts')).read()
RECORDED = json.loads(rs[rs.index('= {') + 2: rs.rindex('}') + 1])
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):  # rebuilt every time
    if f.endswith('.flac'): os.remove(os.path.join(OUT, f))

# (word in the name, semitones down, drive, bits, sample-hold factor, low-pass Hz, description)
TREATMENTS = [
    ('Tape', 0, 1.5, 12, 1, 9000, 'warm tape'),
    ('Dusty', 0, 2.0, 12, 2, 7000, '12-bit, dusty top'),
    ('Worn', 2, 2.0, 12, 2, 6000, 'worn'),
    ('Crushed', 0, 2.5, 9, 3, 5000, 'crushed bits'),
    ('Faded', 5, 1.8, 12, 2, 5000, 'faded'),
    ('Grit', 0, 3.5, 8, 4, 4500, '8-bit grit'),
    ('Murky', 7, 2.5, 10, 3, 4000, 'murky'),
    ('Warped', 12, 2.0, 12, 2, 6000, 'warped'),
    ('Bit', 0, 4.0, 6, 6, 3500, 'very crunchy'),
]
# nouns per Recorded sound (same order as RECORDED[family])
NOUNS = {
    'kick': ['Boom', 'Mallet Kick', 'Felt Kick', 'Big Drum', 'Round Drum', 'Old Drum', 'Muted Drum', 'Thud', 'Box Kick'],
    'snare': ['Snare', 'Soft Snare', 'Wires Off', 'Bright Snare', 'Cross Stick', 'Stick Shot', 'Rope Snare', 'Rope High', 'Side Stick'],
    'clap': ['Claps', 'Crowd Claps', 'Claps Three', 'Claps Four', 'Room Claps', 'One Clap', 'Soft Clap', 'Slapstick', 'Soft Slap'],
    'hat': ['Foot Hat', 'Pedal Hat', 'Loud Hat', 'Hat', 'Soft Hat', 'Ghost Hat', 'Alt Hat', 'Loose Hat', 'Open-Close'],
    'openhat': ['Open Hat', 'Open Wash', 'Loose Open', 'Cymbal', 'Cymbal Stick', 'Cymbal Bell', 'Dark Cymbal', 'Crash', 'Finger Cymbal'],
    'shaker': ['Shaker', 'Fast Shaker', 'Low Shaker', 'Shaker Slap', 'Big Shaker', 'Cabasa', 'Tambourine', 'Tamb Shake', 'Sleigh Bells'],
    'tom': ['High Tom', 'Low Tom', 'Mallet Tom', 'Mallet Low', 'Conga', 'Tumba', 'Quinto', 'Bongo High', 'Bongo Low'],
    'bass808': ['Timpani', 'Timpani Two', 'Timpani Three', 'Timpani Four', 'Timpani High', 'Soft Timpani', 'Bass Drum', 'Frame Drum', 'Bass Hit'],
}
LOWEST = {'kick': 29, 'tom': 36, 'bass808': 29}  # F1 / C2: lowest note a slowed pitched hit may land on
MAX_LEN = 1.6  # slowed hits may run up to 1.6 × the family length

note_hz = lambda m: 432 * 2 ** ((m - 69) / 12)
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def ff(path_or_none, af, x=None):
    args = ['ffmpeg', '-v', 'error']
    args += ['-i', path_or_none] if path_or_none else ['-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-']
    args += ['-af', af, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(args, input=None if x is None else x.astype('<f4').tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()

def body_hz(x, band, stretch=1.0):
    o = int(np.argmax(np.abs(x) > 0.02 * np.max(np.abs(x))))
    seg = x[o + int(0.015 * stretch * SR): o + int(0.35 * stretch * SR)]  # slowed hits: the same part of the hit
    seg = seg * np.hanning(len(seg))
    n = 1 << 19
    spec = np.abs(np.fft.rfft(seg, n)); freqs = np.fft.rfftfreq(n, 1 / SR)
    lo, hi = np.searchsorted(freqs, band[0]), np.searchsorted(freqs, band[1])
    k = lo + int(np.argmax(spec[lo:hi]))
    a, b, c = (np.log(spec[k + d] + 1e-12) for d in (-1, 0, 1))
    return (k + 0.5 * (a - c) / (a - 2 * b + c)) * SR / n

out, report, names = {}, [], set()
for fam, F in man['families'].items():
    out[fam] = []
    for i, r in enumerate(RECORDED[fam]):
        word, semis, drive, bits, hold, lp, how = TREATMENTS[i]
        root = r.get('rootNote')
        if F['pitched']:
            while semis and root - semis < LOWEST[fam]:  # too low: use the next smaller drop that fits
                semis = max([s for s in (0, 2, 5, 7, 12) if s < semis and root - s >= LOWEST[fam]], default=0)
        rate = 2 ** (-semis / 12)
        name = f'{word} {NOUNS[fam][i]}'
        src = os.path.join(SRC, r['file'].lstrip('/'))
        x = ff(src, f'asetrate={SR}*{rate:.12f},aresample={SR}' if semis else f'aresample={SR}')
        x = np.tanh(drive * x) / np.tanh(drive)
        x = np.repeat(x[::hold], hold)[: len(x)]  # sample-and-hold: a lower sample rate, no anti-aliasing (the aliasing is the character)
        q = 2 ** (bits - 1)
        x = np.round(x * q) / q  # bit depth
        x = ff(None, f'lowpass=f={lp}:poles=2,highpass=f=25', x)
        assert np.isfinite(x).all(), name
        x = x[: int(F['len'] * MAX_LEN * SR)]
        fade = min(len(x), int(0.05 * SR))
        x[-fade:] *= np.linspace(1, 0, fade)
        x = x / (np.max(np.abs(x)) + 1e-9) * 10 ** (-1 / 20)
        assert name not in names, name
        names.add(name)
        dst = os.path.join(OUT, f'{fam}-{slug(name)}.flac')
        pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'flac', '-compression_level', '8', dst], input=pcm, check=True)
        data = open(dst, 'rb').read()
        desc = how + (', an octave slower' if semis == 12 else f', {semis} semitones slower' if semis else '')
        entry = {'name': name, 'desc': f'{r["desc"]} — lo-fi: {desc}', 'file': f'/samples/lofi-drums/{os.path.basename(dst)}',
                 'id': hashlib.sha256(data).hexdigest(), 'source': os.path.basename(r['file']), 'duration': round(len(x) / SR, 3)}
        if F['pitched']:
            note = root - semis
            after = body_hz(ff(dst, f'aresample={SR}'), (note_hz(note) * 2 ** (-1 / 12), note_hz(note) * 2 ** (1 / 12)), 1 / rate)  # the body peak, now around its new note
            cents = 1200 * math.log2(after / note_hz(note))
            entry.update(rootNote=note, measuredHz=round(after, 2))
            report.append(f'{fam:8} {name:22} {NAMES[note % 12]}{note // 12 - 1:<2} {note_hz(note):7.2f} Hz  measured {after:7.2f} ({cents:+.1f} ¢)')
        out[fam].append(entry)

hdr = ('// Generated by scripts/samples/build_lofi_drums.py — do not edit by hand.\n'
       '// The Recorded drum hits (VCSL, CC0 1.0) through an old-sampler treatment: slowed by whole semitones, saturated,\n'
       '// bit- and rate-reduced, low-passed. Pitched hits stay on a note of the A4 = 432 Hz grid.\n'
       "import type { RecordedSound } from './recordedSounds';\n\n")
open(os.path.join(ROOT, 'src', 'core', 'lofiDrums.ts'), 'w').write(hdr + 'export const LOFI_DRUMS: Record<string, RecordedSound[]> = ' + json.dumps(out, indent=2, ensure_ascii=False) + ';\n')
print('\n'.join(report))
tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.flac'))
print(f'{sum(len(v) for v in out.values())} files, {tot / 1e6:.2f} MB')
