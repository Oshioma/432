import React, { useEffect, useRef, useState } from 'react';
import { getEngine } from '../audio/engine';
import { getMicStream, MicError } from '../audio/recorder';
import { yin } from '../dsp/pitchDetect';
import { analyseFrequency, noteName } from '../core/tuning';
import { fmtCents } from './common';

/** Live single-note tuner against A4 = 432 Hz. */
export function TunerPanel() {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reading, setReading] = useState<{ f: number; note: number; c432: number; c440: number; clarity: number } | null>(null);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  const start = async () => {
    setErr(null);
    try {
      const e = getEngine();
      await e.resume();
      const stream = await getMicStream();
      const src = e.ctx.createMediaStreamSource(stream);
      const an = e.ctx.createAnalyser();
      an.fftSize = 4096;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      let raf = 0, last = 0;
      const loop = (t: number) => {
        raf = requestAnimationFrame(loop);
        if (t - last < 60) return;
        last = t;
        an.getFloatTimeDomainData(buf);
        const r = yin(buf, e.ctx.sampleRate, 50, 1500);
        if (r.freq > 0 && r.clarity > 0.88 && r.rms > 0.01) {
          const a = analyseFrequency(r.freq);
          setReading({ f: r.freq, note: a.nearestNote, c432: a.centsFrom432, c440: a.centsFrom440, clarity: r.clarity });
        }
      };
      raf = requestAnimationFrame(loop);
      stop.current = () => { cancelAnimationFrame(raf); src.disconnect(); stream.getTracks().forEach((x) => x.stop()); setOn(false); };
      setOn(true);
    } catch (e) {
      setErr(e instanceof MicError ? e.message : (e as Error).message);
    }
  };

  const c = reading?.c432 ?? 0;
  const inTune = reading && Math.abs(c) < 5;
  return (
    <div className="tuner">
      <div className="row"><b>Live tuner</b><span className="faint small">reference A4 = 432 Hz · for single notes (voice, guitar string, bass…)</span></div>
      <div className="note" style={{ color: inTune ? 'var(--green)' : undefined }}>{reading ? noteName(reading.note) : '—'}</div>
      <div className="meter">
        <div className="center" />
        <div className="needle" style={{ left: `calc(${50 + Math.max(-50, Math.min(50, c))}% - 2px)`, background: inTune ? 'var(--green)' : undefined }} />
      </div>
      <div className="mono small dim">
        {reading ? `${reading.f.toFixed(2)} Hz · ${fmtCents(reading.c432)} vs 432 grid · (${fmtCents(reading.c440)} vs 440 grid)` : on ? 'Play or sing a single sustained note…' : 'Microphone off'}
      </div>
      {err && <div className="toast error">{err}</div>}
      {!on ? <button className="primary" onClick={() => void start()} data-testid="tuner-start">Start tuner</button> : <button onClick={() => stop.current()}>Stop tuner</button>}
    </div>
  );
}
