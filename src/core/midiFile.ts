import { Midi } from '@tonejs/midi';
import { uid } from './ids';
import { makeTrack } from './project';
import type { MidiClip, Project, Track } from './types';

/** Parse a Standard MIDI File into tracks + clips (positions in beats, so tempo-independent). */
export function importMidiFile(bytes: ArrayBuffer, project: Project, atBeat: number): { tracks: Track[]; clips: MidiClip[]; bpm?: number } {
  const midi = new Midi(bytes);
  const ppq = midi.header.ppq || 480;
  const tracks: Track[] = [];
  const clips: MidiClip[] = [];
  let idx = project.tracks.length;
  for (const mt of midi.tracks) {
    if (!mt.notes.length) continue;
    const isDrum = mt.channel === 9;
    const t = makeTrack('synth', idx++, (mt.name || mt.instrument?.name || 'MIDI').slice(0, 40) + (isDrum ? ' (drums)' : ''));
    const notes = mt.notes.map((n) => ({
      id: uid('n'), pitch: n.midi, start: n.ticks / ppq, length: Math.max(1 / 32, n.durationTicks / ppq),
      velocity: Math.max(1, Math.round(n.velocity * 127)),
    }));
    const end = Math.max(...notes.map((n) => n.start + n.length));
    const length = Math.max(4, Math.ceil(end / project.beatsPerBar) * project.beatsPerBar);
    tracks.push(t);
    clips.push({ id: uid('clp'), type: 'midi', trackId: t.id, name: t.name, start: atBeat, length, notes });
  }
  const bpm = midi.header.tempos[0]?.bpm;
  return { tracks, clips, bpm: bpm ? Math.round(bpm * 100) / 100 : undefined };
}
