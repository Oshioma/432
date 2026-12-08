import { tuningIssues, songTuning } from '../core/tuningCheck';
import React from 'react';
import { useStore } from '../lib/createStore';
import { projectStore, commit, undo, redo } from '../store/projectStore';
import { ui, toast } from '../store/ui';
import { syncStore, STATE_LABEL, retry } from '../cloud/sync';
import { isPreviewDeploy } from '../cloud/supabase';
import * as C from '../app/controller';
import { DEMOS } from '../audio/demos';
import { FilePick, Menu, useMenu } from './common';

function Position() {
  const beat = useStore(ui, (s) => s.playhead);
  const bpb = useStore(projectStore, (s) => s.project?.beatsPerBar ?? 4);
  const bar = Math.floor(beat / bpb) + 1;
  const b = Math.floor(beat % bpb) + 1;
  const tick = Math.floor((beat % 1) * 4) + 1;
  return <div className="pos mono" title="Bar . beat . sixteenth">{bar}.{b}.{tick}</div>;
}

/** The backup pill's wording on narrower screens (the full wording is in its tooltip). */
const SHORT_LABEL: Record<string, string> = { local: 'Saved', queued: 'Saved', 'backing-up': 'Backing up', 'backed-up': 'Backed up', failed: 'Retry backup', conflict: 'Choose copy', 'other-account': 'Saved' };

export function BackupPill() {
  const id = useStore(projectStore, (s) => s.project?.id);
  const st = useStore(syncStore, (s) => (id ? s.status[id] : undefined));
  const online = useStore(syncStore, (s) => s.online);
  const user = useStore(syncStore, (s) => s.user);
  const state = st?.state ?? 'local';
  const label = STATE_LABEL[state] + (state === 'queued' || (!online && user) ? ' · offline' : '');
  return (
    <span
      className={`pill tb-ph ${state}`}
      data-testid="backup-status"
      title={[label, st?.error ?? (user ? (state === 'local' ? 'Cloud backup is off for this project — open Projects to back it up' : '') : 'Sign in to back up to the cloud')].filter(Boolean).join(' — ')}
      onClick={() => {
        if (state === 'failed' && id) void retry(id);
        else if (state === 'conflict') ui.set({ dialog: 'conflict' });
        else ui.set({ dialog: user ? 'projects' : 'account' });
      }}
    >
      <span className="d" /><span className="tb-label"><span className="tb-wide">{label}</span><span className="tb-narrow">{SHORT_LABEL[state]}</span></span>
    </span>
  );
}

