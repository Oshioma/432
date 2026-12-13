import { OfflineDialog } from './OfflineDialog';
import { RecordDialog } from './RecordDialog';
import { ExportDialog, MidiTuningDialog } from './ExportDialog';
import React, { useEffect, useState } from 'react';
import { useStore } from '../lib/createStore';
import { projectStore, commit } from '../store/projectStore';
import { ui, toasts, toggleFollow, toggleEditor, toggleFocus } from '../store/ui';
import { syncStore } from '../cloud/sync';
import * as C from '../app/controller';
import { TopBar, FolderIcon } from './TopBar';
import { Arrangement } from './Arrangement';
import { BottomEditor } from './BottomEditor';
import { LibraryPage } from './LibraryPage';
import { useIsPhone } from '../lib/useMedia';
import { AccountDialog, ConflictDialog, HelpDialog, ProjectsDialog, TuningDialog, SectionsDialog } from './Dialogs';

const KEYMAP: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
};

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

function useShortcuts() {
  useEffect(() => {
    const down = new Map<string, number>();
    const kd = (e: KeyboardEvent) => {
      if (isTyping(e) || ui.get().dialog) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? C.redo() : C.undo(); return; }
      if (mod && e.code === 'KeyY') { e.preventDefault(); C.redo(); return; }
      if (mod && e.code === 'KeyD') { e.preventDefault(); C.duplicateSelected(); return; }
      if (mod && e.code === 'KeyC' && !e.shiftKey) { if (ui.get().selectedClipIds.length) { e.preventDefault(); C.copySelected(); } return; }
      if (mod && e.code === 'KeyV' && !e.shiftKey) { e.preventDefault(); C.pasteClipboard(); return; }
      if (mod && e.code === 'KeyE' && e.shiftKey) { e.preventDefault(); ui.set({ dialog: 'export' }); return; }
      if (mod && e.code === 'KeyE') { e.preventDefault(); C.splitSelectedAt(); return; }
      if (mod && e.shiftKey && e.code === 'KeyS') { e.preventDefault(); const cur = projectStore.get().project; if (cur) { const n = window.prompt('Save a copy of this project as…', `${cur.name} copy`); if (n?.trim()) void C.saveProjectAs(n); } return; }
      if (mod && e.code === 'KeyS') { e.preventDefault(); void C.saveNowWithFeedback(); return; }
      if (mod) return;
      const st = ui.get();
      if (st.libraryOpen) { // the Library page: only play / stop; nothing edits the arrangement from here
        if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) void C.togglePlay(); }
        return;
      }
      const p = C.currentProject();
      if (e.code === 'Home' || (e.code === 'Enter' && !e.shiftKey)) { e.preventDefault(); C.seek(0); return; }
      if (e.code === 'End' && p) { e.preventDefault(); C.seek(C.songEnd()); return; }
      if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && p) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : p.beatsPerBar, dir = e.code === 'ArrowLeft' ? -1 : 1;
        C.seek(Math.max(0, (Math.round(st.playhead / step) + dir) * step));
        return;
      }
      if (e.code === 'Slash' && e.shiftKey) { e.preventDefault(); ui.set({ dialog: 'help' }); return; }
      // navigation (Shift, so they don't clash with musical typing): zoom to fit, follow playback on/off
      if (e.code === 'KeyZ' && e.shiftKey) { e.preventDefault(); window.dispatchEvent(new CustomEvent('432:zoom-fit')); return; }
      if (e.code === 'KeyF' && e.shiftKey) { e.preventDefault(); toggleFollow(); return; }
      if (e.code === 'KeyM' && e.shiftKey) { ui.set({ editorTab: st.editorTab === 'mixer' ? 'clip' : 'mixer' }); return; }
      if (e.code === 'KeyM') { C.setMetronome(!st.metronome); return; }
      if (e.code === 'KeyQ') { C.quantizeSelection(); return; }
      if (e.code === 'KeyL' && !st.typing && p) { commit((d) => { d.loop.enabled = !d.loop.enabled; }); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) void C.togglePlay(); return; }
      if (e.code === 'Delete' || e.code === 'Backspace') {
        e.preventDefault();
        const notes = ui.get().selectedNoteIds;
        if (notes.length) {
          const clipId = ui.get().selectedClipIds.at(-1);
          commit((d) => { const c = d.clips.find((x) => x.id === clipId); if (c?.type === 'midi') c.notes = c.notes.filter((n) => !notes.includes(n.id)); });
          ui.set({ selectedNoteIds: [] });
        } else C.deleteSelected();
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) { void C.toggleRecord(); return; }
      if (e.code === 'Escape') { if (st.focus) toggleFocus(false); else ui.set({ selectedClipIds: [], selectedNoteIds: [] }); return; }
      if (e.code === 'Backslash') { e.preventDefault(); toggleEditor(); return; }
      const s = ui.get();
      if (!s.typing) return;
      if (e.code === 'KeyZ') { ui.set({ octave: Math.max(0, s.octave - 1) }); return; }
      if (e.code === 'KeyX') { ui.set({ octave: Math.min(8, s.octave + 1) }); return; }
      if (e.code === 'KeyC') { ui.set({ typingVelocity: Math.max(0.1, s.typingVelocity - 0.1) }); return; }
      if (e.code === 'KeyV') { ui.set({ typingVelocity: Math.min(1, s.typingVelocity + 0.1) }); return; }
      if (e.code in KEYMAP && !e.repeat) {
        const note = (s.octave + 1) * 12 + KEYMAP[e.code];
        down.set(e.code, note);
        C.liveNoteOn(note);
      }
    };
    const ku = (e: KeyboardEvent) => {
      const n = down.get(e.code);
      if (n != null) { down.delete(e.code); C.liveNoteOff(n); }
    };
    const blur = () => { down.forEach((n) => C.liveNoteOff(n)); down.clear(); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); };
  }, []);
}

