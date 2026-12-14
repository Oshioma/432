import { createStore } from '../lib/createStore';

export type EditorTab = 'clip' | 'instrument' | 'effects' | 'tuner' | 'mixer';
export interface UIState {
  selectedTrackId: string | null;
  selectedClipIds: string[];
  selectedNoteIds: string[];
  editorTab: EditorTab;
  playing: boolean;
  recording: boolean;
  playhead: number; // beats
  pxPerBeat: number;
  snap: number; // beats
  typing: boolean;
  octave: number;
  typingVelocity: number;
  metronome: boolean;
  dialog: null | 'projects' | 'tuning' | 'account' | 'conflict' | 'help' | 'record' | 'export' | 'midi-tuning' | 'sections' | 'offline';
  exporting: boolean;
  busy: string | null;
  editorHeight: number;
  auditionOriginal: boolean;
  inputLevel: number;
  midiStatus: string;
  /** shifts every note from a MIDI keyboard by this many octaves (−4…4) on melodic tracks */
  midiOctave: number;
  /** listening volume 0…1 (remembered on this device) and mute (this visit only): the top-bar speaker */
  listenVolume: number;
  listenMuted: boolean;
  /** “Smoother playback” (bigger output buffer; applies after a reload) */
  smoothPlayback: boolean;
  /** the last message the MIDI keyboard sent, in words (for checking what a button does) */
  midiLast: string;
  /** beats left in a recording count-in (null when not counting in) */
  countIn: number | null;
  /** editor lane: which automation lane is open per track */
  showAutomation: Record<string, boolean>;
  /** Drums page: the selected drum (row), whether its Adjust settings are open, the loop slicer open (null = open when a loop is loaded) */
  drumPad: number;
  drumAdjust: boolean;
  /** Drums page: the chosen drum's FX panel open */
  drumFx: boolean;
  drumSlicer: boolean | null;
  /** Instrument tab: the track's FX panel open; the FX panel's tab (all, or one kind) */
  trackFx: boolean;
  fxTab: 'all' | 'shape' | 'grit' | 'pitch' | 'movement' | 'space';
  /** the Library page (your kits, patterns and sounds) is open in place of the arrangement */
  libraryOpen: boolean;
  /** asks the Library to show this section when it opens (then cleared) */
  librarySection: null | 'all' | 'projects' | 'kits' | 'patterns' | 'sounds';
  /** phones: which full-screen view is showing (the Library is libraryOpen; the Mixer is the editor on its Mixer tab) */
  mobileView: 'song' | 'edit';
  /** the timeline during playback: turns a page when the playhead reaches the edge, scrolls smoothly under it, or stays put */
  follow: FollowMode;
  /** the bottom editor tucked away (only its tab bar shows); remembered on this device with its height */
  editorCollapsed: boolean;
  /** Focus: the editor fills the workspace (the arrangement is hidden, nothing else changes); Esc or the button leaves */
  focus: boolean;
}
export type FollowMode = 'page' | 'smooth' | 'off';
const savedListen = (): number => { try { const v = parseFloat(localStorage.getItem('432.listenVolume') ?? '1'); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch { return 1; } };
const savedMidiOctave = (): number => { try { const v = parseInt(localStorage.getItem('432.midiOctave') ?? '0'); return Number.isFinite(v) ? Math.max(-4, Math.min(4, v)) : 0; } catch { return 0; } };
const savedFollow = (): FollowMode => { try { const v = localStorage.getItem('432.follow'); return v === 'smooth' || v === 'off' ? v : 'page'; } catch { return 'page'; } };
/** Set how the timeline follows playback (remembered on this device); Shift+F flips between off and the last way it followed. */
export function setFollow(f: FollowMode) {
  ui.set({ follow: f });
  try { localStorage.setItem('432.follow', f); if (f !== 'off') localStorage.setItem('432.followOn', f); } catch { /* private mode */ }
}
export function toggleFollow() {
  let on: FollowMode = 'page';
  try { on = localStorage.getItem('432.followOn') === 'smooth' ? 'smooth' : 'page'; } catch { /* */ }
  setFollow(ui.get().follow === 'off' ? on : 'off');
  toast(ui.get().follow === 'off' ? 'Follow off — the timeline stays put while playing (Shift+F)' : `Follow on — ${ui.get().follow === 'smooth' ? 'scrolls smoothly' : 'turns the page'} with the playhead (Shift+F)`, 'info', 2500);
}
/** Workspace layout remembered on this device: the editor's height and whether it is collapsed. */
const LAYOUT_KEY = '432.layout';
function savedLayout(): { editorHeight?: number; editorCollapsed?: boolean } {
  try { const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
const defaultEditorHeight = () => Math.round(Math.min(420, Math.max(300, (typeof window !== 'undefined' ? window.innerHeight : 900) * 0.43)));
const layout = savedLayout();
export const ui = createStore<UIState>({
  selectedTrackId: null, selectedClipIds: [], selectedNoteIds: [], editorTab: 'clip', playing: false, recording: false, playhead: 0,
  pxPerBeat: 30, snap: 0.25, typing: true, octave: 4, typingVelocity: 0.8, metronome: false, dialog: null,
  exporting: false, busy: null, editorHeight: typeof layout.editorHeight === 'number' && layout.editorHeight >= 140 ? layout.editorHeight : defaultEditorHeight(), auditionOriginal: false, inputLevel: 0, midiStatus: 'MIDI: checking…', midiOctave: savedMidiOctave(), listenVolume: savedListen(), listenMuted: false, smoothPlayback: (() => { try { return localStorage.getItem('432.smoothPlayback') === '1'; } catch { return false; } })(), midiLast: '', countIn: null, showAutomation: {},
  drumPad: 0, drumAdjust: false, drumFx: false, drumSlicer: null, trackFx: false, fxTab: 'all', libraryOpen: false, librarySection: null, mobileView: 'song',
  follow: savedFollow(), editorCollapsed: layout.editorCollapsed === true, focus: false,
});
// remember the layout whenever it changes (cheap: two fields, only written when they differ)
let lastLayout = '';
ui.subscribe(() => {
  const st = ui.get();
  const v = JSON.stringify({ editorHeight: Math.round(st.editorHeight), editorCollapsed: st.editorCollapsed });
  if (v === lastLayout) return;
  lastLayout = v;
  try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* private mode */ }
});
/** Collapse or restore the bottom editor (the backslash key, the ▾ button, or double-click the divider). Leaving it collapsed also leaves Focus. */
export function toggleEditor(open?: boolean) {
  const collapsed = open === undefined ? !ui.get().editorCollapsed : !open;
  ui.set({ editorCollapsed: collapsed, ...(collapsed ? { focus: false } : {}) });
}
/** Focus mode: the editor takes the whole workspace; toggling again (or Esc) puts the previous layout back. */
export function toggleFocus(on?: boolean) {
  const f = on ?? !ui.get().focus;
  ui.set({ focus: f, ...(f ? { editorCollapsed: false } : {}) });
}

export interface Toast { id: number; kind: 'info' | 'error' | 'ok'; text: string }
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let tid = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 5000) {
  const id = ++tid;
  toasts.set((s) => ({ list: [...s.list, { id, kind, text }] }));
  setTimeout(() => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) })), ms);
}

/** Your projects live in the Library (Projects section). */
export function openProjects() { ui.set({ libraryOpen: true, librarySection: 'projects', dialog: null }); }
