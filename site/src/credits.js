// The faint grain heart in the corner, and the credit it opens: "vibe coded by" / "Alhasan".
import { chordColor, metalColor } from './color.js';
import { heartGlyph, lineGlyph } from './text.js';
import { Spring, mix, smoothstep } from './state.js';

export const TINT_ROW = 14;
const STEPS = 64;

/** One palette that eases from the last chord's colours to the next, in OKLab so it never jumps through odd hues. */
export class Tint {
  constructor(setPalette) { this.setPalette = setPalette; this.at = -9; this.now = this.sample(metalColor); this.from = this.to = this.now; this.paint(); }
  sample(fn) {
    return Array.from({ length: STEPS }, (_, i) => {
      const c = fn(i / (STEPS - 1)), h = (c.hue * Math.PI) / 180;
      return [c.lightness, c.chroma * Math.cos(h), c.chroma * Math.sin(h)];
    });
  }
  /** @param notes held notes, or [] for gold and bronze */
  set(notes, velocity, t) {
    const c = chordColor(notes, velocity);
    this.from = this.now; this.at = t;
    this.to = this.sample(c ? (x) => ({ lightness: 0.8, chroma: 0.1, hue: c.hue + c.spread * x }) : metalColor);
  }
  step(t) {
    const f = smoothstep(0, 0.8, t - this.at);
    if (this.now === this.to) return;
    this.now = f >= 1 ? this.to : this.from.map((a, i) => a.map((v, k) => mix(v, this.to[i][k], f)));
    this.paint();
  }
  paint() {
    this.setPalette(TINT_ROW, (x) => {
      const [l, a, b] = this.now[Math.round(x * (STEPS - 1))];
      return { lightness: l, chroma: Math.hypot(a, b), hue: (Math.atan2(b, a) * 180) / Math.PI };
    });
  }
}

export class Credits {
  constructor(setPalette) {
    this.tint = new Tint(setPalette);
    this.heart = heartGlyph();
    this.lines = null;
    this.openedAt = null; this.leftAt = null;
    this.hush = new Spring();     // how far everything else has stepped back, 0..1
    this.hover = new Spring();
    this.beats = []; this.ripples = []; this.nextRipple = 0;
  }
  get open() { return this.openedAt !== null && this.leftAt === null; }

  show(t) {
    if (this.open) return;
    this.lines ||= [lineGlyph('vibe coded by', 44), lineGlyph('Alhasan', 180)];
    this.openedAt = t + 0.15; this.leftAt = null; this.hush.target = 1;
    this.ripples = []; this.nextRipple = t + 1.2;
  }
  hide(t) { if (this.open) { this.leftAt = t; this.hush.target = 0; } }

  strike(velocity, t) {
    this.beats.push({ x: Math.random() * 80 - 40, y: Math.random() * 60 - 30, at: t, strength: 0.4 + velocity });
    if (this.beats.length > 6) this.beats.shift();
  }
  step(dt, t) {
    this.tint.step(t);
    this.hush.step(dt, this.hush.target ? 5 : 8);
    this.hover.step(dt, 8);
    if (this.open && t >= this.nextRipple) {
      this.ripples.push({ x: (Math.random() - 0.5) * 640, y: -60 + (Math.random() - 0.5) * 120, at: t, strength: 0.75 + Math.random() * 0.45 });
      if (this.ripples.length > 7) this.ripples.shift();
      this.nextRipple = t + 0.7 + Math.random() * 0.6;
    }
    if (this.leftAt !== null && t - this.leftAt > 1.9) this.openedAt = this.leftAt = null;
  }
  items(t, view, energy) {
    const { dpr } = view, glow = this.hover.x + 0.6 * this.hush.x;
    const out = [{
      x: view.heart.x * dpr, y: view.heart.y * dpr, scale: 0.2 * dpr * (1 + 0.14 * energy + 0.08 * this.hover.x),
      glyph: this.heart, row: TINT_ROW, size: 100, density: 0.5, gain: 0.34 + 0.5 * energy + 0.5 * glow, scatter: 1.5,
      gather: [t, 0.45, 1.05], gatherFar: 60,
      ripples: this.beats.map((r) => [r.x, r.y, t - r.at, r.strength]), rippleShape: [16, 5],
      shimmer: [0.07, 5, 2.2, 0.08], noise: 0.07,
    }];
    if (this.openedAt === null || t < this.openedAt) return out;
    const age = t - this.openedAt, gone = this.leftAt === null ? null : t - this.leftAt;
    const s = Math.min(view.textScale, (view.w - 32) / this.lines[1].width), base = { x: view.cx * dpr, row: TINT_ROW };
    const small = Math.max(s, 0.6);
    out.push({
      ...base, y: (view.cy - 92 * s) * dpr, scale: small * dpr, glyph: this.lines[0],
      size: 62, density: 6.5, gain: 0.4, scatter: 0.55, gather: [age, 0.45, 0.75], gatherFar: 27,
      blow: gone === null ? null : [gone, 0.3, 0.6, 95], shimmer: [0.05, 11, 3.2, 0], wave: [2.2, 0.3], base: 0.02, noise: 0.05, spread: 0.8,
    }, {
      ...base, y: (view.cy + 82 * s) * dpr, scale: s * dpr, glyph: this.lines[1],
      size: 190, density: 2, gain: 0.72, scatter: 1, gather: [age - 0.25, 0.45, 1.05], gatherFar: 60,
      blow: gone === null ? null : [gone, 0.3, 0.65, 150], ripples: this.ripples.map((r) => [r.x, r.y, t - r.at, r.strength]), rippleShape: [27, 3.4],
      shimmer: [0.09, 7, 2.6, 0.07], noise: 0.06,
    });
    return out;
  }
}
