import { uid, uuid } from '../core/ids';
import { DRUM_KITS, makeTrack, SYNTH_PRESETS } from '../core/project';
import { equalSlices, slicePads } from '../core/slicer';
import { migrateProject } from '../core/migrate';
import type { DrumClip, MidiClip, MidiNote, Project, Section, Track } from '../core/types';
import { encodeWav } from '../dsp/wav';
import { addAsset } from './assets';
import { createDemoProject } from './demo';

/**
 * Short, fully editable demo songs, each showing a different workflow. All sounds are synthesized in the
 * browser (no third-party samples); see SOUNDS.md.
 */
export const DEMOS: Record<string, { blurb: string; make: () => Promise<Project> }> = {
  'Golden Hour': { blurb: '440 Hz sources converted to 432 · sampler · audio clip', make: createDemoProject },
  'Spice Route': { blurb: 'Hand-percussion kit · swing · sections · automated filter-style transition', make: spiceRoute },
  'Chop Shop': { blurb: 'A synthesized break chopped into pads and re-sequenced · tempo-matched slices', make: chopShop },
  'Late Night': { blurb: 'Warm keys, pluck bass, acoustic kit · compressor, reverb and delay sends', make: lateNight },
};

const SR = 44100;
const notes = (list: [number, number, number, number?][]): MidiNote[] =>
  list.map(([pitch, start, length, vel]) => ({ id: uid('n'), pitch, start, length, velocity: vel ?? 96 }));
const midi = (trackId: string, name: string, start: number, length: number, n: MidiNote[], swing?: number): MidiClip =>
  ({ id: uid('clp'), type: 'midi', trackId, name, start, length, notes: n, swing });
const row = (on: number[], v = 1) => Array.from({ length: 16 }, (_, i) => (on.includes(i) ? v : 0));
const drumClip = (t: Track, name: string, start: number, length: number, rows: Record<number, number[]>, swing?: number): DrumClip => {
  const steps = Array.from({ length: t.drums!.pads.length }, (_, i) => rows[i] ?? new Array(16).fill(0));
  return { id: uid('clp'), type: 'drums', trackId: t.id, name, start, length, steps, patternOffset: 0, swing };
};
const section = (name: string, start: number, length: number, color: string): Section => ({ id: uid('sec'), name, start, length, color });
function base(name: string, bpm: number, tracks: Track[]): Project {
  const now = Date.now();
  return migrateProject({
    id: uuid(), name: `Demo · ${name}`, bpm, beatsPerBar: 4, tuning: { a4: 432, temperament: '12-TET' },
    loop: { enabled: false, start: 0, end: 16 }, tracks, clips: [], createdAt: now, updatedAt: now, version: 2,
  });
}

