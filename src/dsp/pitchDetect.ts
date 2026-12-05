import { analyseFrequency } from '../core/tuning';
import type { PitchEstimate } from '../core/types';

export interface PitchFrame { freq: number; clarity: number; rms: number }

/** YIN fundamental estimate for one frame. Returns freq 0 when no periodicity is found. */
export function yin(buf: Float32Array, sampleRate: number, minHz = 40, maxHz = 2000, threshold = 0.15): PitchFrame {
  const W = Math.floor(buf.length / 2);
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(W - 1, Math.floor(sampleRate / minHz));
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) { const v = buf[j] - buf[j + tau]; s += v * v; }
    d[tau] = s;
  }
  // cumulative mean normalised difference
  const cmnd = new Float32Array(tauMax + 1);
  cmnd[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; cmnd[tau] = run > 0 ? (d[tau] * tau) / run : 1; }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++;
      tau = t; break;
    }
  }
  if (tau < 0) {
    // fall back to the global minimum but report low clarity
    let m = 1, mt = -1;
    for (let t = tauMin; t <= tauMax; t++) if (cmnd[t] < m) { m = cmnd[t]; mt = t; }
    if (mt < 0) return { freq: 0, clarity: 0, rms };
    tau = mt;
  }
  let better = tau;
  if (tau > 1 && tau < tauMax) {
    const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1];
    const den = a + c - 2 * b;
    if (Math.abs(den) > 1e-12) better = tau + (a - c) / (2 * den);
  }
  return { freq: sampleRate / better, clarity: Math.max(0, 1 - cmnd[tau]), rms };
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Estimate a single sustained pitch for a clip. Returns null when the signal does not support
 * an estimate (silence, noise, chords, unstable pitch).
 */
export function estimateClipPitch(mono: Float32Array, sampleRate: number, maxFrames = 80): PitchEstimate | null {
  const W = 4096;
  if (mono.length < W) return null;
  const hop = Math.max(1024, Math.floor((mono.length - W) / maxFrames));
  let peak = 0;
  for (let i = 0; i < mono.length; i += 16) peak = Math.max(peak, Math.abs(mono[i]));
  if (peak < 0.01) return null;
  const frames: PitchFrame[] = [];
  let total = 0;
  for (let p = 0; p + W <= mono.length; p += hop) {
    const f = yin(mono.subarray(p, p + W), sampleRate);
    if (f.rms < peak * 0.08) continue;
    total++;
    if (f.freq > 0 && f.clarity > 0.85) frames.push(f);
  }
  if (frames.length < 4 || total === 0) return null;
  const voicedRatio = frames.length / total;
  const med = median(frames.map((f) => f.freq));
  const near = frames.filter((f) => Math.abs(1200 * Math.log2(f.freq / med)) < 35);
  const stableRatio = near.length / frames.length;
  // mean in log domain → robust to vibrato
  const meanLog = near.reduce((s, f) => s + Math.log2(f.freq), 0) / Math.max(1, near.length);
  const freq = Math.pow(2, meanLog);
  const clarity = near.reduce((s, f) => s + f.clarity, 0) / Math.max(1, near.length);
  const confidence = Math.max(0, Math.min(1, clarity * stableRatio * Math.min(1, voicedRatio / 0.6)));
  const stable = stableRatio > 0.7 && voicedRatio > 0.5;
  // a missing fundamental with only upper "harmonics" is how chords look to a period detector: don't guess
  if (lowHarmonicsMissing(mono, sampleRate, freq)) return null;
  const a = analyseFrequency(freq);
  return {
    freqHz: freq, nearestNote: a.nearestNote, centsFrom432: a.centsFrom432, centsFrom440: a.centsFrom440,
    likely: stable && confidence > 0.6 ? a.likely : null, confidence, stable,
  };
}

/** Frame-by-frame pitch track (hop 512). freq 0 = unvoiced. */
export function pitchTrack(mono: Float32Array, sampleRate: number, hop = 512, W = 2048): { hop: number; freqs: Float32Array; clarity: Float32Array } {
  const n = Math.max(0, Math.floor((mono.length - W) / hop) + 1);
  const freqs = new Float32Array(n), clarity = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < mono.length; i += 8) peak = Math.max(peak, Math.abs(mono[i]));
  for (let k = 0; k < n; k++) {
    const f = yin(mono.subarray(k * hop, k * hop + W), sampleRate, 60, 1500, 0.12);
    if (f.rms > peak * 0.05 && f.clarity > 0.8 && f.freq > 0) { freqs[k] = f.freq; clarity[k] = f.clarity; }
  }
  return { hop, freqs, clarity };
}

/**
 * Monophonic note-level correction to the 432 grid. Each detected note gets ONE constant offset
 * (median deviation), so bends and vibrato inside the note are preserved. Returns regions (seconds)
 * with full-strength cents; the caller scales by the strength setting.
 */
export function correctionRegions(track: { hop: number; freqs: Float32Array }, sampleRate: number, minNoteSec = 0.08): { from: number; to: number; cents: number }[] {
  const out: { from: number; to: number; cents: number }[] = [];
  const fsec = track.hop / sampleRate;
  const noteOf = (f: number) => 69 + 12 * Math.log2(f / 432);
  let i = 0;
  const N = track.freqs.length;
  while (i < N) {
    if (!track.freqs[i]) { i++; continue; }
    const startNote = Math.round(noteOf(track.freqs[i]));
    let j = i;
    const devs: number[] = [];
    while (j < N && track.freqs[j]) {
      const m = noteOf(track.freqs[j]);
      if (Math.abs(m - startNote) > 0.7) break; // hysteresis: a new note starts
      devs.push((m - startNote) * 100);
      j++;
    }
    if ((j - i) * fsec >= minNoteSec && devs.length) {
      // drop onset/release frames, then a trimmed mean: unbiased for vibrato (whose values pile up at the extremes)
      const core = devs.length > 10 ? devs.slice(3, -3) : devs;
      const sorted = [...core].sort((x, y) => x - y);
      const cut = Math.floor(sorted.length * 0.1);
      const kept = sorted.slice(cut, sorted.length - cut);
      const dev = kept.reduce((a, b) => a + b, 0) / kept.length;
      if (Math.abs(dev) > 2) out.push({ from: i * fsec, to: j * fsec + fsec, cents: -dev });
    }
    i = Math.max(j, i + 1);
  }
  return out;
}

/** Goertzel power at frequency f over the middle of the signal. */
function powerAt(x: Float32Array, sr: number, f: number, start: number, n: number) {
  const w = (2 * Math.PI * f) / sr, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    const s0 = x[start + i] * win + c * s1 - s2; s2 = s1; s1 = s0;
  }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

/** True when the fundamental and 2nd harmonic carry almost none of the harmonic energy (typical of chords). */
export function lowHarmonicsMissing(mono: Float32Array, sr: number, f0: number): boolean {
  const n = Math.min(mono.length, 16384);
  const start = Math.max(0, Math.floor((mono.length - n) / 2));
  let low = 0, high = 0;
  for (let k = 1; k <= 8; k++) {
    if (k * f0 > sr / 2.2) break;
    const p = powerAt(mono, sr, k * f0, start, n);
    if (k <= 2) low += p; else high += p;
  }
  return high > 0 && low < high * 0.05;
}
