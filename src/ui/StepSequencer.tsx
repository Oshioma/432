import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit, projectStore } from '../store/projectStore';
import { ui, toast } from '../store/ui';
import { getEngine } from '../audio/engine';
import { syncStore } from '../cloud/sync';
const userIdNow = () => syncStore.get().user?.id ?? null;
import * as C from '../app/controller';
import { activeLook, looksFor } from '../core/drumLooks';
import { noteName, midiToFreq, centsToRatio } from '../core/tuning';
import { ALWAYS_PITCHED, DESIGNED_HZ, canPitch, describeNote, NOTE_NAMES, kitTuning, snapPadTo432, keyNoteNear, nearestNote, padBodyHz, songTonic } from '../core/drumPitch';
import type { DrumClip, DrumPad, Track } from '../core/types';
import { FilePick, Knob, ResetButton, StatusChip } from './common';
import { trackStatus } from '../core/tuningStatus';
import { decodedNow } from '../audio/assets';
import { favourites, toggleFavourite } from '../store/library';
import { downloads, refreshDownloads } from '../app/soundDownload';
import { syncStore as onlineStore } from '../cloud/sync';
const FAV_CATEGORY = '★ Favourites';
import { categoryOf, currentSound, customSound, CUSTOM_CATEGORY, familyOf, LIBRARIES, withSound, type PadSound } from '../core/padSounds';
import { clearCustomSound, customSounds, loadCustomSounds, saveCustomSound } from '../store/customSounds';
import { sliceBounds } from '../core/slicer';
import { DRUM_KITS } from '../core/project';
import { isKitEdited, kitRefOf } from '../core/kitEdits';
import { library, loadLibrary, kits, patterns } from '../store/library';
import { BUILTIN_GENRES, BUILTIN_PATTERNS } from '../core/patternLibrary';
const MY_GENRE = 'My patterns';
import { SlicerPanel } from './SlicerPanel';
import { PadFxPanel } from './PadFxPanel';
import { activeFx, FX_DEFS } from '../core/padFx';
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
  const libItems = useStore(library, (x) => x.items);
  const online = useStore(onlineStore, (x) => x.online);
  useStore(downloads, (x) => x.have.size); // re-render when downloads finish (a Set compares equal by shape)
  const have = downloads.get().have;
  useEffect(() => { if (!online) void refreshDownloads(); }, [online]);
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
  const favFamily = `drum:${family}`;
  const favKeys = favourites(libItems).filter((f) => f.data.family === favFamily).map((f) => f.data.key);
  const favs = favKeys.map((k) => allSounds.find((x) => x.key === k)).filter((x): x is PadSound => !!x).sort((a, b) => a.name.localeCompare(b.name));
  const star = (snd: PadSound) => ({ starred: favKeys.includes(snd.key), onStar: () => void toggleFavourite(favFamily, snd.key, snd.name), missing: !online && !!snd.file && !!snd.pad?.assetId && !have.has(snd.pad.assetId) });
  const validCat = (c: string | null) => c && (c === CUSTOM_CATEGORY || (c === FAV_CATEGORY && favs.length > 0) || lib?.categories.some((x) => x.name === c)) ? c : null;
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
          title="Effects on this drum: reverb, echo, drive (distortion), crush, vinyl, tone, punch, pitch drop, chop and more">
          FX{pad.fx?.length ? ` · ${pad.fx.filter((f) => f.on !== false).length}` : ''} {fxOpen ? '▾' : '▸'}
        </button>
      </div>
      {hasLibrary && (
        <div className="col soundpanel" data-testid="pad-sounds">
        <div className="row soundcats" role="tablist">
          {[...(favs.length ? [FAV_CATEGORY] : []), ...lib!.categories.map((c) => c.name), CUSTOM_CATEGORY].map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} data-testid={`${family}cat-${c}`}
              className={`chip ${cat === c ? 'on' : ''} ${categoryOf(kept, family!) === c ? 'hasKept' : ''}`} onClick={() => setChosenCat(c)}>{c}{c === FAV_CATEGORY ? ` ${favs.length}` : ''}</button>
          ))}
        </div>
        <div className="soundpads">
          {cat === FAV_CATEGORY
            ? favs.map((snd) => <SoundPadButton key={snd.key} snd={snd} kept={kept === snd.key} previewing={previewing === snd.key} onPreview={preview} onKeep={keep} {...star(snd)} />)
            : cat !== CUSTOM_CATEGORY
            ? lib!.categories.find((c) => c.name === cat)!.sounds.map((snd) => (
                <SoundPadButton key={snd.key} snd={snd} kept={kept === snd.key} previewing={previewing === snd.key} onPreview={preview} onKeep={keep} {...star(snd)} />
              ))
            : customList.map((snd, i) => snd
              ? <SoundPadButton key={snd.key} snd={snd} kept={kept === snd.key} previewing={previewing === snd.key} onPreview={preview} onKeep={keep} {...star(snd)}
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
      <Knob label="Pan" min={-1} max={1} step={0.01} value={pad.pan ?? 0} def={0} testid="pad-pan"
        fmt={(v) => Math.abs(v) < 0.005 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`}
        onChange={(v) => upd((p) => { if (Math.abs(v) < 0.005) delete p.pan; else p.pan = v; }, `pan-${pad.id}`)} />
      <label className="row small" title="Drums in the same choke group cut each other off — e.g. put Closed Hat and Open Hat in group 1 so the closed hat stops the open one ringing">Choke group
        <select data-testid="pad-choke" value={pad.choke ?? 0} onChange={(e) => { const n = parseInt(e.target.value); upd((p) => { p.choke = n; }); }}>
          <option value={0}>None</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>Group {n}</option>)}
        </select>
        <span className="faint">{pad.choke ? `cuts and is cut by: ${track.drums!.pads.filter((q) => q.id !== pad.id && q.choke === pad.choke).map((q) => q.name).join(', ') || 'no other drum yet'}` : 'e.g. Closed + Open Hat in one group'}</span>
      </label>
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

function SoundPadButton({ snd, kept, previewing, onPreview, onKeep, onRemove, starred, onStar, missing }: {
  snd: PadSound; kept: boolean; previewing: boolean; onPreview: (s: PadSound) => unknown; onKeep: (s: PadSound) => unknown; onRemove?: () => void;
  starred?: boolean; onStar?: () => void; missing?: boolean;
}) {
  // claps and hats are noise: no note to show (they need no tuning to be at 432)
  const note = snd.voice === 'sample' ? (snd.pad?.pitched ? noteName(snd.rootNote) : snd.file ? '' : 'sample') : canPitch(snd.voice) ? noteName(snd.rootNote) : '';
  return (
    <button title={`${note ? `${snd.desc} · ${note}` : snd.desc}${missing ? ' · not downloaded yet: needs the internet once (Work offline… downloads every sound)' : ''}`} data-testid={`sound-${snd.name}`}
      className={`soundpad ${previewing ? 'previewing' : ''} ${kept ? 'kept' : ''} ${missing ? 'unavailable' : ''}`}
      onClick={() => onPreview(snd)} onDoubleClick={() => onKeep(snd)}>
      {kept && <span className="keptmark">✓ in use</span>}
      {onStar && <span className={`sfav ${starred ? 'on' : ''}`} role="button" aria-pressed={!!starred} data-testid={`fav-${snd.name}`}
        title={starred ? 'Remove from your favourites' : 'Add to your favourites (★ Favourites tab)'}
        onClick={(e) => { e.stopPropagation(); onStar(); }} onDoubleClick={(e) => e.stopPropagation()}>{starred ? '★' : '☆'}</span>}
      {onRemove && <span className="sremove" role="button" title="Remove from Custom" data-testid={`remove-${snd.name}`}
        onClick={(e) => { e.stopPropagation(); onRemove(); }} onDoubleClick={(e) => e.stopPropagation()}>×</span>}
      {missing && <span className="sdl" aria-label="not downloaded">⤓</span>}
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
  // ◀ ▶ browse the patterns in menu order (yours, then each genre), wrapping round; after choosing one, ← → do the same
  // until you click elsewhere or press Esc
  const patOrder = [...myPatterns.map((x) => x.id), ...BUILTIN_PATTERNS.map((x) => x.id)];
  // a Genre menu (My patterns, then each genre) chooses which patterns the Pattern menu lists; it follows the clip's
  // pattern, so browsing past the last one of a genre moves the Genre menu on to the next
  const genres = [...(myPatterns.length ? [MY_GENRE] : []), ...BUILTIN_GENRES];
  const genreOf = (id: string) => (id.startsWith('builtin:') ? BUILTIN_PATTERNS.find((x) => x.id === id)?.genre ?? null : MY_GENRE);
  const [genrePick, setGenrePick] = useState<string | null>(null);
  const herePat = here && genreOf(here.id);
  const genreNow = herePat ?? (genrePick && genres.includes(genrePick) ? genrePick : genres[0]);
  const inGenre = (g: string) => (g === MY_GENRE ? myPatterns.map((x) => ({ id: x.id, label: x.name, desc: '' })) : BUILTIN_PATTERNS.filter((x) => x.genre === g).map((x) => ({ id: x.id, label: `${x.name} · ${x.bpm} BPM`, desc: x.desc })));
  const genreList = inGenre(genreNow);
  const herePos = here ? genreList.findIndex((x) => x.id === here.id) : -1;
  const [browsing, setBrowsing] = useState<null | 'kit' | 'pattern'>(null);
  const kitRowRef = useRef<HTMLDivElement>(null);
  // the Kit menu in order (built-in kits, then yours); ◀ ▶ and, after choosing, ← → step through it the same way
  const kitOrder = [...Object.keys(DRUM_KITS), ...myKits.map((k) => `my:${k.id}`)];
  const stepKit = (dir: 1 | -1) => {
    const { kitOrder: order, kitNow } = browseRef.current;
    if (!order.length) return;
    const i = order.indexOf(kitNow);
    void C.setDrumKit(track.id, order[i < 0 ? (dir > 0 ? 0 : order.length - 1) : (i + dir + order.length) % order.length]);
    setBrowsing('kit');
  };
  const patRowRef = useRef<HTMLDivElement>(null);
  const stepPattern = (dir: 1 | -1) => {
    const { here: h, clip: c, patOrder: order } = browseRef.current;
    if (!order.length) return;
    const i = h ? order.indexOf(h.id) : -1;
    const next = order[i < 0 ? (dir > 0 ? 0 : order.length - 1) : (i + dir + order.length) % order.length];
    C.loadPattern(track.id, next, c?.id, true);
    setBrowsing('pattern');
  };
  const kitNow = kitOk ? ref : '';
  const browseRef = useRef({ here, clip, patOrder, stepPattern, kitOrder, kitNow, stepKit });
  browseRef.current = { here, clip, patOrder, stepPattern, kitOrder, kitNow, stepKit };
  useEffect(() => {
    if (!browsing) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, [contenteditable=true]') || ui.get().dialog || e.metaKey || e.ctrlKey || e.altKey) return;
      const go = browsing === 'kit' ? browseRef.current.stepKit : browseRef.current.stepPattern;
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); go(1); }
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); go(-1); }
      else if (e.code === 'Escape') { e.stopImmediatePropagation(); setBrowsing(null); }
    };
    const away = (e: PointerEvent) => { const row = browsing === 'kit' ? kitRowRef.current : patRowRef.current; if (!row?.contains(e.target as Node)) setBrowsing(null); };
    window.addEventListener('keydown', key, true); // before the playhead's arrow keys
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  }, [browsing]);
  useEffect(() => { setBrowsing(null); }, [track.id]);
  const edited = isKitEdited(track);
  const hasEdits = (r: string) => (r === ref ? edited : !!track.drums!.kitEdits?.[r]);
  const slicerOpen = slicerPref ?? !!track.drums!.slicer;
  const rel = clip ? playhead - clip.start : -1;
  const cur = clip && playing && rel >= 0 && rel < clip.length ? (((Math.floor((rel + clip.patternOffset) / 0.25) % 16) + 16) % 16) : -1;
  const setStep = (pad: number, step: number, v: number) =>
    clip && commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'drums') { while (c.steps.length < pads.length) c.steps.push(new Array(16).fill(0)); c.steps[pad][step] = v; } });
  const anySolo = pads.some((p) => p.solo);
  const toggle = (i: number, k: 'mute' | 'solo') =>
    commit((d) => { const p = d.tracks.find((x) => x.id === track.id)?.drums?.pads[i]; if (p) { if (p[k]) delete p[k]; else p[k] = true; } });
  const choose = (i: number) => { ui.set({ drumPad: i }); void getEngine().noteOn(track.id, i, 0.9); };
  return (
    <div className="drumspage" data-testid="drums-page">
      <div className={`kitbar ${browsing === 'kit' ? 'browsing' : ''}`} ref={kitRowRef}>
        <label className="row">Kit
          <select data-testid="kit-select" value={kitOk ? ref : ''} onChange={(e) => { if (e.target.value) { void C.setDrumKit(track.id, e.target.value); setBrowsing('kit'); e.target.blur(); } }}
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
        <button className="ghost patnav" data-testid="kit-prev" title="Previous kit (← once you've picked one)" onClick={() => stepKit(-1)}>◀</button>
        <button className="ghost patnav" data-testid="kit-next" title="Next kit (→ once you've picked one)" onClick={() => stepKit(1)}>▶</button>
        {browsing === 'kit' && <span className="faint small" data-testid="kit-browse-hint">← → to browse · Esc to stop</span>}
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
            {clip ? <><b>{clip.name}</b><span className="faint">· 16 steps repeat across the clip · Shift-click for soft hits · click a name to choose that drum</span></>
              : <span className="faint">No clip selected · click a name to choose that drum</span>}
          </div>
          <div className="gridwrap">
            <table className={clip ? '' : 'noclip'}>
              <tbody>
                {pads.map((pad, i) => (
                  <tr key={pad.id} className={pad.mute || (anySolo && !pad.solo) ? 'rowoff' : ''} data-testid={`row-${i}`}>
                    <td className="padname">
                      <span className={`padsel ${padSel === i ? 'on' : ''}`} data-testid={`padsel-${i}`} role="button" tabIndex={0} onClick={() => choose(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i); } }}>
                        {pad.name}{pad.pitched ? <span className="faint small"> · {noteName(pad.rootNote)}</span> : ''}
                      </span>
                      {activeFx(pad.fx).length > 0 && (
                        <button className="fxbadge" data-testid={`fxbadge-${i}`} onClick={() => ui.set({ drumPad: i, drumFx: true })}
                          title={`Effects on ${pad.name}: ${activeFx(pad.fx).map((f) => FX_DEFS[f.type].label).join(', ')} — click to edit`}>FX {activeFx(pad.fx).length}</button>
                      )}
                    </td>
                    <td className="padms">
                      <button className={`tbtn m ${pad.mute ? 'on' : ''}`} title={`Mute ${pad.name}`} aria-pressed={!!pad.mute} data-testid={`pad-mute-${i}`} onClick={() => toggle(i, 'mute')}>M</button>
                      <button className={`tbtn s ${pad.solo ? 'on' : ''}`} title={`Solo ${pad.name} (several rows can be soloed)`} aria-pressed={!!pad.solo} data-testid={`pad-solo-${i}`} onClick={() => toggle(i, 'solo')}>S</button>
                    </td>
                    {Array.from({ length: 16 }, (_, s) => {
                      const v = clip?.steps[i]?.[s] ?? 0;
                      return (
                        <td key={s}>
                          <button className={`cell ${s % 4 === 0 ? 'beat' : ''} ${v > 0 ? 'v' : ''} ${cur === s ? 'cur' : ''}`} style={v > 0 ? { opacity: 0.35 + 0.65 * v } : undefined}
                            data-testid={`step-${i}-${s}`} title={!clip ? 'Add a clip to program a pattern' : v > 0 ? `velocity ${Math.round(v * 100)}%` : 'off'} disabled={!clip}
                            onClick={(e) => setStep(i, s, v > 0 && !e.shiftKey ? 0 : e.shiftKey ? (v === 0 ? 0.5 : v > 0.4 ? 0.25 : 0) : 1)} />
                        </td>
                      );
                    })}
                    <td className="padlooks" data-testid={`looks-${i}`}>
                      {(() => { const on = activeLook(pad); return looksFor(pad).map((l) => (
                        <button key={l.name} className={`look ${on === l.name ? 'on' : ''}`} aria-pressed={on === l.name} data-testid={`look-${i}-${l.name}`}
                          title={on === l.name ? `${l.name} on ${pad.name}: ${l.desc} — click to go back to what it had` : `${l.name}: ${l.desc} (swaps ${pad.name}’s effects; click again to undo)`}
                          onClick={() => C.setDrumLook(track.id, i, l.name)}>{l.name}</button>
                      )).concat(
                        <select key="sel" className="look-select" value={on ?? ''} data-testid={`look-select-${i}`} aria-label={`Look for ${pad.name}`}
                          title={`One-click looks for ${pad.name}: swaps its effects (choose — again to go back)`}
                          onChange={(e) => { const v = e.target.value; if (v) C.setDrumLook(track.id, i, v); else if (on) C.setDrumLook(track.id, i, on); e.target.blur(); }}>
                          <option value="">{on ? '— (back)' : 'Look'}</option>
                          {looksFor(pad).map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
                        </select>,
                      ); })()}
                    </td>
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
          {clip && (
            <div className="row small">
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
          <div className={`row small patterns ${browsing === 'pattern' ? 'browsing' : ''}`} data-testid="patterns" ref={patRowRef}>
            <span className="faint">Patterns</span>
            {clip && <button className="ghost" data-testid="pattern-save-as" title="Save this clip's steps (soft hits too) and swing to My patterns — usable in any project, with any kit"
              onClick={() => { const n = window.prompt('Name for this pattern', clip.name || 'My pattern'); if (n !== null) void C.savePatternAs(clip.id, n); }}>Save pattern as…</button>}
            <select data-testid="pattern-genre" value={genreNow} title="Genre: the Pattern menu lists its patterns; choosing one loads its first pattern (Undo puts the old steps back)"
              onChange={(e) => { const g = e.target.value; setGenrePick(g); const first = inGenre(g)[0]; if (first) { C.loadPattern(track.id, first.id, clip?.id); setBrowsing('pattern'); } e.target.blur(); }}>
              {genres.map((g) => <option key={g} value={g}>{g} ({inGenre(g).length})</option>)}
            </select>
            <select data-testid="pattern-load" value={herePos >= 0 ? here!.id : ''} data-current={here ? `${here.name}${here.edited ? ' (edited)' : ''}` : ''}
              title={clip ? 'Load a pattern from this genre into this clip (Undo puts the old steps back)' : 'Load a pattern from this genre into a new one-bar clip at the playhead'}
              onChange={(e) => { if (e.target.value) { C.loadPattern(track.id, e.target.value, clip?.id); setBrowsing('pattern'); e.target.blur(); } }}>
              {herePos < 0 && <option value="">{clip ? 'Load into this clip…' : 'Load into a new clip…'}</option>}
              {genreList.map((x) => <option key={x.id} value={x.id} title={x.desc}>{mark(x.id, x.label)}</option>)}
            </select>
            <button className="ghost patnav" data-testid="pattern-prev" title="Previous pattern — before the first of a genre, the last of the one before (← once you've picked one)" onClick={() => stepPattern(-1)}>◀</button>
            <button className="ghost patnav" data-testid="pattern-next" title="Next pattern — after the last one of a genre, the first of the next genre (→ once you've picked one)" onClick={() => stepPattern(1)}>▶</button>
            {herePos >= 0 && <span className="faint mono" data-testid="pattern-pos" title={`Pattern ${herePos + 1} of ${genreList.length} in ${genreNow}; after the last, ▶ goes on to the next genre`}>{herePos + 1}/{genreList.length}</span>}
            {browsing === 'pattern' && <span className="faint" data-testid="pattern-browse-hint">← → to browse (on into the next genre) · Esc to stop</span>}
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
