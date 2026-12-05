import { getEngine } from '../audio/engine';
import { addAsset, assetDurations, getDecoded, getProcessed, getRendered } from '../audio/assets';
import { detectTransients, equalSlices, estimateLoopBpm, slicePads, slicePatterns, sliceRange } from '../core/slicer';
import { clipStretch } from '../core/audioSpec';
import { createDemoProject } from '../audio/demo';
import { exportWav, renderProject } from '../audio/render';
import { connectMidi, type MidiMsg } from '../audio/midiInput';
import { getMicStream, level, MicError, Recorder } from '../audio/recorder';
import {
  beatsToSec, clipAcceptsTrack, duplicateClip, emptyPattern, makeAudioClip, makeDrumClip, makeMidiClip, makeTrack,
  newEmptyProject, projectEndBeat, secPerBeat, splitClip, SYNTH_PRESETS,
} from '../core/project';
import { importMidiFile } from '../core/midiFile';
import { uid, uuid } from '../core/ids';
import type { AudioClip, DrumClip, MidiNote, Project, Slicer, TrackKind } from '../core/types';
import { idb } from '../store/db';
import { commit, getProject, onProjectChange, projectStore, redo, saveNow, setOpenProject, undo } from '../store/projectStore';
import { createBackup, download, readBackup, safeName } from '../store/backup';
import { toast, ui } from '../store/ui';
import { backupProject, markNewProjectForCloud, openFromCloud, pull, refreshStatus, startSync } from '../cloud/sync';
import { yin } from '../dsp/pitchDetect';
import { supabase } from '../cloud/supabase';
import { syncStore, resolveConflict } from '../cloud/sync';

const engine = () => getEngine();

// ------------------------------------------------------------------ boot / projects
export async function boot() {
  const e = engine();
  onProjectChange((p) => e.setProject(p));
  e.on(({ playing, beat }) => {
    const s = ui.get();
    if (s.playing !== playing || Math.abs(s.playhead - beat) > 1e-4) ui.set({ playing, playhead: beat });
  });
  await startSync();
  const last = await idb.kvGet<string>('lastProjectId');
  const p = last ? await idb.getProject(last) : undefined;
  if (p) await openProjectObject(p);
  else {
    const any = (await idb.listProjects()).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (any) await openProjectObject(any);
    else await newProject('demo');
  }
  void connectMidi(handleMidi, (s) => {
    ui.set({ midiStatus: !s.supported ? 'MIDI: not supported in this browser' : s.enabled ? (s.inputs.length ? `MIDI: ${s.inputs.join(', ')}` : 'MIDI: no controller connected') : `MIDI: unavailable${s.error ? ' (' + s.error + ')' : ''}` });
    if (s.lost) toast(`MIDI controller “${s.lost}” disconnected — its held notes were released`, 'error', 6000);
  });
  exposeTestHooks();
}

async function openProjectObject(p: Project) {
  engine().stop(0);
  await setOpenProject(p);
  engine().setProject(p);
  ui.set({ selectedClipIds: [], selectedTrackId: p.tracks[0]?.id ?? null, playhead: 0 });
  await refreshStatus(p.id);
  void pull(p.id);
}

export async function newProject(kind: 'empty' | 'demo', name?: string) {
  ui.set({ busy: kind === 'demo' ? 'Building demo…' : null });
  try {
    const p = kind === 'demo' ? await createDemoProject() : newEmptyProject(name || 'Untitled song');
    if (name && kind === 'demo') p.name = name;
    await idb.putProject(p);
    const m = await idb.getSync(p.id);
    m.localRev = 1;
    await idb.putSync(m);
    await markNewProjectForCloud(p.id);
    await openProjectObject(p);
    void backupProject(p.id);
  } finally { ui.set({ busy: null }); }
}

export async function openProject(id: string) {
  await saveNow();
  const p = await idb.getProject(id);
  if (p) await openProjectObject(p);
}

export async function deleteLocalProject(id: string) {
  await idb.deleteProject(id);
  if (projectStore.get().project?.id === id) {
    const rest = await idb.listProjects();
    if (rest.length) await openProjectObject(rest.sort((a, b) => b.updatedAt - a.updatedAt)[0]);
    else await newProject('empty');
  }
}

