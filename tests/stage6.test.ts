import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { exportMidiFile, fineTuneValue } from '../src/core/midiExport';
import { importMidiFile } from '../src/core/midiFile';
import { newEmptyProject, makeTrack, makeMidiClip, makeDrumClip } from '../src/core/project';
import { decodeWav, encodeWav } from '../src/dsp/wav';
import { unsupportedFileMessage } from '../src/lib/errors';
import type { MidiClip } from '../src/core/types';

function song() {
  const p = newEmptyProject('Export test');
  p.bpm = 96;
  const syn = makeTrack('synth', 0, 'Lead'); const dr = makeTrack('drums', 1, 'Kit');
  p.tracks = [syn, dr];
  const c = makeMidiClip(syn.id, 4, 8) as MidiClip;
  c.notes = [{ id: 'a', pitch: 69, start: 0, length: 1, velocity: 100 }, { id: 'b', pitch: 72, start: 2.25, length: 0.5, velocity: 64 }];
  c.swing = 1;
  const d = makeDrumClip(dr.id, 0, dr.drums!.pads.length, 4); d.steps[0][0] = 1; d.steps[1][4] = 0.5;
  p.clips = [c, d];
  p.sections = [{ id: 's', name: 'Verse', start: 4, length: 8, color: '#fff' }];
  return p;
}

describe('MIDI export', () => {
  const bytes = exportMidiFile(song());
  const midi = new Midi(bytes);
  it('writes tempo, tracks, notes as played (swing applied) and GM drums on channel 10', () => {
    expect(Math.round(midi.header.tempos[0].bpm)).toBe(96);
    const lead = midi.tracks.find((t) => t.name === 'Lead')!;
    expect(lead.notes.map((n) => [n.midi, n.ticks / 480])).toEqual([[69, 4], [72, 6.25 + 1 / 12].map((x, i) => (i ? Math.round(x * 480) / 480 : x))]);
    expect(lead.notes[0].velocity).toBeCloseTo(100 / 127, 2);
    const kit = midi.tracks.find((t) => t.name === 'Kit')!;
    expect(kit.channel).toBe(9);
    expect(kit.notes.map((n) => n.midi)).toEqual([36, 38]);
  });
  it('carries A4 = 432 Hz as text, marker, MTS SysEx and RPN fine tuning', () => {
    const raw = Array.from(bytes);
    const txt = new TextDecoder().decode(bytes);
    expect(txt).toContain('A4 = 432 Hz');
    const v = fineTuneValue(-31.766654); // 14-bit, 8192 = 0 cents
    expect(v).toBe(5590);
    const sysex = [0xf0, 7, 0x7f, 0x7f, 0x04, 0x03, v & 0x7f, v >> 7, 0xf7];
    expect(raw.join(',')).toContain(sysex.join(','));
    const lead = midi.tracks.find((t) => t.name === 'Lead')!;
    const cc = (n: number) => lead.controlChanges[n]?.[0]?.value;
    expect(Math.round(cc(101) * 127)).toBe(0); expect(Math.round(cc(100) * 127)).toBe(1);
    expect(Math.round(cc(6) * 127)).toBe(v >> 7);
    expect(midi.header.meta.some((m) => m.type === 'marker' && m.text === 'Verse')).toBe(true);
  });
  it('round-trips: re-importing puts note 69 back as note 69 (plays at 432 Hz in 432 Studio)', () => {
    const r = importMidiFile(bytes.buffer as ArrayBuffer, newEmptyProject('x'), 0);
    const notes = r.clips.flatMap((c) => c.notes.map((n) => [n.pitch, c.start + n.start]));
    expect(notes).toContainEqual([69, 4]);
    expect(r.bpm).toBe(96);
  });
});

describe('WAV tuning tag and file checks', () => {
  it('INFO chunk after the data does not disturb readers', () => {
    const x = Float32Array.from({ length: 101 }, (_, i) => Math.sin(i / 5) * 0.5);
    const buf = encodeWav([x, x], 44100, 24, { INAM: 'Song', ICMT: 'Tuning: A4 = 432 Hz', ISFT: '432 Studio' });
    expect(new TextDecoder().decode(new Uint8Array(buf))).toContain('A4 = 432 Hz');
    const d = decodeWav(buf);
    expect(d.channels[0].length).toBe(101);
    expect(d.channels[1][50]).toBeCloseTo(x[50], 4);
    const v = new DataView(buf);
    expect(v.getUint32(4, true)).toBe(buf.byteLength - 8);
  });
  it('explains unsupported imports', () => {
    expect(unsupportedFileMessage('song.wav')).toBeNull();
    expect(unsupportedFileMessage('notes.pdf')).toMatch(/not a supported file \(\.pdf\)/);
  });
});