async function spiceRoute(): Promise<Project> {
  const perc = makeTrack('drums', 0, 'Hand percussion');
  perc.drums!.pads = DRUM_KITS['Hand Percussion']();
  perc.drums!.kit = { name: 'Hand Percussion', provenance: 'synthesized', author: '432 Studio' };
  const bass = makeTrack('synth', 1, 'Sub');
  bass.synth = { ...SYNTH_PRESETS['Round Sub'] };
  const keys = makeTrack('synth', 2, 'Warm keys');
  keys.synth = { ...SYNTH_PRESETS['Warm Keys'] };
  keys.volume = 0.65; keys.fx!.sendReverb = 0.25;
  const p = base('Spice Route', 104, [perc, bass, keys]);
  // pads: 0 conga hi, 1 conga lo, 2 bongo, 3 djembe, 4 shaker, 5 tambourine, 6 clave, 7 cowbell
  const groove = { 0: row([2, 6, 10, 11, 14], 0.85), 1: row([3, 7, 12, 15], 0.8), 3: row([0, 8], 1), 4: row([0, 2, 4, 6, 8, 10, 12, 14], 0.45), 6: row([0, 3, 6, 10, 12], 0.7) };
  const full = { ...groove, 2: row([1, 5, 9, 13], 0.6), 5: row([4, 12], 0.5), 7: row([0, 8], 0.4) };
  const roots = [50, 50, 46, 48];
  const chords = [[62, 65, 69], [62, 65, 69], [58, 62, 65], [60, 64, 67]];
  const bl: [number, number, number, number?][] = [];
  const kl: [number, number, number, number?][] = [];
  for (let bar = 0; bar < 4; bar++) {
    const r = roots[bar] - 12, b = bar * 4;
    bl.push([r, b, 1.25, 110], [r, b + 1.5, 0.5, 90], [r + 7, b + 2.5, 0.5, 90], [r, b + 3, 0.75, 100]);
    for (const n of chords[bar]) kl.push([n, b, 1.5, 74], [n, b + 1.75, 0.5, 60], [n, b + 2.5, 1.25, 70]);
  }
  p.clips = [
    drumClip(perc, 'Intro groove', 0, 16, groove, 0.3),
    drumClip(perc, 'Full groove', 16, 16, full, 0.3),
    drumClip(perc, 'Break', 32, 8, { 4: row([0, 2, 4, 6, 8, 10, 12, 14], 0.4), 6: row([0, 6, 12], 0.6) }, 0.3),
    drumClip(perc, 'Full groove', 40, 16, full, 0.3),
    midi(keys.id, 'Keys', 0, 16, notes(kl), 0.3),
    midi(keys.id, 'Keys', 16, 16, notes(kl), 0.3),
    midi(keys.id, 'Keys', 32, 8, notes(kl.filter((n) => n[1] < 8)), 0.3),
    midi(keys.id, 'Keys', 40, 16, notes(kl), 0.3),
    midi(bass.id, 'Sub', 16, 16, notes(bl), 0.3),
    midi(bass.id, 'Sub', 40, 16, notes(bl), 0.3),
  ];
  p.sections = [section('Intro', 0, 16, '#7c6cf0'), section('Groove', 16, 16, '#3fb68b'), section('Break', 32, 8, '#e0a43a'), section('Groove 2', 40, 16, '#e05a7a')];
  // transition: keys darken and wash into reverb across the break, then snap back
  keys.automation = [
    { id: uid('aut'), param: 'eqHigh', points: [{ beat: 0, value: 0 }, { beat: 32, value: 0 }, { beat: 39.75, value: -14 }, { beat: 40, value: 0 }], visible: true },
    { id: uid('aut'), param: 'sendReverb', points: [{ beat: 32, value: 0.25 }, { beat: 39.75, value: 0.8 }, { beat: 40, value: 0.25 }], visible: true },
  ];
  perc.automation = [{ id: uid('aut'), param: 'volume', points: [{ beat: 0, value: 0.2 }, { beat: 15, value: 0.8 }], visible: true }];
  return p;
}

/** Original synthesized 2-bar break (kick / snare / hats with some ghost notes) at `bpm`. */
function breakLoop(bpm: number): Blob {
  const spb = 60 / bpm, len = Math.round(8 * spb * SR);
  const x = new Float32Array(len);
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const hit = (beat: number, kind: 'k' | 's' | 'h' | 'g') => {
    const s0 = Math.round(beat * spb * SR);
    const n = Math.min(len - s0, Math.round((kind === 'k' ? 0.35 : kind === 'h' ? 0.06 : 0.2) * SR));
    let ph = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let v = 0;
      if (kind === 'k') { ph += (2 * Math.PI * (50 + 120 * Math.exp(-t * 30))) / SR; v = Math.sin(ph) * Math.exp(-t * 9); }
      else if (kind === 's' || kind === 'g') { ph += (2 * Math.PI * 190) / SR; const nz = rnd(); v = (0.5 * Math.sin(ph) * Math.exp(-t * 30) + 0.6 * nz * Math.exp(-t * 18)) * (kind === 'g' ? 0.3 : 1); }
      else { const nz = rnd(); lp = nz - lp * 0.6; v = 0.25 * lp * Math.exp(-t * 60); }
      x[s0 + i] += v * 0.7;
    }
  };
  const pat: [number, 'k' | 's' | 'h' | 'g'][] = [[0, 'k'], [1, 's'], [1.75, 'g'], [2.5, 'k'], [3, 's'], [3.5, 'k'], [4, 'k'], [4.75, 'g'], [5, 's'], [6.25, 'k'], [6.5, 'k'], [7, 's'], [7.75, 'g']];
  for (let b = 0; b < 8; b += 0.5) pat.push([b, 'h']);
  for (const [b, k] of pat) hit(b, k);
  return new Blob([encodeWav([x], SR, 16)], { type: 'audio/wav' });
}

