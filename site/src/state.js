// What the pool is doing: springs, droplets and colour gradients. No drawing and no DOM.
import { chordColor, metalColor, spikeCount } from './color.js';
import { MAX_DROPS, MAX_LAYERS, U_MAX } from './glsl.js';

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const mix = (a, b, f) => a + (b - a) * f;
export const smoothstep = (a, b, x) => { const q = clamp((x - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };

/** Critically damped spring, solved exactly so any time step is stable. */
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; this.target = x; }
  step(dt, omega) {
    const y = this.x - this.target, e = Math.exp(-omega * dt), k = (this.v + omega * y) * dt;
    this.x = this.target + (y + k) * e;
    this.v = (this.v - omega * k) * e;
    return this.x;
  }
}

/** Colours across the pool for a set of notes. x is 0..1 over the whole pool. */
export function chordGradient(notes, velocity) {
  const c = chordColor(notes, velocity);
  return (x) => {
    const t = smoothstep(0, 1, (x * U_MAX - 0.12) / 0.85);
    return { lightness: c.lightness + 0.07 * (1 - t), chroma: c.chroma, hue: c.hue + c.spread * t };
  };
}
export const metalGradient = (x) => metalColor(x * U_MAX - 0.05);

export class PoolState {
  /** @param {(row:number, fn:Function)=>void} setPalette */
  constructor(setPalette, { reduced = false } = {}) {
    this.setPalette = setPalette;
    this.reduced = reduced;
    this.time = 0;
    this.weights = Array.from({ length: 10 }, () => new Spring());
    this.presence = new Spring();
    this.rings = new Spring(4.7);
    this.omega = 2.4;
    this.phase = 0;
    this.flow = 0;
    this.drops = [];
    this.layers = [];
    this.nextRow = 0;
    this.openAt = 0;          // seconds; colours wait until the pool has opened
    this.notes = [];
    this.repaint();
    this.layers.push(this.layer(metalGradient, { start: -99 }));
  }

  layer(fn, { start = this.time, speed = 1, delay = 1, soft = 0.35 } = {}) {
    const row = this.nextRow;
    this.nextRow = (row + 1) % MAX_LAYERS;
    this.setPalette(row, fn);
    return { row, fn, start, speed, delay, soft };
  }
  /** Send every palette again, after the graphics context was lost. */
  repaint() { for (const l of this.layers) this.setPalette(l.row, l.fn); }

  setNotes(notes, velocity, busy = 0) {
    const was = this.notes;
    this.notes = notes;
    const n = spikeCount(notes);
    this.weights.forEach((s, i) => { s.target = i + 3 === n ? 1 : 0; });
    this.presence.target = notes.length ? 1 : 0;
    this.omega = (notes.length ? 6.2 : 2.0) * (this.reduced ? 0.5 : 1);
    if (!notes.length && !was.length) return;

    const opts = notes.length
      ? { speed: 1.25 + 0.6 * busy }
      : { speed: 0.8, delay: 0.6, soft: 0.5 };       // going home to gold
    const fn = notes.length ? chordGradient(notes, velocity) : metalGradient;
    const top = this.layers[this.layers.length - 1];
    // Fingers never land together. Notes of one chord share a single gradient instead of stacking up.
    if (notes.length && top.notes && this.time - top.start < 0.08) {
      top.fn = fn; this.setPalette(top.row, fn);
      return;
    }
    if (this.layers.length >= MAX_LAYERS) this.layers.shift();
    const l = this.layer(fn, opts);
    l.notes = notes.length > 0;
    this.layers.push(l);
  }

  addDrop(d) {
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    this.drops.push({ ...d, age: 0 });
  }

  step(dt, ex) {
    this.time += dt;
    const calm = this.reduced ? 0.45 : 1;
    for (const s of this.weights) s.step(dt, this.omega);
    this.presence.step(dt, this.omega * 1.15);
    const n = spikeCount(this.notes);
    this.rings.target = 4.7 + (n ? 1.2 + 0.35 * (n - 3) : 0) + this.presence.target * 0.9 * ex.register;
    this.rings.step(dt, 2.2 * calm);
    const p = this.presence.x;
    this.flow += dt * (0.85 + 0.9 * ex.activity * p) * mix(0.6, 1, calm);
    this.phase = (this.phase + dt * mix(1.1, 1.7 + 1.1 * ex.activity, p) * calm) % (Math.PI * 200);
    for (const d of this.drops) d.age += dt;
    this.drops = this.drops.filter((d) => d.age * d.decay < 5);
    // A layer that a newer one has fully covered can go.
    while (this.layers.length > 1 && this.progress(this.layers[1]) - U_MAX * 1.2 * this.layers[1].delay > this.layers[1].soft) this.layers.shift();
  }

  progress(l) { return (this.time - Math.max(l.start, this.openAt)) * l.speed; }

  uniforms(ex, reveal = 9) {
    const p = this.presence.x, e = ex.energy;
    return {
      weights: new Float32Array(this.weights.map((s) => s.x)),
      presence: p,
      energy: e,
      radius: 225 * (1 + (0.02 + 0.16 * e) * p + 0.012 * Math.sin(this.time * 0.75) * (1 - 0.6 * p)),
      rings: this.rings.x,
      phase: this.phase,
      sway: 0.05 * Math.sin(this.time * 0.8),
      dim: 0.68 + (0.04 + 1.45 * Math.pow(e, 0.85)) * p,
      sat: 1 + (0.22 * e - 0.08) * p,
      reveal,
      motion: this.reduced ? 0.35 : 1,
      activity: ex.activity * p,
      drops: this.reduced ? this.drops.map((d) => ({ ...d, strength: d.strength * 0.4 })) : this.drops,
      layers: this.layers.map((l) => ({ row: l.row, progress: this.progress(l), delay: l.delay, soft: l.soft })),
    };
  }
}
