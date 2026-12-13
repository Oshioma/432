import React, { useEffect, useRef, useState } from 'react';
import { commit } from '../store/projectStore';
import { toast } from '../store/ui';
import * as C from '../app/controller';
import { useStore } from '../lib/createStore';
import { syncStore } from '../cloud/sync';
import { CUSTOM_CATEGORY } from '../core/padSounds';
const FAV_CATEGORY = '★ Favourites';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES, synthCategoryOf, synthFamilyOf, withSynthSound, type SynthFamily, type SynthSound } from '../core/synthSounds';
import { dropSoundEdits, editKey, freshSound, isSoundEdited, soundParams, stashSoundEdits } from '../core/synthEdits';
import { freeSlot, clearCustomSound, customSounds, loadCustomSounds, saveCustomSynth } from '../store/customSounds';
import { getDecoded, estimateBufferPitch } from '../audio/assets';
import { getEngine } from '../audio/engine';
import { ensureSynthAudio } from '../audio/recordedLoader';
import { noteName, CENTS_440_TO_432 } from '../core/tuning';
import { trackStatus } from '../core/tuningStatus';
import { LFO_SYNCS, type PitchEstimate, type SamplerParams, type SynthLfo, type SynthParams, type Track } from '../core/types';
import { FilePick, Knob, StatusChip, fmtCents } from './common';
import { TrackFxPanel } from './PadFxPanel';
import { activeFx } from '../core/padFx';
import { ui } from '../store/ui';
import { library, favourites, toggleFavourite } from '../store/library';
import { downloads, refreshDownloads } from '../app/soundDownload';
import { synthSoundAssets } from '../core/soundCatalog';

function SynthPanel({ t }: { t: Track }) {
  const s = t.synth!;
  const upd = (fn: (p: SynthParams) => void, key: string) => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.synth) fn(x.synth as SynthParams); }, { coalesce: `${key}-${t.id}` });
  const waves: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];
  return (
    <>
      <div className="box">
        <h4>Sound</h4>
        <span className="small" data-testid="synth-sound-name"><b>{s.preset}</b></span>
        <label className="row small">Osc 1 <select value={s.wave} onChange={(e) => upd((p) => { p.wave = e.target.value as OscillatorType; }, 'w1')}>{waves.map((w) => <option key={w}>{w}</option>)}</select></label>
        <label className="row small">Osc 2 <select value={s.wave2} onChange={(e) => upd((p) => { p.wave2 = e.target.value as SynthParams['wave2']; }, 'w2')}>{['none', ...waves].map((w) => <option key={w}>{w}</option>)}</select></label>
      </div>
      <div className="box">
        <h4>Oscillators</h4>
        <Knob label="Osc 2 mix" min={0} max={1} value={s.mix2} onChange={(v) => upd((p) => { p.mix2 = v; }, 'mix2')} />
        <Knob label="Detune" min={-50} max={50} step={1} value={s.detune2} fmt={(v) => `${v} ¢`} onChange={(v) => upd((p) => { p.detune2 = v; }, 'det')} />
        <Knob label="Octave" min={-2} max={2} step={1} value={s.octave2} fmt={(v) => `${v > 0 ? '+' : ''}${v}`} onChange={(v) => upd((p) => { p.octave2 = v; }, 'oct')} />
        <Knob label="Sub" min={0} max={1} value={s.sub} onChange={(v) => upd((p) => { p.sub = v; }, 'sub')} />
      </div>
      <div className="box">
        <h4>Filter</h4>
        <Knob label="Cutoff" min={60} max={20000} step={10} value={s.cutoff} fmt={(v) => `${Math.round(v)} Hz`} onChange={(v) => upd((p) => { p.cutoff = v; }, 'cut')} />
        <Knob label="Reso" min={0.0001} max={15} step={0.1} value={s.resonance} onChange={(v) => upd((p) => { p.resonance = v; }, 'res')} />
        <Knob label="Env amt" min={0} max={8000} step={10} value={s.filterEnv} fmt={(v) => `${Math.round(v)} Hz`} onChange={(v) => upd((p) => { p.filterEnv = v; }, 'fenv')} />
      </div>
      <LfoBox s={s} upd={upd} />
      <div className="box">
        <h4>Amp envelope</h4>
        <Knob label="Attack" min={0.001} max={3} step={0.001} value={s.attack} fmt={(v) => `${v.toFixed(3)} s`} onChange={(v) => upd((p) => { p.attack = v; }, 'a')} />
        <Knob label="Decay" min={0.01} max={4} value={s.decay} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.decay = v; }, 'd')} />
        <Knob label="Sustain" min={0} max={1} value={s.sustain} onChange={(v) => upd((p) => { p.sustain = v; }, 's')} />
        <Knob label="Release" min={0.01} max={5} value={s.release} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.release = v; }, 'r')} />
        <Knob label="Level" min={0} max={1} value={s.gain} onChange={(v) => upd((p) => { p.gain = v; }, 'g')} />
      </div>
      <SynthSounds t={t} />
    </>
  );
}

