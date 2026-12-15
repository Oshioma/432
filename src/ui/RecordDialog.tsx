import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/createStore';
import { projectStore } from '../store/projectStore';
import { ui } from '../store/ui';
import { getEngine } from '../audio/engine';
import { getMicStream, level, listInputs, MicError } from '../audio/recorder';
import * as C from '../app/controller';
import { Dialog } from './common';

/** Recording setup: input, count-in, metronome, monitoring, loop takes and latency compensation. */
export function RecordDialog() {
  const p = useStore(projectStore, (s) => s.project)!;
  const metronome = useStore(ui, (s) => s.metronome);
  const midiStatus = useStore(ui, (s) => s.midiStatus);
  const rs = C.recordingSettings();
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [lvl, setLvl] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const testRef = useRef<{ stream: MediaStream; raf: number; src: MediaStreamAudioSourceNode } | null>(null);
  const e = getEngine();
  const reported = (e.outputLatency() * 1000);

  const refresh = async () => setInputs(await listInputs());
  useEffect(() => {
    void refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => { navigator.mediaDevices?.removeEventListener?.('devicechange', refresh); stopTest(); };
  }, []);

  const stopTest = () => {
    const t = testRef.current;
    if (!t) return;
    cancelAnimationFrame(t.raf); t.src.disconnect(); t.stream.getTracks().forEach((x) => x.stop());
    testRef.current = null; setLvl(null);
  };
  const testInput = async () => {
    if (testRef.current) { stopTest(); return; }
    setErr(null);
    try {
      await e.resume();
      const stream = await getMicStream(rs.inputDeviceId ?? undefined);
      await refresh(); // labels become visible after permission
      const src = e.ctx.createMediaStreamSource(stream);
      const an = e.ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const loop = () => { setLvl(level(an, buf)); if (testRef.current) testRef.current.raf = requestAnimationFrame(loop); };
      testRef.current = { stream, src, raf: requestAnimationFrame(loop) };
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { setErr('The input disconnected.'); stopTest(); });
    } catch (x) { setErr(x instanceof MicError ? x.message : (x as Error).message); }
  };

  return (
    <Dialog title="Recording setup" onClose={() => { stopTest(); ui.set({ dialog: null }); }}>
      <div className="col" style={{ gap: 10 }}>
        <span className="small dim" data-testid="rec-midi-status">{midiStatus}</span>
        <label className="row small">Input
          <select value={rs.inputDeviceId ?? ''} data-testid="rec-input" onChange={(ev) => C.setRecordingSettings((r) => { r.inputDeviceId = ev.target.value || null; })}>
            <option value="">Default input</option>
            {inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Input ${i + 1} (allow access to see its name)`}</option>)}
          </select>
          <button onClick={() => void testInput()} data-testid="rec-test">{testRef.current ? 'Stop test' : 'Test input'}</button>
        </label>
        {lvl != null && <div className="levelmeter wide" title="Input level"><div style={{ width: `${Math.min(100, lvl * 100)}%`, background: lvl > 0.98 ? 'var(--red)' : undefined }} /></div>}
        {err && <div className="small" style={{ color: 'var(--red)' }}>{err}</div>}
        <span className="small faint">Arm a track with ● in the track list. Audio tracks record the input; instrument tracks record MIDI / computer keys.</span>
        <div className="row small" style={{ flexWrap: 'wrap', gap: 14 }}>
          <label className="row">Count-in
            <select value={rs.countInBars} data-testid="rec-countin" onChange={(ev) => C.setRecordingSettings((r) => { r.countInBars = parseInt(ev.target.value); })}>
              <option value={0}>Off</option><option value={1}>1 bar</option><option value={2}>2 bars</option>
            </select>
          </label>
          <label className="row"><input type="checkbox" checked={metronome} onChange={(ev) => C.setMetronome(ev.target.checked)} />Metronome</label>
          <label className="row" title="Hear the input through the armed track (use headphones to avoid feedback)"><input type="checkbox" data-testid="rec-monitor" checked={rs.monitor} onChange={(ev) => C.setRecordingSettings((r) => { r.monitor = ev.target.checked; })} />Input monitoring</label>
          <label className="row" title="With the loop on, each pass becomes a separate take lane"><input type="checkbox" checked={rs.loopTakes} onChange={(ev) => C.setRecordingSettings((r) => { r.loopTakes = ev.target.checked; })} />Loop recording → takes</label>
          <label className="row" title="Quiet recordings are raised so their loudest moment sits just under full level (up to +24 dB). Never turned down."><input type="checkbox" data-testid="rec-autolevel" checked={rs.autoLevel !== false} onChange={(ev) => C.setRecordingSettings((r) => { r.autoLevel = ev.target.checked; })} />Auto-level takes</label>
        </div>
        {rs.monitor && <span className="small" style={{ color: 'var(--amber, #e8b04a)' }}>Monitoring is on — use headphones, or the speakers will feed back into the microphone.</span>}
        <div className="box">
          <h4>Latency compensation</h4>
          <span className="small dim">Takes are moved earlier by the time sound takes to leave the speakers and come back through the input.</span>
          <div className="small mono">Reported by the browser: {reported.toFixed(1)} ms output{rs.measuredLatencyMs != null ? <> · <b>measured round trip: {rs.measuredLatencyMs.toFixed(1)} ms</b> (in use)</> : ' (in use)'}</div>
          <div className="row small">
            <button disabled={measuring} data-testid="rec-measure" onClick={async () => { setMeasuring(true); stopTest(); try { await C.runLatencyTest(); } finally { setMeasuring(false); } }}>{measuring ? 'Listening for clicks…' : 'Measure latency'}</button>
            {rs.measuredLatencyMs != null && <button onClick={() => C.setRecordingSettings((r) => { r.measuredLatencyMs = null; })}>Use reported value</button>}
            <span className="faint">Turn speakers up near the mic, or connect output → input with a cable.</span>
          </div>
          <label className="row small">Manual offset
            <input type="number" step={0.5} value={rs.manualOffsetMs} style={{ width: 80 }} data-testid="rec-offset" onChange={(ev) => { const v = parseFloat(ev.target.value); if (!Number.isNaN(v) && Math.abs(v) <= 1000) C.setRecordingSettings((r) => { r.manualOffsetMs = v; }); }} />ms
            <span className="faint">positive = takes land earlier</span>
          </label>
        </div>
        <div className="small faint">Project tempo {p.bpm} BPM · loop {p.loop.enabled ? 'on' : 'off'}.</div>
      </div>
    </Dialog>
  );
}
