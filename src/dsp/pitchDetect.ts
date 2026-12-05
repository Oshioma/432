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
  const a = analyseFrequency(freq);
  return {
    freqHz: freq, nearestNote: a.nearestNote, centsFrom432: a.centsFrom432, centsFrom440: a.centsFrom440,
    likely: stable && confidence > 0.6 ? a.likely : null, confidence, stable,
  };
}
