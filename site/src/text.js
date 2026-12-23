// Turns words into points for the grain shader, and keeps the chord name's life cycle.
import { chordColor } from './color.js';

const STACK = 'Satoshi, "Satoshi Local", "Helvetica Neue", Helvetica, Arial, sans-serif';
export const font = (px) => `500 ${px}px ${STACK}`;
const SHEET = 'https://api.fontshare.com/v2/css?f[]=satoshi@500&display=swap';

/** Resolves when Satoshi is ready, or after 1.5 s without it. Calls onLate if it turns up afterwards. */
export function loadFont(onLate, wait = 1500) {
  let late = false;
  const ready = new Promise((ok, no) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = SHEET;
    link.onload = ok; link.onerror = no;
    document.head.append(link); // added from here so a slow font server can't hold up the page
  }).then(() => document.fonts.load('500 200px Satoshi')).then((f) => { if (late && f.length) onLate?.(); }).catch(() => {});
  return Promise.race([ready, new Promise((ok) => setTimeout(() => { late = true; ok(); }, wait))]);
}

let canvas, g;
function pen(w, h, scale) {
  canvas ||= document.createElement('canvas');
  canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
  g = canvas.getContext('2d', { willReadFrequently: true });
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  return g;
}
export function measure(text, px) { pen(1, 1, 1); g.font = font(px); return g.measureText(text); }

/** @param items [{text, x, y, px}] placed in a w by h box whose origin is at (ox, oy) */
export function sample(items, { w, h, ox, oy, points = 8192, scale = 1, draw = null }) {
  pen(w, h, scale);
  if (draw) { g.translate(ox, oy); draw(g); g.translate(-ox, -oy); }
  for (const it of items) { g.font = font(it.px); g.fillText(it.text, it.x + ox, it.y + oy); }
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height), cw = canvas.width, inside = [];
  for (let i = 3, n = 0; i < data.length; i += 4, n++) if (data[i] > 110) inside.push(n);
  const out = new Float32Array(points * 2);
  let lo = Infinity, hi = -Infinity;
  for (const n of inside) { const x = (n % cw) / scale; if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let i = 0; i < points; i++) {
    const n = inside.length ? inside[Math.floor(Math.random() * inside.length)] : 0;
    out[i * 2] = (n % cw) / scale - ox; out[i * 2 + 1] = Math.floor(n / cw) / scale - oy;
  }
  return { points: out, area: inside.length / (scale * scale), lo: inside.length ? lo - ox : 0, hi: inside.length ? hi - ox + 1 : 1 };
}

/** D, a raised 7, ipple: the wordmark, centred on (0, 0). */
export function logoGlyph() {
  const S = 230, small = S * 0.4, base = 80;
  const D = measure('D', S), seven = measure('7', small), rest = measure('ipple', S);
  const x0 = -(D.width + seven.width + rest.width - 8) / 2;
  return sample([
    { text: 'D', x: x0, y: base, px: S },
    { text: '7', x: x0 + D.width - 6, y: base - D.actualBoundingBoxAscent + seven.actualBoundingBoxAscent - 20, px: small },
    { text: 'ipple', x: x0 + D.width + seven.width - 8, y: base, px: S },
  ], { w: 960, h: 420, ox: 480, oy: 200, points: 32768 });
}

/** A soft, slightly plump heart about 100 units wide, centred on (0, 0). */
export function heartGlyph() {
  return sample([], { w: 140, h: 140, ox: 70, oy: 70, points: 4096, scale: 2, draw(g) {
    g.beginPath();
    g.moveTo(0, 44);
    g.bezierCurveTo(-22, 26, -50, 8, -50, -16);
    g.bezierCurveTo(-50, -46, -12, -52, 0, -24);
    g.bezierCurveTo(12, -52, 50, -46, 50, -16);
    g.bezierCurveTo(50, 8, 22, 26, 0, 44);
    g.fill();
  } });
}

/** One line of small text, centred on (0, 0) at the baseline. */
export function lineGlyph(text, px = 40) {
  const w = measure(text, px).width;
  return { ...sample([{ text, x: -w / 2, y: 0, px }], { w: w + 40, h: px * 2, ox: w / 2 + 20, oy: px * 1.4, points: 16384, scale: 2 }), width: w };
}

export const NAME_ROWS = [9, 10, 11, 12, 13];

/** The chord name: gathers quickly, holds, then blows away from the right while the next one arrives. */
export class NameLine {
  constructor(setPalette) { this.setPalette = setPalette; this.cache = new Map(); this.list = []; this.row = 0; this.current = null; this.onDrop = null; }
  glyph(name) {
    let gl = this.cache.get(name);
    if (!gl) {
      gl = sample([{ text: name, x: 44, y: 142, px: 118 }], { w: measure(name, 118).width + 90, h: 200, ox: 0, oy: 0, points: 8192 });
      if (this.cache.size > 40) { // forget the oldest one that isn't on screen
        for (const [k, old] of this.cache) if (!this.list.some((n) => n.glyph === old)) { this.cache.delete(k); this.onDrop?.(old); break; }
      }
    } else this.cache.delete(name);
    this.cache.set(name, gl);
    return gl;
  }
  clearCache() { this.cache.clear(); }
  paint(item) {
    const c = chordColor(item.notes, item.velocity);
    this.setPalette(item.row, (x) => ({ lightness: 0.8, chroma: 0.1, hue: c.hue + c.spread * x }));
  }
  repaint() { for (const n of this.list) this.paint(n); }

  /** @param name text or null */
  show(name, notes, velocity, t) {
    const cur = this.current;
    if (cur && name === cur.name) { cur.notes = notes; cur.velocity = velocity; this.paint(cur); return; }
    if (cur) { cur.leaveAt = t; cur.quick = !!name; this.current = null; }
    if (!name) return;
    if (this.list.length >= NAME_ROWS.length) this.list.shift();
    const item = { name, notes, velocity, at: t, leaveAt: null, row: NAME_ROWS[this.row++ % NAME_ROWS.length], glyph: this.glyph(name), ripples: [] };
    this.paint(item);
    this.list.push(item);
    this.current = item;
  }
  strike(velocity, t) {
    const c = this.current;
    if (!c) return;
    c.ripples.push({ x: c.glyph.lo + Math.random() * (c.glyph.hi - c.glyph.lo), y: 70 + Math.random() * 60, at: t, strength: 0.3 + 0.7 * velocity });
    if (c.ripples.length > 6) c.ripples.shift();
  }
  items(t, energy, place) {
    this.list = this.list.filter((n) => n.leaveAt === null || t - n.leaveAt < (n.quick ? 1.25 : 2));
    return this.list.map((n) => ({
      ...place, glyph: n.glyph, row: n.row, size: 118, density: 2.6, gain: 0.62, scatter: 1,
      gather: [t - n.at, 0.05, 0.14], gatherFar: 34,
      blow: n.leaveAt === null ? null : [t - n.leaveAt, n.quick ? 0.35 : 0.75, n.quick ? 0.65 : 1, 150],
      ripples: n.ripples.map((r) => [r.x, r.y, t - r.at, r.strength]), rippleShape: [22, 1 + 2.4 * energy],
      shimmer: [0.08, 6, 3, 0.04], noise: 0.07,
    }));
  }
}
