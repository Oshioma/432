import type { BellModes, SynthParams, Track } from './types';
import { SYNTH_PRESETS } from './project';
import { RECORDED_KEYS } from './recordedKeys';

/**
 * Sound libraries for synth tracks (Bass, Keys, Pads), browsed like the drum pads: category chips, 9 sounds each,
 * click to preview, double-click to keep, plus 9 Custom slots that sync to the account.
 * Every sound is a set of synth parameters — notes still come from the clip and stay on the A4 = 432 Hz grid.
 * Names are original (no brands) and never shared with another instrument, drum sounds included.
 */
export type SynthFamily = 'synthbass' | 'keys' | 'synthpad' | 'bells';
export const SYNTH_FAMILIES: SynthFamily[] = ['synthbass', 'keys', 'synthpad', 'bells'];

export interface SynthSound { key: string; name: string; desc: string; params: SynthParams }
type Cat = { name: string; sounds: SynthSound[] };
type O = Partial<SynthParams>;

const mk = (base: SynthParams) => (name: string, desc: string, o: O = {}): SynthSound =>
  ({ key: name, name, desc, params: { ...base, ...o, preset: name } });
/** the presets from before the browser: same name, same sound */
const orig = (name: string, desc: string): SynthSound => ({ key: name, name, desc, params: { ...SYNTH_PRESETS[name] } });

const B = mk(SYNTH_PRESETS['Deep Bass']);
const K = mk(SYNTH_PRESETS['Soft Keys']);
const P = mk(SYNTH_PRESETS['Warm Pad']);
const EP = { fm: { ratio: 1, index: 1.6, sustainIndex: 0.25, decay: 0.9 } };
const ORGAN: O = { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.5, sub: 0.3, attack: 0.004, decay: 0.1, sustain: 1, release: 0.06, cutoff: 6000, resonance: 0.5, filterEnv: 0 };

const BASS: [string, SynthSound[]][] = [
  ['Sub Bass', [
    orig('Round Sub', 'the original round sub'), B('Pure Sub', 'clean sine sub', { wave: 'sine', wave2: 'none', mix2: 0, sub: 0, cutoff: 600, filterEnv: 0, sustain: 1, gain: 0.7 }),
    B('Floor Shaker', 'sine sub with a little grit', { wave: 'sine', wave2: 'triangle', mix2: 0.4, sub: 0.3, cutoff: 900, filterEnv: 200 }),
    B('Low Hum', 'soft triangle sub', { wave: 'triangle', wave2: 'none', sub: 0.5, cutoff: 500, filterEnv: 100, sustain: 0.9 }),
    B('Deep Pulse', 'short sub notes', { wave: 'sine', wave2: 'none', sub: 0.4, decay: 0.2, sustain: 0.3, cutoff: 600, filterEnv: 0 }),
    B('Long Sub', 'long, held sub', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.1, sub: 0.2, sustain: 1, release: 0.4, cutoff: 700, filterEnv: 0 }),
    B('Subterranean', 'sub with octave growl', { wave: 'sine', wave2: 'sawtooth', octave2: 1, mix2: 0.15, sub: 0.4, cutoff: 500, filterEnv: 300 }),
    B('Soft Sub', 'slow-attack sub', { wave: 'sine', wave2: 'none', sub: 0.3, attack: 0.04, sustain: 1, cutoff: 600, filterEnv: 0 }),
    B('Sub Square', 'hollow square sub', { wave: 'square', wave2: 'sine', mix2: 0.5, sub: 0.5, cutoff: 350, resonance: 1, filterEnv: 100 }),
  ]],
  ['Analog Bass', [
    orig('Deep Bass', 'the original deep bass'), orig('Solid Bass', 'the original solid bass'),
    B('Warm Saw', 'warm filtered saw', { cutoff: 600, resonance: 2, filterEnv: 600 }),
    B('Fat Bottom', 'two detuned saws', { wave2: 'sawtooth', detune2: 12, mix2: 0.5, cutoff: 500 }),
    B('Rubber', 'bouncy filter bass', { resonance: 8, filterEnv: 1800, decay: 0.2, sustain: 0.4 }),
    B('Square Root', 'square-wave bass', { wave: 'square', wave2: 'square', detune2: 6, cutoff: 700 }),
    B('Ladder Bass', 'thick ladder-filter bass', { resonance: 5, cutoff: 350, filterEnv: 1400, sub: 0.7 }),
    B('Velour', 'soft rounded bass', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.25, cutoff: 800, resonance: 1, filterEnv: 400 }),
    B('Brassy Bass', 'bright, open bass', { cutoff: 1200, filterEnv: 2500, resonance: 3 }),
  ]],
  ['Pluck & Pick', [
    orig('Pluck Bass', 'the original pluck bass'), B('Picked', 'plectrum-style attack', { decay: 0.3, sustain: 0.3, filterEnv: 2400, cutoff: 500 }),
    B('Thumb', 'soft thumb pluck', { wave: 'triangle', wave2: 'sine', decay: 0.35, sustain: 0.2, cutoff: 900, filterEnv: 800 }),
    B('Short Pluck', 'very short', { decay: 0.12, sustain: 0, release: 0.05, filterEnv: 3000 }),
    B('Muted String', 'palm-muted pluck', { wave: 'triangle', decay: 0.15, sustain: 0.1, cutoff: 600, filterEnv: 900 }),
    B('Upright', 'woody upright-style', { wave: 'triangle', wave2: 'sine', octave2: 1, mix2: 0.2, decay: 0.5, sustain: 0.15, cutoff: 1200, filterEnv: 600, resonance: 0.8 }),
    B('Harp Low', 'ringing low pluck', { wave: 'sine', wave2: 'triangle', octave2: 1, decay: 0.8, sustain: 0, release: 0.3, cutoff: 2000, filterEnv: 500 }),
    B('Snappy', 'snappy resonant pluck', { resonance: 9, decay: 0.15, sustain: 0.1, filterEnv: 3500 }),
    B('Bubble', 'round blip pluck', { wave: 'sine', wave2: 'square', mix2: 0.3, decay: 0.18, sustain: 0.1, filterEnv: 1500, resonance: 4 }),
  ]],
  ['Acid Line', [
    B('Squelch', 'resonant acid line', { wave: 'sawtooth', wave2: 'none', sub: 0, resonance: 12, cutoff: 300, filterEnv: 2500, decay: 0.2, sustain: 0.2 }),
    B('Acid Square', 'square acid', { wave: 'square', wave2: 'none', sub: 0, resonance: 12, cutoff: 350, filterEnv: 2200, decay: 0.18, sustain: 0.2 }),
    B('Rubber Acid', 'bouncy, wet acid', { wave2: 'none', sub: 0.2, resonance: 14, cutoff: 250, filterEnv: 3000, decay: 0.25, sustain: 0.15 }),
    B('Night Acid', 'darker acid', { wave2: 'none', sub: 0.3, resonance: 10, cutoff: 200, filterEnv: 1500, decay: 0.3 }),
    B('Scream', 'bright, screaming acid', { wave2: 'none', sub: 0, resonance: 15, cutoff: 600, filterEnv: 4000, decay: 0.15 }),
    B('Acid Dot', 'short acid blips', { wave2: 'none', sub: 0, resonance: 11, cutoff: 300, filterEnv: 2800, decay: 0.08, sustain: 0, release: 0.04 }),
    B('Liquid Acid', 'smooth acid', { wave2: 'sawtooth', detune2: 5, mix2: 0.3, sub: 0.2, resonance: 9, cutoff: 400, filterEnv: 1800, decay: 0.35 }),
    B('Warehouse Line', 'driving acid bass', { wave2: 'square', mix2: 0.3, resonance: 10, cutoff: 350, filterEnv: 2000, decay: 0.2, sub: 0.4 }),
    B('Sweet Acid', 'mellow acid', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.4, resonance: 10, cutoff: 400, filterEnv: 1500 }),
  ]],
  ['Funk Bass', [
    B('Slap', 'bright slap attack', { wave: 'square', wave2: 'sawtooth', decay: 0.2, sustain: 0.3, cutoff: 900, filterEnv: 3500, resonance: 3 }),
    B('Pop', 'popped string', { wave: 'sawtooth', decay: 0.15, sustain: 0.2, cutoff: 1100, filterEnv: 3000 }),
    B('Fingerstyle', 'warm finger funk', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.3, decay: 0.3, sustain: 0.4, cutoff: 900, filterEnv: 900 }),
    B('Envelope Funk', 'auto-wah funk', { resonance: 7, cutoff: 400, filterEnv: 2600, decay: 0.3, sustain: 0.5 }),
    B('Boogie Line', 'disco boogie bass', { wave2: 'square', mix2: 0.4, cutoff: 800, filterEnv: 1500, decay: 0.2, sustain: 0.5 }),
    B('Synth Funk', 'synth-funk bass', { wave: 'square', wave2: 'square', detune2: 8, cutoff: 600, filterEnv: 2000, resonance: 4 }),
    B('Rubber Band', 'squishy funk', { wave: 'sine', wave2: 'square', mix2: 0.5, resonance: 6, filterEnv: 1500, decay: 0.2 }),
    B('Strut', 'tight, punchy funk', { decay: 0.12, sustain: 0.5, cutoff: 700, filterEnv: 2500, resonance: 3 }),
    B('Cosmic Funk', 'wide, detuned funk', { wave2: 'sawtooth', detune2: 18, mix2: 0.5, cutoff: 700, filterEnv: 1800 }),
  ]],
  ['Growl', [
    B('Growler', 'gritty saw growl', { wave2: 'sawtooth', detune2: 25, mix2: 0.6, resonance: 6, cutoff: 500, filterEnv: 1200 }),
    B('Snarl', 'nasal growl', { wave: 'square', wave2: 'sawtooth', detune2: 20, mix2: 0.5, resonance: 9, cutoff: 700 }),
    B('Reese', 'detuned rolling bass', { wave2: 'sawtooth', detune2: 30, mix2: 0.5, sub: 0.5, cutoff: 800, filterEnv: 200, sustain: 1 }),
    B('Gnash', 'bright detuned growl', { wave2: 'square', detune2: 35, mix2: 0.6, cutoff: 1400, resonance: 4 }),
    B('Monster', 'huge and dark', { wave2: 'sawtooth', detune2: 40, octave2: -1, mix2: 0.5, sub: 0.8, cutoff: 400 }),
    B('Bark', 'short growl', { wave2: 'sawtooth', detune2: 22, decay: 0.12, sustain: 0.3, resonance: 8, filterEnv: 2500 }),
    B('Tearout', 'aggressive, open', { wave: 'square', wave2: 'square', detune2: 45, mix2: 0.5, cutoff: 1800, resonance: 6 }),
    B('Hollow Growl', 'hollow square growl', { wave: 'square', wave2: 'square', detune2: 15, octave2: 1, mix2: 0.3, resonance: 7, cutoff: 600 }),
    B('Grind', 'slow grinding growl', { wave2: 'sawtooth', detune2: 28, attack: 0.03, sustain: 1, resonance: 5, cutoff: 500 }),
  ]],
  ['FM Bass', [
    B('FM Punch', 'punchy FM bass', { wave: 'sine', wave2: 'none', sub: 0.3, cutoff: 3000, filterEnv: 0, fm: { ratio: 1, index: 3, sustainIndex: 0.5, decay: 0.15 } }),
    B('FM Wood', 'woody FM bass', { wave: 'sine', wave2: 'none', sub: 0.2, cutoff: 3000, filterEnv: 0, fm: { ratio: 2, index: 2, sustainIndex: 0.2, decay: 0.2 } }),
    B('FM Metal', 'metallic FM bass', { wave: 'sine', wave2: 'none', sub: 0.4, cutoff: 4000, filterEnv: 0, fm: { ratio: 3, index: 2.5, sustainIndex: 0.6, decay: 0.3 } }),
    B('FM Rubber', 'bouncy FM', { wave: 'sine', wave2: 'none', sub: 0.3, cutoff: 3000, filterEnv: 0, decay: 0.2, sustain: 0.3, fm: { ratio: 1, index: 4, sustainIndex: 0.2, decay: 0.1 } }),
    B('FM Soft', 'gentle FM bass', { wave: 'sine', wave2: 'none', sub: 0.3, cutoff: 2000, filterEnv: 0, fm: { ratio: 1, index: 1.2, sustainIndex: 0.4, decay: 0.3 } }),
    B('FM Slap', 'slappy FM', { wave: 'sine', wave2: 'none', sub: 0.2, cutoff: 5000, filterEnv: 0, decay: 0.15, sustain: 0.3, fm: { ratio: 1, index: 6, sustainIndex: 0.3, decay: 0.05 } }),
    B('FM Glass Low', 'glassy low FM', { wave: 'sine', wave2: 'none', sub: 0.2, cutoff: 6000, filterEnv: 0, fm: { ratio: 4, index: 1.5, sustainIndex: 0.2, decay: 0.4 } }),
    B('FM Growl', 'gritty FM', { wave: 'sine', wave2: 'sawtooth', mix2: 0.2, sub: 0.3, cutoff: 2500, filterEnv: 0, fm: { ratio: 0.5, index: 3, sustainIndex: 1.5, decay: 0.5 } }),
    B('FM Bell Bass', 'bell-topped bass', { wave: 'sine', wave2: 'none', sub: 0.4, cutoff: 6000, filterEnv: 0, fm: { ratio: 3.5, index: 2, sustainIndex: 0.1, decay: 0.3 } }),
  ]],
  ['House Bass', [
    B('Organ Bass', 'classic house organ bass', { ...ORGAN, octave2: 1, mix2: 0.4, sub: 0.5, decay: 0.2, sustain: 0.6, cutoff: 3000, gain: 0.5 }),
    B('Deep Groove', 'deep house bass', { wave: 'sine', wave2: 'sawtooth', mix2: 0.2, sub: 0.5, cutoff: 500, filterEnv: 600 }),
    B('Garage Wobble', 'garage-style bass', { wave: 'square', wave2: 'sine', mix2: 0.5, resonance: 5, cutoff: 500, filterEnv: 1200 }),
    B('Jackin Line', 'short and punchy', { decay: 0.12, sustain: 0.3, cutoff: 600, filterEnv: 1800 }),
    B('Chord Bass', 'fifth-stacked bass', { wave2: 'sawtooth', detune2: 700, mix2: 0.3, cutoff: 700 }),
    B('Soulful Low', 'warm soulful bass', { wave: 'triangle', wave2: 'sine', mix2: 0.4, sub: 0.4, cutoff: 900, filterEnv: 300 }),
    B('Tech Low', 'tight tech-house bass', { wave2: 'none', sub: 0.5, decay: 0.15, sustain: 0.2, cutoff: 400, filterEnv: 1200, resonance: 3 }),
    B('Disco Octave', 'octave disco bass', { wave2: 'sawtooth', octave2: 1, mix2: 0.4, cutoff: 900, filterEnv: 1400 }),
    B('Nu Groove', 'rounded groove bass', { wave: 'sine', wave2: 'square', mix2: 0.35, sub: 0.3, cutoff: 700, filterEnv: 800, resonance: 2 }),
  ]],
  ['Retro', [
    B('Chip Bass', '8-bit console bass', { wave: 'square', wave2: 'none', sub: 0, cutoff: 8000, resonance: 0.5, filterEnv: 0, sustain: 0.8 }),
    B('Triangle Chip', 'console triangle bass', { wave: 'triangle', wave2: 'none', sub: 0, cutoff: 8000, filterEnv: 0, sustain: 1, release: 0.03 }),
    B('Rhythm Box Bass', '60s organ-top bass', { ...ORGAN, octave2: 0, mix2: 0.3, sub: 0.6, decay: 0.3, sustain: 0.5, cutoff: 1200 }),
    B('Disco Seq', '70s sequencer bass', { wave2: 'sawtooth', octave2: 1, mix2: 0.3, decay: 0.15, sustain: 0.3, filterEnv: 2200, resonance: 5 }),
    B('Early Digital Bass', 'grainy early-digital bass', { wave: 'square', wave2: 'sawtooth', mix2: 0.5, cutoff: 1500, filterEnv: 500, resonance: 1 }),
    B('Arcade Bass Line', 'arcade cabinet bass', { wave: 'square', wave2: 'square', detune2: 1200, mix2: 0.3, cutoff: 5000, filterEnv: 0, sustain: 0.7 }),
    B('Home Organ Bass', 'home-organ pedal bass', { ...ORGAN, octave2: -1, mix2: 0.3, sub: 0.2, cutoff: 1500 }),
    B('Tape Bass', 'warm tape-saturated bass', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.4, sub: 0.4, cutoff: 700, filterEnv: 400, resonance: 1 }),
    B('Synthpop Bass', '80s synth-pop bass', { wave2: 'sawtooth', detune2: 10, mix2: 0.5, decay: 0.18, sustain: 0.4, filterEnv: 2000, resonance: 3 }),
  ]],
  ['Reggae', [
    B('Dub Bass', 'deep, round dub bass', { wave: 'sine', wave2: 'triangle', mix2: 0.3, sub: 0.6, cutoff: 350, filterEnv: 150, resonance: 1, sustain: 0.9, release: 0.15, gain: 0.65 }),
    B('Roots Bass', 'warm roots-reggae bass', { wave: 'triangle', wave2: 'sine', mix2: 0.4, sub: 0.5, cutoff: 450, filterEnv: 250, resonance: 1, sustain: 0.8 }),
    B('Steppers Bass', 'driving steppers bass', { wave: 'sine', wave2: 'sawtooth', mix2: 0.15, sub: 0.6, cutoff: 400, filterEnv: 400, decay: 0.2, sustain: 0.6 }),
    B('Rockers Bass', 'punchy rockers bass', { wave: 'triangle', wave2: 'square', mix2: 0.2, sub: 0.5, cutoff: 500, filterEnv: 700, decay: 0.15, sustain: 0.5 }),
    B('Lovers Bass', 'soft lovers-rock bass', { wave: 'sine', wave2: 'triangle', mix2: 0.3, sub: 0.4, attack: 0.01, cutoff: 500, filterEnv: 100, sustain: 0.9 }),
    B('Rocksteady Bass', 'woody 60s bass', { wave: 'triangle', wave2: 'sine', octave2: 1, mix2: 0.15, sub: 0.3, decay: 0.4, sustain: 0.3, cutoff: 800, filterEnv: 400 }),
    B('Ska Walk', 'walking ska bass', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.2, decay: 0.25, sustain: 0.3, cutoff: 900, filterEnv: 600 }),
    B('Digital Dancehall', 'early digital riddim bass', { wave: 'square', wave2: 'sine', mix2: 0.5, sub: 0.5, cutoff: 600, filterEnv: 200, sustain: 0.8 }),
    B('Bass Culture', 'heavy, felt-more-than-heard', { wave: 'sine', wave2: 'none', sub: 0.8, cutoff: 300, filterEnv: 50, sustain: 1, release: 0.2, gain: 0.7 }),
  ]],
];

