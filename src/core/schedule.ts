import { beatsToSec, secPerBeat } from './project';
import { clipSpec, clipStretch, type RenderSpec } from './audioSpec';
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
  /** which original plays (the clip's asset or one of its takes) and how it is rendered */
  assetId: string;
  spec: RenderSpec;
  cents: number;
  beat: number; // absolute beat where sound begins (may be inside clip when starting mid-clip)
  /** seconds into the RENDERED buffer at `beat` (equals source seconds when not stretched) */
  sourceOffset: number;
  /** seconds of audio to play from sourceOffset */
  duration: number;
  /** seconds already elapsed since the segment start (for fade maths) */
  intoClip: number;
  /** segment length in seconds and its fades (clip fades at outer edges, short crossfades between comp segments) */
  clipDurationSec: number;
  fadeIn: number;
  fadeOut: number;
  gain: number;
}

export interface AudioSegment {
  assetId: string;
  takeId: string | null;
  /** the take's extra offset (seconds) relative to the clip's main file */
  extra: number;
  /** timeline seconds from the clip start */
  at: number;
  dur: number;
  /** seconds into the rendered buffer at `at` */
  bufOffset: number;
  fadeIn: number;
  fadeOut: number;
}

const XF = 0.008; // comp crossfade

/**
 * Splits an audio clip into what actually plays: one segment for a plain clip, or one per comp region
 * (crossfaded) for a comped take clip. `takeOverride` auditions a single take over the whole clip.
 */
export function audioSegments(
  clip: AudioClip, bpm: number, assetDurations?: Record<string, number>, takeOverride?: string | null,
): { segs: AudioSegment[]; clipSec: number; stretch: number } {
  const k = clipStretch(clip, bpm);
  const spb = secPerBeat(bpm);
  const takes = clip.takes ?? [];
  const takeById = new Map(takes.map((t) => [t.id, t]));
  const mainTake = takeOverride ? takeById.get(takeOverride) : clip.activeTake ? takeById.get(clip.activeTake) : undefined;
  const avail = (assetId: string, extra: number) => {
    const d = assetDurations?.[assetId];
    return d != null ? Math.max(0, (d - clip.offset - extra) * k) : Infinity;
  };
  const mainAsset = mainTake?.assetId ?? clip.assetId;
  const mainExtra = mainTake?.offset ?? 0;
  const clipSec = takes.length ? clip.length * spb : Math.min(clip.length * spb, avail(mainAsset, mainExtra));
  const seg = (assetId: string, takeId: string | null, extra: number, a: number, b: number, fi: number, fo: number): AudioSegment | null => {
    const end = Math.min(b, avail(assetId, extra));
    let at = a, bufOffset = (clip.offset + extra) * k + a;
    if (bufOffset < 0) { at -= bufOffset; bufOffset = 0; } // a take that started later than the clip: silent before it
    if (end - at <= 0.001) return null;
    return { assetId, takeId, extra, at, dur: end - at, bufOffset, fadeIn: at > a ? Math.max(fi, 0.005) : fi, fadeOut: fo };
  };
  const comp = !takeOverride && clip.comp?.length ? [...clip.comp].sort((x, y) => x.from - y.from) : [];
  if (!comp.length) {
    const s = seg(mainAsset, mainTake?.id ?? null, mainExtra, 0, clipSec, clip.fadeIn, clip.fadeOut);
    return { segs: s ? [s] : [], clipSec, stretch: k };
  }
  // build a full cover of [0, clipSec): comp regions, gaps filled by the main take
  const pieces: { a: number; b: number; take: string | null }[] = [];
  let pos = 0;
  for (const c of comp) {
    const a = Math.max(pos, Math.min(clipSec, c.from * spb)), b = Math.min(clipSec, c.to * spb);
    if (b <= a) continue;
    if (a > pos + 1e-6) pieces.push({ a: pos, b: a, take: mainTake?.id ?? null });
    pieces.push({ a, b, take: c.takeId });
    pos = b;
  }
  if (pos < clipSec - 1e-6) pieces.push({ a: pos, b: clipSec, take: mainTake?.id ?? null });
  const segs: AudioSegment[] = [];
  pieces.forEach((pc, i) => {
    const t = pc.take ? takeById.get(pc.take) : undefined;
    const first = i === 0, last = i === pieces.length - 1;
    const a = first ? pc.a : pc.a - XF / 2, b = last ? pc.b : pc.b + XF / 2;
    const s = seg(t?.assetId ?? clip.assetId, t?.id ?? null, t?.offset ?? 0, a, b, first ? clip.fadeIn : XF, last ? clip.fadeOut : XF);
    if (s) segs.push(s);
  });
  return { segs, clipSec, stretch: k };
}
export type ScheduledEvent = NoteEvent | DrumEvent | AudioEvent;

