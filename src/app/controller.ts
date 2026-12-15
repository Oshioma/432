import { FX_DEFS } from '../core/padFx';
import { dropKitEdits, isKitEdited, kitPads, kitRefOf, stashKitEdits } from '../core/kitEdits';
import { deleteItem, folders, libItem, library, loadLibrary, patterns, moveSong, renameItem, saveKit, savePattern, saveTemplate, myTemplates, type PatternRow, type SavedKit, type SavedPattern } from '../store/library';
import { getEngine, SMOOTH_KEY } from '../audio/engine';
import { sharedFxCount } from '../audio/padFx';
import { toggleLook } from '../core/drumLooks';
import { bellCacheSize } from '../audio/instruments';
import { addAsset, assetDurations, getDecoded, getProcessed, getRendered } from '../audio/assets';
import { detectTransients, equalSlices, estimateLoopBpm, slicePads, slicePatterns, sliceRange } from '../core/slicer';
import { clipStretch } from '../core/audioSpec';
import { audioSegments } from '../core/schedule';
import { createDemoProject } from '../audio/demo';
import { DEMOS } from '../audio/demos';
import { SYNTH_LIBRARIES, withSynthSound, type SynthFamily } from '../core/synthSounds';
import { BUILTIN_PATTERNS, builtinPattern } from '../core/patternLibrary';
import { TEMPLATES, templateProject } from '../core/templates';
import { exportWav, renderProject, renderStems, type StemResult } from '../audio/render';
import { exportMidiFile } from '../core/midiExport';
import { zip as zipAsync } from 'fflate';
import { connectMidi, type MidiMsg } from '../audio/midiInput';
import { noteName } from '../core/tuning';
import { getMicStream, level, levelTake, measureLatency, MicError, Recorder } from '../audio/recorder';
import {
  beatsToSec, clipAcceptsTrack, duplicateClip, emptyPattern, makeAudioClip, makeDrumClip, makeMidiClip, makeTrack,
  newEmptyProject, projectEndBeat, secPerBeat, splitClip, SYNTH_PRESETS, DRUM_KITS, RECORDED_KIT_INFO, KIT_GLUE, compUntouched,
} from '../core/project';
import { importMidiFile } from '../core/midiFile';
import { uid, uuid } from '../core/ids';
import { migrateProject } from '../core/migrate';
import { downloads } from './soundDownload';
import type { AudioClip, Clip, AutomationLane, AutomationParam, AutomationPoint, DrumClip, DrumPad, MidiNote, Project, Section, Slicer, Track, TrackFx, TrackKind } from '../core/types';
import { defaultFx } from '../core/migrate';
import { AUTOMATION_PARAMS } from '../core/automation';
import { addSection, deleteSection, duplicateSection, moveSection, reorderSections } from '../core/arrange';
import { isSamplePack, readSamplePack } from '../store/samplePack';
import { idb } from '../store/db';
import { commit, getProject, onProjectChange, projectStore, recoverJournal, redo, saveErrorListeners, saveNow, setOpenProject, undo } from '../store/projectStore';
import { describeError, unsupportedFileMessage } from '../lib/errors';
import { createBackup, download, readBackup, safeName } from '../store/backup';
import { toast, ui } from '../store/ui';
import { createStore } from '../lib/createStore';
import { backupProject, markNewProjectForCloud, openFromCloud, pull, refreshStatus, startSync } from '../cloud/sync';
import { yin } from '../dsp/pitchDetect';
import { syncCustomSounds, customSounds, saveCustomSynth, saveCustomSound, loadCustomSounds } from '../store/customSounds';
import { familyOf, LIBRARIES, type PadSound } from '../core/padSounds';
import { ensureSoundAudio } from '../audio/recordedLoader';
import { supabase } from '../cloud/supabase';
import { syncStore, resolveConflict, uploadStats, cloudRevisions, enableBackup } from '../cloud/sync';

const engine = () => getEngine();

// ------------------------------------------------------------------ boot / projects
export async function boot() {
  const e = engine();
  onProjectChange((p) => e.setProject(p));
  saveErrorListeners.add((err) => {
    if (err) toast(describeError(err, 'save'), 'error', 15000);
    else toast('Saving works again — your latest changes are stored on this device', 'ok', 4000);
  });
  e.on(({ playing, beat }) => {
    const s = ui.get();
    if (s.playing !== playing || Math.abs(s.playhead - beat) > 1e-4) ui.set({ playing, playhead: beat });
  });
  await startSync();
  // your sounds, kits and patterns: loaded at start so that signing in backs them up too (not only once a panel opens)
  void loadCustomSounds(); void loadLibrary();
  const last = await idb.kvGet<string>('lastProjectId');
  let p = last ? await idb.getProject(last) : undefined;
  const journal = recoverJournal(p, last ?? undefined);
  if (journal) {
    p = journal;
    await idb.putProject(journal);
    const m = await idb.getSync(journal.id); m.localRev += 1; await idb.putSync(m);
    toast('Recovered your last edit from before the page reloaded', 'ok', 4000);
  }
  if (p) await openProjectObject(p);
  else {
    const any = (await idb.listProjects()).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (any) await openProjectObject(any);
    else await newProject('demo');
  }
  engine().setListening(ui.get().listenVolume, ui.get().listenMuted);
  engine().onHeal((why, auto) => {
    // the rebuilt mix has new track channels: keep monitoring the microphone if a take is running
    const mic = recState?.mic;
    if (mic && recordingSettings().monitor) mic.recorder.monitorTo(engine().mixer.get(mic.trackId)?.input ?? null);
    if (auto) toast('The sound cut out inside the mix — fixed it and carried on playing', 'ok', 5000);
    else toast('Audio restarted', 'ok', 2500);
  });
  void connectMidi(handleMidi, (s) => {
    ui.set({ midiStatus: !s.supported ? 'MIDI: not supported in this browser' : s.enabled ? (s.inputs.length ? `MIDI: ${s.inputs.join(', ')}` : 'MIDI: no controller connected') : `MIDI: unavailable${s.error ? ' (' + s.error + ')' : ''}` });
    if (s.lost) toast(`MIDI controller “${s.lost}” disconnected — its held notes were released`, 'error', 6000);
  });
  exposeTestHooks();
}

const RECENT = 'recentSongs';
/** The songs opened most recently on this device, newest first (ids). Shown as “Recent” in My songs. */
export async function recentSongs(): Promise<string[]> { return (await idb.kvGet<string[]>(RECENT)) ?? []; }
async function noteRecent(id: string) {
  const prev = await recentSongs();
  await idb.kvSet(RECENT, [id, ...prev.filter((x) => x !== id)].slice(0, 12));
}

async function openProjectObject(p: Project) {
  engine().stop(0);
  await setOpenProject(p);
  void noteRecent(p.id);
  engine().setProject(p);
  ui.set({ selectedClipIds: [], selectedTrackId: p.tracks[0]?.id ?? null, playhead: 0 });
  await refreshStatus(p.id);
  void pull(p.id);
}

export async function newProject(kind: 'empty' | 'demo' | 'template', name?: string, demo?: string) {
  ui.set({ busy: kind === 'demo' ? 'Building demo…' : null });
  try {
    const tpl = kind === 'template' ? TEMPLATES.find((x) => x.key === demo) : undefined;
    const p = kind === 'demo' ? await (demo && DEMOS[demo] ? DEMOS[demo].make() : createDemoProject())
      : tpl ? templateProject(tpl.key, name || (tpl.key === 'studio' ? 'Untitled song' : tpl.name))
      : newEmptyProject(name || 'Untitled song');
    if (name && kind === 'demo') p.name = name;
    await idb.putProject(p);
    const m = await idb.getSync(p.id);
    m.localRev = 1;
    await idb.putSync(m);
    await markNewProjectForCloud(p.id);
    await openProjectObject(p);
    if (tpl) startTemplate(tpl);
    void backupProject(p.id);
  } finally { ui.set({ busy: null }); }
}
/** A template's first moment: the thing you came to do is selected and open (a groove loaded, the voice armed). */
function startTemplate(tpl: (typeof TEMPLATES)[number]) {
  const p = getProject();
  ui.set({ playhead: 0, editorCollapsed: false, focus: false });
  if (tpl.pattern) {
    const drums = p.tracks.find((t) => t.kind === 'drums');
    if (drums) loadPattern(drums.id, tpl.pattern, undefined, true);
    toast('Press Space to hear the groove — click the grid to change it', 'info', 5000);
  } else if (tpl.key === 'vocals') {
    const v = p.tracks.find((t) => t.kind === 'audio');
    if (v) ui.set({ selectedTrackId: v.id, selectedClipIds: [], editorTab: 'clip' });
    toast('Your Voice track is armed — press R (or ●) to record', 'info', 6000);
  } else {
    const first = p.tracks.find((t) => t.kind === 'synth') ?? p.tracks[0];
    if (first) ui.set({ selectedTrackId: first.id, selectedClipIds: [], editorTab: first.kind === 'synth' ? 'instrument' : 'clip' });
  }
}