export async function openCloudProject(id: string) {
  ui.set({ busy: 'Restoring from cloud…' });
  try { const p = await openFromCloud(id); await openProjectObject(p); toast('Project restored with all its audio', 'ok'); }
  catch (e) { toast((e as Error).message, 'error'); }
  finally { ui.set({ busy: null }); }
}

// ------------------------------------------------------------------ transport
export async function togglePlay() {
  const e = engine();
  if (e.playing) { stopTransport(); return; }
  try { await e.play(ui.get().playhead); }
  catch (err) { toast(`Playback failed: ${(err as Error).message}`, 'error'); }
}
export function stopTransport() {
  const e = engine();
  if (recState) { void stopRecording(); return; }
  const wasPlaying = e.playing;
  const pos = e.currentBeat();
  e.stop(wasPlaying ? pos : 0);
  ui.set({ playing: false, playhead: wasPlaying ? pos : 0 });
}
export function seek(beat: number) {
  const b = Math.max(0, beat);
  ui.set({ playhead: b });
  engine().setPosition(b);
}
export function setMetronome(on: boolean) { engine().metronome = on; ui.set({ metronome: on }); }

// ------------------------------------------------------------------ tracks
export function addTrack(kind: TrackKind) {
  const p = getProject();
  const t = makeTrack(kind, p.tracks.length);
  commit((d) => { d.tracks.push(t); });
  ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: kind === 'audio' ? 'clip' : 'instrument' });
  return t.id;
}
export function deleteTrack(id: string) {
  commit((d) => { d.tracks = d.tracks.filter((t) => t.id !== id); d.clips = d.clips.filter((c) => c.trackId !== id); });
  ui.set({ selectedTrackId: getProject().tracks[0]?.id ?? null, selectedClipIds: [] });
}
export function setSynthPreset(trackId: string, name: string) {
  commit((d) => { const t = d.tracks.find((x) => x.id === trackId); if (t) t.synth = { ...SYNTH_PRESETS[name] }; });
}

// ------------------------------------------------------------------ clips
export function createClipAt(trackId: string, beat: number) {
  const p = getProject();
  const t = p.tracks.find((x) => x.id === trackId);
  if (!t || t.kind === 'audio') return;
  const bar = p.beatsPerBar;
  const start = Math.floor(beat / bar) * bar;
  const clip = t.kind === 'drums' ? makeDrumClip(t.id, start, t.drums!.pads.length, bar) : makeMidiClip(t.id, start, bar);
  commit((d) => { d.clips.push(clip); });
  ui.set({ selectedClipIds: [clip.id], selectedTrackId: t.id, editorTab: 'clip' });
}
export function deleteSelected() {
  const ids = new Set(ui.get().selectedClipIds);
  if (!ids.size) return;
  commit((d) => { d.clips = d.clips.filter((c) => !ids.has(c.id)); });
  ui.set({ selectedClipIds: [] });
}
export function duplicateSelected() {
  const ids = ui.get().selectedClipIds;
  const p = getProject();
  const copies = p.clips.filter((c) => ids.includes(c.id)).map(duplicateClip);
  if (!copies.length) return;
  commit((d) => { d.clips.push(...copies); });
  ui.set({ selectedClipIds: copies.map((c) => c.id) });
}
export function splitSelectedAt(beat = ui.get().playhead) {
  const p = getProject();
  const sel = ui.get().selectedClipIds;
  const targets = p.clips.filter((c) => (sel.length ? sel.includes(c.id) : c.trackId === ui.get().selectedTrackId) && beat > c.start && beat < c.start + c.length);
  if (!targets.length) { toast('Place the playhead inside a selected clip to split it'); return; }
  const newIds: string[] = [];
  commit((d) => {
    for (const t of targets) {
      const r = splitClip(t, beat, p.bpm);
      if (!r) continue;
      const i = d.clips.findIndex((c) => c.id === t.id);
      d.clips.splice(i, 1, r[0] as any, r[1] as any);
      newIds.push(r[1].id);
    }
  });
  ui.set({ selectedClipIds: newIds });
}

