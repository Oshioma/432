import { CENTS_440_TO_432, noteName } from './tuning';
import type { AudioClip, Project, Track } from './types';

export type StatusTone = 'ok' | 'adjusted' | 'unknown' | 'neutral' | 'warn';
export interface TuningStatus { label: string; detail: string; tone: StatusTone }

const fmtC = (c: number) => `${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(2)} ¢`;

/** Status claims are only made from information the app actually has. */
export function trackStatus(t: Track): TuningStatus {
  switch (t.kind) {
    case 'synth':
      return { label: 'Aligned to 432 Hz', detail: `Synth oscillators are tuned to A4 = 432 Hz (12-TET).`, tone: 'ok' };
    case 'sampler': {
      const s = t.sampler!;
      if (!s.assetId) return { label: 'No sample loaded', detail: 'Load a sample to play it across the keyboard.', tone: 'neutral' };
      const root = `root ${noteName(s.rootNote)}${s.fineCents ? ` ${fmtC(s.fineCents)}` : ''}`;
      if (s.sourceTuning === '440')
        return { label: 'Converted to 432 Hz', detail: `“${s.sampleName}” is labelled 440 Hz (${root}); playback is retuned by ${fmtC(CENTS_440_TO_432)} so every key lands on the 432 grid.`, tone: 'adjusted' };
      if (s.sourceTuning === '432')
        return { label: 'Aligned to 432 Hz', detail: `“${s.sampleName}” is labelled 432 Hz (${root}); keys are mapped on the 432 grid.`, tone: 'ok' };
      return { label: 'Tuning unverified', detail: `“${s.sampleName}” (${root}) has no confirmed source tuning. Keys are mapped as if it were 432 Hz. Use “Detect root” or set its tuning.`, tone: 'unknown' };
    }
    case 'drums': {
      const pads = t.drums!.pads;
      const pitched = pads.filter((p) => p.pitched);
      const unknown = pitched.filter((p) => p.voice === 'sample' && p.sourceTuning === 'unknown');
      const parts = pads.map((p) => `${p.name}: ${p.pitched ? `${noteName(p.rootNote)}${p.tuneCents ? ' ' + fmtC(p.tuneCents) : ''}${p.voice === 'sample' ? ` (sample, ${p.sourceTuning === 'unknown' ? 'source unknown' : p.sourceTuning + ' Hz'})` : ''}` : 'unpitched'}`);
      if (!pitched.length) return { label: 'Unpitched', detail: parts.join(' · '), tone: 'neutral' };
      if (unknown.length) return { label: 'Tuning unverified', detail: `Some pitched pads have unknown source tuning. ${parts.join(' · ')}`, tone: 'unknown' };
      return { label: 'Aligned to 432 Hz', detail: `Pitched pads are tuned on the 432 grid; others are unpitched. ${parts.join(' · ')}`, tone: 'ok' };
    }
    case 'audio':
      return { label: 'Audio track', detail: 'Status is tracked per clip.', tone: 'neutral' };
  }
}

/**
 * The plain-language status of an audio clip, as the timeline shows it. Only what the app actually knows:
 * “aligned” means labelled 432 (by the user, a recording made here, or a confirmed analysis) — never assumed.
 */
export type SimpleTuning = 'aligned' | 'converted' | 'convert' | 'unverified' | 'unpitched';
export function clipTuning(c: AudioClip): SimpleTuning {
  if (c.pitchClass === 'unpitched') return 'unpitched';
  if (c.sourceTuning === '440') return c.convert440 ? 'converted' : 'convert';
  if (c.sourceTuning === '432') return 'aligned';
  return 'unverified';
}

export function clipStatus(c: AudioClip): TuningStatus {
  const manual = c.manualCents ? ` Manual adjustment ${fmtC(c.manualCents)}.` : '';
  if (c.pitchClass === 'unpitched')
    return { label: 'Unpitched audio', detail: `Played as recorded.${manual}`, tone: 'neutral' };
  if (c.sourceTuning === '440' && c.convert440)
    return { label: 'Converted to 432 Hz', detail: `Pitch-shifted ${fmtC(CENTS_440_TO_432)} with duration preserved; original kept.${manual}`, tone: 'adjusted' };
  if (c.sourceTuning === '440')
    return { label: '440 Hz · needs converting', detail: `Labelled 440 Hz but playing unconverted.${manual}`, tone: 'warn' };
  if (c.sourceTuning === '432')
    return { label: 'Aligned to 432 Hz', detail: `Labelled as tuned to 432 Hz.${manual}`, tone: 'ok' };
  const est = c.estimate
    ? c.estimate.likely
      ? ` Estimate suggests ${c.estimate.likely} Hz (${c.estimate.freqHz.toFixed(1)} Hz ≈ ${noteName(c.estimate.nearestNote)}) — not confirmed.`
      : ` Estimate inconclusive (${c.estimate.freqHz.toFixed(1)} Hz).`
    : '';
  return { label: 'Tuning unverified', detail: `No confirmed source tuning.${est}${manual}`, tone: 'unknown' };
}

export function projectStatusSummary(p: Project) {
  return p.tracks.map((t) => ({
    track: t, status: trackStatus(t),
    clips: p.clips.filter((c): c is AudioClip => c.type === 'audio' && c.trackId === t.id).map((c) => ({ clip: c, status: clipStatus(c) })),
  }));
}
