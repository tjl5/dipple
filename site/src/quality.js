// Picks how many grains to draw from how long frames really take.
const WINDOW = 45, SLOW = 21, FINE = 18.5; // frames, ms, ms

export class Quality {
  constructor(max, min = 60000) {
    this.max = max; this.min = min; this.count = max; this.ceiling = max;
    this.times = []; this.good = 0; this.trial = null; this.rest = 0;
  }
  /** @param ms time since the previous frame @returns grains to draw */
  frame(ms) {
    if (ms > 250) { this.times.length = 0; return this.count; } // tab was away
    this.times.push(ms);
    if (this.times.length < WINDOW) return this.count;
    const middle = this.times.sort((a, b) => a - b)[WINDOW >> 1];
    this.times = [];
    if (this.rest > 0) { this.rest--; return this.count; }
    if (middle > SLOW) {
      this.good = 0;
      this.trial ||= { from: this.count, ms: middle, drops: 0 };
      // Fewer grains should mean faster frames. If two cuts changed nothing, the browser itself is
      // holding the rate down (Low Power Mode, a 30 Hz screen), so give the grains back.
      if (this.trial.drops >= 2 && middle > this.trial.ms * 0.93) {
        this.count = this.trial.from; this.trial = null; this.rest = 60;
        return this.count;
      }
      if (middle < this.trial.ms * 0.93) this.trial = { from: this.count, ms: middle, drops: 0 };
      this.ceiling = Math.max(this.min, this.count * 0.9);
      this.count = Math.max(this.min, Math.round(this.count * 0.7));
      this.trial.drops++;
    } else {
      this.trial = null;
      if (middle < FINE && ++this.good >= 14 && this.count < this.ceiling) {
        this.good = 0;
        this.count = Math.round(Math.min(this.ceiling, this.count * 1.15));
      }
    }
    return this.count;
  }
}
