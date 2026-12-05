import { describe, expect, it } from 'vitest';
import { processSegment, renderAudio } from '../src/dsp/pitchShift';
import { yin } from '../src/dsp/pitchDetect';
import { detectTransients, equalSlices, estimateLoopBpm, sliceBounds, slicePatterns } from '../src/core/slicer';
import { flattenRegions, specKey, clipSpec } from '../src/core/audioSpec';
import { audioSegments } from '../src/core/schedule';
import { makeAudioClip, splitClip, trimClipStart } from '../src/core/project';
import { migrateProject } from '../src/core/migrate';

const SR = 44100;
const sine = (f: number, sec: number) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * f * i) / SR));
const hz = (x: Float32Array, at: number) => yin(x.subarray(at, at + 4096), SR).freq;

describe('render spec DSP', () => {
  it('stretches duration while keeping pitch', () => {
    const [y] = processSegment([sine(220, 1)], SR, 0, 1.5);
    expect(y.length).toBe(Math.round(SR * 1.5));
    expect(hz(y, 30000)).toBeCloseTo(220, 0);
  });
  it('stretch + cents in one pass', () => {
    const [y] = processSegment([sine(440, 1)], SR, -31.7667, 0.75);
    expect(y.length).toBe(Math.round(SR * 0.75));
    expect(Math.abs(hz(y, 15000) - 432)).toBeLessThan(0.8);
  });
  it('region cents shift only the region; length unchanged', () => {
    const x = sine(440, 1.2);
    const [y] = renderAudio([x], SR, { cents: 0, stretch: 1, regions: [{ from: 0.6, to: 1.2, cents: -100 }] });
    expect(y.length).toBe(x.length);
    expect(hz(y, 5000)).toBeCloseTo(440, 0);
    expect(Math.abs(hz(y, 40000) - 440 * Math.pow(2, -100 / 1200))).toBeLessThan(1);
  });
});

describe('slicer', () => {
  it('finds transients of a click track', () => {
    const x = new Float32Array(SR * 2);
    for (let k = 0; k < 8; k++) for (let i = 0; i < 2000; i++) x[k * SR / 4 + i] = Math.exp(-i / 300) * Math.sin(i * 0.3);
    const t = detectTransients(x, SR, 16);
    expect(t.length).toBe(8);
    t.forEach((v, i) => expect(Math.abs(v - i * 0.25)).toBeLessThan(0.004));
  });
  it('estimates loop tempo and equal slices', () => {
    expect(estimateLoopBpm(4)).toEqual({ bpm: 120, bars: 2 });
    expect(estimateLoopBpm(4, 1).bpm).toBe(60);
    expect(equalSlices(2, 4)).toEqual([0, 0.5, 1, 1.5]);
  });
  it('bounds respect the sliced range and patterns replay the loop', () => {
    const sl = { assetId: 'a', name: 'x', markers: [1, 1.5, 2, 2.5], sourceBpm: 120, bars: 1, start: 1, end: 3 };
    const b = sliceBounds(sl, 10);
    expect(b.map((x) => x.start)).toEqual([1, 1.5, 2, 2.5]);
    expect(b[3].end).toBe(3);
    const p = slicePatterns(sl, 10, 2, 6);
    expect(p.length).toBe(1);
    expect(p[0][2][0]).toBe(1); expect(p[0][3][4]).toBe(1); expect(p[0][5][12]).toBe(1);
  });
});

describe('specs, segments and migration', () => {
  it('flattens overlapping regions', () => {
    const r = flattenRegions([[{ from: 0, to: 2, cents: 10 }], [{ from: 1, to: 3, cents: 5 }]]);
    expect(r).toEqual([{ from: 0, to: 1, cents: 10 }, { from: 1, to: 2, cents: 15 }, { from: 2, to: 3, cents: 5 }]);
  });
  it('identity spec has an empty key; warp changes the key with tempo', () => {
    const c = makeAudioClip('t', 'a', 0, 8, 'c');
    expect(specKey(clipSpec(c, 120))).toBe('');
    c.warp = true; c.sourceBpm = 120;
    expect(specKey(clipSpec(c, 90))).toContain('s1.333333');
  });
  it('comp clips split into crossfaded take segments', () => {
    const c = makeAudioClip('t', 'a1', 0, 8, 'c');
    c.takes = [{ id: 't1', assetId: 'a1', offset: 0, name: 'T1', recordedAt: 0 }, { id: 't2', assetId: 'a2', offset: 0, name: 'T2', recordedAt: 0 }];
    c.activeTake = 't1';
    c.comp = [{ from: 2, to: 4, takeId: 't2' }];
    const { segs } = audioSegments(c, 120);
    expect(segs.map((s) => s.assetId)).toEqual(['a1', 'a2', 'a1']);
    expect(segs[1].at).toBeCloseTo(1 - 0.004);
    expect(segs[1].bufOffset).toBeCloseTo(1 - 0.004);
  });
  it('split / trim keep source alignment when stretched', () => {
    const c = makeAudioClip('t', 'a', 0, 8, 'c');
    c.warp = true; c.sourceBpm = 120; // project at 60 → stretch 2
    const r = splitClip(c, 4, 60)!;
    expect((r[1] as typeof c).offset).toBeCloseTo(2); // 4 beats @60 = 4 s timeline = 2 s source
    const t = trimClipStart(c, 2, 60) as typeof c;
    expect(t.offset).toBeCloseTo(1);
  });
  it('migrates v1 projects without changing what plays', () => {
    const v1: any = { id: 'p', name: 'x', bpm: 100, beatsPerBar: 4, tuning: { a4: 432, temperament: '12-TET' }, loop: { enabled: false, start: 0, end: 16 }, tracks: [{ id: 't', name: 'D', kind: 'drums', color: '#fff', volume: 1, pan: 0, mute: false, solo: false, armed: false, drums: { pads: [{}, {}, {}] } }], clips: [{ id: 'c', type: 'drums', trackId: 't', name: 'b', start: 0, length: 4, steps: [[1]], patternOffset: 0 }], createdAt: 0, updatedAt: 0, version: 1 };
    const p = migrateProject(v1);
    expect(p.version).toBe(2);
    expect(p.tracks[0].fx?.sendReverb).toBe(0);
    expect((p.clips[0] as any).steps.length).toBe(3);
    expect(migrateProject(structuredClone(p))).toEqual(p);
  });
});
