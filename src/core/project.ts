import { uid, uuid } from './ids';
import { audioClipCentsOf, clipStretch } from './audioSpec';
import { defaultFx, migrateProject, migrateTrack } from './migrate';
import { newFx, withPreset } from './padFx';
import { LIBRARIES, familyOf, withSound } from './padSounds';
import type {
  AudioClip, Clip, DrumClip, DrumPad, MidiClip, Project, SamplerParams, SynthParams, Track, TrackFx, TrackKind,
} from './types';

export const TRACK_COLORS = ['#e8b04a', '#5cc8a8', '#7a9cf0', '#e0718a', '#b48cf0', '#6fc3e8', '#f08a5c', '#9bd35a'];

export const SYNTH_PRESETS: Record<string, SynthParams> = {
  'Deep Bass': {
    preset: 'Deep Bass', wave: 'sawtooth', wave2: 'square', detune2: -7, octave2: 0, mix2: 0.35, sub: 0.6,
    attack: 0.005, decay: 0.25, sustain: 0.55, release: 0.12, cutoff: 420, resonance: 4, filterEnv: 900, gain: 0.55,
  },
  'Soft Keys': {
    preset: 'Soft Keys', wave: 'triangle', wave2: 'sine', detune2: 3, octave2: 1, mix2: 0.3, sub: 0,
    attack: 0.004, decay: 0.9, sustain: 0.25, release: 0.45, cutoff: 3800, resonance: 0.8, filterEnv: 1800, gain: 0.45,
  },
  'Warm Pad': {
    preset: 'Warm Pad', wave: 'sawtooth', wave2: 'sawtooth', detune2: 9, octave2: 0, mix2: 0.6, sub: 0,
    attack: 0.6, decay: 1.2, sustain: 0.75, release: 1.4, cutoff: 1500, resonance: 1, filterEnv: 600, gain: 0.25,
  },
  'Warm Keys': {
    preset: 'Warm Keys', wave: 'sine', wave2: 'sine', detune2: 4, octave2: 1, mix2: 0.12, sub: 0,
    attack: 0.003, decay: 1.6, sustain: 0.35, release: 0.6, cutoff: 5200, resonance: 0.5, filterEnv: 1200, gain: 0.5,
    fm: { ratio: 1, index: 1.6, sustainIndex: 0.25, decay: 0.9 },
  },
  'Round Sub': {
    preset: 'Round Sub', wave: 'sine', wave2: 'triangle', detune2: 0, octave2: 0, mix2: 0.25, sub: 0,
    attack: 0.004, decay: 0.3, sustain: 0.85, release: 0.09, cutoff: 900, resonance: 0.5, filterEnv: 300, gain: 0.7,
  },
  'Solid Bass': {
    preset: 'Solid Bass', wave: 'sawtooth', wave2: 'square', detune2: 5, octave2: -1, mix2: 0.4, sub: 0.5,
    attack: 0.003, decay: 0.18, sustain: 0.7, release: 0.08, cutoff: 650, resonance: 2.5, filterEnv: 1400, gain: 0.55,
  },
  'Pluck Bass': {
    preset: 'Pluck Bass', wave: 'square', wave2: 'sawtooth', detune2: -6, octave2: 0, mix2: 0.3, sub: 0.35,
    attack: 0.002, decay: 0.22, sustain: 0.15, release: 0.1, cutoff: 380, resonance: 6, filterEnv: 2600, gain: 0.55,
  },
  'Pure Sine': {
    preset: 'Pure Sine', wave: 'sine', wave2: 'none', detune2: 0, octave2: 0, mix2: 0, sub: 0,
    attack: 0.01, decay: 0.1, sustain: 1, release: 0.05, cutoff: 20000, resonance: 0.0001, filterEnv: 0, gain: 0.5,
  },
};

