import React from 'react';
import { useStore } from '../lib/createStore';
import { projectStore } from '../store/projectStore';
import { ui } from '../store/ui';
import { PianoRoll } from './PianoRoll';
import { DrumsPage } from './StepSequencer';
import { WaveformEditor } from './WaveformEditor';
import { InstrumentPanel } from './InstrumentPanel';
import { TunerPanel } from './TunerPanel';
import { Mixer } from './Mixer';
import { EffectsPanel } from './EffectsPanel';

export function BottomEditor() {
  const project = useStore(projectStore, (s) => s.project);
  const s = useStore(ui, (x) => ({ tab: x.editorTab, ids: x.selectedClipIds, track: x.selectedTrackId, h: x.editorHeight }));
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
      Select a clip to edit it here — piano roll for MIDI, the Drums page for drums, waveform for audio.<br />
      Double-click an instrument lane to create a clip · drop audio/MIDI files onto the timeline · arm an audio track and press ● to record.
    </div>
  );
  return (
    <div className="editor" style={{ height: s.h }} data-testid="editor">
      <div className="editor-tabs">
        {drums ? (
          <button className={`tab ${tab === 'clip' || tab === 'instrument' ? 'on' : ''}`} data-testid="tab-drums" onClick={() => ui.set({ editorTab: 'clip' })}>{drums.name === 'Drums' ? 'Drums' : `Drums · ${drums.name}`}</button>
        ) : (
          <>
            <button className={`tab ${tab === 'clip' ? 'on' : ''}`} onClick={() => ui.set({ editorTab: 'clip' })}>
              {clip ? (clip.type === 'midi' ? 'Piano roll' : 'Waveform') : 'Clip'}
            </button>
            <button className={`tab ${tab === 'instrument' ? 'on' : ''}`} onClick={() => ui.set({ editorTab: 'instrument' })}>Instrument{track ? ` · ${track.name}` : ''}</button>
          </>
        )}
        <button className={`tab ${tab === 'effects' ? 'on' : ''}`} data-testid="tab-effects" title="Eight knobs of effects for this track" onClick={() => ui.set({ editorTab: 'effects' })}>Effects</button>
        <button className={`tab ${tab === 'mixer' ? 'on' : ''}`} data-testid="tab-mixer" onClick={() => ui.set({ editorTab: 'mixer' })}>Mixer</button>
        <button className={`tab ${tab === 'tuner' ? 'on' : ''}`} onClick={() => ui.set({ editorTab: 'tuner' })}>Tuner</button>
        <div className="grow" />
        <MidiStatus />
      </div>
      <div className="editor-body">{body}</div>
    </div>
  );
}

function MidiStatus() {
  const m = useStore(ui, (x) => x.midiStatus);
  return <span className="small faint">{m}</span>;
}
