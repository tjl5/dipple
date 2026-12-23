// The loading screen: logo, changing prompts, the wait for a key, the sink, and the pool opening.
import { lineGlyph } from './text.js';
import { mix, smoothstep, clamp } from './state.js';

export const METAL_ROW = 8;
export const PROMPTS = [
  'Go on, play something', 'The pond is a little too quiet', 'We’re waiting for you', 'Any key will do, really',
  'Pick a note, any note', 'Don’t be shy', 'Your keys miss you',
];
export const TOUCH_PROMPTS = PROMPTS.map((p) => ({ 'Any key will do, really': 'A tap will do, really', 'Your keys miss you': 'Go on, give it a tap' })[p] || p);
export const SOUND_PROMPT = 'Tap or press any key for sound';

/** Random order, never the same twice running, and a different first one from last visit. */
export class PromptPicker {
  constructor(list, { random = Math.random, storage = null } = {}) {
    this.list = list; this.random = random; this.storage = storage; this.last = null;
    try { this.previousFirst = storage?.getItem('dipple.first') ?? null; } catch { this.previousFirst = null; }
  }
  next() {
    const first = this.last === null, avoid = first ? this.previousFirst : this.last;
    const choices = this.list.filter((p) => p !== avoid);
    this.last = choices[Math.min(choices.length - 1, Math.floor(this.random() * choices.length))];
    if (first) try { this.storage?.setItem('dipple.first', this.last); } catch { /* private window */ }
    return this.last;
  }
}

/** One line of small grain text at a time; the old one may still be blowing away. */
export class PromptLine {
  constructor(onText) { this.onText = onText; this.list = []; this.current = null; this.onDrop = null; }
  /** @param low just above the piano instead of under the logo */
  show(text, t, low = false) {
    this.hide(t);
    this.current = { text, at: t, leaveAt: null, glyph: lineGlyph(text), low };
    this.list.push(this.current);
    this.onText?.(text);
  }
  hide(t) {
    if (!this.current) return;
    this.current.leaveAt = t; this.current = null;
    this.onText?.('');
  }
  items(t, view, fade = 1) {
    this.list = this.list.filter((p) => { const keep = p.leaveAt === null || t - p.leaveAt < 1.8; if (!keep) this.onDrop?.(p.glyph); return keep; });
    return this.list.map((p) => {
      const css = Math.min(view.promptScale, (view.w - 32) / p.glyph.width);
      return {
        x: view.cx * view.dpr, y: (p.low ? view.lowPromptY : view.promptY) * view.dpr, scale: css * view.dpr,
        glyph: p.glyph, row: METAL_ROW, size: 62, density: 6.5, gain: 0.4, scatter: 0.55,
        gather: [t - p.at, 0.45, 0.75], gatherFar: 27, blow: p.leaveAt === null ? null : [t - p.leaveAt, 0.45, 0.75, 95],
        shimmer: [0.05, 11, 3.2, 0], wave: [2.2, 0.3], base: 0.02, noise: 0.05, spread: 0.8, fade,
      };
    });
  }
}

const SHOW = 3.6, FIRST_PROMPT = 1.9;

export class Intro {
  constructor({ line, picker, reduced = false }) {
    this.line = line; this.picker = picker; this.reduced = reduced;
    this.logo = null; this.startAt = null; this.sinkAt = null; this.openAt = null; this.duration = 2;
    this.ripples = []; this.nextRipple = 0; this.nextPrompt = Infinity;
  }
  get waiting() { return this.sinkAt === null; }
  begin(logo, t) {
    if (!this.waiting) return;
    this.logo = logo; this.startAt = t; this.nextRipple = t + 0.9; this.nextPrompt = t + FIRST_PROMPT;
  }
  /** The first note, whatever played it. */
  strike(velocity, x, t) {
    if (!this.waiting) return false;
    this.sinkAt = t;
    this.duration = mix(2.25, 1.4, clamp(velocity, 0, 1));
    this.openAt = this.logo ? t + this.duration * 0.93 : t + 0.05;
    this.ripples.push({ x: x * 300, y: 12, at: t, strength: 1 + velocity * 1.2 });
    this.line.hide(t);
    return true;
  }
  skip(t) { this.logo = null; this.sinkAt = t; this.openAt = t - 10; this.line.hide(t - 10); }

  step(t) {
    if (!this.waiting || !this.logo) return;
    if (t >= this.nextRipple) {
      this.ripples.push({ x: (Math.random() - 0.5) * 760, y: (Math.random() - 0.5) * 160, at: t, strength: 0.75 + Math.random() * 0.45 });
      if (this.ripples.length > 7) this.ripples.shift();
      this.nextRipple = t + 0.7 + Math.random() * 0.6;
    }
    if (t >= this.nextPrompt) {
      if (this.line.current) { this.line.hide(t); this.nextPrompt = t + 0.5; }
      else { this.line.show(this.picker.next(), t); this.nextPrompt = t + SHOW; }
    }
  }
  /** What the pool should show: null while it is still closed. */
  opening(t) {
    if (this.openAt === null || t < this.openAt) return null;
    const q = t - this.openAt;
    return { reveal: 1.45 * (1 - Math.exp(-q * 1.15)) + q * 0.12, flash: 0.7 * Math.exp(-q * 1.3), piano: smoothstep(0.35, 1.4, q) };
  }
  items(t, view, fade = 1) {
    if (!this.logo) return [];
    const sunk = this.waiting ? -1 : t - this.sinkAt;
    if (sunk > this.duration + 0.7) { this.logo = null; return []; }
    return [{
      x: view.cx * view.dpr, y: view.cy * view.dpr, scale: view.textScale * view.dpr,
      glyph: this.logo, row: METAL_ROW, size: 230, density: 1.7, gain: 0.78, scatter: 1,
      gather: [t - this.startAt, 0.45, 1.05], gatherFar: 60, sink: [sunk, this.duration],
      ripples: this.ripples.map((r) => [r.x, r.y, t - r.at, r.strength]), rippleShape: [27, 3.6],
      shimmer: [0.09, 7, 2.6, 0.07], noise: 0.06, fade,
    }];
  }
}
