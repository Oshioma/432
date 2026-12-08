import { addTrack, loadPattern, matchPatternRows, setDrumKit } from './controller';
import { commit, getProject } from '../store/projectStore';
import { toast, ui } from '../store/ui';
import { libItem, saveKit, type SavedKit, type SavedPattern } from '../store/library';
import { customSounds, type CustomFamily } from '../store/customSounds';
import { customSound, familyOf, withSound, type SoundFamily } from '../core/padSounds';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES, synthFamilyOf, type SynthFamily, type SynthSound } from '../core/synthSounds';
import { dropSoundEdits, soundParams, stashSoundEdits } from '../core/synthEdits';
import { defaultDrumPads, makeDrumClip, makeMidiClip, makeTrack } from '../core/project';
import { uid } from '../core/ids';
import { ensureSoundAudio, ensureSynthAudio } from '../audio/recordedLoader';
import { getEngine } from '../audio/engine';
import { renderProject } from '../audio/render';
import type { DrumPad, Project, SynthParams, Track } from '../core/types';

/**
 * What the Library page does with your kits, patterns and sounds: put them on a track of the open project, and
 * preview them (rendered offline through the same code as playback, then played once — the project is untouched).
 */

const isSynthFamily = (f: CustomFamily): f is SynthFamily => (SYNTH_FAMILIES as string[]).includes(f);

/** The selected track when it is the right kind, else the first one that is. */
function pickTrack(ok: (t: Track) => boolean): Track | undefined {
  const p = getProject();
  const sel = p.tracks.find((t) => t.id === ui.get().selectedTrackId);
  return sel && ok(sel) ? sel : p.tracks.find(ok);
}
const drumTrack = () => pickTrack((t) => t.kind === 'drums' && !!t.drums);
function ensureDrumTrack(): Track {
  const t = drumTrack();
  if (t) return t;
  const id = addTrack('drums');
  return getProject().tracks.find((x) => x.id === id)!;
}

/** Where a kit / pattern / sound would go (for the page's buttons). */
export function targetName(kind: 'kit' | 'pattern' | CustomFamily): string {
  if (kind === 'kit' || kind === 'pattern' || !isSynthFamily(kind)) return drumTrack()?.name ?? 'a new drum track';
  return synthTrackFor(kind)?.name ?? `a new ${SYNTH_LIBRARIES[kind].label} track`;
}

export async function useKit(id: string) {
  const t = ensureDrumTrack();
  await setDrumKit(t.id, 'my:' + id);
  ui.set({ selectedTrackId: t.id, editorTab: 'instrument' });
  toast(`${t.name} is on “${libItem(id)?.name ?? 'your kit'}”`, 'ok', 3000);
}

export function usePattern(id: string) {
  const t = ensureDrumTrack();
  const sel = ui.get().selectedClipIds.at(-1);
  const clip = getProject().clips.find((c) => c.id === sel && c.type === 'drums' && c.trackId === t.id);
  loadPattern(t.id, id, clip?.id);
}

export async function duplicateKit(id: string) {
  const it = libItem(id);
  if (!it || it.kind !== 'kit') return;
  const copy = await saveKit(`${it.name} copy`.slice(0, 40), JSON.parse(JSON.stringify(it.data)) as SavedKit);
  toast(`Made “${copy.name}”`, 'ok', 2500);
}

function synthTrackFor(family: SynthFamily): Track | undefined {
  return pickTrack((t) => t.kind === 'synth' && !!t.synth && synthFamilyOf(t) === family) ?? pickTrack((t) => t.kind === 'synth' && !!t.synth);
}

/** Put one of your sounds on a track: Bass / Keys / Pad on a synth track, a drum sound on the drum of its kind. */
export async function useSound(family: CustomFamily, slot: number) {
  const c = customSounds.get()[family][slot]?.sound;
  if (!c) return;
  if (isSynthFamily(family)) {
    if (!c.synth) return;
    try { await ensureSynthAudio(c.synth); } catch (e) { toast((e as Error).message, 'error', 5000); return; }
    let t = synthTrackFor(family);
    if (!t) {
      const nt = makeTrack('synth', getProject().tracks.length, SYNTH_LIBRARIES[family].label);
      commit((d) => { d.tracks.push(nt); });
      t = getProject().tracks.find((x) => x.id === nt.id)!;
    }
    const snd: SynthSound = { key: `custom:${c.id}`, name: c.name, desc: '', params: c.synth };
    const from = synthFamilyOf(t);
    const leaving = SYNTH_LIBRARIES[from].sounds.find((x) => x.key === t!.synth!.preset);
    const next = soundParams(t, snd, family);
    const id = t.id;
    commit((d) => {
      const x = d.tracks.find((y) => y.id === id) as Track | undefined;
      if (!x?.synth) return;
      stashSoundEdits(x, leaving, from); // the sound you leave keeps your edits
      x.synth = next;
      dropSoundEdits(x, family, snd.key);
    });
    ui.set({ selectedTrackId: id, editorTab: 'instrument' });
    toast(`${t.name} is now “${c.name}”`, 'ok', 3000);
    return;
  }
  const snd = customSound(c, family);
  try { await ensureSoundAudio(snd); } catch (e) { toast((e as Error).message, 'error', 5000); return; }
  const t = ensureDrumTrack();
  const i = t.drums!.pads.findIndex((p) => familyOf(p) === family);
  if (i < 0) { toast(`${t.name} has no ${family} drum for “${c.name}”`, 'info', 4000); return; }
  commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.drums) x.drums.pads[i] = withSound(x.drums.pads[i] as DrumPad, snd); });
  ui.set({ selectedTrackId: t.id, editorTab: 'instrument', drumPad: i });
  toast(`${t.drums!.pads[i].name} on ${t.name} is now “${c.name}”`, 'ok', 3000);
}

