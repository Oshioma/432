/**
 * Effects-tab presets: starting points for the eight knobs, grouped the way DAW and groove-box preset browsers group
 * their channel effects (spaces, lo-fi and grit, filters, width and motion, dub, bass, drums, keys and pads, creative).
 * Written here from what those common presets do, not copied from any product, and named without brand names.
 *
 * Each value is a knob position 0..1, in the panel's order: Drive, Crush, Filter, Resonance / Chorus, Delay, Reverb,
 * Width. Filter is a low-pass: 0 is off, 0.3 ≈ 4.6 kHz, 0.5 ≈ 1.7 kHz, 0.7 ≈ 650 Hz, 0.85 ≈ 310 Hz.
 */
export interface FxValues { drive: number; crush: number; filter: number; reso: number; chorus: number; delay: number; reverb: number; width: number }
export interface EffectPreset { id: string; category: string; name: string; desc: string; values: FxValues }

type Row = [name: string, desc: string, drive: number, crush: number, filter: number, reso: number, chorus: number, delay: number, reverb: number, width: number];

const DEFS: [category: string, rows: Row[]][] = [
  ['Space', [
    ['Small Room', 'a little air, like playing in a bedroom', 0, 0, 0, 0, 0, 0, 0.18, 0.1],
    ['Studio Room', 'a dry, tight live room', 0, 0, 0, 0, 0, 0, 0.28, 0.15],
    ['Big Hall', 'concert hall: long and smooth', 0, 0, 0, 0, 0, 0, 0.6, 0.25],
    ['Cathedral', 'stone and height: a huge tail', 0, 0, 0.1, 0, 0, 0.1, 0.9, 0.35],
    ['Vocal Plate', 'bright plate reverb with a short echo', 0, 0, 0, 0, 0.1, 0.15, 0.4, 0.2],
    ['Slapback', 'one quick echo, rockabilly style', 0.1, 0, 0, 0, 0, 0.35, 0.1, 0],
    ['Ambient Wash', 'echoes melting into a big reverb', 0, 0, 0.15, 0, 0.25, 0.45, 0.8, 0.5],
    ['Dark Cave', 'a long, dim space', 0, 0, 0.45, 0, 0, 0.2, 0.75, 0.3],
    ['Echo Canyon', 'long repeats bouncing far away', 0, 0, 0.2, 0, 0, 0.7, 0.4, 0.4],
  ]],
  ['Lo-fi & Grit', [
    ['Tape Warmth', 'gentle saturation and a softened top', 0.25, 0, 0.12, 0, 0.1, 0, 0, 0],
    ['Cassette', 'wobbly, warm and a little dull', 0.2, 0.1, 0.3, 0, 0.35, 0, 0.1, 0],
    ['12-bit Sampler', 'the crunchy sampler sound of early hip hop', 0.15, 0.45, 0.2, 0, 0, 0, 0, 0],
    ['8-bit', 'game-console crunch', 0, 0.8, 0, 0, 0, 0, 0, 0],
    ['AM Radio', 'narrow, small and distant', 0.3, 0.25, 0.55, 0.2, 0, 0, 0, 0],
    ['Broken Speaker', 'torn and rattly', 0.7, 0.4, 0.45, 0.3, 0, 0, 0, 0],
    ['Overdrive', 'warm valve-amp push', 0.4, 0, 0.1, 0, 0, 0, 0.1, 0],
    ['Fuzz Box', 'thick square-edged fuzz', 0.85, 0.1, 0.2, 0.1, 0, 0, 0, 0],
    ['Total Destruction', 'everything turned up too far', 1, 0.7, 0.3, 0.5, 0, 0.2, 0.2, 0],
  ]],
  ['Filter', [
    ['Soft Low-pass', 'just takes the edge off', 0, 0, 0.3, 0, 0, 0, 0, 0],
    ['Muffled', 'heard through a wall', 0, 0, 0.7, 0, 0, 0, 0.1, 0],
    ['Next Room', 'the party is in the other room', 0, 0, 0.75, 0, 0, 0, 0.3, 0],
    ['Club Outside', 'standing in the queue outside the club', 0, 0, 0.8, 0.15, 0, 0, 0.2, 0],
    ['Underwater', 'deep, dull and wobbling', 0, 0, 0.85, 0.3, 0.45, 0, 0.3, 0],
    ['Resonant Peak', 'a singing peak where the filter cuts', 0, 0, 0.45, 0.7, 0, 0, 0, 0],
    ['Acid Squelch', 'squelchy, resonant and a bit driven', 0.3, 0, 0.6, 0.85, 0, 0, 0, 0],
    ['Wah Hold', 'a wah pedal parked half-way', 0.1, 0, 0.5, 0.6, 0, 0, 0, 0],
  ]],
  ['Width & Motion', [
    ['Wide Stereo', 'opens the sound out to the sides', 0, 0, 0, 0, 0, 0, 0, 0.7],
    ['Super Wide', 'as wide as it gets', 0, 0, 0, 0, 0.25, 0, 0.1, 1],
    ['Lush Chorus', 'two swaying copies, rich and thick', 0, 0, 0, 0, 0.6, 0, 0.15, 0.4],
    ['80s Chorus', 'the shimmering chorus on every 80s synth and guitar', 0, 0, 0.1, 0, 0.75, 0.1, 0.2, 0.3],
    ['Doubler', 'sounds like it was played twice', 0, 0, 0, 0, 0.2, 0, 0, 0.75],
    ['Ensemble', 'a section instead of a soloist', 0, 0, 0.1, 0, 0.5, 0, 0.3, 0.6],
    ['Seasick', 'heavy wobble, deliberately out of tune', 0, 0, 0.15, 0, 1, 0, 0.2, 0.2],
    ['Dimension', 'subtle depth and space without obvious effect', 0, 0, 0, 0, 0.3, 0.05, 0.12, 0.45],
  ]],
  ['Dub & Echo', [
    ['Dub Echo', 'dark tape echoes that keep coming back', 0.15, 0, 0.3, 0.1, 0, 0.65, 0.3, 0.2],
    ['Spring Dub', 'springy reverb and echo, for snares and skanks', 0.1, 0, 0.2, 0, 0, 0.45, 0.6, 0.15],
    ['Steppers Space', 'wide echo for militant steppers', 0, 0, 0.25, 0, 0, 0.5, 0.4, 0.5],
    ['Melodica Echo', 'reedy, a little dirty, with long echoes', 0.2, 0, 0.15, 0, 0.15, 0.55, 0.35, 0.2],
    ['Skank Chop', 'tight, filtered off-beat with a short echo', 0.1, 0, 0.35, 0.2, 0, 0.3, 0.15, 0.3],
    ['Snare Splash', 'a snare hit thrown into the echo chamber', 0.15, 0, 0.1, 0, 0, 0.6, 0.75, 0.3],
    ['Endless Echo', 'echoes that almost never stop', 0, 0, 0.3, 0, 0, 1, 0.3, 0.3],
    ['Siren Space', 'wide, echoing and far away', 0.1, 0, 0.2, 0.3, 0.2, 0.7, 0.6, 0.6],
  ]],
  ['Bass', [
    ['Warm Bass', 'round and full, a touch of drive', 0.25, 0, 0.3, 0, 0, 0, 0, 0],
    ['Sub Focus', 'just the low end, dead centre', 0, 0, 0.55, 0, 0, 0, 0, 0],
    ['Growl Bass', 'snarling mid-range drive', 0.6, 0, 0.4, 0.45, 0, 0, 0, 0],
    ['Fuzz Bass', 'big fuzzy bass for rock and dub', 0.8, 0.05, 0.3, 0.1, 0, 0, 0, 0],
    ['Acid Bass', 'resonant, squelchy line', 0.35, 0, 0.55, 0.85, 0, 0, 0, 0],
    ['Wide Reese', 'thick, moving, wide drum-and-bass bass', 0.3, 0, 0.25, 0.1, 0.5, 0, 0, 0.35],
    ['Dirty 808', 'saturated 808 that cuts through on small speakers', 0.5, 0.2, 0, 0, 0, 0, 0, 0],
  ]],
  ['Drums', [
    ['Punchy Drums', 'a little drive and room for impact', 0.2, 0, 0, 0, 0, 0, 0.1, 0.1],
    ['Drum Glue', 'gentle saturation holding the kit together', 0.15, 0, 0.05, 0, 0, 0, 0.08, 0.2],
    ['Room Drums', 'the kit in a live room', 0.1, 0, 0, 0, 0, 0, 0.35, 0.3],
    ['Crushed Drums', 'smashed and crunchy', 0.45, 0.55, 0, 0, 0, 0, 0, 0],
    ['Lo-fi Drums', 'dusty, dull sampler drums', 0.15, 0.4, 0.35, 0, 0, 0, 0.05, 0],
    ['Big Verb Drums', '80s gated-size reverb', 0.15, 0, 0, 0, 0, 0, 0.7, 0.4],
    ['Trashy Drums', 'distorted and rough', 0.8, 0.3, 0.1, 0.2, 0, 0, 0.1, 0],
    ['Filtered Drums', 'the low-pass build before a drop', 0, 0, 0.65, 0.3, 0, 0, 0.1, 0],
  ]],
  ['Keys & Pads', [
    ['Stage Piano', 'a bit of room and width', 0, 0, 0, 0, 0, 0, 0.25, 0.2],
    ['Vintage EP', 'warm electric piano with chorus', 0.15, 0, 0.15, 0, 0.5, 0, 0.2, 0.3],
    ['Dreamy Keys', 'soft echoes and a big reverb', 0, 0, 0.1, 0, 0.35, 0.25, 0.55, 0.4],
    ['Lo-fi Keys', 'wobbly, dusty keys for chill beats', 0.1, 0.3, 0.4, 0, 0.35, 0, 0.2, 0],
    ['Warm Pad', 'dark, soft and wide', 0, 0, 0.35, 0, 0.3, 0, 0.4, 0.5],
    ['Glass Pad', 'bright, wide and shimmering', 0, 0, 0, 0, 0.2, 0.15, 0.6, 0.7],
    ['Ethereal', 'huge, floating and far away', 0, 0, 0.15, 0, 0.5, 0.35, 0.85, 0.6],
    ['Bell Space', 'bells ringing out into a hall', 0, 0, 0, 0, 0, 0.3, 0.6, 0.35],
  ]],
  ['Creative', [
    ['Robot Voice', 'crushed and resonant: metallic and synthetic', 0.2, 0.8, 0.3, 0.5, 0, 0, 0, 0],
    ['Radio Ghost', 'a distant broadcast drifting in and out', 0.3, 0.3, 0.6, 0.25, 0.6, 0.3, 0.4, 0],
    ['Alien Signal', 'resonant, wobbling and echoing', 0.2, 0.5, 0.5, 0.8, 0.7, 0.5, 0.3, 0.6],
    ['Haunted', 'detuned and lost in a dark hall', 0, 0, 0.5, 0, 0.8, 0.3, 0.9, 0.5],
    ['Toy Box', 'small, crunchy and cute', 0.1, 0.5, 0.2, 0.2, 0.3, 0.1, 0.1, 0],
    ['Dream Sequence', 'blurred and floating, like a flashback', 0, 0, 0.3, 0, 0.6, 0.5, 0.8, 0.7],
    ['Old Film', 'scratchy, narrow and warm', 0.3, 0.35, 0.5, 0.1, 0.4, 0, 0.15, 0],
    ['Black Hole', 'everything sucked into the void', 0.4, 0.2, 0.75, 0.6, 0.4, 0.8, 1, 0.8],
  ]],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const EFFECT_PRESETS: EffectPreset[] = DEFS.flatMap(([category, rows]) => rows.map(([name, desc, drive, crush, filter, reso, chorus, delay, reverb, width]) => ({
  id: slug(name), category, name, desc, values: { drive, crush, filter, reso, chorus, delay, reverb, width },
})));
export const EFFECT_PRESET_CATEGORIES = DEFS.map(([c]) => c);

/** The preset the knobs are on right now, if any. */
export function matchEffectPreset(v: FxValues): EffectPreset | undefined {
  const k = Object.keys(v) as (keyof FxValues)[];
  return EFFECT_PRESETS.find((p) => k.every((key) => Math.abs(p.values[key] - v[key]) < 0.002));
}
