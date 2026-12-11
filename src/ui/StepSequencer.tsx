import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit, projectStore } from '../store/projectStore';
import { ui, toast } from '../store/ui';
import { getEngine } from '../audio/engine';
import { syncStore } from '../cloud/sync';
const userIdNow = () => syncStore.get().user?.id ?? null;
import * as C from '../app/controller';
import { noteName, midiToFreq, centsToRatio } from '../core/tuning';
import { ALWAYS_PITCHED, DESIGNED_HZ, canPitch, describeNote, NOTE_NAMES, kitTuning, snapPadTo432, keyNoteNear, nearestNote, padBodyHz, songTonic } from '../core/drumPitch';
import type { DrumClip, DrumPad, Track } from '../core/types';
import { FilePick, Knob, ResetButton, StatusChip } from './common';
import { trackStatus } from '../core/tuningStatus';
import { decodedNow } from '../audio/assets';
import { categoryOf, currentSound, customSound, CUSTOM_CATEGORY, familyOf, LIBRARIES, withSound, type PadSound } from '../core/padSounds';
import { clearCustomSound, customSounds, loadCustomSounds, saveCustomSound } from '../store/customSounds';
import { sliceBounds } from '../core/slicer';
import { DRUM_KITS } from '../core/project';
import { isKitEdited, kitRefOf } from '../core/kitEdits';
import { library, loadLibrary, kits, patterns } from '../store/library';
import { BUILTIN_GENRES, BUILTIN_PATTERNS } from '../core/patternLibrary';
import { SlicerPanel } from './SlicerPanel';
import { PadFxPanel } from './PadFxPanel';
import { ensureSoundAudio } from '../audio/recordedLoader';

