import { encodeWav } from '../dsp/wav';

export class MicError extends Error {
  constructor(public kind: 'denied' | 'unavailable' | 'insecure' | 'unsupported' | 'busy' | 'unknown', msg: string) { super(msg); }
}

export async function getMicStream(deviceId?: string): Promise<MediaStream> {
  if (!window.isSecureContext) throw new MicError('insecure', 'Microphone access needs HTTPS (or localhost).');
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported', 'This browser cannot record audio.');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === 'NotAllowedError' || name === 'SecurityError')
      throw new MicError('denied', 'Microphone permission was denied. Allow microphone access for this site in your browser settings, then try again.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
      throw new MicError('unavailable', 'No microphone or audio input was found. Connect one and try again.');
    if (name === 'NotReadableError' || name === 'AbortError')
      throw new MicError('busy', 'The audio input is in use by another app or could not be opened.');
    throw new MicError('unknown', `Could not open the microphone: ${(e as Error).message}`);
  }
}

export async function listInputs(): Promise<MediaDeviceInfo[]> {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch { return []; }
}

const loaded = new WeakSet<BaseAudioContext>();
/** frames per live-waveform point (about 94 a second at 48 kHz) */
const PEAK_FRAMES = 512;

export interface Take { wav: Blob; startTime: number; sampleRate: number; duration: number; channels: number; pcm: Float32Array[] }

/** Auto-level: raise a quiet take so its loudest moment sits at −3 dBFS (never turned down; at most +24 dB; a take
 * that is only background noise — peak under −50 dBFS — is left alone). Returns the take and the boost in dB. */
export const LEVEL_TARGET = Math.pow(10, -3 / 20);
export const LEVEL_MAX = Math.pow(10, 24 / 20);
export const LEVEL_FLOOR = Math.pow(10, -50 / 20);
export function levelGain(peak: number) {
  return peak < LEVEL_FLOOR ? 1 : Math.max(1, Math.min(LEVEL_MAX, LEVEL_TARGET / peak));
}
export function levelTake(take: Take): { take: Take; boostDb: number } {
  let peak = 0;
  for (const c of take.pcm) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
  const g = levelGain(peak);
  if (g <= 1.0001) return { take, boostDb: 0 };
  const pcm = take.pcm.map((c) => { const o = new Float32Array(c.length); for (let i = 0; i < c.length; i++) o[i] = c[i] * g; return o; });
  const wav = new Blob([encodeWav(pcm, take.sampleRate, 24)], { type: 'audio/wav' });
  return { take: { ...take, pcm, wav }, boostDb: 20 * Math.log10(g) };
}

/** Sample-accurate capture through an AudioWorklet in the engine's own AudioContext. */
export class Recorder {
  private node: AudioWorkletNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[][] = [];
  private firstFrame = -1;
  private sink: GainNode | null = null;
  private monitor: GainNode | null = null;
  analyser: AnalyserNode | null = null;
  /** live waveform while recording: the peak of every PEAK_FRAMES frames and the context frame it starts at */
  livePeaks: number[] = [];
  liveFrames: number[] = [];
  private bucketPeak = 0;
  private bucketLen = 0;
  private bucketStart = 0;
  /** called once if the input device disappears mid-recording (unplugged / revoked) */
  onInputLost: (() => void) | null = null;

  constructor(private ctx: AudioContext, private stream: MediaStream) {}

