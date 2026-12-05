import type { Project, Track, TrackFx } from './types';

/** Current schema version. Older projects are upgraded in place on load / restore / cloud open. */
export const SCHEMA_VERSION = 2;

export function defaultFx(): TrackFx {
  return {
    eq: { low: 0, mid: 0, high: 0, midFreq: 1000 },
    comp: { on: false, threshold: -18, ratio: 3, attack: 0.01, release: 0.2, makeup: 0 },
    sendReverb: 0, sendDelay: 0,
  };
}

export function migrateTrack(t: Track): Track {
  if (!t.fx) t.fx = defaultFx();
  else {
    const d = defaultFx();
    t.fx = { ...d, ...t.fx, eq: { ...d.eq, ...t.fx.eq }, comp: { ...d.comp, ...t.fx.comp } };
  }
  if (!t.automation) t.automation = [];
  return t;
}

/**
 * v1 → v2: adds optional mixer FX, automation, sections, key, recording settings. Nothing is removed and
 * every v1 field keeps its meaning, so a v1 project plays identically after migration (all FX neutral).
 * Idempotent; returns the same object (mutated) for convenience.
 */
export function migrateProject<T extends Project>(p: T): T {
  if (!p) return p;
  p.tracks.forEach(migrateTrack);
  if (!p.sections) p.sections = [];
  if (!p.key) p.key = { tonic: 9, mode: 'minor' };
  if (!p.master) p.master = { volume: 0.8, reverbDecay: 2.2, delayBeats: 0.75, delayFeedback: 0.35 };
  if (!p.recording) p.recording = { countInBars: 0, monitor: false, manualOffsetMs: 0, inputDeviceId: null, loopTakes: true };
  // drum clips must have one step row per pad
  for (const c of p.clips) {
    if (c.type !== 'drums') continue;
    const t = p.tracks.find((x) => x.id === c.trackId);
    const n = t?.drums?.pads.length ?? c.steps.length;
    while (c.steps.length < n) c.steps.push(new Array(16).fill(0));
  }
  p.version = SCHEMA_VERSION as 2;
  return p;
}
