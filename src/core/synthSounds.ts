import type { SynthParams, Track } from './types';
import { SYNTH_PRESETS } from './project';
import { RECORDED_KEYS } from './recordedKeys';

/**
 * Sound libraries for synth tracks (Bass, Keys, Pads), browsed like the drum pads: category chips, 9 sounds each,
 * click to preview, double-click to keep, plus 9 Custom slots that sync to the account.
 * Every sound is a set of synth parameters — notes still come from the clip and stay on the A4 = 432 Hz grid.
 * Names are original (no brands) and never shared with another instrument, drum sounds included.
 */
export type SynthFamily = 'synthbass' | 'keys' | 'synthpad';
export const SYNTH_FAMILIES: SynthFamily[] = ['synthbass', 'keys', 'synthpad'];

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

export const SYNTH_LIBRARIES: Record<SynthFamily, { label: string; categories: Cat[]; sounds: SynthSound[]; audition: number[] }> = {
  synthbass: { label: 'Bass', categories: build(BASS), sounds: [], audition: [33] }, // A1
  keys: { label: 'Keys', categories: build(KEYS), sounds: [], audition: [57, 60, 64] }, // A minor chord
  synthpad: { label: 'Pad', categories: build(PADS), sounds: [], audition: [57, 60, 64] },
};
for (const f of SYNTH_FAMILIES) {
  if (RECORDED_KEYS[f]?.length) SYNTH_LIBRARIES[f].categories.push(recordedCategory(f));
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