/** LFO: a slow oscillator that moves the filter (wobble), the pitch (vibrato) or the volume (tremolo), in time with
 * the song (1/8, 1/4 T…) or at a free speed in Hz. Off unless a target is chosen. */
const LFO_DEFAULT: SynthLfo = { target: 'filter', wave: 'sine', rate: 4, sync: 2, depth: 0.75 };
function LfoBox({ s, upd }: { s: SynthParams; upd: (fn: (p: SynthParams) => void, key: string) => void }) {
  const l = s.lfo;
  const on = !!l && l.depth > 0;
  const set = (fn: (x: SynthLfo) => void, key: string) => upd((p) => { const x = { ...LFO_DEFAULT, ...p.lfo }; fn(x); p.lfo = x; }, key);
  const speed = l?.sync ? `s${l.sync}` : 'free';
  return (
    <div className={`box lfobox ${on ? 'on' : ''}`} data-testid="lfo-box">
      <h4>LFO</h4>
      <label className="row small">Moves <select data-testid="lfo-target" value={on ? l!.target : 'off'}
        onChange={(e) => { const v = e.target.value; if (v === 'off') upd((p) => { if (p.lfo) p.lfo = { ...p.lfo, depth: 0 }; }, 'lfo-t'); else set((x) => { x.target = v as SynthLfo['target']; if (!x.depth) x.depth = 0.5; }, 'lfo-t'); }}>
        <option value="off">Off</option><option value="filter">Filter (wobble)</option><option value="pitch">Pitch (vibrato)</option><option value="volume">Volume (tremolo)</option>
      </select></label>
      {on && <>
        <label className="row small">Wave <select data-testid="lfo-wave" value={l!.wave} onChange={(e) => set((x) => { x.wave = e.target.value as OscillatorType; }, 'lfo-w')}>
          {(['sine', 'triangle', 'square', 'sawtooth'] as OscillatorType[]).map((w) => <option key={w}>{w}</option>)}</select></label>
        <label className="row small">Speed <select data-testid="lfo-sync" value={speed}
          onChange={(e) => { const v = e.target.value; set((x) => { x.sync = v === 'free' ? undefined : parseFloat(v.slice(1)); }, 'lfo-s'); }}>
          {LFO_SYNCS.map(([lab, n]) => <option key={lab} value={`s${n}`}>{lab} (in time)</option>)}<option value="free">Free (Hz)</option></select></label>
        {!l!.sync && <Knob label="Rate" min={0.1} max={20} step={0.1} value={l!.rate} fmt={(v) => `${v.toFixed(1)} Hz`} onChange={(v) => set((x) => { x.rate = v; }, 'lfo-r')} testid="lfo-rate" />}
        <Knob label="Depth" min={0} max={1} value={l!.depth} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((x) => { x.depth = v; }, 'lfo-d')} testid="lfo-depth" />
      </>}
    </div>
  );
}

