import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { projectStore } from '../store/projectStore';
import * as C from '../app/controller';
import { defaultFx } from '../core/migrate';
import { activeLanes } from '../core/automation';
import type { Project, Track } from '../core/types';

const db = (v: number) => (v <= 0.00001 ? '−∞' : (20 * Math.log10(v)).toFixed(1));

/** Live levels at ~30 fps (meters read analysers; nothing is stored in the project). */
function useLevels() {
  const [lv, setLv] = useState(() => C.meterLevels());
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (t: number) => { if (t - last > 33) { last = t; setLv(C.meterLevels()); } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return lv;
}

function Meter({ v, testid }: { v: number; testid?: string }) {
  const dbv = v > 0 ? 20 * Math.log10(v) : -90;
  const h = Math.max(0, Math.min(1, (dbv + 60) / 63));
  return (
    <div className="meter" data-testid={testid} data-level={v.toFixed(4)} title={`${db(v)} dBFS`}>
      <div className={`meter-fill ${v > 1 ? 'over' : v > 0.7 ? 'hot' : ''}`} style={{ height: `${h * 100}%` }} />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="mx-row"><span>{label}</span>{children}</label>;
}

function Strip({ t, level }: { t: Track; level: number }) {
  const fx = t.fx ?? defaultFx();
  const auto = new Set(activeLanes(t).map((l) => l.param));
  const id = t.id;
  const range = (testid: string, value: number, min: number, max: number, step: number, on: (v: number) => void, automated = false) => (
    <input type="range" data-testid={testid} min={min} max={max} step={step} value={value} disabled={automated}
      title={automated ? 'Automated — edit the automation lane' : undefined}
      onChange={(e) => on(parseFloat(e.target.value))} />
  );
  return (
    <div className="strip" data-testid={`strip-${t.name}`}>
      <div className="strip-name" style={{ borderColor: t.color }}>{t.name}</div>
      <div className="strip-sec">
        <b>EQ</b>
        <Row label={`Low ${fx.eq.low.toFixed(1)} dB`}>{range('eq-low', fx.eq.low, -15, 15, 0.5, (v) => C.setTrackFx(id, (f) => { f.eq.low = v; }, `eql:${id}`), auto.has('eqLow'))}</Row>
        <Row label={`Mid ${fx.eq.mid.toFixed(1)} dB`}>{range('eq-mid', fx.eq.mid, -15, 15, 0.5, (v) => C.setTrackFx(id, (f) => { f.eq.mid = v; }, `eqm:${id}`))}</Row>
        <Row label={`@ ${Math.round(fx.eq.midFreq)} Hz`}>{range('eq-freq', Math.log10(fx.eq.midFreq), Math.log10(200), Math.log10(8000), 0.01, (v) => C.setTrackFx(id, (f) => { f.eq.midFreq = Math.round(10 ** v); }, `eqf:${id}`))}</Row>
        <Row label={`High ${fx.eq.high.toFixed(1)} dB`}>{range('eq-high', fx.eq.high, -15, 15, 0.5, (v) => C.setTrackFx(id, (f) => { f.eq.high = v; }, `eqh:${id}`), auto.has('eqHigh'))}</Row>
      </div>
      <div className="strip-sec">
        <label className="row gap"><input type="checkbox" data-testid="comp-on" checked={fx.comp.on} onChange={(e) => C.setTrackFx(id, (f) => { f.comp.on = e.target.checked; })} /><b>Compressor</b></label>
        <Row label={`Thresh ${fx.comp.threshold} dB`}>{range('comp-thr', fx.comp.threshold, -50, 0, 1, (v) => C.setTrackFx(id, (f) => { f.comp.threshold = v; }, `ct:${id}`))}</Row>
        <Row label={`Ratio ${fx.comp.ratio}:1`}>{range('comp-ratio', fx.comp.ratio, 1, 20, 0.5, (v) => C.setTrackFx(id, (f) => { f.comp.ratio = v; }, `cr:${id}`))}</Row>
        <Row label={`Makeup ${fx.comp.makeup} dB`}>{range('comp-makeup', fx.comp.makeup, 0, 18, 0.5, (v) => C.setTrackFx(id, (f) => { f.comp.makeup = v; }, `cm:${id}`))}</Row>
      </div>
      <div className="strip-sec">
        <b>Sends</b>
        <Row label={`Reverb ${(fx.sendReverb * 100).toFixed(0)}%`}>{range('send-rev', fx.sendReverb, 0, 1, 0.01, (v) => C.setTrackFx(id, (f) => { f.sendReverb = v; }, `sr:${id}`), auto.has('sendReverb'))}</Row>
        <Row label={`Delay ${(fx.sendDelay * 100).toFixed(0)}%`}>{range('send-del', fx.sendDelay, 0, 1, 0.01, (v) => C.setTrackFx(id, (f) => { f.sendDelay = v; }, `sd:${id}`), auto.has('sendDelay'))}</Row>
      </div>
      <div className="strip-sec">
        <Row label={`Pan ${t.pan === 0 ? 'C' : t.pan < 0 ? `L${Math.round(-t.pan * 100)}` : `R${Math.round(t.pan * 100)}`}`}>{range('pan', t.pan, -1, 1, 0.01, (v) => C.setTrackMix(id, { pan: v }, `pan:${id}`), auto.has('pan'))}</Row>
      </div>
      <div className="strip-fader">
        <Meter v={level} testid={`meter-${t.name}`} />
        <input type="range" className="vfader" data-testid="fader" min={0} max={1.5} step={0.01} value={t.volume} disabled={auto.has('volume')}
          onChange={(e) => C.setTrackMix(id, { volume: parseFloat(e.target.value) }, `vol:${id}`)} />
      </div>
      <div className="mono small">{db(t.volume)} dB</div>
      <div className="row gap">
        <button className={`ms ${t.mute ? 'on' : ''}`} data-testid="mx-mute" onClick={() => C.setTrackMix(id, { mute: !t.mute })}>M</button>
        <button className={`ms ${t.solo ? 'on solo' : ''}`} data-testid="mx-solo" onClick={() => C.setTrackMix(id, { solo: !t.solo })}>S</button>
      </div>
    </div>
  );
}

function MasterStrip({ p, level, reduction, clipped }: { p: Project; level: number; reduction: number; clipped: boolean }) {
  const m = p.master ?? { volume: 0.8, reverbDecay: 2.2, delayBeats: 0.75, delayFeedback: 0.35 };
  return (
    <div className="strip master" data-testid="strip-master">
      <div className="strip-name">Master</div>
      <div className="strip-sec">
        <b>Reverb (shared)</b>
        <Row label={`Decay ${m.reverbDecay.toFixed(1)} s`}><input type="range" data-testid="rev-decay" min={0.3} max={8} step={0.1} value={m.reverbDecay} onChange={(e) => C.setMaster((x) => { x.reverbDecay = parseFloat(e.target.value); }, 'revdecay')} /></Row>
        <b>Delay (shared, tempo-synced)</b>
        <Row label="Time">
          <select data-testid="delay-time" value={m.delayBeats} onChange={(e) => C.setMaster((x) => { x.delayBeats = parseFloat(e.target.value); })}>
            {[[0.25, '1/16'], [0.5, '1/8'], [0.75, 'dotted 1/8'], [1, '1/4'], [1.5, 'dotted 1/4'], [2, '1/2']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Row>
        <Row label={`Feedback ${(m.delayFeedback * 100).toFixed(0)}%`}><input type="range" data-testid="delay-fb" min={0} max={0.9} step={0.01} value={m.delayFeedback} onChange={(e) => C.setMaster((x) => { x.delayFeedback = parseFloat(e.target.value); }, 'dfb')} /></Row>
      </div>
      <div className="strip-sec">
        <b>Limiter</b>
        <div className="mono small" data-testid="limiter-gr">GR {reduction.toFixed(1)} dB</div>
        <button className={`clip-led ${clipped ? 'on' : ''}`} data-testid="clip-led" onClick={() => C.resetClip()}
          title="Lights when the mix goes over 0 dBFS before the limiter. Click to reset.">{clipped ? 'CLIP' : 'clip'}</button>
      </div>
      <div className="strip-fader">
        <Meter v={level} testid="meter-master" />
        <input type="range" className="vfader" data-testid="master-vol" min={0} max={1.2} step={0.01} value={m.volume} onChange={(e) => C.setMaster((x) => { x.volume = parseFloat(e.target.value); }, 'mvol')} />
      </div>
      <div className="mono small">{db(m.volume)} dB</div>
    </div>
  );
}

export function Mixer() {
  const p = useStore(projectStore, (s) => s.project);
  const lv = useLevels();
  const ref = useRef<HTMLDivElement>(null);
  if (!p) return null;
  return (
    <div className="mixer" ref={ref} data-testid="mixer">
      {p.tracks.map((t) => <Strip key={t.id} t={t} level={lv.tracks[t.id] ?? 0} />)}
      <MasterStrip p={p} level={lv.master} reduction={lv.reduction} clipped={lv.clipped} />
    </div>
  );
}
