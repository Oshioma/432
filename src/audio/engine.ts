import { ensurePadFxWorklet, resetSharedFx } from './padFx';
import { REVERSED, activeFx, reverseKey, splitAtReverse } from '../core/padFx';
import { prepareReverse, trackNoteVoice } from './render';
import { noteReverseKey, noteReverseLen, renderNoteReverse, soundFxVoice } from './soundFx';
import { collectEvents, TransportClock } from '../core/schedule';
import { secPerBeat } from '../core/project';
import type { SynthParams, DrumPad, Project, Track } from '../core/types';
import { referencedAssets } from '../store/db';
import { setDecodeContext } from './assets';
import { click, drumHit, samplerVoice, synthVoice, zoneFor, type Voice } from './instruments';
import { ensureSynthAudio } from './recordedLoader';
import { bufferFor, missingAudio, prepareAudio, scheduleEvent } from './render';
import { applyMixer, cancelAutomation, createMixGraph, peak, scheduleAutomation, type MixGraph, type Mixer } from './mixer';
import { padSpec } from '../core/audioSpec';
import { SYNTH_PRESETS } from '../core/project';
const REFERENCE_SINE = { ...SYNTH_PRESETS['Pure Sine'], attack: 0.02, release: 0.3, gain: 0.35 };

/** seconds scheduled ahead: enough to ride out a busy page; grows (up to MAX) after a stall, then eases back */
const LOOKAHEAD = 0.2;
const MAX_LOOKAHEAD = 0.6;
const TICK_MS = 25;
/** “Smoother playback”: a bigger output buffer (fewer crackles when the computer is busy, live keys ~20 ms later) */
export const SMOOTH_KEY = '432.smoothPlayback';
export function smoothPlayback() { try { return localStorage.getItem(SMOOTH_KEY) === '1'; } catch { return false; } }

/**
 * The scheduler's clock: a timer in a worker, which the browser doesn't slow down when the tab is in the
 * background (a page timer can drop to once a second there). Falls back to a page timer.
 */
function startTicker(fn: () => void): () => void {
  try {
    const src = `let t=null;onmessage=(e)=>{if(e.data==='start'){clearInterval(t);t=setInterval(()=>postMessage(0),${TICK_MS});}else{clearInterval(t);t=null;}};`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = fn;
    w.postMessage('start');
    return () => { w.postMessage('stop'); w.terminate(); };
  } catch {
    const id = window.setInterval(fn, TICK_MS);
    return () => clearInterval(id);
  }
}

export type EngineListener = (e: { playing: boolean; beat: number }) => void;

/** Real-time engine: Web Audio lookahead scheduler over the pure event collector. */
export class AudioEngine {
  /**
   * A drum-pad sound being auditioned from the pad's sound list (single click). Live playback and pad hits use it;
   * the project — and so saving, undo and every export — is untouched until it is confirmed (double click).
   */
  padPreview: { trackId: string; index: number; pad: DrumPad } | null = null;
  /** A synth sound being auditioned from a Bass / Keys / Pad track's sound list: same rules as padPreview. */
  synthPreview: { trackId: string; synth: SynthParams } | null = null;
  private withPreview(t: Track): Track {
    const sv = this.synthPreview;
    if (sv && sv.trackId === t.id && t.synth) return { ...t, synth: sv.synth };
    const pv = this.padPreview;
    if (!pv || pv.trackId !== t.id || !t.drums) return t;
    const pads = t.drums.pads.slice(); pads[pv.index] = pv.pad;
    return { ...t, drums: { ...t.drums, pads } };
  }

