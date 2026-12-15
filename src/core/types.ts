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
  /** optional LFO: a slow oscillator that moves the filter (wobble), the pitch (vibrato) or the volume (tremolo).
   * It restarts with every note. `sync` (cycles per beat, e.g. 2 = eighth notes) follows the song's tempo; without it
   * `rate` is in Hz. `depth` 0..1: filter ±3 octaves, pitch ±1 semitone, volume down to silence at the bottom. */
  lfo?: SynthLfo;
  /** optional FM (electric-piano style): a sine modulator at ratio × note frequency, index decaying to sustainIndex */
  fm?: { ratio: number; index: number; sustainIndex: number; decay: number };
  /** which sound library the track browses (Bass, Keys, Pad or Bells); set when a sound is chosen from one */
  role?: 'synthbass' | 'keys' | 'synthpad' | 'bells';
  /** a struck bell, gong or bowl, built from its own partials (modal synthesis) instead of the oscillators above */
  modes?: BellModes;
  /** a real recorded instrument: one sample per zone, each already tuned so it sounds `note` on the 432 grid.
   * A note plays the nearest zone, shifted by the semitones between them; the envelope and filter above still apply. */
  sample?: { zones: SampleZone[] };
}

/**
 * Modal synthesis: a bell is the sum of its partials, each a sine at `ratio` × the note's frequency (the note is on the
 * 432 grid; inharmonic partials are what make it a bell), with its own level and ring time (seconds to fall 60 dB).
 * `beat` (Hz) splits a partial into two a hair apart, so it swells and fades — the slow “wah” of big bells and the
 * shimmer of Balinese paired gongs. `bloom` (s) lets a partial grow after the strike, as a tam-tam's highs do.
 * `strike`: how much of the hit itself (filtered noise) you hear; `bright`: how much harder playing lifts the highs;
 * `bend`: the whole bell glides by this many cents over `time` (Chinese opera gongs rise or fall after the hit).
 */
export interface SynthLfo { target: 'filter' | 'pitch' | 'volume'; wave: OscillatorType; rate: number; sync?: number; depth: number }
/** LFO speeds that follow the tempo: cycles per beat */
export const LFO_SYNCS: [label: string, perBeat: number][] = [['1 bar', 0.25], ['1/2', 0.5], ['1/4', 1], ['1/4 T', 1.5], ['1/8', 2], ['1/8 T', 3], ['1/16', 4], ['1/16 T', 6], ['1/32', 8]];

export interface BellModes {
  partials: [ratio: number, level: number, ring: number, beat?: number, bloom?: number][];
  strike?: number;
  strikeTone?: number; // × note frequency: centre of the strike noise (default 4)
  bright?: number;
  bend?: { cents: number; time: number };
}

export interface SampleZone {
  note: number;
  assetId: string;
  /** where a built-in recording is fetched from the first time it's needed */
  file?: string;
  /** seconds; sustaining instruments loop between these while the note is held */
  loopStart?: number;
  loopEnd?: number;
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

export type DrumVoice =
  | 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'shaker' | 'tom' | '808' | 'sample'
  // acoustic kit (synthesized models)
  | 'akick' | 'asnare' | 'rim' | 'ahat' | 'ride' | 'crash'
  // hand percussion (synthesized models)
  | 'conga' | 'bongo' | 'djembe' | 'tambourine' | 'clave' | 'cowbell';

/** Synth-kick character: pitch drop start (× body pitch) and time, click level/brightness, saturation, body wave. */
/** Sound-shaping controls for the kick, 808 and snare voices (all optional; leaving them out gives the original sound). */
export interface KickShape {
  startRatio?: number; sweep?: number; click?: number; clickHz?: number; drive?: number; wave?: 'sine' | 'triangle';
  /** short mid “knock” an octave above the body, 0–1 */ knock?: number;
  /** snare: body tone level and length, noise (wires) level / filter / tone, an octave-above ring tone, a clap layer */
  body?: number; bodyDecay?: number; noise?: number; /** claps: number of bursts and their spacing (s); hats/claps: metallic layer level and pitch */ bursts?: number; spread?: number; metal?: number; metalRatio?: number; /** shaker: attack time (s) */ attack?: number; noiseHz?: number; noiseType?: 'highpass' | 'bandpass' | 'lowpass'; noiseQ?: number; ring?: number; clap?: number;
}

export type PadFxType = 'tone' | 'crush' | 'drive' | 'vinyl' | 'resonator' | 'ring' | 'space' | 'echo' | 'motion' | 'punch' | 'drop' | 'chop' | 'reverse'
  | 'swell' | 'compress' | 'octave' | 'harmony' | 'vibrato' | 'tremolo' | 'autofilter';
/** One per-drum effect: its type, the preset it started from ('' once a knob is moved) and its settings. */
/** `preset` is the preset the settings started from (their defaults); `amount` is the intensity (0..1, default 1). */
export interface PadFx { type: PadFxType; preset: string; params: Record<string, number>; on?: boolean; amount?: number }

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
  /** sample pads: play only [start, end) of the sample, in seconds of the original (slices) */
  start?: number;
  end?: number;
  /** sample pads: time-stretch the sample from the slicer's source BPM to the project BPM */
  matchTempo?: boolean;
  /** synth kick character (optional — absent = the original kick). Chosen from the pad's sound list. */
  shape?: KickShape;
  /** which sound library the pad belongs to (kept when a sample renames the pad) */
  role?: 'kick' | 'snare' | 'clap' | 'hat' | 'openhat' | 'shaker' | 'tom' | 'bass808';
  /** name of the sound picked from the pad's sound list (display only) */
  preset?: string;
  /** step-sequencer row mute / solo (solo on any row plays only the soloed rows of this kit) */
  mute?: boolean;
  solo?: boolean;
  /** per-drum effects, applied in order to every hit (Drums page › FX) */
  fx?: PadFx[];
  /** the one-click look on this drum (core/drumLooks) and the effects it had before, to put back when it's clicked off */
  look?: string;
  fxBefore?: PadFx[];
  /** stereo position of this drum, -1 (left) … 1 (right); absent = centre */
  pan?: number;
  /** choke group 1–4: a hit of any other drum in the same group cuts this one off (closed hat → open hat); 0 = none (chosen), absent = none (saved before choke groups) */
  choke?: number;
}