export function defaultSampler(): SamplerParams {
  return {
    assetId: null, sampleName: '', rootNote: 60, sourceTuning: 'unknown', fineCents: 0, rootConfirmed: false,
    attack: 0.003, release: 0.3, gain: 0.8,
  };
}

const pad = (name: string, voice: DrumPad['voice'], pitched: boolean, rootNote: number, decay: number, gain = 0.8): DrumPad => ({
  id: uid('pad'), name, voice, pitched, rootNote, tuneCents: 0, gain, decay, assetId: null, sourceTuning: '432',
});

/** Built-in kits; every sound is synthesized in the browser (see SOUNDS.md for provenance).
 *  New kits start with every drum that has a note on the A4 = 432 Hz grid (“All beats at 432”); kits saved in
 *  earlier projects are left as they were. */
export const DRUM_KITS: Record<string, () => DrumPad[]> = {
  Electronic: () => defaultDrumPads(),
  Acoustic: () => [
    pad('Kick', 'akick', true, 34, 0.38), // on the 432 grid at A#1 (58.27 Hz), 8 ¢ from its designed 58 Hz
    pad('Snare', 'asnare', false, 38, 0.2),
    pad('Rim', 'rim', false, 37, 0.05, 0.7),
    { ...pad('Hat', 'ahat', false, 42, 0.07, 0.6), choke: 1 },
    { ...pad('Open Hat', 'ahat', false, 46, 0.45, 0.55), choke: 1 },
    pad('Ride', 'ride', false, 51, 1.4, 0.5),
    pad('Crash', 'crash', false, 49, 2.2, 0.55),
    pad('Tom', 'tom', true, 45, 0.45),
  ],
  'Hand Percussion': () => [
    pad('Conga Hi', 'conga', true, 64, 0.28),
    pad('Conga Lo', 'conga', true, 57, 0.34),
    pad('Bongo', 'bongo', true, 71, 0.16, 0.75),
    pad('Djembe', 'djembe', true, 43, 0.4, 0.9),
    pad('Shaker', 'shaker', false, 70, 0.12, 0.6),
    pad('Tambourine', 'tambourine', false, 54, 0.3, 0.5),
    pad('Clave', 'clave', true, 87, 0.06, 0.6),
    pad('Cowbell', 'cowbell', true, 77, 0.3, 0.45),
  ],
  /** one drop / rockers / steppers: the electronic kit's pads, each set to a sound from its Reggae category */
  Reggae: () => kitFrom({ Kick: 'One Drop', Snare: 'Cross Stick', Clap: 'Skank Clap', 'Closed Hat': 'Steppers Hat', 'Open Hat': 'Flying Hat', Shaker: 'Nyah Shaker', Tom: 'Funde', '808': 'Dub Sub' }),
  // real recordings (each pad's Recorded category, CC0 — fetched the first time the kit is chosen)
  'Recorded Studio': () => kitFrom({ Kick: 'Muted Bass Drum', Snare: 'Live Snare', Clap: 'Group Claps', 'Closed Hat': 'Live Hat', 'Open Hat': 'Live Open Hat', Shaker: 'Live Shaker', Tom: 'Live High Tom', '808': 'Deep Bass Drum' }),
  'Recorded Orchestra': () => kitFrom({ Kick: 'Concert Boom', Snare: 'Rope Snare High', Clap: 'Slapstick', 'Closed Hat': 'Foot Hat', 'Open Hat': 'Suspended Cymbal', Shaker: 'Sleigh Bells', Tom: 'Mallet Low Tom', '808': 'Timpani Low' }),
  'Recorded Hand Drums': () => kitFrom({ Kick: 'Box Kick', Snare: 'Rope Side Stick', Clap: 'Room Claps', 'Closed Hat': 'Live Hat Ghost', 'Open Hat': 'Finger Cymbal', Shaker: 'Cabasa', Tom: 'Conga', '808': 'Frame Drum Low' }),
  'Recorded Roots Reggae': () => kitFrom({ Kick: 'Round Bass Drum', Snare: 'Real Cross Stick', Clap: 'One Clap', 'Closed Hat': 'Live Hat Soft', 'Open Hat': 'Loose Open Hat', Shaker: 'Live Tambourine', Tom: 'Quinto', '808': 'Timpani Two' }),
  // the same recordings through an old-sampler treatment (each pad's Lo-fi category)
  'Lo-fi Tape': () => kitFrom({ Kick: 'Faded Round Drum', Snare: 'Dusty Soft Snare', Clap: 'Tape Claps', 'Closed Hat': 'Dusty Pedal Hat', 'Open Hat': 'Tape Open Hat', Shaker: 'Dusty Fast Shaker', Tom: 'Faded Conga', '808': 'Warped Frame Drum' }),
  // mixed kits: the same mix on three sets of sounds — drive on the kick, reverb on the snare only, a high-pass on the
  // hats; choosing one also glues the track with a gentle compressor (KIT_GLUE)
  'Glued Mix': () => glued(defaultDrumPads()),
  'Glued Mix Studio': () => glued(DRUM_KITS['Recorded Studio']()),
  'Glued Mix Acoustic': () => glued(DRUM_KITS.Acoustic()),
};

