import { describe, expect, it } from 'vitest';
import { newEmptyProject, makeTrack, makeMidiClip, makeDrumClip } from '../src/core/project';
import { addSection, deleteSection, duplicateSection, moveSection, reorderSections } from '../src/core/arrange';
import { valueAt } from '../src/core/automation';
import { collectEvents, swingBeat } from '../src/core/schedule';
import { migrateProject } from '../src/core/migrate';
import type { MidiClip, Project } from '../src/core/types';

function song(): Project {
  const p = newEmptyProject('t');
  const syn = makeTrack('synth', 0); const dr = makeTrack('drums', 1);
  p.tracks = [syn, dr];
  const a = makeMidiClip(syn.id, 0, 8); a.notes = [{ id: 'n1', pitch: 60, start: 0, length: 1, velocity: 100 }, { id: 'n2', pitch: 64, start: 6, length: 3, velocity: 90 }];
  const b = makeMidiClip(syn.id, 8, 8); b.notes = [{ id: 'n3', pitch: 67, start: 0, length: 1, velocity: 80 }];
  const d = makeDrumClip(dr.id, 0, dr.drums!.pads.length, 16); d.steps[0][0] = 1;
  p.clips = [a, b, d];
  syn.automation = [{ id: 'l1', param: 'volume', points: [{ beat: 0, value: 0.2 }, { beat: 8, value: 1 }] }];
  addSection(p, 'Intro', 0, 8); addSection(p, 'Drop', 8, 8);
  return p;
}
const notesOf = (p: Project) => collectEvents(p, 0, 1000).filter((e) => e.kind === 'note').map((e) => [e.beat, (e as { pitch: number }).pitch]);

describe('automation', () => {
  it('interpolates linearly and holds outside the points', () => {
    const l = { id: 'x', param: 'volume' as const, points: [{ beat: 4, value: 0 }, { beat: 8, value: 1 }] };
    expect(valueAt(l, 0)).toBe(0); expect(valueAt(l, 6)).toBeCloseTo(0.5); expect(valueAt(l, 20)).toBe(1);
  });
});

describe('sections', () => {
  it('duplicate inserts a copy and pushes later material (clips, automation, sections)', () => {
    const p = song();
    duplicateSection(p, p.sections![0].id);
    expect(p.sections!.map((s) => [s.name, s.start])).toEqual([['Intro', 0], ['Drop', 16], ['Intro 2', 8]]);
    expect(notesOf(p)).toEqual([[0, 60], [6, 64], [8, 60], [14, 64], [16, 67]]);
    const lane = p.tracks[0].automation![0];
    expect(valueAt(lane, 4)).toBeCloseTo(0.6); expect(valueAt(lane, 12)).toBeCloseTo(0.6); expect(valueAt(lane, 20)).toBe(1);
  });
  it('reorder moves content and automation with its section; delete closes the gap', () => {
    const p = song();
    moveSection(p, p.sections![1].id, -1);
    const [drop, intro] = [p.sections!.find((s) => s.name === 'Drop')!, p.sections!.find((s) => s.name === 'Intro')!];
    expect([drop.start, intro.start]).toEqual([0, 8]);
    expect(notesOf(p)).toEqual([[0, 67], [8, 60], [14, 64]]);
    const lane = p.tracks[0].automation![0];
    expect(valueAt(lane, 2)).toBeCloseTo(1); expect(valueAt(lane, 12)).toBeCloseTo(0.6, 1);
    reorderSections(p, [intro.id, drop.id]);
    deleteSection(p, p.sections!.find((s) => s.name === 'Intro')!.id);
    expect(p.sections!.map((s) => [s.name, s.start])).toEqual([['Drop', 0]]);
    expect(notesOf(p)).toEqual([[0, 67]]);
  });
});

describe('groove', () => {
  it('swing delays only off-beat 16ths, up to a triplet feel', () => {
    expect(swingBeat(1, 1)).toBe(1); expect(swingBeat(1.25, 1)).toBeCloseTo(1.25 + 1 / 12); expect(swingBeat(1.25, 0.5)).toBeCloseTo(1.25 + 1 / 24);
    const p = song(); const c = p.clips[0] as MidiClip; c.notes.push({ id: 'n9', pitch: 72, start: 0.25, length: 0.25, velocity: 100 }); c.swing = 1;
    expect(notesOf(p).find((n) => n[1] === 72)![0]).toBeCloseTo(0.25 + 1 / 12);
  });
  it('v1 projects migrate with neutral FX and no automation, keeping their events', () => {
    const p = song(); const before = notesOf(p);
    const v1 = JSON.parse(JSON.stringify(p)); v1.version = 1; for (const t of v1.tracks) { delete t.fx; delete t.automation; } delete v1.sections; delete v1.master;
    const m = migrateProject(v1);
    expect(m.version).toBe(2); expect(m.tracks[0].fx.sendReverb).toBe(0); expect(m.master.volume).toBe(0.8);
    expect(notesOf(m)).toEqual(before);
  });
});
