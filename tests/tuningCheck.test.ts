import { describe, expect, it } from 'vitest';
import { newEmptyProject, makeTrack, makeAudioClip, makeDrumClip, makeMidiClip, DRUM_KITS } from '../src/core/project';
import { tuningIssues, applyTuningFix, defaultFix } from '../src/core/tuningCheck';
import { DESIGNED_HZ, canPitch, keyNoteNear, nearestNote, padBodyHz, kitTuning, snapPadTo432 } from '../src/core/drumPitch';
import { midiToFreq, noteName } from '../src/core/tuning';
import type { AudioClip, Project } from '../src/core/types';

const clone = (p: Project) => JSON.parse(JSON.stringify(p)) as Project;

describe('drum pitch', () => {
  it('the unpitched synth kick (48 Hz) is closest to G1 on the 432 grid', () => {
    expect(noteName(nearestNote(DESIGNED_HZ.kick!))).toBe('G1');
    expect(midiToFreq(nearestNote(48))).toBeCloseTo(48.11, 2);
    expect(noteName(nearestNote(DESIGNED_HZ.akick!))).toBe('A#1');
  });
  it('match song key picks the key note nearest the drum', () => {
    expect(noteName(keyNoteNear(48, 9))).toBe('A1'); // A minor: A1 54 Hz is nearer than A0
    expect(noteName(keyNoteNear(48, 7))).toBe('G1');
    expect(noteName(keyNoteNear(185, 0))).toBe('C4'); // 256.9 Hz is 5.7 semitones away, C3 (128.4 Hz) 6.3
  });
  it('hats and claps cannot be pitched; tuned drums always are', () => {
    expect(canPitch('hat')).toBe(false); expect(canPitch('clap')).toBe(false); expect(canPitch('asnare')).toBe(false);
    expect(canPitch('kick')).toBe(true); expect(canPitch('akick')).toBe(true); expect(canPitch('808')).toBe(true);
    const t = makeTrack('drums', 0, 'Kit');
    const kick = t.drums!.pads.find((p) => p.voice === 'kick')!;
    expect(padBodyHz(kick)).toBeCloseTo(48.11, 2); // new kits: kick already on G1
    expect(padBodyHz({ ...kick, pitched: false })).toBe(48); // a kit saved before: designed 48 Hz
  });
});

describe('all beats at 432', () => {
  it('new kits start with all beats at 432', () => {
    for (const kit of ['Electronic', 'Acoustic', 'Hand Percussion']) expect(kitTuning(DRUM_KITS[kit]()).allAt432).toBe(true);
  });
  it('a kit saved before (kick and snare unpitched): both off the grid; hats/claps fine; snapping fixes all', () => {
    const pads = makeTrack('drums', 0, 'Kit').drums!.pads.map((p) => ({ ...p, pitched: p.voice === 'kick' || p.voice === 'snare' ? false : p.pitched }));
    const k = kitTuning(pads);
    expect(k.offGrid.map((i) => pads[i].name)).toEqual(['Kick', 'Snare']);
    expect(k.allAt432).toBe(false);
    const copy = JSON.parse(JSON.stringify(pads));
    k.offGrid.forEach((i) => snapPadTo432(copy[i]));
    expect(kitTuning(copy).allAt432).toBe(true);
    expect(copy[0].rootNote).toBe(31); // kick → G1
  });
  it('a Tune offset takes a pad off the grid; snapping moves it to the nearest note', () => {
    const pads = makeTrack('drums', 0, 'Kit').drums!.pads.map((p) => ({ ...p }));
    const tom = pads.find((p) => p.voice === 'tom')!;
    tom.tuneCents = 70;
    expect(kitTuning(pads).offGrid).toContain(pads.indexOf(tom));
    const root = tom.rootNote;
    snapPadTo432(tom);
    expect([tom.rootNote, tom.tuneCents]).toEqual([root + 1, 0]);
  });
});

