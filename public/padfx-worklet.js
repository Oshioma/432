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
        if (n % this.hold === 0) { const h = Math.round(x[i] * this.q) / this.q; this.held[c] = Number.isFinite(h) ? h : 0; }
        y[i] = this.held[c];
      }
      if (c === output.length - 1) this.n = n % this.hold;
    }
    return currentTime < this.until;
  }
}
registerProcessor('pad-crush', PadCrush);

// “Octave” / “Harmony”: adds pitch-shifted copies of the input (no dry). Each copy is a two-tap delay-line shifter:
// the read point drifts at (1 − ratio) of real time inside a short window, and two taps half a window apart are
// cross-faded with sin² windows (which sum to 1). Ratios are exact (2, 1.5 …) so a note on the 432 grid moves to another one.
class PadShift extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.ratios = o.ratios || [0.5];
    this.levels = o.levels || this.ratios.map(() => 1);
    this.until = o.until || Infinity;
    this.W = Math.round((o.window || 0.05) * sampleRate);
    this.size = 1 << Math.ceil(Math.log2(this.W * 2 + 256));
    this.buf = [new Float32Array(this.size), new Float32Array(this.size)];
    this.w = 0;
    this.phase = this.ratios.map(() => 0);
  }
  read(b, pos) {
    const m = this.size - 1, i = Math.floor(pos), f = pos - i;
    return b[i & m] * (1 - f) + b[(i + 1) & m] * f;
  }
  process(inputs, outputs) {
    const input = inputs[0], output = outputs[0], n = output[0].length, W = this.W;
    const xs = [input[0], input[1] || input[0]];
    for (let i = 0; i < n; i++) {
      const w = this.w;
      for (let c = 0; c < 2; c++) this.buf[c][w & (this.size - 1)] = xs[c] ? xs[c][i] : 0;
      let l = 0, r = 0;
      for (let k = 0; k < this.ratios.length; k++) {
        let p = this.phase[k];
        for (let tap = 0; tap < 2; tap++) {
          const ph = tap ? (p + 0.5) % 1 : p;
          const d = 1 + ph * W, sw = Math.sin(Math.PI * ph), g = sw * sw * this.levels[k];
          l += g * this.read(this.buf[0], w - d + this.size);
          r += g * this.read(this.buf[1], w - d + this.size);
        }
        p += (1 - this.ratios[k]) / W;
        p -= Math.floor(p);
        this.phase[k] = p;
      }
      // a broken value must never leave this node (it would silence the whole mix): clear the line and carry on
      if (!Number.isFinite(l) || !Number.isFinite(r)) { this.buf[0].fill(0); this.buf[1].fill(0); l = 0; r = 0; }
      output[0][i] = l;
      if (output[1]) output[1][i] = r;
      this.w = w + 1;
    }
    return currentTime < this.until;
  }
}
registerProcessor('pad-shift', PadShift);
