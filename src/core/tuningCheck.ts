import type { AudioClip, DrumPad, Project } from './types';
import { ALWAYS_PITCHED, DESIGNED_HZ, kitTuning, snapPadTo432 } from './drumPitch';

/**
 * Pre-export tuning check: every sound in the song that is not confirmed to play at A4 = 432 Hz.
 * Uses the same rules as the Tuning View (src/core/tuningStatus.ts):
 *  - audio clips that are pitched and labelled 440 Hz but not converted, or of unknown source tuning;
 *  - samplers and pitched sample pads whose source tuning is unknown (labelled 440 they are retuned automatically);
 *  - drum pads with a definite note that is off the 432 grid (the kit's “All beats at 432” rule, kitTuning()).
 * Built-in synths, unpitched clips/pads and MIDI need nothing. Muted tracks and unused instruments are skipped.
 */
export type TuningIssueKind = 'clip-440' | 'clip-unknown' | 'sampler-unknown' | 'pad-unknown' | 'pad-offgrid';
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
      for (const i of kitTuning(t.drums!.pads).offGrid)
        out.push({ key: `g:${t.id}:${i}`, kind: 'pad-offgrid', trackId: t.id, trackName: t.name, ref: String(i), name: t.drums!.pads[i].name, recorded: false });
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
  if (i.kind === 'pad-offgrid') { snapPadTo432(pad as DrumPad); return; }
  if (fix === 'unpitched') pad.pitched = false;
  else pad.sourceTuning = fix;
}

/** Does a drum pad have a musical note (so tuning applies to it)? */
function padHasNote(pad: DrumPad): boolean {
  if (pad.voice === 'sample') return pad.pitched && !!pad.assetId;
  return pad.pitched || ALWAYS_PITCHED.includes(pad.voice) || DESIGNED_HZ[pad.voice] != null;
}

/**
 * The whole-song 432 state shown on the top-bar badge — the same rule as the export check, so a green badge and an
 * export that goes straight through always agree.
 *  - 'ok':    there are pitched sounds and every one is on the A4 = 432 Hz grid / confirmed;
 *  - 'check': `issues` lists what is not confirmed;
 *  - 'empty': nothing in the song has a musical note yet (only unpitched sounds, or no clips).
 * Labels are trusted, not measured: audio marked 432 counts as 432.
 */
export function songTuning(p: Project): { state: 'ok' | 'check' | 'empty'; issues: TuningIssue[] } {
  const issues = tuningIssues(p);
  if (issues.length) return { state: 'check', issues };
  const used = new Set(p.clips.map((c) => c.trackId));
  const pitched = p.tracks.some((t) => {
    if (t.mute || !used.has(t.id)) return false;
    if (t.kind === 'synth') return true;
    if (t.kind === 'sampler') return !!t.sampler?.assetId;
    if (t.kind === 'drums') return t.drums!.pads.some(padHasNote);
    return p.clips.some((c) => c.type === 'audio' && c.trackId === t.id && (c as AudioClip).pitchClass !== 'unpitched');
  });
  return { state: pitched ? 'ok' : 'empty', issues };
}
