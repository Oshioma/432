import type { SourceTuning } from './tuning';

export type TrackKind = 'synth' | 'sampler' | 'drums' | 'audio';

export interface SynthParams {
  preset: string;
  wave: OscillatorType;
  wave2: OscillatorType | 'none';
  detune2: number; // cents
  octave2: number; // octaves
  mix2: number; // 0..1
  sub: number; // 0..1 sine one octave below
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  cutoff: number; // Hz
  resonance: number;
  filterEnv: number; // Hz added at attack peak
  gain: number;
}

export interface SamplerParams {
  assetId: string | null;
  sampleName: string;
  rootNote: number;
  sourceTuning: SourceTuning;
  fineCents: number;
  /** the user confirmed the root note / tuning (from estimate or manually) */
  rootConfirmed: boolean;
  attack: number;
  release: number;
  gain: number;
}

export type DrumVoice = 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'shaker' | 'tom' | '808' | 'sample';

export interface DrumPad {
  id: string;
  name: string;
  voice: DrumVoice;
  /** pitched pads follow project tuning through rootNote; unpitched ones play as designed/recorded */
  pitched: boolean;
  rootNote: number;
  tuneCents: number;
  gain: number;
  decay: number; // seconds (synth voices)
  assetId: string | null;
  /** for sample pads that are pitched: what the sample's root was tuned against */
  sourceTuning: SourceTuning;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  volume: number; // linear 0..1.5
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  armed: boolean;
  synth?: SynthParams;
  sampler?: SamplerParams;
  drums?: { pads: DrumPad[] };
}

export interface MidiNote {
  id: string;
  pitch: number; // standard MIDI note number
  start: number; // beats relative to clip start
  length: number; // beats
  velocity: number; // 1..127
}

interface ClipBase {
  id: string;
  trackId: string;
  name: string;
  start: number; // beats
  length: number; // beats
}

export interface MidiClip extends ClipBase {
  type: 'midi';
  notes: MidiNote[];
}

export interface DrumClip extends ClipBase {
  type: 'drums';
  /** steps[padIndex][step] = velocity 0..1 (0 = off). One pattern = 16 sixteenth steps, repeated. */
  steps: number[][];
  /** where in the pattern playback starts (for left-trimmed clips), in beats */
  patternOffset: number;
}

export type PitchClass = 'pitched' | 'unpitched';

export interface PitchEstimate {
  freqHz: number;
  nearestNote: number;
  centsFrom432: number;
  centsFrom440: number;
  likely: '432' | '440' | null;
  confidence: number; // 0..1
  stable: boolean;
}

export interface AudioClip extends ClipBase {
  type: 'audio';
  assetId: string;
  /** seconds into the original asset where playback starts (left trim) */
  offset: number;
  gainDb: number;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  pitchClass: PitchClass;
  sourceTuning: SourceTuning;
  /** non-destructive 440 → 432 conversion applied (only meaningful when sourceTuning = 440) */
  convert440: boolean;
  /** extra manual adjustment in cents, applied with duration preserved */
  manualCents: number;
  estimate: PitchEstimate | null;
  /** true when this clip came from a microphone recording */
  recorded: boolean;
}

export type Clip = MidiClip | DrumClip | AudioClip;

export interface Project {
  id: string;
  name: string;
  bpm: number;
  beatsPerBar: number;
  /** fixed reference; stored so backups/cloud copies carry it explicitly */
  tuning: { a4: 432; temperament: '12-TET' };
  loop: { enabled: boolean; start: number; end: number };
  tracks: Track[];
  clips: Clip[];
  createdAt: number;
  updatedAt: number;
  /** schema version for backups */
  version: 1;
}

export interface AssetMeta {
  id: string; // sha-256 hex of the original bytes
  name: string;
  mime: string;
  size: number;
  duration: number;
  sampleRate: number;
  channels: number;
  createdAt: number;
}

export interface StoredAsset extends AssetMeta {
  blob: Blob;
}
