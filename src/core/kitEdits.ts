import { DRUM_KITS } from './project';
import type { DrumPad, Track } from './types';

/**
 * A drum kit remembers your edits while you are on this project: switching to another kit stores this kit's pads
 * (sounds, tuning, levels, effects, samples) on the track, and choosing the kit again brings them back.
 * Reset kit goes back to the kit as it comes. Row mute / solo belong to the rows, not the kit.
 */

/** The kit the track is on (a track made before kits were recorded is on Electronic). */
export const kitNameOf = (t: Track) => t.drums?.kit?.name ?? 'Electronic';

const comparable = (p: DrumPad) => {
  const { id: _i, mute: _m, solo: _s, ...rest } = p;
  return JSON.stringify(rest, Object.keys(rest).sort());
};
const sameAs = (a: DrumPad[], b: DrumPad[]) => a.length === b.length && a.every((p, i) => comparable(p) === comparable(b[i]));

/** The kit's pads on this track differ from the kit as it comes. */
export function isKitEdited(t: Track): boolean {
  const make = DRUM_KITS[kitNameOf(t)];
  if (!make || !t.drums) return false;
  const fresh = make();
  return !sameAs(t.drums.pads.slice(0, fresh.length), fresh);
}

/** Keep the current kit's pads (if edited) before the kit is replaced; forget them if they're back to the original. */
export function stashKitEdits(t: Track) {
  const d = t.drums;
  const name = kitNameOf(t), make = DRUM_KITS[name];
  if (!d || !make) return; // sample packs: their pads are the pack
  const n = make().length;
  const edits = { ...(d.kitEdits ?? {}) };
  if (isKitEdited(t)) edits[name] = (JSON.parse(JSON.stringify(d.pads.slice(0, n))) as DrumPad[]).map((p) => { delete p.mute; delete p.solo; return p; });
  else delete edits[name];
  if (Object.keys(edits).length) d.kitEdits = edits; else delete d.kitEdits;
}

/** The pads to put in when switching to `name`: your saved edits of it, or the kit as it comes. */
export function kitPads(t: Track, name: string, original = false): DrumPad[] {
  const saved = !original ? t.drums?.kitEdits?.[name] : undefined;
  const pads = JSON.parse(JSON.stringify(saved ?? DRUM_KITS[name]())) as DrumPad[]; // (works on edit drafts too)
  // row mute / solo stay with the rows
  t.drums?.pads.slice(0, pads.length).forEach((p, i) => { if (p.mute) pads[i].mute = true; if (p.solo) pads[i].solo = true; });
  return pads;
}