const KEYS: [string, SynthSound[]][] = [
  ['Soft Keys', [
    orig('Soft Keys', 'the original soft keys'), K('Felt Keys', 'muted felt piano', { cutoff: 1800, decay: 0.7, sustain: 0.15 }),
    K('Music Box', 'tiny bright box', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.4, decay: 0.6, sustain: 0, cutoff: 8000 }),
    K('Lullaby', 'soft, gentle keys', { wave: 'sine', wave2: 'triangle', decay: 1.2, sustain: 0.3, cutoff: 2500, release: 0.6 }),
    K('Toy Piano', 'bright toy keys', { wave: 'square', wave2: 'sine', octave2: 1, mix2: 0.3, decay: 0.4, sustain: 0, cutoff: 5000 }),
    K('Upright Keys', 'warm upright', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.15, decay: 1.4, sustain: 0.2, cutoff: 3000 }),
    K('Bright Grand', 'bright, open keys', { wave: 'sawtooth', wave2: 'triangle', mix2: 0.4, decay: 1.6, sustain: 0.2, cutoff: 5000, filterEnv: 3000 }),
    K('Night Keys', 'dark, soft keys', { wave: 'sine', wave2: 'triangle', mix2: 0.5, decay: 1.4, sustain: 0.3, cutoff: 1400, filterEnv: 500 }),
    K('Celeste', 'airy bell-keys', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.2, decay: 1.0, sustain: 0.1, cutoff: 9000 }),
  ]],
  ['Electric Piano', [
    orig('Warm Keys', 'the original warm electric keys'), K('Tine Piano', 'bell-like tines', { ...EP, wave: 'sine', wave2: 'none', fm: { ratio: 1, index: 2.4, sustainIndex: 0.3, decay: 0.6 }, decay: 1.8, sustain: 0.3, cutoff: 8000 }),
    K('Reed Piano', 'barky reed piano', { wave: 'sine', wave2: 'none', fm: { ratio: 1, index: 3, sustainIndex: 0.8, decay: 0.4 }, decay: 1.2, sustain: 0.4, cutoff: 3500 }),
    K('Glass Piano', 'glassy FM keys', { wave: 'sine', wave2: 'none', fm: { ratio: 14, index: 0.8, sustainIndex: 0, decay: 0.3 }, decay: 1.5, sustain: 0.3, cutoff: 9000 }),
    K('Suitcase', 'warm, round EP', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.1, fm: { ratio: 1, index: 1.2, sustainIndex: 0.2, decay: 1 }, decay: 2, sustain: 0.35, cutoff: 4000 }),
    K('Soul EP', 'soulful bark', { wave: 'sine', wave2: 'none', fm: { ratio: 1, index: 2, sustainIndex: 0.5, decay: 0.7 }, decay: 1.6, sustain: 0.4, cutoff: 5000 }),
    K('Digital EP', '80s digital piano', { wave: 'sine', wave2: 'none', fm: { ratio: 1, index: 3.5, sustainIndex: 0.2, decay: 0.3 }, decay: 1.4, sustain: 0.25, cutoff: 9000 }),
    K('Dreamy EP', 'soft and wide', { wave: 'sine', wave2: 'sine', detune2: 8, mix2: 0.4, fm: { ratio: 1, index: 1, sustainIndex: 0.2, decay: 1.2 }, decay: 2.2, sustain: 0.4, cutoff: 3000 }),
    K('Lo-fi EP', 'dusty, dark EP', { wave: 'sine', wave2: 'triangle', mix2: 0.2, fm: { ratio: 1, index: 1.4, sustainIndex: 0.3, decay: 0.8 }, decay: 1.5, sustain: 0.3, cutoff: 1600 }),
  ]],
  ['Organ', [
    K('Drawbar', 'full drawbar organ', { ...ORGAN }), K('Jazz Organ', 'percussive jazz organ', { ...ORGAN, decay: 0.3, sustain: 0.8, filterEnv: 2000 }),
    K('Church', 'big pipe-style organ', { ...ORGAN, wave: 'sawtooth', wave2: 'sine', mix2: 0.6, cutoff: 3000, attack: 0.05, release: 0.4 }),
    K('Gospel Organ', 'bright gospel organ', { ...ORGAN, wave2: 'square', mix2: 0.3, cutoff: 5000 }),
    K('Combo', '60s combo organ', { ...ORGAN, wave: 'square', wave2: 'square', octave2: 1, mix2: 0.3, cutoff: 3500 }),
    K('Soft Flute Stop', 'mellow flute stop', { ...ORGAN, wave2: 'none', mix2: 0, sub: 0, cutoff: 2500 }),
    K('Rock Organ', 'driven rock organ', { ...ORGAN, wave: 'sawtooth', wave2: 'sine', mix2: 0.4, cutoff: 2500, resonance: 2 }),
    K('Theatre', 'wide theatre organ', { ...ORGAN, detune2: 12, mix2: 0.6, attack: 0.03, release: 0.3 }),
    K('Pipe Low', 'low pipe organ', { ...ORGAN, octave2: -1, mix2: 0.4, sub: 0, cutoff: 2000, attack: 0.08, release: 0.5 }),
  ]],
  ['Bells', [
    K('Bright Chime', 'bright chime', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.3, fm: { ratio: 3.5, index: 2, sustainIndex: 0, decay: 1 }, decay: 2.5, sustain: 0, release: 1.5, cutoff: 9000 }),
    K('Tubular', 'tubular bell', { wave: 'sine', wave2: 'none', fm: { ratio: 2.76, index: 2.5, sustainIndex: 0.1, decay: 1.5 }, decay: 3, sustain: 0, release: 2, cutoff: 9000 }),
    K('Glockenspiel', 'small bright bells', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.5, decay: 0.8, sustain: 0, release: 0.8, cutoff: 10000 }),
    K('Bell Choir', 'soft bell choir', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.3, fm: { ratio: 2, index: 1.5, sustainIndex: 0.1, decay: 1 }, decay: 2, sustain: 0.1, cutoff: 6000 }),
    K('Temple Bell', 'deep temple bell', { wave: 'sine', wave2: 'none', fm: { ratio: 1.4, index: 3, sustainIndex: 0.2, decay: 2 }, decay: 3.5, sustain: 0, release: 3, cutoff: 6000 }),
    K('Crystal', 'crystalline FM bell', { wave: 'sine', wave2: 'none', fm: { ratio: 7, index: 1.5, sustainIndex: 0, decay: 0.8 }, decay: 2, sustain: 0, release: 1.5, cutoff: 10000 }),
    K('Gamelan', 'metallic gong-chime', { wave: 'sine', wave2: 'none', fm: { ratio: 2.4, index: 3, sustainIndex: 0.3, decay: 1 }, decay: 2, sustain: 0, release: 1.2, cutoff: 8000 }),
    K('Wind Chime', 'light wind chime', { wave: 'sine', wave2: 'sine', octave2: 2, detune2: 15, mix2: 0.5, decay: 1.5, sustain: 0, release: 1.5, cutoff: 10000 }),
    K('Sleigh Bell Keys', 'jingly bell keys', { wave: 'square', wave2: 'sine', octave2: 2, mix2: 0.4, fm: { ratio: 5, index: 1, sustainIndex: 0, decay: 0.4 }, decay: 1, sustain: 0, cutoff: 9000 }),
  ]],
  ['Mallets', [
    K('Marimba', 'woody marimba', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.15, decay: 0.5, sustain: 0, release: 0.3, cutoff: 5000 }),
    K('Vibes', 'vibraphone', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.2, fm: { ratio: 4, index: 0.6, sustainIndex: 0, decay: 0.4 }, decay: 1.8, sustain: 0.1, release: 1, cutoff: 8000 }),
    K('Xylophone', 'bright xylophone', { wave: 'triangle', wave2: 'sine', octave2: 2, mix2: 0.3, decay: 0.3, sustain: 0, release: 0.2, cutoff: 9000 }),
    K('Kalimba', 'thumb piano', { wave: 'sine', wave2: 'none', fm: { ratio: 5.4, index: 1, sustainIndex: 0, decay: 0.1 }, decay: 0.7, sustain: 0, release: 0.4, cutoff: 8000 }),
    K('Steel Pan', 'steel drum', { wave: 'sine', wave2: 'none', fm: { ratio: 2, index: 1.2, sustainIndex: 0.2, decay: 0.3 }, decay: 0.9, sustain: 0.1, release: 0.5, cutoff: 6000 }),
    K('Woodblock Keys', 'short wooden tone', { wave: 'triangle', wave2: 'none', decay: 0.15, sustain: 0, release: 0.1, cutoff: 4000 }),
    K('Balafon', 'buzzy wooden mallet', { wave: 'triangle', wave2: 'square', octave2: 2, mix2: 0.1, decay: 0.4, sustain: 0, cutoff: 3500 }),
    K('Soft Mallet', 'soft rubber mallet', { wave: 'sine', wave2: 'none', decay: 0.8, sustain: 0, release: 0.5, cutoff: 3000 }),
    K('Hang Drum', 'round handpan', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.2, fm: { ratio: 2, index: 0.7, sustainIndex: 0, decay: 0.6 }, decay: 1.8, sustain: 0, release: 1.2, cutoff: 5000 }),
  ]],
  ['Clav & Funk', [
    K('Plucked Clav', 'funky plucked clav', { wave: 'square', wave2: 'sawtooth', mix2: 0.4, decay: 0.25, sustain: 0.2, cutoff: 2000, resonance: 4, filterEnv: 3000 }),
    K('Wah Clav', 'auto-wah clav', { wave: 'square', wave2: 'sawtooth', mix2: 0.4, decay: 0.3, sustain: 0.3, cutoff: 600, resonance: 9, filterEnv: 3500 }),
    K('Muted Clav', 'muted, short clav', { wave: 'square', wave2: 'none', decay: 0.1, sustain: 0, release: 0.05, cutoff: 1800, resonance: 3 }),
    K('Funk Stab', 'short bright stab', { wave: 'sawtooth', wave2: 'square', mix2: 0.5, decay: 0.15, sustain: 0, cutoff: 2500, filterEnv: 3000 }),
    K('Rhythm Guitar Keys', 'chicken-scratch keys', { wave: 'sawtooth', wave2: 'none', decay: 0.08, sustain: 0, release: 0.05, cutoff: 2500, resonance: 5, filterEnv: 2000 }),
    K('Talkbox Keys', 'vowel-ish synth', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 6, mix2: 0.5, cutoff: 900, resonance: 10, filterEnv: 1200, sustain: 0.6 }),
    K('Disco Keys', 'bright disco keys', { wave: 'sawtooth', wave2: 'square', octave2: 1, mix2: 0.3, decay: 0.6, sustain: 0.3, cutoff: 3500, filterEnv: 2000 }),
    K('Harpsi', 'harpsichord-style pluck', { wave: 'sawtooth', wave2: 'sawtooth', octave2: 1, mix2: 0.4, decay: 0.6, sustain: 0, release: 0.3, cutoff: 6000, filterEnv: 2000 }),
    K('Pluck Keys', 'synth pluck', { wave: 'sawtooth', wave2: 'square', mix2: 0.3, decay: 0.3, sustain: 0, release: 0.2, cutoff: 1200, resonance: 4, filterEnv: 4000 }),
  ]],
  ['Stabs', [
    K('Rave Stab', 'big rave chord stab', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 15, mix2: 0.6, decay: 0.3, sustain: 0, cutoff: 3000, filterEnv: 3000, resonance: 2 }),
    K('Brass Stab', 'synth brass hit', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 8, mix2: 0.5, attack: 0.02, decay: 0.4, sustain: 0.3, cutoff: 1500, filterEnv: 2500 }),
    K('House Stab', 'classic house chord', { wave: 'square', wave2: 'sawtooth', mix2: 0.5, decay: 0.25, sustain: 0, cutoff: 2000, filterEnv: 2500, resonance: 3 }),
    K('Orchestra Hit', 'big ensemble hit', { wave: 'sawtooth', wave2: 'square', octave2: -1, detune2: 10, mix2: 0.5, decay: 0.5, sustain: 0, cutoff: 4000, filterEnv: 2000 }),
    K('Dub Techno Chord', 'filtered techno chord', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 10, mix2: 0.5, decay: 0.4, sustain: 0.1, cutoff: 700, resonance: 4, filterEnv: 800 }),
    K('Rave Siren Stab', 'huge detuned hit', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 40, octave2: -1, mix2: 0.6, decay: 0.6, sustain: 0.4, cutoff: 3000 }),
    K('Pizz Stab', 'pizzicato stab', { wave: 'sawtooth', wave2: 'triangle', mix2: 0.3, decay: 0.12, sustain: 0, release: 0.1, cutoff: 2500, filterEnv: 2500 }),
    K('Horn Hit', 'short horn section', { wave: 'sawtooth', wave2: 'square', detune2: 5, mix2: 0.4, attack: 0.015, decay: 0.25, sustain: 0.2, cutoff: 1800, filterEnv: 2000 }),
    K('Laser Stab', 'zappy resonant stab', { wave: 'square', wave2: 'sawtooth', mix2: 0.5, decay: 0.2, sustain: 0, cutoff: 500, resonance: 12, filterEnv: 5000 }),
  ]],
  ['Leads', [
    K('Saw Lead', 'bright saw lead', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 7, mix2: 0.5, decay: 0.3, sustain: 0.8, cutoff: 4000, filterEnv: 1000 }),
    K('Square Lead', 'hollow square lead', { wave: 'square', wave2: 'square', detune2: 5, mix2: 0.4, sustain: 0.9, cutoff: 3500 }),
    K('Whistle', 'pure whistle lead', { wave: 'sine', wave2: 'none', attack: 0.03, sustain: 1, release: 0.2, cutoff: 8000 }),
    K('Flute Lead', 'breathy flute lead', { wave: 'triangle', wave2: 'sine', octave2: 1, mix2: 0.2, attack: 0.05, sustain: 0.9, cutoff: 3000 }),
    K('Sync-ish Lead', 'cutting lead', { wave: 'sawtooth', wave2: 'square', octave2: 1, mix2: 0.5, resonance: 6, cutoff: 2500, sustain: 0.8 }),
    K('Soft Lead', 'mellow lead', { wave: 'triangle', wave2: 'triangle', detune2: 6, mix2: 0.4, attack: 0.02, sustain: 0.9, cutoff: 2000 }),
    K('Pipe Lead', 'pan-pipe lead', { wave: 'sine', wave2: 'triangle', octave2: 1, mix2: 0.15, attack: 0.04, sustain: 0.8, release: 0.3, cutoff: 3000 }),
    K('Big Lead', 'wide supersaw-style lead', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 25, mix2: 0.6, sustain: 0.9, cutoff: 5000 }),
    orig('Pure Sine', 'the original pure sine (reference tone)'),
  ]],
  ['Synthwave', [
    K('Neon Arp', 'short bright square pluck for 80s arpeggios', { wave: 'square', wave2: 'sawtooth', detune2: 8, mix2: 0.4, decay: 0.18, sustain: 0.1, release: 0.15, cutoff: 1800, resonance: 4, filterEnv: 3500 }),
    K('Outrun Lead', 'soaring detuned saw lead with a soft attack', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 14, mix2: 0.5, attack: 0.02, sustain: 0.9, release: 0.35, cutoff: 3500, resonance: 2, filterEnv: 1500 }),
    K('Poly Brass', 'classic analog brass stab', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 9, mix2: 0.5, attack: 0.04, decay: 0.4, sustain: 0.7, release: 0.25, cutoff: 900, resonance: 1.5, filterEnv: 2600 }),
    K('Sunset Keys', 'warm chorused poly keys', { wave: 'sawtooth', wave2: 'triangle', detune2: 12, mix2: 0.5, decay: 0.8, sustain: 0.5, release: 0.6, cutoff: 1600, resonance: 1, filterEnv: 1200 }),
    K('Chrome Pluck', 'glassy digital pluck', { wave: 'square', wave2: 'sine', octave2: 2, mix2: 0.3, decay: 0.25, sustain: 0, release: 0.3, cutoff: 5000, filterEnv: 2000, fm: { ratio: 2, index: 1.2, sustainIndex: 0.1, decay: 0.3 } }),
    K('Tape Poly', 'slightly wobbly, softened poly synth (gentle tape vibrato)', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 18, mix2: 0.45, attack: 0.01, decay: 0.6, sustain: 0.6, release: 0.5, cutoff: 1300, resonance: 0.8, filterEnv: 600, lfo: { target: 'pitch', wave: 'sine', rate: 4.5, depth: 0.12 } }),
    K('Midnight Lead', 'mellow square lead with a long glide-like release', { wave: 'square', wave2: 'triangle', detune2: 5, octave2: 1, mix2: 0.25, attack: 0.03, sustain: 0.85, release: 0.5, cutoff: 2200, resonance: 2, filterEnv: 600 }),
  ]],
  ['Retro', [
    K('Chip Lead', '8-bit console lead', { wave: 'square', wave2: 'none', sustain: 1, release: 0.05, cutoff: 9000, filterEnv: 0 }),
    K('Chip Arp', 'console arpeggio blips', { wave: 'square', wave2: 'square', octave2: 1, mix2: 0.3, decay: 0.12, sustain: 0.2, cutoff: 9000, filterEnv: 0 }),
    K('Seventies Organ', '70s home organ', { ...ORGAN, wave2: 'triangle', mix2: 0.4, cutoff: 3500 }),
    K('Combo Fuzz', '60s combo organ, fuzzy', { ...ORGAN, wave: 'square', wave2: 'sawtooth', mix2: 0.4, cutoff: 2500, resonance: 2 }),
    K('Synthpop Keys', '80s synth-pop keys', { wave: 'sawtooth', wave2: 'square', detune2: 8, mix2: 0.4, decay: 0.5, sustain: 0.4, cutoff: 3000, filterEnv: 1500 }),
    K('Early Digital Keys', '80s FM keys', { wave: 'sine', wave2: 'none', fm: { ratio: 1, index: 4, sustainIndex: 0.5, decay: 0.25 }, decay: 1, sustain: 0.3, cutoff: 9000 }),
    K('Tape Keys', 'warbly tape keys', { wave: 'triangle', wave2: 'sine', detune2: 14, mix2: 0.5, decay: 1.2, sustain: 0.3, cutoff: 2200 }),
    K('Arcade Lead', 'arcade cabinet lead', { wave: 'square', wave2: 'triangle', octave2: 1, mix2: 0.4, sustain: 0.8, cutoff: 6000, filterEnv: 0 }),
    K('Calculator', 'tiny pocket-synth beeps', { wave: 'square', wave2: 'none', decay: 0.1, sustain: 0.6, release: 0.02, cutoff: 6000, filterEnv: 0 }),
  ]],
  ['Reggae', [
    K('Skank Organ', 'offbeat bubble organ', { ...ORGAN, decay: 0.12, sustain: 0.2, release: 0.04, cutoff: 3500 }),
    K('Bubble Organ', 'rolling organ bubble', { ...ORGAN, decay: 0.08, sustain: 0.1, release: 0.03, mix2: 0.6, cutoff: 3000 }),
    K('Skank Piano', 'short offbeat piano chop', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.25, decay: 0.15, sustain: 0, release: 0.05, cutoff: 3500, filterEnv: 1500 }),
    K('Rocksteady Piano', 'bright 60s piano', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.3, decay: 0.6, sustain: 0.1, cutoff: 4000, filterEnv: 2000 }),
    K('Melodica', 'reedy melodica', { wave: 'square', wave2: 'sawtooth', mix2: 0.3, attack: 0.03, sustain: 0.9, release: 0.15, cutoff: 2200, resonance: 1.5 }),
    K('Dub Chord', 'filtered chord for the echo', { wave: 'sawtooth', wave2: 'square', mix2: 0.4, decay: 0.3, sustain: 0.1, cutoff: 900, resonance: 4, filterEnv: 1200 }),
    K('Ska Upstroke', 'bright ska upstroke', { wave: 'sawtooth', wave2: 'square', mix2: 0.3, decay: 0.1, sustain: 0, release: 0.04, cutoff: 3000, resonance: 3, filterEnv: 2500 }),
    K('Lovers Keys', 'soft lovers-rock EP', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.1, fm: { ratio: 1, index: 1.3, sustainIndex: 0.2, decay: 0.9 }, decay: 1.5, sustain: 0.3, cutoff: 4000 }),
    K('Digital Riddim Keys', 'early digital dancehall keys', { wave: 'square', wave2: 'square', octave2: 1, mix2: 0.3, decay: 0.2, sustain: 0.3, cutoff: 3000, filterEnv: 500 }),
  ]],
];