export function PadSettings({ track, index }: { track: Track; index: number }) {
  const project = useStore(projectStore, (s) => s.project)!;
  // kick library: category chips; single click previews (heard in playback, not saved), double click keeps it
  const [previewing, setPreviewing] = useState<string | null>(null); // sound key
  const [chosenCat, setChosenCat] = useState<string | null>(null);
  const customState = useStore(customSounds, (s) => s);
  const signedIn = useStore(syncStore, (s) => !!s.user);
  useEffect(() => { void loadCustomSounds(); }, []);
  const cancelPreview = () => { getEngine().padPreview = null; setPreviewing(null); };
  useEffect(() => { setChosenCat(null); return cancelPreview; }, [track.id, index]); // switching pads or closing the panel restores the kept sound
  useEffect(() => {
    if (!previewing) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelPreview(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [previewing]);
  const adjustPref = useStore(ui, (u) => u.drumAdjust);
  const fxOpen = useStore(ui, (u) => u.drumFx);
  const pad = track.drums!.pads[index];
  if (!pad) return null;
  const family = familyOf(pad);
  const hasLibrary = family != null;
  const adjustOpen = adjustPref || !hasLibrary; // slices and loaded samples have no sound list: their settings are the panel
  const lib = family ? LIBRARIES[family] : null;
  const custom = family ? customState[family].map((x) => x.sound) : [];
  const kept = hasLibrary ? currentSound(pad) : null;
  const customList = custom.map((c) => (c ? customSound(c, family!) : null));
  const allSounds = [...(lib?.sounds ?? []), ...customList.filter((x): x is PadSound => !!x)];
  const soundName = (key: string | null) => (key ? allSounds.find((x) => x.key === key)?.name ?? (key.startsWith('custom:') ? `your saved ${family}` : key) : 'custom');
  // a category chosen on another pad may not exist in this instrument's library (switching Kick → Snare): fall back
  const validCat = (c: string | null) => c && (c === CUSTOM_CATEGORY || lib?.categories.some((x) => x.name === c)) ? c : null;
  const cat = validCat(chosenCat) ?? categoryOf(kept, family ?? 'kick');
  const preview = async (snd: PadSound) => {
    setPreviewing(snd.key);
    try { await ensureSoundAudio(snd); } catch (e) { toast((e as Error).message, 'error', 5000); setPreviewing(null); return; }
    getEngine().padPreview = { trackId: track.id, index, pad: withSound(pad, snd) };
    void getEngine().noteOn(track.id, index, 0.9);
  };
  const keep = async (snd: PadSound) => {
    try { await ensureSoundAudio(snd); } catch (e) { toast((e as Error).message, 'error', 5000); return; }
    getEngine().padPreview = null;
    setPreviewing(null);
    commit((d) => { const t = d.tracks.find((x) => x.id === track.id); if (t?.drums) t.drums.pads[index] = withSound(t.drums.pads[index] as DrumPad, snd); });
    toast(`${pad.name} is now “${snd.name}”`, 'ok', 3000);
  };
  // save what you're hearing (the preview, or the kick in use with all its settings / sample) into a custom slot
  const saveToSlot = async (slot: number) => {
    const live = getEngine().padPreview;
    const src = previewing && live?.trackId === track.id && live.index === index ? live.pad : pad;
    const base = previewing ? soundName(previewing) : kept && !kept.startsWith('custom:') ? soundName(kept) : null;
    const name = window.prompt(`Name for this ${family}`, base ? `My ${base}` : `My ${family} ${slot + 1}`);
    if (name === null) return;
    const saved = await saveCustomSound(family!, slot, name, src);
    toast(`Saved “${saved.name}” to Custom — ${userIdNow() ? 'synced to your account, on all your devices' : 'on this device; sign in to have it on all your devices'}`, 'ok', 4000);
  };
  const removeSlot = async (slot: number) => {
    const c = custom[slot];
    if (!c || !window.confirm(`Remove “${c.name}” from Custom?\n\nPads already using it keep their sound.`)) return;
    if (previewing === `custom:${c.id}`) cancelPreview();
    await clearCustomSound(family!, slot);
  };
  const upd = (fn: (p: DrumPad) => void, key?: string) =>
    commit((d) => { const p = d.tracks.find((t) => t.id === track.id)?.drums?.pads[index]; if (p) fn(p as DrumPad); }, { coalesce: key });
  const sl = track.drums!.slicer;
  const dbuf = sl ? decodedNow(sl.assetId) : null;
  const slices = sl && dbuf ? sliceBounds(sl, dbuf.duration) : [];
  const pitchedAllowed = canPitch(pad.voice);
  const fixedPitch = ALWAYS_PITCHED.includes(pad.voice);
  const designed = DESIGNED_HZ[pad.voice];
  const bodyHz = padBodyHz(pad);
  const tonic = songTonic(project);
  const keyName = `${NOTE_NAMES[tonic]} ${(project.key ?? { mode: 'minor' }).mode}${project.key ? '' : ' (default)'}`;
  const kit = kitTuning(track.drums!.pads);
  // tuning edits: confirm when this change puts every beat of the kit on the 432 grid
  const updTuning = (fn: (p: DrumPad) => void, key?: string) => {
    const wasAll = kit.allAt432;
    upd(fn, key);
    const t = projectStore.get().project?.tracks.find((x) => x.id === track.id);
    if (!wasAll && t?.drums && kitTuning(t.drums.pads).allAt432) toast(`✓ All beats on ${track.name} are at A4 = 432 Hz`, 'ok', 4000);
  };
  const snapAll = () => {
    const wasAll = kit.allAt432;
    commit((d) => { const t = d.tracks.find((x) => x.id === track.id); kit.offGrid.forEach((i) => { const p = t?.drums?.pads[i]; if (p) snapPadTo432(p as DrumPad); }); });
    const t = projectStore.get().project?.tracks.find((x) => x.id === track.id);
    if (!wasAll && t?.drums && kitTuning(t.drums.pads).allAt432) toast(`✓ All beats on ${track.name} are at A4 = 432 Hz`, 'ok', 4000);
  };
  // ↺ defaults: the values of the sound in use (built-in or Custom); tune and pitch default to 0
  const base = kept ? allSounds.find((x) => x.key === kept) : undefined;
  const defRoot = base ? (base.pad?.rootNote ?? base.rootNote) : undefined;
  const defGain = base ? (base.pad?.gain ?? base.gain) : 0.8;
  const defDecay = base ? (base.pad?.decay ?? base.decay) : undefined;
  const onGrid = pad.voice !== 'sample' && (pad.pitched || fixedPitch) && pad.tuneCents === 0;
  const padNote = pad.voice === 'sample' && pad.pitched
    ? (pad.sourceTuning === 'unknown' ? { tone: 'unknown', text: 'source tuning? (choose below)' } : { tone: 'ok', text: `✓ on 432 · ${noteName(pad.rootNote)}` })
    : onGrid ? { tone: 'ok', text: `✓ on 432 · ${noteName(pad.rootNote)}` }
    : (pad.pitched || fixedPitch) && pad.tuneCents !== 0 ? { tone: 'warn', text: `${pad.tuneCents > 0 ? '+' : '−'}${Math.abs(pad.tuneCents)} ¢ off the 432 grid` }
    : null;
  const matchKey = () => { if (bodyHz != null) updTuning((p) => { p.rootNote = keyNoteNear(bodyHz, tonic); p.tuneCents = 0; p.pitched = true; }); };
  return (
    <div className="col drumside" data-testid="drum-side">
      <div className="row drumhead">
        <b>{pad.name}</b><span className="faint small">{pad.voice === 'sample' ? 'sample pad' : `synth ${pad.voice}`}</span>
        {padNote && <span className={`status ${padNote.tone}`} data-testid="pad-432">{padNote.text}</span>}
        <span style={{ marginLeft: 'auto' }} />
        {kit.allAt432
          ? <span className="status ok" data-testid="kit-432" title="Every drum with a note is exactly on the A4 = 432 Hz grid; hats, claps and other unpitched sounds need no tuning.">✓ All beats at 432</span>
          : <span className="row small gap" data-testid="kit-not-432">
              <span className="status warn" title={[
                kit.offGrid.length ? `Not on the 432 grid: ${kit.offGrid.map((i) => track.drums!.pads[i].name).join(', ')}` : '',
                kit.unknown.length ? `Sample source tuning unknown: ${kit.unknown.map((i) => track.drums!.pads[i].name).join(', ')}` : '',
              ].filter(Boolean).join(' · ')}>
                {kit.offGrid.length + kit.unknown.length} beat{kit.offGrid.length + kit.unknown.length > 1 ? 's' : ''} not at 432: {[...kit.offGrid, ...kit.unknown].map((i) => track.drums!.pads[i].name).join(', ')}
              </span>
              {kit.offGrid.length > 0 && <button data-testid="kit-snap" onClick={snapAll} title="Tick Pitched on each at its nearest note (sound unchanged) and zero any Tune offset">Snap all to 432</button>}
            </span>}
      </div>
      <div className="row small">
        <button onClick={() => void getEngine().noteOn(track.id, index, 0.9)}>▶ Hit</button>
        <FilePick accept="audio/*" onFiles={(f) => void C.loadPadSample(track.id, index, f[0])}>Load sample…</FilePick>
        {hasLibrary && (
          <button className={`ghost ${adjustOpen ? 'on' : ''}`} data-testid="pad-adjust" aria-expanded={adjustOpen} onClick={() => ui.set({ drumAdjust: !adjustOpen })}
            title="Pitch, tune, level and decay of this drum">Adjust {adjustOpen ? '▾' : '▸'}</button>
        )}
        <button className={`ghost ${fxOpen ? 'on' : ''}`} data-testid="pad-fx" aria-expanded={fxOpen} onClick={() => ui.set({ drumFx: !fxOpen })}
          title="Effects on this drum: tone, crush, drive, vinyl, resonator, ring, space, echo, motion, punch, pitch drop, chop">
          FX{pad.fx?.length ? ` · ${pad.fx.filter((f) => f.on !== false).length}` : ''} {fxOpen ? '▾' : '▸'}
        </button>
      </div>
      {hasLibrary && (
        <div className="col soundpanel" data-testid="pad-sounds">
        <div className="row soundcats" role="tablist">
          {[...lib!.categories.map((c) => c.name), CUSTOM_CATEGORY].map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} data-testid={`${family}cat-${c}`}
              className={`chip ${cat === c ? 'on' : ''} ${categoryOf(kept, family!) === c ? 'hasKept' : ''}`} onClick={() => setChosenCat(c)}>{c}</button>
          ))}
        </div>
        <div className="soundpads">
          {cat !== CUSTOM_CATEGORY
            ? lib!.categories.find((c) => c.name === cat)!.sounds.map((snd) => (
                <SoundPadButton key={snd.key} snd={snd} kept={kept === snd.key} previewing={previewing === snd.key} onPreview={preview} onKeep={keep} />
              ))
            : customList.map((snd, i) => snd
              ? <SoundPadButton key={snd.key} snd={snd} kept={kept === snd.key} previewing={previewing === snd.key} onPreview={preview} onKeep={keep}
                  onRemove={() => void removeSlot(i)} />
              : i !== customList.indexOf(null) ? null // one “Save here”: the first free slot
              : <button key={`empty-${i}`} className="soundpad empty" data-testid={`custom-save-${i}`}
                  title={`Save the ${family} you're hearing now — the preview, or the one in use with its Tune / Level / Decay settings or loaded sample`}
                  onClick={() => void saveToSlot(i)}>
                  <span className="plus">+</span><span className="sdesc">Save here</span>
                </button>)}
        </div>
        {cat === CUSTOM_CATEGORY && customState.error && <span className="small" style={{ color: '#ffb4a8' }} data-testid="custom-sync-error">{customState.error}</span>}
        {cat === CUSTOM_CATEGORY && !customState.error && <span className="small faint" data-testid="custom-sync-note">{signedIn ? (customState.syncing ? 'Syncing your sounds…' : '✓ Synced to your account — on all your devices') : 'Saved on this device · sign in to have them on all your devices'}</span>}
        {previewing
          ? <span className="small" data-testid="sound-previewing"><b>Previewing “{soundName(previewing)}”</b> — double-click it to keep · Esc to go back to “{soundName(kept)}”
              <button className="ghost" style={{ marginLeft: 6 }} onClick={cancelPreview}>Cancel</button></span>
          : <span className="small faint">In use: <b>{soundName(kept)}</b>{kept ? ` — ${allSounds.find((x) => x.key === kept)?.desc ?? ''}` : ''}</span>}
        </div>
      )}
      {fxOpen && <PadFxPanel track={track} index={index} pad={pad} />}
      {adjustOpen && (
        <div className="col padadjust" data-testid="pad-adjust-panel">
      <label className="row small">
        <input type="checkbox" data-testid="pad-pitched" checked={pad.pitched || fixedPitch} disabled={!pitchedAllowed || fixedPitch}
          onChange={(e) => updTuning((p) => {
            p.pitched = e.target.checked;
            // start from the note the sound already has, so ticking the box doesn't change it — only snaps it to the 432 grid
            if (p.pitched && designed != null) { p.rootNote = nearestNote(designed); p.tuneCents = 0; }
          })} />
        Pitched (follows 432 tuning)
      </label>
      {!pad.pitched && !fixedPitch && (
        <span className="small faint" data-testid="pad-pitch-hint">
          {designed != null
            ? <>Unpitched — about {designed} Hz as designed. Closest 432 note: <b>{describeNote(nearestNote(designed))}</b>. Tick Pitched to snap it there.</>
            : pad.voice === 'sample' ? 'Unpitched — plays as recorded.' : 'No definite pitch — plays as designed (doesn’t need tuning).'}
        </span>
      )}
      {fixedPitch && <span className="small faint">Tuned drum — always plays its root note on the 432 grid.</span>}
      {(pad.pitched || fixedPitch) && (
        <>
          <label className="row small">Root note
            <select value={pad.rootNote} onChange={(e) => updTuning((p) => { p.rootNote = parseInt(e.target.value); })}>
              {Array.from({ length: 61 }, (_, i) => i + 24).map((n) => <option key={n} value={n}>{noteName(n)}</option>)}
            </select>
            {defRoot != null && <ResetButton changed={pad.rootNote !== defRoot} what={noteName(defRoot)} testid="pad-root-reset" onReset={() => updTuning((p) => { p.rootNote = defRoot; })} />}
            <span className="faint mono">{pad.voice === 'sample' ? '' : `${(midiToFreq(pad.rootNote) * centsToRatio(pad.tuneCents)).toFixed(2)} Hz`}</span>
          </label>
          {bodyHz != null && (
            <div className="row small gap">
              <button data-testid="pad-match-key" onClick={matchKey} title="Root note = the song key's note nearest to this drum's pitch (set the key in the Tuning View)">
                Match song key
              </button>
              <span className="faint">{keyName} → {noteName(keyNoteNear(bodyHz, tonic))}</span>
            </div>
          )}
          <Knob label="Tune" min={-100} max={100} step={1} value={pad.tuneCents} def={0} testid="pad-tune" fmt={(v) => `${v > 0 ? '+' : ''}${v} ¢`} onChange={(v) => updTuning((p) => { p.tuneCents = v; }, `tune-${pad.id}`)} />
          {pad.voice === 'sample' && (
            <label className="row small">Sample source
              <select value={pad.sourceTuning} onChange={(e) => updTuning((p) => { p.sourceTuning = e.target.value as DrumPad['sourceTuning']; })}>
                <option value="unknown">Unknown</option><option value="432">432 Hz</option><option value="440">440 Hz (convert)</option>
              </select>
            </label>
          )}
        </>
      )}
      <Knob label="Level" min={0} max={1.5} value={pad.gain} def={defGain} testid="pad-level" onChange={(v) => upd((p) => { p.gain = v; }, `g-${pad.id}`)} />
      {pad.voice !== 'sample' && <Knob label="Decay" min={0.02} max={2} value={pad.decay} def={defDecay} testid="pad-decay" fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.decay = v; }, `d-${pad.id}`)} />}
      {pad.voice === 'sample' && (
        <>
          {!pad.pitched && <Knob label="Pitch" min={-1200} max={1200} step={1} value={pad.tuneCents} def={0} testid="pad-pitch" fmt={(v) => `${v > 0 ? '+' : ''}${v} ¢`} onChange={(v) => upd((p) => { p.tuneCents = v; }, `tune-${pad.id}`)} />}
          <span className="small faint">Pitch keeps the slice length (independent of tempo).</span>
          {slices.length > 0 && pad.assetId === track.drums!.slicer?.assetId && (
            <label className="row small">Slice
              <select value={slices.findIndex((b) => Math.abs(b.start - (pad.start ?? -1)) < 1e-6)} onChange={(e) => { const b = slices[parseInt(e.target.value)]; if (b) upd((p) => { p.start = b.start; p.end = b.end; }); }}>
                <option value={-1}>custom</option>
                {slices.map((b, i) => <option key={i} value={i}>Slice {i + 1} · {b.start.toFixed(3)} s</option>)}
              </select>
            </label>
          )}
          <label className="row small">Start
            <input type="number" step={0.001} min={0} value={+(pad.start ?? 0).toFixed(4)} style={{ width: 72 }} data-testid="pad-start"
              onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 0) upd((p) => { p.start = v; if (p.end != null && p.end <= v) p.end = v + 0.01; }, `ps-${pad.id}`); }} />
            End
            <input type="number" step={0.001} min={0} value={pad.end != null ? +pad.end.toFixed(4) : ''} placeholder="end" style={{ width: 72 }} data-testid="pad-end"
              onChange={(e) => { const v = parseFloat(e.target.value); upd((p) => { p.end = v > (p.start ?? 0) ? v : undefined; }, `pe-${pad.id}`); }} />s
          </label>
          {track.drums!.slicer?.assetId === pad.assetId && (
            <label className="row small"><input type="checkbox" checked={!!pad.matchTempo} onChange={(e) => upd((p) => { p.matchTempo = e.target.checked; })} />Match project tempo (from {track.drums!.slicer!.sourceBpm} BPM)</label>
          )}
        </>
      )}
        </div>
      )}
    </div>
  );
}

