// Per-drum “Crush” effect: bit depth + sample-and-hold rate reduction (no anti-aliasing: the aliasing is the character).
// One node per drum hit; it stops processing at `until` (context time) so finished hits are freed.
class PadCrush extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.q = Math.pow(2, Math.max(1, (o.bits || 12) - 1));
    this.hold = Math.max(1, Math.round(o.hold || 1));
    this.until = o.until || Infinity;
    this.n = 0;
    this.held = [0, 0];
  }
  process(inputs, outputs) {
    const input = inputs[0], output = outputs[0];
    for (let c = 0; c < output.length; c++) {
      const x = input[c] || input[0], y = output[c];
      if (!x) { y.fill(0); continue; }
      let n = this.n;
      for (let i = 0; i < y.length; i++, n++) {
        if (n % this.hold === 0) this.held[c] = Math.round(x[i] * this.q) / this.q;
        y[i] = this.held[c];
      }
      if (c === output.length - 1) this.n = n % this.hold;
    }
    return currentTime < this.until;
  }
}
registerProcessor('pad-crush', PadCrush);