const PADS: [string, SynthSound[]][] = [
  ['Warm Pads', [
    orig('Warm Pad', 'the original warm pad'), P('Blanket', 'thick, warm pad', { detune2: 12, cutoff: 1200 }),
    P('Ember', 'glowing warm pad', { cutoff: 1800, resonance: 2, filterEnv: 900 }),
    P('Hearth', 'soft and dark', { cutoff: 800, attack: 0.8 }),
    P('Honey', 'sweet triangle pad', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.4, cutoff: 2000 }),
    P('Wool', 'muffled, cosy pad', { wave: 'triangle', wave2: 'triangle', detune2: 10, cutoff: 1000 }),
    P('Cocoon', 'slow, closed pad', { attack: 1.2, cutoff: 900, release: 2 }),
    P('Sunset Pad', 'warm, open pad', { cutoff: 2500, filterEnv: 400 }),
    P('Amber', 'golden pad with octave', { octave2: 1, mix2: 0.3, cutoff: 1600 }),
  ]],
  ['Strings', [
    P('String Section', 'synth strings', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 14, attack: 0.3, cutoff: 3000, filterEnv: 300 }),
    P('Slow Strings', 'swelling strings', { detune2: 14, attack: 1, cutoff: 2500 }),
    P('Cello Pad', 'low warm strings', { detune2: 10, octave2: -1, mix2: 0.4, attack: 0.4, cutoff: 1500 }),
    P('Violin Pad', 'high bright strings', { detune2: 16, octave2: 1, mix2: 0.3, attack: 0.25, cutoff: 4000 }),
    P('Chamber', 'small string group', { detune2: 7, attack: 0.2, cutoff: 2500, sustain: 0.8 }),
    P('Tremolo Strings', 'short, busy strings', { detune2: 18, attack: 0.05, decay: 0.3, sustain: 0.6, release: 0.5, cutoff: 3000 }),
    P('Cinematic', 'huge wide strings', { detune2: 25, mix2: 0.7, attack: 0.6, cutoff: 3500, release: 2.5 }),
    P('Pizz Pad', 'plucked strings', { attack: 0.005, decay: 0.3, sustain: 0, release: 0.3, cutoff: 3000, filterEnv: 1500 }),
    P('Ensemble', '70s string machine', { detune2: 20, octave2: 1, mix2: 0.5, attack: 0.15, cutoff: 3500, resonance: 0.5 }),
  ]],
  ['Air & Choir', [
    P('Breath Pad', 'airy breathy pad', { wave: 'triangle', wave2: 'sine', octave2: 1, mix2: 0.3, attack: 0.9, cutoff: 3500 }),
    P('Choir Ahh', 'soft vowel choir', { wave: 'sawtooth', wave2: 'triangle', detune2: 10, cutoff: 900, resonance: 5, attack: 0.5 }),
    P('Choir Ooh', 'round vowel choir', { wave: 'triangle', wave2: 'triangle', detune2: 8, cutoff: 600, resonance: 4, attack: 0.5 }),
    P('Angel Air', 'high, light pad', { wave: 'sine', wave2: 'sine', octave2: 1, detune2: 7, mix2: 0.5, attack: 1, cutoff: 6000 }),
    P('Cathedral', 'big choir in a hall', { detune2: 15, mix2: 0.6, attack: 0.8, release: 3, cutoff: 1400, resonance: 3 }),
    P('Whisper Pad', 'very soft pad', { wave: 'sine', wave2: 'triangle', mix2: 0.3, attack: 1.2, gain: 0.3, cutoff: 2000 }),
    P('Cloud Nine', 'floating pad', { wave: 'triangle', wave2: 'sine', octave2: 1, mix2: 0.4, attack: 1.5, release: 3, cutoff: 3000 }),
    P('Vocal Pad', 'formant-ish pad', { wave: 'sawtooth', wave2: 'square', mix2: 0.3, cutoff: 1100, resonance: 7, attack: 0.4 }),
    P('Hum Choir', 'low humming choir', { wave: 'triangle', wave2: 'sine', octave2: -1, mix2: 0.4, cutoff: 700, resonance: 2, attack: 0.6 }),
  ]],
  ['Dark Pads', [
    P('Abyss Pad', 'deep, dark pad', { octave2: -1, mix2: 0.5, cutoff: 500, attack: 1 }),
    P('Midnight Pad', 'dark and wide', { detune2: 18, cutoff: 700 }),
    P('Haunted Pad', 'eerie detuned pad', { detune2: 35, cutoff: 900, resonance: 3 }),
    P('Cavern', 'hollow dark pad', { wave: 'square', wave2: 'square', detune2: 10, cutoff: 600, resonance: 2 }),
    P('Storm Pad', 'brooding swell', { attack: 1.5, cutoff: 800, filterEnv: 1200, release: 2.5 }),
    P('Shadow Pad', 'low triangle drone', { wave: 'triangle', wave2: 'sawtooth', octave2: -1, mix2: 0.3, cutoff: 600 }),
    P('Eclipse', 'dark, slow pad', { attack: 2, release: 3, cutoff: 500 }),
    P('Dungeon', 'gritty low pad', { detune2: 25, octave2: -1, mix2: 0.5, cutoff: 900, resonance: 4 }),
    P('Void', 'almost nothing', { wave: 'sine', wave2: 'sine', detune2: 5, mix2: 0.5, cutoff: 400, attack: 1.5 }),
  ]],
  ['Bright Pads', [
    P('Shimmer', 'bright shimmering pad', { octave2: 1, detune2: 10, cutoff: 6000 }),
    P('Daylight', 'open bright pad', { cutoff: 5000, filterEnv: 1000 }),
    P('Sparkle Pad', 'airy bright pad', { wave: 'square', wave2: 'sawtooth', octave2: 1, mix2: 0.4, cutoff: 5500 }),
    P('Supersaw Pad', 'wide trance pad', { detune2: 30, mix2: 0.7, cutoff: 7000 }),
    P('Euphoria', 'bright, uplifting', { detune2: 22, octave2: 1, mix2: 0.5, attack: 0.3, cutoff: 6000 }),
    P('Neon Pad', 'buzzy bright pad', { wave: 'square', wave2: 'square', detune2: 14, cutoff: 4000 }),
    P('Prism Pad', 'glassy wide pad', { wave: 'sawtooth', wave2: 'sine', octave2: 2, mix2: 0.3, cutoff: 7000 }),
    P('Summer Pad', 'warm-bright pad', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.5, cutoff: 4000, attack: 0.3 }),
    P('Radiant', 'full, bright swell', { detune2: 16, attack: 0.9, cutoff: 3000, filterEnv: 3000 }),
  ]],
  ['Evolving', [
    P('Slow Bloom', 'filter opens slowly', { attack: 2, decay: 3, cutoff: 600, filterEnv: 3000 }),
    P('Tide Pad', 'long swell and fall', { attack: 1.8, decay: 2.5, sustain: 0.5, release: 3, cutoff: 1500 }),
    P('Drift Pad', 'wide drifting pad', { detune2: 40, mix2: 0.5, attack: 1, cutoff: 1800 }),
    P('Aurora', 'slowly brightening', { attack: 2.5, cutoff: 800, filterEnv: 4000, decay: 4, sustain: 0.8 }),
    P('Breathing', 'swells in and out', { attack: 1.2, decay: 1.2, sustain: 0.4, cutoff: 1500 }),
    P('Growth', 'opening resonant pad', { attack: 1.5, cutoff: 400, resonance: 6, filterEnv: 2500, decay: 3 }),
    P('Galaxy', 'huge slow pad', { detune2: 30, octave2: 1, mix2: 0.5, attack: 2.5, release: 4, cutoff: 2500 }),
    P('Morning Mist', 'soft slow swell', { wave: 'triangle', wave2: 'sine', mix2: 0.5, attack: 2, release: 3, cutoff: 2000 }),
    P('Long Fade', 'very long tail', { release: 5, cutoff: 1400 }),
  ]],
  ['Glass', [
    P('Glass Pad', 'clear glassy pad', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.3, fm: { ratio: 3, index: 0.8, sustainIndex: 0.3, decay: 1 }, cutoff: 8000 }),
    P('Ice Pad', 'cold crystal pad', { wave: 'sine', wave2: 'none', fm: { ratio: 7, index: 0.6, sustainIndex: 0.2, decay: 2 }, cutoff: 9000 }),
    P('Frost Bell Pad', 'bell-like pad', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.3, fm: { ratio: 3.5, index: 1, sustainIndex: 0.2, decay: 1.5 }, cutoff: 8000 }),
    P('Mirror Pad', 'reflective FM pad', { wave: 'sine', wave2: 'triangle', mix2: 0.3, fm: { ratio: 2, index: 1, sustainIndex: 0.5, decay: 2 }, cutoff: 6000 }),
    P('Diamond', 'sparkling FM pad', { wave: 'sine', wave2: 'none', fm: { ratio: 5, index: 1.2, sustainIndex: 0.4, decay: 1 }, cutoff: 10000 }),
    P('Snow Globe', 'soft glass swell', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.4, attack: 1, cutoff: 7000 }),
    P('Quartz', 'pure, ringing pad', { wave: 'sine', wave2: 'sine', octave2: 1, detune2: 4, mix2: 0.5, cutoff: 9000 }),
    P('Lantern', 'warm glass pad', { wave: 'triangle', wave2: 'sine', octave2: 2, mix2: 0.3, fm: { ratio: 2, index: 0.5, sustainIndex: 0.2, decay: 1 }, cutoff: 5000 }),
    P('Stained Glass', 'colourful FM pad', { wave: 'sine', wave2: 'sawtooth', mix2: 0.2, fm: { ratio: 1.5, index: 1, sustainIndex: 0.5, decay: 1.5 }, cutoff: 5000 }),
  ]],
  ['Drones', [
    P('Tanpura', 'buzzing drone', { wave: 'sawtooth', wave2: 'sawtooth', octave2: 1, detune2: 3, mix2: 0.4, attack: 0.5, sustain: 1, cutoff: 3000, resonance: 3 }),
    P('Om Drone', 'deep hum drone', { wave: 'sine', wave2: 'triangle', octave2: -1, mix2: 0.4, attack: 1, sustain: 1, cutoff: 1000 }),
    P('Bagpipe Drone', 'reedy drone', { wave: 'square', wave2: 'sawtooth', mix2: 0.5, attack: 0.2, sustain: 1, cutoff: 2500, resonance: 2 }),
    P('Singing Bowl', 'ringing bowl drone', { wave: 'sine', wave2: 'none', fm: { ratio: 2.7, index: 1, sustainIndex: 0.4, decay: 3 }, attack: 0.3, decay: 4, sustain: 0.6, release: 4, cutoff: 6000 }),
    P('Wind Drone', 'airy drone', { wave: 'triangle', wave2: 'sine', octave2: 2, mix2: 0.2, attack: 2, sustain: 1, cutoff: 2000 }),
    P('Harmonium', 'reed harmonium', { wave: 'square', wave2: 'square', octave2: 1, detune2: 6, mix2: 0.3, attack: 0.15, sustain: 1, cutoff: 2000 }),
    P('Didgeridoo', 'low buzzy drone', { wave: 'sawtooth', wave2: 'none', attack: 0.1, sustain: 1, cutoff: 500, resonance: 8, filterEnv: 400 }),
    P('Space Drone', 'cosmic hum', { detune2: 35, octave2: -1, mix2: 0.5, attack: 2, sustain: 1, cutoff: 1200 }),
    P('Pure Drone', 'clean sine drone', { wave: 'sine', wave2: 'sine', octave2: 1, mix2: 0.3, attack: 0.8, sustain: 1, cutoff: 8000 }),
  ]],
  ['Cinematic', [
    P('Trailer Rise', 'a slow, swelling pad that builds tension', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 20, mix2: 0.5, attack: 3, decay: 4, sustain: 0.9, release: 3, cutoff: 500, resonance: 3, filterEnv: 4000 }),
    P('Epic Strings Pad', 'wide, bowed-string-style ensemble', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 16, octave2: 1, mix2: 0.35, attack: 0.6, sustain: 1, release: 1.5, cutoff: 2600, resonance: 0.5 }),
    P('Tension Drone', 'low, dark and uneasy', { wave: 'sawtooth', wave2: 'square', detune2: 45, octave2: -1, mix2: 0.5, attack: 2, sustain: 1, release: 4, cutoff: 400, resonance: 4 }),
    P('Hope Pad', 'bright, gentle and uplifting', { wave: 'triangle', wave2: 'sawtooth', detune2: 10, octave2: 1, mix2: 0.3, attack: 1.2, sustain: 1, release: 2.5, cutoff: 3500 }),
    P('Frozen Pad', 'glassy, cold and still', { wave: 'sine', wave2: 'sine', octave2: 2, mix2: 0.25, attack: 1.5, sustain: 1, release: 4, cutoff: 7000, fm: { ratio: 3.5, index: 0.6, sustainIndex: 0.25, decay: 2 } }),
    P('Underworld', 'deep, rumbling and huge', { wave: 'sawtooth', wave2: 'sine', detune2: 25, octave2: -1, mix2: 0.6, sub: 0.5, attack: 2.5, sustain: 1, release: 5, cutoff: 700, resonance: 2, filterEnv: 300 }),
  ]],
  ['Retro', [
    P('String Machine', '70s string machine', { wave: 'sawtooth', wave2: 'sawtooth', octave2: 1, detune2: 18, mix2: 0.5, attack: 0.2, cutoff: 4000 }),
    P('Synthpop Pad', '80s synth-pop pad', { detune2: 12, attack: 0.3, cutoff: 2500, resonance: 2 }),
    P('Chip Pad', '8-bit held chord', { wave: 'square', wave2: 'square', detune2: 4, attack: 0.02, sustain: 1, release: 0.1, cutoff: 9000, filterEnv: 0 }),
    P('Tape Choir', 'warbly tape choir', { wave: 'triangle', wave2: 'sawtooth', detune2: 20, mix2: 0.4, cutoff: 1300, resonance: 3, attack: 0.4 }),
    P('Early Digital Pad', 'grainy digital pad', { wave: 'square', wave2: 'sawtooth', mix2: 0.4, cutoff: 3000, attack: 0.2 }),
    P('VHS Pad', 'washed-out pad', { detune2: 25, cutoff: 1100, attack: 0.6 }),
    P('Home Organ Pad', 'held home organ', { ...ORGAN, attack: 0.2, release: 0.6, cutoff: 3000 }),
    P('Arcade Pad', 'arcade cabinet pad', { wave: 'square', wave2: 'triangle', octave2: 1, mix2: 0.4, attack: 0.05, cutoff: 6000 }),
    P('Polysynth', 'classic polysynth', { detune2: 9, attack: 0.08, decay: 0.8, sustain: 0.6, cutoff: 2000, filterEnv: 1500 }),
  ]],
  ['Reggae', [
    P('Dub Pad', 'dark pad for dub chords', { cutoff: 900, resonance: 2, attack: 0.4 }),
    P('Roots Pad', 'warm roots chords', { wave: 'triangle', wave2: 'sawtooth', mix2: 0.3, cutoff: 1500, attack: 0.3 }),
    P('Melodica Pad', 'held melodica chords', { wave: 'square', wave2: 'sawtooth', mix2: 0.3, attack: 0.1, cutoff: 2200, resonance: 1.5 }),
    P('Organ Swell', 'swelling reggae organ', { ...ORGAN, attack: 0.3, release: 0.8, cutoff: 3000 }),
    P('Horn Section Pad', 'soft held horns', { wave: 'sawtooth', wave2: 'sawtooth', detune2: 6, attack: 0.15, cutoff: 1600, filterEnv: 800 }),
    P('Lovers Pad', 'soft lovers-rock strings', { detune2: 12, attack: 0.5, cutoff: 2000 }),
    P('Echo Chamber', 'long dub tail', { cutoff: 1200, release: 4, attack: 0.2 }),
    P('Binghi Drone', 'Nyabinghi chant drone', { wave: 'triangle', wave2: 'sine', octave2: -1, mix2: 0.4, attack: 0.8, sustain: 1, cutoff: 900, resonance: 2 }),
    P('Session Strings', '60s session strings', { wave: 'sawtooth', wave2: 'triangle', detune2: 10, mix2: 0.4, attack: 0.25, cutoff: 3000 }),
  ]],
];