/** Bass / Keys / Pad sound browser: the same chips + pads as the drum sounds. Click previews, double-click keeps. */
function SynthSounds({ t }: { t: Track }) {
  const s = t.synth!;
  const family = synthFamilyOf(t);
  const lib = SYNTH_LIBRARIES[family];
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [chosenCat, setChosenCat] = useState<string | null>(null);
  const customState = useStore(customSounds, (x) => x);
  const libItems = useStore(library, (x) => x.items);
  const online = useStore(syncStore, (x) => x.online);
  useStore(downloads, (x) => x.have.size); // re-render when downloads finish (a Set compares equal by shape)
  const have = downloads.get().have;
  useEffect(() => { if (!online) void refreshDownloads(); }, [online]);
  const missing = (snd: SynthSound) => !online && synthSoundAssets(snd.params).some((id) => !have.has(id));
  const signedIn = useStore(syncStore, (x) => !!x.user);
  const timer = useRef<number | null>(null);
  useEffect(() => { void loadCustomSounds(); }, []);
  const cancelPreview = () => { getEngine().synthPreview = null; setPreviewing(null); };
  useEffect(() => { setChosenCat(null); return cancelPreview; }, [t.id]);
  useEffect(() => {
    if (!previewing) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelPreview(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [previewing]);
  const custom: (SynthSound | null)[] = customState[family].map((x) => x.sound?.synth ? { key: `custom:${x.sound.id}`, name: x.sound.name, desc: `your saved ${lib.label.toLowerCase()}`, params: x.sound.synth } : null);
  const all = [...lib.sounds, ...custom.filter((x): x is SynthSound => !!x)];
  const kept = all.some((x) => x.key === s.preset) ? s.preset : null;
  const favKeys = favourites(libItems).filter((f) => f.data.family === family).map((f) => f.data.key);
  const favs = favKeys.map((k) => all.find((x) => x.key === k)).filter((x): x is SynthSound => !!x).sort((a, b) => a.name.localeCompare(b.name));
  const starred = (k: string) => favKeys.includes(k);
  const nameOf = (k: string | null) => (k ? all.find((x) => x.key === k)?.name ?? k : s.preset);
  const valid = (c: string | null) => c && (c === CUSTOM_CATEGORY || (c === FAV_CATEGORY && favs.length > 0) || lib.categories.some((x) => x.name === c)) ? c : null;
  const cat = valid(chosenCat) ?? synthCategoryOf(kept, family);
  const audition = (params: SynthParams) => {
    const e = getEngine();
    if (timer.current) window.clearTimeout(timer.current);
    lib.audition.forEach((n) => e.noteOff(t.id, n));
    getEngine().synthPreview = { trackId: t.id, synth: params };
    lib.audition.forEach((n) => void e.noteOn(t.id, n, 0.8));
    timer.current = window.setTimeout(() => lib.audition.forEach((n) => e.noteOff(t.id, n)), family === 'bells' ? 2500 : family === 'synthpad' || params.sample ? 1500 : 700);
  };
  const preview = async (snd: SynthSound) => {
    setPreviewing(snd.key);
    const params = snd.key === s.preset ? { ...s } : soundParams(t, snd, family); // your edited version, if you have one
    if (params.sample) {
      // a real recorded instrument: fetch its notes the first time, then play
      try {
        getEngine().synthPreview = { trackId: t.id, synth: params };
        await ensureSynthAudio(params);
        await getEngine().prepare();
      } catch (err) { toast((err as Error).message, 'error', 5000); setPreviewing(null); return; }
      if (getEngine().synthPreview?.synth !== params) return; // another sound was clicked meanwhile
    }
    audition(params);
  };
  const keepReq = useRef(0); // the newest choice wins when browsing fast through recorded sounds
  const keep = async (snd: SynthSound, browse = false) => {
    getEngine().synthPreview = null;
    setPreviewing(null);
    const req = ++keepReq.current;
    if (!browse) setBrowsing(true); // double-click: the arrow keys now browse from here
    if (snd.params.sample) {
      try { await ensureSynthAudio(snd.params); } catch (err) { toast((err as Error).message, 'error', 5000); setPreviewing(null); return; }
      if (req !== keepReq.current) return;
    }
    if (snd.key === s.preset) { // already in use (with its edits): only make sure it belongs to this library
      if (s.role !== family) commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.synth) x.synth.role = family; });
      return;
    }
    const restored = !!t.synthEdits?.[editKey(family, snd.key)];
    const next = soundParams(t, snd, family);
    commit((d) => {
      const x = d.tracks.find((y) => y.id === t.id) as Track | undefined;
      if (!x?.synth) return;
      stashSoundEdits(x, all.find((a) => a.key === s.preset), family); // the sound you leave keeps your edits
      x.synth = next;
      dropSoundEdits(x, family, snd.key);
    });
    if (browse) { // ◀ ▶ / arrow keys: no toast each time (the panel says what's in use); let it be heard when stopped
      if (!ui.get().playing) { if (next.sample) await getEngine().prepare(); if (req === keepReq.current) { audition(next); getEngine().synthPreview = null; } }
      return;
    }
    toast(restored ? `${t.name} is “${snd.name}” again, with your edits (Reset sound for the original)` : `${t.name} is now “${snd.name}”`, 'ok', 3000);
  };
  // ◀ ▶: every sound of this library in order (each category, then Custom), wrapping round; after ◀ ▶ or a
  // double-click, ← → (↑ ↓) do the same until Esc or a click outside the panel
  const order = [...lib.categories.flatMap((c) => c.sounds), ...custom.filter((x): x is SynthSound => !!x)];
  const [browsing, setBrowsing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const stepSound = (dir: 1 | -1) => {
    const { order: o, kept: k, keep: kp } = nav.current;
    if (!o.length) return;
    const i = o.findIndex((x) => x.key === k);
    const next = o[i < 0 ? (dir > 0 ? 0 : o.length - 1) : (i + dir + o.length) % o.length];
    setChosenCat(null); // the category tab follows the sound
    setBrowsing(true);
    void kp(next, true);
  };
  const nav = useRef({ order, kept, keep, stepSound });
  nav.current = { order, kept, keep, stepSound };
  useEffect(() => {
    if (!browsing) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable=true]') || ui.get().dialog || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); nav.current.stepSound(1); }
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); nav.current.stepSound(-1); }
      else if (e.code === 'Escape') setBrowsing(false); // (Esc also cancels a preview, as before)
    };
    const away = (e: PointerEvent) => { if (!panelRef.current?.contains(e.target as Node)) setBrowsing(false); };
    window.addEventListener('keydown', key, true); // before the playhead's arrow keys
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  }, [browsing]);
  useEffect(() => { setBrowsing(false); }, [t.id, family]);
  const resetSound = () => {
    const snd = all.find((a) => a.key === s.preset);
    if (!snd) return;
    commit((d) => { const x = d.tracks.find((y) => y.id === t.id) as Track | undefined; if (x?.synth) { x.synth = freshSound(snd, family); dropSoundEdits(x, family, snd.key); } });
  };
  const edited = isSoundEdited(s, all.find((a) => a.key === s.preset), family);
  const hasEdits = (key: string) => key === s.preset ? edited : !!t.synthEdits?.[editKey(family, key)];
  // the sound in use is one of yours (Custom): its slot
  const mySlot = kept?.startsWith('custom:') ? customState[family].findIndex((x) => x.sound && `custom:${x.sound.id}` === kept) : -1;
  const useMine = (id: string) => commit((d) => {
    const x = d.tracks.find((y) => y.id === t.id) as Track | undefined;
    if (!x?.synth) return;
    dropSoundEdits(x, family, x.synth.preset); // its edits now live in your sound
    x.synth = { ...x.synth, preset: `custom:${id}`, role: family };
  });
  /** Save the sound in use (with its edits) into the first free Custom slot; the track is then on it. */
  const saveAs = async () => {
    const slot = Math.max(0, freeSlot(family));
    const base = kept ? nameOf(kept) : null;
    const name = window.prompt(`Name for this ${lib.label.toLowerCase()} sound`, base ? `My ${base}`.slice(0, 24) : `My ${lib.label.toLowerCase()} ${slot + 1}`);
    if (name === null) return;
    const saved = await saveCustomSynth(family, slot, name, s);
    useMine(saved.id);
    toast(`Saved “${saved.name}” to Custom — ${syncStore.get().user ? 'synced to your account, on all your devices' : 'on this device; sign in to have it on all your devices'}`, 'ok', 4000);
  };
  const saveOver = async () => {
    const c = customState[family][mySlot]?.sound;
    if (!c) return;
    await saveCustomSynth(family, mySlot, c.name, s, c.id);
    toast(`Saved your changes to “${c.name}”`, 'ok', 3000);
  };
  const renameMine = async () => {
    const c = customState[family][mySlot]?.sound;
    const name = c && window.prompt('Rename this sound', c.name);
    if (!c || !name) return;
    await saveCustomSynth(family, mySlot, name, c.synth!, c.id);
  };
  const saveToSlot = async (slot: number) => {
    const live = getEngine().synthPreview;
    const src = previewing && live?.trackId === t.id ? live.synth : s;
    const base = previewing ? nameOf(previewing) : kept && !kept.startsWith('custom:') ? nameOf(kept) : null;
    const name = window.prompt(`Name for this ${lib.label.toLowerCase()} sound`, base ? `My ${base}` : `My ${lib.label.toLowerCase()} ${slot + 1}`);
    if (name === null) return;
    const saved = await saveCustomSynth(family, slot, name, src);
    toast(`Saved “${saved.name}” to Custom — ${syncStore.get().user ? 'synced to your account, on all your devices' : 'on this device; sign in to have it on all your devices'}`, 'ok', 4000);
  };
  const removeSlot = async (slot: number) => {
    const c = custom[slot];
    if (!c || !window.confirm(`Remove “${c.name}” from Custom?\n\nTracks already using it keep their sound.`)) return;
    if (previewing === c.key) cancelPreview();
    await clearCustomSound(family, slot);
  };
  const btn = (snd: SynthSound, onRemove?: () => void) => (
    <button key={snd.key} title={missing(snd) ? `${snd.desc} · not downloaded yet: needs the internet once (Work offline… downloads every sound)` : snd.desc} data-testid={`sound-${snd.name}`}
      className={`soundpad ${previewing === snd.key ? 'previewing' : ''} ${kept === snd.key ? 'kept' : ''} ${missing(snd) ? 'unavailable' : ''}`}
      onClick={() => void preview(snd)} onDoubleClick={() => void keep(snd)}>
      {kept === snd.key && <span className="keptmark">✓ in use</span>}
      {hasEdits(snd.key) && <span className="editmark" data-testid={`edited-${snd.name}`} title="You've changed this sound on this track: picking it brings your settings back">edited</span>}
      <span className={`sfav ${starred(snd.key) ? 'on' : ''}`} role="button" aria-pressed={starred(snd.key)} data-testid={`fav-${snd.name}`}
        title={starred(snd.key) ? 'Remove from your favourites' : 'Add to your favourites (★ Favourites tab)'}
        onClick={(e) => { e.stopPropagation(); void toggleFavourite(family, snd.key, snd.name); }} onDoubleClick={(e) => e.stopPropagation()}>{starred(snd.key) ? '★' : '☆'}</span>
      {onRemove && <span className="sremove" role="button" title="Remove from Custom" data-testid={`remove-${snd.name}`}
        onClick={(e) => { e.stopPropagation(); onRemove(); }} onDoubleClick={(e) => e.stopPropagation()}>×</span>}
      {missing(snd) && <span className="sdl" aria-label="not downloaded">⤓</span>}
      <span className="sname">{snd.name}</span>
      <span className="sdesc">{snd.desc}</span>
    </button>
  );
  return (
    <div className={`col soundpanel synthsounds ${browsing ? 'browsing' : ''}`} data-testid="synth-sounds" ref={panelRef}>
      <div className="row soundcats" role="tablist">
        <select className="small" data-testid="synth-family" value={family} title="Which sound library this track browses"
          onChange={(e) => { const f = e.target.value as SynthFamily; cancelPreview(); setChosenCat(null); commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.synth) x.synth.role = f; }); }}>
          {SYNTH_FAMILIES.map((f) => <option key={f} value={f}>{SYNTH_LIBRARIES[f].label} sounds</option>)}
        </select>
        <button className="ghost patnav" data-testid="sound-prev" title="Previous sound — switches to it and plays it (← once you're browsing)" onClick={() => stepSound(-1)}>◀</button>
        <button className="ghost patnav" data-testid="sound-next" title="Next sound — switches to it and plays it (→ once you're browsing)" onClick={() => stepSound(1)}>▶</button>
        {browsing && <span className="small faint" data-testid="sound-browse-hint">← → to browse · Esc to stop</span>}
        {[...(favs.length ? [FAV_CATEGORY] : []), ...lib.categories.map((c) => c.name), CUSTOM_CATEGORY].map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} data-testid={`${family}cat-${c}`}
            className={`chip ${cat === c ? 'on' : ''} ${synthCategoryOf(kept, family) === c && kept ? 'hasKept' : ''}`} onClick={() => setChosenCat(c)}>{c}{c === FAV_CATEGORY ? ` ${favs.length}` : ''}</button>
        ))}
      </div>
      <div className="soundpads">
        {cat === FAV_CATEGORY
          ? favs.map((snd) => btn(snd))
          : cat !== CUSTOM_CATEGORY
          ? lib.categories.find((c) => c.name === cat)!.sounds.map((snd) => btn(snd))
          : custom.map((snd, i) => snd ? btn(snd, () => void removeSlot(i))
            : i !== custom.indexOf(null) ? null // one “Save here”: the first free slot
            : <button key={`empty-${i}`} className="soundpad empty" data-testid={`custom-save-${i}`}
                title="Save the sound you're hearing now — the preview, or the one in use with all its knob settings"
                onClick={() => void saveToSlot(i)}><span className="plus">+</span><span className="sdesc">Save here</span></button>)}
      </div>
      {cat === CUSTOM_CATEGORY && customState.error && <span className="small" style={{ color: '#ffb4a8' }} data-testid="custom-sync-error">{customState.error}</span>}
      {cat === CUSTOM_CATEGORY && !customState.error && <span className="small faint" data-testid="custom-sync-note">{signedIn ? (customState.syncing ? 'Syncing your sounds…' : '✓ Synced to your account — on all your devices') : 'Saved on this device · sign in to have them on all your devices'}</span>}
      {previewing
        ? <span className="small" data-testid="sound-previewing"><b>Previewing “{nameOf(previewing)}”</b> — double-click it to keep · Esc to go back to “{nameOf(kept)}”
            <button className="ghost" style={{ marginLeft: 6 }} onClick={cancelPreview}>Cancel</button></span>
        : <span className="small faint">In use: <b>{nameOf(kept)}</b>{edited ? ' (edited)' : ''}{kept ? ` — ${all.find((x) => x.key === kept)?.desc ?? ''}` : ' (your own settings)'} · notes play on the 432 grid
            {edited && <button className="ghost" style={{ marginLeft: 6 }} data-testid="sound-reset" title={`Every knob back to “${nameOf(kept)}” as it comes (Undo brings your edits back)`} onClick={resetSound}>Reset sound</button>}
            {mySlot >= 0 && <button className="ghost" style={{ marginLeft: 6 }} data-testid="sound-save" disabled={!edited} title={`Save your changes into “${nameOf(kept)}”`} onClick={() => void saveOver()}>Save</button>}
            <button className="ghost" style={{ marginLeft: 6 }} data-testid="sound-save-as" title={`Save the sound in use, with all its knob settings, as a ${lib.label.toLowerCase()} sound of your own (Custom)`} onClick={() => void saveAs()}>Save sound as…</button>
            {mySlot >= 0 && <button className="ghost" style={{ marginLeft: 6 }} data-testid="sound-rename" onClick={() => void renameMine()}>Rename</button>}
            {' '}· switching sounds keeps your edits</span>}
    </div>
  );
}

