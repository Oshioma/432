import * as C from '../app/controller';
import React from 'react';
import { useStore } from '../lib/createStore';
import { projectStore } from '../store/projectStore';
import { ui, toggleEditor, toggleFocus } from '../store/ui';
import { PianoRoll } from './PianoRoll';
import { DrumsPage } from './StepSequencer';
import { WaveformEditor } from './WaveformEditor';
import { InstrumentPanel } from './InstrumentPanel';
import { TunerPanel } from './TunerPanel';
import { Mixer } from './Mixer';
import { EffectsPanel } from './EffectsPanel';

export function BottomEditor() {
  const project = useStore(projectStore, (s) => s.project);
  const s = useStore(ui, (x) => ({ tab: x.editorTab, ids: x.selectedClipIds, track: x.selectedTrackId, h: x.editorHeight, collapsed: x.editorCollapsed, focus: x.focus }));
  if (!project) return <div className="editor" />;
  const clip = s.ids.length ? project.clips.find((c) => c.id === s.ids[s.ids.length - 1]) : undefined;
  const track = project.tracks.find((t) => t.id === (clip?.trackId ?? s.track));
  const tab = s.tab;
  // a drum track has one page (kit, pattern, sounds, settings) instead of a clip tab and an instrument tab
  const drums = track?.kind === 'drums' ? track : null;
  let body: React.ReactNode;
  if (tab === 'tuner') body = <TunerPanel />;
  else if (tab === 'effects') body = track ? <EffectsPanel t={track} key={track.id} /> : <div className="empty-ed">Select a track</div>;
  else if (tab === 'mixer') body = <Mixer />;
  else if (drums) body = <DrumsPage track={drums} clip={clip?.type === 'drums' ? clip : undefined} key={drums.id} />;
  else if (tab === 'instrument') body = track ? <InstrumentPanel t={track} key={track.id} /> : <div className="empty-ed">Select a track</div>;
  else if (clip && track) {
    body = clip.type === 'midi' ? <PianoRoll clip={clip} track={track} key={clip.id} />
      : clip.type === 'audio' ? <WaveformEditor clip={clip} track={track} project={project} key={clip.id} /> : null;
  } else body = (
    <div className="empty-ed">
      <b>Click a clip to edit it here.</b><br />
      Double-click a track's lane to start a new clip · drop audio or MIDI files onto the timeline · <b>+ Add track</b> for a new instrument, drums or a voice.
    </div>
  );
  // collapse / restore with any tab: clicking a tab always brings the editor back
  const tabTo = (t: typeof tab) => ui.set({ editorTab: t, editorCollapsed: false });
  return (
    <div className={`editor${s.collapsed ? ' collapsed' : ''}${s.focus ? ' focus' : ''}`} style={s.focus ? undefined : { height: s.collapsed ? undefined : s.h }} data-testid="editor" data-collapsed={s.collapsed || undefined}>
      <div className="editor-tabs">
        {drums ? (
          <button className={`tab ${tab === 'clip' || tab === 'instrument' ? 'on' : ''}`} data-testid="tab-drums" onClick={() => tabTo('clip')}>{drums.name === 'Drums' ? 'Drums' : `Drums · ${drums.name}`}</button>
        ) : (
          <>
            <button className={`tab ${tab === 'clip' ? 'on' : ''}`} onClick={() => tabTo('clip')}>
              {clip ? (clip.type === 'midi' ? 'Piano roll' : 'Waveform') : 'Clip'}
            </button>
            <button className={`tab ${tab === 'instrument' ? 'on' : ''}`} onClick={() => tabTo('instrument')}>Instrument{track ? ` · ${track.name}` : ''}</button>
          </>
        )}
        <button className={`tab ${tab === 'effects' ? 'on' : ''}`} data-testid="tab-effects" title="Eight knobs of effects for this track" onClick={() => tabTo('effects')}>Effects</button>
        <button className={`tab ${tab === 'mixer' ? 'on' : ''}`} data-testid="tab-mixer" title="All tracks side by side (⇧M)" onClick={() => tabTo('mixer')}>Mixer</button>
        <button className={`tab ${tab === 'tuner' ? 'on' : ''}`} title="Tune an instrument or voice to 432" onClick={() => tabTo('tuner')}>Tuner</button>
        <div className="grow" />
        <MidiStatus />
        <button className={`ghost ed-btn ${s.focus ? 'on' : ''}`} data-testid="editor-focus" onClick={() => toggleFocus()} aria-pressed={s.focus}
          title={s.focus ? 'Leave Focus and put the timeline back (Esc)' : 'Focus: give this editor the whole screen (Esc to leave)'}>{s.focus ? '⤡ Leave focus' : '⤢ Focus'}</button>
        <button className="ghost ed-btn" data-testid="editor-collapse" onClick={() => toggleEditor()} aria-expanded={!s.collapsed}
          title={s.collapsed ? 'Show the editor (\\ · or double-click the divider)' : 'Hide the editor for more timeline (\\ · or double-click the divider)'}>{s.collapsed ? '▴' : '▾'}</button>
      </div>
      {!s.collapsed && <div className="editor-body">{body}</div>}
    </div>
  );
}

/** Shown only when a MIDI controller is connected; otherwise nothing (the details are in Recording setup). */
function MidiStatus() {
  const m = useStore(ui, (x) => x.midiStatus);
  const connected = /^MIDI: (?!not supported|no controller|unavailable|checking)/.test(m);
  const oct = useStore(ui, (x) => x.midiOctave), last = useStore(ui, (x) => x.midiLast);
  if (!connected) return null;
  return (
    <span className="pill small row midipill" data-testid="midi-status" title={`${m}${last ? ` · last: ${last}` : ''}`}>
      <span className="midiname">🎹 {m.slice(6)}</span>
      <span className="row midioct" title="MIDI octave: shifts every note from your keyboard on melodic tracks (drum pads stay on their keys). Use this if the keyboard's own octave buttons don't change the pitch.">
        <button className="ghost" data-testid="midi-oct-down" disabled={oct <= -4} onClick={() => C.setMidiOctave(oct - 1)}>−</button>
        <span className="mono" data-testid="midi-oct">Oct {oct > 0 ? `+${oct}` : oct}</span>
        <button className="ghost" data-testid="midi-oct-up" disabled={oct >= 4} onClick={() => C.setMidiOctave(oct + 1)}>+</button>
      </span>
      {last && <span className="faint midilast" data-testid="midi-last">{last}</span>}
    </span>
  );
}