/**
 * BELLS: bells and gongs heard across the world and across history. The recorded ones are real CC0 recordings (see
 * SOUNDS.md); the rest are modal models (BellModes): each a set of partials at the ratios that bell or gong really
 * rings with (published measurements where they exist, otherwise ears), its beating, and how it is struck. Every note
 * still lands on the A4 = 432 Hz grid — the partials hang off the note you play.
 */
type Part = BellModes['partials'][number];
const BELL: SynthParams = {
  preset: 'Bell', wave: 'sine', wave2: 'none', detune2: 0, octave2: 0, mix2: 0, sub: 0,
  attack: 0.001, decay: 1, sustain: 1, release: 4, cutoff: 20000, resonance: 0.0001, filterEnv: 0, gain: 0.8,
};
const Bl = (name: string, desc: string, partials: Part[], o: Omit<BellModes, 'partials'> & { release?: number; gain?: number } = {}): SynthSound => {
  const { release = 4, gain = 0.8, ...m } = o;
  return { key: name, name, desc, params: { ...BELL, preset: name, release, gain, modes: { partials, ...m } } };
};
// the tuned church bell, relative to its strike note (prime = 1): hum, prime, minor-third tierce, quint, nominal…
const CHURCH: Part[] = [[0.5, 0.55, 14], [1, 0.7, 10], [1.19, 0.6, 8], [1.5, 0.25, 6], [2, 1, 5], [2.5, 0.35, 3.5], [2.66, 0.25, 3], [3, 0.2, 2.5], [4, 0.12, 1.8], [5.33, 0.06, 1.2]];
const scaleRing = (ps: Part[], k: number): Part[] => ps.map(([r, l, t, b, bl]) => [r, l, t * k, b, bl] as Part);

