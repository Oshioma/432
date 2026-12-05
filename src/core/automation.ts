import type { AutomationLane, AutomationParam, Track } from './types';

/** Automatable parameters: value range and how the static (non-automated) value is read from a track. */
export const AUTOMATION_PARAMS: Record<AutomationParam, { label: string; min: number; max: number; unit: string; of: (t: Track) => number }> = {
  volume: { label: 'Volume', min: 0, max: 1.5, unit: '', of: (t) => t.volume },
  pan: { label: 'Pan', min: -1, max: 1, unit: '', of: (t) => t.pan },
  sendReverb: { label: 'Reverb send', min: 0, max: 1, unit: '', of: (t) => t.fx?.sendReverb ?? 0 },
  sendDelay: { label: 'Delay send', min: 0, max: 1, unit: '', of: (t) => t.fx?.sendDelay ?? 0 },
  eqLow: { label: 'EQ low', min: -15, max: 15, unit: 'dB', of: (t) => t.fx?.eq.low ?? 0 },
  eqHigh: { label: 'EQ high', min: -15, max: 15, unit: 'dB', of: (t) => t.fx?.eq.high ?? 0 },
  cutoff: { label: 'Filter (EQ high)', min: -15, max: 15, unit: 'dB', of: (t) => t.fx?.eq.high ?? 0 },
};

export const activeLanes = (t: Track) => (t.automation ?? []).filter((l) => l.points.length > 0 && l.param !== 'cutoff');

/** Linear interpolation between breakpoints; holds the first/last value outside them. */
export function valueAt(lane: AutomationLane, beat: number): number {
  const pts = lane.points;
  if (!pts.length) return NaN;
  if (beat <= pts[0].beat) return pts[0].value;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (beat <= b.beat) return b.beat === a.beat ? b.value : a.value + ((b.value - a.value) * (beat - a.beat)) / (b.beat - a.beat);
  }
  return pts[pts.length - 1].value;
}

export function sortPoints(lane: AutomationLane) { lane.points.sort((a, b) => a.beat - b.beat); }