/** Groove: delay off-beat 16ths by up to a triplet feel (swing 1 → the odd 16th lands at 1/3 of the 8th). */
export function swingBeat(beat: number, swing: number | undefined): number {
  if (!swing) return beat;
  const idx = Math.round(beat / 0.25);
  if (Math.abs(beat - idx * 0.25) > 0.02 || idx % 2 === 0) return beat;
  return beat + (Math.max(0, Math.min(1, swing)) * 0.25) / 3;
}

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
  opts: { ongoingAt?: number; clampEnd?: number; assetDurations?: Record<string, number>; onlyAudible?: boolean; original?: boolean; takeOverride?: Record<string, string> } = {},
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
        const sw = swingBeat(b, clip.swing), sb = opts.clampEnd != null && sw >= opts.clampEnd ? b : sw;
        if (sb !== b) len = Math.max(0.01, len - (opts.clampEnd != null ? Math.max(0, sb + len - opts.clampEnd) : 0));
        out.push({ kind: 'note', trackId: track.id, pitch: n.pitch, velocity: n.velocity / 127, beat: sb, lengthBeats: len });
      }
    } else if (clip.type === 'drums') {
      const stepLen = 0.25;
      // step k of the clip timeline sits at clip.start + k*0.25; pattern index uses patternOffset
      const firstK = Math.max(0, Math.ceil((from - clip.start) / stepLen - 1e-9));
      // row mute / solo (per pad of the kit): applied here, so toggles are heard within the scheduler's lookahead
      const pads = track.drums?.pads ?? [];
      const padSolo = pads.some((x) => x.solo);
      const rowOn = (i: number) => !pads[i]?.mute && (!padSolo || !!pads[i]?.solo);
      for (let k = firstK; ; k++) {
        const b = clip.start + k * stepLen;
        if (b >= to || b >= cEnd - 1e-9) break;
        if (b < from) continue;
        const patPos = Math.round((clip.patternOffset / stepLen) + k);
        const step = ((patPos % 16) + 16) % 16;
        clip.steps.forEach((row, padIndex) => {
          const v = row[step];
          if (v > 0 && rowOn(padIndex)) out.push({ kind: 'drum', trackId: track.id, padIndex, velocity: v, beat: opts.clampEnd != null && swingBeat(b, clip.swing) >= opts.clampEnd ? b : swingBeat(b, clip.swing) });
        });
      }
    } else {
      const { segs } = audioSegments(clip, p.bpm, opts.assetDurations, opts.takeOverride?.[clip.id]);
      const gain = Math.pow(10, clip.gainDb / 20);
      for (const sg of segs) {
        const spec = clipSpec(clip, p.bpm, opts.original, sg.takeId ? { id: sg.takeId, offset: sg.extra } : null);
        const segBeat = clip.start + sg.at / spb;
        const base = { kind: 'audio' as const, trackId: track.id, clip, assetId: sg.assetId, spec, cents: spec.cents, clipDurationSec: sg.dur, fadeIn: sg.fadeIn, fadeOut: sg.fadeOut, gain };
        if (segBeat >= from && segBeat < to) {
          out.push({ ...base, beat: segBeat, sourceOffset: sg.bufOffset, duration: sg.dur, intoClip: 0 });
        } else if (opts.ongoingAt != null && segBeat < opts.ongoingAt && segBeat + sg.dur / spb > opts.ongoingAt) {
          const into = beatsToSec(opts.ongoingAt - segBeat, p.bpm);
          if (into < sg.dur - 0.005) out.push({ ...base, beat: opts.ongoingAt, sourceOffset: sg.bufOffset + into, duration: sg.dur - into, intoClip: into });
        }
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
  /** copy of the (time, beat) anchors, oldest first: index 0 = play start, later ones = loop jumps */
  anchors() { return this.segs.map((x) => ({ ...x })); }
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