const BELL_SYNTH: [string, SynthSound[]][] = [
  ['Ancient Bells', [
    Bl('Bianzhong', 'Zhou-dynasty bronze chime bell (c. 433 BC), struck at the centre', [[1, 1, 1.6], [1.19, 0.35, 1.2], [2.12, 0.5, 0.9], [2.63, 0.35, 0.7], [3.17, 0.3, 0.5], [4.1, 0.2, 0.4], [5.3, 0.12, 0.3]], { strike: 0.25, strikeTone: 3, release: 1.6 }),
    Bl('Bianzhong Side', 'the same almond-shaped bell struck at the side: its second note', [[1, 1, 1.4], [0.84, 0.4, 1.6], [1.78, 0.45, 0.9], [2.5, 0.3, 0.6], [3.4, 0.2, 0.4]], { strike: 0.25, strikeTone: 3, release: 1.5 }),
    Bl('Bonsho', 'Japanese temple bell, struck by a swinging log', [[0.5, 0.6, 14, 0.4], [1, 1, 12, 0.7], [1.48, 0.4, 9, 0.9], [2.03, 0.5, 7, 1.2], [2.63, 0.3, 5], [3.32, 0.25, 4], [4.1, 0.15, 3], [5.02, 0.1, 2]], { strike: 0.15, strikeTone: 1.5, bright: 0.3, release: 8, gain: 0.9 }),
    Bl('Emille Bell', 'Korea’s Divine Bell of King Seongdeok (771 AD) and its slow pulse', [[0.5, 0.3, 18, 0.2], [1, 1, 16, 0.33], [2.04, 0.5, 10, 0.5], [2.76, 0.35, 8, 0.7], [3.33, 0.3, 6], [4.12, 0.2, 4], [5.4, 0.12, 3]], { strike: 0.1, strikeTone: 1.2, bright: 0.3, release: 10, gain: 0.9 }),
    Bl('Struck Bowl', 'Himalayan bronze singing bowl, struck: a long shimmering ring', [[1, 1, 14, 1.5], [2.71, 0.55, 9, 2.3], [5.15, 0.3, 6, 3.1], [8.1, 0.15, 4], [11.6, 0.06, 2.5]], { strike: 0.08, strikeTone: 6, release: 8 }),
    Bl('Rubbed Bowl', 'a singing bowl circled with a wooden stick until it sings', [[1, 1, 16, 1.2, 1.5], [2.71, 0.6, 12, 2, 2.2], [5.15, 0.3, 8, 3, 3], [8.1, 0.1, 5, 0, 3.5]], { release: 6 }),
    Bl('Rin', 'small Japanese prayer bowl resting on a cushion', [[1, 1, 9, 0.8], [2.68, 0.6, 6, 1.6], [4.96, 0.35, 4], [7.6, 0.18, 2.5], [10.8, 0.08, 1.5]], { strike: 0.2, strikeTone: 8, release: 6 }),
    Bl('Ghanta', 'Hindu temple hand bell, rung at puja', [[1, 1, 3.5, 2], [2.32, 0.6, 2.5], [2.95, 0.5, 2.2, 3], [4.06, 0.35, 1.6], [5.31, 0.25, 1.2], [6.7, 0.15, 0.9]], { strike: 0.3, strikeTone: 5, release: 3 }),
    Bl('Celtic Iron Bell', 'riveted iron hand bell of early Irish monks (c. 600 AD)', [[1, 1, 0.9], [1.58, 0.7, 0.6, 6], [2.31, 0.55, 0.5], [2.87, 0.4, 0.4, 9], [3.73, 0.3, 0.3], [4.9, 0.2, 0.2]], { strike: 0.6, strikeTone: 3, bright: 0.7, release: 0.8 }),
  ]],
  ['Temples & Towers', [
    Bl('Carillon', 'tuned tower bell: hum, minor third and nominal', CHURCH, { strike: 0.25, strikeTone: 4, release: 5 }),
    Bl('Cathedral Bourdon', 'the great low bell of a cathedral tower', [[0.5, 0.7, 22, 0.25], [1, 0.8, 16, 0.4], [1.19, 0.6, 12], [1.5, 0.3, 9], [2, 1, 7, 0.6], [2.5, 0.35, 5], [2.66, 0.3, 4], [3, 0.2, 3], [4, 0.1, 2]], { strike: 0.2, strikeTone: 3, bright: 0.35, release: 10, gain: 0.9 }),
    Bl('Zvon', 'Russian Orthodox church bell: bright, clanging, untamed partials', [[0.5, 0.4, 8], [1, 0.7, 6, 1], [1.27, 0.6, 5], [1.62, 0.45, 4, 1.5], [2, 1, 4], [2.38, 0.5, 3], [2.93, 0.4, 2.5], [3.6, 0.3, 1.8], [4.4, 0.2, 1.2]], { strike: 0.35, strikeTone: 4, release: 4 }),
    Bl('Change Ringing', 'English tower bell swung full circle', scaleRing(CHURCH, 0.6).map(([r, l, t]) => [r, r === 2 ? 1 : l * 0.8, t] as Part), { strike: 0.4, strikeTone: 5, bright: 0.6, release: 3 }),
    Bl('Ship’s Bell', 'brass bell on deck, striking the hours', [[1, 0.6, 4], [1.2, 0.4, 3], [2, 1, 3], [2.5, 0.5, 2], [2.68, 0.4, 2], [3.02, 0.3, 1.6], [4.1, 0.2, 1.2], [5.4, 0.1, 0.8]], { strike: 0.5, strikeTone: 5, release: 3 }),
    Bl('Sanctus Bell', 'small bright altar bell', scaleRing(CHURCH, 0.35).map(([r, l, t]) => [r, l, t, r === 2 ? 2.5 : 0] as Part), { strike: 0.35, strikeTone: 6, bright: 0.6, release: 2.5 }),
    Bl('Major Third Bell', 'a rare modern bell tuned to a major third: sweeter', CHURCH.map(([r, l, t]) => [r === 1.19 ? 1.26 : r, l, t] as Part), { strike: 0.25, strikeTone: 4, release: 5 }),
    Bl('Tolling Bell', 'a slow funeral toll, struck softly', scaleRing(CHURCH, 1.4).map(([r, l, t]) => [r, r === 0.5 ? 0.9 : l, t, r <= 1 ? 0.3 : 0] as Part), { strike: 0.08, strikeTone: 2, bright: 0.25, release: 9 }),
    Bl('Village Chapel', 'small chapel bell, a little out of tune', [[0.49, 0.5, 9, 0.5], [1, 0.7, 7], [1.17, 0.6, 6, 1.2], [1.47, 0.3, 4], [1.98, 1, 4, 0.8], [2.47, 0.35, 3], [2.7, 0.25, 2.4], [3.1, 0.2, 2], [4.07, 0.1, 1.4]], { strike: 0.3, strikeTone: 4, release: 4 }),
  ]],
  ['World Bells', [
    Bl('Gankogui', 'Ewe iron double bell from Ghana: the timeline of West African drumming', [[1, 1, 0.7], [2.56, 0.5, 0.45], [3.9, 0.35, 0.3], [5.6, 0.2, 0.2]], { strike: 0.5, strikeTone: 3, bright: 0.8, release: 0.5 }),
    Bl('Tingsha', 'two small Tibetan cymbals struck together: a long beating ring', [[1, 1, 7, 4.5], [2.43, 0.55, 5, 6], [4.2, 0.4, 3.5, 8], [6.3, 0.2, 2.5]], { strike: 0.3, strikeTone: 6, release: 5 }),
    Bl('Tintinnabulum', 'cluster of Roman bronze bells, hung to ward off evil', [[1, 1, 2.2], [1.13, 0.7, 2], [1.31, 0.6, 1.8], [2.21, 0.5, 1.4], [2.6, 0.4, 1.2], [2.94, 0.35, 1], [3.7, 0.25, 0.8], [4.4, 0.2, 0.6]], { strike: 0.3, strikeTone: 4, release: 2.5 }),
    Bl('Ghungroo', 'Indian dancers’ ankle bells: a shimmer of tiny brass bells', [[1, 0.8, 0.5], [1.06, 0.7, 0.45], [1.17, 0.7, 0.5], [1.33, 0.6, 0.4], [2.4, 0.5, 0.35], [2.7, 0.4, 0.3], [3.1, 0.35, 0.3]], { strike: 0.9, strikeTone: 6, release: 0.6 }),
    Bl('Camel Bell', 'brass caravan bell from the Silk Road', [[1, 1, 1.6, 3], [1.47, 0.6, 1.2], [2.24, 0.55, 1], [3.05, 0.4, 0.8], [4.3, 0.25, 0.5]], { strike: 0.5, strikeTone: 3, release: 1.5 }),
    Bl('Alpine Cowbell', 'big forged bell worn by mountain cattle', [[1, 1, 1.4, 2], [1.7, 0.6, 1], [2.27, 0.5, 0.9], [3.1, 0.35, 0.6], [4.5, 0.2, 0.4]], { strike: 0.5, strikeTone: 2.5, release: 1.2 }),
    Bl('Furin', 'Japanese glass wind bell of summer', [[1, 1, 2.5], [2.76, 0.5, 1.6], [5.4, 0.3, 1], [8.9, 0.12, 0.6]], { strike: 0.4, strikeTone: 9, release: 2 }),
    Bl('Ching', 'small cup cymbals that keep time in Thai classical music', [[1, 1, 2.4, 3], [2.52, 0.5, 1.6, 4], [4.3, 0.35, 1.1], [6.6, 0.2, 0.7]], { strike: 0.45, strikeTone: 6, release: 2 }),
    Bl('Sistrum', 'ancient Egyptian temple rattle of jingling metal discs', [[1, 0.6, 0.35], [1.41, 0.6, 0.3], [1.83, 0.5, 0.3], [2.37, 0.5, 0.25], [3.1, 0.4, 0.2], [3.9, 0.3, 0.2]], { strike: 1, strikeTone: 5, release: 0.4 }),
  ]],
  ['World Gongs', [
    Bl('Gong Ageng', 'the great gong of the Javanese gamelan: deep hum and a slow wave', [[0.5, 0.15, 14], [1, 1, 16, 1.6], [2.01, 0.45, 11, 1.2], [2.98, 0.25, 7], [4.1, 0.15, 5]], { strike: 0.1, strikeTone: 1.5, bright: 0.3, release: 9, gain: 0.9 }),
    Bl('Kempul', 'hanging gamelan gong, medium size', [[1, 1, 7, 2], [2, 0.5, 5, 1.5], [2.48, 0.25, 3.5], [3.37, 0.15, 2.5]], { strike: 0.12, strikeTone: 2, release: 5 }),
    Bl('Kenong', 'large gamelan kettle gong resting on cords', [[1, 1, 3.5, 1], [1.98, 0.25, 2.5], [3.94, 0.2, 1.6], [5.2, 0.1, 1]], { strike: 0.2, strikeTone: 3, release: 3 }),
    Bl('Bonang', 'row of small kettle gongs that carry the gamelan melody', [[1, 1, 1.8], [1.53, 0.15, 1.2], [2.84, 0.35, 1], [3.7, 0.2, 0.7]], { strike: 0.3, strikeTone: 4, release: 1.5 }),
    Bl('Balinese Shimmer', 'Balinese paired gongs tuned apart to beat fast (ombak)', [[1, 1, 5, 6.5], [2.02, 0.4, 3.5, 9], [2.9, 0.3, 2.5, 12], [4.2, 0.15, 1.6]], { strike: 0.25, strikeTone: 4, release: 4 }),
    Bl('Chau Gong', 'Chinese tam-tam: a roar that blooms after the hit', [[1, 0.7, 10], [1.47, 0.5, 9, 0.7, 0.15], [1.93, 0.5, 9, 0, 0.3], [2.36, 0.45, 8, 1.1, 0.45], [2.91, 0.45, 8, 0, 0.6], [3.44, 0.4, 7, 1.6, 0.8], [4.02, 0.35, 7, 0, 1], [4.63, 0.3, 6, 2, 1.2], [5.31, 0.25, 5, 0, 1.4], [6.1, 0.2, 4, 0, 1.6], [7.2, 0.12, 3, 0, 1.8]], { strike: 0.4, strikeTone: 1.5, bright: 0.7, release: 9, gain: 0.9 }),
    Bl('Opera Gong Rising', 'small Peking opera gong: its pitch jumps up after the hit', [[1, 1, 1.8], [1.5, 0.3, 1.2], [2.3, 0.3, 1], [3.1, 0.15, 0.7]], { strike: 0.35, strikeTone: 3, bend: { cents: 280, time: 0.25 }, release: 1.5 }),
    Bl('Opera Gong Falling', 'big Peking opera gong: its pitch sinks after the hit', [[1, 1, 3.5], [1.62, 0.4, 2.5], [2.4, 0.3, 2], [3.3, 0.2, 1.4], [4.4, 0.1, 1]], { strike: 0.35, strikeTone: 2.5, bend: { cents: -220, time: 0.8 }, release: 3 }),
    Bl('Kulintang', 'Philippine row of small bossed gongs from Mindanao', [[1, 1, 1.5], [2.12, 0.35, 1], [3, 0.25, 0.8], [4.3, 0.12, 0.5]], { strike: 0.3, strikeTone: 4, release: 1.2 }),
  ]],
  ['Dream Bells', [
    Bl('Wind-up Music Box', 'tiny steel comb teeth plucked by a turning drum', [[1, 1, 2.2], [3.9, 0.35, 1], [8.1, 0.12, 0.5], [13.2, 0.05, 0.3]], { strike: 0.3, strikeTone: 10, release: 1.5 }),
    Bl('Celesta', 'hammers on steel plates over wooden boxes: the sugar-plum sound', [[1, 1, 1.8], [2, 0.3, 1], [3, 0.12, 0.7], [4.1, 0.06, 0.5]], { strike: 0.1, strikeTone: 6, release: 1.2 }),
    Bl('Crystal Bowl', 'quartz singing bowl: one pure floating tone', [[1, 1, 18, 0.5, 0.8], [2, 0.25, 10, 0.7, 1], [3.01, 0.08, 6]], { release: 8 }),
    Bl('Ice Bell', 'thin, glassy and cold', [[1, 0.8, 3], [2.76, 0.6, 2], [5.4, 0.5, 1.4], [8.9, 0.3, 0.9], [13.3, 0.15, 0.6]], { strike: 0.3, strikeTone: 10, release: 2.5 }),
    Bl('Halo Bell', 'a slow-blooming bell for pads and intros', [[1, 1, 8, 0.6, 0.4], [2, 0.5, 7, 0.9, 0.6], [3.01, 0.3, 6, 1.2, 0.8], [4.2, 0.2, 5, 0, 1], [5.4, 0.1, 4, 0, 1.2]], { release: 6 }),
    Bl('Glass Harmonica', 'spinning glass bowls touched with wet fingers (invented 1761)', [[1, 1, 6, 0, 0.25], [2, 0.35, 4, 0, 0.3], [3, 0.12, 3, 0, 0.35]], { release: 3 }),
    Bl('Space Chime', 'metallic chime with a gentle wobble', [[1, 1, 4, 0.8], [1.41, 0.5, 3, 1.1], [2.83, 0.4, 2.5, 1.7], [4.24, 0.25, 2], [5.66, 0.15, 1.4]], { strike: 0.15, strikeTone: 5, release: 3 }),
    Bl('Toy Piano Rods', 'metal rods struck by tiny hammers', [[1, 1, 1.4], [2, 0.2, 0.8], [2.76, 0.35, 0.7], [5.4, 0.2, 0.4], [8.9, 0.1, 0.25]], { strike: 0.35, strikeTone: 8, release: 1 }),
    Bl('Deep Space Gong', 'an impossible gong: slow beats and a rising shimmer', [[0.5, 0.6, 20, 0.15], [1, 1, 18, 0.3], [1.73, 0.5, 14, 0.5, 1], [2.62, 0.4, 12, 0.8, 2], [3.81, 0.3, 10, 1.1, 3], [5.2, 0.2, 8, 0, 4]], { strike: 0.05, strikeTone: 1.5, release: 10, gain: 0.9 }),
  ]],
  ['Hand & Orchestral', [
    // a free bar's modes are 1 : 2.76 : 5.40 : 8.93 : 13.34 : 18.64; a tubular bell's strike note is heard from modes 4–6
    Bl('Tubular Bell', 'orchestral chime tube struck at the top with a rawhide mallet', [[0.62, 0.15, 3], [1.21, 0.35, 4], [2, 1, 6], [2.99, 0.7, 4.5], [4.17, 0.45, 3.5], [5.5, 0.2, 2.5]], { strike: 0.3, strikeTone: 4, release: 5 }),
    Bl('English Handbell', 'cast bronze handbell, tuned so its twelfth rings above the note', [[1, 1, 4], [3, 0.5, 2.2], [5.1, 0.15, 1.2], [6.8, 0.1, 0.8]], { strike: 0.2, strikeTone: 5, release: 4 }),
    Bl('Handchime', 'aluminium tube handchime: softer and rounder than a handbell', [[1, 1, 3.5], [2.76, 0.18, 1.6], [5.4, 0.06, 0.8]], { strike: 0.08, strikeTone: 3, release: 3 }),
    Bl('Crotale', 'small thick antique cymbal, tuned: a high pure ping that hangs', [[1, 1, 7], [2.4, 0.4, 4, 1.5], [4.6, 0.25, 2.5], [7.3, 0.1, 1.5]], { strike: 0.25, strikeTone: 6, release: 6 }),
    Bl('Glockenspiel Bar', 'steel bar struck with a hard mallet', [[1, 1, 2.5], [2.76, 0.35, 1.2], [5.4, 0.15, 0.6]], { strike: 0.4, strikeTone: 8, release: 2.5 }),
    Bl('Motor Vibes', 'vibraphone with its fans turning: a pulsing shimmer', [[1, 1, 4, 5.5], [4, 0.25, 1.5, 5.5], [10, 0.06, 0.6]], { strike: 0.12, strikeTone: 5, release: 3 }),
    Bl('Jingle Harness', 'a strap of round jingle bells shaken once', [[1, 0.6, 0.35, 9], [1.12, 0.55, 0.3], [1.27, 0.5, 0.35, 12], [1.41, 0.45, 0.3], [2.3, 0.4, 0.25], [2.65, 0.35, 0.2], [3.2, 0.3, 0.2]], { strike: 1, strikeTone: 7, release: 0.5 }),
    Bl('Desk Bell', 'hotel reception bell under a flat palm', [[1, 1, 2.2, 2.5], [2.32, 0.5, 1.4], [3.92, 0.35, 0.9, 4], [5.8, 0.15, 0.6]], { strike: 0.4, strikeTone: 6, release: 2 }),
    Bl('Bicycle Bell', 'thumb-flicked dome: two close tones that warble', [[1, 1, 1.5, 8], [1.53, 0.7, 1.2, 10], [2.6, 0.4, 0.8], [3.7, 0.2, 0.5]], { strike: 0.5, strikeTone: 6, release: 1.2 }),
    Bl('Door Chime', 'the soft bar in a front-door ding-dong', [[1, 1, 3], [2.76, 0.2, 1.5], [5.4, 0.08, 0.8]], { strike: 0.1, strikeTone: 3, release: 2.5 }),
  ]],
  ['Chimes & Gongs', [
    Bl('Aluminium Wind Chime', 'long tuned tubes knocked by the wind clapper', [[1, 1, 5], [2.76, 0.5, 3], [5.4, 0.3, 2], [8.93, 0.15, 1.2]], { strike: 0.25, strikeTone: 6, release: 4 }),
    Bl('Bamboo Wind Chime', 'hollow bamboo knocking together: dry and woody', [[1, 1, 0.4], [2.6, 0.4, 0.22], [5.1, 0.2, 0.12]], { strike: 0.7, strikeTone: 3, release: 0.4 }),
    Bl('Drilbu', 'Tibetan ritual hand bell rung with the vajra', [[1, 1, 5, 3], [2.6, 0.6, 4, 4], [4.5, 0.4, 3], [6.5, 0.2, 2]], { strike: 0.2, strikeTone: 5, release: 5 }),
    Bl('Steel Triangle', 'a bent steel rod struck with a beater: bright and dense', [[1, 0.5, 3], [1.57, 0.5, 2.8], [2.24, 0.6, 2.6], [3.08, 0.5, 2.2], [4.13, 0.4, 1.8], [5.36, 0.35, 1.4], [6.9, 0.25, 1]], { strike: 0.3, strikeTone: 10, bright: 0.8, release: 3 }),
    Bl('Steel Plate Bell', 'a sheet of steel hung up and hit: clangorous and long', [[1, 0.8, 5], [1.34, 0.6, 4.5, 0.8], [1.83, 0.6, 4], [2.47, 0.5, 3.5, 1.3], [3.21, 0.4, 3], [4.06, 0.3, 2.5], [5.2, 0.2, 2]], { strike: 0.35, strikeTone: 3, bright: 0.6, release: 5 }),
    Bl('Agung', 'deep bossed gong of the southern Philippines, played in pairs', [[1, 1, 8, 1.2], [2.05, 0.3, 5], [3.1, 0.2, 3], [4.3, 0.1, 2]], { strike: 0.12, strikeTone: 1.5, release: 6, gain: 0.9 }),
    Bl('Khong Wong', 'Thai circle of small bossed gongs that plays the melody', [[1, 1, 2], [2.9, 0.3, 1.2], [4.6, 0.15, 0.8]], { strike: 0.3, strikeTone: 4, release: 1.8 }),
    Bl('Wind Gong', 'flat Chinese gong with no boss: a wash that keeps building', [[1, 0.8, 8], [1.38, 0.6, 7, 0.5, 0.2], [1.91, 0.5, 6, 0, 0.4], [2.6, 0.4, 5, 0.9, 0.6], [3.5, 0.3, 4, 0, 0.8], [4.7, 0.2, 3, 0, 1]], { strike: 0.35, strikeTone: 2, bright: 0.6, release: 8, gain: 0.9 }),
    Bl('Water Gong', 'a gong lowered into water as it rings: its pitch sinks away', [[1, 1, 6], [1.47, 0.5, 5], [2.1, 0.35, 4], [2.9, 0.2, 3]], { strike: 0.2, strikeTone: 2, bend: { cents: -350, time: 2 }, release: 5 }),
    Bl('Burmese Gong Row', 'tuned gongs in a frame from Myanmar: round and soft', [[1, 1, 4], [2.3, 0.3, 2.5], [3.2, 0.2, 1.6], [4.6, 0.08, 1]], { strike: 0.2, strikeTone: 3, release: 3 }),
  ]],
  ['Synth Bells', [
    // FM-style bells: partials at carrier ± n × modulator, which is why they sound metallic
    Bl('FM Bell', 'the classic digital bell: carrier and modulator at 1 : 3.5', [[1, 1, 3], [2.5, 0.5, 1.8], [4.5, 0.45, 1.4], [6, 0.25, 1], [8, 0.15, 0.7]], { strike: 0.05, strikeTone: 6, release: 3 }),
    Bl('Glass FM Bell', 'bright glassy FM bell for pop ballads', [[1, 1, 2.5], [1.41, 0.4, 1.6], [3.41, 0.45, 1.2], [5.83, 0.25, 0.8], [8.24, 0.12, 0.5]], { strike: 0.08, strikeTone: 9, release: 2.5 }),
    Bl('Tine Bell', 'electric-piano tine pushed hard into a bell tone', [[1, 1, 2.8], [2, 0.3, 1.2], [7.1, 0.35, 0.4], [14.2, 0.1, 0.15]], { strike: 0.15, strikeTone: 7, release: 1.5 }),
    Bl('Ring Mod Bell', 'ring modulation at 1 : 1.41: hollow, inharmonic, robotic', [[0.41, 0.6, 3], [1, 0.4, 3], [2.41, 1, 2.5], [3.82, 0.3, 1.5]], { strike: 0.05, strikeTone: 4, release: 3 }),
    Bl('Digital Chime', 'short sparkling chime for arpeggios', [[1, 1, 1.2], [3, 0.3, 0.6], [4.2, 0.35, 0.5], [6.9, 0.15, 0.3]], { strike: 0.1, strikeTone: 8, release: 1 }),
    Bl('Chiptune Bell', 'square-wave bell from an old games console: odd harmonics only', [[1, 1, 1.2], [3, 0.33, 0.9], [5, 0.2, 0.7], [7, 0.14, 0.5], [9, 0.1, 0.4]], { release: 0.8, gain: 0.7 }),
    Bl('Bell Pad Swell', 'a bell that fades in like a pad', [[1, 1, 10, 0.4, 0.8], [2, 0.4, 8, 0.6, 1], [3.5, 0.35, 6, 0.9, 1.2], [5.6, 0.15, 4, 0, 1.5]], { release: 6 }),
    Bl('Shimmer Bell', 'detuned bell pair with an octave sparkle on top', [[1, 1, 5, 1.8], [2, 0.5, 4, 2.6], [4, 0.3, 3, 3.4], [5.4, 0.2, 2]], { strike: 0.1, strikeTone: 6, release: 5 }),
    Bl('Vapor Bell', 'soft, airy, slightly seasick: an 80s ballad bell through tape', [[1, 1, 4, 0.7], [2.01, 0.35, 3, 1], [3.5, 0.3, 2], [4.98, 0.12, 1.4]], { strike: 0.05, strikeTone: 4, release: 4 }),
    Bl('Sine Ping', 'a near-pure sine bell with a whisper of overtone: clean for melodies', [[1, 1, 2], [2, 0.08, 1], [3.01, 0.04, 0.6]], { strike: 0.03, strikeTone: 6, release: 2 }),
  ]],
  ['Folk & Ritual', [
    Bl('Atoke', 'small boat-shaped Ewe iron bell, held in the palm and tapped', [[1, 1, 0.5], [2.4, 0.45, 0.3], [3.7, 0.3, 0.2], [5.3, 0.15, 0.12]], { strike: 0.6, strikeTone: 4, bright: 0.8, release: 0.4 }),
    Bl('Ogan', 'Yoruba iron bell that keeps the time-line for the drums', [[1, 1, 0.8, 4], [1.85, 0.5, 0.6], [2.9, 0.4, 0.4], [4.4, 0.2, 0.25]], { strike: 0.5, strikeTone: 3, bright: 0.7, release: 0.6 }),
    Bl('Cencerro', 'Cuban hand cowbell played with a stick: dry and cutting', [[1, 1, 0.45, 6], [1.48, 0.7, 0.4], [2.13, 0.45, 0.3], [3.3, 0.25, 0.2]], { strike: 0.6, strikeTone: 2.5, release: 0.4 }),
    Bl('Mambo Bell', 'big open cowbell for the mambo section: rings a little longer', [[1, 1, 0.9, 5], [1.52, 0.65, 0.7], [2.2, 0.4, 0.5], [3.4, 0.2, 0.3]], { strike: 0.5, strikeTone: 2.5, release: 0.8 }),
    Bl('Manjira', 'pair of small Indian hand cymbals struck edge to edge', [[1, 1, 3, 5], [2.46, 0.55, 2.2, 7], [4.1, 0.35, 1.5], [6.2, 0.2, 1]], { strike: 0.35, strikeTone: 7, release: 3 }),
    Bl('Suzu', 'cluster of Shinto shrine bells shaken on a handle', [[1, 0.7, 0.6, 7], [1.09, 0.6, 0.55], [1.2, 0.55, 0.6, 9], [2.25, 0.45, 0.4], [2.5, 0.35, 0.35], [3.1, 0.25, 0.3]], { strike: 0.8, strikeTone: 8, release: 0.8 }),
    Bl('Shepherd’s Bell', 'small hammered bell worn by a sheep on the hillside', [[1, 1, 0.9, 3], [1.62, 0.55, 0.7], [2.4, 0.4, 0.5], [3.5, 0.2, 0.3]], { strike: 0.45, strikeTone: 4, release: 0.9 }),
    Bl('Goat Bell', 'thin tin bell: rattly, nasal and bright', [[1, 1, 0.4, 9], [1.37, 0.7, 0.35], [2.02, 0.6, 0.3, 12], [2.9, 0.35, 0.2]], { strike: 0.7, strikeTone: 5, bright: 0.8, release: 0.4 }),
    Bl('Prayer Bell', 'small brass bell rung at the start of prayer', [[1, 1, 3, 1.5], [2.6, 0.5, 2], [4.2, 0.3, 1.4], [6.1, 0.15, 0.9]], { strike: 0.25, strikeTone: 5, release: 3 }),
    Bl('Kane', 'Japanese hand gong-bell struck in Buddhist chanting', [[1, 1, 2.5], [1.96, 0.35, 1.8], [3.02, 0.25, 1.2], [4.4, 0.12, 0.8]], { strike: 0.35, strikeTone: 3, release: 2.5 }),
  ]],
  ['Clocks & Signals', [
    Bl('Grandfather Clock', 'long coiled-rod chime in a tall wooden case', [[1, 1, 5], [2.76, 0.3, 2.5], [5.4, 0.12, 1.4], [8.93, 0.05, 0.8]], { strike: 0.15, strikeTone: 3, release: 5 }),
    Bl('Mantel Clock', 'small clock gong on a shelf striking the hour', [[1, 1, 3], [2.76, 0.4, 1.6], [5.4, 0.18, 0.9]], { strike: 0.2, strikeTone: 4, release: 3 }),
    Bl('Pocket Watch Chime', 'tiny repeater chime inside a watch', [[1, 1, 1], [2.76, 0.35, 0.5], [5.4, 0.15, 0.3]], { strike: 0.25, strikeTone: 10, release: 0.9 }),
    Bl('Boxing Ring Bell', 'round brass bell struck to start the round', [[1, 1, 2, 3], [2.1, 0.6, 1.6, 4], [3.4, 0.4, 1.2], [5, 0.25, 0.8]], { strike: 0.5, strikeTone: 4, bright: 0.6, release: 2 }),
    Bl('Typewriter Bell', 'the little ding at the end of the line', [[1, 1, 0.8], [2.3, 0.5, 0.5], [3.9, 0.25, 0.3]], { strike: 0.4, strikeTone: 8, release: 0.8 }),
    Bl('Trolley Bell', 'foot-stamped bell of a city tram: clang, clang', [[1, 1, 1.5, 4], [1.6, 0.6, 1.2], [2.35, 0.5, 1, 6], [3.3, 0.3, 0.7]], { strike: 0.6, strikeTone: 4, bright: 0.7, release: 1.4 }),
    Bl('Fire Station Bell', 'big brass alarm gong on the station wall', [[1, 1, 3, 2], [2.2, 0.6, 2.4, 3], [3.6, 0.45, 1.8], [5.3, 0.3, 1.2], [7.4, 0.15, 0.8]], { strike: 0.5, strikeTone: 3, bright: 0.7, release: 3 }),
    Bl('Elevator Ding', 'soft two-bar chime as the doors open', [[1, 1, 1.6], [2, 0.12, 0.8], [3, 0.05, 0.5]], { strike: 0.05, strikeTone: 4, release: 1.6 }),
    Bl('Kitchen Timer', 'small steel dome struck by the timer’s hammer', [[1, 1, 1.4, 5], [2.32, 0.5, 0.9], [3.9, 0.3, 0.6]], { strike: 0.5, strikeTone: 7, release: 1.2 }),
    Bl('School Hand Bell', 'brass hand bell swung to end break time', [[1, 0.7, 2.5, 1.5], [1.2, 0.5, 2], [2, 1, 2, 2.5], [2.5, 0.4, 1.5], [3, 0.3, 1.2], [4.1, 0.15, 0.8]], { strike: 0.5, strikeTone: 5, bright: 0.6, release: 2.5 }),
  ]],
  ['Ambient Bells', [
    Bl('Frozen Lake', 'cold, glassy ring that hangs in the air', [[1, 1, 9, 0.4], [2.76, 0.4, 6, 0.6], [5.4, 0.25, 4], [8.93, 0.1, 2.5]], { strike: 0.05, strikeTone: 8, release: 8 }),
    Bl('Starfield', 'sparkling high bell with slow shimmering beats', [[1, 1, 7, 0.9], [2, 0.4, 6, 1.4], [3.01, 0.3, 5, 2], [4.5, 0.2, 4, 2.6], [6.1, 0.1, 3]], { strike: 0.05, strikeTone: 9, release: 7 }),
    Bl('Aurora Bell', 'a bell that blooms in slowly, like light over the horizon', [[1, 1, 12, 0.3, 1.2], [2, 0.5, 10, 0.5, 1.6], [3, 0.3, 8, 0.7, 2], [4.02, 0.15, 6, 0, 2.4]], { release: 8 }),
    Bl('Bell Drone', 'a long, almost endless low ring for beds and intros', [[0.5, 0.6, 20, 0.15], [1, 1, 20, 0.25], [1.5, 0.3, 16], [2, 0.4, 14, 0.4], [3, 0.15, 10]], { strike: 0.03, strikeTone: 1.5, release: 10, gain: 0.85 }),
    Bl('Deep Sea Bell', 'a muffled bell far below the surface', [[1, 1, 8, 0.5], [1.83, 0.3, 6], [2.6, 0.15, 4]], { strike: 0.05, strikeTone: 1.5, release: 7 }),
    Bl('Sunrise Bell', 'warm, round and gently opening', [[1, 1, 6, 0.6, 0.3], [2, 0.45, 5, 0.8, 0.45], [3, 0.25, 4, 0, 0.6], [5, 0.1, 3]], { strike: 0.05, strikeTone: 4, release: 6 }),
    Bl('Prism Bell', 'bright bell split into close shimmering colours', [[1, 1, 5, 2.2], [1.5, 0.35, 4, 3], [2.01, 0.45, 4, 3.6], [3.02, 0.25, 3, 4.4], [4.5, 0.15, 2]], { strike: 0.1, strikeTone: 7, release: 5 }),
    Bl('Lullaby Bell', 'soft and sweet, for music-box melodies at bedtime', [[1, 1, 3], [2, 0.18, 1.6], [3.9, 0.08, 0.8]], { strike: 0.04, strikeTone: 5, release: 3 }),
    Bl('Meditation Bell', 'one slow strike to begin a meditation', [[0.5, 0.3, 14, 0.2], [1, 1, 14, 0.35], [2.7, 0.45, 10, 0.6], [5.1, 0.2, 6], [8, 0.08, 4]], { strike: 0.06, strikeTone: 2, release: 10, gain: 0.9 }),
    Bl('Cloud Chime', 'airy wind-chime cluster drifting in and out', [[1, 0.8, 6, 0.7], [1.26, 0.6, 5.5, 1], [1.5, 0.6, 5, 1.3], [2.52, 0.35, 4], [3, 0.25, 3.5]], { strike: 0.1, strikeTone: 7, release: 6 }),
  ]],
  ['Steel & Glass', [
    Bl('Pan Bell', 'Trinidad steel-drum tone: each note tuned with its octave and twelfth', [[1, 1, 1.6], [2, 0.6, 1.2], [3, 0.3, 0.8], [4.02, 0.12, 0.5]], { strike: 0.15, strikeTone: 3, release: 1.5 }),
    Bl('Handpan', 'steel shell played with the fingers: warm, round, slowly shimmering', [[1, 1, 4, 0.8], [2, 0.5, 3, 1.1], [3, 0.3, 2, 1.4], [4.5, 0.1, 1.2]], { strike: 0.08, strikeTone: 2.5, release: 4 }),
    Bl('Tongue Drum', 'cut steel tongues on a hollow drum: soft and woody-metal', [[1, 1, 2], [2.4, 0.25, 1], [4.1, 0.1, 0.6]], { strike: 0.12, strikeTone: 3, release: 2 }),
    Bl('Glass Bottle', 'an empty bottle tapped with a spoon', [[1, 1, 1.2], [2.6, 0.4, 0.6], [4.9, 0.2, 0.35]], { strike: 0.35, strikeTone: 8, release: 1 }),
    Bl('Wine Glass Ping', 'a crystal glass flicked with a fingernail', [[1, 1, 4], [2.32, 0.3, 2], [4.4, 0.12, 1]], { strike: 0.15, strikeTone: 9, release: 4 }),
    Bl('Brass Bowl', 'a hammered brass bowl struck on the rim', [[1, 1, 6, 1.3], [2.62, 0.5, 4, 2], [4.9, 0.3, 3], [7.6, 0.12, 2]], { strike: 0.2, strikeTone: 5, release: 6 }),
    Bl('Saw Blade', 'a circular saw blade hung up and struck: wild and clangy', [[1, 0.8, 3, 2], [1.43, 0.6, 2.8], [2.07, 0.6, 2.5, 3], [2.9, 0.45, 2], [3.84, 0.35, 1.6], [5.1, 0.2, 1.2]], { strike: 0.45, strikeTone: 5, bright: 0.8, release: 3 }),
    Bl('Pipe Chime', 'a length of copper pipe struck with a wrench', [[1, 1, 3], [2.76, 0.5, 1.8], [5.4, 0.3, 1.1], [8.93, 0.12, 0.6]], { strike: 0.4, strikeTone: 6, release: 3 }),
    Bl('Oil Drum', 'the end of an empty oil drum knocked with a fist', [[1, 1, 1.4], [1.59, 0.5, 1], [2.14, 0.35, 0.8], [2.65, 0.2, 0.6]], { strike: 0.5, strikeTone: 1.5, release: 1.2 }),
    Bl('Spoon on Glass', 'a teaspoon on a water glass, ringing for a toast', [[1, 1, 2.5, 1], [2.3, 0.35, 1.4], [4.1, 0.15, 0.8]], { strike: 0.3, strikeTone: 10, release: 2.5 }),
  ]],
  ['Fantasy Bells', [
    Bl('Fairy Bell', 'tiny, high and sparkling', [[1, 1, 1.6, 2.5], [2.76, 0.45, 1, 3.5], [5.4, 0.25, 0.6], [8.93, 0.1, 0.4]], { strike: 0.15, strikeTone: 10, release: 1.8 }),
    Bl('Wizard Chime', 'a magic chime with a shimmer that lingers', [[1, 1, 5, 1.4], [1.5, 0.4, 4, 2], [2.76, 0.4, 3.5, 2.6], [4.24, 0.2, 2.5]], { strike: 0.1, strikeTone: 6, release: 5 }),
    Bl('Crystal Cave', 'drips of glass echoing in a cave', [[1, 1, 3], [2.76, 0.5, 2], [5.4, 0.35, 1.5], [8.93, 0.2, 1], [13.3, 0.08, 0.6]], { strike: 0.2, strikeTone: 9, release: 3 }),
    Bl('Moon Bell', 'pale, hollow and far away', [[1, 1, 7, 0.4], [1.73, 0.35, 6, 0.6], [2.62, 0.25, 5], [3.81, 0.1, 3]], { strike: 0.04, strikeTone: 3, release: 7 }),
    Bl('Dragon Gong', 'a huge ancient gong that roars after the hit', [[0.5, 0.5, 14, 0.2], [1, 1, 12, 0.6], [1.47, 0.5, 10, 0.9, 0.3], [2.1, 0.45, 9, 0, 0.6], [2.9, 0.35, 8, 1.4, 0.9], [4, 0.25, 6, 0, 1.2]], { strike: 0.3, strikeTone: 1.5, bright: 0.6, release: 9, gain: 0.85 }),
    Bl('Elven Chime', 'silvery and pure, with a gentle bloom', [[1, 1, 5, 0.6, 0.15], [2, 0.4, 4, 0.9, 0.25], [3.01, 0.25, 3, 0, 0.35], [4.5, 0.1, 2]], { strike: 0.05, strikeTone: 7, release: 5 }),
    Bl('Snowfall Bells', 'a shaken snow globe of tiny bells', [[1, 0.7, 1.2, 6], [1.12, 0.6, 1.1, 8], [1.26, 0.55, 1, 10], [2.52, 0.4, 0.8], [3.4, 0.25, 0.6]], { strike: 0.4, strikeTone: 10, release: 1.5 }),
    Bl('Clockwork Fairy', 'a wind-up toy bell: bright, tinny and quick', [[1, 1, 0.7], [3.9, 0.4, 0.4], [8.1, 0.15, 0.25]], { strike: 0.35, strikeTone: 10, release: 0.7 }),
    Bl('Haunted Bell', 'a cracked old bell beating slowly in the dark', [[0.5, 0.5, 9, 0.6], [1, 0.8, 8, 1.1], [1.19, 0.6, 7, 1.7], [2.03, 1, 6, 0.9], [2.66, 0.3, 4], [3.1, 0.2, 3]], { strike: 0.2, strikeTone: 2.5, release: 8 }),
    Bl('Portal Chime', 'a shimmering gateway opening: slow beats and a rising halo', [[1, 1, 8, 0.5, 0.3], [1.5, 0.4, 7, 0.9, 0.6], [2.01, 0.4, 6, 1.4, 0.9], [3.02, 0.25, 5, 2, 1.2], [4.5, 0.1, 4, 0, 1.5]], { release: 8 }),
  ]],
  ['Keyboards & Combs', [
    Bl('Bell Lyra', 'marching-band lyre glockenspiel: aluminium bars, bright and cutting', [[1, 1, 2.2], [2.76, 0.35, 1.2], [5.4, 0.15, 0.6]], { strike: 0.3, strikeTone: 9, release: 2 }),
    Bl('Tubaphone', 'metal tubes laid out like a xylophone: hollow and quick', [[1, 1, 1.2], [2.76, 0.4, 0.7], [5.4, 0.2, 0.4]], { strike: 0.35, strikeTone: 7, release: 1.2 }),
    Bl('Dulcitone', 'a keyboard that hammers tuning forks: pure and gentle', [[1, 1, 3], [2, 0.04, 1.2], [6.27, 0.12, 0.4]], { strike: 0.1, strikeTone: 4, release: 3 }),
    Bl('Tuning Fork', 'one fork struck and held up: an almost pure tone', [[1, 1, 6], [2, 0.02, 2], [6.27, 0.05, 0.3]], { strike: 0.02, strikeTone: 3, release: 6 }),
    Bl('Music Box Comb', 'the steel comb of a music box, each tine plucked', [[1, 1, 1.8], [6.27, 0.25, 0.4], [17.55, 0.08, 0.15]], { strike: 0.2, strikeTone: 10, release: 1.8 }),
    Bl('Typophone', 'an early celesta of tuning forks in wooden boxes: soft and woody', [[1, 1, 2.4], [2, 0.12, 1.2], [6.27, 0.08, 0.3]], { strike: 0.12, strikeTone: 5, release: 2.4 }),
    Bl('Keyed Glockenspiel', 'a glockenspiel played from a little keyboard: dainty and clear', [[1, 1, 1.8], [2.76, 0.3, 1], [5.4, 0.12, 0.5]], { strike: 0.15, strikeTone: 8, release: 1.8 }),
    Bl('Gender Wayang', 'Balinese bronze keys over bamboo tubes, paired to beat against each other', [[1, 1, 3.5, 6], [2.4, 0.3, 2, 7], [4.2, 0.12, 1.2]], { strike: 0.2, strikeTone: 4, release: 3.5 }),
    Bl('Stone Chime', 'an ancient tuned stone slab (bianqing): dry, ringing and mysterious', [[1, 1, 1.8], [2.28, 0.45, 1.1], [3.68, 0.25, 0.7], [5.2, 0.1, 0.4]], { strike: 0.3, strikeTone: 3, release: 1.8 }),
    Bl('Glass Marimba', 'bars of thick glass struck with soft mallets', [[1, 1, 2.6], [3.93, 0.3, 1.2], [9.1, 0.1, 0.5]], { strike: 0.12, strikeTone: 7, release: 2.6 }),
  ]],
  ['Sea & Sky', [
    Bl('Buoy Bell', 'a sea buoy bell rocking on the waves', [[0.5, 0.5, 10, 0.3], [1, 1, 8, 0.5], [1.19, 0.5, 6], [2, 0.6, 5, 0.8], [2.66, 0.2, 3]], { strike: 0.2, strikeTone: 2, release: 8 }),
    Bl('Lighthouse Bell', 'a fog bell tolling slowly from the rocks', [[0.5, 0.6, 14, 0.2], [1, 1, 12, 0.3], [1.19, 0.55, 9], [1.5, 0.2, 7], [2, 0.8, 6, 0.5], [3, 0.15, 3]], { strike: 0.25, strikeTone: 1.8, release: 10, gain: 0.85 }),
    Bl('Raindrop Chime', 'single drops plinking on a metal roof', [[1, 1, 0.8], [2.76, 0.35, 0.4], [5.4, 0.15, 0.25]], { strike: 0.1, strikeTone: 9, release: 0.9 }),
    Bl('Seashell Chime', 'a string of shells clinking in the breeze', [[1, 0.8, 0.5], [1.37, 0.6, 0.4], [2.21, 0.4, 0.3], [3.4, 0.2, 0.2]], { strike: 0.5, strikeTone: 6, release: 0.6 }),
    Bl('Tide Bell', 'swells in slowly, like a wave rolling in', [[1, 1, 8, 0.4, 0.8], [2, 0.4, 7, 0.6, 1.2], [3, 0.2, 6, 0, 1.6], [4.5, 0.08, 4]], { strike: 0.01, strikeTone: 2, release: 8 }),
    Bl('Comet Ping', 'a bright ping that streaks upward', [[1, 1, 2], [2.76, 0.3, 1.2], [5.4, 0.1, 0.6]], { strike: 0.1, strikeTone: 8, bend: { cents: 500, time: 1.2 }, release: 2 }),
    Bl('Twinkle Star', 'tiny high bell with a fast sparkle', [[1, 1, 2.5, 7], [2, 0.4, 2, 9], [4.01, 0.15, 1.2]], { strike: 0.12, strikeTone: 10, release: 2.5 }),
    Bl('Nebula Gong', 'a vast gong cloud that blooms and drifts', [[0.5, 0.4, 14, 0.3, 0.5], [1, 1, 12, 0.5], [1.41, 0.4, 10, 0.8, 0.8], [2.16, 0.35, 8, 0, 1.1], [3.3, 0.2, 6, 1.2, 1.4]], { strike: 0.15, strikeTone: 1.5, bright: 0.5, release: 10, gain: 0.85 }),
    Bl('Rainbow Bell', 'a bright bell whose overtones fan out in colours', [[1, 1, 5, 0.8], [1.5, 0.35, 4.5, 1.6], [2, 0.4, 4, 2.4], [2.5, 0.25, 3.5, 3.2], [3, 0.2, 3, 4]], { strike: 0.08, strikeTone: 6, release: 5 }),
    Bl('Sunset Chime', 'warm and golden, fading slowly', [[1, 1, 7, 0.5, 0.2], [2, 0.35, 6, 0.7], [3, 0.2, 4.5], [4, 0.08, 3]], { strike: 0.04, strikeTone: 3, release: 7 }),
  ]],
];