function SoundPadButton({ snd, kept, previewing, onPreview, onKeep, onRemove }: {
  snd: PadSound; kept: boolean; previewing: boolean; onPreview: (s: PadSound) => unknown; onKeep: (s: PadSound) => unknown; onRemove?: () => void;
}) {
  // claps and hats are noise: no note to show (they need no tuning to be at 432)
  const note = snd.voice === 'sample' ? (snd.pad?.pitched ? noteName(snd.rootNote) : snd.file ? '' : 'sample') : canPitch(snd.voice) ? noteName(snd.rootNote) : '';
  return (
    <button title={note ? `${snd.desc} · ${note}` : snd.desc} data-testid={`sound-${snd.name}`}
      className={`soundpad ${previewing ? 'previewing' : ''} ${kept ? 'kept' : ''}`}
      onClick={() => onPreview(snd)} onDoubleClick={() => onKeep(snd)}>
      {kept && <span className="keptmark">✓ in use</span>}
      {onRemove && <span className="sremove" role="button" title="Remove from Custom" data-testid={`remove-${snd.name}`}
        onClick={(e) => { e.stopPropagation(); onRemove(); }} onDoubleClick={(e) => e.stopPropagation()}>×</span>}
      <span className="sname">{snd.name}</span>
      <span className="sdesc">{snd.desc}</span>
      {!onRemove && <span className="snote">{note}</span>}
    </button>
  );
}

