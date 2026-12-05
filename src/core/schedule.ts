import { audioClipCents, beatsToSec, secPerBeat } from './project';
import type { AudioClip, Project, Track } from './types';

/** Pure scheduling: turns a project + beat window into timed events. Shared by live playback and export. */

export interface NoteEvent {
  kind: 'note';
  trackId: string;
  pitch: number;
  velocity: number; // 0..1
  beat: number; // absolute start beat
  lengthBeats: number;
}
export interface DrumEvent {
  kind: 'drum';
  trackId: string;
  padIndex: number;
  velocity: number;
  beat: number;
}
export interface AudioEvent {
  kind: 'audio';
  trackId: string;
  clip: AudioClip;
  cents: number;
  beat: number; // absolute beat where sound begins (may be inside clip when starting mid-clip)
  /** seconds into the original asset at `beat` */
  sourceOffset: number;
  /** seconds of audio to play from sourceOffset */
  duration: number;
  /** seconds already elapsed since the clip start (for fade-in maths) */
  intoClip: number;
  clipDurationSec: number;
}
export type ScheduledEvent = NoteEvent | DrumEvent | AudioEvent;

export function audibleTrackIds(p: Project): Set<string> {
  const anySolo = p.tracks.some((t) => t.solo);
  return new Set(p.tracks.filter((t) => !t.mute && (!anySolo || t.solo)).map((t) => t.id));
}

/**
 * Events whose start lies in [from, to). If `ongoingAt` is given, audio clips that are already sounding
 * at that beat are included as partial events (used when playback starts mid-clip or after a loop jump).
 * Notes are clamped at `clampEnd` (loop end) if provided.
 * Mute/solo is NOT applied here (the mixer handles it so toggles act live); pass `onlyAudible` for export.
 */
export function collectEvents(
  p: Project,
  from: number,
  to: number,
  opts: { ongoingAt?: number; clampEnd?: number; assetDurations?: Record<string, number>; onlyAudible?: boolean } = {},
): ScheduledEvent[] {
  const out: ScheduledEvent[] = [];
  const tracks = new Map<string, Track>(p.tracks.map((t) => [t.id, t]));
  const audible = opts.onlyAudible ? audibleTrackIds(p) : null;
  const spb = secPerBeat(p.bpm);
  for (const clip of p.clips) {
    const track = tracks.get(clip.trackId);
    if (!track) continue;
    if (audible && !audible.has(track.id)) continue;
    const cEnd = clip.start + clip.length;
    if (cEnd <= from && !(opts.ongoingAt != null)) continue;
    if (clip.start >= to) continue;

    if (clip.type === 'midi') {
      for (const n of clip.notes) {
        if (n.start >= clip.length) continue;
        const b = clip.start + n.start;
        if (b < from || b >= to) continue;
        let len = Math.min(n.length, clip.length - n.start);
        if (opts.clampEnd != null) len = Math.min(len, opts.clampEnd - b);
        if (len <= 0) continue;
        out.push({ kind: 'note', trackId: track.id, pitch: n.pitch, velocity: n.velocity / 127, beat: b, lengthBeats: len });
      }
    } else if (clip.type === 'drums') {
      const stepLen = 0.25;
      // step k of the clip timeline sits at clip.start + k*0.25; pattern index uses patternOffset
      const firstK = Math.max(0, Math.ceil((from - clip.start) / stepLen - 1e-9));
      for (let k = firstK; ; k++) {
        const b = clip.start + k * stepLen;
        if (b >= to || b >= cEnd - 1e-9) break;
        if (b < from) continue;
        const patPos = Math.round((clip.patternOffset / stepLen) + k);
        const step = ((patPos % 16) + 16) % 16;
        clip.steps.forEach((row, padIndex) => {
          const v = row[step];
          if (v > 0) out.push({ kind: 'drum', trackId: track.id, padIndex, velocity: v, beat: b });
        });
      }
    } else {
      const clipSec = clip.length * spb;
      const assetDur = opts.assetDurations?.[clip.assetId];
      const available = assetDur != null ? Math.max(0, assetDur - clip.offset) : clipSec;
      const clipDurationSec = Math.min(clipSec, available);
      const cents = audioClipCents(clip);
      if (clip.start >= from && clip.start < to) {
        if (clipDurationSec > 0)
          out.push({
            kind: 'audio', trackId: track.id, clip, cents, beat: clip.start, sourceOffset: clip.offset,
            duration: clipDurationSec, intoClip: 0, clipDurationSec,
          });
      } else if (opts.ongoingAt != null && clip.start < opts.ongoingAt && cEnd > opts.ongoingAt) {
        const into = beatsToSec(opts.ongoingAt - clip.start, p.bpm);
        if (into < clipDurationSec - 0.005)
          out.push({
            kind: 'audio', trackId: track.id, clip, cents, beat: opts.ongoingAt, sourceOffset: clip.offset + into,
            duration: clipDurationSec - into, intoClip: into, clipDurationSec,
          });
      }
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/** Maps between transport beats and AudioContext time across loop jumps. */
export class TransportClock {
  private segs: { time: number; beat: number }[] = [];
  constructor(public bpm: number) {}
  reset(time: number, beat: number) { this.segs = [{ time, beat }]; }
  jump(time: number, beat: number) {
    this.segs.push({ time, beat });
    if (this.segs.length > 64) this.segs.splice(0, this.segs.length - 64);
  }
  beatAt(time: number): number {
    let s = this.segs[0];
    for (const seg of this.segs) if (seg.time <= time) s = seg;
    if (!s) return 0;
    return s.beat + (time - s.time) / secPerBeat(this.bpm);
  }
  /** time for a beat on the most recent segment */
  timeOf(beat: number): number {
    const s = this.segs[this.segs.length - 1];
    return s.time + (beat - s.beat) * secPerBeat(this.bpm);
  }
}

/**
 * Plans a lookahead window: given the next unscheduled beat and a window end in beats (no loop),
 * returns the beat ranges to schedule, splitting at loop end.
 */
export function planWindow(
  nextBeat: number, windowBeats: number, loop: { enabled: boolean; start: number; end: number },
): { from: number; to: number; jumpAfter: boolean }[] {
  const end = nextBeat + windowBeats;
  if (!loop.enabled || loop.end <= loop.start || nextBeat >= loop.end) return [{ from: nextBeat, to: end, jumpAfter: false }];
  if (end < loop.end) return [{ from: nextBeat, to: end, jumpAfter: false }];
  const first = { from: nextBeat, to: loop.end, jumpAfter: true };
  const rest = end - loop.end;
  const len = loop.end - loop.start;
  return [first, { from: loop.start, to: loop.start + Math.min(rest, len), jumpAfter: false }];
}