function SamplerPanel({ t }: { t: Track }) {
  const s = t.sampler!;
  const [est, setEst] = useState<PitchEstimate | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const upd = (fn: (p: SamplerParams) => void, key?: string) => commit((d) => { const x = d.tracks.find((y) => y.id === t.id); if (x?.sampler) fn(x.sampler as SamplerParams); }, { coalesce: key ? `${key}-${t.id}` : undefined });
  const detect = async () => {
    if (!s.assetId) return;
    setBusy(true);
    try { setEst(await estimateBufferPitch(await getDecoded(s.assetId))); }
    catch (e) { toast((e as Error).message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <div className="box" style={{ minWidth: 300 }}>
        <h4>Sample</h4>
        <div className="row">
          <span className="small">{s.assetId ? s.sampleName : 'No sample loaded'}</span>
          <FilePick accept="audio/*" onFiles={(f) => void C.loadSamplerSample(t.id, f[0]).catch((e) => toast(e.message, 'error'))}>{s.assetId ? 'Replace…' : 'Load sample…'}</FilePick>
        </div>
        <label className="row small">Root note
          <select value={s.rootNote} onChange={(e) => upd((p) => { p.rootNote = parseInt(e.target.value); p.rootConfirmed = true; })}>
            {Array.from({ length: 97 }, (_, i) => i + 12).map((n) => <option key={n} value={n}>{noteName(n)}</option>)}
          </select>
        </label>
        <label className="row small">Source tuning
          <select value={s.sourceTuning} onChange={(e) => upd((p) => { p.sourceTuning = e.target.value as SamplerParams['sourceTuning']; })}>
            <option value="unknown">Unknown</option><option value="432">432 Hz</option><option value="440">440 Hz (retuned {fmtCents(CENTS_440_TO_432)})</option>
          </select>
        </label>
        <Knob label="Fine" min={-50} max={50} step={0.5} value={s.fineCents} fmt={fmtCents} onChange={(v) => upd((p) => { p.fineCents = v; }, 'fine')} />
        <span className="small faint">The sample's root + fine cents describe how it was recorded; played keys land on the 432 grid.</span>
        <div className="row"><button disabled={!s.assetId || busy} onClick={() => void detect()}>{busy ? 'Analysing…' : 'Detect root'}</button></div>
        {est === null && <span className="small dim">No clear single pitch found — set the root and tuning yourself.</span>}
        {est && (
          <div className="small col" style={{ gap: 4 }}>
            <span>≈ {est.freqHz.toFixed(2)} Hz · {noteName(est.nearestNote)} · {fmtCents(est.centsFrom440)} vs 440 · {fmtCents(est.centsFrom432)} vs 432{est.likely ? ` → likely ${est.likely} Hz` : ' → inconclusive'}</span>
            <div className="row">
              <button onClick={() => { upd((p) => { p.rootNote = est.nearestNote; p.sourceTuning = est.likely ?? 'unknown'; p.fineCents = 0; p.rootConfirmed = true; }); setEst(undefined); }}>Use {noteName(est.nearestNote)}{est.likely ? ` @ ${est.likely} Hz` : ''}</button>
              <button onClick={() => setEst(undefined)}>Dismiss</button>
            </div>
          </div>
        )}
      </div>
      <div className="box">
        <h4>Envelope</h4>
        <Knob label="Attack" min={0.001} max={2} step={0.001} value={s.attack} fmt={(v) => `${v.toFixed(3)} s`} onChange={(v) => upd((p) => { p.attack = v; }, 'a')} />
        <Knob label="Release" min={0.01} max={4} value={s.release} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => upd((p) => { p.release = v; }, 'r')} />
        <Knob label="Level" min={0} max={1.5} value={s.gain} onChange={(v) => upd((p) => { p.gain = v; }, 'g')} />
      </div>
    </>
  );
}

export function InstrumentPanel({ t }: { t: Track }) {
  const fxOpen = useStore(ui, (u) => u.trackFx);
  const n = activeFx(t.soundFx).length;
  return (
    <div className="inst">
      {t.kind !== 'drums' && (
        <div className="box" style={{ minWidth: fxOpen ? 'min(100%, 1100px)' : 160, flexBasis: fxOpen ? '100%' : undefined }}>
          <h4 className="row">FX
            <button className={`ghost ${fxOpen ? 'on' : ''}`} data-testid="track-fx" aria-expanded={fxOpen} onClick={() => ui.set({ trackFx: !fxOpen })}
              title="Effects on every note or clip this track plays">{fxOpen ? 'Hide' : 'Show'}{n ? ` · ${n} on` : ''}</button>
          </h4>
          {fxOpen ? <TrackFxPanel t={t} /> : <span className="small faint">{n ? `${n} effect${n > 1 ? 's' : ''} on every ${t.kind === 'audio' ? 'clip' : 'note'}` : 'Reverse, Swell, Vibrato, Octave, Echo… on every note'}</span>}
        </div>
      )}
      <div className="box" style={{ minWidth: 220 }}>
        <h4>{t.name}</h4>
        <StatusChip s={trackStatus(t)} />
        <span className="small dim" style={{ maxWidth: 260 }}>{trackStatus(t).detail}</span>
        {t.kind !== 'audio' && <span className="small faint">Play with the computer keyboard (A W S E D F T G Y H U J K) or a MIDI controller. Double-click the track lane to add a clip.</span>}
        {t.kind !== 'audio' && <button onClick={() => { const e = getEngine(); void e.noteOn(t.id, t.kind === 'drums' ? 0 : 69, 0.8); setTimeout(() => e.noteOff(t.id, t.kind === 'drums' ? 0 : 69), 500); }}>▶ Test {t.kind === 'drums' ? 'kick' : 'A4 (432 Hz)'}</button>}
      </div>
      {t.kind === 'synth' && <SynthPanel t={t} />}
      {t.kind === 'sampler' && <SamplerPanel t={t} />}
      {t.kind === 'drums' && <div className="box"><h4>Drums</h4><span className="small dim">Kit, pattern and sounds are on the Drums page.</span></div>}
      {t.kind === 'audio' && <div className="box"><h4>Audio track</h4><span className="small dim">Arm (●) and press Record to capture the microphone, or drop audio files onto the lane.</span></div>}
    </div>
  );
}