// ------------------------------------------------------------------ previews
let playing: AudioBufferSourceNode | null = null;
let token = 0;
export function stopPreview() {
  token++;
  try { playing?.stop(); } catch { /* already stopped */ }
  playing = null;
}

/** A one-track copy of the open project (same tempo, master and tuning) for an offline preview. */
function previewProject(t: Track, clip: Project['clips'][number]): Project {
  const base = getProject();
  return {
    ...JSON.parse(JSON.stringify({ ...base, tracks: [], clips: [], sections: [] })),
    tracks: [{ ...t, volume: 0.85, pan: 0, mute: false, solo: false, armed: false }],
    clips: [clip],
    loop: { enabled: false, start: 0, end: 4 },
  } as Project;
}

async function play(p: Project, beats: number, onEnd: () => void) {
  const my = ++token;
  try { playing?.stop(); } catch { /* */ }
  const buf = await renderProject(p, { from: 0, to: beats, tail: 1.2 });
  if (my !== token) return;
  const eng = getEngine();
  await eng.resume();
  const src = eng.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(eng.master);
  src.onended = () => { if (playing === src) { playing = null; onEnd(); } };
  playing = src;
  src.start();
}

/** ▶ on a kit: every drum once, in order. */
export async function previewKit(id: string, onEnd: () => void) {
  const it = libItem(id);
  if (!it || it.kind !== 'kit') return onEnd();
  const pads = JSON.parse(JSON.stringify((it.data as SavedKit).pads)) as DrumPad[];
  const t = makeTrack('drums', 0, 'Preview');
  t.drums = { pads };
  const n = Math.min(pads.length, 16), gap = Math.max(1, Math.floor(16 / Math.max(n, 1)));
  const c = makeDrumClip(t.id, 0, pads.length, 4);
  for (let i = 0; i < n; i++) c.steps[i][i * gap] = 0.9;
  await play(previewProject(t, c), 4, onEnd);
}

/** ▶ on a pattern: two bars on the drum track's kit (or the default kit). */
export async function previewPattern(id: string, onEnd: () => void) {
  const it = libItem(id);
  if (!it || it.kind !== 'pattern') return onEnd();
  const pat = it.data as SavedPattern;
  const src = drumTrack();
  const t = makeTrack('drums', 0, 'Preview');
  if (src?.drums) t.drums = { pads: JSON.parse(JSON.stringify(src.drums.pads)) };
  const pads = t.drums!.pads;
  const c = makeDrumClip(t.id, 0, pads.length, 8);
  matchPatternRows(pat.rows, pads).forEach((i, k) => { if (i != null) c.steps[i] = pat.rows[k].steps.slice(0, 16); });
  if (pat.swing) c.swing = pat.swing;
  await play(previewProject(t, c), 8, onEnd);
}

/** ▶ on a sound: Bass / Keys / Pad play their audition notes, a drum sound plays twice. */
export async function previewSound(family: CustomFamily, slot: number, onEnd: () => void) {
  const c = customSounds.get()[family][slot]?.sound;
  if (!c) return onEnd();
  if (isSynthFamily(family)) {
    if (!c.synth) return onEnd();
    await ensureSynthAudio(c.synth);
    const t = makeTrack('synth', 0, 'Preview');
    t.synth = { ...(JSON.parse(JSON.stringify(c.synth)) as SynthParams), role: family };
    const clip = makeMidiClip(t.id, 0, 4);
    const notes = SYNTH_LIBRARIES[family].audition;
    clip.notes = notes.map((pitch) => ({ id: uid('n'), pitch, start: 0, length: family === 'synthbass' ? 1.5 : 2.5, velocity: 100 }));
    if (family === 'synthbass') clip.notes.push({ id: uid('n'), pitch: notes[0] + 7, start: 2, length: 1, velocity: 96 });
    await play(previewProject(t, clip), 4, onEnd);
    return;
  }
  const snd = customSound(c, family as SoundFamily);
  await ensureSoundAudio(snd);
  const base = defaultDrumPads().find((p) => familyOf(p) === family) ?? defaultDrumPads()[0];
  const t = makeTrack('drums', 0, 'Preview');
  t.drums = { pads: [withSound(base, snd)] };
  const clip = makeDrumClip(t.id, 0, 1, 2);
  clip.steps[0][0] = 0.95; clip.steps[0][4] = 0.8;
  await play(previewProject(t, clip), 2, onEnd);
}
