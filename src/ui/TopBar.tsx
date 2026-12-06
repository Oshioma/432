import { tuningIssues } from '../core/tuningCheck';
import React from 'react';
import { useStore } from '../lib/createStore';
import { projectStore, commit, undo, redo } from '../store/projectStore';
import { ui } from '../store/ui';
import { syncStore, STATE_LABEL, retry } from '../cloud/sync';
import { isPreviewDeploy } from '../cloud/supabase';
import * as C from '../app/controller';
import { DEMOS } from '../audio/demos';
import { FilePick, Menu, useMenu } from './common';
import { projectStatusSummary } from '../core/tuningStatus';

function Position() {
  const beat = useStore(ui, (s) => s.playhead);
  const bpb = useStore(projectStore, (s) => s.project?.beatsPerBar ?? 4);
  const bar = Math.floor(beat / bpb) + 1;
  const b = Math.floor(beat % bpb) + 1;
  const tick = Math.floor((beat % 1) * 4) + 1;
  return <div className="pos mono" title="Bar . beat . sixteenth">{bar}.{b}.{tick}</div>;
}

export function BackupPill() {
  const id = useStore(projectStore, (s) => s.project?.id);
  const st = useStore(syncStore, (s) => (id ? s.status[id] : undefined));
  const online = useStore(syncStore, (s) => s.online);
  const user = useStore(syncStore, (s) => s.user);
  const state = st?.state ?? 'local';
  const label = STATE_LABEL[state] + (state === 'queued' || (!online && user) ? ' · offline' : '');
  return (
    <span
      className={`pill ${state}`}
      data-testid="backup-status"
      title={st?.error ?? (user ? (state === 'local' ? 'Cloud backup is off for this project — open Projects to back it up' : '') : 'Sign in to back up to the cloud')}
      onClick={() => {
        if (state === 'failed' && id) void retry(id);
        else if (state === 'conflict') ui.set({ dialog: 'conflict' });
        else ui.set({ dialog: user ? 'projects' : 'account' });
      }}
    >
      <span className="d" />{label}
    </span>
  );
}

