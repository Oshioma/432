import { uid } from './ids';
import type { DrumPad, Slicer } from './types';

/** Onset detection on a mono signal: positive spectral-free energy flux, adaptive threshold, min gap. */
export function detectTransients(mono: Float32Array, sampleRate: number, maxSlices = 16, minGapSec = 0.07): number[] {
  const hop = Math.round(sampleRate * 0.005), win = hop * 2;
  const n = Math.floor((mono.length - win) / hop);
  if (n < 4) return [0];
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < win; j++) { const v = mono[i * hop + j]; s += v * v; } e[i] = Math.sqrt(s / win); }
  const flux = new Float32Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, e[i] - e[i - 1]);
  const peaks: { i: number; v: number }[] = [];
  const W = 10;
  const gap = Math.round(minGapSec * sampleRate / hop);
  let max = 0; for (const v of flux) max = Math.max(max, v);
  for (let i = 1; i < n - 1; i++) {
    if (flux[i] <= flux[i - 1] || flux[i] < flux[i + 1]) continue;
    let m = 0, c = 0;
    for (let j = Math.max(0, i - W); j < Math.min(n, i + W); j++) { m += flux[j]; c++; }
    m /= c;
    if (flux[i] > m * 1.8 && flux[i] > max * 0.12) peaks.push({ i, v: flux[i] });
  }
  // keep strongest peaks respecting the minimum gap
  peaks.sort((a, b) => b.v - a.v);
  const chosen: number[] = [];
  for (const p of peaks) {
    if (chosen.every((c) => Math.abs(c - p.i) >= gap)) chosen.push(p.i);
    if (chosen.length >= maxSlices) break;
  }
  // refine to the sample where the attack starts, then keep ~2 ms of lead-in so the attack is intact
  const refine = (i: number) => {
    const a = Math.max(0, (i - 2) * hop), b = Math.min(mono.length, i * hop + win * 2);
    let pk = 0; for (let j = a; j < b; j++) pk = Math.max(pk, Math.abs(mono[j]));
    let on = i * hop;
    for (let j = a; j < b; j++) if (Math.abs(mono[j]) > pk * 0.1) { on = j; break; }
    return Math.max(0, (on - Math.round(0.002 * sampleRate)) / sampleRate);
  };
  const times = chosen.map(refine).sort((a, b) => a - b);
  if (!times.length || times[0] > 0.03) times.unshift(0); else times[0] = 0;
  return times.slice(0, maxSlices);
}

export function equalSlices(duration: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i * duration) / count);
}

/** Tempo of a loop of `bars` 4/4 bars; when bars is not given, picks the bar count giving 70–180 BPM nearest 110. */
export function estimateLoopBpm(duration: number, bars?: number): { bpm: number; bars: number } {
  const cands = bars ? [bars] : [1, 2, 4, 8];
  let best = { bpm: 120, bars: 1 }, score = Infinity;
  for (const b of cands) {
    const bpm = (b * 4 * 60) / duration;
    const s = bpm < 70 || bpm > 180 ? 1000 + Math.abs(bpm - 110) : Math.abs(bpm - 110);
    if (s < score) { score = s; best = { bpm: Math.round(bpm * 100) / 100, bars: b }; }
  }
  return best;
}

export function sliceRange(slicer: Slicer, duration: number) {
  const s0 = Math.max(0, slicer.start ?? 0), e0 = Math.min(duration, slicer.end ?? duration);
  return { s0, e0: Math.max(s0 + 0.01, e0) };
}

export function sliceBounds(slicer: Slicer, duration: number): { start: number; end: number }[] {
  const { s0, e0 } = sliceRange(slicer, duration);
  const m = [...new Set([s0, ...slicer.markers])].filter((x) => x >= s0 && x < e0 - 0.01).sort((a, b) => a - b);
  return m.map((s, i) => ({ start: s, end: i + 1 < m.length ? m[i + 1] : e0 }));
}

export function slicePads(slicer: Slicer, duration: number, max = 16): DrumPad[] {
  return sliceBounds(slicer, duration).slice(0, max).map((b, i) => ({
    id: uid('pad'), name: `Slice ${i + 1}`, voice: 'sample', pitched: false, rootNote: 60, tuneCents: 0, gain: 0.9,
    decay: 0.3, assetId: slicer.assetId, sourceTuning: 'unknown', start: b.start, end: b.end, matchTempo: true,
  }));
}

/**
 * Patterns (one per bar) that replay the loop from its slices: slice i is placed at the 16th step
 * where it starts in the original at the source tempo.
 */
export function slicePatterns(slicer: Slicer, duration: number, firstPadIndex: number, padCount: number): number[][][] {
  const bounds = sliceBounds(slicer, duration);
  const { s0, e0 } = sliceRange(slicer, duration);
  const stepSec = 60 / slicer.sourceBpm / 4;
  const bars = Math.max(1, Math.round((e0 - s0) / (stepSec * 16)));
  const pats = Array.from({ length: bars }, () => Array.from({ length: padCount }, () => new Array(16).fill(0)));
  bounds.forEach((b, i) => {
    const pad = firstPadIndex + i;
    if (pad >= padCount) return;
    const step = Math.round((b.start - s0) / stepSec);
    const bar = Math.floor(step / 16);
    if (bar < bars) pats[bar][pad][step % 16] = 1;
  });
  return pats;
}