const build = (defs: [string, SynthSound[]][]): Cat[] => defs.map(([name, sounds]) => ({ name, sounds }));

/**
 * “Recorded”: real CC0 instruments (VCSL), multisampled — a recording every 2 semitones where the library has one,
 * every zone retuned so it sits exactly on the 432 grid. The files are fetched the first time the sound is clicked.
 */
export const RECORDED_SYNTH_CATEGORY = 'Recorded';
type Zone = (typeof RECORDED_KEYS)[string][number]['zones'][number];
const zone = (z: Zone) => ({ note: z.note, assetId: z.id, file: z.file, ...(z.loopEnd !== undefined ? { loopStart: z.loopStart, loopEnd: z.loopEnd } : {}) });
const sampled = (name: string, zones: Zone[], release: number, cutoff = 20000): SynthParams => ({
  preset: name, wave: 'sine', wave2: 'none', detune2: 0, octave2: 0, mix2: 0, sub: 0,
  attack: 0.003, decay: 1, sustain: 1, release, cutoff, resonance: 0.0001, filterEnv: 0, gain: 0.9,
  sample: { zones: zones.map(zone) },
});
const recordedCategory = (family: SynthFamily): Cat => ({
  name: RECORDED_SYNTH_CATEGORY,
  sounds: (RECORDED_KEYS[family] ?? []).map((r) => ({
    key: r.name, name: r.name, desc: r.desc,
    params: sampled(r.name, r.zones, family === 'synthpad' ? 0.9 : r.loop ? 0.25 : 0.6),
  })),
});

