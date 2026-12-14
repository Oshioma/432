import type { DrumPad, PadFx, PadFxType } from './types';
import { newFx, withPreset } from './padFx';
import { familyOf, type SoundFamily } from './padSounds';

/**
 * Drum “looks”: one-click effect chains at the end of each step row (Drums page). Clicking one swaps that drum's
 * effects for the look; clicking it again puts back what the drum had before. Each look is built from the effect
 * presets (core/padFx), so it opens in the FX panel like any other effects and can be tweaked from there.
 */
export interface DrumLook { name: string; desc: string; chain: [PadFxType, string][] }

const L = (name: string, desc: string, ...chain: [PadFxType, string][]): DrumLook => ({ name, desc, chain });

const KICK: DrumLook[] = [
  L('Punch', 'snappier attack, held together', ['punch', 'Snap'], ['compress', 'Keep the Attack']),
  L('Boom', 'longer, rounder low end', ['punch', 'Boom'], ['drive', 'Warm Tape']),
  L('Grit', 'driven hard and squashed', ['drive', 'Fuzz'], ['compress', 'Squash']),
  L('Tight', 'short and dry, the click tucked in', ['punch', 'Tight'], ['tone', 'Dull']),
  L('Sub', 'an octave of sub underneath, on its 432 note', ['octave', 'Sub'], ['punch', 'Fat']),
  L('Lo-fi', 'dusty sampler kick', ['crush', 'Dusty'], ['vinyl', 'Dusty Record']),
  L('Room', 'a small room around it', ['punch', 'Fat'], ['space', 'Small Room']),
];
const SNARE: DrumLook[] = [
  L('Crack', 'sharper hit with a little tape drive', ['punch', 'Snap'], ['drive', 'Warm Tape']),
  L('Plate', 'the classic plate reverb', ['space', 'Plate']),
  L('Big Room', 'squashed into a big hall', ['compress', 'Squash'], ['space', 'Hall']),
  L('Gated', '80s gated reverb', ['space', 'Huge'], ['chop', 'Gate']),
  L('Lo-fi', 'crunchy and dull', ['crush', 'Dusty'], ['tone', 'Dull']),
  L('Dub', 'echoes off into a room', ['space', 'Small Room'], ['echo', 'Dub']),
];
const CLAP: DrumLook[] = [
  L('Wide', 'spread out with chorus and a room', ['motion', 'Chorus'], ['space', 'Small Room']),
  L('Plate', 'plate reverb', ['space', 'Plate']),
  L('Slap', 'a quick slapback echo', ['echo', 'Slap']),
  L('Big Room', 'squashed into a big hall', ['compress', 'Squash'], ['space', 'Hall']),
  L('Lo-fi', 'crunchy and dull', ['crush', 'Crunchy'], ['tone', 'Dull']),
];
const HAT: DrumLook[] = [
  L('Thin', 'high-passed: no low thud or mud', ['tone', 'Thin']),
  L('Crisp', 'tighter and brighter', ['punch', 'Tight'], ['tone', 'Thin']),
  L('Wide', 'swings left and right', ['chop', 'Auto-Pan']),
  L('Lo-fi', 'crunchy, old-record hats', ['crush', 'Crunchy'], ['vinyl', 'Clean Vinyl']),
  L('Dub', 'tape echo', ['echo', 'Tape']),
];
const OTHER: DrumLook[] = [
  L('Room', 'a small room around it', ['space', 'Small Room']),
  L('Punch', 'snappier attack', ['punch', 'Snap']),
  L('Lo-fi', 'dusty sampler sound', ['crush', 'Dusty'], ['vinyl', 'Dusty Record']),
  L('Dub', 'echoes off into a room', ['space', 'Small Room'], ['echo', 'Dub']),
  L('Wide', 'swings left and right', ['chop', 'Auto-Pan']),
];
const BASS808: DrumLook[] = [
  L('Boom', 'longer, rounder low end', ['punch', 'Boom'], ['drive', 'Warm Tape']),
  L('Grit', 'driven hard and squashed', ['drive', 'Fuzz'], ['compress', 'Squash']),
  L('Sub', 'an octave of sub underneath, on its 432 note', ['octave', 'Sub']),
  L('Slide', 'drops in pitch as it rings', ['drop', 'Slow Sag']),
  L('Lo-fi', 'dusty sampler sound', ['crush', 'Dusty'], ['vinyl', 'Dusty Record']),
];
const BY_FAMILY: Partial<Record<SoundFamily, DrumLook[]>> = {
  kick: KICK, snare: SNARE, clap: CLAP, hat: HAT, openhat: HAT, bass808: BASS808, tom: OTHER, shaker: OTHER,
};

export function looksFor(pad: DrumPad): DrumLook[] {
  const f = familyOf(pad);
  return (f && BY_FAMILY[f]) || OTHER;
}

/** The effects a look puts on this drum (tuned effects on the drum's note). */
export function lookChain(look: DrumLook, pad: DrumPad): PadFx[] {
  return look.chain.map(([type, preset]) => withPreset(newFx(type, pad.rootNote), preset));
}

const same = (a: PadFx[] | undefined, b: PadFx[]) => JSON.stringify(a ?? []) === JSON.stringify(b);

/** The look this drum has on now — only while its effects are still exactly the look's (an edit makes it yours). */
export function activeLook(pad: DrumPad): string | null {
  const looks = looksFor(pad);
  if (pad.look) {
    const look = looks.find((l) => l.name === pad.look);
    if (look && same(pad.fx, lookChain(look, pad))) return look.name;
  }
  // a kit that comes with exactly a look's effects (Glued Mix: Plate on the snare, Thin hats) shows it as on
  return (pad.fx?.length ?? 0) > 0 ? looks.find((l) => same(pad.fx, lookChain(l, pad)))?.name ?? null : null;
}

/** Swap in a look, or take it off again (back to the effects the drum had before). Mutates the pad. */
export function toggleLook(pad: DrumPad, name: string) {
  const look = looksFor(pad).find((l) => l.name === name);
  if (!look) return;
  const on = activeLook(pad);
  if (on === name) {
    pad.fx = pad.fxBefore ?? [];
    delete pad.look; delete pad.fxBefore;
    return;
  }
  if (!on) pad.fxBefore = JSON.parse(JSON.stringify(pad.fx ?? []));
  pad.fx = lookChain(look, pad);
  pad.look = name;
}
