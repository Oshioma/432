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
  dialog: null | 'projects' | 'tuning' | 'account' | 'conflict' | 'help' | 'record' | 'export' | 'midi-tuning' | 'sections';
  exporting: boolean;
  busy: string | null;
  editorHeight: number;
  auditionOriginal: boolean;
  inputLevel: number;
  midiStatus: string;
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
  /** phones: which full-screen view is showing (the Library is libraryOpen; the Mixer is the editor on its Mixer tab) */
  mobileView: 'song' | 'edit';
  /** the timeline during playback: turns a page when the playhead reaches the edge, scrolls smoothly under it, or stays put */
  follow: FollowMode;
}
export type FollowMode = 'page' | 'smooth' | 'off';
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
export const ui = createStore<UIState>({
  selectedTrackId: null, selectedClipIds: [], selectedNoteIds: [], editorTab: 'clip', playing: false, recording: false, playhead: 0,
  pxPerBeat: 30, snap: 0.25, typing: true, octave: 4, typingVelocity: 0.8, metronome: false, dialog: null,
  exporting: false, busy: null, editorHeight: Math.round(Math.min(420, Math.max(300, (typeof window !== 'undefined' ? window.innerHeight : 900) * 0.43))), auditionOriginal: false, inputLevel: 0, midiStatus: 'MIDI: checking…', countIn: null, showAutomation: {},
  drumPad: 0, drumAdjust: false, drumFx: false, drumSlicer: null, trackFx: false, fxTab: 'all', libraryOpen: false, mobileView: 'song',
  follow: savedFollow(),
});

export interface Toast { id: number; kind: 'info' | 'error' | 'ok'; text: string }
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let tid = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 5000) {
  const id = ++tid;
  toasts.set((s) => ({ list: [...s.list, { id, kind, text }] }));
  setTimeout(() => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) })), ms);
}
