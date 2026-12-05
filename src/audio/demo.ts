import { uid, uuid } from '../core/ids';
import { makeTrack, SYNTH_PRESETS } from '../core/project';
import { midiToFreq } from '../core/tuning';
import type { AudioClip, DrumClip, MidiClip, MidiNote, Project } from '../core/types';
import { encodeWav } from '../dsp/wav';
import { addAsset } from './assets';

/** Demo source material is synthesised deterministically, *deliberately at A4 = 440 Hz*, so the
 * demo shows the sampler and the audio-clip 440 → 432 conversion working. Same bytes → same asset id. */
const SR = 44100;

function bell440(): Blob {
  const dur = 2.5, n = Math.round(dur * SR);
  const x = new Float32Array(n);
  const f = midiToFreq(69, 440);
  const partials: [number, number, number][] = [[1, 0.6, 1.6], [2, 0.25, 0.9], [3, 0.12, 0.6], [4.2, 0.06, 0.35]];
  for (const [r, a, d] of partials) for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * r * t) * Math.min(1, t / 0.003);
  }
  return new Blob([encodeWav([x], SR, 16)], { type: 'audio/wav' });
}

function pluckArp440(bpm: number): Blob {
  const beats = 16, spb = 60 / bpm;
  const n = Math.round((beats * spb + 1.2) * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const chords = [[57, 60, 64, 69], [53, 57, 60, 65], [55, 60, 64, 67], [55, 59, 62, 67]];
  for (let bar = 0; bar < 4; bar++) {
    const ch = chords[bar];
    const seq = [ch[0], ch[1], ch[2], ch[3], ch[2] + 12, ch[3], ch[2], ch[1]];
    seq.forEach((note, k) => {
      const start = Math.round((bar * 4 + k * 0.5) * spb * SR);
      const f = midiToFreq(note, 440);
      const pan = k % 2 ? 0.35 : -0.35;
      const len = Math.min(n - start, Math.round(1.4 * SR));
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        let s = 0;
        for (let h = 1; h <= 7; h++) s += (1 / h) * Math.exp(-t * (2.2 + h * 1.6)) * Math.sin(2 * Math.PI * f * h * t);
        s *= 0.16 * Math.min(1, t / 0.002);
        L[start + i] += s * (1 - pan);
        R[start + i] += s * (1 + pan);
      }
    });
  }
  return new Blob([encodeWav([L, R], SR, 16)], { type: 'audio/wav' });
}

const notes = (list: [number, number, number, number?][]): MidiNote[] =>
  list.map(([pitch, start, length, vel]) => ({ id: uid('n'), pitch, start, length, velocity: vel ?? 96 }));

export async function createDemoProject(): Promise<Project> {
  const bpm = 90;
  const bell = await addAsset(bell440(), 'Bell A4 (440 Hz source).wav');
  const arp = await addAsset(pluckArp440(bpm), 'Pluck arpeggio (440 Hz source).wav');

  const drums = makeTrack('drums', 0, 'Drums');
  const bass = makeTrack('synth', 1, 'Bass');
  bass.synth = { ...SYNTH_PRESETS['Deep Bass'] };
  bass.volume = 0.75;
  const keys = makeTrack('synth', 2, 'Keys');
  keys.synth = { ...SYNTH_PRESETS['Soft Keys'] };
  keys.volume = 0.6;
  keys.pan = -0.15;
  const bellT = makeTrack('sampler', 3, 'Bell');
  bellT.sampler = { assetId: bell.id, sampleName: bell.name, rootNote: 69, sourceTuning: '440', fineCents: 0, rootConfirmed: true, attack: 0.002, release: 0.6, gain: 0.55 };
  bellT.pan = 0.2;
  const audio = makeTrack('audio', 4, 'Pluck (audio)');
  audio.volume = 0.7;

  const pads = drums.drums!.pads.length;
  const row = (on: number[], v = 1) => Array.from({ length: 16 }, (_, i) => (on.includes(i) ? v : 0));
  const patA: number[][] = Array.from({ length: pads }, () => new Array(16).fill(0));
  patA[0] = row([0, 7, 8, 10]); patA[1] = row([4, 12], 0.9); patA[3] = row([0, 2, 4, 6, 8, 10, 12, 14], 0.55);
  patA[5] = row([1, 3, 5, 7, 9, 11, 13, 15], 0.35);
  const patB = patA.map((r) => [...r]);
  patB[2] = row([4, 12], 0.7); patB[4] = row([14], 0.5); patB[7] = row([0, 7, 10], 0.9);
  const d1: DrumClip = { id: uid('clp'), type: 'drums', trackId: drums.id, name: 'Groove A', start: 0, length: 16, steps: patA, patternOffset: 0 };
  const d2: DrumClip = { id: uid('clp'), type: 'drums', trackId: drums.id, name: 'Groove B', start: 16, length: 16, steps: patB, patternOffset: 0 };

  const roots = [45, 41, 36, 43];
  const bassNotes: [number, number, number, number?][] = [];
  for (let bar = 0; bar < 8; bar++) {
    const r = roots[bar % 4] - 12, b = bar * 4;
    bassNotes.push([r, b, 1.4, 110], [r, b + 1.5, 0.45, 90], [r, b + 2, 0.9, 100], [r + 12, b + 3, 0.45, 85], [r, b + 3.5, 0.45, 90]);
  }
  const chords = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
  const keyNotes: [number, number, number, number?][] = [];
  for (let bar = 0; bar < 8; bar++) for (const p of chords[bar % 4]) keyNotes.push([p, bar * 4, 2.4, 78], [p, bar * 4 + 2.5, 1.4, 66]);
  const melody: [number, number, number, number?][] = [
    [76, 0, 1.5], [74, 1.5, 0.5], [72, 2, 2], [77, 4, 1.5], [76, 5.5, 0.5], [72, 6, 2],
    [79, 8, 1], [76, 9, 1], [72, 10, 2], [74, 12, 1.5], [71, 13.5, 0.5], [67, 14, 2],
  ];
  const mk = (trackId: string, name: string, start: number, length: number, n: MidiNote[]): MidiClip => ({ id: uid('clp'), type: 'midi', trackId, name, start, length, notes: n });
  const arpClip: AudioClip = {
    id: uid('clp'), type: 'audio', trackId: audio.id, name: 'Pluck arpeggio', start: 16, length: 16, assetId: arp.id, offset: 0,
    gainDb: -1, fadeIn: 0.005, fadeOut: 0.4, pitchClass: 'pitched', sourceTuning: '440', convert440: true, manualCents: 0,
    estimate: null, recorded: false,
  };
  const now = Date.now();
  return {
    id: uuid(), name: 'Demo · Golden Hour', bpm, beatsPerBar: 4, tuning: { a4: 432, temperament: '12-TET' },
    loop: { enabled: false, start: 0, end: 16 },
    tracks: [drums, bass, keys, bellT, audio],
    clips: [
      d1, d2,
      mk(bass.id, 'Bassline', 0, 32, notes(bassNotes)),
      mk(keys.id, 'Chords', 0, 32, notes(keyNotes)),
      mk(bellT.id, 'Bell melody', 16, 16, notes(melody)),
      arpClip,
    ],
    createdAt: now, updatedAt: now, version: 1,
  };
}
