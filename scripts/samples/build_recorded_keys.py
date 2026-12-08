#!/usr/bin/env python3
"""Build the “Recorded” Bass and Keys instruments: real CC0 multisamples (VCSL — see recorded_keys.json, SOUNDS.md).

For each instrument, pick the library's note recordings inside the instrument's range, at most one every 2 semitones
(as dense as the library has them). For every zone:
  * decode to mono 44.1 kHz and measure the fundamental (harmonic search around the labelled note, then the
    interpolated peaks of the first partials, divided by their partial number);
  * resample so that fundamental lands exactly on the nearest note of the A4 = 432 Hz grid, then measure again;
  * start 3 ms before the onset, keep at most 4 s; decaying sounds end where they fall 60 dB below their peak,
    sustaining ones (organs, sax, recorder) get a seamless loop: a whole number of cycles of the new pitch,
    crossfaded so the loop end flows into the loop start;
  * one gain per instrument (loudest zone at -1 dBFS) so the natural balance across the range is kept;
  * save as 16-bit FLAC in public/samples/recorded-keys/.
Writes src/core/recordedKeys.ts (zones, loop points, content hashes = the app's asset ids).

Libraries (all CC0) are named in recorded_keys.json → "libraries"; a sound uses VCSL unless it says "lib".
Usage:
  python3 scripts/samples/build_recorded_keys.py --list <lib>=<tree.txt>      print the paths needed from that library
  python3 scripts/samples/build_recorded_keys.py vcsl=<checkout> karoryfer=<checkout> vsco2=<checkout>
"""
import hashlib, json, math, os, re, subprocess, sys
import numpy as np

SR = 44100
MAX_LEN = 4.0
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'samples', 'recorded-keys')
man = json.load(open(os.path.join(ROOT, 'scripts', 'samples', 'recorded_keys.json')))
NOTE = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
note_hz = lambda m, a4=432.0: a4 * 2 ** ((m - 69) / 12)
note_name = lambda m: f'{NAMES[m % 12]}{m // 12 - 1}'
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def pattern_rx(p):
    return re.compile('^' + re.escape(p).replace(r'\{n\}', r'(?P<n>[A-Ga-g](?:#|b)?-?\d)').replace(r'\[12\]', '[12]').replace(r'\*', '[^/]*') + '$')


def zones_for(fam, s, files):
    """[(labelled midi note, path)] for one instrument: candidates around its range (labels can be an octave off).
    `files` are '<lib>:<path in that library>'."""
    lo, hi = s.get('range', man['families'][fam]['range'])
    lib = s.get('lib', 'vcsl') + ':'
    if 'file' in s:  # one unlabelled recording (a drone): `label` is only a guess near its pitch
        return [(s['label'], f) for f in files if f.startswith(lib) and f.endswith('/' + s['dir'] + '/' + s['file'])]
    if 'files' in s:  # one-shots (bells, gongs, struck metal): no labels, the pitch is measured (mode 'lowest')
        return [(0, f) for name in s['files'] for f in files if f.startswith(lib) and f.endswith('/' + s['dir'] + '/' + name)]
    rx, found = pattern_rx(s['pattern']), {}
    for f in files:
        if not f.startswith(lib) or '/' + s['dir'] + '/' not in '/' + f[len(lib):]: continue
        m = rx.match(f.rsplit('/', 1)[1])
        if not m: continue
        mm = re.match(r'([A-Ga-g])(#|b)?(-?\d)', m.group('n'))
        pc = NOTE[mm.group(1).upper()] + {'#': 1, 'b': -1, None: 0}[mm.group(2)]
        midi = (int(mm.group(3)) + 1) * 12 + pc + 12 * s.get('octave', 0)
        found.setdefault(midi, f)
    return [(n, found[n]) for n in sorted(found) if lo - 24 <= n <= hi + 12]


def decode(path, rate=1.0):
    af = f'asetrate={SR}*{rate:.9f},aresample={SR}' if rate != 1.0 else f'aresample={SR}'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', f'aresample={SR},' + af if rate != 1.0 else af, '-ac', '1', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def onset(x):
    thr = 0.02 * np.max(np.abs(x))
    return max(0, int(np.argmax(np.abs(x) > thr)) - int(0.003 * SR))


def spectrum(x):
    o = onset(x)
    seg = x[o + int(0.06 * SR): o + int(1.5 * SR)]
    seg = seg * np.hanning(len(seg))
    n = 1 << 20
    return np.abs(np.fft.rfft(seg, n)), SR / n


