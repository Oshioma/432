// Captures raw input PCM with the exact context frame of each block, so recordings can be
// placed sample-accurately on the timeline.
class RecorderCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.on = false; };
  }
  process(inputs) {
    const input = inputs[0];
    if (!this.on) return false;
    if (input && input.length) {
      this.port.postMessage({ frame: currentFrame, channels: input.map((c) => c.slice()) });
    }
    return true;
  }
}
registerProcessor('recorder-capture', RecorderCapture);