/** Save As: copy the open project (with all its audio) under a new name and switch to the copy. The original stays as it was last saved. */
export async function saveProjectAs(name: string) {
  const clean = name.trim().slice(0, 120);
  if (!clean) return;
  await saveNow();
  const src = getProject();
  const now = Date.now();
  const copy: Project = { ...structuredClone(src), id: uuid(), name: clean, createdAt: now, updatedAt: now };
  await idb.putProject(copy);
  const m = await idb.getSync(copy.id);
  m.localRev = 1;
  await idb.putSync(m);
  await markNewProjectForCloud(copy.id);
  // swap to the copy in place: playback, playhead, selection and the open editor all carry on
  await setOpenProject(copy);
  void noteRecent(copy.id);
  const folder = folders().find((f) => f.data.songs.includes(src.id)); // the copy goes in the same folder as the original
  if (folder) void moveSong(copy.id, folder.id);
  await refreshStatus(copy.id);
  void backupProject(copy.id);
  toast(`Saved as “${clean}” — you're now working on the copy. “${src.name}” is unchanged.`, 'ok', 5000);
}

/**
 * Save as template: keep the open song, exactly as it is (tracks, sounds, effects, mix, sections, parts and audio),
 * under “My templates”. Signed in, it backs up to the account with its audio like a kit does.
 * A template of the same name is replaced (the caller asks first). The song itself is not changed.
 */
export async function saveAsTemplate(name: string, replaceId?: string) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  await saveNow();
  const src = getProject();
  const it = await saveTemplate(clean, { ...structuredClone(src), name: clean }, replaceId);
  toast(`Saved template “${clean}” — it's under Start from in the song menu`, 'ok', 5000);
  return it;
}

/** A new song from one of “My templates”: a full copy with a new identity; the template stays as it was. */
export async function newFromMyTemplate(id: string, name?: string) {
  const it = myTemplates().find((x) => x.id === id);
  if (!it) { toast('That template is no longer in your library', 'error'); return; }
  await saveNow();
  const now = Date.now();
  const p: Project = { ...migrateProject(structuredClone(it.data.project)), id: uuid(), name: (name || it.name).slice(0, 120), createdAt: now, updatedAt: now };
  await idb.putProject(p);
  const m = await idb.getSync(p.id);
  m.localRev = 1;
  await idb.putSync(m);
  await markNewProjectForCloud(p.id);
  await openProjectObject(p);
  ui.set({ playhead: 0, editorCollapsed: false, focus: false });
  void backupProject(p.id);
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
/**
 * One action to convert a 440 Hz audio clip to 432 (or back): non-destructive — the original audio is kept and the
 * shift is duration-preserving, exactly as the waveform editor's Convert button. Only clips labelled 440 qualify;
 * unverified audio is never converted on a guess.
 */
export function convertClipTo432(clipId: string, on = true) {
  const c = getProject().clips.find((x) => x.id === clipId);
  if (!c || c.type !== 'audio' || c.sourceTuning !== '440') return false;
  commit((d) => { const x = d.clips.find((y) => y.id === clipId); if (x?.type === 'audio') x.convert440 = on; });
  toast(on ? `“${c.name}” converted to 432 Hz — original kept, length unchanged` : `“${c.name}” back to its original 440 Hz`, 'ok', 3000);
  return true;
}
/** Double-click a clip: loop it (or the selected clips it's part of), turn looping on and play; the same again turns the loop off (playback carries on). */
export function loopClips(clipId: string) {
  const p = getProject(), sel = ui.get().selectedClipIds;
  const ids = sel.includes(clipId) && sel.length > 1 ? sel : [clipId];
  const cs = p.clips.filter((c) => ids.includes(c.id));
  if (!cs.length) return;
  const start = Math.min(...cs.map((c) => c.start)), end = Math.max(...cs.map((c) => c.start + c.length));
  if (p.loop.enabled && Math.abs(p.loop.start - start) < 1e-6 && Math.abs(p.loop.end - end) < 1e-6) {
    commit((d) => { d.loop.enabled = false; });
    toast('Loop off', 'info', 2000);
    return;
  }
  commit((d) => { d.loop = { enabled: true, start, end }; });
  const ph = ui.get().playhead;
  if (!ui.get().playing || ph < start || ph >= end) seek(start); // play starts at the loop
  if (!ui.get().playing) void togglePlay(); // and starts playing it (the double-click is the user gesture audio needs)
  const b0 = Math.floor(start / p.beatsPerBar) + 1, b1 = Math.max(b0, Math.ceil(end / p.beatsPerBar));
  toast(`Looping ${cs.length > 1 ? `${cs.length} clips` : `“${cs[0].name}”`} · ${b1 > b0 ? `bars ${b0}–${b1}` : `bar ${b0}`} · double-click again (or L) to stop`, 'ok', 3500);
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
  ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: kind === 'audio' ? 'clip' : 'instrument', editorCollapsed: false });
  return t.id;
}
/** The first free name in a series: “Bass”, then “Bass 2”, “Bass 3”… */
function freeName(base: string) {
  const names = new Set(getProject().tracks.map((x) => x.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
const FAMILY_START: Record<SynthFamily, { name: string; sound: string }> = {
  keys: { name: 'Keys', sound: 'Soft Keys' }, synthbass: { name: 'Bass', sound: 'Deep Bass' },
  synthpad: { name: 'Pad', sound: 'Warm Pad' }, bells: { name: 'Bells', sound: 'Carillon' },
};
/** An instrument track ready to play: Keys, Bass, Pad or Bells, on that library's starting sound, with its sound browser open. */
export function addInstrumentTrack(family: SynthFamily) {
  const p = getProject();
  const start = FAMILY_START[family];
  const t = makeTrack('synth', p.tracks.length, freeName(start.name));
  const lib = SYNTH_LIBRARIES[family];
  const snd = lib.sounds.find((x) => x.key === start.sound) ?? lib.sounds[0];
  t.synth = withSynthSound(snd.params, family, snd.key);
  commit((d) => { d.tracks.push(t); });
  ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'instrument', editorCollapsed: false });
  return t.id;
}
/** A Bells track: a synth track browsing the Bells library, starting on the tower bell. */
export function addBellsTrack() { return addInstrumentTrack('bells'); }
/** A voice / audio track, armed and selected: press Record (R) and sing. */
export function addVoiceTrack() {
  const p = getProject();
  const t = makeTrack('audio', p.tracks.length, freeName('Voice'));
  t.armed = true;
  commit((d) => { d.tracks.push(t); });
  ui.set({ selectedTrackId: t.id, selectedClipIds: [], editorTab: 'clip' });
  return t.id;
}
/** Move a track to a new place in the list (0 = top); its clips, mixer strip and automation go with it. */
export function moveTrack(id: string, to: number) {
  commit((d) => {
    const from = d.tracks.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [t] = d.tracks.splice(from, 1);
    d.tracks.splice(Math.max(0, Math.min(d.tracks.length, to)), 0, t);
  });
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
/**
 * Clip clipboard (Ctrl+C / Ctrl+V). Copies are kept in the app, not the system clipboard; audio copies reference
 * the same original recording (nothing is re-stored). Paste lands right after what was copied, on the same rows, and
 * every further paste continues after the previous one.
 */
let clipboard: { clips: Clip[]; span: number; nextStart: number; from: number } | null = null;

export function copySelected(): number {
  const ids = ui.get().selectedClipIds;
  const clips = getProject().clips.filter((c) => ids.includes(c.id));
  if (!clips.length) { toast('Select a clip to copy (click it in the timeline)'); return 0; }
  const from = Math.min(...clips.map((c) => c.start));
  const end = Math.max(...clips.map((c) => c.start + c.length));
  clipboard = { clips: JSON.parse(JSON.stringify(clips)), span: end - from, nextStart: end, from };
  toast(`Copied ${clips.length} clip${clips.length > 1 ? 's' : ''} — Ctrl+V pastes right after`, 'info', 2500);
  return clips.length;
}

export function pasteClipboard(): number {
  if (!clipboard) { toast('Nothing copied yet — select a clip and press Ctrl+C'); return 0; }
  const p = getProject();
  const cb = clipboard;
  const shift = cb.nextStart - cb.from;
  const copies = cb.clips
    .filter((c) => p.tracks.some((t) => t.id === c.trackId))
    .map((c) => { const x = duplicateClip(c); x.start = c.start + shift; return x; });
  if (!copies.length) { toast('The row these clips came from was deleted', 'error'); return 0; }
  commit((d) => { d.clips.push(...copies); });
  cb.nextStart += cb.span;
  ui.set({ selectedClipIds: copies.map((c) => c.id) });
  return copies.length;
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
    const unsupported = unsupportedFileMessage(f.name);
    if (unsupported && !f.type.startsWith('audio/')) { toast(unsupported, 'error', 9000); continue; }
    try {
      if (lower.endsWith('.mid') || lower.endsWith('.midi')) await importMidi(f, target?.beat ?? ui.get().playhead);
      else if (lower.endsWith('.zip') && !lower.endsWith('.432studio.zip') && (await isSamplePack(f))) await loadSamplePack(f, target?.trackId);
      else if (lower.endsWith('.zip') || lower.endsWith('.432studio')) await restoreBackup(f);
      else await importAudio(f, target);
    } catch (e) {
      toast(`Could not import “${f.name}”: ${describeError(e, 'general') || 'unsupported or corrupt file'}`, 'error', 9000);
    }
  }
}

async function importMidi(f: File, beat: number) {
  const p = getProject();
  let r: ReturnType<typeof importMidiFile>;
  try { r = importMidiFile(await f.arrayBuffer(), p, Math.max(0, Math.floor(beat / p.beatsPerBar) * p.beatsPerBar)); }
  catch { throw new Error('not a valid Standard MIDI File (it could not be parsed).'); }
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
    if (!pad) return;
    const role = familyOf(pad as DrumPad) ?? undefined; // a sample on the kick / snare pad keeps that pad's sound library
    Object.assign(pad, { voice: 'sample', assetId: meta.id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 16), sourceTuning: 'unknown', role });
    delete (pad as DrumPad).preset;
  });
}