export function TopBar() {
  const project = useStore(projectStore, (s) => s.project);
  const { canUndo, canRedo } = useStore(projectStore, (s) => ({ canUndo: s.canUndo, canRedo: s.canRedo }));
  const s = useStore(ui, (x) => ({ playing: x.playing, recording: x.recording, metronome: x.metronome, typing: x.typing, exporting: x.exporting, inputLevel: x.inputLevel, octave: x.octave, countIn: x.countIn }));
  const user = useStore(syncStore, (x) => x.user);
  const fileMenu = useMenu();
  if (!project) return <div className="topbar" />;
  const summary = projectStatusSummary(project);
  const unknown = summary.reduce((n, t) => n + (t.status.tone === 'unknown' ? 1 : 0) + t.clips.filter((c) => c.status.tone === 'unknown' || c.status.tone === 'warn').length, 0);

  return (
    <div className="topbar">
      <div className="brand">
        <svg viewBox="0 0 64 64"><path d="M8 32c6-14 10-14 16 0s10 14 16 0 10-14 16 0" fill="none" stroke="#e8b04a" strokeWidth="6" strokeLinecap="round" /></svg>
        432 Studio
      </div>
      <div className="sep" />
      <button className="ghost projname" onClick={fileMenu.open} title="Project menu" data-testid="project-menu">{project.name} ▾</button>
      {fileMenu.anchor && (
        <Menu anchor={fileMenu.anchor} onClose={fileMenu.close}>
          <button onClick={() => ui.set({ dialog: 'projects' })}>Projects…</button>
          <button onClick={() => void C.newProject('empty')}>New empty project</button>
          {Object.entries(DEMOS).map(([k, d]) => <button key={k} title={d.blurb} data-testid={`demo-${k}`} onClick={() => void C.newProject('demo', undefined, k)}>Demo: {k}</button>)}
          <button onClick={() => { const n = window.prompt('Rename project', project.name); if (n?.trim()) commit((d) => { d.name = n.trim().slice(0, 120); }); }}>Rename…</button>
          <hr />
          <button onClick={() => void C.downloadBackup()}>Download project backup (.zip)</button>
          <button onClick={() => ui.set({ dialog: 'projects' })}>Restore backup…</button>
          <hr />
          <button onClick={() => ui.set({ dialog: 'help' })}>Keyboard shortcuts & help</button>
        </Menu>
      )}
      <div className="sep" />
      <div className="row transport">
        <button title="Go to start" onClick={() => C.seek(0)}>⏮</button>
        <button className={`play ${s.playing && !s.recording ? 'on' : ''}`} title="Play / pause (Space)" onClick={() => void C.togglePlay()} data-testid="play">{s.playing ? '❚❚' : '▶'}</button>
        <button title="Stop (press twice to return to start)" onClick={() => C.stopTransport()} data-testid="stop">■</button>
        <button className={`rec ${s.recording ? 'on' : ''}`} title="Record onto armed tracks (R)" onClick={() => void C.toggleRecord()} data-testid="record">●</button>
        <button className="ghost" title="Recording setup: input, count-in, monitoring, latency" onClick={() => ui.set({ dialog: 'record' })} data-testid="rec-settings">⚙</button>
        {s.recording && s.countIn != null && <span className="countin" data-testid="countin">Count-in {s.countIn}</span>}
        {s.recording && <div className="levelmeter" title="Input level"><div style={{ width: `${Math.min(100, s.inputLevel * 100)}%`, background: s.inputLevel > 0.98 ? 'var(--red)' : undefined }} /></div>}
      </div>
      <Position />
      <label className="row small dim">BPM
        <input type="number" min={30} max={300} step={1} value={project.bpm} data-testid="bpm"
          onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) commit((d) => { d.bpm = v; }, { coalesce: 'bpm' }); }} />
      </label>
      <button className={project.loop.enabled ? 'on' : ''} title="Loop on/off — drag on the top strip of the ruler to set the region" onClick={() => commit((d) => { d.loop.enabled = !d.loop.enabled; })} data-testid="loop">⟳</button>
      <button className={s.metronome ? 'on' : ''} title="Metronome click (live only, not exported)" onClick={() => C.setMetronome(!s.metronome)}>♩</button>
      <button className={s.typing ? 'on' : ''} title="Computer-keyboard piano (A–; keys, Z/X octave)" onClick={() => ui.set({ typing: !s.typing })}>⌨ {s.typing ? `C${s.octave}` : 'off'}</button>
      <div className="sep" />
      <button className="ghost" disabled={!canUndo} onClick={undo} title="Undo (Ctrl/Cmd+Z)">↶</button>
      <button className="ghost" disabled={!canRedo} onClick={redo} title="Redo (Ctrl/Cmd+Shift+Z)">↷</button>
      <FilePick accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,.mid,.midi" multiple onFiles={(f) => void C.importFiles(f)} title="Import audio or MIDI files">Import</FilePick>
      <button className="primary" disabled={s.exporting} onClick={() => { const pr = projectStore.get().project; if (pr && tuningIssues(pr).length) ui.set({ dialog: 'export' }); else void C.exportSong(); }} data-testid="export">{s.exporting ? 'Rendering…' : 'Export WAV'}</button>
      <button disabled={s.exporting} onClick={() => ui.set({ dialog: 'export' })} data-testid="export-more" title="Stems, MIDI, format options (Ctrl/⌘ ⇧ E)">Export…</button>
      <div className="grow" />
      {isPreviewDeploy && <span className="pill" title="Preview deployments never connect to production accounts or data" data-testid="preview-badge">Preview · cloud off</span>}
      <BackupPill />
      <button className="ghost" onClick={() => ui.set({ dialog: 'account' })} data-testid="account">{user ? user.email.split('@')[0] : 'Sign in'}</button>
      <span className="badge432" onClick={() => ui.set({ dialog: 'tuning' })} title="A4 = 432 Hz · 12-TET. Click for the tuning status of every track and clip." data-testid="badge432">
        <span className="dot" />A4 = 432 Hz{unknown > 0 && <span className="warn">· {unknown} unverified</span>}
      </span>
    </div>
  );
}