  async start() {
    if (!loaded.has(this.ctx)) { await this.ctx.audioWorklet.addModule('/recorder-worklet.js'); loaded.add(this.ctx); }
    this.src = this.ctx.createMediaStreamSource(this.stream);
    const chCount = Math.min(2, this.stream.getAudioTracks()[0]?.getSettings().channelCount ?? 1);
    this.node = new AudioWorkletNode(this.ctx, 'recorder-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: chCount, channelCountMode: 'explicit' });
    this.node.port.onmessage = (e) => {
      if (this.firstFrame < 0) this.firstFrame = e.data.frame;
      const chans: Float32Array[] = e.data.channels;
      this.chunks.push(chans);
      this.addPeaks(chans, e.data.frame);
    };
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0; // keep the node pulled without monitoring (no feedback)
    this.src.connect(this.node).connect(this.sink).connect(this.ctx.destination);
    this.src.connect(this.analyser);
    const track = this.stream.getAudioTracks()[0];
    track?.addEventListener('ended', () => { const f = this.onInputLost; this.onInputLost = null; f?.(); });
  }

  /** Optional input monitoring through a track channel (use headphones to avoid feedback). */
  monitorTo(dest: AudioNode | null) {
    this.monitor?.disconnect();
    this.monitor = null;
    if (!dest || !this.src) return;
    this.monitor = this.ctx.createGain();
    this.monitor.gain.value = 1;
    this.src.connect(this.monitor).connect(dest);
  }

  private addPeaks(chans: Float32Array[], frame: number) {
    const n = chans[0]?.length ?? 0;
    for (let i = 0; i < n; i++) {
      if (this.bucketLen === 0) this.bucketStart = frame + i;
      let v = 0;
      for (const c of chans) { const a = Math.abs(c[i]); if (a > v) v = a; }
      if (v > this.bucketPeak) this.bucketPeak = v;
      if (++this.bucketLen >= PEAK_FRAMES) {
        this.livePeaks.push(this.bucketPeak); this.liveFrames.push(this.bucketStart);
        this.bucketPeak = 0; this.bucketLen = 0;
      }
    }
  }

  inputTrack() { return this.stream.getAudioTracks()[0] ?? null; }
  get deviceLabel() { return this.stream.getAudioTracks()[0]?.label ?? ''; }

  /** Stop and return the take as a lossless WAV plus the context time of its first sample. */
  async stop(): Promise<Take | null> {
    this.node?.port.postMessage('stop');
    await new Promise((r) => setTimeout(r, 60));
    this.onInputLost = null;
    this.src?.disconnect(); this.node?.disconnect(); this.sink?.disconnect(); this.analyser?.disconnect(); this.monitor?.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    if (!this.chunks.length) return null;
    const nCh = this.chunks[0].length;
    const len = this.chunks.reduce((s, c) => s + c[0].length, 0);
    const chans = Array.from({ length: nCh }, () => new Float32Array(len));
    let o = 0;
    for (const c of this.chunks) { c.forEach((d, i) => chans[i].set(d, o)); o += c[0].length; }
    const wav = new Blob([encodeWav(chans, this.ctx.sampleRate, 24)], { type: 'audio/wav' });
    return { wav, startTime: this.firstFrame / this.ctx.sampleRate, sampleRate: this.ctx.sampleRate, duration: len / this.ctx.sampleRate, channels: nCh, pcm: chans };
  }

  /** Reported input latency from the device, if the browser exposes it. */
  inputLatency(): number {
    const s = this.stream.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number };
    return typeof s?.latency === 'number' ? s.latency : 0;
  }
}

export function level(analyser: AnalyserNode, buf = new Float32Array(analyser.fftSize)): number {
  analyser.getFloatTimeDomainData(buf);
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  return peak;
}

/**
 * Round-trip latency from a loopback recording: for each click (file time), the delay until the recorded signal
 * first rises clearly above the noise floor. Returns null unless at least 3 clicks agree within 4 ms.
 */
export function clickDelays(rec: Float32Array, sr: number, clickTimes: number[], maxDelay = 0.5): number | null {
  const ds: number[] = [];
  for (const c of clickTimes) {
    const a = Math.max(0, Math.floor(c * sr)), b = Math.min(rec.length, Math.floor((c + maxDelay) * sr));
    if (b - a < 32) continue;
    let noise = 0, nN = 0;
    for (let i = Math.max(0, a - Math.floor(0.05 * sr)); i < a; i++) { noise = Math.max(noise, Math.abs(rec[i])); nN++; }
    let pk = 0; for (let i = a; i < b; i++) pk = Math.max(pk, Math.abs(rec[i]));
    if (pk < 0.02 || pk < noise * 3) continue;
    const th = Math.max(noise * 2, pk * 0.3);
    for (let i = a; i < b; i++) if (Math.abs(rec[i]) > th) { ds.push((i - a) / sr); break; }
  }
  if (ds.length < 3) return null;
  ds.sort((x, y) => x - y);
  const med = ds[ds.length >> 1];
  const agree = ds.filter((d) => Math.abs(d - med) < 0.004);
  return agree.length >= 3 ? agree.reduce((s, d) => s + d, 0) / agree.length : null;
}

/** Play clicks out of the speakers and record them back (needs speaker → mic or a loopback cable). */
export async function measureLatency(ctx: AudioContext, deviceId?: string | null): Promise<number | null> {
  const stream = await getMicStream(deviceId ?? undefined);
  const rec = new Recorder(ctx, stream);
  await rec.start();
  const t0 = ctx.currentTime + 0.4;
  const times: number[] = [];
  for (let i = 0; i < 6; i++) {
    const t = t0 + i * 0.5;
    times.push(t);
    const o = ctx.createOscillator(); o.frequency.value = 1000;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.0005); g.gain.setValueAtTime(0.9, t + 0.004); g.gain.linearRampToValueAtTime(0, t + 0.006);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.01);
  }
  await new Promise((r) => setTimeout(r, (t0 - ctx.currentTime + 3.3) * 1000));
  const take = await rec.stop();
  if (!take) return null;
  const mono = take.pcm[0];
  return clickDelays(mono, take.sampleRate, times.map((t) => t - take.startTime));
}
