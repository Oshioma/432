import type { AudioClip, Project } from './types';

/**
 * Pre-export tuning check: every sound in the song that is not confirmed to play at A4 = 432 Hz.
 * Uses the same rules as the Tuning View (src/core/tuningStatus.ts):
 *  - audio clips that are pitched and labelled 440 Hz but not converted, or of unknown source tuning;
 *  - samplers and pitched sample pads whose source tuning is unknown (labelled 440 they are retuned automatically).
 * Built-in synths, unpitched clips/pads and MIDI need nothing. Muted tracks and unused instruments are skipped.
 */
export type TuningIssueKind = 'clip-440' | 'clip-unknown' | 'sampler-unknown' | 'pad-unknown';
export interface TuningIssue {
  key: string;
  kind: TuningIssueKind;
  trackId: string;
  trackName: string;
  /** clip id, or pad index as a string, or '' for a sampler */
  ref: string;
  name: string;
  /** recorded in the studio (performed against the 432 backing) rather than imported */
  recorded: boolean;
}

export function tuningIssues(p: Project): TuningIssue[] {
  const out: TuningIssue[] = [];
  const used = new Set(p.clips.map((c) => c.trackId));
  for (const t of p.tracks) {
    if (t.mute || !used.has(t.id)) continue;
    if (t.kind === 'audio') {
      for (const c of p.clips) {
        if (c.type !== 'audio' || c.trackId !== t.id) continue;
        const a = c as AudioClip;
        if (a.pitchClass === 'unpitched') continue;
        if (a.sourceTuning === '440' && !a.convert440) out.push({ key: `c:${a.id}`, kind: 'clip-440', trackId: t.id, trackName: t.name, ref: a.id, name: a.name, recorded: !!a.recorded });
        else if (a.sourceTuning === 'unknown') out.push({ key: `c:${a.id}`, kind: 'clip-unknown', trackId: t.id, trackName: t.name, ref: a.id, name: a.name, recorded: !!a.recorded });
      }
    } else if (t.kind === 'sampler' && t.sampler?.assetId && t.sampler.sourceTuning === 'unknown') {
      out.push({ key: `s:${t.id}`, kind: 'sampler-unknown', trackId: t.id, trackName: t.name, ref: '', name: t.sampler.sampleName, recorded: false });
    } else if (t.kind === 'drums') {
      t.drums!.pads.forEach((pad, i) => {
        if (pad.voice === 'sample' && pad.pitched && pad.assetId && pad.sourceTuning === 'unknown')
          out.push({ key: `p:${t.id}:${i}`, kind: 'pad-unknown', trackId: t.id, trackName: t.name, ref: String(i), name: pad.name, recorded: false });
      });
    }
  }
  return out;
}

export type TuningFix = '440' | '432' | 'unpitched';

/** The fix “Fix all” applies: imported audio of unknown tuning is assumed to be standard 440 Hz and converted;
 *  recordings made here were performed against the 432 backing, so they are marked 432. */
export function defaultFix(i: TuningIssue): TuningFix {
  if (i.kind === 'clip-440') return '440';
  return i.recorded ? '432' : '440';
}

/** Apply a fix to a draft project (call inside commit). */
export function applyTuningFix(d: Project, i: TuningIssue, fix: TuningFix) {
  if (i.kind === 'clip-440' || i.kind === 'clip-unknown') {
    const c = d.clips.find((x) => x.id === i.ref) as AudioClip | undefined;
    if (!c) return;
    if (fix === 'unpitched') { c.pitchClass = 'unpitched'; return; }
    c.sourceTuning = fix;
    c.convert440 = fix === '440';
    return;
  }
  const t = d.tracks.find((x) => x.id === i.trackId);
  if (!t) return;
  if (i.kind === 'sampler-unknown' && t.sampler) {
    if (fix !== 'unpitched') { t.sampler.sourceTuning = fix; t.sampler.rootConfirmed = true; }
    return;
  }
  const pad = t.drums?.pads[parseInt(i.ref)];
  if (!pad) return;
  if (fix === 'unpitched') pad.pitched = false;
  else pad.sourceTuning = fix;
}