/** A kit with its own mix: kick through Drive, snare through Reverb (nothing else gets reverb), hats high-passed. */
function glued(pads: DrumPad[]): DrumPad[] {
  const add = (p: DrumPad, type: Parameters<typeof newFx>[0], preset: string) => { p.fx = [...(p.fx ?? []), withPreset(newFx(type, p.rootNote), preset)]; };
  for (const p of pads) {
    if (/kick/i.test(p.name)) add(p, 'drive', 'Hot');
    else if (/snare/i.test(p.name)) add(p, 'space', 'Plate');
    else if (/hat/i.test(p.name)) add(p, 'tone', 'Thin'); // Thin = high-pass: takes the low thud and mud out of the hats
  }
  return pads;
}

/** The track compressor a kit brings with it (set when the kit is chosen, only if the track's compressor is untouched):
 *  gentle bus glue — low ratio, slow attack so each hit keeps its punch, release that breathes with the groove. */
export const GLUE_COMP: TrackFx['comp'] = { on: true, threshold: -20, ratio: 2, attack: 0.03, release: 0.25, makeup: 2 };
export const KIT_GLUE: Record<string, TrackFx['comp']> = { 'Glued Mix': GLUE_COMP, 'Glued Mix Studio': GLUE_COMP, 'Glued Mix Acoustic': GLUE_COMP };
/** The track's compressor is as a new track has it (so a kit may set it without overwriting your settings). */
export const compUntouched = (c: TrackFx['comp'] | undefined) => !c || JSON.stringify(c) === JSON.stringify(defaultFx().comp) || Object.values(KIT_GLUE).some((g) => JSON.stringify(g) === JSON.stringify(c));

/** The electronic kit's pads, each set to the named sound from its own library. */
function kitFrom(pick: Record<string, string>): DrumPad[] {
  return defaultDrumPads().map((p) => {
    const fam = familyOf(p);
    const s = fam ? LIBRARIES[fam].sounds.find((x) => x.key === pick[p.name]) : undefined;
    if (!s) throw new Error(`kit sound “${pick[p.name]}” not found for ${p.name}`);
    return withSound(p, s);
  });
}

/** Kits made of real recordings: their credit line. */
export const RECORDED_KIT_INFO = { provenance: 'licensed' as const, author: 'Versilian Community Sample Library (VCSL)', license: 'CC0 1.0', source: 'Real recordings, https://github.com/sgossner/VCSL (see SOUNDS.md)' };