// ------------------------------------------------------------------ import
export async function importFiles(files: File[], target?: { trackId?: string; beat?: number }) {
  for (const f of files) {
    const lower = f.name.toLowerCase();
    try {
      if (lower.endsWith('.mid') || lower.endsWith('.midi')) await importMidi(f, target?.beat ?? ui.get().playhead);
      else if (lower.endsWith('.zip') || lower.endsWith('.432studio')) await restoreBackup(f);
      else await importAudio(f, target);
    } catch (e) {
      toast(`Could not import “${f.name}”: ${(e as Error).message || 'unsupported or corrupt file'}`, 'error', 8000);
    }
  }
}

async function importMidi(f: File, beat: number) {
  const p = getProject();
  const r = importMidiFile(await f.arrayBuffer(), p, Math.max(0, Math.floor(beat / p.beatsPerBar) * p.beatsPerBar));
  if (!r.clips.length) { toast('That MIDI file has no notes', 'error'); return; }
  commit((d) => {
    d.tracks.push(...r.tracks);
    d.clips.push(...r.clips);
    if (p.clips.length === 0 && r.bpm) d.bpm = r.bpm;
  });
  ui.set({ selectedClipIds: [r.clips[0].id], selectedTrackId: r.tracks[0].id, editorTab: 'clip' });
  toast(`Imported ${r.clips.length} MIDI track${r.clips.length > 1 ? 's' : ''} (notes play at A4 = 432 Hz)`, 'ok');
}

async function importAudio(f: File, target?: { trackId?: string; beat?: number }) {
  ui.set({ busy: `Importing ${f.name}…` });
  try {
    const meta = await addAsset(f, f.name);
    const p = getProject();
    let trackId = target?.trackId;
    const tr = p.tracks.find((t) => t.id === trackId);
    if (!tr || tr.kind !== 'audio') {
      const sel = p.tracks.find((t) => t.id === ui.get().selectedTrackId && t.kind === 'audio');
      trackId = sel?.id;
    }
    const beat = Math.max(0, target?.beat ?? ui.get().playhead);
    const lenBeats = meta.duration / secPerBeat(p.bpm);
    const clip = makeAudioClip('', meta.id, beat, lenBeats, f.name.replace(/\.[^.]+$/, ''));
    commit((d) => {
      if (!trackId) {
        const t = makeTrack('audio', d.tracks.length, clip.name.slice(0, 30));
        d.tracks.push(t);
        trackId = t.id;
      }
      clip.trackId = trackId!;
      d.clips.push(clip);
    });
    ui.set({ selectedClipIds: [clip.id], selectedTrackId: trackId!, editorTab: 'clip' });
    toast(`Imported “${f.name}” — set its source tuning in the clip editor`, 'ok');
  } finally { ui.set({ busy: null }); }
}

export async function loadSamplerSample(trackId: string, f: File) {
  const meta = await addAsset(f, f.name);
  commit((d) => {
    const t = d.tracks.find((x) => x.id === trackId);
    if (t?.sampler) Object.assign(t.sampler, { assetId: meta.id, sampleName: f.name, sourceTuning: 'unknown', rootConfirmed: false, fineCents: 0 });
  });
}
export async function loadPadSample(trackId: string, padIndex: number, f: File) {
  const meta = await addAsset(f, f.name);
  commit((d) => {
    const pad = d.tracks.find((x) => x.id === trackId)?.drums?.pads[padIndex];
    if (pad) Object.assign(pad, { voice: 'sample', assetId: meta.id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 16), sourceTuning: 'unknown' });
  });
}

