import { createStore } from '../lib/createStore';

export type EditorTab = 'clip' | 'instrument' | 'tuner';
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
  dialog: null | 'projects' | 'tuning' | 'account' | 'conflict' | 'help';
  exporting: boolean;
  busy: string | null;
  editorHeight: number;
  auditionOriginal: boolean;
  inputLevel: number;
  midiStatus: string;
}
export const ui = createStore<UIState>({
  selectedTrackId: null, selectedClipIds: [], selectedNoteIds: [], editorTab: 'clip', playing: false, recording: false, playhead: 0,
  pxPerBeat: 30, snap: 0.25, typing: true, octave: 4, typingVelocity: 0.8, metronome: false, dialog: null,
  exporting: false, busy: null, editorHeight: Math.round(Math.min(420, Math.max(300, (typeof window !== 'undefined' ? window.innerHeight : 900) * 0.43))), auditionOriginal: false, inputLevel: 0, midiStatus: 'MIDI: checking…',
});

export interface Toast { id: number; kind: 'info' | 'error' | 'ok'; text: string }
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let tid = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 5000) {
  const id = ++tid;
  toasts.set((s) => ({ list: [...s.list, { id, kind, text }] }));
  setTimeout(() => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) })), ms);
}