/** The phone tab bar: Song (arrangement), Edit (the selected clip or track), Mixer, Library. */
function PhoneTabs() {
  const s = useStore(ui, (x) => ({ lib: x.libraryOpen, view: x.mobileView, tab: x.editorTab }));
  const on = s.lib ? 'library' : s.view === 'song' ? 'song' : s.tab === 'mixer' ? 'mixer' : 'edit';
  const tabs: [string, React.ReactNode, string, () => void][] = [
    ['song', '▤', 'Song', () => ui.set({ libraryOpen: false, mobileView: 'song' })],
    ['edit', '✎', 'Edit', () => ui.set({ libraryOpen: false, mobileView: 'edit', ...(s.tab === 'mixer' ? { editorTab: 'clip' as const } : {}) })],
    ['mixer', '☰', 'Mixer', () => ui.set({ libraryOpen: false, mobileView: 'edit', editorTab: 'mixer' })],
    ['library', <FolderIcon />, 'Library', () => ui.set({ libraryOpen: true })],
  ];
  return (
    <nav className="phonetabs" data-testid="phone-tabs">
      {tabs.map(([k, icon, label, go]) => (
        <button key={k} className={on === k ? 'on' : ''} onClick={go} data-testid={`phone-tab-${k}`} aria-current={on === k ? 'page' : undefined}>
          <span className="pt-icon">{icon}</span><span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

function Resizer() {
  return (
    <div className="resizer" data-testid="editor-resizer" title="Drag to resize the editor · double-click to hide or show it (\\)"
      onDoubleClick={() => toggleEditor()} onMouseDown={(e) => {
      const y0 = e.clientY, h0 = ui.get().editorCollapsed ? 140 : ui.get().editorHeight;
      const mm = (ev: MouseEvent) => {
        if (Math.abs(ev.clientY - y0) < 3) return; // a click (or the first half of a double-click) is not a drag
        ui.set({ editorCollapsed: false, editorHeight: Math.max(140, Math.min(window.innerHeight - 220, h0 - (ev.clientY - y0))) });
      };
      const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
      window.addEventListener('mousemove', mm);
      window.addEventListener('mouseup', mu);
    }} />
  );
}

function Toasts() {
  const list = useStore(toasts, (s) => s.list);
  const busy = useStore(ui, (s) => s.busy);
  return (
    <>
      {busy && <div className="busy">{busy}</div>}
      <div className="toasts" role="status">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </>
  );
}

export function App() {
  const [error, setError] = useState<string | null>(null);
  const project = useStore(projectStore, (s) => s.project);
  const dialog = useStore(ui, (s) => s.dialog);
  const libraryOpen = useStore(ui, (s) => s.libraryOpen);
  const mobileView = useStore(ui, (s) => s.mobileView);
  const focus = useStore(ui, (s) => s.focus);
  const phone = useIsPhone();
  const pid = project?.id;
  const conflict = useStore(syncStore, (s) => (pid ? s.status[pid]?.state === 'conflict' : false));
  useShortcuts();
  useEffect(() => {
    C.boot().catch((e) => { console.error(e); setError((e as Error).message); });
    const prevent = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => { window.removeEventListener('dragover', prevent); window.removeEventListener('drop', prevent); };
  }, []);
  useEffect(() => { if (conflict) ui.set({ dialog: 'conflict' }); else if (ui.get().dialog === 'conflict') ui.set({ dialog: null }); }, [conflict]);

  if (error) return <div style={{ padding: 40 }}><h2>432 Studio couldn't start</h2><p>{error}</p><p className="dim">This app needs a modern browser with Web Audio and IndexedDB (and not a private window that blocks storage).</p></div>;
  if (!project) return <div style={{ padding: 40 }} className="dim">Loading 432 Studio…</div>;
  return (
    <div className={`app${phone ? ' phone' : ''}`}>
      <TopBar />
      {phone ? (
        // phones: one full-screen view at a time, chosen from the tab bar at the bottom
        libraryOpen ? <LibraryPage /> : mobileView === 'song' ? <Arrangement /> : <BottomEditor />
      ) : libraryOpen ? <LibraryPage /> : focus ? <BottomEditor /> : <>
        <Arrangement />
        <Resizer />
        <BottomEditor />
      </>}
      {phone && <PhoneTabs />}
      {dialog === 'tuning' && <TuningDialog />}
      {dialog === 'projects' && <ProjectsDialog />}
      {dialog === 'account' && <AccountDialog />}
      {dialog === 'conflict' && <ConflictDialog />}
      {dialog === 'help' && <HelpDialog />}
      {dialog === 'record' && <RecordDialog />}
      {dialog === 'sections' && <SectionsDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'midi-tuning' && <MidiTuningDialog />}
      {dialog === 'offline' && <OfflineDialog />}
      <Toasts />
    </div>
  );
}