/**
 * “Lo-fi”: ONE recording stretched over the whole keyboard (the classic sampler sound — further from its note, the
 * slower/faster and wobblier it gets), softened a little. Reuses the recorded files (nothing extra to download),
 * except the didgeridoo drone. Still exactly on the 432 grid: the recording sits on its 432 note.
 */
export const LOFI_CATEGORY = 'Lo-fi';
const LOFI: Partial<Record<SynthFamily, [name: string, desc: string, family: string, instrument: string, near: number][]>> = {
  keys: [
    ['Lo-fi Grand', 'one grand-piano note, stretched', 'keys', 'Concert Grand', 60],
    ['Dusty Upright', 'one upright-piano note, stretched', 'keys', 'Upright Piano', 60],
    ['Tape FM Piano', 'one FM electric-piano note, stretched', 'keys', 'FM Tine Piano', 60],
    ['Wobble Vibes', 'one vibraphone note, stretched', 'keys', 'Vibraphone', 64],
    ['Woody Stretch', 'one low marimba note, stretched', 'synthbass', 'Marimba Low', 55],
    ['Crate Harpsichord', 'one harpsichord note, stretched', 'keys', 'Harpsichord', 60],
    ['Toy Bells', 'one hand-bell note, stretched', 'keys', 'Hand Bells', 72],
    ['Lo-fi Harp', 'one harp note, stretched', 'keys', 'Concert Harp', 60],
    ['Zither Dust', 'one zither note, stretched', 'keys', 'Dan Tranh Zither', 62],
  ],
  synthpad: [
    ['Lo-fi Strings', 'one violin-section note, stretched', 'synthpad', 'Violin Ensemble', 67],
    ['Cello Smear', 'one cello-section note, stretched', 'synthpad', 'Cello Ensemble', 50],
    ['Tape Flute', 'one flute note, stretched', 'synthpad', 'Concert Flute', 72],
    ['Hazy Clarinet', 'one clarinet note, stretched', 'synthpad', 'Clarinet', 62],
    ['Warped Oboe', 'one oboe note, stretched', 'synthpad', 'Oboe', 70],
    ['Faded Horn', 'one French-horn note, stretched', 'synthpad', 'French Horn', 53],
    ['Dusty Organ', 'one chamber-organ note, stretched', 'synthpad', 'Soft Chamber Organ', 60],
    ['Recorder Haze', 'one recorder note, stretched', 'synthpad', 'Recorder Consort', 72],
    ['Didgeridoo Drone', 'real didgeridoo drone, stretched', 'lofi', 'Didgeridoo', 0],
  ],
};
const lofiCategory = (family: SynthFamily): Cat => ({
  name: LOFI_CATEGORY,
  sounds: (LOFI[family] ?? []).map(([name, desc, fam, inst, near]) => {
    const r = RECORDED_KEYS[fam]?.find((x) => x.name === inst);
    if (!r) throw new Error(`Lo-fi “${name}”: no recorded “${inst}”`);
    const z = r.zones.reduce((a, b) => (Math.abs(b.note - near) < Math.abs(a.note - near) ? b : a));
    return { key: name, name, desc, params: sampled(name, [z], family === 'synthpad' ? 0.9 : 0.5, 5500) };
  }),
});

