import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { commit } from '../store/projectStore';
import { ui, toast } from '../store/ui';
import { getEngine } from '../audio/engine';
import { decodedNow, estimateBufferPitch, getPeaks, getRendered, isRendering, onAssetsChanged } from '../audio/assets';
import { clipSpec, clipStretch, specKey } from '../core/audioSpec';
import { estimateLoopBpm } from '../core/slicer';
import { audioClipCents, secPerBeat, trimClipEnd, trimClipStart } from '../core/project';
import { CENTS_440_TO_432, noteName } from '../core/tuning';
import { clipStatus } from '../core/tuningStatus';
import type { AudioClip, Project, Track } from '../core/types';
import * as C from '../app/controller';
import { Knob, StatusChip, fmtCents } from './common';
import { TakeLanes } from './TakeLanes';
import { pitchTrackInWorker } from '../dsp/client';
import { correctionRegions } from '../dsp/pitchDetect';
import { getDecoded } from '../audio/assets';

export function WaveformEditor({ clip, track, project }: { clip: AudioClip; track: Track; project: Project }) {
  const [, tick] = useState(0);
  useEffect(() => onAssetsChanged(() => tick((n) => n + 1)), []);
  const [estimating, setEstimating] = useState(false);
  const [sel, setSel] = useState<{ a: number; b: number } | null>(null);
  const [regionCents, setRegionCents] = useState(0);
  const [analysing, setAnalysing] = useState(false);
  const auditionOriginal = useStore(ui, (s) => s.auditionOriginal);
  const playing = useStore(ui, (s) => s.playing);
  const playhead = useStore(ui, (s) => s.playhead);
  const buf = decodedNow(clip.assetId);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const spb = secPerBeat(project.bpm);
  const clipSec = clip.length * spb;
  const cents = audioClipCents(clip);
  const k = clipStretch(clip, project.bpm);
  const srcSec = clipSec / k; // seconds of the original covered by the clip
  const spec = clipSpec(clip, project.bpm);
  const sk = specKey(spec);
  const processing = !!sk && isRendering(clip.assetId, spec);
  const st = clipStatus(clip);

  const update = (fn: (c: AudioClip) => void, coalesce?: string) =>
    commit((d) => { const c = d.clips.find((x) => x.id === clip.id); if (c?.type === 'audio') fn(c as AudioClip); }, { coalesce });

  // render processed audio in the background as soon as the pitch setting changes
  useEffect(() => { if (sk) void getRendered(clip.assetId, spec).catch((e) => toast(`Audio processing failed: ${e.message}`, 'error')); }, [clip.assetId, sk]);

  useEffect(() => {
    const cv = cvRef.current, wrap = wrapRef.current;
    if (!cv || !wrap || !buf) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);
    const D = buf.duration;
    const x = (t: number) => (t / D) * W;
    const r0 = x(clip.offset), r1 = x(Math.min(D, clip.offset + srcSec));
    g.fillStyle = 'rgba(232,176,74,.08)';
    g.fillRect(r0, 0, r1 - r0, H);
    const pk = getPeaks(buf, clip.assetId, 256);
    const mid = H / 2;
    const gain = Math.pow(10, clip.gainDb / 20);
    for (let px = 0; px < W; px++) {
      const i0 = Math.floor((px / W) * pk.min.length), i1 = Math.max(i0 + 1, Math.floor(((px + 1) / W) * pk.min.length));
      let lo = 0, hi = 0;
      for (let i = i0; i < i1; i++) { lo = Math.min(lo, pk.min[i]); hi = Math.max(hi, pk.max[i]); }
      const inside = px >= r0 && px <= r1;
      g.fillStyle = inside ? track.color : '#3a4050';
      const k = inside ? gain : 1;
      g.fillRect(px, mid - Math.min(1, hi * k) * mid * 0.95, 1, Math.max(1, (Math.min(1, hi * k) - Math.max(-1, lo * k)) * mid * 0.95));
    }
    // fades
    g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(r0, H); g.lineTo(r0 + x(clip.fadeIn / k), 2);
    g.moveTo(r1 - x(clip.fadeOut / k), 2); g.lineTo(r1, H);
    g.stroke();
    // handles
    g.fillStyle = '#fff';
    g.fillRect(r0 - 1, 0, 2, H); g.fillRect(r1 - 1, 0, 2, H);
    g.fillRect(r0 + x(clip.fadeIn / k) - 4, 0, 8, 8); g.fillRect(r1 - x(clip.fadeOut / k) - 4, 0, 8, 8);
    // pitch regions (clip-content seconds = seconds of the main file) and the current selection
    for (const rg of clip.pitchRegions ?? []) {
      g.fillStyle = 'rgba(122,156,240,.22)'; g.fillRect(x(rg.from), 0, x(rg.to) - x(rg.from), H);
      g.fillStyle = '#9fb7ff'; g.font = '10px system-ui'; g.fillText(fmtCents(rg.cents), x(rg.from) + 3, 12);
    }
    if (clip.correction && clip.correction.strength > 0 && !clip.takes?.length) {
      g.fillStyle = 'rgba(159,240,212,.5)';
      for (const rg of clip.correction.regions) g.fillRect(x(rg.from), H - 4, Math.max(1, x(rg.to) - x(rg.from) - 1), 3);
    }
    if (sel) { g.fillStyle = 'rgba(232,176,74,.28)'; g.fillRect(x(Math.min(sel.a, sel.b)), 0, Math.abs(x(sel.b) - x(sel.a)), H); }
    // playhead
    const rel = playhead - clip.start;
    if (rel >= 0 && rel <= clip.length) { g.fillStyle = '#9ff0d4'; g.fillRect(x(clip.offset + (rel * spb) / k), 0, 1.5, H); }
  });

  const tAt = (clientX: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(buf!.duration, ((clientX - r.left) / r.width) * buf!.duration));
  };

  const onDown = (e: React.MouseEvent) => {
    if (!buf) return;
    const r = wrapRef.current!.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const X = (t: number) => (t / buf.duration) * r.width;
    const r0 = X(clip.offset), r1 = X(Math.min(buf.duration, clip.offset + srcSec));
    const fiX = r0 + X(clip.fadeIn / k), foX = r1 - X(clip.fadeOut / k);
    let mode: 'l' | 'r' | 'fi' | 'fo' | null = null;
    if (py < 14 && Math.abs(px - fiX) < 8) mode = 'fi';
    else if (py < 14 && Math.abs(px - foX) < 8) mode = 'fo';
    else if (Math.abs(px - r0) < 7) mode = 'l';
    else if (Math.abs(px - r1) < 7) mode = 'r';
    if (!mode && e.shiftKey) {
      // shift-drag selects a region for region-only pitch edits
      const a = tAt(e.clientX);
      let cur = { a, b: a };
      setSel(cur);
      const mm = (ev: MouseEvent) => { cur = { a, b: tAt(ev.clientX) }; setSel(cur); };
      const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); if (Math.abs(cur.b - cur.a) < 0.02) setSel(null); };
      window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
      return;
    }
    if (!mode) {
      // click inside region: move the playhead there (Alt-click splits)
      const t = tAt(e.clientX);
      if (t >= clip.offset && t <= clip.offset + srcSec) {
        const beat = clip.start + ((t - clip.offset) * k) / spb;
        if (e.altKey) C.splitSelectedAt(beat); else C.seek(beat);
      }
      return;
    }
    const key = `wave-${mode}-${clip.id}-${Date.now()}`;
    const c0 = clip;
    const mm = (ev: MouseEvent) => {
      const t = tAt(ev.clientX);
      if (mode === 'fi') update((c) => { c.fadeIn = Math.max(0, Math.min(clipSec - c.fadeOut, (t - c.offset) * k)); }, key);
      else if (mode === 'fo') update((c) => { c.fadeOut = Math.max(0, Math.min(clipSec - c.fadeIn, (c.offset + srcSec - t) * k)); }, key);
      else if (mode === 'l') {
        const next = trimClipStart(c0, c0.start + ((t - c0.offset) * k) / spb, project.bpm, buf.duration) as AudioClip;
        update((c) => { c.start = next.start; c.length = next.length; c.offset = next.offset; c.comp = next.comp; }, key);
      } else {
        const next = trimClipEnd(c0, c0.start + ((t - c0.offset) * k) / spb, project.bpm, buf.duration);
        update((c) => { c.length = next.length; }, key);
      }
    };
    const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
  };

  const audition = async (original: boolean) => {
    const e = getEngine();
    if (playing) { C.stopTransport(); return; }
    e.auditionOriginal = original;
    ui.set({ auditionOriginal: original });
    try { await e.play(clip.start, { soloClipId: clip.id, until: clip.start + clip.length }); }
    catch (err) { toast((err as Error).message, 'error'); }
    const off = e.on(({ playing: p }) => { if (!p) { e.auditionOriginal = false; ui.set({ auditionOriginal: false }); off(); } });
  };

  const estimate = async () => {
    if (!buf) return;
    setEstimating(true);
    try {
      const est = await estimateBufferPitch(buf, clip.offset, Math.min(clipSec, 20));
      update((c) => { c.estimate = est; });
      if (!est) toast('No reliable single pitch found — the clip may be polyphonic, noisy or unstable. Leave it unverified or set its source tuning yourself.', 'info', 9000);
    } finally { setEstimating(false); }
  };

  const est = clip.estimate;
  return (
    <div className="wave">
      <div className="row small" style={{ padding: '5px 12px 0', flexWrap: 'wrap' }}>
        <b>Waveform</b><span className="faint">· {clip.name}{clip.recorded ? ' · recorded take' : ''} · {clipSec.toFixed(2)} s from {clip.offset.toFixed(2)} s{k !== 1 ? ` · stretched ×${k.toFixed(3)}` : ''}</span>
        <StatusChip s={st} />
        {processing && <span className="small" style={{ color: 'var(--blue)' }} data-testid="processing">Processing audio…</span>}
        <div className="grow" />
        <span className="faint">Drag edges to trim · top squares for fades · Alt-click to split · Shift-drag selects a region</span>
      </div>
      <div className="canvaswrap" ref={wrapRef} onMouseDown={onDown} data-testid="waveform">
        {buf ? <canvas ref={cvRef} /> : <div className="empty-ed">Decoding audio…</div>}
      </div>
      <TakeLanes clip={clip} project={project} color={track.color} />
      <div className="controls">
        <div className="box">
          <h4>Audition</h4>
          <div className="row">
            <button className={playing && !auditionOriginal ? 'on' : ''} onClick={() => void audition(false)} disabled={processing} data-testid="audition">{playing && !auditionOriginal ? '■ Stop' : '▶ Adjusted'}</button>
            <button className={playing && auditionOriginal ? 'on' : ''} onClick={() => void audition(true)} title="Hear the original, unadjusted audio">{playing && auditionOriginal ? '■ Stop' : '▶ Original'}</button>
          </div>
          <div className="row">
            <button onClick={() => C.splitSelectedAt()} title="Split at the playhead (Ctrl/Cmd+E)">Split at playhead</button>
            <button onClick={() => C.duplicateSelected()}>Duplicate</button>
            <button className="danger" onClick={() => C.deleteSelected()}>Delete</button>
          </div>
        </div>
        <div className="box">
          <h4>Tempo</h4>
          <label className="row small"><input type="checkbox" data-testid="warp" checked={!!clip.warp} onChange={(e) => void C.setClipWarp(clip.id, e.target.checked)} />Match project tempo ({project.bpm} BPM)</label>
          <label className="row small">Source BPM
            <input type="number" min={30} max={300} step={0.01} value={clip.sourceBpm ?? ''} placeholder="—" style={{ width: 70 }}
              onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) void C.setClipWarp(clip.id, !!clip.warp, v); }} />
            <button onClick={() => { if (buf) void C.setClipWarp(clip.id, true, estimateLoopBpm(srcSec).bpm); }} title="Assumes the clip is a whole number of 4/4 bars">Detect</button>
          </label>
          <span className="small faint">Stretches duration, keeps pitch. The original is untouched.</span>
          <button onClick={() => void C.sliceClipToPads(clip.id)} title="Chop this clip into pads on a drum track">Chop to pads…</button>
        </div>
        <div className="box">
          <h4>Level & fades</h4>
          <Knob label="Gain" min={-24} max={12} step={0.1} value={clip.gainDb} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => update((c) => { c.gainDb = v; }, `gain-${clip.id}`)} />
          <Knob label="Fade in" min={0} max={Math.max(0.01, Math.min(10, clipSec / 2))} step={0.005} value={clip.fadeIn} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => update((c) => { c.fadeIn = v; }, `fi-${clip.id}`)} />
          <Knob label="Fade out" min={0} max={Math.max(0.01, Math.min(10, clipSec / 2))} step={0.005} value={clip.fadeOut} fmt={(v) => `${v.toFixed(2)} s`} onChange={(v) => update((c) => { c.fadeOut = v; }, `fo-${clip.id}`)} />
        </div>
        <div className="box" style={{ minWidth: 330 }}>
          <h4>Pitch & tuning</h4>
          <div className="row small">
            <label className="row"><input type="radio" checked={clip.pitchClass === 'pitched'} onChange={() => update((c) => { c.pitchClass = 'pitched'; })} />Pitched</label>
            <label className="row"><input type="radio" checked={clip.pitchClass === 'unpitched'} onChange={() => update((c) => { c.pitchClass = 'unpitched'; })} />Unpitched (claps, shakers…)</label>
          </div>
          {clip.pitchClass === 'pitched' && (
            <>
              <label className="row small">Source tuning
                <select value={clip.sourceTuning} data-testid="source-tuning" onChange={(e) => update((c) => { c.sourceTuning = e.target.value as AudioClip['sourceTuning']; if (c.sourceTuning !== '440') c.convert440 = false; })}>
                  <option value="unknown">Unknown</option><option value="432">432 Hz</option><option value="440">440 Hz</option>
                </select>
              </label>
              {clip.sourceTuning === '440' && (
                <div className="row">
                  {!clip.convert440
                    ? <button className="primary" data-testid="convert-440" onClick={() => update((c) => { c.convert440 = true; })}>Convert 440 → 432 ({fmtCents(CENTS_440_TO_432)})</button>
                    : <><span className="small">Converted {fmtCents(CENTS_440_TO_432)}, duration preserved.</span><button onClick={() => update((c) => { c.convert440 = false; })} data-testid="undo-convert">Revert to original</button></>}
                </div>
              )}
            </>
          )}
          <Knob label="Fine (¢)" min={-100} max={100} step={0.5} value={clip.manualCents} fmt={(v) => fmtCents(v)} onChange={(v) => update((c) => { c.manualCents = v; }, `cents-${clip.id}`)} />
          <span className="small faint">A fixed shift keeps bends and vibrato as performed. Total: {fmtCents(cents)}.</span>
          {clip.pitchClass === 'pitched' && (
            <div className="col" style={{ gap: 4 }}>
              <div className="row"><button onClick={() => void estimate()} disabled={estimating || !buf}>{estimating ? 'Analysing…' : 'Estimate pitch'}</button><span className="small faint">for a clean single note</span></div>
              {est && (
                <div className="small col" style={{ gap: 4 }}>
                  <span>≈ <b>{est.freqHz.toFixed(2)} Hz</b> ({noteName(est.nearestNote)}) · {fmtCents(est.centsFrom440)} from 440 grid · {fmtCents(est.centsFrom432)} from 432 grid · confidence {(est.confidence * 100).toFixed(0)}%</span>
                  <span className="dim">{est.likely ? `Suggests a ${est.likely} Hz source. Confirm or correct:` : 'Inconclusive — the material may be ambiguous. Leave unverified unless you know its source tuning.'}</span>
                  <div className="row">
                    <button onClick={() => update((c) => { c.sourceTuning = '440'; })} className={est.likely === '440' ? 'on' : ''}>It's 440 Hz</button>
                    <button onClick={() => update((c) => { c.sourceTuning = '432'; c.convert440 = false; })} className={est.likely === '432' ? 'on' : ''}>It's 432 Hz</button>
                    <button onClick={() => update((c) => { c.sourceTuning = 'unknown'; c.convert440 = false; })}>Leave unknown</button>
                  </div>
                  {clip.recorded && est.stable && Math.abs(est.centsFrom432) > 2 && (
                    <button onClick={() => update((c) => { c.manualCents = Math.round(-est.centsFrom432 * 2) / 2; })}>Centre this take on the 432 grid ({fmtCents(-est.centsFrom432)})</button>
                  )}
                </div>
              )}
              {clip.recorded && <span className="small faint">Live tuner for single notes: <a href="#" onClick={(e) => { e.preventDefault(); ui.set({ editorTab: 'tuner' }); }}>open Tuner tab</a>.</span>}
            </div>
          )}
        </div>
        {clip.pitchClass === 'pitched' && (
          <div className="box" style={{ minWidth: 300 }}>
            <h4>Region pitch</h4>
            <span className="small faint">{sel ? `Selected ${Math.min(sel.a, sel.b).toFixed(2)}–${Math.max(sel.a, sel.b).toFixed(2)} s` : 'Shift-drag on the waveform to select a phrase or note.'}</span>
            <Knob label="Cents" min={-100} max={100} step={0.5} value={regionCents} fmt={fmtCents} onChange={setRegionCents} />
            <div className="row">
              <button disabled={!sel || !regionCents} data-testid="region-apply" onClick={() => { if (!sel) return; const from = Math.min(sel.a, sel.b), to = Math.max(sel.a, sel.b); update((c) => { c.pitchRegions = [...(c.pitchRegions ?? []), { from, to, cents: regionCents }]; }); setSel(null); }}>Apply to selection</button>
            </div>
            {!!clip.pitchRegions?.length && (
              <div className="regionlist small">
                {clip.pitchRegions.map((r, i) => (
                  <div key={i} className="row">{r.from.toFixed(2)}–{r.to.toFixed(2)} s · {fmtCents(r.cents)}
                    <button className="ghost" onClick={() => update((c) => { c.pitchRegions = (c.pitchRegions ?? []).filter((_, j) => j !== i); })}>✕</button></div>
                ))}
              </div>
            )}
            <h4 style={{ marginTop: 6 }}>Note correction (monophonic)</h4>
            <span className="small faint">Off by default. Each detected note gets one constant shift toward the 432 grid, so bends and vibrato inside a note are kept.</span>
            <div className="row">
              <button disabled={analysing} data-testid="correction-analyse" onClick={async () => {
                setAnalysing(true);
                try {
                  const takes = clip.takes?.length ? clip.takes : [{ id: '', assetId: clip.assetId, offset: 0 }];
                  const byTake: Record<string, { from: number; to: number; cents: number }[]> = {};
                  let main: { from: number; to: number; cents: number }[] = [];
                  for (const t of takes) {
                    const b = await getDecoded(t.assetId);
                    const s0 = Math.max(0, clip.offset + t.offset), s1 = Math.min(b.duration, clip.offset + t.offset + srcSec);
                    const a0 = Math.floor(s0 * b.sampleRate), a1 = Math.floor(s1 * b.sampleRate);
                    const mono = new Float32Array(Math.max(0, a1 - a0));
                    for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < mono.length; i++) mono[i] += d[a0 + i] / b.numberOfChannels; }
                    const tr = await pitchTrackInWorker(mono, b.sampleRate);
                    // regions in clip-content seconds (asset seconds minus the take's offset)
                    const rg = correctionRegions(tr, b.sampleRate).map((r) => ({ ...r, from: r.from + s0 - t.offset, to: r.to + s0 - t.offset }));
                    if (t.id) byTake[t.id] = rg; else main = rg;
                  }
                  const n = main.length + Object.values(byTake).reduce((s, r) => s + r.length, 0);
                  update((c) => { c.correction = { strength: c.correction?.strength || 0.5, regions: main, byTake: clip.takes?.length ? byTake : undefined }; });
                  toast(n ? `Found ${n} notes off the 432 grid — set the strength (0 = off)` : 'No clear monophonic notes found — correction left off', n ? 'ok' : 'info', 7000);
                } catch (e) { toast((e as Error).message, 'error'); } finally { setAnalysing(false); }
              }}>{analysing ? 'Analysing…' : clip.correction ? 'Re-analyse notes' : 'Analyse notes'}</button>
              {clip.correction && <button onClick={() => update((c) => { c.correction = null; })}>Remove</button>}
            </div>
            {clip.correction && (
              <Knob label="Strength" min={0} max={1} step={0.05} value={clip.correction.strength} fmt={(v) => (v === 0 ? 'off' : `${Math.round(v * 100)}%`)}
                onChange={(v) => update((c) => { if (c.correction) c.correction.strength = v; }, `corr-${clip.id}`)} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
