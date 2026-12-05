import { centsBetween, PROJECT_A4, referenceFor } from './tuning';
import type { AudioClip, DrumPad, PitchRegion, Slicer } from './types';

/**
 * How an original asset is rendered for playback. Originals are never modified; every render is a
 * cached derivative keyed by (asset, spec). Shared by live playback, export and stems.
 */
export interface RenderSpec { cents: number; stretch: number; regions: PitchRegion[] }

export const IDENTITY: RenderSpec = { cents: 0, stretch: 1, regions: [] };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function isIdentity(s: RenderSpec) {
  return Math.abs(s.cents) < 0.001 && Math.abs(s.stretch - 1) < 1e-6 && !s.regions.some((r) => Math.abs(r.cents) >= 0.01);
}

/** Stable cache key ('' for the untouched original). */
export function specKey(s: RenderSpec): string {
  if (isIdentity(s)) return '';
  const rg = s.regions.filter((r) => Math.abs(r.cents) >= 0.01).map((r) => `${r3(r.from)}:${r3(r.to)}:${r3(r.cents)}`).join(',');
  return `c${r3(s.cents)}|s${r6(s.stretch)}${rg ? `|r${rg}` : ''}`;
}
export const bufKey = (assetId: string, s: RenderSpec) => { const k = specKey(s); return k ? `${assetId}|${k}` : assetId; };

/** Length factor timeline/source: >1 means the source plays slower (longer). */
export function clipStretch(c: AudioClip, bpm: number): number {
  return c.warp && c.sourceBpm && c.sourceBpm > 0 ? c.sourceBpm / bpm : 1;
}

/** Sum overlapping regions into non-overlapping constant-cents pieces. */
export function flattenRegions(lists: PitchRegion[][]): PitchRegion[] {
  const all = lists.flat().filter((r) => r.to > r.from && Math.abs(r.cents) >= 0.01);
  if (!all.length) return [];
  const pts = [...new Set(all.flatMap((r) => [r.from, r.to]))].sort((a, b) => a - b);
  const out: PitchRegion[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], m = (a + b) / 2;
    const c = all.filter((r) => r.from <= m && r.to > m).reduce((s, r) => s + r.cents, 0);
    if (Math.abs(c) < 0.01) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.to - a) < 1e-9 && Math.abs(last.cents - c) < 0.001) last.to = b;
    else out.push({ from: a, to: b, cents: c });
  }
  return out;
}

export function audioClipCentsOf(c: AudioClip): number {
  const conv = c.sourceTuning === '440' && c.convert440 ? -31.76665363342928 : 0;
  return conv + (c.manualCents || 0);
}

/**
 * The spec of an audio clip (or one of its takes) at a given project tempo. Regions are stored in clip-content
 * seconds and shifted by the take's offset into asset seconds. `original` = A/B audition of the unadjusted pitch.
 */
export function clipSpec(c: AudioClip, bpm: number, original = false, take?: { id: string; offset: number } | null): RenderSpec {
  const stretch = clipStretch(c, bpm);
  if (original) return { cents: 0, stretch, regions: [] };
  const corrSrc = c.correction && c.correction.strength > 0
    ? (take && c.correction.byTake?.[take.id]) || (!take || !c.takes?.length ? c.correction.regions : c.correction.byTake?.[take.id] ?? []) : [];
  const corr = corrSrc.map((r) => ({ ...r, cents: r.cents * c.correction!.strength }));
  const extra = take?.offset ?? 0;
  const regions = flattenRegions([c.pitchRegions ?? [], corr]).map((r) => ({ ...r, from: r.from + extra, to: r.to + extra }));
  return { cents: audioClipCentsOf(c), stretch, regions };
}

/** Sample pad: pitch is duration-preserving (independent of tempo); tempo matching stretches from the slicer BPM. */
export function padSpec(pad: DrumPad, bpm: number, slicer?: Slicer): RenderSpec {
  const srcFix = pad.pitched ? centsBetween(referenceFor(pad.sourceTuning), PROJECT_A4) : 0;
  const cents = srcFix + (pad.tuneCents || 0);
  const stretch = pad.matchTempo && slicer && slicer.assetId === pad.assetId && slicer.sourceBpm > 0 ? slicer.sourceBpm / bpm : 1;
  return { cents, stretch, regions: [] };
}
