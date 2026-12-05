import { migrateProject } from '../core/migrate';
import { produce, type Draft } from 'immer';
import { createStore } from '../lib/createStore';
import type { Project } from '../core/types';
import { idb } from './db';

export interface ProjectState { project: Project | null; canUndo: boolean; canRedo: boolean }
export const projectStore = createStore<ProjectState>({ project: null, canUndo: false, canRedo: false });

let past: Project[] = [];
let future: Project[] = [];
let lastCoalesce: { key: string; t: number } | null = null;
const changeListeners = new Set<(p: Project, structural: boolean) => void>();
const savedListeners = new Set<(projectId: string) => void>();
export function onProjectChange(fn: (p: Project, structural: boolean) => void): () => void { changeListeners.add(fn); return () => { changeListeners.delete(fn); }; }
/** fires after the project and its new local revision are written to IndexedDB */
export function onProjectSaved(fn: (projectId: string) => void) { savedListeners.add(fn); return () => savedListeners.delete(fn); }

let saveTimer: number | null = null;
let pendingSave: Project | null = null;

async function flushSave() {
  if (saveTimer != null) { clearTimeout(saveTimer); saveTimer = null; }
  const p = pendingSave;
  pendingSave = null;
  if (!p) return;
  await idb.putProject(p);
  const m = await idb.getSync(p.id);
  m.localRev += 1;
  await idb.putSync(m);
  savedListeners.forEach((f) => f(p.id));
}
export const saveNow = flushSave;

function scheduleSave(p: Project) {
  pendingSave = p;
  if (saveTimer != null) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flushSave(), 200);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushSave());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushSave(); });
}

function publish(p: Project, structural = true) {
  projectStore.set({ project: p, canUndo: past.length > 0, canRedo: future.length > 0 });
  changeListeners.forEach((f) => f(p, structural));
}

/**
 * Apply an edit. Edits are saved to IndexedDB right away (debounced 200 ms) and recorded for undo.
 * `coalesce` merges rapid edits of the same control (e.g. dragging a fader) into one undo step.
 */
export function commit(recipe: (d: Draft<Project>) => void, opts: { coalesce?: string; history?: boolean } = {}) {
  const cur = projectStore.get().project;
  if (!cur) return;
  const next = produce(cur, (d) => { recipe(d); });
  if (next === cur) return;
  const stamped = produce(next, (d) => { d.updatedAt = Date.now(); });
  if (opts.history !== false) {
    const now = performance.now();
    const merge = opts.coalesce && lastCoalesce && lastCoalesce.key === opts.coalesce && now - lastCoalesce.t < 1000;
    if (!merge) { past.push(cur); if (past.length > 200) past.shift(); }
    future = [];
    lastCoalesce = opts.coalesce ? { key: opts.coalesce, t: now } : null;
  }
  publish(stamped);
  scheduleSave(stamped);
}

export function undo() {
  const cur = projectStore.get().project;
  const prev = past.pop();
  if (!cur || !prev) return;
  future.push(cur);
  lastCoalesce = null;
  const p = { ...prev, updatedAt: Date.now() };
  publish(p);
  scheduleSave(p);
}
export function redo() {
  const cur = projectStore.get().project;
  const next = future.pop();
  if (!cur || !next) return;
  past.push(cur);
  lastCoalesce = null;
  const p = { ...next, updatedAt: Date.now() };
  publish(p);
  scheduleSave(p);
}

/** Replace the open project (open/restore). Clears history. */
export async function setOpenProject(p: Project, persist = false) {
  await flushSave();
  p = migrateProject(structuredClone(p));
  past = []; future = []; lastCoalesce = null;
  if (persist) { await idb.putProject(p); }
  await idb.kvSet('lastProjectId', p.id);
  publish(p);
}

export function getProject(): Project {
  const p = projectStore.get().project;
  if (!p) throw new Error('No project open');
  return p;
}
