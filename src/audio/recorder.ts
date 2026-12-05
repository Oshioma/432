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

export interface Take { wav: Blob; startTime: number; sampleRate: number; duration: number; channels: number }

/** Sample-accurate capture through an AudioWorklet in the engine's own AudioContext. */
export class Recorder {
  private node: AudioWorkletNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[][] = [];
  private firstFrame = -1;
  private sink: GainNode | null = null;
  analyser: AnalyserNode | null = null;

  constructor(private ctx: AudioContext, private stream: MediaStream) {}

  async start() {
    if (!loaded.has(this.ctx)) { await this.ctx.audioWorklet.addModule('/recorder-worklet.js'); loaded.add(this.ctx); }
    this.src = this.ctx.createMediaStreamSource(this.stream);
    const chCount = Math.min(2, this.stream.getAudioTracks()[0]?.getSettings().channelCount ?? 1);
    this.node = new AudioWorkletNode(this.ctx, 'recorder-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: chCount, channelCountMode: 'explicit' });
    this.node.port.onmessage = (e) => {
      if (this.firstFrame < 0) this.firstFrame = e.data.frame;
      this.chunks.push(e.data.channels);
    };
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0; // keep the node pulled without monitoring (no feedback)
    this.src.connect(this.node).connect(this.sink).connect(this.ctx.destination);
    this.src.connect(this.analyser);
  }

  /** Stop and return the take as a lossless WAV plus the context time of its first sample. */
  async stop(): Promise<Take | null> {
    this.node?.port.postMessage('stop');
    await new Promise((r) => setTimeout(r, 60));
    this.src?.disconnect(); this.node?.disconnect(); this.sink?.disconnect(); this.analyser?.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    if (!this.chunks.length) return null;
    const nCh = this.chunks[0].length;
    const len = this.chunks.reduce((s, c) => s + c[0].length, 0);
    const chans = Array.from({ length: nCh }, () => new Float32Array(len));
    let o = 0;
    for (const c of this.chunks) { c.forEach((d, i) => chans[i].set(d, o)); o += c[0].length; }
    const wav = new Blob([encodeWav(chans, this.ctx.sampleRate, 24)], { type: 'audio/wav' });
    return { wav, startTime: this.firstFrame / this.ctx.sampleRate, sampleRate: this.ctx.sampleRate, duration: len / this.ctx.sampleRate, channels: nCh };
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