export function defaultDrumPads(): DrumPad[] {
  const p = pad;
  return [
    p('Kick', 'kick', true, 31, 0.45), // on the 432 grid at G1 (48.11 Hz), 4 ¢ from its designed 48 Hz
    p('Snare', 'snare', true, 54, 0.22), // body tone on F#3 (181.6 Hz), nearest note to its designed 185 Hz
    p('Clap', 'clap', false, 39, 0.25),
    { ...p('Closed Hat', 'hat', false, 42, 0.06), choke: 1 }, // the closed hat cuts the open one, as on a real hi-hat
    { ...p('Open Hat', 'openhat', false, 46, 0.35), choke: 1 },
    p('Shaker', 'shaker', false, 70, 0.12),
    p('Tom', 'tom', true, 45, 0.35),
    p('808', '808', true, 33, 1.1),
  ];
}

export function makeTrack(kind: TrackKind, index: number, name?: string): Track {
  const base: Track = {
    id: uid('trk'),
    name: name ?? { synth: 'Synth', sampler: 'Sampler', drums: 'Drums', audio: 'Audio' }[kind] + ` ${index + 1}`,
    kind,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    volume: 0.8, pan: 0, mute: false, solo: false, armed: false,
  };
  if (kind === 'synth') base.synth = { ...SYNTH_PRESETS['Soft Keys'] };
  if (kind === 'sampler') base.sampler = defaultSampler();
  if (kind === 'drums') base.drums = { pads: defaultDrumPads() };
  return migrateTrack(base);
}

export function emptyPattern(pads: number): number[][] {
  return Array.from({ length: pads }, () => new Array(16).fill(0));
}

export function makeMidiClip(trackId: string, start: number, length = 4): MidiClip {
  return { id: uid('clp'), type: 'midi', trackId, name: 'MIDI', start, length, notes: [] };
}

export function makeDrumClip(trackId: string, start: number, pads: number, length = 4): DrumClip {
  return { id: uid('clp'), type: 'drums', trackId, name: 'Beat', start, length, steps: emptyPattern(pads), patternOffset: 0 };
}

export function makeAudioClip(trackId: string, assetId: string, start: number, lengthBeats: number, name: string): AudioClip {
  return {
    id: uid('clp'), type: 'audio', trackId, name, start, length: lengthBeats, assetId, offset: 0,
    gainDb: 0, fadeIn: 0.005, fadeOut: 0.01, pitchClass: 'pitched', sourceTuning: 'unknown', convert440: false,
    manualCents: 0, estimate: null, recorded: false,
  };
}

export function newEmptyProject(name = 'Untitled song'): Project {
  const now = Date.now();
  const drums = makeTrack('drums', 0, 'Drums');
  const keys = makeTrack('synth', 1, 'Keys');
  const audio = makeTrack('audio', 2, 'Audio 1');
  return migrateProject({
    id: uuid(), name, bpm: 100, beatsPerBar: 4,
    tuning: { a4: 432, temperament: '12-TET' },
    loop: { enabled: false, start: 0, end: 16 },
    tracks: [drums, keys, audio], clips: [], createdAt: now, updatedAt: now, version: 1,
  } as Project);
}

export const secPerBeat = (bpm: number) => 60 / bpm;
export const beatsToSec = (beats: number, bpm: number) => beats * secPerBeat(bpm);
export const secToBeats = (sec: number, bpm: number) => sec / secPerBeat(bpm);

export function projectEndBeat(p: Project): number {
  return p.clips.reduce((m, c) => Math.max(m, c.start + c.length), 0);
}

export function snap(beat: number, grid: number): number {
  if (grid <= 0) return beat;
  return Math.round(beat / grid) * grid;
}

