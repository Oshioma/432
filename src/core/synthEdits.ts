import { withSynthSound, type SynthFamily, type SynthSound } from './synthSounds';
import type { SynthParams, Track } from './types';

/**
 * Bass / Keys / Pad sounds keep your edits while you're on the project (like drum kits, core/kitEdits): picking
 * another sound stores the knob settings of the one you leave on the track; picking it again brings them back.
 * Reset sound goes back to the sound as it comes.
 */

export const editKey = (family: SynthFamily, key: string) => `${family}:${key}`;

const comparable = (s: SynthParams) => {
  const { role: _r, ...rest } = s;
  return JSON.stringify(rest, Object.keys(rest).sort());
};

/** The sound as it comes, set up for this track's family. */
export const freshSound = (snd: SynthSound, family: SynthFamily) => withSynthSound(snd.params, family, snd.key);

/** The track's synth differs from the sound it is on (`sound`: that sound, from the library or Custom). */
export const isSoundEdited = (s: SynthParams, sound: SynthSound | undefined, family: SynthFamily) =>
  !!sound && comparable(s) !== comparable(freshSound(sound, family));

/** Keep the current sound's settings (if edited) before it's replaced; forget them if back to the original. */
export function stashSoundEdits(t: Track, sound: SynthSound | undefined, family: SynthFamily) {
  if (!t.synth || !sound) return;
  const edits = { ...(t.synthEdits ?? {}) }, k = editKey(family, sound.key);
  if (isSoundEdited(t.synth, sound, family)) edits[k] = JSON.parse(JSON.stringify(t.synth)) as SynthParams;
  else delete edits[k];
  if (Object.keys(edits).length) t.synthEdits = edits; else delete t.synthEdits;
}

/** What picking `snd` puts in: your edited version of it, or the sound as it comes. */
export function soundParams(t: Track, snd: SynthSound, family: SynthFamily, original = false): SynthParams {
  const saved = !original ? t.synthEdits?.[editKey(family, snd.key)] : undefined;
  return saved ? { ...JSON.parse(JSON.stringify(saved)) as SynthParams, preset: snd.key, role: family } : freshSound(snd, family);
}

/** Forget the kept edits of one sound (it is in use again, or was reset). */
export function dropSoundEdits(t: Track, family: SynthFamily, key: string) {
  if (!t.synthEdits) return;
  delete t.synthEdits[editKey(family, key)];
  if (!Object.keys(t.synthEdits).length) delete t.synthEdits;
}