def peak_near(spec, df, f, cents):
    lo, hi = int(f * 2 ** (-cents / 1200) / df), int(f * 2 ** (cents / 1200) / df) + 1
    if hi + 1 >= len(spec) or lo < 2: return None, 0.0
    k = lo + int(np.argmax(spec[lo:hi]))
    a, b, c = np.log(spec[k - 1] + 1e-12), np.log(spec[k] + 1e-12), np.log(spec[k + 1] + 1e-12)
    d = a - 2 * b + c
    p = 0.5 * (a - c) / d if d != 0 else 0
    return (k + p) * df, spec[k]


def centroid_near(spec, df, f, cents):
    lo, hi = int(f * 2 ** (-cents / 1200) / df), int(f * 2 ** (cents / 1200) / df) + 1
    w = spec[lo:hi] ** 2
    return (float(np.sum(w * np.arange(lo, hi))) / float(np.sum(w)) * df, float(spec[lo:hi].max())) if w.sum() > 0 else (None, 0.0)


def fundamental(x, guess, vib=False, mode='harmonic'):
    """The pitch you hear, near `guess` Hz or an octave either side of it (library labels differ by octaves):
    the highest candidate whose harmonic series explains the strong partials, refined from partials 1–4.
    vib (ensembles / vibrato): each partial is smeared into a cluster of peaks — count a cluster once, and take its
    centre (energy-weighted) as the partial's frequency."""
    spec, df = spectrum(x)
    if mode == 'lowest':
        # inharmonic one-shots (gongs, cowbells, anvils): the lowest strong partial is the one we put on the grid
        lo, hi = int(60 / df), int(8000 / df)
        s = spec[lo:hi]
        pk = np.nonzero((s[1:-1] > s[:-2]) & (s[1:-1] > s[2:]) & (s[1:-1] > 0.2 * s.max()))[0] + 1 + lo
        f, _ = peak_near(spec, df, int(pk.min()) * df, 3)
        return f
    if mode == 'strongest':
        # one-shots whose strongest ring is what you hear (agogo, finger cymbals): the strongest peak above 250 Hz
        lo, hi = int(250 / df), int(8000 / df)
        f, _ = peak_near(spec, df, (lo + int(np.argmax(spec[lo:hi]))) * df, 3)
        return f
    if mode == 'bar':
        # bars and tines (balafon, kalimba, glockenspiel): overtones aren't a harmonic series, but the fundamental
        # is the strongest low peak — take the strongest one near the label, an octave either side
        best = (None, -1.0)
        for o in (-1, 0, 1, 2):
            f = guess * 2 ** o
            if f < 27: continue
            pf, m = peak_near(spec, df, f, 70)
            if pf and m > best[1]: best = (pf, m)
        return best[0]
    lo, hi = int(25 / df), int(5000 / df)
    s = spec[lo:hi]
    pk = np.nonzero((s[1:-1] > s[:-2]) & (s[1:-1] > s[2:]) & (s[1:-1] > 0.06 * s.max()))[0] + 1 + lo
    pk = sorted(pk, key=lambda k: -spec[k])
    if vib:  # one peak per cluster: skip peaks within 80 ¢ of a stronger one already taken
        kept = []
        for k in pk:
            if all(abs(1200 * math.log2(k / j)) > 80 for j in kept): kept.append(k)
        pk = kept
    pk = pk[:14]
    peaks = []
    for k in pk:
        f, m = peak_near(spec, df, k * df, 3)
        if f: peaks.append((f, m))
    total = sum(m for _, m in peaks)

    def explained(f):
        w = 0.0
        for p, m in peaks:
            h = round(p / f)
            if h >= 1 and abs(1200 * math.log2(p / (h * f))) < 20 + 2 * h: w += m
        return w / total

    # nothing we sample sounds below ~27 Hz (A0): lower candidates would 'explain' any spectrum loosely
    cands = [f for f in (guess * 2 ** (o + c / 1200) for o in (-1, 0, 1, 2) for c in range(-120, 121, 3)) if f >= 27]
    scores = [(explained(f), f) for f in cands]
    top = max(sc for sc, _ in scores)
    f0 = max(f for sc, f in scores if sc >= top - 0.03)  # the highest that explains (nearly) as much
    # refine: partials 1–4 of f0 (least affected by inharmonicity), weighted by strength
    num = den = 0.0
    for h in range(1, 5):
        pf, m = centroid_near(spec, df, h * f0, 50) if vib else peak_near(spec, df, h * f0, 30)
        if pf and m > 0.05 * max(mm for _, mm in peaks): num += pf * m; den += h * m
    return num / den if den else f0