  ctx: AudioContext;
  master: GainNode;
  analyser: AnalyserNode;
  /** listening volume / mute (top-bar speaker): after the meters, never in exports or the song */
  listen: GainNode;
  graph: MixGraph;
  mixer: Mixer;
  /** sticky clip indicator: set when the master (before the limiter) goes over 0 dBFS; cleared by the user */
  clipped = false;
  private automationRefs: unknown[] = [];
  private project!: Project;
  private voices = new Set<Voice>();
  private live = new Map<string, Voice>();
  private liveGen = new Map<string, number>();
  private buffers = new Map<string, AudioBuffer>();
  private durations: Record<string, number> = {};
  clock = new TransportClock(120);
  playing = false;
  private nextBeat = 0;
  private stopTicker: (() => void) | null = null;
  /** current lookahead (s) and when the last tick ran (ms): a late tick means the page stalled */
  lookahead = LOOKAHEAD;
  private lastTick = 0;
  /** ticks that came late this visit (for the diagnostics readout) */
  stalls = 0;
  private startBeat = 0;
  metronome = false;
  /** while recording with a count-in: clicks play before this beat even with the metronome off */
  countInUntil: number | null = null;
  /** recording ignores the loop so takes land linearly on the timeline */
  ignoreLoop = false;
  private listeners = new Set<EngineListener>();
  private raf = 0;
  /** when set, audio clips play their original (unadjusted) audio — used for A/B audition */
  auditionOriginal = false;
  private soloClipId: string | null = null;
  /** audition one take of a comp clip: { clipId: takeId } */
  takeOverride: Record<string, string> | null = null;
  private stopAt: number | null = null;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: smoothPlayback() ? 'balanced' : 'interactive' });
    setDecodeContext(this.ctx);
    void ensurePadFxWorklet(this.ctx);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.listen = this.ctx.createGain();
    this.analyser.connect(this.listen).connect(this.ctx.destination);
    this.graph = createMixGraph(this.ctx, this.analyser, null, true);
    this.master = this.graph.master;
    this.mixer = this.graph.channels;
    // the system can suspend the context (another app taking the device): carry on playing when it lets go
    this.ctx.addEventListener('statechange', () => {
      if (this.playing && !this.healing && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {});
    });
    window.setInterval(() => this.watch(), 400);
  }

  // ---- self-repair: a node in the mix that gets stuck (bad value in a filter, compressor or limiter) silences
  // everything after it until the page reloads. While playing, compare what goes into the master with what comes out.
  private stuck = 0;
  private healing = false;
  private healTimes: number[] = [];
  private healListeners = new Set<(why: 'stuck' | 'manual', auto: boolean) => void>();
  private bufPre: Float32Array<ArrayBuffer> | null = null;
  private bufPost: Float32Array<ArrayBuffer> | null = null;
  /** times the mix was rebuilt (automatically or by Restart audio) this visit */
  heals = 0;
  onHeal(fn: (why: 'stuck' | 'manual', auto: boolean) => void) { this.healListeners.add(fn); return () => this.healListeners.delete(fn); }
  private watch() {
    const pre = this.graph.preMeter;
    if (!this.playing || this.healing || this.ctx.state !== 'running' || !pre) { this.stuck = 0; return; }
    const a = (this.bufPre ??= new Float32Array(pre.fftSize)); pre.getFloatTimeDomainData(a);
    const b = (this.bufPost ??= new Float32Array(this.analyser.fftSize)); this.analyser.getFloatTimeDomainData(b);
    let preMax = 0, postMax = 0, bad = false;
    for (let i = 0; i < a.length; i++) { const v = a[i]; if (!Number.isFinite(v)) { bad = true; break; } const x = v < 0 ? -v : v; if (x > preMax) preMax = x; }
    for (let i = 0; i < b.length && !bad; i++) { const v = b[i]; if (!Number.isFinite(v)) { bad = true; break; } const x = v < 0 ? -v : v; if (x > postMax) postMax = x; }
    // sound going into the master but nothing coming out of it (or a broken value anywhere) = a stuck node
    if (bad || (preMax > 0.02 && postMax < 1e-5)) this.stuck++; else this.stuck = 0;
    if (this.stuck >= 2) {
      this.stuck = 0;
      const now = performance.now();
      this.healTimes = this.healTimes.filter((t) => now - t < 30000);
      if (this.healTimes.length >= 3) return; // something keeps breaking it: don't loop; Restart audio still works
      this.healTimes.push(now);
      void this.restartAudio('stuck');
    }
  }

  /**
   * Rebuild the mix (master, effects, every track channel) and, when asked by the user, reopen the output device —
   * what a page refresh would do, without losing the place: playback carries on from the same beat.
   */
  async restartAudio(why: 'stuck' | 'manual' = 'manual') {
    if (this.healing) return;
    this.healing = true;
    try {
      const wasPlaying = this.playing, beat = this.currentBeat();
      if (wasPlaying) this.halt();
      this.allNotesOff();
      resetSharedFx(this.ctx);
      const old = this.graph;
      try { old.out.disconnect(); } catch { /* already gone */ }
      try { old.master.disconnect(); } catch { /* already gone */ }
      this.graph = createMixGraph(this.ctx, this.analyser, null, true);
      this.master = this.graph.master;
      this.mixer = this.graph.channels;
      if (why === 'manual') {
        // reopen the speakers / interface (Chrome: switch the output off and back on), then wake the context
        const c = this.ctx as AudioContext & { setSinkId?: (id: string | { type: 'none' }) => Promise<void>; sinkId?: unknown };
        try { if (c.setSinkId) { const prev = typeof c.sinkId === 'string' ? c.sinkId : ''; await c.setSinkId({ type: 'none' }); await c.setSinkId(prev); } } catch { /* not supported */ }
        try { await this.ctx.suspend(); await this.ctx.resume(); } catch { /* resume() below */ }
      }
      if (this.project) applyMixer(this.graph, this.project, false, wasPlaying ? null : this.startBeat);
      this.heals++;
      this.healing = false;
      if (wasPlaying) await this.play(beat); else this.emit();
      this.healListeners.forEach((f) => f(why, why === 'stuck'));
    } finally { this.healing = false; }
  }

  /** Listening level (0…1) and mute: how loud the app plays here; the mix, meters and exports are unchanged. */
  setListening(volume: number, muted: boolean) {
    const v = muted ? 0 : Math.max(0, Math.min(1, volume)) ** 2; // squared: the slider feels even to the ear
    const t = this.ctx.currentTime;
    this.listen.gain.cancelScheduledValues(t);
    this.listen.gain.setTargetAtTime(v, t, 0.015);
  }

  /** Peak levels for the meters: every channel (post-fader) and the master before the limiter. */
  meterLevels(): { tracks: Record<string, number>; master: number; reduction: number; clipped: boolean } {
    const tracks: Record<string, number> = {};
    for (const [id, ch] of this.mixer) tracks[id] = peak(ch.meter);
    const master = peak(this.graph.preMeter);
    if (master > 1) this.clipped = true;
    return { tracks, master, reduction: this.graph.limiter.reduction, clipped: this.clipped };
  }
  resetClip() { this.clipped = false; }

  private looping(p: Project) {
    const loop = p.loop;
    return loop.enabled && !this.ignoreLoop && loop.end > loop.start && !this.soloClipId;
  }
  /** (Re)write automation ramps from `beat` on: at play, loop jumps, and when lanes or tempo change mid-play. */
  private automate(beat: number, t0?: number) {
    const p = this.project;
    const end = this.looping(p) && beat < p.loop.end ? p.loop.end : this.stopAt ?? Infinity;
    scheduleAutomation(this.graph, p, beat, end, (b) => this.clock.timeOf(b), t0);
  }

  on(fn: EngineListener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { const b = this.currentBeat(); this.listeners.forEach((f) => f({ playing: this.playing, beat: b })); }

  async resume() { if (this.ctx.state !== 'running') await this.ctx.resume(); }

  setProject(p: Project) {
    const prev = this.project;
    this.project = p;
    // a Reverse added or changed while playing: render its reversed hit in the background (forward until ready)
    if (this.playing) void prepareReverse(p, this.buffers, this.ctx.sampleRate).catch(() => {});
    // new audio while playing (a recorded kit or sound chosen, a sample dropped on a pad, a pitch change that needs
    // a new render): load it in the background so it joins in within a moment, without stopping playback
    if (this.playing && missingAudio(p, this.buffers, this.auditionOriginal)) this.prepareSoon();
    if (prev && this.playing && prev.bpm !== p.bpm) {
      // re-anchor the transport at the current position with the new tempo
      const now = this.ctx.currentTime;
      this.clock.bpm = prev.bpm;
      const b = this.clock.beatAt(now);
      this.clock.bpm = p.bpm;
      this.clock.reset(now, b);
    }
    this.clock.bpm = p.bpm;
    const refs = p.tracks.map((t) => t.automation);
    const lanesChanged = refs.length !== this.automationRefs.length || refs.some((r, i) => r !== this.automationRefs[i]);
    this.automationRefs = refs;
    if (this.playing && (lanesChanged || prev?.bpm !== p.bpm || prev?.loop !== p.loop)) {
      const now = this.ctx.currentTime;
      cancelAutomation(this.graph, now);
      applyMixer(this.graph, p, true, null);
      this.automate(this.clock.beatAt(now), now);
    } else applyMixer(this.graph, p, true, this.playing ? null : this.startBeat);
  }

  currentBeat(): number {
    if (!this.playing) return this.startBeat;
    return Math.max(0, this.clock.beatAt(this.ctx.currentTime));
  }
  /** unclamped transport position (negative during a count-in from bar 1) */
  rawBeat(): number { return this.playing ? this.clock.beatAt(this.ctx.currentTime) : this.startBeat; }

  setPosition(beat: number) {
    this.startBeat = Math.max(0, beat);
    if (this.playing) { void this.play(this.startBeat); return; }
    if (this.project) applyMixer(this.graph, this.project, true, this.startBeat);
    this.emit();
  }

  private prepQueue: Promise<void> = Promise.resolve();
  private prepPending = false;
  /** One background prepare at a time, always for the newest project (several changes in a row → one more pass). */
  private prepareSoon() {
    if (this.prepPending) return;
    this.prepPending = true;
    this.prepQueue = this.prepQueue.then(async () => {
      this.prepPending = false;
      try { await this.prepare(); } catch { /* the hit stays silent; the next play reports a missing file */ }
    });
  }

  /** Make sure every original and processed buffer the project needs is decoded/rendered. */
  async prepare(p: Project = this.project) {
    // include the sound being previewed (a recorded pad sound isn't in the project until it's kept)
    const q = this.padPreview || this.synthPreview ? { ...p, tracks: p.tracks.map((t) => this.withPreview(t)) } : p;
    // built-in recorded instruments are fetched the first time a project needs them
    await Promise.all(q.tracks.map((t) => (t.synth?.sample ? ensureSynthAudio(t.synth) : null)));
    const r = await prepareAudio(q, this.auditionOriginal, this.ctx.sampleRate);
    this.buffers = r.buffers;
    this.durations = r.durations;
  }

  async play(fromBeat = this.startBeat, opts: { soloClipId?: string; until?: number } = {}) {
    await this.resume();
    if (this.playing) this.halt();
    await this.prepare();
    this.soloClipId = opts.soloClipId ?? null;
    this.startBeat = Math.max(0, fromBeat);
    const t0 = this.ctx.currentTime + 0.06;
    this.clock.bpm = this.project.bpm;
    this.clock.reset(t0, fromBeat);
    this.nextBeat = fromBeat;
    this.playing = true;
    this.stopAt = opts.until ?? null;
    cancelAutomation(this.graph, 0);
    applyMixer(this.graph, this.project, false, null);
    this.automate(fromBeat);
    this.scheduleRange(fromBeat, fromBeat, true);
    this.lastTick = performance.now();
    this.stopTicker = startTicker(() => this.tick());
    const loop = () => { this.emit(); if (this.playing) this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
    this.tick();
  }

  private tick() {
    if (!this.playing) return;
    const p = this.project;
    // the page stalled (busy tab, garbage collection, other tabs): schedule further ahead for a while
    const nowMs = performance.now(), gap = nowMs - this.lastTick;
    this.lastTick = nowMs;
    if (gap > 90) { this.stalls++; this.lookahead = Math.min(MAX_LOOKAHEAD, Math.max(this.lookahead, gap / 1000 * 1.5 + 0.1)); }
    else if (this.lookahead > LOOKAHEAD) this.lookahead = Math.max(LOOKAHEAD, this.lookahead - 0.0005);
    const horizonTime = this.ctx.currentTime + this.lookahead;
    let guard = 0;
    while (guard++ < 8) {
      const horizonBeat = this.clock.beatAt(horizonTime);
      if (this.nextBeat >= horizonBeat) break;
      const loop = p.loop;
      const looping = loop.enabled && !this.ignoreLoop && loop.end > loop.start && !this.soloClipId && this.nextBeat < loop.end;
      if (looping && horizonBeat >= loop.end) {
        this.scheduleRange(this.nextBeat, loop.end, false, loop.end);
        const jumpTime = this.clock.timeOf(loop.end);
        this.clock.jump(jumpTime, loop.start);
        this.nextBeat = loop.start;
        this.automate(loop.start);
        this.scheduleRange(loop.start, loop.start, true);
        continue;
      }
      if (this.stopAt != null && horizonBeat >= this.stopAt) {
        this.scheduleRange(this.nextBeat, this.stopAt, false);
        const endT = this.clock.timeOf(this.stopAt);
        window.setTimeout(() => this.stop(), Math.max(0, (endT - this.ctx.currentTime) * 1000) + 30);
        this.nextBeat = Infinity;
        break;
      }
      this.scheduleRange(this.nextBeat, horizonBeat, false, looping ? loop.end : undefined);
      this.nextBeat = horizonBeat;
    }
  }

  /** Schedule [from, to). With `ongoing`, audio clips already sounding at `from` start mid-clip. */
  private scheduleRange(from: number, to: number, ongoing: boolean, clampEnd?: number) {
    const p = this.project;
    let events = collectEvents(p, from, ongoing && to <= from ? from + 1e-6 : to, {
      ongoingAt: ongoing ? from : undefined, clampEnd, assetDurations: this.durations, takeOverride: this.takeOverride ?? undefined,
    });
    if (ongoing && to <= from) events = events.filter((e) => e.kind === 'audio' && e.intoClip > 0);
    if (this.soloClipId) {
      const c = p.clips.find((x) => x.id === this.soloClipId);
      events = events.filter((e) => (e.kind === 'audio' ? e.clip.id === this.soloClipId : c && e.trackId === c.trackId && e.beat >= c.start && e.beat < c.start + c.length));
    }
    const tracks = new Map(p.tracks.map((t) => [t.id, this.withPreview(t)]));
    for (const ev of events) {
      const tr = tracks.get(ev.trackId);
      const ch = this.mixer.get(ev.trackId);
      if (!tr || !ch) continue;
      scheduleEvent(this.ctx, ev, this.clock.timeOf(ev.beat), tr, ch, p, this.buffers, this.voices, this.auditionOriginal);
    }
    const counting = this.countInUntil != null && from < this.countInUntil;
    if ((this.metronome || counting) && !ongoing) {
      for (let b = Math.ceil(from - 1e-9); b < to; b++) {
        if (!this.metronome && b >= (this.countInUntil ?? -Infinity)) break;
        click(this.ctx, this.master, this.clock.timeOf(b), ((b % p.beatsPerBar) + p.beatsPerBar) % p.beatsPerBar === 0);
      }
    }
  }

  private halt() {
    this.stopTicker?.();
    this.stopTicker = null;
    cancelAnimationFrame(this.raf);
    const now = this.ctx.currentTime;
    this.voices.forEach((v) => v.kill(now));
    this.voices.clear();
    this.playing = false;
    cancelAutomation(this.graph, 0);
    resetSharedFx(this.ctx); // shared reverb/echo tails stop with everything else
  }

  /** Stop transport, cancel everything scheduled and release voices. */
  stop(resetTo?: number) {
    const was = this.playing;
    this.halt();
    this.soloClipId = null;
    this.stopAt = null;
    if (resetTo != null) this.startBeat = resetTo;
    if (this.project) applyMixer(this.graph, this.project, true, this.startBeat);
    if (was || resetTo != null) this.emit();
  }

  activeVoiceCount() { return this.voices.size; }

  // ---- live playing (computer keyboard / MIDI controller) ----
  async noteOn(trackId: string, note: number, velocity = 0.8) {
    await this.resume();
    const t0 = this.project.tracks.find((x) => x.id === trackId);
    const t = t0 && this.withPreview(t0);
    const ch = this.mixer.get(trackId);
    if (!t || !ch) return;
    const key = `${trackId}:${note}`;
    this.live.get(key)?.release(this.ctx.currentTime);
    this.live.delete(key);
    const gen = (this.liveGen.get(key) ?? 0) + 1;
    this.liveGen.set(key, gen);
    let when = this.ctx.currentTime + 0.005;
    let v: Voice | null = null;
    if ((t.kind === 'synth' && t.synth) || (t.kind === 'sampler' && t.sampler?.assetId)) {
      const zone = t.kind === 'synth' && t.synth!.sample && zoneFor(t.synth!.sample.zones, note);
      const need = zone ? zone.assetId : t.kind === 'sampler' ? t.sampler!.assetId : null;
      if (need && !this.buffers.has(need)) await this.prepare();
      const voice = trackNoteVoice(t, this.buffers, this.project.bpm);
      // Reverse on a held key: its first `length` seconds backwards (rendered now if this note is new)
      const rev = splitAtReverse(activeFx(t.soundFx))[1];
      const sr = this.ctx.sampleRate, len = rev ? noteReverseLen(rev, 60, 0) : 0, rkey = rev ? noteReverseKey(t, note, len, velocity, sr) : '';
      if (rev && !REVERSED.has(rkey)) await renderNoteReverse(rkey, len, 60, sr, note, velocity, voice).catch(() => {});
      when = this.ctx.currentTime + 0.005;
      v = soundFxVoice(this.ctx, ch.input, t.soundFx, when, null, this.project.bpm, null,
        (into) => voice(this.ctx, into, note, velocity, when),
        () => { const b = REVERSED.get(rkey); return b ? { buf: b, offset: 0, len: b.duration, gain: 1 } : null; });
    } else if (t.kind === 'drums' && t.drums) {
      const pad = t.drums.pads[note];
      if (pad) {
        const spec = padSpec(pad, this.project.bpm, t.drums.slicer);
        if (pad.assetId && !bufferFor(this.buffers, pad.assetId, spec)) await this.prepare();
        else { // a Reverse effect needs its reversed hit rendered first
          const [before, rev] = splitAtReverse(activeFx(pad.fx));
          if (rev && !REVERSED.has(reverseKey(pad, before, this.project.bpm, this.ctx.sampleRate, spec.stretch))) await this.prepare();
        }
        v = drumHit(this.ctx, ch.input, pad, velocity, this.ctx.currentTime + 0.005, null, pad.assetId ? bufferFor(this.buffers, pad.assetId, spec) ?? null : null, spec.stretch, this.project.bpm);
      }
    }
    if (!v) return;
    // the note-off may have arrived while a sample was still loading: never leave that voice hanging
    if (this.liveGen.get(key) !== gen) { v.release(this.ctx.currentTime); return; }
    this.live.set(key, v);
  }
  noteOff(trackId: string, note: number) {
    const key = `${trackId}:${note}`;
    this.liveGen.set(key, (this.liveGen.get(key) ?? 0) + 1);
    const v = this.live.get(key);
    if (v) { v.release(this.ctx.currentTime); this.live.delete(key); }
  }
  liveVoiceCount() { return this.live.size; }
  allNotesOff() { const now = this.ctx.currentTime; this.live.forEach((v) => v.release(now)); this.live.clear(); }

  /** Reference tone(s) on a pure sine through the master bus (Tuning View). */
  async playReference(notes: number[], seconds = 2) {
    await this.resume();
    const t = this.ctx.currentTime + 0.02;
    for (const n of notes) synthVoice(this.ctx, this.master, { ...REFERENCE_SINE }, n, 0.7, t, this.voices).release(t + seconds);
  }

  /** Seconds between a sound being scheduled and reaching the speakers. */
  outputLatency() { return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0); }
  beatsToSeconds(b: number) { return b * secPerBeat(this.project.bpm); }
  referencedAssets() { return referencedAssets(this.project); }
}

let engine: AudioEngine | null = null;
export function getEngine(): AudioEngine {
  if (!engine) engine = new AudioEngine();
  return engine;
}
