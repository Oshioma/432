import ReactDOM from 'react-dom';
import { tuningIssues, songTuning } from '../core/tuningCheck';
import React from 'react';
import { useStore } from '../lib/createStore';
import { projectStore, commit, undo, redo } from '../store/projectStore';
import { ui, toast, openProjects } from '../store/ui';
import { syncStore, STATE_LABEL, retry } from '../cloud/sync';
import { isPreviewDeploy } from '../cloud/supabase';
import * as C from '../app/controller';
import { Menu, useMenu } from './common';
import { SongsPanel } from './SongsPanel';

function Position() {
  const beat = useStore(ui, (s) => s.playhead);
  const bpb = useStore(projectStore, (s) => s.project?.beatsPerBar ?? 4);
  const bar = Math.floor(beat / bpb) + 1;
  const b = Math.floor(beat % bpb) + 1;
  const tick = Math.floor((beat % 1) * 4) + 1;
  return <div className="pos mono" title="Bar . beat . sixteenth">{bar}.{b}.{tick}</div>;
}

/** The backup pill's wording on narrower screens (the full wording is in its tooltip). */
const SHORT_LABEL: Record<string, string> = { local: 'Saved', queued: 'Saved', 'backing-up': 'Backing up', 'backed-up': 'In cloud', failed: 'Attention', conflict: 'Attention', 'other-account': 'Saved', offline: 'Offline' };
/** What each state means, in one sentence (the pill's tooltip). Technical details only appear when something needs fixing. */
const STATE_HELP: Record<string, string> = {
  local: 'Your work is saved in this browser.',
  queued: 'Saved in this browser; the cloud backup will run shortly.',
  'backing-up': 'Saved in this browser; copying the project and its audio to your cloud backup now.',
  'backed-up': 'Saved in this browser and backed up to the cloud — the project and all its audio.',
  failed: 'Saved in this browser, but the cloud backup did not finish. Click to retry.',
  conflict: 'This project was changed on two devices. Click to choose which version to keep.',
  'other-account': 'Saved in this browser (this project belongs to another account’s backup).',
  offline: 'You are offline. Everything is saved in this browser and will back up when you reconnect.',
};

