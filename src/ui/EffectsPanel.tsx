import React, { useEffect, useRef, useState } from 'react';
import * as C from '../app/controller';
import type { MacroFx, Track, TrackFx } from '../core/types';
import { EFFECT_PRESETS, EFFECT_PRESET_CATEGORIES, type EffectPreset, type FxValues } from '../core/effectPresets';
import { useStore } from '../lib/createStore';
import { library, fxPresets, saveFxPreset, renameItem, deleteItem } from '../store/library';
import { toast } from '../store/ui';

/**
 * The Effects tab: eight knobs in two rows, for any track (instruments, drums, audio), like the quick effects on a
 * hardware groove box. Each knob is off at 0 and adds its effect as it turns. Delay and Reverb are the track's sends
 * (the same as in the Mixer); the rest run in the track's channel, in front of its EQ, so exports sound the same.
 */
type Key = keyof MacroFx | 'delay' | 'reverb';
const KNOBS: { key: Key; label: string; desc: string; fmt?: (v: number) => string }[][] = [
  [
    { key: 'drive', label: 'Drive', desc: 'saturation: warm at first, then gritty' },
    { key: 'crush', label: 'Crush', desc: 'fewer bits: sampler grit' },
    { key: 'filter', label: 'Filter', desc: 'a low-pass that darkens the sound as it turns', fmt: (v) => (v <= 0 ? 'Off' : hz(20000 * Math.pow(0.0075, v))) },
    { key: 'reso', label: 'Resonance', desc: 'a peak at the filter’s edge — try it with Filter' },
  ],
  [
    { key: 'chorus', label: 'Chorus', desc: 'two swaying copies, left and right: lush and wide' },
    { key: 'delay', label: 'Delay', desc: 'echoes in time with the song (the Mixer’s delay send)' },
    { key: 'reverb', label: 'Reverb', desc: 'room and space (the Mixer’s reverb send)' },
    { key: 'width', label: 'Width', desc: 'spreads the sound across the speakers' },
  ],
];
const hz = (f: number) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);
const pct = (v: number) => (v <= 0 ? 'Off' : `${Math.round(v * 100)}%`);
const ZERO: MacroFx = { drive: 0, crush: 0, filter: 0, reso: 0, chorus: 0, width: 0 };

const valueOf = (fx: TrackFx | undefined, k: Key) => (k === 'delay' ? fx?.sendDelay ?? 0 : k === 'reverb' ? fx?.sendReverb ?? 0 : fx?.macro?.[k] ?? 0);
function setValue(t: Track, k: Key, v: number) {
  C.setTrackFx(t.id, (fx) => {
    if (k === 'delay') fx.sendDelay = v;
    else if (k === 'reverb') fx.sendReverb = v;
    else { fx.macro = { ...ZERO, ...fx.macro, [k]: v }; }
  }, `macro-${k}-${t.id}`); // a whole drag is one Undo step
}

/**
 * Two tone shortcuts onto the track's real Mixer EQ and compressor (not extra processing): Brightness lifts the
 * high shelf up to +12 dB; Punch switches the compressor on with a slow attack, so hits keep their front edge while
 * the body is held in. Both show what the Mixer holds, so they never disagree with it.
 */
const TONE = [
  { key: 'bright', label: 'Brightness', desc: 'lifts the top end (the Mixer’s high EQ, up to +12 dB)', fmt: (v: number) => (v <= 0 ? 'Off' : `+${(v * 12).toFixed(1)} dB`) },
  { key: 'punch', label: 'Punch', desc: 'compression that keeps the attack: tighter, harder hits (the Mixer’s compressor)', fmt: pct },
] as const;
const toneOf = (fx: TrackFx | undefined, k: 'bright' | 'punch') =>
  k === 'bright' ? Math.max(0, Math.min(1, (fx?.eq?.high ?? 0) / 12)) : fx?.comp?.on ? Math.max(0.01, Math.min(1, (-6 - fx.comp.threshold) / 24)) : 0;
function setTone(t: Track, k: 'bright' | 'punch', v: number) {
  C.setTrackFx(t.id, (fx) => {
    if (k === 'bright') fx.eq.high = Math.round(v * 24) / 2;
    else if (v <= 0) fx.comp.on = false;
    else fx.comp = { ...fx.comp, on: true, threshold: Math.round(-6 - 24 * v), ratio: Math.round((2 + 4 * v) * 10) / 10, attack: 0.025, release: 0.15, makeup: Math.round(v * 6 * 2) / 2 };
  }, `tone-${k}-${t.id}`);
}

