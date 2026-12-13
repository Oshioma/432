import { DRUM_KITS } from './project';
import type { DrumPad, Track } from './types';

/**
 * A drum kit remembers your edits while you are on this project: switching to another kit stores this kit's pads
 * (sounds, tuning, levels, effects, samples) on the track, and choosing the kit again brings them back.
 * Reset kit goes back to the kit as it comes. Row mute / solo belong to the rows, not the kit.
 *
 * A kit is named by a ref: a built-in kit's name, or `my:<id>` for one of your saved kits (store/library).
 */

/** Your saved kits' pads, by id (set by store/library so this module stays free of storage). */
let userKitPads: (id: string) => DrumPad[] | null = () => null;
export function setUserKitSource(fn: (id: string) => DrumPad[] | null) { userKitPads = fn; }

/** The ref of the kit the track is on (a track made before kits were recorded is on Electronic). */
export const kitRefOf = (t: Track) => t.drums?.kit?.libraryId ? `my:${t.drums.kit.libraryId}` : t.drums?.kit?.name ?? 'Electronic';
/** @deprecated name kept for callers: the ref of the kit */
export const kitNameOf = kitRefOf;

/** The kit as it comes (null: unknown, e.g. a sample pack or a deleted kit of yours). */
export function freshKit(ref: string): DrumPad[] | null {
  if (ref.startsWith('my:')) { const p = userKitPads(ref.slice(3)); return p ? JSON.parse(JSON.stringify(p)) as DrumPad[] : null; }
  return DRUM_KITS[ref]?.() ?? null;
}

const comparable = (p: DrumPad) => {
  const { id: _i, mute: _m, solo: _s, ...rest } = p;
  return JSON.stringify(rest, Object.keys(rest).sort());
};
// a pad saved before choke groups existed has no `choke` at all: it isn't an edit (choosing None stores 0)
const sameAs = (a: DrumPad[], b: DrumPad[]) => a.length === b.length && a.every((p, i) =>
  comparable(!('choke' in p) && b[i].choke != null ? { ...p, choke: b[i].choke } : p) === comparable(b[i]));

/** The kit's pads on this track differ from the kit as it comes. */
export function isKitEdited(t: Track): boolean {
  const fresh = freshKit(kitRefOf(t));
  if (!fresh || !t.drums) return false;
  return !sameAs(t.drums.pads.slice(0, fresh.length), fresh);
}

/** Keep the current kit's pads (if edited) before the kit is replaced; forget them if they're back to the original. */
export function stashKitEdits(t: Track) {
  const d = t.drums;
  const ref = kitRefOf(t), fresh = freshKit(ref);
  if (!d || !fresh) return; // sample packs: their pads are the pack
  const edits = { ...(d.kitEdits ?? {}) };
  if (isKitEdited(t)) edits[ref] = (JSON.parse(JSON.stringify(d.pads.slice(0, fresh.length))) as DrumPad[]).map((p) => { delete p.mute; delete p.solo; return p; });
  else delete edits[ref];
  if (Object.keys(edits).length) d.kitEdits = edits; else delete d.kitEdits;
}

/** The pads to put in when switching to `ref`: your kept edits of it, or the kit as it comes. */
export function kitPads(t: Track, ref: string, original = false): DrumPad[] | null {
  const saved = !original ? t.drums?.kitEdits?.[ref] : undefined;
  const pads = saved ? JSON.parse(JSON.stringify(saved)) as DrumPad[] : freshKit(ref); // (works on edit drafts too)
  if (!pads) return null;
  // row mute / solo stay with the rows
  t.drums?.pads.slice(0, pads.length).forEach((p, i) => { if (p.mute) pads[i].mute = true; if (p.solo) pads[i].solo = true; });
  return pads;
}

export function dropKitEdits(t: Track, ref: string) {
  if (!t.drums?.kitEdits) return;
  delete t.drums.kitEdits[ref];
  if (!Object.keys(t.drums.kitEdits).length) delete t.drums.kitEdits;
}
