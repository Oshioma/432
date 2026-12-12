import { makeTrack, newEmptyProject } from './project';
import { uid } from './ids';
import { defaultFx, migrateProject } from './migrate';
import { SYNTH_LIBRARIES, withSynthSound, type SynthFamily } from './synthSounds';
import type { Project, Section, Track } from './types';

/**
 * Starting points for a new song. Each is an ordinary project made of the tracks, sounds and settings the app
 * already has — no special project type, nothing to migrate. Everything stays editable and nothing is required:
 * “Empty studio” is the same project “New empty project” always made.
 */
export type TemplateKey = 'studio' | 'beat' | 'song' | 'vocals' | 'ambient';
export interface TemplateInfo { key: TemplateKey; name: string; icon: string; blurb: string; pattern?: string }
export const TEMPLATES: TemplateInfo[] = [
  { key: 'studio', name: 'Empty studio', icon: '◻', blurb: 'drums, keys and an audio track — nothing else' },
  { key: 'beat', name: 'Make a beat', icon: '🥁', blurb: 'a drum groove ready to play, plus a bass', pattern: 'builtin:Hip Hop/Boom Bap' },
  { key: 'song', name: 'Write a song', icon: '♪', blurb: 'drums, bass, keys, pad and a voice, with verse and chorus marked' },
  { key: 'vocals', name: 'Record vocals', icon: '🎙', blurb: 'a voice track armed, keys to sing over' },
  { key: 'ambient', name: 'Ambient music', icon: '☁', blurb: 'a slow pad, bells and keys with plenty of space' },
];

function instrument(family: SynthFamily, index: number, name: string, sound: string): Track {
  const t = makeTrack('synth', index, name);
  const lib = SYNTH_LIBRARIES[family];
  const snd = lib.sounds.find((x) => x.key === sound) ?? lib.sounds[0];
  t.synth = withSynthSound(snd.params, family, snd.key);
  return t;
}
function withReverb(t: Track, amount: number): Track {
  t.fx = { ...defaultFx(), sendReverb: amount };
  return t;
}
function section(name: string, startBar: number, bars: number, color: string, bpb = 4): Section {
  return { id: uid('sec'), name, start: startBar * bpb, length: bars * bpb, color };
}

export function templateProject(key: TemplateKey, name: string): Project {
  const p = newEmptyProject(name);
  if (key === 'studio') return p;
  const tracks: Track[] = [];
  const add = (t: Track) => { tracks.push(t); return t; };
  if (key === 'beat') {
    p.bpm = 90;
    add(makeTrack('drums', 0, 'Drums'));
    add(instrument('synthbass', 1, 'Bass', 'Deep Bass'));
    p.loop = { enabled: true, start: 0, end: 4 };
  } else if (key === 'song') {
    p.bpm = 100;
    add(makeTrack('drums', 0, 'Drums'));
    add(instrument('synthbass', 1, 'Bass', 'Deep Bass'));
    add(instrument('keys', 2, 'Keys', 'Soft Keys'));
    add(withReverb(instrument('synthpad', 3, 'Pad', 'Warm Pad'), 0.3));
    add(withReverb(makeTrack('audio', 4, 'Voice'), 0.2));
    p.sections = [
      section('Intro', 0, 4, '#5b6b8c'), section('Verse', 4, 8, '#4a7ac0'), section('Chorus', 12, 8, '#b08a2a'),
      section('Verse 2', 20, 8, '#4a7ac0'), section('Chorus 2', 28, 8, '#b08a2a'), section('Outro', 36, 4, '#5b6b8c'),
    ];
  } else if (key === 'vocals') {
    p.bpm = 90;
    const v = add(withReverb(makeTrack('audio', 0, 'Voice'), 0.2));
    v.armed = true;
    add(instrument('keys', 1, 'Keys', 'Soft Keys'));
  } else if (key === 'ambient') {
    p.bpm = 70;
    add(withReverb(instrument('synthpad', 0, 'Pad', 'Warm Pad'), 0.55));
    add(withReverb(instrument('bells', 1, 'Bells', 'Cloud Chime'), 0.6));
    add(withReverb(instrument('keys', 2, 'Keys', 'Soft Keys'), 0.45));
  }
  p.tracks = tracks;
  return migrateProject(p);
}