/** Loop slicer for pad sampling. The original audio is never modified; slices are start/end points. */
export interface Slicer {
  assetId: string;
  name: string;
  /** slice boundaries in seconds of the original, ascending, first = 0 implied */
  markers: number[];
  /** tempo of the source loop (detected or typed) for tempo matching */
  sourceBpm: number;
  /** bars in the loop (used for tempo detection) */
  bars: number;
  /** region of the original that is sliced (e.g. part of a recorded take); defaults to the whole file */
  start?: number;
  end?: number;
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
  /** your edited settings of Bass / Keys / Pad sounds you switched away from, by family:sound (core/synthEdits) */
  synthEdits?: Record<string, SynthParams>;
  sampler?: SamplerParams;
  /** kitEdits: your edited pads of kits you switched away from, by kit name (see core/kitEdits) */
  drums?: { pads: DrumPad[]; slicer?: Slicer; kit?: KitInfo; kitEdits?: Record<string, DrumPad[]> };
  /** v2: insert effects, sends and automation (see mixer / automation) */
  fx?: TrackFx;
  /** sound effects on every note / audio clip this track plays (Instrument › FX); same effects as the drum pads */
  soundFx?: PadFx[];
  automation?: AutomationLane[];
}

/** Where a drum track's sounds come from (shown in the kit panel; carried in backups and cloud copies). */
export interface KitInfo {
  name: string;
  /** 'synthesized' (built-in models), 'original' (recorded by the author) or 'licensed' (third-party, see license) */
  provenance: 'synthesized' | 'original' | 'licensed';
  author?: string;
  license?: string;
  source?: string;
  /** one of your saved kits (store/library “My kits”) */
  libraryId?: string;
}

export interface TrackFx {
  eq: { low: number; mid: number; high: number; midFreq: number }; // dB, dB, dB, Hz
  comp: { on: boolean; threshold: number; ratio: number; attack: number; release: number; makeup: number };
  sendReverb: number; // 0..1
  sendDelay: number; // 0..1
  /** the Effects tab's knobs (0 = off): drive, crush, filter (darker as it turns), resonance, chorus, width.
   *  Delay and Reverb there are sendDelay / sendReverb above. */
  macro?: MacroFx;
}
export interface MacroFx { drive: number; crush: number; filter: number; reso: number; chorus: number; width: number }

export type AutomationParam = 'volume' | 'pan' | 'sendReverb' | 'sendDelay' | 'eqLow' | 'eqHigh' | 'cutoff';
export interface AutomationPoint { beat: number; value: number }
export interface AutomationLane { id: string; param: AutomationParam; points: AutomationPoint[]; visible?: boolean }

export interface Section { id: string; name: string; start: number; length: number; color: string }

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
  /** groove: swing 0..1 applied to off-beat 16ths (MIDI / drums) */
  swing?: number;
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
  /** the pattern last loaded into this clip (a built-in id or one of yours), so the Patterns menu can show it */
  patternId?: string;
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
  /** tempo matching: stretch from sourceBpm to the project BPM (duration-changing, pitch-preserving) */
  warp?: boolean;
  sourceBpm?: number;
  /** manual cents on selected regions, in seconds of the source (asset) timeline */
  pitchRegions?: PitchRegion[];
  /** optional monophonic correction; regions computed per note, bends/vibrato kept inside a note */
  correction?: { strength: number; regions: PitchRegion[]; byTake?: Record<string, PitchRegion[]> } | null;
  /** take lanes: every take of a loop/overdub recording, kept as originals */
  takes?: Take[];
  /** comp: which take plays where, in beats relative to the clip start; uncovered parts play the active take */
  comp?: CompSegment[];
  activeTake?: string;
}

/** from/to in clip-content seconds: seconds of the source measured from the start of the (main) file; takes add their own offset */
export interface PitchRegion { from: number; to: number; cents: number }
export interface Take { id: string; assetId: string; offset: number; name: string; recordedAt: number }
export interface CompSegment { from: number; to: number; takeId: string }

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
  /** schema version; v1 projects are migrated on load (see core/migrate.ts) */
  version: 1 | 2;
  /** v2 additions (all optional so v1 projects open unchanged) */
  key?: { tonic: number; mode: 'major' | 'minor' };
  sections?: Section[];
  master?: { volume: number; reverbDecay: number; delayBeats: number; delayFeedback: number };
  recording?: { countInBars: number; monitor: boolean; manualOffsetMs: number; inputDeviceId: string | null; loopTakes: boolean; measuredLatencyMs?: number | null; /** raise quiet takes to a usable level (default on) */ autoLevel?: boolean };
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
