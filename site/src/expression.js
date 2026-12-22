// How the piano is being played, as a few smooth numbers that drive every visual.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, f) => a + (b - a) * f;
const TOGETHER = 0.06; // seconds: notes this close are one strike

export class Expression {
  constructor() {
    this.energy = 0;        // how hard, dying away like a piano note
    this.velocity = 0;      // its spring's speed
    this.peak = 0;
    this.legato = 0.5;      // 0 short and separate, 1 smooth and overlapping
    this.activity = 0;      // 0 calm, 1 fast
    this.register = 0;      // -1 low, 1 high
    this.registerGoal = 0;
    this.pedal = false;
    this.held = 0;
    this.strikeAt = -9;
    this.strikeSize = 0;    // notes in the current strike
    this.recent = [];
  }

  /** @param t seconds */
  noteOn(note, vel, t) {
    const sameStrike = t - this.strikeAt < TOGETHER;
    // Within one strike the hardest note counts. A new strike mostly forgets the last one, so soft after loud is soft.
    this.peak = sameStrike ? Math.max(this.peak, vel) : mix(vel, this.peak, 0.12);
    if (!sameStrike) {
      const gap = t - this.strikeAt;
      if (this.held > 0) this.legato = mix(this.legato, 1, 0.35);
      else if (gap < 1.5) this.legato = mix(this.legato, this.pedal ? 1 : 0.3, 0.2);
      this.strikeAt = t;
      this.recent.push(t);
    }
    this.strikeSize = sameStrike ? this.strikeSize + 1 : 1;
    const r = clamp((note - 62) / 34, -1, 1);
    this.registerGoal = sameStrike ? mix(this.registerGoal, r, 0.4) : mix(this.registerGoal, r, 0.75);
    this.held++;
  }

  noteOff(duration) {
    this.held = Math.max(0, this.held - 1);
    if (duration < 0.2 && !this.pedal) this.legato = mix(this.legato, 0, 0.45);
  }

  step(dt, t, sounding = this.held > 0) {
    const rate = this.pedal && sounding ? 0.15 : sounding ? 0.24 : 1.5;
    this.peak *= Math.exp(-rate * dt);
    const omega = this.peak > this.energy ? 11 : 5;
    const y = this.energy - this.peak, e = Math.exp(-omega * dt), k = (this.velocity + omega * y) * dt;
    this.energy = clamp(this.peak + (y + k) * e, 0, 1);
    this.velocity = (this.velocity - omega * k) * e;
    while (this.recent.length && t - this.recent[0] > 1.5) this.recent.shift();
    const goal = clamp((this.recent.length / 1.5 - 1) / 7, 0, 1);
    this.activity += (goal - this.activity) * (1 - Math.exp(-dt * 3));
    this.register += (this.registerGoal - this.register) * (1 - Math.exp(-dt * 3));
  }

  /** The droplet a key press makes: where it lands and what kind of wave it sends out. */
  droplet(note, vel, random = Math.random) {
    const r = clamp((note - 62) / 34, -1, 1), linger = this.pedal ? 1 : this.legato;
    const spread = ((note * 0.618034) % 1) * 2 - 1; // the same key always lands near the same spot
    return {
      x: clamp((note - 63) / 32, -1, 1) * 0.72 + (random() - 0.5) * 0.08,
      y: spread * 0.42 + (random() - 0.5) * 0.08,
      // a chord is several droplets at once, so each is gentler and they mix instead of tearing the rings
      strength: (0.12 + 0.62 * Math.pow(vel, 1.4)) / (1 + 0.3 * Math.max(0, this.strikeSize - 1)),
      rings: 3.4 + 1.5 * r,               // wide for low notes, fine for high ones
      speed: mix(0.62, 0.42, linger) * (1 - 0.2 * r),
      decay: mix(2.6, 0.75, linger) * (1 + 0.25 * r),
      width: 0.30 - 0.10 * r,
    };
  }
}

/** Stands in for velocity on computer keys and touch, which have none. */
export class VelocityEstimator {
  constructor() { this.times = []; this.level = 0.45; }
  /** @param t seconds of this key press @returns 0.25..0.9 */
  next(t) {
    const last = this.times.length ? this.times[this.times.length - 1] : null;
    const gap = last === null ? 0 : t - last;
    this.times = this.times.filter((x) => t - x < 1);
    const perSecond = this.times.length;
    const together = this.times.filter((x) => t - x < 0.045).length;
    const pause = clamp((gap - 1.2) / 4, 0, 1) * 0.18;
    const goal = 0.45 + 0.035 * perSecond + 0.06 * together - pause;
    this.level = last === null ? goal : mix(this.level, goal, together ? 0.8 : 0.65);
    this.times.push(t);
    return clamp(this.level, 0.25, 0.9);
  }
}
