import { uid } from './ids';
import { splitClip } from './project';
import { valueAt, sortPoints } from './automation';
import type { Clip, Project, Section } from './types';

/**
 * Song sections. A section is a named time range; editing a section edits the timeline under it, so clips
 * (all kinds, including comps, slices and fades) and automation points move together. Pure functions that
 * mutate the project passed in (an immer draft in the app).
 */

export const SECTION_COLORS = ['#7c6cf0', '#3fb68b', '#e0a43a', '#e05a7a', '#4aa3df', '#b56ce0', '#8fbf3f', '#df7a4a'];
const EPS = 1e-6;
const EDGE = 1 / 256; // automation edge points sit this many beats inside a boundary

export const sortedSections = (p: Project) => [...(p.sections ?? [])].sort((a, b) => a.start - b.start);
export const sectionEnd = (s: Section) => s.start + s.length;

export function addSection(p: Project, name: string, start: number, length: number, color?: string): Section {
  p.sections ??= [];
  const s: Section = { id: uid('sec'), name, start, length, color: color ?? SECTION_COLORS[p.sections.length % SECTION_COLORS.length] };
  p.sections.push(s);
  return s;
}

/** Split every clip that crosses `beat`, so content can move as whole pieces. */
export function splitClipsAt(p: Project, beat: number) {
  const next: Clip[] = [];
  for (const c of p.clips) {
    if (c.start < beat - EPS && c.start + c.length > beat + EPS) {
      const r = splitClip(c, beat, p.bpm);
      if (r) { next.push(r[0], r[1]); continue; }
    }
    next.push(c);
  }
  p.clips = next;
}

/** Pin automation at a boundary: one point just before (closing the left side) and one at it (opening the right). */
export function pinAutomationAt(p: Project, beat: number) {
  for (const t of p.tracks) {
    for (const lane of t.automation ?? []) {
      if (!lane.points.length) continue;
      const v = valueAt(lane, beat);
      const has = (b: number) => lane.points.some((x) => Math.abs(x.beat - b) < EPS);
      if (!has(beat)) lane.points.push({ beat, value: v });
      if (beat - EDGE > 0 && !has(beat - EDGE) && !lane.points.some((x) => x.beat > beat - EDGE && x.beat < beat - EPS)) lane.points.push({ beat: beat - EDGE, value: v });
      sortPoints(lane);
    }
  }
}

function cutAt(p: Project, beat: number) { splitClipsAt(p, beat); pinAutomationAt(p, beat); }

/** Shift everything at or after `at` by `len` beats (positive inserts time, negative removes it). */
export function shiftFrom(p: Project, at: number, len: number) {
  for (const c of p.clips) if (c.start >= at - EPS) c.start += len;
  for (const t of p.tracks) for (const l of t.automation ?? []) for (const pt of l.points) if (pt.beat >= at - EPS) pt.beat += len;
  for (const s of p.sections ?? []) if (s.start >= at - EPS) s.start += len;
}

function cloneClip(c: Clip, delta: number): Clip {
  const copy = JSON.parse(JSON.stringify(c)) as Clip; // works on immer drafts too
  copy.id = uid('clp');
  copy.start += delta;
  if (copy.type === 'midi') copy.notes = copy.notes.map((n) => ({ ...n, id: uid('n') }));
  return copy;
}

/** Insert a copy of the section directly after it; later material moves right. Returns the new section. */
export function duplicateSection(p: Project, id: string): Section | null {
  const s = p.sections?.find((x) => x.id === id);
  if (!s) return null;
  const a = s.start, e = sectionEnd(s), L = s.length;
  cutAt(p, a); cutAt(p, e);
  const clips = p.clips.filter((c) => c.start >= a - EPS && c.start < e - EPS);
  const pts = p.tracks.map((t) => (t.automation ?? []).map((l) => l.points.filter((x) => x.beat >= a - EPS && x.beat < e - EPS).map((x) => ({ ...x }))));
  shiftFrom(p, e, L);
  for (const c of clips) p.clips.push(cloneClip(c, L));
  p.tracks.forEach((t, ti) => (t.automation ?? []).forEach((l, li) => {
    for (const x of pts[ti][li]) l.points.push({ beat: x.beat + L, value: x.value });
    sortPoints(l);
  }));
  const base = s.name.replace(/ \d+$/, '');
  const n = (p.sections ?? []).filter((x) => x.name === base || x.name.startsWith(base + ' ')).length + 1;
  return addSection(p, `${base} ${n}`, e, L, s.color);
}

/** Remove a section and everything inside it; later material closes the gap. */
export function deleteSection(p: Project, id: string, closeGap = true) {
  const s = p.sections?.find((x) => x.id === id);
  if (!s) return;
  const a = s.start, e = sectionEnd(s);
  cutAt(p, a); cutAt(p, e);
  p.clips = p.clips.filter((c) => !(c.start >= a - EPS && c.start < e - EPS));
  for (const t of p.tracks) for (const l of t.automation ?? []) l.points = l.points.filter((x) => !(x.beat >= a - EPS && x.beat < e - EPS));
  p.sections = (p.sections ?? []).filter((x) => x.id !== id);
  if (closeGap) shiftFrom(p, e, -s.length);
}

/**
 * Reorder sections: `order` lists section ids in their new order. Each section moves with whatever lies in it
 * (and in any gap up to the next section), keeping every clip and automation point intact relative to it.
 */
export function reorderSections(p: Project, order: string[]) {
  const sorted = sortedSections(p);
  if (sorted.length < 2) return;
  const units = sorted.map((s, i) => ({ s, a: s.start, e: i < sorted.length - 1 ? sorted[i + 1].start : sectionEnd(s) }));
  for (const u of units) { cutAt(p, u.a); cutAt(p, u.e); }
  // membership is decided before anything moves
  const clipUnit = new Map<Clip, number>();
  p.clips.forEach((c) => { const i = units.findIndex((u) => c.start >= u.a - EPS && c.start < u.e - EPS); if (i >= 0) clipUnit.set(c, i); });
  const ptUnit = new Map<object, number>();
  for (const t of p.tracks) for (const l of t.automation ?? []) for (const x of l.points) {
    const i = units.findIndex((u) => x.beat >= u.a - EPS && x.beat < u.e - EPS); if (i >= 0) ptUnit.set(x, i);
  }
  const idx = order.map((id) => units.findIndex((u) => u.s.id === id)).filter((i) => i >= 0);
  units.forEach((_, i) => { if (!idx.includes(i)) idx.push(i); });
  let pos = units[0].a;
  const delta = new Map<number, number>();
  for (const i of idx) { delta.set(i, pos - units[i].a); pos += units[i].e - units[i].a; }
  for (const [c, i] of clipUnit) c.start += delta.get(i)!;
  for (const t of p.tracks) for (const l of t.automation ?? []) { for (const x of l.points) { const i = ptUnit.get(x); if (i != null) x.beat += delta.get(i)!; } sortPoints(l); }
  units.forEach((u, i) => { const live = p.sections!.find((x) => x.id === u.s.id)!; live.start = u.a + delta.get(i)!; });
}

/** Move one section up/down in the running order. */
export function moveSection(p: Project, id: string, dir: -1 | 1) {
  const ids = sortedSections(p).map((s) => s.id);
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  reorderSections(p, ids);
}

/** Section under a beat (for the arrangement strip / jump). */
export const sectionAt = (p: Project, beat: number) => (p.sections ?? []).find((s) => beat >= s.start && beat < sectionEnd(s)) ?? null;
