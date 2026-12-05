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

export function WaveformEditor({ clip, track, project }: { clip: AudioClip; track: Track; project: Project }) {
  const [, tick] = useState(0);
  useEffect(() => onAssetsChanged(() => tick((n) => n + 1)), []);
  const [estimating, setEstimating] = useState(false);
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
        <span className="faint">Drag edges to trim · top squares for fades · Alt-click to split</span>
      </div>
      <div className="canvaswrap" ref={wrapRef} onMouseDown={onDown} data-testid="waveform">
        {buf ? <canvas ref={cvRef} /> : <div className="empty-ed">Decoding audio…</div>}
      </div>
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
      </div>
    </div>
  );
}