// ------------------------------------------------------------------ export / backup
export async function exportSong(opts: { bitDepth?: 16 | 24; sampleRate?: number } = {}) {
  const p = getProject();
  if (!p.clips.length) { toast('Nothing to export yet — add some clips first', 'error'); return; }
  ui.set({ exporting: true, busy: 'Rendering WAV…' });
  try {
    const blob = await exportWav(p, { bitDepth: opts.bitDepth ?? 16, sampleRate: opts.sampleRate ?? 44100 });
    download(blob, `${safeName(p.name)}-432Hz.wav`);
    toast(`Exported ${safeName(p.name)}-432Hz.wav (${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
  } catch (e) { toast(`Export failed: ${(e as Error).message}`, 'error'); }
  finally { ui.set({ exporting: false, busy: null }); }
}

const STEMS_README = (p: Project, mode: 'dry' | 'processed', files: StemResult[], sr: number, bits: number) => `432 Studio stems — ${p.name}
Tuning: A4 = 432 Hz (12-TET). Tempo ${p.bpm} BPM, ${p.beatsPerBar}/4. ${sr} Hz, ${bits}-bit WAV.

ALIGNMENT
Every file starts at bar 1 (time 0) and all files have exactly the same length, including the effect tail.
Import them all at the very start of an empty DAW project and they line up sample-accurately.

HOW SHARED EFFECTS ARE HANDLED (${mode})
The reverb and delay in 432 Studio are shared buses fed by each track's send.
${mode === 'dry'
    ? `- Each track stem is DRY: its EQ, compressor, fader, pan and automation are applied, but it contains no reverb or
  delay and no master volume/limiter.
- "FX returns (reverb + delay).wav" contains the shared reverb and delay returns for the whole mix (only the wet
  signal). Dry stems + the FX returns stem add up to the mix before master volume and the limiter.
- Use this to re-do the space in another DAW: mute the FX stem and add your own reverb/delay.`
    : `- Each track stem is PROCESSED: its channel strip plus its own share of the shared reverb and delay (rendered by
  feeding only that track into the effects), through the master volume, before the limiter.
- Because the effects are linear, the processed stems add up to the mix before the master limiter. The limiter is
  not baked into any stem — add your own bus limiter if needed.`}
- Mute/solo is ignored for stems (every stem is complete). Muted in the mix: ${files.filter((f) => f.muted).map((f) => f.name).join(', ') || 'none'}.

FILES
${files.map((f) => '- ' + f.name).join('\n')}

MIDI
Use "Export MIDI" for the note data. To hear it at the right pitch in another DAW, set the instrument / project
master tuning to A4 = 432 Hz (or −31.77 cents).
`;

export async function exportStems(mode: 'dry' | 'processed', opts: { bitDepth?: 16 | 24; sampleRate?: number } = {}) {
  const p = getProject();
  if (!p.clips.length) { toast('Nothing to export yet — add some clips first', 'error'); return; }
  ui.set({ exporting: true, busy: 'Rendering stems…' });
  try {
    const sr = opts.sampleRate ?? 44100, bits = opts.bitDepth ?? 24;
    const stems = await renderStems(p, mode, { sampleRate: sr, bitDepth: bits }, (i, n) => ui.set({ busy: `Rendering stems… ${i}/${n}` }));
    const files: Record<string, Uint8Array> = {};
    for (const s of stems) files[s.name] = new Uint8Array(await s.blob.arrayBuffer());
    files['README.txt'] = new TextEncoder().encode(STEMS_README(p, mode, stems, sr, bits));
    const zipped = await new Promise<Uint8Array>((res, rej) => zipAsync(files, { level: 0 }, (e, d) => (e ? rej(e) : res(d))));
    const blob = new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
    download(blob, `${safeName(p.name)}-stems-${mode}-432Hz.zip`);
    toast(`Exported ${stems.length} time-aligned ${mode} stems (${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
    return stems.map((s) => s.name);
  } catch (e) { toast(`Stem export failed: ${(e as Error).message}`, 'error'); }
  finally { ui.set({ exporting: false, busy: null }); }
}

export function exportMidi() {
  const p = getProject();
  if (!p.clips.some((c) => c.type !== 'audio')) { toast('No MIDI or drum clips to export (audio clips are exported as WAV/stems)', 'error'); return; }
  const bytes = exportMidiFile(p);
  download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'audio/midi' }), `${safeName(p.name)}-A432.mid`);
  toast('Exported MIDI — set A4 = 432 Hz in your DAW when you open it (see Export → MIDI tuning)', 'ok', 7000);
  ui.set({ dialog: 'midi-tuning' });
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

// the note each held MIDI key is sounding (so a key lifted after the octave changed still stops the right note)
const midiShifted = new Map<number, number>();
export function handleMidi(m: MidiMsg) {
  if (m.type === 'on') {
    // MIDI octave −/+ (the 🎹 pill): melodic tracks only — drum pads stay on their keys
    const tid = liveTarget();
    const drums = !!tid && getProject().tracks.find((x) => x.id === tid)?.kind === 'drums';
    const note = drums ? m.note : Math.max(0, Math.min(127, m.note + 12 * ui.get().midiOctave));
    midiShifted.set(m.note, note);
    const dt = drums ? getProject().tracks.find((x) => x.id === tid) : null;
    const padI = dt ? drumPadForNote(m.note, dt.drums!.pads.length, 'midi') : -1;
    const drumName = dt ? (padI >= 0 ? dt.drums!.pads[padI].name : 'no drum on this key') : '';
    ui.set({ midiLast: `Note ${noteName(m.note)} (${m.note})${note !== m.note ? ` → ${noteName(note)}` : ''}${dt ? ` → ${drumName}` : ''} · velocity ${Math.round(m.velocity * 127)}` });
    liveNoteOn(note, m.velocity, 'midi');
  } else if (m.type === 'off') {
    const note = midiShifted.get(m.note) ?? m.note;
    midiShifted.delete(m.note);
    liveNoteOff(note, 'midi');
  } else if (m.type === 'other') ui.set({ midiLast: m.text });
  else { midiShifted.clear(); releaseHeld('midi'); }
}
/** Top-bar speaker: listening volume (kept on this device) and mute (this visit only). Never touches the mix. */
/** One-click drum look (end of each step row): swap that drum's effects for it, or click again to go back. */
export function setDrumLook(trackId: string, padIndex: number, name: string) {
  commit((d) => {
    const pad = d.tracks.find((x) => x.id === trackId)?.drums?.pads[padIndex];
    if (pad) toggleLook(pad as DrumPad, name);
  });
}

/** “Smoother playback”: a bigger output buffer. The browser fixes it when the audio starts, so it applies after a reload. */
export async function setSmoothPlayback(on: boolean) {
  try { localStorage.setItem(SMOOTH_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  ui.set({ smoothPlayback: on });
  if (window.confirm(`${on ? 'Smoother playback on' : 'Low-latency playback'} — reload now to apply it? Your song is saved first.`)) {
    try { await saveNow(); } catch { /* it autosaved already */ }
    location.reload();
  } else toast('Applies the next time the page loads', 'ok', 3000);
}

/** Rebuild the mix and reopen the speakers — what a refresh fixes, without losing your place (top-bar speaker / ⋯). */
export async function restartAudio() { await engine().restartAudio('manual'); }

export function setListening(patch: { volume?: number; muted?: boolean }) {
  const s = ui.get();
  const volume = patch.volume != null ? Math.max(0, Math.min(1, patch.volume)) : s.listenVolume;
  // dragging the volume up unmutes, as on any speaker control
  const muted = patch.muted ?? (patch.volume != null && patch.volume > 0 ? false : s.listenMuted);
  ui.set({ listenVolume: volume, listenMuted: muted });
  try { localStorage.setItem('432.listenVolume', String(volume)); } catch { /* private mode */ }
  engine().setListening(volume, muted);
}

/** MIDI octave −/+: shift notes from the MIDI keyboard (kept on this device). */
export function setMidiOctave(n: number) {
  const v = Math.max(-4, Math.min(4, Math.round(n)));
  ui.set({ midiOctave: v });
  try { localStorage.setItem('432.midiOctave', String(v)); } catch { /* private mode */ }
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
    // a note played in the moment between pressing R and playback starting counts from the start of the take
    const at = engine().playing ? engine().currentBeat() : recState.startBeat;
    recState.midi.get(trackId)!.open.set(playNote, { start: at, velocity });
    updateLiveTakes(at);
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
    const at = engine().playing ? engine().currentBeat() : o.start + 0.05;
    cap.notes.push({ id: uid('n'), pitch: playNote, start: o.start, length: Math.max(0.05, at - o.start), velocity: Math.round(o.velocity * 127) });
    updateLiveTakes(at);
  }
}
export const heldNoteCount = () => held.size;

/**
 * Drum pads from notes. MIDI controllers: GM pad layout, C1 (36) = pad 1, chromatic upward.
 * Computer keys: white keys A S D F G H J K = 8 pads per bank; octave up/down (X/Z) switches bank of 8.
 */
function drumPadForNote(note: number, pads: number, source: 'midi' | 'keys' = 'keys') {
  if (source === 'midi') {
    // C2 (36) is the first drum, C#2 the second … (the usual pad layout); every octave repeats the kit, so a small
    // keyboard plays the drums wherever its keys are (C = first drum, usually the kick)
    if (pads <= 0) return -1;
    const span = 12 * Math.ceil(pads / 12);
    const k = (((note - 36) % span) + span) % span;
    return k < pads ? k : -1;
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
  playFrom: number;
  loopRec: { start: number; end: number } | null;
  mic: { recorder: Recorder; trackId: string } | null;
  midi: Map<string, { open: Map<number, { start: number; velocity: number }>; notes: MidiNote[] }>;
  meterRaf: number;
  /** live waveform of the mic take in song beats (rebuilt from the recorder's peaks as they arrive) */
  wave: { beats: number[]; peaks: number[]; read: number; latency: number };
}
let recState: RecState | null = null;

/** The take being recorded, drawn on the timeline as you play (notes in song beats; `pitch` is a pad index on drums). */
export interface LiveTake {
  trackId: string; start: number; end: number; drums: boolean; rows: number; notes: { pitch: number; start: number; length: number }[];
  /** audio takes: the input's waveform so far — a peak (0–1) at each song beat */
  wave?: { beats: number[]; peaks: number[]; level?: boolean };
}
export const liveRec = createStore<{ takes: LiveTake[] }>({ takes: [] });
function updateLiveTakes(now: number) {
  const st = recState;
  if (!st) { if (liveRec.get().takes.length) liveRec.set({ takes: [] }); return; }
  const p = getProject(), bar = p.beatsPerBar;
  const takes: LiveTake[] = [];
  for (const [trackId, cap] of st.midi) {
    const t = p.tracks.find((x) => x.id === trackId);
    if (!t) continue;
    const notes = cap.notes.filter((n) => n.start >= st.startBeat - 0.125).map((n) => ({ pitch: n.pitch, start: n.start, length: n.length }));
    for (const [pitch, o] of cap.open) if (o.start >= st.startBeat - 0.125) notes.push({ pitch, start: o.start, length: Math.max(0.05, now - o.start) });
    const start = Math.floor(st.startBeat / bar) * bar;
    takes.push({ trackId, start, end: Math.max(start + 0.25, now), drums: t.kind === 'drums', rows: t.drums?.pads.length ?? 0, notes });
  }
  if (st.mic && p.tracks.some((x) => x.id === st.mic!.trackId)) {
    const rec = st.mic.recorder, w = st.wave, e = engine(), sr = e.ctx.sampleRate;
    for (; w.read < rec.livePeaks.length; w.read++) {
      const beat = e.clock.beatAt(rec.liveFrames[w.read] / sr - w.latency);
      if (beat < st.startBeat - 1e-6) continue; // count-in
      // loop recording: a new pass starts the picture again (the take lanes keep every pass)
      if (w.beats.length && beat < w.beats[w.beats.length - 1] - 0.25) { w.beats = []; w.peaks = []; }
      w.beats.push(beat); w.peaks.push(rec.livePeaks[w.read]);
    }
    const start = st.loopRec ? st.loopRec.start : st.startBeat;
    takes.push({ trackId: st.mic.trackId, start, end: Math.max(start + 0.25, now), drums: false, rows: 0, notes: [], wave: { beats: w.beats, peaks: w.peaks, level: recordingSettings().autoLevel !== false } });
  }
  liveRec.set({ takes });
}

export function recordingSettings() {
  return getProject().recording ?? { countInBars: 0, monitor: false, manualOffsetMs: 0, inputDeviceId: null, loopTakes: true, measuredLatencyMs: null };
}
export function setRecordingSettings(fn: (r: NonNullable<Project['recording']>) => void) {
  commit((d) => { if (!d.recording) d.recording = { ...recordingSettings() }; fn(d.recording); }, { history: false });
}

/** Open the chosen input; fall back to the default input (with a notice) if the chosen one is gone. */
async function openInput(deviceId: string | null) {
  try { return await getMicStream(deviceId ?? undefined); }
  catch (e) {
    if (deviceId && e instanceof MicError && e.kind === 'unavailable') {
      toast('The selected input is not connected — recording from the default input instead', 'error', 7000);
      setRecordingSettings((r) => { r.inputDeviceId = null; });
      return getMicStream();
    }
    throw e;
  }
}

/** Total time from the transport to a recorded sample: output + input latency (measured if available) + manual offset. */
function recordLatency(rec: Recorder | null) {
  const rs = recordingSettings();
  const base = rs.measuredLatencyMs != null ? rs.measuredLatencyMs / 1000 : engine().outputLatency() + (rec?.inputLatency() ?? 0);
  return base + (rs.manualOffsetMs || 0) / 1000;
}

let finishing: Promise<void> | null = null;
/** Resolves when the last take has been saved (asset stored and clip committed). */
export const recordingSettled = () => finishing ?? Promise.resolve();

let liveTick = 0;
export async function toggleRecord() {
  if (recState) { await stopRecording(); return; }
  if (finishing) await finishing; // never start a take while the previous one is still being saved
  const p = getProject();
  const rs = recordingSettings();
  let armed = p.tracks.filter((t) => t.armed);
  if (!armed.length) {
    // nothing armed: record on the selected track (R straight away, no need to press ● first)
    const sel = p.tracks.find((t) => t.id === ui.get().selectedTrackId);
    if (!sel) { toast('Select a track (or arm one with ●) to record on it', 'error'); return; }
    commit((d) => { const t = d.tracks.find((x) => x.id === sel.id); if (t) t.armed = true; }, { history: false });
    armed = getProject().tracks.filter((t) => t.armed);
    toast(`Recording on “${sel.name}” — press R again to stop`, 'ok', 3000);
  }
  const e = engine();
  await e.resume();
  const audioTrack = armed.find((t) => t.kind === 'audio');
  let mic: RecState['mic'] = null;
  if (audioTrack) {
    try {
      const stream = await openInput(rs.inputDeviceId);
      const rec = new Recorder(e.ctx, stream);
      await rec.start();
      if (rs.monitor) rec.monitorTo(e.mixer.get(audioTrack.id)?.input ?? null);
      rec.onInputLost = () => {
        toast('The audio input disconnected — recording stopped and the audio captured so far was kept', 'error', 9000);
        void stopRecording();
      };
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
  const loopOn = p.loop.enabled && p.loop.end > p.loop.start && rs.loopTakes && !!mic;
  const here = ui.get().playhead;
  // takes start on a bar: back to the start of this bar, or on to the next one if it is less than a beat away
  // (the song then plays from here up to it, so you hear it coming)
  const bpb = p.beatsPerBar, barStart = Math.floor(here / bpb + 1e-9) * bpb, into = here - barStart;
  let startBeat = into < 1e-6 ? barStart : bpb - into <= 1 + 1e-6 ? barStart + bpb : barStart;
  if (loopOn) { if (startBeat < p.loop.start || startBeat >= p.loop.end) startBeat = p.loop.start; }
  const countIn = Math.max(0, rs.countInBars) * p.beatsPerBar;
  const playFrom = Math.min(startBeat - countIn, startBeat > here ? here : Infinity);
  recState = { startBeat, playFrom, loopRec: loopOn ? { start: p.loop.start, end: p.loop.end } : null, mic, midi, meterRaf: 0, wave: { beats: [], peaks: [], read: 0, latency: mic ? recordLatency(mic.recorder) : 0 } };
  ui.set({ recording: true });
  e.ignoreLoop = !loopOn;
  e.countInUntil = countIn > 0 ? startBeat : null;
  await e.play(playFrom);
  const an = mic?.recorder.analyser;
  const buf = an ? new Float32Array(an.fftSize) : null;
  const tick = () => {
    if (!recState) return;
    const raw = e.rawBeat();
    const ci = raw < recState.startBeat - 1e-6 ? Math.ceil(recState.startBeat - raw) : null;
    ui.set({ inputLevel: an && buf ? level(an, buf) : 0, countIn: ci });
    const nowMs = performance.now();
    if (nowMs - liveTick > 66) { liveTick = nowMs; updateLiveTakes(Math.max(recState.startBeat, raw)); }
    recState.meterRaf = requestAnimationFrame(tick);
  };
  recState.meterRaf = requestAnimationFrame(tick);
}

/** Make a clip a take clip (its own audio becomes take 1) so further takes can be layered and comped. */
function ensureTakes(c: AudioClip) {
  if (!c.takes?.length) {
    const id = uid('take');
    c.takes = [{ id, assetId: c.assetId, offset: 0, name: 'Take 1', recordedAt: Date.now() }];
    c.activeTake = id;
    c.comp = [];
  }
}

export function stopRecording(): Promise<void> {
  const st = recState;
  if (!st) return finishing ?? Promise.resolve();
  recState = null;
  liveRec.set({ takes: [] });
  const job = finishRecording(st).finally(() => { if (finishing === job) finishing = null; });
  finishing = job;
  return job;
}

async function finishRecording(st: RecState) {
  cancelAnimationFrame(st.meterRaf);
  const e = engine();
  const endBeat = e.currentBeat();
  for (const cap of st.midi.values()) for (const [pitch, o] of cap.open) cap.notes.push({ id: uid('n'), pitch, start: o.start, length: Math.max(0.05, endBeat - o.start), velocity: Math.round(o.velocity * 127) });
  // the clock mapping (with loop-jump anchors) must be read before stopping
  const anchors = e.clock.anchors();
  const bpmNow = e.clock.bpm;
  const beatAt = (t: number) => e.clock.beatAt(t);
  const raw = st.mic ? await st.mic.recorder.stop() : null;
  // auto-level (Recording setup, on by default): a quiet take comes in at a usable level
  const lv = raw && recordingSettings().autoLevel !== false ? levelTake(raw) : { take: raw, boostDb: 0 };
  const take = lv.take;
  const lvNote = lv.boostDb >= 0.5 ? ` · levelled up ${lv.boostDb.toFixed(1)} dB` : '';
  const latency = st.mic ? recordLatency(st.mic.recorder) : 0;
  e.stop(st.loopRec ? st.loopRec.start : Math.max(st.startBeat, endBeat));
  e.ignoreLoop = false;
  e.countInUntil = null;
  ui.set({ recording: false, playing: false, playhead: st.loopRec ? st.loopRec.start : endBeat, inputLevel: 0, countIn: null });
  const p = getProject();
  const newClipIds: string[] = [];
  const bar = p.beatsPerBar;
  commit((d) => {
    for (const [trackId, cap] of st.midi) {
      const notes = cap.notes.filter((n) => n.start >= st.startBeat - 0.125);
      if (!notes.length) continue;
      const t = d.tracks.find((x) => x.id === trackId)!;
      const start = Math.floor(st.startBeat / bar) * bar;
      const end = Math.max(...notes.map((n) => n.start + n.length));
      const length = Math.max(bar, Math.ceil((end - start) / bar) * bar);
      if (t.kind === 'drums') {
        const c: DrumClip = makeDrumClip(trackId, start, t.drums!.pads.length, length);
        c.steps = emptyPattern(t.drums!.pads.length);
        for (const n of notes) {
          const step = Math.round((n.start - start) / 0.25);
          if (n.pitch >= 0 && n.pitch < c.steps.length) c.steps[n.pitch][((step % 16) + 16) % 16] = Math.max(0.3, n.velocity / 127);
        }
        c.name = 'Recorded beat';
        d.clips.push(c); newClipIds.push(c.id);
      } else {
        const c = makeMidiClip(trackId, start, length);
        c.name = 'Recorded MIDI';
        c.notes = notes.map((n) => ({ ...n, start: n.start - start }));
        d.clips.push(c); newClipIds.push(c.id);
      }
    }
  });
  if (take && st.mic) {
    if (take.duration < 0.05) { toast('The recording was empty', 'error'); return; }
    const trackId = st.mic.trackId;
    const spb = 60 / bpmNow;
    const n0 = p.clips.filter((c) => c.type === 'audio' && c.recorded).reduce((n, c) => n + Math.max(1, c.type === 'audio' ? c.takes?.length ?? 1 : 1), 0) + 1;
    const meta = await addAsset(take.wav, `Recording ${new Date().toISOString().slice(0, 19)}.wav`);
    // file time f is heard at transport time take.startTime + f − latency
    const fileTimeOfCtx = (t: number) => t + latency - take.startTime;
    if (st.loopRec) {
      const L = st.loopRec.end - st.loopRec.start, Lsec = L * spb;
      const passes: { offset: number; covered: number }[] = [];
      // pass 0: virtual loop start on the first anchor segment
      const a0 = anchors[0];
      const t0LoopStart = a0.time + (st.loopRec.start - a0.beat) * spb;
      const jumpTimes = anchors.slice(1).map((x) => x.time);
      const recStartT = a0.time + (st.startBeat - a0.beat) * spb;
      const recEndT = take.startTime + take.duration - latency;
      const starts = [t0LoopStart, ...jumpTimes];
      starts.forEach((ts, i) => {
        const from = i === 0 ? recStartT : ts;
        const to = Math.min(recEndT, i + 1 < starts.length ? starts[i + 1] : recEndT);
        passes.push({ offset: fileTimeOfCtx(ts), covered: Math.max(0, to - from) / Lsec });
      });
      let keep = passes.filter((ps, i) => ps.covered >= (i === passes.length - 1 ? 0.5 : 0.75));
      let partial = false;
      // never throw a recording away: a short recording becomes one (partial) take, aligned where it was played
      if (!keep.length) {
        const best = passes.reduce((x, y) => (y.covered > x.covered ? y : x), passes[0]);
        if (!best || best.covered <= 0) { toast('The recording was empty', 'error'); return; }
        keep = [best];
        partial = true;
      }
      let clipId = '';
      commit((d) => {
        let c = d.clips.find((x) => x.type === 'audio' && x.trackId === trackId && Math.abs(x.start - st.loopRec!.start) < 1e-6 && Math.abs(x.length - L) < 1e-6 && x.recorded) as AudioClip | undefined;
        if (!c) {
          c = { ...makeAudioClip(trackId, meta.id, st.loopRec!.start, L, `Loop takes`), recorded: true, sourceTuning: 'unknown', pitchClass: 'pitched', offset: 0, takes: [], comp: [] };
          d.clips.push(c);
        } else ensureTakes(c);
        let k = c.takes!.length;
        for (const ps of keep) {
          const id = uid('take');
          c.takes!.push({ id, assetId: meta.id, offset: ps.offset - c.offset, name: `Take ${++k}`, recordedAt: Date.now() });
          c.activeTake = id;
        }
        if (c.assetId === meta.id && c.takes![0]?.assetId === meta.id) c.offset = 0;
        clipId = c.id;
      });
      newClipIds.push(clipId);
      if (partial) toast(`Recorded ${(take.duration).toFixed(1)} s — shorter than the loop, kept as a take where you played it${lvNote}`, 'ok', 6000);
      else toast(`Recorded ${keep.length} take${keep.length > 1 ? 's' : ''} over the loop — comp them in the clip editor${lvNote}`, 'ok', 6000);
    } else {
      const takeBeat = beatAt(take.startTime - latency);
      let start = takeBeat, offset = 0;
      if (start < st.startBeat) { offset = (st.startBeat - start) * spb; start = st.startBeat; }
      const lenBeats = (take.duration - offset) / spb;
      const end = start + lenBeats;
      // overdub: recording over an earlier recorded clip on this track adds a take lane to it
      const target = p.clips.find((c) => c.type === 'audio' && c.trackId === trackId && c.recorded && c.start < end - 0.25 && c.start + c.length > start + 0.25) as AudioClip | undefined;
      if (target) {
        let tid = '';
        commit((d) => {
          const c = d.clips.find((x) => x.id === target.id) as AudioClip;
          ensureTakes(c);
          // file time for the clip's timeline position t: (c.start − takeBeat)·spb + t = c.offset + extra + t
          const extra = (c.start - takeBeat) * spb - c.offset;
          tid = uid('take');
          c.takes!.push({ id: tid, assetId: meta.id, offset: extra, name: `Take ${c.takes!.length + 1}`, recordedAt: Date.now() });
          c.activeTake = tid;
          const newEnd = Math.max(c.start + c.length, end);
          c.length = newEnd - c.start;
        });
        newClipIds.push(target.id);
        toast(`Overdub added as take lane ${(getProject().clips.find((c) => c.id === target.id) as AudioClip).takes!.length} on “${target.name}”${lvNote}`, 'ok');
      } else {
        const clip: AudioClip = { ...makeAudioClip(trackId, meta.id, start, lenBeats, `Take ${n0}`), offset, recorded: true, sourceTuning: 'unknown', pitchClass: 'pitched' };
        commit((d) => { d.clips.push(clip); });
        newClipIds.push(clip.id);
        toast(`Recorded ${take.duration.toFixed(1)} s on “${p.tracks.find((t) => t.id === trackId)?.name}” at bar ${Math.floor(start / bar) + 1}${lvNote}`, 'ok');
      }
    }
  }
  if (newClipIds.length) ui.set({ selectedClipIds: newClipIds, editorTab: 'clip' });
}

/** Loopback latency test; stores the measured round trip, used instead of the browser-reported value. */
export async function runLatencyTest(): Promise<number | null> {
  const e = engine();
  await e.resume();
  try {
    const sec = await measureLatency(e.ctx, recordingSettings().inputDeviceId);
    if (sec == null) { toast('No clicks were heard back. Turn the speakers up near the mic (or use a loopback cable) and try again.', 'error', 9000); return null; }
    setRecordingSettings((r) => { r.measuredLatencyMs = Math.round(sec * 10000) / 10; });
    toast(`Measured round-trip latency: ${(sec * 1000).toFixed(1)} ms — recordings are shifted by this amount`, 'ok', 7000);
    return sec;
  } catch (err) { toast((err as Error).message, 'error', 9000); return null; }
}

/** Comp: assign [from, to) (beats from the clip start) to a take; overlapping comp regions are cut. */
export function setCompRegion(clipId: string, from: number, to: number, takeId: string) {
  if (to - from < 1 / 64) return;
  commit((d) => {
    const c = d.clips.find((x) => x.id === clipId) as AudioClip | undefined;
    if (!c?.takes) return;
    const out: { from: number; to: number; takeId: string }[] = [];
    for (const s of c.comp ?? []) {
      if (s.to <= from || s.from >= to) { out.push(s); continue; }
      if (s.from < from) out.push({ ...s, to: from });
      if (s.to > to) out.push({ ...s, from: to });
    }
    out.push({ from, to, takeId });
    out.sort((a, b) => a.from - b.from);
    const merged: typeof out = [];
    for (const s of out) {
      const l = merged[merged.length - 1];
      if (l && l.takeId === s.takeId && Math.abs(l.to - s.from) < 1e-6) l.to = s.to; else merged.push({ ...s });
    }
    c.comp = merged;
  });
}
export function setActiveTake(clipId: string, takeId: string, clearComp = false) {
  commit((d) => { const c = d.clips.find((x) => x.id === clipId) as AudioClip | undefined; if (c?.takes) { c.activeTake = takeId; if (clearComp) c.comp = []; } });
}
/** Audition a single take (or the comp when takeId is null) of a clip. */
export async function auditionTake(clipId: string, takeId: string | null) {
  const e = engine();
  const c = getProject().clips.find((x) => x.id === clipId);
  if (!c) return;
  if (e.playing) stopTransport();
  e.takeOverride = takeId ? { [clipId]: takeId } : null;
  const off = e.on(({ playing }) => { if (!playing) { e.takeOverride = null; off(); } });
  await e.play(c.start, { soloClipId: clipId, until: c.start + c.length });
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
    engine: engine(), getProject, commit, verifyReference, renderProject, ui, library, sounds: { SYNTH_LIBRARIES }, downloads, beatsToSec, projectEndBeat,
    getDecoded, idb, clipAcceptsTrack, saveNow, sharedFxCount, SYNTH_LIBRARIES, withSynthSound, bellCacheSize, seekForTest: seek, C: controllerApi(), audioSegments,
    recInputTrack: () => recState?.mic?.recorder.inputTrack() ?? null, recordingSettled, levelTake, renderStems, exportMidiFile, SYNTH_PRESETS, padFx: { FX_DEFS }, bellSounds: () => SYNTH_LIBRARIES.bells.sounds, DRUM_KITS, isKitEdited,
  };
  (window as any).__432assets = { getDecoded, getProcessed, getRendered };
  (window as any).__432dsp = { yin };
  (window as any).__432cloud = { supabase, syncStore, resolveConflict, uploadStats, cloudRevisions, backupProject, enableBackup, syncCustomSounds, customSounds, saveCustomSynth, saveCustomSound };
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
  return { runLatencyTest, setCompRegion, setActiveTake, auditionTake, toggleRecord, stopRecording, setRecordingSettings, recordingSettings, loadSlicerLoop, sliceClipToPads, autoSlice, mapSlicesToPads, buildSlicePattern, setClipWarp, importFiles, setTrackFx, setTrackMix, setMaster, meterLevels, resetClip, addAutomationLane, setAutomationPoints, removeAutomationLane, createSection, sectionAction, reorderSectionsTo, updateSection, setClipSwing, quantizeNotes, nudgeNotes, setNoteVelocity, humanizeNotes, setDrumKit, saveKitAs, saveKitOver, renameLibraryItem, deleteLibraryItem, savePatternAs, loadPattern, loadSamplePack, newProject, exportStems, exportMidi, exportSong, openCloudProject, addTrack, moveTrack, loopClips, liveNoteOn, liveNoteOff, handleMidi, setMidiOctave, setListening, restartAudio, setSmoothPlayback, setDrumLook, heldNoteCount, seek, togglePlay, stopTransport };
}

// ------------------------------------------------------------------ Stage 5: mixer, automation, sections, groove, kits
export function setTrackFx(trackId: string, fn: (fx: TrackFx, t: Track) => void, coalesce?: string) {
  commit((d) => { const t = d.tracks.find((x) => x.id === trackId); if (t) { t.fx ??= defaultFx(); fn(t.fx as TrackFx, t as Track); } }, { coalesce });
}
export function setTrackMix(trackId: string, patch: Partial<Pick<Track, 'volume' | 'pan' | 'mute' | 'solo'>>, coalesce?: string) {
  commit((d) => { const t = d.tracks.find((x) => x.id === trackId); if (t) Object.assign(t, patch); }, { coalesce });
}
export function setMaster(fn: (m: NonNullable<Project['master']>) => void, coalesce?: string) {
  commit((d) => { d.master ??= { volume: 0.8, reverbDecay: 2.2, delayBeats: 0.75, delayFeedback: 0.35 }; fn(d.master); }, { coalesce });
}
export function meterLevels() { return engine().meterLevels(); }
export function resetClip() { engine().resetClip(); }

/** Add (or show) an automation lane, seeded with the parameter's current value at the song start. */
export function addAutomationLane(trackId: string, param: AutomationParam): string | null {
  let id: string | null = null;
  commit((d) => {
    const t = d.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.automation ??= [];
    const ex = t.automation.find((l) => l.param === param);
    if (ex) { ex.visible = true; id = ex.id; return; }
    const lane: AutomationLane = { id: uid('aut'), param, points: [], visible: true };
    t.automation.push(lane);
    id = lane.id;
  });
  ui.set({ showAutomation: { ...ui.get().showAutomation, [trackId]: true } });
  return id;
}
export function setAutomationPoints(trackId: string, laneId: string, fn: (pts: AutomationPoint[]) => void, coalesce?: string) {
  commit((d) => {
    const lane = d.tracks.find((x) => x.id === trackId)?.automation?.find((l) => l.id === laneId);
    if (!lane) return;
    fn(lane.points);
    const { min, max } = AUTOMATION_PARAMS[lane.param];
    for (const pt of lane.points) { pt.beat = Math.max(0, pt.beat); pt.value = Math.min(max, Math.max(min, pt.value)); }
    lane.points.sort((a, b) => a.beat - b.beat);
  }, { coalesce });
}
export function removeAutomationLane(trackId: string, laneId: string) {
  commit((d) => { const t = d.tracks.find((x) => x.id === trackId); if (t?.automation) t.automation = t.automation.filter((l) => l.id !== laneId); });
}

export function createSection(name?: string, start?: number, length?: number) {
  const p = getProject();
  const loop = p.loop.end > p.loop.start ? p.loop : null;
  const bar = p.beatsPerBar;
  const st = start ?? (loop ? loop.start : Math.floor(ui.get().playhead / bar) * bar);
  const len = length ?? (loop ? loop.end - loop.start : 8 * bar);
  let id = '';
  commit((d) => { id = addSection(d as Project, name ?? `Section ${(d.sections?.length ?? 0) + 1}`, st, len).id; });
  return id;
}
export function sectionAction(id: string, action: 'duplicate' | 'delete' | 'up' | 'down' | 'loop' | 'jump') {
  const s = getProject().sections?.find((x) => x.id === id);
  if (!s) return;
  if (action === 'loop') { commit((d) => { d.loop = { enabled: true, start: s.start, end: s.start + s.length }; }); return; }
  if (action === 'jump') { seek(s.start); return; }
  commit((d) => {
    if (action === 'duplicate') duplicateSection(d as Project, id);
    else if (action === 'delete') deleteSection(d as Project, id);
    else moveSection(d as Project, id, action === 'up' ? -1 : 1);
  });
}
export function reorderSectionsTo(order: string[]) { commit((d) => reorderSections(d as Project, order)); }
export function updateSection(id: string, patch: Partial<Section>, coalesce?: string) {
  commit((d) => { const s = d.sections?.find((x) => x.id === id); if (s) Object.assign(s, patch); }, { coalesce });
}

// groove
export function setClipSwing(clipId: string, swing: number) {
  commit((d) => { const c = d.clips.find((x) => x.id === clipId); if (c) c.swing = Math.max(0, Math.min(1, swing)); }, { coalesce: `swing:${clipId}` });
}
/** Move note starts toward the grid by `strength` (0..1); lengths are kept. */
export function quantizeNotes(clipId: string, grid: number, strength = 1, ids?: string[]) {
  commit((d) => {
    const c = d.clips.find((x) => x.id === clipId);
    if (c?.type !== 'midi') return;
    for (const n of c.notes) {
      if (ids && ids.length && !ids.includes(n.id)) continue;
      const q = Math.round(n.start / grid) * grid;
      n.start = Math.max(0, n.start + (q - n.start) * strength);
    }
  });
}
export function nudgeNotes(clipId: string, ids: string[], beats: number) {
  commit((d) => {
    const c = d.clips.find((x) => x.id === clipId);
    if (c?.type !== 'midi') return;
    for (const n of c.notes) if (ids.includes(n.id)) n.start = Math.max(0, n.start + beats);
  }, { coalesce: `nudge:${clipId}` });
}
export function setNoteVelocity(clipId: string, ids: string[], velocity: number, coalesce?: string) {
  commit((d) => {
    const c = d.clips.find((x) => x.id === clipId);
    if (c?.type !== 'midi') return;
    for (const n of c.notes) if (ids.includes(n.id)) n.velocity = Math.round(Math.max(1, Math.min(127, velocity)));
  }, { coalesce });
}
/** Small random timing (± ms) and velocity (± amount) variation, seeded so it is repeatable per note. */
export function humanizeNotes(clipId: string, ids: string[] | null, ms = 10, vel = 8) {
  const spb = secPerBeat(getProject().bpm);
  commit((d) => {
    const c = d.clips.find((x) => x.id === clipId);
    if (c?.type !== 'midi') return;
    for (const n of c.notes) {
      if (ids && ids.length && !ids.includes(n.id)) continue;
      let h = 0; for (const ch of n.id) h = (h * 31 + ch.charCodeAt(0)) | 0;
      const r1 = ((h >>> 0) % 1000) / 500 - 1, r2 = (((h >>> 10) >>> 0) % 1000) / 500 - 1;
      n.start = Math.max(0, n.start + (r1 * ms) / 1000 / spb);
      n.velocity = Math.round(Math.max(1, Math.min(127, n.velocity + r2 * vel)));
    }
  });
}

// kits and sample packs
function fitDrumRows(d: Project, trackId: string, n: number) {
  for (const c of d.clips) if (c.type === 'drums' && c.trackId === trackId) {
    while (c.steps.length < n) c.steps.push(new Array(16).fill(0));
  }
}
/**
 * Switch the drum track's kit: a built-in kit's name, or `my:<id>` for one of your saved kits. The kit you leave keeps
 * your edits (core/kitEdits); `original` = the kit as it comes.
 */
const kitRequest: Record<string, number> = {}; // newest kit choice per track, so a slow load can't land after a later pick
export async function setDrumKit(trackId: string, ref: string, original = false) {
  const req = (kitRequest[trackId] = (kitRequest[trackId] ?? 0) + 1);
  const t0 = getProject().tracks.find((x) => x.id === trackId);
  const mine = ref.startsWith('my:') ? libItem(ref.slice(3)) : undefined;
  if (!t0?.drums || (!DRUM_KITS[ref] && !mine)) return;
  const fresh = kitPads(t0, ref, original);
  if (!fresh) return;
  // recorded kits: fetch their files first (once; then they're stored like any sample)
  const recorded = mine ? [] : DRUM_KITS[ref]().map((p) => recordedSoundOf(p)).filter((x): x is PadSound => !!x);
  if (recorded.length) {
    ui.set({ busy: `Loading the ${ref} kit…` });
    try { await Promise.all(recorded.map((s) => ensureSoundAudio(s))); }
    catch (e) { toast((e as Error).message, 'error', 6000); return; }
    finally { ui.set({ busy: null }); }
    if (req !== kitRequest[trackId]) return; // a later choice (browsing with ◀ ▶ / arrows) wins
  }
  const restored = !original && !!t0.drums.kitEdits?.[ref];
  const glue = !mine ? KIT_GLUE[ref] : undefined;
  const glueSet = !!glue && compUntouched(t0.fx?.comp) && JSON.stringify(t0.fx?.comp) !== JSON.stringify(glue);
  commit((d) => {
    const t = d.tracks.find((x) => x.id === trackId) as Track | undefined;
    if (!t?.drums) return;
    stashKitEdits(t);
    if (original || restored) dropKitEdits(t, ref);
    // replace the kit's pads (new ids for a saved kit), keep any extra pads (e.g. slices) after them
    t.drums.pads = [...fresh.map((p) => (mine ? { ...p, id: uid('pad') } : p)), ...t.drums.pads.slice(fresh.length)] as DrumPad[];
    t.drums.kit = mine ? { ...(mine.data as SavedKit).info, name: mine.name, libraryId: mine.id }
      : recorded.length ? { name: ref, ...RECORDED_KIT_INFO, ...(recorded.some((s) => s.file?.startsWith('/samples/lofi-drums/')) ? { source: 'Real recordings with a lo-fi treatment, https://github.com/sgossner/VCSL (see SOUNDS.md)' } : {}) }
      : { name: ref, provenance: 'synthesized', author: '432 Studio', source: 'Synthesized in the browser (see SOUNDS.md)' };
    fitDrumRows(d as Project, trackId, t.drums.pads.length);
    // a mixed kit glues the whole track with its compressor — unless you've set the track's compressor yourself
    if (glue && t.fx && compUntouched(t.fx.comp)) t.fx.comp = { ...glue };
  });
  if (glueSet) toast(`${ref}: the drum track's compressor is now on to glue the kit (Mixer › Compressor · Ctrl+Z to undo)`, 'ok', 4500);
  else if (glue && !compUntouched(t0.fx?.comp)) toast(`${ref}: your own compressor settings on this track are kept`, 'ok', 4000);
  if (restored) toast(`${mine?.name ?? ref}: your edits are back (Reset kit for the original)`, 'ok', 4000);
}

/** The track's kit as a saved kit: every pad (without row mute / solo) and where it came from. */
function kitSnapshot(t: Track): SavedKit {
  const pads = (JSON.parse(JSON.stringify(t.drums!.pads)) as DrumPad[]).map((p) => { delete p.mute; delete p.solo; return p; });
  const { libraryId: _l, ...info } = t.drums!.kit ?? { name: 'Electronic', provenance: 'synthesized' as const, author: '432 Studio' };
  return { pads, info };
}
/** Save the drum track's kit (with all your edits) to My kits under a new name; the track is then on that kit. */
export async function saveKitAs(trackId: string, name: string) {
  const t = getProject().tracks.find((x) => x.id === trackId);
  if (!t?.drums) return null;
  const it = await saveKit(name, kitSnapshot(t));
  commit((d) => {
    const x = d.tracks.find((y) => y.id === trackId) as Track | undefined;
    if (!x?.drums) return;
    dropKitEdits(x, kitRefOf(x)); // its edits now live in the saved kit
    x.drums.kit = { ...(x.drums.kit ?? { name: 'Electronic', provenance: 'synthesized' }), name: it.name, libraryId: it.id };
  });
  toast(`Saved “${it.name}” to My kits — ${syncStore.get().user ? 'synced to your account' : 'on this device; sign in to have it on all your devices'}`, 'ok', 4000);
  return it.id;
}
/** Overwrite your saved kit the track is on with the track's pads. */
export async function saveKitOver(trackId: string) {
  const t = getProject().tracks.find((x) => x.id === trackId);
  const id = t?.drums?.kit?.libraryId, it = id ? libItem(id) : undefined;
  if (!t || !it) return;
  await saveKit(it.name, kitSnapshot(t), it.id);
  toast(`Saved your changes to “${it.name}”`, 'ok', 3000);
}
export async function renameLibraryItem(id: string, name: string) {
  await renameItem(id, name);
  const it = libItem(id);
  if (it?.kind === 'kit') commit((d) => { for (const t of d.tracks) if (t.drums?.kit?.libraryId === id) t.drums.kit.name = it.name; });
}
/** Remove one of your kits or patterns. Tracks on a removed kit keep their pads (like a loaded sample pack). */
export async function deleteLibraryItem(id: string) {
  const it = libItem(id);
  await deleteItem(id);
  if (it?.kind === 'kit') commit((d) => { for (const t of d.tracks) if (t.drums?.kit?.libraryId === id) delete t.drums.kit.libraryId; });
}

/** Save a drum clip's pattern (16 steps per row, soft hits kept, and its swing) to My patterns. */
export async function savePatternAs(clipId: string, name: string) {
  const p = getProject();
  const c = p.clips.find((x) => x.id === clipId);
  const t = c && p.tracks.find((x) => x.id === c.trackId);
  if (c?.type !== 'drums' || !t?.drums) return null;
  const rows: PatternRow[] = [];
  c.steps.forEach((steps, i) => {
    const pad = t.drums!.pads[i];
    if (pad && steps.some((v) => v > 0)) rows.push({ role: familyOf(pad), name: pad.name, index: i, steps: Array.from({ length: 16 }, (_, k) => steps[k] ?? 0) });
  });
  const it = await savePattern(name, { rows, ...(c.swing ? { swing: c.swing } : {}) });
  toast(`Saved pattern “${it.name}” — ${syncStore.get().user ? 'synced to your account' : 'on this device; sign in to have it on all your devices'}`, 'ok', 4000);
  return it.id;
}
/** Which pad each pattern row goes to: the same kind of drum, else the same name, else the same row. */
export function matchPatternRows(rows: PatternRow[], pads: DrumPad[]): (number | null)[] {
  const used = new Set<number>();
  const take = (i: number) => { used.add(i); return i; };
  return rows.map((r) => {
    let i = r.role ? pads.findIndex((p, k) => !used.has(k) && familyOf(p) === r.role) : -1;
    if (i < 0) i = pads.findIndex((p, k) => !used.has(k) && p.name.toLowerCase() === r.name.toLowerCase());
    if (i < 0 && r.index < pads.length && !used.has(r.index)) i = r.index;
    return i >= 0 ? take(i) : null;
  });
}
/** A pattern laid out on these pads: one 16-step row per pad. */
export function patternSteps(pat: SavedPattern, pads: DrumPad[]): number[][] {
  const steps = pads.map(() => new Array(16).fill(0));
  matchPatternRows(pat.rows, pads).forEach((i, k) => { if (i != null) steps[i] = pat.rows[k].steps.slice(0, 16); });
  return steps;
}
/** The pattern behind a drum clip's first bar — the one last loaded into it (edited or not), else any whose steps and
 *  swing it matches exactly — for the Patterns menu's “you are here”. */
export function clipPattern(clip: DrumClip, pads: DrumPad[]): { id: string; name: string; edited: boolean } | null {
  const mine = patterns(library.get().items).map((x) => ({ id: x.id, name: x.name, pat: x.data as SavedPattern }));
  const all = [...mine, ...BUILTIN_PATTERNS.map((b) => ({ id: b.id, name: b.name, pat: b.pattern }))];
  const same = (pat: SavedPattern) => (pat.swing ?? 0) === (clip.swing ?? 0)
    && patternSteps(pat, pads).every((r, i) => r.every((v, k) => v === (clip.steps[i]?.[k] ?? 0)));
  const named = clip.patternId ? all.find((x) => x.id === clip.patternId) : undefined;
  if (named) return { id: named.id, name: named.name, edited: !same(named.pat) };
  const hit = all.find((x) => same(x.pat));
  return hit ? { id: hit.id, name: hit.name, edited: false } : null;
}
/** Put one of your patterns into a drum clip (replacing its steps), or into a new one-bar clip at the playhead. */
export function loadPattern(trackId: string, patternId: string, clipId?: string, quiet = false) {
  const built = builtinPattern(patternId); // a built-in pattern (by genre), else one of yours
  const lib = built ? undefined : libItem(patternId);
  const it = built ? { name: built.name, data: built.pattern } : lib?.kind === 'pattern' ? lib : undefined;
  const p = getProject();
  const t = p.tracks.find((x) => x.id === trackId);
  if (!it || !t?.drums) return;
  const pat = it.data as SavedPattern, pads = t.drums.pads;
  const target = matchPatternRows(pat.rows, pads);
  let id = clipId && p.clips.some((c) => c.id === clipId && c.type === 'drums') ? clipId : undefined;
  const fresh = id ? null : makeDrumClip(trackId, Math.floor(ui.get().playhead / p.beatsPerBar) * p.beatsPerBar, pads.length, p.beatsPerBar);
  commit((d) => {
    let c = id ? d.clips.find((x) => x.id === id) : undefined;
    if (!c) { d.clips.push({ ...fresh!, name: it.name.slice(0, 20) }); c = d.clips[d.clips.length - 1]; }
    if (c.type !== 'drums') return;
    c.steps = patternSteps(pat, pads);
    if (pat.swing) c.swing = pat.swing; else delete c.swing;
    c.patternId = patternId;
  });
  if (!id) { id = fresh!.id; ui.set({ selectedClipIds: [id], selectedTrackId: trackId, editorTab: 'clip' }); }
  const missed = pat.rows.filter((_, k) => target[k] == null).map((r) => r.name);
  const tempo = built && Math.abs(p.bpm - built.bpm) > 2 ? ` · it grooves best around ${built.bpm} BPM (the song is at ${Math.round(p.bpm)})` : '';
  if (quiet && !missed.length) return; // browsing with ◀ ▶ / arrow keys: the menu shows which one it's on
  toast(missed.length ? `Loaded “${it.name}” — no drum in this kit for ${missed.join(', ')}${tempo}` : `Loaded “${it.name}”${tempo}`, missed.length ? 'info' : 'ok', tempo ? 6000 : 4000);
}
/** The built-in recorded sound a pad is set to, if any. */
function recordedSoundOf(p: DrumPad): PadSound | null {
  const fam = familyOf(p);
  const s = fam && p.assetId ? LIBRARIES[fam].sounds.find((x) => x.key === p.preset && x.file) : undefined;
  return s ?? null;
}
export async function loadSamplePack(f: File, trackId?: string) {
  ui.set({ busy: `Loading sample pack ${f.name}…` });
  try {
    const { kit, pads, warnings } = await readSamplePack(f);
    let tid = trackId ?? getProject().tracks.find((t) => t.id === ui.get().selectedTrackId && t.kind === 'drums')?.id;
    commit((d) => {
      let t = d.tracks.find((x) => x.id === tid);
      if (!t?.drums) { const nt = makeTrack('drums', d.tracks.length, kit.name.slice(0, 30)); d.tracks.push(nt); t = d.tracks[d.tracks.length - 1]; tid = nt.id; }
      stashKitEdits(t as Track);
      t.drums!.pads = [...pads, ...t.drums!.pads.slice(pads.length)] as DrumPad[];
      t.drums!.kit = kit;
      fitDrumRows(d as Project, t.id, t.drums!.pads.length);
    });
    ui.set({ selectedTrackId: tid!, editorTab: 'instrument' });
    toast(`Loaded “${kit.name}” (${pads.length} pads · ${kit.provenance}${kit.author ? ' · ' + kit.author : ''})`, 'ok', 6000);
    warnings.forEach((w) => toast(w, 'error', 8000));
    return tid!;
  } catch (e) { toast(`Sample pack: ${(e as Error).message}`, 'error', 8000); return null; }
  finally { ui.set({ busy: null }); }
}

// ------------------------------------------------------------------ shortcuts helpers
export const currentProject = () => projectStore.get().project;
export const songEnd = () => projectEndBeat(getProject());
/** A song that still has its starting name (“Untitled song”, or a copy of one). */
export const isUntitled = (name: string) => /^untitled\b/i.test(name.trim());
/** Save (Ctrl/⌘ S, Save in the songs menu). An untitled song asks for a name first; Cancel saves it as it is. */
export async function saveNowWithFeedback() {
  const p = currentProject();
  if (p && isUntitled(p.name)) {
    const n = window.prompt('Name this song', '');
    if (n?.trim()) commit((d) => { d.name = n.trim().slice(0, 120); });
  }
  if (await saveNow()) toast('Saved locally' + (syncStore.get().user ? ' · the cloud backup follows automatically' : ''), 'ok', 2500);
  else toast('Save failed — see the storage message; your edits are kept in memory and will be retried', 'error', 8000);
}
/** Q: quantise the selected MIDI clip's selected notes (or all) to 1/16 at 100 %. */
export function quantizeSelection() {
  const id = ui.get().selectedClipIds.at(-1);
  const c = id ? getProject().clips.find((x) => x.id === id) : undefined;
  if (c?.type !== 'midi') { toast('Select a MIDI clip to quantise (Q)', 'info', 2500); return; }
  quantizeNotes(c.id, 0.25, 1, ui.get().selectedNoteIds);
  toast('Quantised to 1/16', 'ok', 1500);
}