const valuesOf = (fx: TrackFx | undefined): FxValues => ({
  drive: valueOf(fx, 'drive'), crush: valueOf(fx, 'crush'), filter: valueOf(fx, 'filter'), reso: valueOf(fx, 'reso'),
  chorus: valueOf(fx, 'chorus'), delay: valueOf(fx, 'delay'), reverb: valueOf(fx, 'reverb'), width: valueOf(fx, 'width'),
});
/** “My presets”: the ones you saved (library items, synced to your account like kits and patterns). */
const MINE = 'My presets';
const KEYS: (keyof FxValues)[] = ['drive', 'crush', 'filter', 'reso', 'chorus', 'delay', 'reverb', 'width'];
const same = (a: FxValues, b: FxValues) => KEYS.every((k) => Math.abs(a[k] - b[k]) < 0.002);

function applyPreset(t: Track, p: EffectPreset) {
  const { delay, reverb, ...macro } = p.values;
  C.setTrackFx(t.id, (fx) => { fx.macro = { ...macro }; fx.sendDelay = delay; fx.sendReverb = reverb; }); // one Undo step
}

export function EffectsPanel({ t }: { t: Track }) {
  const any = KNOBS.flat().some((k) => valueOf(t.fx, k.key) > 0);
  const items = useStore(library, (s) => s.items);
  const mine: EffectPreset[] = fxPresets(items).map((x) => ({ id: `my:${x.id}`, category: MINE, name: x.name, desc: 'your preset', values: { ...x.data } }));
  const all = [...EFFECT_PRESETS, ...mine];
  const now = valuesOf(t.fx);
  const current = any ? mine.find((p) => same(p.values, now)) ?? EFFECT_PRESETS.find((p) => same(p.values, now)) : undefined; // yours first
  const [cat, setCat] = useState(current?.category ?? EFFECT_PRESET_CATEGORIES[0]);
  const cats = [...EFFECT_PRESET_CATEGORIES, MINE];
  const step = (d: number) => {
    const i = current ? all.indexOf(current) : d > 0 ? -1 : 0;
    const p = all[(i + d + all.length) % all.length];
    applyPreset(t, p); setCat(p.category);
  };
  const save = async () => {
    const suggestion = current?.category === MINE ? current.name : current ? `${current.name} (mine)` : '';
    const n = window.prompt('Save these eight knob settings as a preset called…', suggestion)?.trim();
    if (!n) return;
    const existing = fxPresets().find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (existing && !window.confirm(`Replace your preset “${existing.name}” with these settings?`)) return;
    await saveFxPreset(n, now, existing?.id);
    setCat(MINE);
    toast(`Saved preset “${n.slice(0, 40)}” — it's under My presets on every track`);
  };
  const rename = (p: EffectPreset) => {
    const n = window.prompt('Rename this preset', p.name)?.trim();
    if (n) void renameItem(p.id.slice(3), n);
  };
  const remove = (p: EffectPreset) => { if (window.confirm(`Delete your preset “${p.name}”? Tracks keep their knob settings.`)) void deleteItem(p.id.slice(3)); };
  const shown = cat === MINE ? mine : EFFECT_PRESETS.filter((p) => p.category === cat);
  return (
    <div className="effects" data-testid="effects-panel">
      <div className="row small">
        <b>Effects · {t.name}</b>
        <span className="faint">drag a knob up or down (Shift: fine) · scroll over it · double-click for off · arrow keys when it’s focused</span>
        <div className="grow" />
        <button className="ghost" data-testid="effects-reset" disabled={!any}
          onClick={() => C.setTrackFx(t.id, (fx) => { fx.macro = { ...ZERO }; fx.sendDelay = 0; fx.sendReverb = 0; })}>All off</button>
      </div>
      <div className="fxbody">
        <div className="fxknobs">
          {KNOBS.map((row, r) => (
            <div className="fxrow" key={r}>
              {row.map((k) => <RotaryKnob key={k.key} label={k.label} title={`${k.label}: ${k.desc}`} value={valueOf(t.fx, k.key)} fmt={k.fmt ?? pct}
                testid={`fx-${k.key}`} onChange={(v) => setValue(t, k.key, v)} />)}
            </div>
          ))}
          <div className="fxrow fxtone" data-testid="fx-tone">
            {TONE.map((k) => <RotaryKnob key={k.key} label={k.label} title={`${k.label}: ${k.desc}`} value={toneOf(t.fx, k.key)} fmt={k.fmt}
              testid={`fx-${k.key}`} onChange={(v) => setTone(t, k.key, v)} />)}
          </div>
        </div>
        <div className="fxpresets" data-testid="fx-presets">
          <div className="row small soundcats">
            <span className="faint">Presets</span>
            <button className="ghost patnav" data-testid="fxpreset-prev" title="Previous preset" aria-label="Previous preset" onClick={() => step(-1)}>◀</button>
            <span className="fxpreset-name" data-testid="fxpreset-current">{current ? `${current.category} · ${current.name}` : any ? 'Custom' : 'None'}</span>
            <button className="ghost patnav" data-testid="fxpreset-next" title="Next preset" aria-label="Next preset" onClick={() => step(1)}>▶</button>
            <span className="faint">{all.length} presets · click one, then fine-tune with the knobs</span>
            <div className="grow" />
            <button className="ghost" data-testid="fxpreset-save" disabled={!any} title={any ? 'Save these eight knob settings as your own preset' : 'Turn some knobs first'} onClick={() => void save()}>Save preset…</button>
          </div>
          <div className="row small soundcats">
            {cats.map((c) => (
              <button key={c} className={`chip ${c === cat ? 'on' : ''} ${current?.category === c ? 'hasKept' : ''}`} data-testid={`fxcat-${c}`} onClick={() => setCat(c)}>{c}{c === MINE && mine.length ? ` ${mine.length}` : ''}</button>
            ))}
          </div>
          <div className="fxpreset-grid">
            {shown.map((p) => p.category === MINE ? (
              <div key={p.id} className={`fxpreset mine ${current === p ? 'on' : ''}`}>
                <button className="fxpreset-pick" data-testid={`myfxpreset-${p.name}`} title="Your preset: click to use it" onClick={() => applyPreset(t, p)}>
                  <b>{p.name}</b><span>{p.desc}</span>
                </button>
                <span className="fxpreset-tools">
                  <button className="ghost" title="Rename" aria-label={`Rename preset “${p.name}”`} data-testid={`myfxpreset-rename-${p.name}`} onClick={() => rename(p)}>✎</button>
                  <button className="ghost" title="Delete" aria-label={`Delete preset “${p.name}”`} data-testid={`myfxpreset-delete-${p.name}`} onClick={() => remove(p)}>✕</button>
                </span>
              </div>
            ) : (
              <button key={p.id} className={`fxpreset ${current === p ? 'on' : ''}`} data-testid={`fxpreset-${p.id}`} title={p.desc} onClick={() => applyPreset(t, p)}>
                <b>{p.name}</b><span>{p.desc}</span>
              </button>
            ))}
            {cat === MINE && !mine.length && <div className="faint small fxpreset-empty" data-testid="myfxpreset-empty">No presets of your own yet: set the knobs how you like, then “Save preset…”.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A round knob, 0..1: drag up/down, scroll, arrow keys / Page keys / Home-End, double-click resets to 0. */
function RotaryKnob({ label, title, value, fmt, onChange, testid }: { label: string; title: string; value: number; fmt: (v: number) => string; onChange: (v: number) => void; testid: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cur = useRef(value); cur.current = value;
  const set = (v: number) => onChange(Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); set(cur.current - Math.sign(e.deltaY) * (e.shiftKey ? 0.01 : 0.04)); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus();
    const y0 = e.clientY, v0 = value;
    const mm = (ev: PointerEvent) => set(v0 + ((y0 - ev.clientY) / 160) * (ev.shiftKey ? 0.2 : 1));
    const mu = () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); window.removeEventListener('pointercancel', mu); };
    window.addEventListener('pointermove', mm); window.addEventListener('pointerup', mu); window.addEventListener('pointercancel', mu);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.01 : 0.05;
    const m: Record<string, number> = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.2, PageDown: -0.2 };
    if (e.key in m) { e.preventDefault(); e.stopPropagation(); set(value + m[e.key]); }
    else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); set(0); }
    else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); set(1); }
  };
  // 270° sweep from bottom-left (−135°) to bottom-right (+135°)
  const a0 = -135, a = a0 + value * 270;
  const pt = (deg: number, r: number) => { const rad = ((deg - 90) * Math.PI) / 180; return [28 + r * Math.cos(rad), 28 + r * Math.sin(rad)]; };
  const arc = (from: number, to: number, r: number) => { const [x0, y0] = pt(from, r), [x1, y1] = pt(to, r); return `M ${x0} ${y0} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const [px, py] = pt(a, 15);
  return (
    <div className={`rknob ${value > 0 ? 'on' : ''}`} title={title}>
      <div ref={ref} className="rknob-dial" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={fmt(value)}
        data-testid={testid} data-value={value} onPointerDown={down} onKeyDown={key} onDoubleClick={() => set(0)}>
        <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
          <path d={arc(a0, 135, 22)} className="rk-track" />
          {value > 0.001 && <path d={arc(a0, a, 22)} className="rk-value" />}
          <circle cx="28" cy="28" r="17" className="rk-cap" />
          <line x1="28" y1="28" x2={px} y2={py} className="rk-pointer" />
        </svg>
      </div>
      <span className="rk-label">{label}</span>
      <span className="rk-val mono" data-testid={`${testid}-value`}>{fmt(value)}</span>
    </div>
  );
}