describe('export tuning check', () => {
  function song() {
    const p = newEmptyProject('Check');
    const au = makeTrack('audio', 0, 'Loops'); const vx = makeTrack('audio', 1, 'Vox'); const syn = makeTrack('synth', 2, 'Keys');
    const muted = makeTrack('audio', 3, 'Muted'); muted.mute = true;
    p.tracks = [au, vx, syn, muted];
    const imported = { ...makeAudioClip(au.id, 'a1', 0, 4, 'loop.wav'), sourceTuning: 'unknown' } as AudioClip;
    const labelled440 = { ...makeAudioClip(au.id, 'a2', 4, 4, 'pad440.wav'), sourceTuning: '440', convert440: false } as AudioClip;
    const shaker = { ...makeAudioClip(au.id, 'a3', 8, 4, 'shaker.wav'), sourceTuning: 'unknown', pitchClass: 'unpitched' } as AudioClip;
    const vocal = { ...makeAudioClip(vx.id, 'a4', 0, 4, 'Take 1'), sourceTuning: 'unknown', recorded: true } as AudioClip;
    const hidden = { ...makeAudioClip(muted.id, 'a5', 0, 4, 'muted.wav'), sourceTuning: 'unknown' } as AudioClip;
    p.clips = [imported, labelled440, shaker, vocal, hidden, makeMidiClip(syn.id, 0, 4)];
    return p;
  }
  it('lists unconverted 440 and unknown pitched audio; skips unpitched, synths and muted tracks', () => {
    const issues = tuningIssues(song());
    expect(issues.map((i) => [i.name, i.kind, i.recorded])).toEqual([
      ['loop.wav', 'clip-unknown', false], ['pad440.wav', 'clip-440', false], ['Take 1', 'clip-unknown', true],
    ]);
  });
  it('Fix all converts imported audio and marks recordings 432, leaving nothing to fix', () => {
    const p = song();
    const d = clone(p);
    for (const i of tuningIssues(p)) applyTuningFix(d, i, defaultFix(i));
    expect(tuningIssues(d)).toEqual([]);
    const byName = (n: string) => d.clips.find((c) => c.type === 'audio' && c.name === n) as AudioClip;
    expect([byName('loop.wav').sourceTuning, byName('loop.wav').convert440]).toEqual(['440', true]);
    expect([byName('pad440.wav').convert440]).toEqual([true]);
    expect([byName('Take 1').sourceTuning, byName('Take 1').convert440]).toEqual(['432', false]);
  });
  it('flags unknown samplers and pitched sample pads only when the track is used', () => {
    const p = newEmptyProject('S');
    const s = makeTrack('sampler', 0, 'Sampler'); s.sampler!.assetId = 'x'; s.sampler!.sourceTuning = 'unknown';
    const d = makeTrack('drums', 1, 'Kit'); Object.assign(d.drums!.pads[0], { voice: 'sample', assetId: 'y', pitched: true, sourceTuning: 'unknown' });
    p.tracks = [s, d];
    expect(tuningIssues(p)).toEqual([]);
    p.clips = [makeMidiClip(s.id, 0, 4), makeDrumClip(d.id, 0, d.drums!.pads.length, 4)];
    expect(tuningIssues(p).map((i) => i.kind)).toEqual(['sampler-unknown', 'pad-unknown']);
  });
});

import { songTuning } from '../src/core/tuningCheck';
describe('whole-song 432 badge', () => {
  it('empty song → empty; drums only (new kit) → ok; an old unpitched kick → check; snap → ok', () => {
    const p = newEmptyProject('Song');
    expect(songTuning(p).state).toBe('empty');
    const d = p.tracks.find((t) => t.kind === 'drums')!;
    p.clips = [makeDrumClip(d.id, 0, d.drums!.pads.length, 4)];
    expect(songTuning(p).state).toBe('ok');
    d.drums!.pads[0].pitched = false;
    const s = songTuning(p);
    expect([s.state, s.issues.map((i) => [i.kind, i.name])]).toEqual(['check', [['pad-offgrid', 'Kick']]]);
    const fixed = clone(p);
    for (const i of s.issues) applyTuningFix(fixed, i, defaultFix(i));
    expect(songTuning(fixed).state).toBe('ok');
  });
  it('only unpitched sounds → empty (nothing to tune); a muted 440 clip does not count', () => {
    const p = newEmptyProject('Perc');
    const a = p.tracks.find((t) => t.kind === 'audio')!;
    p.clips = [{ ...makeAudioClip(a.id, 'x', 0, 4, 'shaker.wav'), pitchClass: 'unpitched' } as AudioClip];
    expect(songTuning(p).state).toBe('empty');
    const m = makeTrack('audio', 5, 'Muted'); m.mute = true; p.tracks.push(m);
    p.clips.push({ ...makeAudioClip(m.id, 'y', 0, 4, 'old.wav'), sourceTuning: '440', convert440: false } as AudioClip);
    expect(songTuning(p).state).toBe('empty');
  });
});