export function TopBar() {
  const project = useStore(projectStore, (s) => s.project);
  const { canUndo, canRedo } = useStore(projectStore, (s) => ({ canUndo: s.canUndo, canRedo: s.canRedo }));
  const s = useStore(ui, (x) => ({ playing: x.playing, recording: x.recording, metronome: x.metronome, typing: x.typing, exporting: x.exporting, inputLevel: x.inputLevel, octave: x.octave, countIn: x.countIn, libraryOpen: x.libraryOpen }));
  const user = useStore(syncStore, (x) => x.user);
  const fileMenu = useMenu();
  const song = project ? songTuning(project) : { state: 'empty' as const, issues: [] };
  // pop up a confirmation when an edit turns the whole song green (not when switching to another song)
  const prevSong = React.useRef<{ id: string; state: string } | null>(null);
  React.useEffect(() => {
    const prev = prevSong.current;
    if (project && prev && prev.id === project.id && prev.state === 'check' && song.state === 'ok') toast('✓ Whole song at A4 = 432 Hz', 'ok', 4000);
    prevSong.current = project ? { id: project.id, state: song.state } : null;
  }, [project?.id, song.state]);
  if (!project) return <div className="topbar" />;

  return (
    <div className="topbar">
      <div className="brand">
        <svg viewBox="0 0 64 64"><path d="M8 32c6-14 10-14 16 0s10 14 16 0 10-14 16 0" fill="none" stroke="#e8b04a" strokeWidth="6" strokeLinecap="round" /></svg>
        <span className="tb-wide">432 Studio</span>
      </div>
      <div className="sep" />
      <button className="ghost projname" onClick={fileMenu.open} title="Project menu" data-testid="project-menu">{project.name} ▾</button>
      {fileMenu.anchor && (
        <Menu anchor={fileMenu.anchor} onClose={fileMenu.close}>
          <button onClick={() => ui.set({ dialog: 'projects' })}>Projects…</button>
          <button onClick={() => void C.newProject('empty')}>New empty project</button>
          {Object.entries(DEMOS).map(([k, d]) => <button key={k} title={d.blurb} data-testid={`demo-${k}`} onClick={() => void C.newProject('demo', undefined, k)}>Demo: {k}</button>)}
          <button data-testid="save-now" onClick={() => void C.saveNowWithFeedback()}>Save<span className="faint small" style={{ marginLeft: 'auto', paddingLeft: 16 }}>Ctrl+S</span></button>
          <button data-testid="save-as" onClick={() => { const n = window.prompt('Save a copy of this project as…', `${project.name} copy`); if (n?.trim()) void C.saveProjectAs(n); }}>Save As…<span className="faint small" style={{ marginLeft: 'auto', paddingLeft: 16 }}>Ctrl+⇧+S</span></button>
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
        <button className="ghost tb-ph" title="Recording setup: input, count-in, monitoring, latency" onClick={() => ui.set({ dialog: 'record' })} data-testid="rec-settings">⚙</button>
        {s.recording && s.countIn != null && <span className="countin" data-testid="countin">Count-in {s.countIn}</span>}
        {s.recording && <div className="levelmeter" title="Input level"><div style={{ width: `${Math.min(100, s.inputLevel * 100)}%`, background: s.inputLevel > 0.98 ? 'var(--red)' : undefined }} /></div>}
      </div>
      <Position />
      <label className="row small dim tb-t2">BPM
        <input type="number" min={30} max={300} step={1} value={project.bpm} data-testid="bpm"
          onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) commit((d) => { d.bpm = v; }, { coalesce: 'bpm' }); }} />
      </label>
      <button className={`tb-t2 ${project.loop.enabled ? 'on' : ''}`} title="Loop on/off — drag on the top strip of the ruler to set the region" onClick={() => commit((d) => { d.loop.enabled = !d.loop.enabled; })} data-testid="loop">⟳</button>
      <button className={`tb-t2 ${s.metronome ? 'on' : ''}`} title="Metronome click (live only, not exported)" onClick={() => C.setMetronome(!s.metronome)}>♩</button>
      <button className={`tb-t2 ${s.typing ? 'on' : ''}`} title="Computer-keyboard piano (A–; keys, Z/X octave)" onClick={() => ui.set({ typing: !s.typing })}>⌨ {s.typing ? `C${s.octave}` : 'off'}</button>
      <div className="sep tb-t1" />
      <button className="ghost tb-t1" disabled={!canUndo} onClick={undo} title="Undo (Ctrl/Cmd+Z)">↶</button>
      <button className="ghost tb-t1" disabled={!canRedo} onClick={redo} title="Redo (Ctrl/Cmd+Shift+Z)">↷</button>
      <FilePick accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,.mid,.midi" multiple onFiles={(f) => void C.importFiles(f)} title="Import audio or MIDI files" className="tb-t1">Import</FilePick>
      <button className="primary tb-ph" disabled={s.exporting} onClick={() => { const pr = projectStore.get().project; if (pr && tuningIssues(pr).length) ui.set({ dialog: 'export' }); else void C.exportSong(); }} data-testid="export">{s.exporting ? 'Rendering…' : 'Export WAV'}</button>
      <button className="tb-t1" disabled={s.exporting} onClick={() => ui.set({ dialog: 'export' })} data-testid="export-more" title="More export options: stems, MIDI, format (Ctrl/⌘ ⇧ E)" aria-label="More export options"><span className="tb-wide">Export…</span><span className="tb-narrow">▾</span></button>
      <div className="grow" />
      {isPreviewDeploy && <span className="pill" title="Preview deployments never connect to production accounts or data" data-testid="preview-badge">Preview · cloud off</span>}
      <BackupPill />
      <button className={`tb-ph ${s.libraryOpen ? 'on' : ''}`} onClick={() => ui.set({ libraryOpen: !s.libraryOpen })} data-testid="library-open" aria-pressed={s.libraryOpen}
        title="Library: your saved kits, drum patterns and sounds, for any project">▦<span className="tb-label"> Library</span></button>
      <button className="ghost tb-ph" onClick={() => ui.set({ dialog: 'account' })} data-testid="account">{user ? user.email.split('@')[0] : 'Sign in'}</button>
      <span className={`badge432 tb-ph ${song.state}`} onClick={() => ui.set({ dialog: 'tuning' })} data-testid="badge432" data-state={song.state}
        title={song.state === 'ok'
          ? 'Whole song at A4 = 432 Hz: every sound with a musical note is set to play on the 432 grid (built-in instruments, drums on their 432 notes, audio marked 432 or converted from 440). Unpitched sounds need no tuning. Audio is judged by its label, not measured. Click for details.'
          : song.state === 'check'
          ? `A4 = 432 Hz is the project tuning, but ${song.issues.length} sound${song.issues.length > 1 ? 's are' : ' is'} not confirmed at 432: ${song.issues.slice(0, 6).map((i) => i.name).join(', ')}${song.issues.length > 6 ? '…' : ''}. Click to check them.`
          : 'A4 = 432 Hz · 12-TET project tuning. Nothing with a musical note in the song yet. Click for the tuning view.'}>
        {song.state === 'ok' ? <span className="tick">✓</span> : <span className="dot" />}<span className="tb-wide">A4 = </span>432<span className="tb-label"> Hz</span>
        {song.state === 'ok' && <span className="okt tb-wide">· whole song</span>}
        {song.state === 'check' && <span className="warn">· {song.issues.length} to check</span>}
      </span>
      <MoreMenu />
    </div>
  );
}