async function chopShop(): Promise<Project> {
  const srcBpm = 96;
  const loop = await addAsset(breakLoop(srcBpm), 'Synth break 96 BPM (original).wav');
  const drums = makeTrack('drums', 0, 'Chopped break');
  const dur = loop.duration;
  drums.drums!.slicer = { assetId: loop.id, name: 'Synth break', markers: equalSlices(dur, 16), sourceBpm: srcBpm, bars: 2, start: 0, end: dur };
  drums.drums!.pads = slicePads(drums.drums!.slicer, dur, 16);
  drums.drums!.kit = { name: 'Synth break slices', provenance: 'synthesized', author: '432 Studio' };
  const bass = makeTrack('synth', 1, 'Solid bass');
  bass.synth = { ...SYNTH_PRESETS['Solid Bass'] };
  const p = base('Chop Shop', 88, [drums, bass]);
  // straight replay of slices 1-8 then a re-ordered chop
  const straight: Record<number, number[]> = {};
  for (let i = 0; i < 8; i++) straight[i] = row([i * 2], 1);
  const chop: Record<number, number[]> = { 0: row([0, 6], 1), 1: row([4], 1), 2: row([3, 14], 0.8), 3: row([10], 1), 4: row([8], 1), 6: row([12], 1), 7: row([2], 0.6) };
  p.clips = [
    drumClip(drums, 'Slices', 0, 8, straight),
    drumClip(drums, 'Chop', 8, 8, chop),
    drumClip(drums, 'Chop', 16, 8, chop),
    midi(bass.id, 'Bass', 8, 16, notes([[33, 0, 0.75, 110], [33, 1.5, 0.5], [36, 2.5, 0.5], [31, 4, 1.5, 110], [31, 6, 0.5], [33, 8, 0.75, 110], [33, 9.5, 0.5], [40, 10.5, 0.5], [38, 12, 2, 105]])),
  ];
  p.sections = [section('Source', 0, 8, '#4aa3df'), section('Chop', 8, 16, '#e05a7a')];
  return p;
}

async function lateNight(): Promise<Project> {
  const kit = makeTrack('drums', 0, 'Acoustic kit');
  kit.drums!.pads = DRUM_KITS.Acoustic();
  kit.drums!.kit = { name: 'Acoustic', provenance: 'synthesized', author: '432 Studio' };
  kit.fx!.comp = { on: true, threshold: -20, ratio: 4, attack: 0.005, release: 0.15, makeup: 4 };
  kit.fx!.sendReverb = 0.12;
  const bass = makeTrack('synth', 1, 'Pluck bass');
  bass.synth = { ...SYNTH_PRESETS['Pluck Bass'] };
  bass.fx!.eq.low = 3;
  const keys = makeTrack('synth', 2, 'Warm keys');
  keys.synth = { ...SYNTH_PRESETS['Warm Keys'] };
  keys.volume = 0.6; keys.pan = -0.1;
  keys.fx!.sendReverb = 0.35; keys.fx!.sendDelay = 0.2;
  const p = base('Late Night', 82, [kit, bass, keys]);
  p.master!.delayBeats = 0.75;
  // pads: 0 kick, 1 snare, 2 rim, 3 hat, 4 open hat, 5 ride, 6 crash, 7 tom
  const beat = { 0: row([0, 7, 10], 1), 1: row([4, 12], 0.85), 2: row([15], 0.4), 3: row([0, 2, 4, 6, 8, 10, 12, 14], 0.55), 4: row([14], 0.4) };
  const chords = [[57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71]];
  const kl: [number, number, number, number?][] = [];
  const bl: [number, number, number, number?][] = [];
  chords.forEach((c, bar) => {
    for (const n of c) kl.push([n, bar * 4, 1.75, 70], [n, bar * 4 + 2.5, 1.25, 62]);
    const r = c[0] - 24;
    bl.push([r, bar * 4, 0.75, 105], [r, bar * 4 + 1.5, 0.5, 85], [r + 7, bar * 4 + 2.5, 0.5, 90], [r + 12, bar * 4 + 3.5, 0.25, 80]);
  });
  p.clips = [
    drumClip(kit, 'Beat', 0, 16, beat, 0.55), drumClip(kit, 'Beat', 16, 16, { ...beat, 6: row([0], 0.7) }, 0.55),
    midi(keys.id, 'Keys', 0, 16, notes(kl), 0.55), midi(keys.id, 'Keys', 16, 16, notes(kl), 0.55),
    midi(bass.id, 'Bass', 0, 16, notes(bl), 0.55), midi(bass.id, 'Bass', 16, 16, notes(bl), 0.55),
  ];
  p.sections = [section('A', 0, 16, '#7c6cf0'), section('A2', 16, 16, '#3fb68b')];
  return p;
}