export function BackupPill() {
  const id = useStore(projectStore, (s) => s.project?.id);
  const st = useStore(syncStore, (s) => (id ? s.status[id] : undefined));
  const online = useStore(syncStore, (s) => s.online);
  const user = useStore(syncStore, (s) => s.user);
  const state = st?.state ?? 'local';
  // offline only matters to someone with a backup; it never hides a problem that needs their attention
  const offline = !online && !!user && state !== 'failed' && state !== 'conflict';
  const key = offline ? 'offline' : state;
  const label = offline ? 'Offline · saved locally' : STATE_LABEL[state];
  const hint = !user ? 'Sign in to back up to the cloud.' : state === 'local' ? 'Cloud backup is off for this project — click to turn it on.' : '';
  const problem = (state === 'failed' || state === 'conflict') && st?.error ? `Details: ${st.error}` : '';
  return (
    <span
      // only shown when it needs you (backup failed, conflict, offline); otherwise the status is in Library → Projects
      className={`pill tb-ph ${state}${offline ? ' offline' : ''}${state === 'failed' || state === 'conflict' || offline ? '' : ' bp-quiet'}`}
      data-testid="backup-status" data-state={key}
      title={[label, STATE_HELP[key], hint, problem].filter(Boolean).join(' — ')}
      onClick={() => {
        if (state === 'failed' && id) void retry(id);
        else if (state === 'conflict') ui.set({ dialog: 'conflict' });
        else if (user) openProjects(); else ui.set({ dialog: 'account' });
      }}
    >
      <span className="d" /><span className="tb-label"><span className="tb-wide">{label}</span><span className="tb-narrow">{SHORT_LABEL[key]}</span></span>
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
      <button className="ghost projname" onClick={fileMenu.open} title="My songs: open another song, new, save, rename" data-testid="project-menu">{project.name} ▾</button>
      {fileMenu.anchor && <SongsPanel anchor={fileMenu.anchor} onClose={fileMenu.close} />}
      <div className="sep" />
      <div className="row transport">
        <button title="Go to start (Home)" aria-label="Go to start" onClick={() => C.seek(0)}>⏮</button>
        <button className={`play ${s.playing && !s.recording ? 'on' : ''}`} title="Play / pause (Space)" aria-label="Play or pause" onClick={() => void C.togglePlay()} data-testid="play">{s.playing ? '❚❚' : '▶'}</button>
        <button title="Stop — press twice to return to the start" aria-label="Stop" onClick={() => C.stopTransport()} data-testid="stop">■</button>
        <button className={`rec ${s.recording ? 'on' : ''}`} title="Record onto armed tracks (R) — add a Voice track to record a microphone" aria-label="Record" onClick={() => void C.toggleRecord()} data-testid="record">●</button>
        <button className="ghost tb-ph" title="Recording setup: microphone, count-in, monitoring, latency, MIDI" aria-label="Recording setup" onClick={() => ui.set({ dialog: 'record' })} data-testid="rec-settings">⚙</button>
        {s.recording && s.countIn != null && <span className="countin" data-testid="countin">Count-in {s.countIn}</span>}
        {s.recording && <div className="levelmeter" title="Input level"><div style={{ width: `${Math.min(100, s.inputLevel * 100)}%`, background: s.inputLevel > 0.98 ? 'var(--red)' : undefined }} /></div>}
      </div>
      <Position />
      <label className="row small dim tb-t2">BPM
        <input type="number" min={30} max={300} step={1} value={project.bpm} data-testid="bpm"
          onChange={(e) => { const v = parseFloat(e.target.value); if (v >= 30 && v <= 300) commit((d) => { d.bpm = v; }, { coalesce: 'bpm' }); }} />
      </label>
      <button className={`tb-t2 ${project.loop.enabled ? 'on' : ''}`} title="Loop on/off (L) — drag on the top strip of the ruler to set the region" aria-label="Loop" aria-pressed={project.loop.enabled} onClick={() => commit((d) => { d.loop.enabled = !d.loop.enabled; })} data-testid="loop"><LoopIcon /></button>
      <button className={`tb-t2 ${s.metronome ? 'on' : ''}`} title="Metronome click (M) — heard while playing and recording, never exported" aria-label="Metronome" aria-pressed={s.metronome} onClick={() => C.setMetronome(!s.metronome)}>♩</button>
      <button className={`tb-t2 ${s.typing ? 'on' : ''}`} title="Play notes with your computer keyboard: A W S E D F T G Y H U J K O L P ; · Z / X octave · C / V velocity" aria-pressed={s.typing} onClick={() => ui.set({ typing: !s.typing })}>⌨ {s.typing ? `C${s.octave}` : 'off'}</button>
      <div className="sep tb-t1" />
      <button className="ghost tb-t1" disabled={!canUndo} onClick={undo} title="Undo (Ctrl/Cmd+Z)">↶</button>
      <button className="ghost tb-t1" disabled={!canRedo} onClick={redo} title="Redo (Ctrl/Cmd+Shift+Z)">↷</button>
      <button className="primary tb-ph" disabled={s.exporting} onClick={() => { const pr = projectStore.get().project; if (pr && tuningIssues(pr).length) ui.set({ dialog: 'export' }); else void C.exportSong(); }} title={s.exporting ? 'Rendering the WAV…' : 'Export WAV — the finished song as a WAV file (stems, MIDI and formats: the ▾ next to it, or Ctrl/⌘ ⇧ E)'} aria-label="Export WAV" data-testid="export"><DownloadIcon spinning={s.exporting} /></button>
      <button className="tb-t1" disabled={s.exporting} onClick={() => ui.set({ dialog: 'export' })} data-testid="export-more" title="More export options: stems, MIDI, format (Ctrl/⌘ ⇧ E)" aria-label="More export options"><span className="tb-wide">Export…</span><span className="tb-narrow">▾</span></button>
      <div className="grow" />
      {isPreviewDeploy && <span className="pill" title="Preview deployments never connect to production accounts or data" data-testid="preview-badge">Preview · cloud off</span>}
      <SpeakerControl />
      <BackupPill />
      <button className={`tb-ph ${s.libraryOpen ? 'on' : ''}`} onClick={() => ui.set({ libraryOpen: !s.libraryOpen })} data-testid="library-open" aria-pressed={s.libraryOpen}
        title="Library: your projects, saved kits, drum patterns and sounds" aria-label="Library"><FolderIcon /><span className="tb-label"> Library</span></button>
      <button className="ghost tb-t1" onClick={() => ui.set({ dialog: 'help' })} data-testid="help-open" title="Shortcuts & help (?)" aria-label="Shortcuts and help"><HelpIcon /></button>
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

/** Download arrow (Export WAV); pulses while the song renders. */
function DownloadIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg className={`dlicon ${spinning ? 'busy' : ''}`} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

/** Speaker (listening volume): waves for the level, a cross when muted. */
export function SpeakerIcon({ level }: { level: 'muted' | 'low' | 'mid' | 'high' }) {
  return (
    <svg className="speakericon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fillOpacity=".18" />
      {level === 'muted' ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <>
        <path d="M15.2 9.6a3.4 3.4 0 0 1 0 4.8" />
        {level !== 'low' && <path d="M17.6 7.3a6.6 6.6 0 0 1 0 9.4" />}
        {level === 'high' && <path d="M20 5a9.9 9.9 0 0 1 0 14" />}
      </>}
    </svg>
  );
}

/** Help: a question mark in a circle. */
export function HelpIcon() {
  return (
    <svg className="helpicon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 0 1 4.9.7c0 1.7-2.5 2.2-2.5 3.7" />
      <circle cx="12" cy="17" r=".6" fill="currentColor" />
    </svg>
  );
}

/** Folder (Library). */
export function FolderIcon() {
  return (
    <svg className="foldericon" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />
    </svg>
  );
}

/**
 * Listening volume and mute: how loud the app plays on this device. Not the song's master fader (Mixer), so the mix
 * and exports never change. Click to mute (🔇 while muted); hover — or tap, on a touch screen — for the slider.
 * The slider floats over the page (the top bar clips anything that hangs below it).
 */
function SpeakerControl() {
  const { vol, muted, smooth } = useStore(ui, (x) => ({ vol: x.listenVolume, muted: x.listenMuted, smooth: x.smoothPlayback }));
  const [pos, setPos] = React.useState<{ top: number; right: number } | null>(null);
  const ref = React.useRef<HTMLSpanElement>(null);
  const pop = React.useRef<HTMLSpanElement>(null);
  const timer = React.useRef<number>(0);
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const show = () => {
    window.clearTimeout(timer.current);
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, right: Math.max(4, window.innerWidth - r.right) });
  };
  const hideSoon = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setPos(null), 250); };
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  React.useEffect(() => {
    if (!pos) return;
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !pop.current?.contains(t)) setPos(null); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [!!pos]);
  const level = muted || vol === 0 ? 'muted' : vol < 0.34 ? 'low' : vol < 0.67 ? 'mid' : 'high';
  return (
    <span ref={ref} className={`speaker tb-ph ${pos ? 'open' : ''} ${muted ? 'muted' : ''}`} data-testid="speaker"
      onMouseEnter={touch ? undefined : show} onMouseLeave={touch ? undefined : hideSoon}>
      <button className={`ghost ${muted ? 'on' : ''}`} data-testid="listen-mute" aria-pressed={muted} aria-label={muted ? 'Unmute' : 'Mute'}
        data-level={level}
        onClick={() => { if (touch && !pos) show(); else C.setListening({ muted: !muted }); }}><SpeakerIcon level={level} /></button>
      {pos && ReactDOM.createPortal(
        <span ref={pop} className="speaker-pop" role="group" aria-label="Listening volume" style={{ top: pos.top, right: pos.right }}
          onMouseEnter={touch ? undefined : show} onMouseLeave={touch ? undefined : hideSoon}>
          <button className={`ghost ${muted ? 'on' : ''}`} onClick={() => C.setListening({ muted: !muted })} data-testid="listen-pop-mute">{muted ? 'Unmute' : 'Mute'}</button>
          <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : vol} data-testid="listen-volume" aria-label="Listening volume"
            onChange={(e) => C.setListening({ volume: parseFloat(e.target.value) })} />
          <span className="mono small" data-testid="listen-pct">{muted ? 'muted' : `${Math.round(vol * 100)}%`}</span>
          <span className="faint small speaker-note">Only how loud it plays here — the mix and exports don't change.</span>
          <label className="speaker-smooth small" title="Crackles or gaps when the computer is busy (lots of tabs or tracks)? A bigger sound buffer fixes it; live keys play about 20 ms later. Applies after a reload.">
            <input type="checkbox" checked={smooth} onChange={(e) => void C.setSmoothPlayback(e.target.checked)} data-testid="smooth-playback" /> Smoother playback <span className="faint">(if it crackles)</span>
          </label>
          <button className="ghost speaker-restart" onClick={() => void C.restartAudio()} data-testid="restart-audio"
            title="Gone quiet while playing? This restarts the sound like a refresh would, without losing your place">↻ Restart audio</button>
        </span>,
        document.body,
      )}
    </span>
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
  const listen = useStore(ui, (x) => ({ vol: x.listenVolume, muted: x.listenMuted }));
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
          <button onClick={() => commit((d) => { d.loop.enabled = !d.loop.enabled; })} data-testid="more-loop"><LoopIcon /> Loop<span className="menu-state">{project.loop.enabled ? 'on' : 'off'}</span></button>
          <button onClick={() => C.setListening({ muted: !listen.muted })} data-testid="more-mute"><SpeakerIcon level={listen.muted ? 'muted' : 'high'} /> Sound<span className="menu-state">{listen.muted ? 'muted' : `${Math.round(listen.vol * 100)}%`}</span></button>
          <div className="menu-row" onClick={(e) => e.stopPropagation()}>
            <label className="row small dim">Volume
              <input type="range" min={0} max={1} step={0.01} value={listen.muted ? 0 : listen.vol} data-testid="more-volume" style={{ width: 120 }}
                onChange={(e) => C.setListening({ volume: parseFloat(e.target.value) })} />
            </label>
          </div>
          <button onClick={() => void C.setSmoothPlayback(!ui.get().smoothPlayback)} data-testid="more-smooth">Smoother playback<span className="menu-state">{ui.get().smoothPlayback ? 'on' : 'off'}</span></button>
          <button onClick={() => void C.restartAudio()} data-testid="more-restart-audio">↻ Restart audio<span className="menu-state">if it goes quiet</span></button>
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
          <button onClick={() => ui.set({ dialog: 'offline' })} data-testid="more-offline">Work offline…</button>
          <button onClick={() => ui.set({ dialog: 'help' })}>Keyboard shortcuts…<span className="menu-state">?</span></button>
          <hr />
          <button onClick={() => ui.set({ dialog: 'tuning' })} data-testid="more-tuning">{song.state === 'ok' ? '✓ Whole song at A4 = 432 Hz' : song.state === 'check' ? `A4 = 432 Hz · ${song.issues.length} to check` : 'A4 = 432 Hz tuning'}</button>
          <button onClick={openProjects} data-testid="more-projects">Projects · {STATE_LABEL[state]}</button>
          <button onClick={() => ui.set({ dialog: 'account' })} data-testid="more-account">{user ? `Account · ${user.email.split('@')[0]}` : 'Sign in'}</button>
        </Menu>
      )}
    </>
  );
}

/** The classic loop / repeat sign: two arrows chasing each other round a rounded box. */
function LoopIcon() {
  return (
    <svg className="loopicon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-testid="loop-icon">
      <path d="M17 2.5l3 3-3 3" />
      <path d="M4 11.5v-2a4 4 0 0 1 4-4h12" />
      <path d="M7 21.5l-3-3 3-3" />
      <path d="M20 12.5v2a4 4 0 0 1-4 4H4" />
    </svg>
  );
}