/**
 * The Drums page: one place for a drum track. Kit menu on top; the step grid on the left (its rows also choose the drum);
 * the chosen drum's sounds on the right, its settings folded under “Adjust”; the loop slicer folded at the bottom.
 * With no drum clip selected the grid is greyed, with a button that adds a one-bar clip at the playhead.
 */
/** The drum-step clipboard: copied hits by pad and step, and whether steps or clips were copied last (Ctrl/Cmd+V pastes that). */
const stepClip: { hits: [number, number, number][]; last: 'steps' | 'clips' } = { hits: [], last: 'clips' };

export function DrumsPage({ track, clip }: { track: Track; clip?: DrumClip }) {
  const sel = useStore(ui, (s) => s.drumPad);
  const slicerPref = useStore(ui, (s) => s.drumSlicer);
  const playhead = useStore(ui, (s) => s.playhead);
  const playing = useStore(ui, (s) => s.playing);
  const pads = track.drums!.pads;
  const padSel = Math.min(sel, pads.length - 1);
  const kit = track.drums!.kit;
  const lib = useStore(library, (x) => x.items);
  useEffect(() => { void loadLibrary(); }, []);
  const myKits = kits(lib), myPatterns = patterns(lib);
  // which pattern this clip is on (shown ticked in the Patterns menu; “edited” once you change a step)
  const here = clip ? C.clipPattern(clip, pads) : null;
  const mark = (id: string, label: string) => (here?.id === id ? `✓ ${label}${here.edited ? ' (edited)' : ''}` : label);
  const ref = kitRefOf(track);
  const mine = kit?.libraryId ? myKits.find((k) => k.id === kit.libraryId) : undefined;
  const kitOk = !!DRUM_KITS[ref] || !!mine;
  const edited = isKitEdited(track);
  const hasEdits = (r: string) => (r === ref ? edited : !!track.drums!.kitEdits?.[r]);
  const slicerOpen = slicerPref ?? !!track.drums!.slicer;
  const rel = clip ? playhead - clip.start : -1;
  const cur = clip && playing && rel >= 0 && rel < clip.length ? (((Math.floor((rel + clip.patternOffset) / 0.25) % 16) + 16) % 16) : -1;
  const setStep = (pad: number, step: number, v: number) =>
    clip && commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') { while (c.steps.length < pads.length) c.steps.push(new Array(16).fill(0)); c.steps[pad][step] = v; } });
  // ---- box select steps (like a marquee in an image editor) -------------------------------------------------------
  // Drag across the grid to select hits; drag a selected hit to move the group (Alt copies); arrows move, Delete
  // clears, Ctrl/Cmd+C and V copy and paste (also into another clip), Esc lets go. A plain click still toggles a step.
  const [selSteps, setSelSteps] = useState<string[]>([]);
  const [moveBy, setMoveBy] = useState<{ dp: number; ds: number; copy: boolean } | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  useEffect(() => { setSelSteps([]); }, [clip?.id]);
  const keyOf = (i: number, st: number) => `${i}:${st}`;
  const parse = (k: string) => k.split(':').map(Number) as [number, number];
  const hitsIn = (steps: number[][], keys: string[]) => keys.map(parse).filter(([i, st]) => (steps[i]?.[st] ?? 0) > 0);
  const shifted = (steps: number[][], keys: string[], dp: number, ds: number, copy: boolean) => {
    const out = pads.map((_, i) => [...(steps[i] ?? new Array(16).fill(0))]);
    const vals = hitsIn(steps, keys).map(([i, st]) => [i, st, steps[i][st]] as const);
    if (!copy) vals.forEach(([i, st]) => { out[i][st] = 0; });
    const sel: string[] = [];
    vals.forEach(([i, st, v]) => { const ni = i + dp, ns = st + ds; if (ni >= 0 && ni < pads.length && ns >= 0 && ns < 16) { out[ni][ns] = v; sel.push(keyOf(ni, ns)); } });
    return { out, sel };
  };
  const writeSteps = (out: number[][]) => clip && commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') c.steps = out; });
  const moveSel = (dp: number, ds: number, copy = false) => {
    if (!clip || !selSteps.length) return;
    const { out, sel } = shifted(clip.steps, selSteps, dp, ds, copy);
    writeSteps(out); setSelSteps(sel);
  };
  const setSelLevel = (v: number) => {
    if (!clip) return;
    const out = pads.map((_, i) => [...(clip.steps[i] ?? new Array(16).fill(0))]);
    selSteps.map(parse).forEach(([i, st]) => { if (v === 0 || out[i][st] > 0) out[i][st] = v; });
    writeSteps(out);
    if (v === 0) setSelSteps([]);
  };
  const selectAll = () => clip && setSelSteps(pads.flatMap((_, i) => Array.from({ length: 16 }, (_, st) => ((clip.steps[i]?.[st] ?? 0) > 0 ? keyOf(i, st) : '')).filter(Boolean)));
  const selRef = useRef({ selSteps, clip, moveSel, setSelLevel });
  selRef.current = { selSteps, clip, moveSel, setSelLevel };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, [contenteditable=true]') || ui.get().dialog)) return;
      const { selSteps: sel, clip: c, moveSel: mv, setSelLevel: lvl } = selRef.current;
      if (!c) return;
      const mod = e.metaKey || e.ctrlKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (mod && e.code === 'KeyC' && !e.shiftKey) {
        if (!sel.length) { stepClip.last = 'clips'; return; }
        const hits = hitsIn(c.steps, sel);
        stepClip.hits = hits.map(([i, st]) => [i, st, c.steps[i][st]]); stepClip.last = 'steps';
        toast(`Copied ${hits.length} hit${hits.length === 1 ? '' : 's'} — Ctrl/Cmd+V pastes them into the clip that's open`, 'ok', 2500);
        return stop();
      }
      if (mod && e.code === 'KeyV' && !e.shiftKey && stepClip.last === 'steps' && stepClip.hits.length) {
        const out = pads.map((_, i) => [...(c.steps[i] ?? new Array(16).fill(0))]);
        const pasted = stepClip.hits.filter(([i]) => i < pads.length);
        pasted.forEach(([i, st, v]) => { out[i][st] = v; });
        commit((d) => { const x = d.clips.find((y) => y.id === c.id); if (x?.type === 'drums') x.steps = out; });
        setSelSteps(pasted.map(([i, st]) => keyOf(i, st)));
        return stop();
      }
      if (!sel.length || mod) return;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (e.code in arrows) { stop(); const [dp, ds] = arrows[e.code]; mv(dp, ds, e.altKey); return; }
      if (e.code === 'Delete' || e.code === 'Backspace') { stop(); lvl(0); return; }
      if (e.code === 'Escape') { stop(); setSelSteps([]); }
    };
    window.addEventListener('keydown', k, true); // before the app's own shortcuts (which would move the playhead or delete the clip)
    return () => window.removeEventListener('keydown', k, true);
  }, [pads.length]);
  const onGridDown = (e: React.PointerEvent) => {
    if (!clip || e.button !== 0 || e.pointerType === 'touch') return;
    const start = (e.target as HTMLElement).closest('button.cell') as HTMLElement | null;
    if (!start || !gridRef.current) return;
    e.preventDefault(); // no text selection while dragging
    const p0 = Number(start.dataset.pad), s0 = Number(start.dataset.step);
    const grabbing = selSteps.includes(keyOf(p0, s0)) && (clip.steps[p0]?.[s0] ?? 0) > 0;
    const add = e.shiftKey || e.ctrlKey || e.metaKey, before = selSteps;
    const wrap = gridRef.current, wr = () => wrap.getBoundingClientRect();
    const a = { x: e.clientX - wr().left + wrap.scrollLeft, y: e.clientY - wr().top + wrap.scrollTop };
    const cells = [...wrap.querySelectorAll<HTMLElement>('button.cell')];
    let moved = false, last = { dp: 0, ds: 0, copy: false };
    const mm = (ev: PointerEvent) => {
      const b = { x: ev.clientX - wr().left + wrap.scrollLeft, y: ev.clientY - wr().top + wrap.scrollTop };
      if (!moved && Math.hypot(b.x - a.x, b.y - a.y) < 5) return;
      moved = true; suppressClick.current = true;
      if (grabbing) {
        const over = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest('button.cell') as HTMLElement | null;
        if (over) last = { dp: Number(over.dataset.pad) - p0, ds: Number(over.dataset.step) - s0, copy: ev.altKey };
        setMoveBy(last);
        return;
      }
      const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      setBox(r);
      const R = wr();
      const inBox = cells.filter((c) => {
        const q = c.getBoundingClientRect(), x = q.left - R.left + wrap.scrollLeft, y = q.top - R.top + wrap.scrollTop;
        return x < r.x + r.w && x + q.width > r.x && y < r.y + r.h && y + q.height > r.y;
      }).map((c) => keyOf(Number(c.dataset.pad), Number(c.dataset.step)));
      setSelSteps(add ? [...new Set([...before, ...inBox])] : inBox);
    };
    const mu = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      window.removeEventListener('pointercancel', mu);
      setBox(null); setMoveBy(null);
      if (moved && grabbing && (last.dp || last.ds || last.copy)) moveSel(last.dp, last.ds, last.copy);
      setTimeout(() => { suppressClick.current = false; }, 0);
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    window.addEventListener('pointercancel', mu);
  };
  // what the grid shows: the clip, or where a dragged group would land
  const preview = clip && moveBy ? shifted(clip.steps, selSteps, moveBy.dp, moveBy.ds, moveBy.copy) : null;
  const shownSteps = preview?.out ?? clip?.steps;
  const shownSel = new Set(preview?.sel ?? selSteps);
  const selHits = clip ? hitsIn(clip.steps, selSteps).length : 0;
  const anySolo = pads.some((p) => p.solo);
  const toggle = (i: number, k: 'mute' | 'solo') =>
    commit((d) => { const p = d.tracks.find((x) => x.id === track.id)?.drums?.pads[i]; if (p) { if (p[k]) delete p[k]; else p[k] = true; } });
  const choose = (i: number) => { ui.set({ drumPad: i }); void getEngine().noteOn(track.id, i, 0.9); };
  return (
    <div className="drumspage" data-testid="drums-page">
      <div className="kitbar">
        <label className="row">Kit
          <select data-testid="kit-select" value={kitOk ? ref : ''} onChange={(e) => { if (e.target.value) void C.setDrumKit(track.id, e.target.value); }}
            title="Switching kits keeps your edits: choose a kit again to get them back">
            {!kitOk && <option value="">{kit?.name ?? 'Choose a kit…'}</option>}
            {Object.keys(DRUM_KITS).map((k) => <option key={k} value={k}>{k}{hasEdits(k) ? ' · edited' : ''}</option>)}
            {myKits.length > 0 && (
              <optgroup label="My kits">
                {myKits.map((k) => <option key={k.id} value={`my:${k.id}`}>{k.name}{hasEdits(`my:${k.id}`) ? ' · edited' : ''}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        {edited && (
          <button className="ghost" data-testid="kit-reset" title={`Put every drum back to “${mine?.name ?? ref}” as it comes (Undo brings your edits back)`}
            onClick={() => void C.setDrumKit(track.id, ref, true)}>Reset kit</button>
        )}
        {mine && <button className="ghost" data-testid="kit-save" disabled={!edited} title={`Save your changes into “${mine.name}”`} onClick={() => void C.saveKitOver(track.id)}>Save</button>}
        <button className="ghost" data-testid="kit-save-as" title="Save every drum (sounds, samples, tuning, levels, effects) as a kit of your own — in the Kit menu under My kits, in any project"
          onClick={() => { const n = window.prompt('Name for this kit', mine ? `${mine.name} 2` : `My ${kit?.name ?? 'Electronic'}`); if (n !== null) void C.saveKitAs(track.id, n); }}>Save kit as…</button>
        {mine && <button className="ghost" data-testid="kit-rename" onClick={() => { const n = window.prompt('Rename this kit', mine.name); if (n) void C.renameLibraryItem(mine.id, n); }}>Rename</button>}
        {mine && <button className="ghost" data-testid="kit-delete" title="Remove it from My kits (this track keeps its drums)"
          onClick={() => { if (window.confirm(`Remove “${mine.name}” from My kits?\n\nTracks using it keep their drums.`)) void C.deleteLibraryItem(mine.id); }}>Delete</button>}
        <FilePick accept=".zip,application/zip" onFiles={(f) => void C.loadSamplePack(f[0], track.id)} title="Load a sample pack (.zip with pack.json — see docs/SAMPLE_PACKS.md)">Load sample pack…</FilePick>
        <span className="faint" data-testid="kit-provenance" title={kit?.license ?? ''}>
          {kit ? `${kit.name} · ${kit.provenance}${kit.author ? ' · ' + kit.author : ''}${kit.license ? ' · ' + kit.license : ''}` : 'Electronic · synthesized'}
        </span>
        <StatusChip s={trackStatus(track)} />
      </div>
      <div className="steps">
        <div className="col">
          <div className="row small">
            {clip ? <><b>{clip.name}</b><span className="faint">· 16 steps repeat across the clip · Shift-click for soft hits · drag a box to select hits · click a name to choose that drum</span></>
              : <span className="faint">No clip selected · click a name to choose that drum</span>}
          </div>
          <div className="gridwrap" ref={gridRef} onPointerDown={onGridDown} data-testid="step-grid">
            {box && <div className="marquee" data-testid="step-marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
            <table className={clip ? '' : 'noclip'}>
              <tbody>
                {pads.map((pad, i) => (
                  <tr key={pad.id} className={pad.mute || (anySolo && !pad.solo) ? 'rowoff' : ''} data-testid={`row-${i}`}>
                    <td className="padname">
                      <span className={`padsel ${padSel === i ? 'on' : ''}`} data-testid={`padsel-${i}`} role="button" tabIndex={0} onClick={() => choose(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i); } }}>
                        {pad.name}{pad.pitched ? <span className="faint small"> · {noteName(pad.rootNote)}</span> : ''}
                      </span>
                    </td>
                    <td className="padms">
                      <button className={`tbtn m ${pad.mute ? 'on' : ''}`} title={`Mute ${pad.name}`} aria-pressed={!!pad.mute} data-testid={`pad-mute-${i}`} onClick={() => toggle(i, 'mute')}>M</button>
                      <button className={`tbtn s ${pad.solo ? 'on' : ''}`} title={`Solo ${pad.name} (several rows can be soloed)`} aria-pressed={!!pad.solo} data-testid={`pad-solo-${i}`} onClick={() => toggle(i, 'solo')}>S</button>
                    </td>
                    {Array.from({ length: 16 }, (_, s) => {
                      const v = shownSteps?.[i]?.[s] ?? 0;
                      const picked = shownSel.has(`${i}:${s}`);
                      return (
                        <td key={s}>
                          <button className={`cell ${s % 4 === 0 ? 'beat' : ''} ${v > 0 ? 'v' : ''} ${cur === s ? 'cur' : ''} ${picked ? 'picked' : ''}`} style={v > 0 ? { opacity: 0.35 + 0.65 * v } : undefined}
                            data-testid={`step-${i}-${s}`} data-pad={i} data-step={s} aria-selected={picked || undefined}
                            title={!clip ? 'Add a clip to program a pattern' : v > 0 ? `velocity ${Math.round(v * 100)}%` : 'off'} disabled={!clip}
                            onClick={(e) => {
                              if (suppressClick.current) return; // the end of a box-select or a move, not a click
                              if (selSteps.length) setSelSteps([]);
                              setStep(i, s, v > 0 && !e.shiftKey ? 0 : e.shiftKey ? (v === 0 ? 0.5 : v > 0.4 ? 0.25 : 0) : 1);
                            }} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {!clip && (
              <div className="noclip-cta">
                <button className="primary" data-testid="drums-add-clip" onClick={() => C.createClipAt(track.id, playhead)}>+ Add a clip</button>
                <span className="small faint">a one-bar pattern at the playhead · or click one of this track’s clips in the timeline</span>
              </div>
            )}
          </div>
          {clip && selSteps.length > 0 && (
            <div className="row small stepsel" data-testid="step-selection">
              <b data-testid="step-sel-count">{selHits} hit{selHits === 1 ? '' : 's'} selected</b>
              <span className="faint">level</span>
              <button className="ghost" data-testid="step-sel-full" onClick={() => setSelLevel(1)}>Full</button>
              <button className="ghost" data-testid="step-sel-half" onClick={() => setSelLevel(0.5)}>Half</button>
              <button className="ghost" data-testid="step-sel-soft" onClick={() => setSelLevel(0.25)}>Soft</button>
              <button className="ghost" data-testid="step-sel-delete" title="Delete / Backspace" onClick={() => setSelLevel(0)}>Delete</button>
              <button className="ghost" onClick={() => setSelSteps([])} title="Esc">Deselect</button>
              <span className="faint">drag a selected hit to move them · Alt-drag copies · arrow keys nudge · Ctrl/Cmd+C, V copy and paste</span>
            </div>
          )}
          {clip && (
            <div className="row small">
              <button data-testid="step-select-all" title="Select every hit in this clip" onClick={selectAll}>Select all hits</button>
              <button onClick={() => commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') c.steps = c.steps.map((r) => r.map(() => 0)); })}>Clear pattern</button>
              <label className="row" title="Swing delays off-beat 16ths (100% = triplet feel)">Swing
                <input type="range" min={0} max={1} step={0.05} value={clip.swing ?? 0} data-testid="drum-swing" onChange={(e) => C.setClipSwing(clip.id, parseFloat(e.target.value))} />
                <span className="mono">{Math.round((clip.swing ?? 0) * 100)}%</span>
              </label>
              <label className="row">Clip length (bars)
                <input type="number" min={1} max={256} value={clip.length / 4} onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c) c.length = v * 4; }, { coalesce: `len-${clip.id}` }); }} />
              </label>
            </div>
          )}
          <div className="row small patterns" data-testid="patterns">
            <span className="faint">Patterns</span>
            {clip && <button className="ghost" data-testid="pattern-save-as" title="Save this clip's steps (soft hits too) and swing to My patterns — usable in any project, with any kit"
              onClick={() => { const n = window.prompt('Name for this pattern', clip.name || 'My pattern'); if (n !== null) void C.savePatternAs(clip.id, n); }}>Save pattern as…</button>}
            <select data-testid="pattern-load" value={here?.id ?? ''} data-current={here ? `${here.name}${here.edited ? ' (edited)' : ''}` : ''}
              title={clip ? 'Load a pattern into this clip: yours, or a built-in one by genre (Undo puts the old steps back)' : 'Load a pattern (yours, or a built-in one by genre) into a new one-bar clip at the playhead'}
              onChange={(e) => { if (e.target.value) C.loadPattern(track.id, e.target.value, clip?.id); }}>
              <option value="">{clip ? 'Load into this clip…' : 'Load into a new clip…'}</option>
              {myPatterns.length > 0 && <optgroup label="My patterns">{myPatterns.map((x) => <option key={x.id} value={x.id}>{mark(x.id, x.name)}</option>)}</optgroup>}
              {BUILTIN_GENRES.map((g) => (
                <optgroup key={g} label={g}>
                  {BUILTIN_PATTERNS.filter((x) => x.genre === g).map((x) => <option key={x.id} value={x.id} title={x.desc}>{mark(x.id, `${x.name} · ${x.bpm} BPM`)}</option>)}
                </optgroup>
              ))}
            </select>
            {here?.edited && clip && <button className="ghost" data-testid="pattern-reset" title={`Put this clip back to “${here.name}” as it loaded (Undo brings your edits back)`}
              onClick={() => C.loadPattern(track.id, here.id, clip.id)}>↺ Back to {here.name}</button>}
            {myPatterns.length > 0 && (
              <details className="patmanage">
                <summary data-testid="pattern-manage">Manage</summary>
                <div className="col">
                  {myPatterns.map((x) => (
                    <span key={x.id} className="row" data-testid={`pattern-item-${x.name}`}>
                      <span className="grow">{x.name} <span className="faint">· {x.data.rows.length} rows</span></span>
                      <button className="ghost" onClick={() => { const n = window.prompt('Rename this pattern', x.name); if (n) void C.renameLibraryItem(x.id, n); }}>Rename</button>
                      <button className="ghost" data-testid={`pattern-delete-${x.name}`} onClick={() => { if (window.confirm(`Delete the pattern “${x.name}”?`)) void C.deleteLibraryItem(x.id); }}>×</button>
                    </span>
                  ))}
                </div>
              </details>
            )}
          </div>
          <button className="ghost small slicer-toggle" data-testid="slicer-toggle" aria-expanded={slicerOpen} onClick={() => ui.set({ drumSlicer: !slicerOpen })}>
            Slice a loop onto the pads {slicerOpen ? '▾' : '▸'}
          </button>
        </div>
        <PadSettings track={track} index={padSel} />
      </div>
      {slicerOpen && <div className="slicerwrap"><SlicerPanel t={track} /></div>}
    </div>
  );
}