/** Split a clip at an absolute beat. Returns [left, right] or null if the beat is outside. */
export function splitClip(clip: Clip, at: number, bpm: number): [Clip, Clip] | null {
  const rel = at - clip.start;
  if (rel <= 1e-6 || rel >= clip.length - 1e-6) return null;
  const leftLen = rel;
  const rightLen = clip.length - rel;
  if (clip.type === 'midi') {
    const left: MidiClip = {
      ...clip, length: leftLen,
      notes: clip.notes.filter((n) => n.start < rel).map((n) => ({ ...n, length: Math.min(n.length, rel - n.start) })),
    };
    const right: MidiClip = {
      ...clip, id: uid('clp'), start: at, length: rightLen,
      notes: clip.notes.filter((n) => n.start >= rel).map((n) => ({ ...n, id: uid('n'), start: n.start - rel })),
    };
    return [left, right];
  }
  if (clip.type === 'drums') {
    return [
      { ...clip, length: leftLen },
      { ...clip, id: uid('clp'), start: at, length: rightLen, patternOffset: clip.patternOffset + rel, steps: clip.steps.map((r) => [...r]) },
    ];
  }
  const relSec = beatsToSec(rel, bpm);
  const k = clipStretch(clip, bpm);
  const leftComp = clip.comp?.filter((c) => c.from < rel).map((c) => ({ ...c, to: Math.min(c.to, rel) }));
  const rightComp = clip.comp?.filter((c) => c.to > rel).map((c) => ({ ...c, from: Math.max(0, c.from - rel), to: c.to - rel }));
  return [
    { ...clip, length: leftLen, fadeOut: Math.min(clip.fadeOut, relSec), comp: leftComp },
    { ...clip, id: uid('clp'), start: at, length: rightLen, offset: clip.offset + relSec / k, fadeIn: 0.005, estimate: clip.estimate, comp: rightComp, takes: clip.takes?.map((t) => ({ ...t })) },
  ];
}

/** Trim a clip's left edge to a new absolute start (content stays anchored in time). */
export function trimClipStart(clip: Clip, newStart: number, bpm: number, assetDuration?: number): Clip {
  const end = clip.start + clip.length;
  let start = Math.min(newStart, end - 0.0625);
  let delta = start - clip.start;
  if (clip.type === 'audio') {
    const k = clipStretch(clip, bpm);
    let offSec = clip.offset + beatsToSec(delta, bpm) / k;
    if (offSec < 0) { offSec = 0; delta = (-clip.offset * k) / secPerBeat(bpm); start = clip.start + delta; }
    if (assetDuration != null && offSec >= assetDuration) return clip;
    const comp = clip.comp?.map((c) => ({ ...c, from: Math.max(0, c.from - delta), to: c.to - delta })).filter((c) => c.to > 0);
    return { ...clip, start, length: end - start, offset: offSec, comp };
  }
  if (clip.type === 'midi') {
    return {
      ...clip, start, length: end - start,
      notes: clip.notes.map((n) => ({ ...n, start: n.start - delta })).filter((n) => n.start + n.length > 0 && n.start >= -1e-9),
    };
  }
  return { ...clip, start, length: end - start, patternOffset: Math.max(0, clip.patternOffset + delta) };
}

export function trimClipEnd(clip: Clip, newEnd: number, bpm: number, assetDuration?: number): Clip {
  let length = Math.max(0.0625, newEnd - clip.start);
  if (clip.type === 'audio' && assetDuration != null) {
    const maxBeats = ((assetDuration - clip.offset) * clipStretch(clip, bpm)) / secPerBeat(bpm);
    length = Math.min(length, maxBeats);
  }
  return { ...clip, length };
}

export function duplicateClip(clip: Clip): Clip {
  const copy = structuredClone(clip) as Clip;
  copy.id = uid('clp');
  copy.start = clip.start + clip.length;
  if (copy.type === 'midi') copy.notes = copy.notes.map((n) => ({ ...n, id: uid('n') }));
  return copy;
}

export function audioClipCents(c: AudioClip): number {
  return audioClipCentsOf(c);
}

export function clipAcceptsTrack(clip: Clip, track: Track): boolean {
  if (clip.type === 'audio') return track.kind === 'audio';
  if (clip.type === 'drums') return track.kind === 'drums';
  return track.kind === 'synth' || track.kind === 'sampler';
}
