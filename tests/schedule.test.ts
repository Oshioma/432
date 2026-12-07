import { describe, expect, it } from 'vitest';
import { collectEvents, planWindow, TransportClock, audibleTrackIds } from '../src/core/schedule';
import { makeAudioClip, makeDrumClip, makeMidiClip, makeTrack, newEmptyProject, splitClip, trimClipStart } from '../src/core/project';
import { LIBRARIES, snapshotPad, withSound } from '../src/core/padSounds';
import type { Project } from '../src/core/types';

function proj(): Project {
  const p = newEmptyProject();
  const synth = makeTrack('synth', 0, 'S');
  const drums = makeTrack('drums', 1, 'D');
  const audio = makeTrack('audio', 2, 'A');
  const m = makeMidiClip(synth.id, 4, 4);
  m.notes = [{ id: 'a', pitch: 69, start: 0, length: 1, velocity: 127 }, { id: 'b', pitch: 72, start: 3.5, length: 2, velocity: 64 }];
  const d = makeDrumClip(drums.id, 0, 8, 8);
  d.steps[0][0] = 1; d.steps[0][8] = 1;
  const a = makeAudioClip(audio.id, 'asset', 2, 4, 'clip');
  a.sourceTuning = '440'; a.convert440 = true;
  return { ...p, bpm: 120, tracks: [synth, drums, audio], clips: [m, d, a] };
}

describe('event collection', () => {
  it('places notes at absolute beats and clips their length at the clip end', () => {
    const ev = collectEvents(proj(), 0, 16).filter((e) => e.kind === 'note');
    expect(ev.map((e) => [e.beat, e.pitch])).toEqual([[4, 69], [7.5, 72]]);
    expect(ev[1].kind === 'note' && ev[1].lengthBeats).toBe(0.5);
    expect(ev[0].kind === 'note' && ev[0].velocity).toBe(1);
  });
  it('repeats the 16-step drum pattern across the clip', () => {
    const ev = collectEvents(proj(), 0, 8).filter((e) => e.kind === 'drum');
    expect(ev.map((e) => e.beat)).toEqual([0, 2, 4, 6]);
  });
  it('starts audio mid-clip when playback starts inside it, carrying conversion cents', () => {
    const ev = collectEvents(proj(), 3, 3.1, { ongoingAt: 3 }).filter((e) => e.kind === 'audio');
    expect(ev).toHaveLength(1);
    const a = ev[0];
    if (a.kind !== 'audio') throw new Error();
    expect(a.intoClip).toBeCloseTo(0.5); // 1 beat at 120 BPM
    expect(a.sourceOffset).toBeCloseTo(0.5);
    expect(a.cents).toBeCloseTo(-31.7667, 3);
  });
  it('step-sequencer rows: a muted row is silent, soloed rows play alone, a new sound keeps the row\'s mute', () => {
    const p = proj();
    const d = p.clips[1]; if (d.type !== 'drums') throw new Error();
    d.steps[1][4] = 1; d.steps[2][12] = 1;
    const pads = p.tracks[1].drums!.pads;
    const rows = (q: Project) => collectEvents(q, 0, 4).filter((e) => e.kind === 'drum').map((e) => e.kind === 'drum' && e.padIndex);
    expect(rows(p)).toEqual([0, 1, 0, 2]);
    pads[0].mute = true;
    expect(rows(p)).toEqual([1, 2]);
    pads[2].solo = true;
    expect(rows(p)).toEqual([2]);
    pads[0].solo = true; // solo beats mute? no: a muted row stays muted
    expect(rows(p)).toEqual([2]);
    pads[0].mute = false;
    expect(rows(p)).toEqual([0, 0, 2]);
    const kept = withSound(pads[2], LIBRARIES.kick.categories.at(-1)!.sounds[0]);
    expect(kept.solo).toBe(true);
    expect(snapshotPad(kept).solo).toBeUndefined();
  });
  it('respects mute/solo when asked (export)', () => {
    const p = proj();
    p.tracks[1].solo = true;
    expect([...audibleTrackIds(p)]).toEqual([p.tracks[1].id]);
    expect(collectEvents(p, 0, 16, { onlyAudible: true }).every((e) => e.kind === 'drum')).toBe(true);
  });
  it('windows are contiguous: scheduling in slices equals scheduling at once', () => {
    const p = proj();
    const whole = collectEvents(p, 0, 16).length;
    let n = 0;
    for (let b = 0; b < 16; b += 0.37) n += collectEvents(p, b, Math.min(16, b + 0.37)).length;
    expect(n).toBe(whole);
  });
});

describe('transport', () => {
  it('maps beats to time across a loop jump', () => {
    const c = new TransportClock(120);
    c.reset(10, 0);
    expect(c.timeOf(4)).toBeCloseTo(12);
    c.jump(12, 0); // loop back at beat 4
    expect(c.beatAt(12.5)).toBeCloseTo(1);
    expect(c.beatAt(11)).toBeCloseTo(2);
  });
  it('splits a window at the loop end', () => {
    expect(planWindow(3.8, 0.4, { enabled: true, start: 0, end: 4 })).toEqual([
      { from: 3.8, to: 4, jumpAfter: true }, { from: 0, to: expect.closeTo(0.2, 9), jumpAfter: false },
    ]);
  });
});

describe('clip edits', () => {
  it('split keeps audio timing (offset advances by the split point)', () => {
    const p = proj();
    const a = p.clips[2];
    const r = splitClip(a, 4, 120)!;
    expect(r[0].length + r[1].length).toBeCloseTo(a.length);
    if (r[1].type !== 'audio') throw new Error();
    expect(r[1].offset).toBeCloseTo(1); // 2 beats at 120 BPM
  });
  it('left-trim of a MIDI clip keeps notes anchored in time', () => {
    const p = proj();
    const t = trimClipStart(p.clips[0], 5, 120);
    if (t.type !== 'midi') throw new Error();
    expect(t.start).toBe(5);
    expect(t.notes.map((n) => t.start + n.start)).toEqual([7.5]);
  });
});