/**
 * The ⋯ menu: on tablets and phones the top bar hides its less-used buttons; everything it hides is here.
 * (Shown below 1280 px wide; on phones it also holds export, backup, account and the 432 check.)
 */
function MoreMenu() {
  const project = useStore(projectStore, (x) => x.project);
  const { canUndo, canRedo } = useStore(projectStore, (x) => ({ canUndo: x.canUndo, canRedo: x.canRedo }));
  const s = useStore(ui, (x) => ({ metronome: x.metronome, typing: x.typing, octave: x.octave, exporting: x.exporting }));
  const user = useStore(syncStore, (x) => x.user);
  const id = project?.id;
  const st = useStore(syncStore, (x) => (id ? x.status[id] : undefined));
  const menu = useMenu();
  const file = React.useRef<HTMLInputElement>(null);
  if (!project) return null;
  const song = songTuning(project);
  const state = st?.state ?? 'local';
  const exportNow = () => { if (tuningIssues(project).length) ui.set({ dialog: 'export' }); else void C.exportSong(); };
  return (
    <>
      <button className="ghost tb-more" onClick={menu.open} title="More" aria-label="More" data-testid="topbar-more">⋯</button>
      <input ref={file} type="file" multiple hidden accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff,.mid,.midi"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void C.importFiles(f); }} />
      {menu.anchor && (
        <Menu anchor={menu.anchor} onClose={menu.close}>
          <div className="menu-row" onClick={(e) => e.stopPropagation()}>
            <label className="row small dim">BPM
              <input type="number" min={30} max={300} step={1} value={project.bpm} data-testid="more-bpm"
                onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) commit((d) => { d.bpm = v; }, { coalesce: 'bpm' }); }} />
            </label>
          </div>
          <button onClick={() => commit((d) => { d.loop.enabled = !d.loop.enabled; })} data-testid="more-loop">⟳ Loop<span className="menu-state">{project.loop.enabled ? 'on' : 'off'}</span></button>
          <button onClick={() => C.setMetronome(!s.metronome)}>♩ Metronome<span className="menu-state">{s.metronome ? 'on' : 'off'}</span></button>
          <button className="tb-desk-only" onClick={() => ui.set({ typing: !s.typing })}>⌨ Computer keyboard<span className="menu-state">{s.typing ? `C${s.octave}` : 'off'}</span></button>
          <hr />
          <button disabled={!canUndo} onClick={undo} data-testid="more-undo">↶ Undo</button>
          <button disabled={!canRedo} onClick={redo}>↷ Redo</button>
          <hr />
          <button onClick={() => file.current?.click()} data-testid="more-import">Import audio or MIDI…</button>
          <button disabled={s.exporting} onClick={exportNow} data-testid="more-export">{s.exporting ? 'Rendering…' : 'Export WAV'}</button>
          <button disabled={s.exporting} onClick={() => ui.set({ dialog: 'export' })}>Export options…</button>
          <button onClick={() => ui.set({ dialog: 'record' })}>Recording setup…</button>
          <hr />
          <button onClick={() => ui.set({ dialog: 'tuning' })} data-testid="more-tuning">{song.state === 'ok' ? '✓ Whole song at A4 = 432 Hz' : song.state === 'check' ? `A4 = 432 Hz · ${song.issues.length} to check` : 'A4 = 432 Hz tuning'}</button>
          <button onClick={() => ui.set({ dialog: user ? 'projects' : 'account' })}>{STATE_LABEL[state]}</button>
          <button onClick={() => ui.set({ dialog: 'account' })} data-testid="more-account">{user ? `Account · ${user.email.split('@')[0]}` : 'Sign in'}</button>
        </Menu>
      )}
    </>
  );
}