def env_db(x):
    w = int(0.05 * SR)
    r = np.sqrt(np.convolve(x * x, np.ones(w) / w, mode='same') + 1e-20)
    return 20 * np.log10(r / (np.max(r) + 1e-20))


def make_loop(x, f):
    """Loop region of a whole number of cycles near the end, crossfaded so end → start is seamless."""
    period = SR / f
    end = len(x) - int(0.12 * SR)
    best = None
    for m in range(1, 4000):
        L = m * period
        if L < 0.45 * SR: continue
        if L > 1.1 * SR: break
        err = abs(L - round(L))
        if best is None or err < best[0]: best = (err, int(round(L)))
    L = best[1]
    start = end - L
    xf = min(int(0.12 * SR), start)
    y = x[:end].copy()
    w = np.linspace(0, 1, xf, dtype=np.float32)
    # the last xf samples before `end` fade into the xf samples before `start`
    y[end - xf:end] = x[end - xf:end] * np.sqrt(1 - w) + x[start - xf:start] * np.sqrt(w)
    return y, start, end


def build(roots):
    os.makedirs(OUT, exist_ok=True)
    only = [x for x in os.environ.get('ONLY', '').split(',') if x]
    for f in os.listdir(OUT):  # every zone is rebuilt: drop the previous build's files (of the families rebuilt)
        if f.endswith('.flac') and (not only or f.split('-')[0] in only): os.remove(os.path.join(OUT, f))
    index = {}
    for lib, src_root in roots.items():
        for dp, _, fs in os.walk(src_root):
            for f in fs:
                if f.endswith(('.wav', '.ogg', '.mp3')): index[lib + ':' + os.path.relpath(os.path.join(dp, f), src_root)] = os.path.join(dp, f)
    out, report, total = {}, [], 0
    only = [x for x in os.environ.get('ONLY', '').split(',') if x]  # rebuild just these families, keep the rest as built
    if only:
        prev = open(os.path.join(ROOT, 'src', 'core', 'recordedKeys.ts')).read()
        out = json.loads(prev[prev.index('= {') + 2: prev.rindex('};') + 1])
    for fam, F in man['families'].items():
        if only and fam not in only: continue
        out[fam] = []
        for s in F['sounds']:
            lo, hi = s.get('range', F['range'])
            measured = []
            for label, rel in zones_for(fam, s, list(index)):
                before = fundamental(decode(index[rel]), note_hz(label, 440.0), s.get('vibrato', False), s.get('mode', 'harmonic'))
                root = int(round(69 + 12 * math.log2(before / 432)))
                measured.append((root if 'files' in s else label, rel, before, root))
            # the library labels one instrument consistently: keep the zones that agree with its usual octave offset
            offs = [12 * round((root - label) / 12) for label, _, _, root in measured]
            usual = max(set(offs), key=offs.count)
            for (label, rel, before, root), o in zip(measured, offs):
                if o != usual or abs(root - label - usual) > 1:
                    print(f'  ! {s["name"]} {rel}: labelled {note_name(label)}, sounds {before:.2f} Hz ({note_name(root)}) — dropped')
            ok = [(label, rel, before, root) for (label, rel, before, root), o in zip(measured, offs) if o == usual and abs(root - label - usual) <= 1]
            dropped = len([1 for (label, _, _, root) in measured if lo <= label + usual <= hi]) - len([1 for (label, _, _, root) in ok if lo <= root <= hi])
            if usual: print(f'  {s["name"]}: library labels are {usual:+d} semitones from the sounding pitch')
            zones, last = [], -99
            for label, rel, before, root in sorted(ok, key=lambda z: z[3]):
                if not (lo <= root <= hi) or root - last < 2: continue
                last = root
                x = decode(index[rel], note_hz(root) / before)
                x = x[onset(x):]
                cut = len(x) > int(s.get('len', MAX_LEN) * SR)  # still ringing at the length limit: fade it out gently
                x = x[:int(s.get('len', MAX_LEN) * SR)]
                loop = None
                if s.get('loop'):
                    x, ls, le = make_loop(x, note_hz(root))
                    loop = (ls, le)
                else:
                    e = env_db(x)
                    loud = np.nonzero(e > -60)[0]
                    x = x[:min(len(x), int(loud[-1]) + 1 if len(loud) else len(x))]
                    fade = min(len(x), int((1.5 if cut and len(x) > 4 * SR else 0.08) * SR))
                    x[-fade:] *= np.linspace(1, 0, fade)
                zones.append({'root': root, 'label': label, 'rel': rel, 'before': before, 'x': x, 'loop': loop})
            if dropped > 0: print(f'  {s["name"]}: {dropped} zone(s) in range dropped')
            spread = F.get('balance')  # dB: no zone sits further than this below the loudest (pads), else natural balance
            if spread:
                lvl = [float(np.sqrt(np.mean(z['x'][:int(1.5 * SR)] ** 2))) for z in zones]
                floor = max(lvl) * 10 ** (-spread / 20)
                for z, l in zip(zones, lvl):
                    if 0 < l < floor: z['x'] = z['x'] * (floor / l)
            # where the zones sit on the keyboard (whole octaves only, so every zone stays on its 432 note):
            # `shift` for multisamples the analysis hears an octave or two low (tubular bells: a virtual strike tone);
            # one-shots ('files') move by octaves so the lowest one plays as recorded between G3 and F#5
            shift = s.get('shift', 0)
            if 'files' in s and zones:
                low = min(z['root'] for z in zones)
                while low + shift < 55: shift += 12
                while low + shift > 78: shift -= 12
            gain = 10 ** (-1 / 20) / max(np.max(np.abs(z['x'])) for z in zones)
            entries = []
            for z in zones:
                pcm = (np.clip(z['x'] * gain, -1, 1) * 32767).astype('<i2').tobytes()
                dst = os.path.join(OUT, f'{fam}-{slug(s["name"])}-{z["root"]}.flac')
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'flac', '-compression_level', '8', dst],
                               input=pcm, check=True)
                data = open(dst, 'rb').read()
                total += len(data)
                after = fundamental(decode(dst), note_hz(z['root']), s.get('vibrato', False), s.get('mode', 'harmonic'))
                cents = 1200 * math.log2(after / note_hz(z['root']))
                report.append(f'{fam:9} {s["name"]:20} {note_name(z["label"]):4} {z["before"]:8.2f} Hz -> {note_name(z["root"]):4} {note_hz(z["root"]):8.2f}  after {after:8.2f} ({cents:+5.1f} ¢)  {len(z["x"]) / SR:4.2f} s')
                e = {'note': z['root'] + shift, 'file': f'/samples/recorded-keys/{os.path.basename(dst)}', 'id': hashlib.sha256(data).hexdigest(),
                     'source': os.path.basename(z['rel']), 'measuredHz': round(after, 3), 'fromHz': round(z['before'], 3)}
                if z['loop']: e.update(loopStart=round(z['loop'][0] / SR, 6), loopEnd=round(z['loop'][1] / SR, 6))
                entries.append(e)
            out[fam].append({'name': s['name'], 'desc': s['desc'], **({'cat': s['cat']} if 'cat' in s else {}), 'source': man['libraries'][s.get('lib', 'vcsl')], 'loop': bool(s.get('loop')), 'zones': entries})
    print('\n'.join(report))
    print(f'{sum(len(i["zones"]) for v in out.values() for i in v)} files, {total / 1e6:.2f} MB')
    ts = ['// Generated by scripts/samples/build_recorded_keys.py — do not edit by hand.',
          *[f'// Source: {v}' for v in man['libraries'].values()],
          '// Every zone was resampled so its measured fundamental sits exactly on `note` of the A4 = 432 Hz grid.',
          'export interface RecordedZone { note: number; file: string; id: string; source: string; measuredHz: number; fromHz: number; loopStart?: number; loopEnd?: number }',
          'export interface RecordedInstrument { name: string; desc: string; cat?: string; source: string; loop: boolean; zones: RecordedZone[] }',
          f'export const RECORDED_KEYS: Record<string, RecordedInstrument[]> = {json.dumps(out, indent=2, ensure_ascii=False)};', '']
    open(os.path.join(ROOT, 'src', 'core', 'recordedKeys.ts'), 'w').write('\n'.join(ts))


if __name__ == '__main__':
    if sys.argv[1] == '--list':
        lib, tree = sys.argv[2].split('=', 1)
        files = [lib + ':' + l.strip() for l in open(tree)]
        for fam, F in man['families'].items():
            for s in F['sounds']:
                for _, rel in zones_for(fam, s, files): print(rel.split(':', 1)[1])
    else:
        build(dict(a.split('=', 1) if '=' in a else ('vcsl', a) for a in sys.argv[1:]))