/** The Bells library: recorded categories (their `cat` in the manifest) between the modelled ones. */
const RECORDED_BELL_RELEASE: Record<string, number> = { 'Recorded Bells': 4, 'Struck Metal': 3, 'Recorded Gongs': 8 };
const recordedBells = (cat: string): [string, SynthSound[]] => [cat, (RECORDED_KEYS.bells ?? []).filter((r) => r.cat === cat).map((r) => ({
  key: r.name, name: r.name, desc: `${r.desc} (recording)`, params: sampled(r.name, r.zones, RECORDED_BELL_RELEASE[cat] ?? 4),
}))];
const modelled = (name: string) => BELL_SYNTH.find(([n]) => n === name)!;
const BELLS: [string, SynthSound[]][] = [
  recordedBells('Recorded Bells'), modelled('Ancient Bells'), modelled('Temples & Towers'), modelled('World Bells'),
  recordedBells('Recorded Gongs'), modelled('World Gongs'), recordedBells('Struck Metal'), modelled('Dream Bells'),
  modelled('Hand & Orchestral'), modelled('Chimes & Gongs'), modelled('Synth Bells'),
  modelled('Folk & Ritual'), modelled('Clocks & Signals'), modelled('Ambient Bells'),
  modelled('Steel & Glass'), modelled('Fantasy Bells'),
  modelled('Keyboards & Combs'), modelled('Sea & Sky'),
];

export const SYNTH_LIBRARIES: Record<SynthFamily, { label: string; categories: Cat[]; sounds: SynthSound[]; audition: number[] }> = {
  synthbass: { label: 'Bass', categories: build(BASS), sounds: [], audition: [33] }, // A1
  keys: { label: 'Keys', categories: build(KEYS), sounds: [], audition: [57, 60, 64] }, // A minor chord
  synthpad: { label: 'Pad', categories: build(PADS), sounds: [], audition: [57, 60, 64] },
  bells: { label: 'Bells', categories: build(BELLS), sounds: [], audition: [60] }, // one bell: C4
};
for (const f of SYNTH_FAMILIES) {
  if (RECORDED_KEYS[f]?.length && f !== 'bells') SYNTH_LIBRARIES[f].categories.push(recordedCategory(f)); // bells sorts its own
  if (LOFI[f]) SYNTH_LIBRARIES[f].categories.push(lofiCategory(f));
}
for (const l of Object.values(SYNTH_LIBRARIES)) l.sounds = l.categories.flatMap((c) => c.sounds);

const BASS_PRESETS = ['Deep Bass', 'Round Sub', 'Solid Bass', 'Pluck Bass'];

/** Which library a synth track browses: the one it chose from, else by its sound or its name. */
export function synthFamilyOf(t: Track): SynthFamily {
  const s = t.synth;
  if (s?.role) return s.role;
  if (s) for (const f of SYNTH_FAMILIES) if (SYNTH_LIBRARIES[f].sounds.some((x) => x.key === s.preset)) return f;
  if (BASS_PRESETS.includes(s?.preset ?? '') || /bass|sub/i.test(t.name)) return 'synthbass';
  if (/pad|string|choir|drone/i.test(t.name)) return 'synthpad';
  if (/bell|gong|chime/i.test(t.name)) return 'bells';
  return 'keys';
}

export function synthCategoryOf(key: string | null, family: SynthFamily): string {
  if (key?.startsWith('custom:')) return 'Custom';
  return SYNTH_LIBRARIES[family].categories.find((c) => c.sounds.some((x) => x.key === key))?.name ?? SYNTH_LIBRARIES[family].categories[0].name;
}

/** The sound with its library recorded, so the track keeps browsing the same library. */
export function withSynthSound(params: SynthParams, family: SynthFamily, key: string): SynthParams {
  return { ...structuredClone(params), preset: key, role: family };
}