// ------------------------------------------------------------------ export / backup
export async function exportSong() {
  const p = getProject();
  if (!p.clips.length) { toast('Nothing to export yet — add some clips first', 'error'); return; }
  ui.set({ exporting: true, busy: 'Rendering WAV…' });
  try {
    const blob = await exportWav(p, { bitDepth: 16 });
    download(blob, `${safeName(p.name)}-432Hz.wav`);
    toast(`Exported ${safeName(p.name)}-432Hz.wav (${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
  } catch (e) { toast(`Export failed: ${(e as Error).message}`, 'error'); }
  finally { ui.set({ exporting: false, busy: null }); }
}

export async function downloadBackup() {
  await saveNow();
  const p = getProject();
  ui.set({ busy: 'Packing backup…' });
  try {
    const blob = await createBackup(p);
    download(blob, `${safeName(p.name)}.432studio.zip`);
    toast('Backup downloaded (arrangement, tuning and original audio)', 'ok');
  } catch (e) { toast((e as Error).message, 'error'); }
  finally { ui.set({ busy: null }); }
}

export async function restoreBackup(f: File) {
  ui.set({ busy: 'Restoring backup…' });
  try {
    const peek = await readBackup(f, { asCopy: false }).catch((e) => { throw e; });
    let project = peek.project;
    if (await idb.getProject(project.id)) {
      const replace = window.confirm(`“${project.name}” already exists on this device.\n\nOK = replace it with the backup\nCancel = restore as a separate copy`);
      if (!replace) project = { ...project, id: uuid(), name: `${project.name} (restored)` };
    }
    await idb.putProject(project);
    const m = await idb.getSync(project.id);
    m.localRev += 1;
    await idb.putSync(m);
    await markNewProjectForCloud(project.id);
    await openProjectObject(project);
    void backupProject(project.id);
    toast(`Restored “${project.name}” with ${peek.assetCount} audio file${peek.assetCount === 1 ? '' : 's'}`, 'ok');
    peek.warnings.forEach((w) => toast(w, 'error', 9000));
  } catch (e) { toast((e as Error).message, 'error', 8000); }
  finally { ui.set({ busy: null }); }
}

// ------------------------------------------------------------------ live input + MIDI recording
const held = new Map<string, { trackId: string; note: number; playNote: number }>();

export function handleMidi(m: MidiMsg) {
  if (m.type === 'on') liveNoteOn(m.note, m.velocity, 'midi');
  else if (m.type === 'off') liveNoteOff(m.note, 'midi');
  else releaseHeld('midi');
}
/** Release every note held from a source (stuck-note protection). Recording keeps the notes, closed now. */
export function releaseHeld(source?: 'midi' | 'keys') {
  for (const [k, h] of [...held]) {
    if (source && !k.startsWith(source + ':')) continue;
    liveNoteOff(h.note, k.startsWith('midi:') ? 'midi' : 'keys');
  }
}
function liveTarget(): string | null {
  const p = projectStore.get().project;
  if (!p) return null;
  const armed = p.tracks.find((t) => t.armed && t.kind !== 'audio');
  if (armed) return armed.id;
  const sel = p.tracks.find((t) => t.id === ui.get().selectedTrackId);
  return sel && sel.kind !== 'audio' ? sel.id : null;
}

export function liveNoteOn(note: number, velocity = ui.get().typingVelocity, source: 'midi' | 'keys' = 'keys') {
  const trackId = liveTarget();
  if (!trackId) return;
  const t = getProject().tracks.find((x) => x.id === trackId)!;
  const playNote = t.kind === 'drums' ? drumPadForNote(note, t.drums!.pads.length, source) : note;
  if (playNote < 0) return;
  const key = `${source}:${note}`;
  const prev = held.get(key);
  if (prev) liveNoteOff(note, source); // repeated note-on without note-off: never leave the first one hanging
  held.set(key, { trackId, note, playNote });
  void engine().noteOn(trackId, playNote, velocity);
  if (recState && recState.midi.has(trackId)) {
    recState.midi.get(trackId)!.open.set(playNote, { start: engine().currentBeat(), velocity });
  }
}
export function liveNoteOff(note: number, source: 'midi' | 'keys' = 'keys') {
  const key = `${source}:${note}`;
  const h = held.get(key);
  if (!h) return;
  held.delete(key);
  const playNote = h.playNote;
  engine().noteOff(h.trackId, playNote);
  const cap = recState?.midi.get(h.trackId);
  const o = cap?.open.get(playNote);
  if (cap && o) {
    cap.open.delete(playNote);
    cap.notes.push({ id: uid('n'), pitch: playNote, start: o.start, length: Math.max(0.05, engine().currentBeat() - o.start), velocity: Math.round(o.velocity * 127) });
  }
}
export const heldNoteCount = () => held.size;

/**
 * Drum pads from notes. MIDI controllers: GM pad layout, C1 (36) = pad 1, chromatic upward.
 * Computer keys: white keys A S D F G H J K = 8 pads per bank; octave up/down (X/Z) switches bank of 8.
 */
function drumPadForNote(note: number, pads: number, source: 'midi' | 'keys' = 'keys') {
  if (source === 'midi') {
    const k = note >= 36 ? note - 36 : -1;
    return k >= 0 && k < pads ? k : -1;
  }
  const oct = ui.get().octave;
  const rel = note - (oct + 1) * 12;
  const white = [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6, 7][rel] ?? -1;
  if (white < 0) return -1;
  const k = white + 8 * Math.max(0, oct - 4);
  return k < pads ? k : -1;
}

// ------------------------------------------------------------------ recording
interface RecState {
  startBeat: number;
  mic: { recorder: Recorder; trackId: string } | null;
  midi: Map<string, { open: Map<number, { start: number; velocity: number }>; notes: MidiNote[] }>;
  meterRaf: number;
}
let recState: RecState | null = null;

export async function toggleRecord() {
  if (recState) { await stopRecording(); return; }
  const p = getProject();
  const armed = p.tracks.filter((t) => t.armed);
  if (!armed.length) { toast('Arm a track (●) in the track list before recording', 'error'); return; }
  const e = engine();
  await e.resume();
  const audioTrack = armed.find((t) => t.kind === 'audio');
  let mic: RecState['mic'] = null;
  if (audioTrack) {
    try {
      const stream = await getMicStream();
      const rec = new Recorder(e.ctx, stream);
      await rec.start();
      mic = { recorder: rec, trackId: audioTrack.id };
    } catch (err) {
      const m = err instanceof MicError ? err.message : `Recording could not start: ${(err as Error).message}`;
      toast(m, 'error', 10000);
      ui.set({ recording: false });
      if (!armed.some((t) => t.kind !== 'audio')) return;
    }
  }
  const midi: RecState['midi'] = new Map();
  armed.filter((t) => t.kind !== 'audio').forEach((t) => midi.set(t.id, { open: new Map(), notes: [] }));
  const startBeat = ui.get().playhead;
  recState = { startBeat, mic, midi, meterRaf: 0 };
  ui.set({ recording: true });
  e.ignoreLoop = true;
  await e.play(startBeat);
  if (mic?.recorder.analyser) {
    const an = mic.recorder.analyser;
    const buf = new Float32Array(an.fftSize);
    const tick = () => { if (!recState) return; ui.set({ inputLevel: level(an, buf) }); recState.meterRaf = requestAnimationFrame(tick); };
    recState.meterRaf = requestAnimationFrame(tick);
  }
}

export async function stopRecording() {
  const st = recState;
  if (!st) return;
  recState = null;
  cancelAnimationFrame(st.meterRaf);
  const e = engine();
  const endBeat = e.currentBeat();
  // close notes still held
  for (const cap of st.midi.values()) for (const [pitch, o] of cap.open) cap.notes.push({ id: uid('n'), pitch, start: o.start, length: Math.max(0.05, endBeat - o.start), velocity: Math.round(o.velocity * 127) });
  // clock mapping must be read before stopping
  const clock = e.clock;
  const take = st.mic ? await st.mic.recorder.stop() : null;
  const latency = st.mic ? e.outputLatency() + st.mic.recorder.inputLatency() : 0;
  const takeBeat = take ? clock.beatAt(take.startTime - latency) : 0;
  e.stop(endBeat);
  e.ignoreLoop = false;
  ui.set({ recording: false, playing: false, playhead: endBeat, inputLevel: 0 });
  const p = getProject();
  const newClipIds: string[] = [];
  const bar = p.beatsPerBar;
  commit((d) => {
    for (const [trackId, cap] of st.midi) {
      if (!cap.notes.length) continue;
      const t = d.tracks.find((x) => x.id === trackId)!;
      const start = Math.floor(st.startBeat / bar) * bar;
      const end = Math.max(...cap.notes.map((n) => n.start + n.length));
      const length = Math.max(bar, Math.ceil((end - start) / bar) * bar);
      if (t.kind === 'drums') {
        const c: DrumClip = makeDrumClip(trackId, start, t.drums!.pads.length, length);
        c.steps = emptyPattern(t.drums!.pads.length);
        for (const n of cap.notes) {
          const step = Math.round((n.start - start) / 0.25);
          if (n.pitch >= 0 && n.pitch < c.steps.length) c.steps[n.pitch][((step % 16) + 16) % 16] = Math.max(0.3, n.velocity / 127);
        }
        c.name = 'Recorded beat';
        d.clips.push(c); newClipIds.push(c.id);
      } else {
        const c = makeMidiClip(trackId, start, length);
        c.name = 'Recorded MIDI';
        c.notes = cap.notes.map((n) => ({ ...n, start: n.start - start }));
        d.clips.push(c); newClipIds.push(c.id);
      }
    }
  });
  if (take && st.mic) {
    if (take.duration < 0.05) { toast('The recording was empty', 'error'); return; }
    const count = p.clips.filter((c) => c.type === 'audio' && c.recorded).length + 1;
    const meta = await addAsset(take.wav, `Take ${count}.wav`);
    let start = takeBeat, offset = 0;
    if (start < 0) { offset = -start * secPerBeat(p.bpm); start = 0; }
    const clip: AudioClip = {
      ...makeAudioClip(st.mic.trackId, meta.id, start, (take.duration - offset) / secPerBeat(p.bpm), `Take ${count}`),
      offset, recorded: true, sourceTuning: 'unknown', pitchClass: 'pitched',
    };
    commit((d) => { d.clips.push(clip); });
    newClipIds.push(clip.id);
    toast(`Recorded ${take.duration.toFixed(1)} s on “${p.tracks.find((t) => t.id === st.mic!.trackId)?.name}” at bar ${Math.floor(start / bar) + 1}`, 'ok');
  }
  if (newClipIds.length) ui.set({ selectedClipIds: newClipIds, editorTab: 'clip' });
}
export const isRecording = () => !!recState;

// ------------------------------------------------------------------ history
export { undo, redo };

// ------------------------------------------------------------------ verification
/** Render and play a Pure Sine MIDI note 69 and measure the frequency in export and live playback. */
export async function verifyReference(): Promise<{ exportHz: number; playbackHz: number }> {
  const base = newEmptyProject('Reference check');
  const t = makeTrack('synth', 0, 'Sine');
  t.synth = { ...SYNTH_PRESETS['Pure Sine'] };
  const c = makeMidiClip(t.id, 0, 8);
  c.notes = [{ id: 'n', pitch: 69, start: 0, length: 8, velocity: 100 }];
  const test: Project = { ...base, bpm: 120, tracks: [t], clips: [c] };
  const buf = await renderProject(test, { tail: 0.2 });
  const d = buf.getChannelData(0);
  const mid = Math.floor(buf.sampleRate * 1.5);
  const exportHz = yin(d.subarray(mid, mid + 4096), buf.sampleRate).freq;

  const e = engine();
  const real = getProject();
  const wasAt = ui.get().playhead;
  e.stop();
  e.setProject(test);
  await e.play(0);
  await new Promise((r) => setTimeout(r, 700));
  const an = e.analyser;
  const tb = new Float32Array(an.fftSize);
  an.getFloatTimeDomainData(tb);
  const playbackHz = yin(tb, e.ctx.sampleRate).freq;
  e.stop(wasAt);
  e.setProject(real);
  ui.set({ playing: false, playhead: wasAt });
  return { exportHz, playbackHz };
}

function exposeTestHooks() {
  (window as any).__432 = {
    engine: engine(), getProject, commit, verifyReference, renderProject, ui, beatsToSec, projectEndBeat,
    getDecoded, idb, clipAcceptsTrack, saveNow, seekForTest: seek, C: controllerApi(),
  };
  (window as any).__432assets = { getDecoded, getProcessed, getRendered };
  (window as any).__432dsp = { yin };
  (window as any).__432cloud = { supabase, syncStore, resolveConflict };
}

// ------------------------------------------------------------------ pad sampler / slicer
function monoOf(buf: AudioBuffer, s0 = 0, e0 = buf.duration): Float32Array {
  const a = Math.floor(s0 * buf.sampleRate), b = Math.min(buf.length, Math.ceil(e0 * buf.sampleRate));
  const m = new Float32Array(Math.max(0, b - a));
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < m.length; i++) m[i] += d[a + i] / buf.numberOfChannels; }
  return m;
}

async function setupSlicer(trackId: string, assetId: string, name: string, range?: { start: number; end: number }, bpmHint?: number) {
  const buf = await getDecoded(assetId);
  const s0 = range?.start ?? 0, e0 = range?.end ?? buf.duration;
  const est = bpmHint ? { bpm: bpmHint, bars: Math.max(1, Math.round(((e0 - s0) * bpmHint) / 240)) } : estimateLoopBpm(e0 - s0);
  const markers = detectTransients(monoOf(buf, s0, e0), buf.sampleRate, 16).map((t) => s0 + t);
  commit((d) => {
    const t = d.tracks.find((x) => x.id === trackId);
    if (t?.drums) t.drums.slicer = { assetId, name, markers, sourceBpm: est.bpm, bars: est.bars, start: s0, end: e0 };
  });
  ui.set({ selectedTrackId: trackId, editorTab: 'instrument' });
  toast(`Found ${markers.length} slices · loop ≈ ${est.bpm} BPM (${est.bars} bar${est.bars > 1 ? 's' : ''}) — edit markers, then map to pads`, 'ok', 6000);
}

/** Load a loop into the drum track's slicer (original is kept untouched). */
export async function loadSlicerLoop(trackId: string, f: File) {
  try {
    const meta = await addAsset(f, f.name);
    await setupSlicer(trackId, meta.id, f.name.replace(/\.[^.]+$/, ''));
  } catch (e) { toast(`Could not load “${f.name}”: ${(e as Error).message || 'unsupported or corrupt audio'}`, 'error', 8000); }
}

/** Chop an audio clip on the timeline (e.g. a recorded percussion take) into a drum track's pads. */
export async function sliceClipToPads(clipId: string, drumTrackId?: string) {
  const p = getProject();
  const c = p.clips.find((x) => x.id === clipId);
  if (!c || c.type !== 'audio') return;
  let tid = drumTrackId ?? p.tracks.find((t) => t.kind === 'drums' && t.id === ui.get().selectedTrackId)?.id;
  if (!tid) {
    const t = makeTrack('drums', p.tracks.length, `${c.name.slice(0, 20)} pads`);
    t.drums!.pads = [];
    commit((d) => { d.tracks.push(t); });
    tid = t.id;
  }
  const dur = beatsToSec(c.length, p.bpm) / clipStretch(c, p.bpm);
  await setupSlicer(tid, c.assetId, c.name, { start: c.offset, end: c.offset + dur }, p.bpm);
  return tid;
}

export async function autoSlice(trackId: string, mode: 'transients' | 'beats' | number) {
  const t = getProject().tracks.find((x) => x.id === trackId);
  const sl = t?.drums?.slicer;
  if (!sl) return;
  const buf = await getDecoded(sl.assetId);
  const { s0, e0 } = sliceRange(sl, buf.duration);
  let markers: number[];
  if (mode === 'transients') markers = detectTransients(monoOf(buf, s0, e0), buf.sampleRate, 16).map((x) => s0 + x);
  else if (mode === 'beats') markers = equalSlices(e0 - s0, Math.min(16, Math.max(1, sl.bars * 4))).map((x) => s0 + x);
  else markers = equalSlices(e0 - s0, mode).map((x) => s0 + x);
  commit((d) => { const s = d.tracks.find((x) => x.id === trackId)?.drums?.slicer; if (s) s.markers = markers; });
}

export function setSlicer(trackId: string, fn: (s: Slicer) => void, coalesce?: string) {
  commit((d) => { const s = d.tracks.find((x) => x.id === trackId)?.drums?.slicer; if (s) fn(s as Slicer); }, { coalesce });
}

/**
 * Map the current slices onto pads. Previously mapped slice pads of the same loop are replaced (their rows in
 * every clip of the track are removed); new slice pads are appended so the kit and existing patterns stay intact.
 */
export async function mapSlicesToPads(trackId: string): Promise<number> {
  const p = getProject();
  const t = p.tracks.find((x) => x.id === trackId);
  const sl = t?.drums?.slicer;
  if (!t || !sl) return -1;
  const buf = await getDecoded(sl.assetId);
  const pads = slicePads(sl, buf.duration, 16);
  let first = 0;
  commit((d) => {
    const tr = d.tracks.find((x) => x.id === trackId)!;
    const keep = tr.drums!.pads.map((pd, i) => ({ pd, i })).filter(({ pd }) => !(pd.assetId === sl.assetId && pd.start != null));
    const keepIdx = keep.map((k) => k.i);
    for (const c of d.clips) if (c.type === 'drums' && c.trackId === trackId) c.steps = keepIdx.map((i) => c.steps[i] ?? new Array(16).fill(0));
    tr.drums!.pads = [...keep.map((k) => k.pd), ...pads] as any;
    first = keep.length;
    for (const c of d.clips) if (c.type === 'drums' && c.trackId === trackId) while (c.steps.length < tr.drums!.pads.length) c.steps.push(new Array(16).fill(0));
  });
  toast(`Mapped ${pads.length} slices to pads ${first + 1}–${first + pads.length} (keys: octave up with X for pads 9+, MIDI from C1)`, 'ok', 6000);
  return first;
}

/** Drum clips (one per bar) that replay the loop from its pads at the project tempo. */
export async function buildSlicePattern(trackId: string, atBeat = ui.get().playhead) {
  const p = getProject();
  const t = p.tracks.find((x) => x.id === trackId);
  const sl = t?.drums?.slicer;
  if (!t || !sl) return;
  let first = t.drums!.pads.findIndex((pd) => pd.assetId === sl.assetId && pd.start != null);
  if (first < 0) first = await mapSlicesToPads(trackId);
  const tr = getProject().tracks.find((x) => x.id === trackId)!;
  const buf = await getDecoded(sl.assetId);
  const pats = slicePatterns(sl, buf.duration, first, tr.drums!.pads.length);
  const bar = p.beatsPerBar;
  const start = Math.floor(atBeat / bar) * bar;
  const clips = pats.map((steps, i) => ({ ...makeDrumClip(trackId, start + i * bar, tr.drums!.pads.length, bar), steps, name: `${sl.name.slice(0, 14)} ${i + 1}` }));
  commit((d) => { d.clips.push(...clips); });
  ui.set({ selectedClipIds: [clips[0].id], selectedTrackId: trackId, editorTab: 'clip' });
  return clips.map((c) => c.id);
}

/** Tempo matching for audio clips: stretch from the source tempo to the project tempo (pitch kept). */
export async function setClipWarp(clipId: string, on: boolean, sourceBpm?: number) {
  const p = getProject();
  const c = p.clips.find((x) => x.id === clipId);
  if (!c || c.type !== 'audio') return;
  const durations = await assetDurations([c.assetId]);
  const total = durations[c.assetId] ?? beatsToSec(c.length, p.bpm);
  const bpm = sourceBpm ?? c.sourceBpm ?? estimateLoopBpm(total).bpm;
  commit((d) => {
    const x = d.clips.find((y) => y.id === clipId);
    if (x?.type !== 'audio') return;
    // keep the same stretch of source material: length in beats follows the new stretch
    const srcSec = beatsToSec(x.length, p.bpm) / clipStretch(x, p.bpm);
    x.warp = on; x.sourceBpm = bpm;
    x.length = (srcSec * clipStretch(x, p.bpm)) / secPerBeat(p.bpm);
  });
}

function controllerApi() {
  return { loadSlicerLoop, sliceClipToPads, autoSlice, mapSlicesToPads, buildSlicePattern, setClipWarp, importFiles, liveNoteOn, liveNoteOff, handleMidi, heldNoteCount, seek, togglePlay, stopTransport };
}
