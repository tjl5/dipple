// The faint outlined piano. A plain 2D canvas that is only redrawn when a key changes.
const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (n) => BLACK.has(n % 12);

/** Which notes fit: all 88 on a computer, whole octaves around middle C when that would make keys too thin to hit. */
export function keyRange(width, coarse = false) {
  const least = coarse ? 26 : 13;
  if (width / 52 >= least) return [21, 108];
  const octaves = Math.max(1, Math.min(6, Math.floor(width / (7 * least))));
  const low = 60 - 12 * Math.floor(octaves / 2);
  return [low, low + 12 * octaves - 1];
}

export function layoutKeys(width, height, [low, high]) {
  const whites = [], blacks = [];
  let count = 0;
  for (let n = low; n <= high; n++) if (!isBlack(n)) count++;
  const w = width / count;
  let i = 0;
  for (let n = low; n <= high; n++) {
    if (isBlack(n)) blacks.push({ note: n, x: i * w - w * 0.3, w: w * 0.6, h: height * 0.6 });
    else whites.push({ note: n, x: i++ * w, w, h: height });
  }
  return { whites, blacks };
}

export class Piano {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.glow = new Map();     // note -> 0..1
    this.colour = null;
    this.dirty = true;
  }
  resize(width, height, dpr, coarse) {
    this.width = width; this.height = height; this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr);
    this.canvas.style.height = height + 'px';
    this.range = keyRange(width, coarse);
    this.keys = layoutKeys(width, height, this.range);
    this.dirty = true;
  }
  /** Position measured from the piano's own top left corner. */
  noteAt(x, y) {
    if (x < 0 || x >= this.width) return null;
    const hit = (k) => x >= k.x && x < k.x + k.w && y < k.h;
    return (this.keys.blacks.find(hit) || this.keys.whites.find((k) => x >= k.x && x < k.x + k.w))?.note ?? null;
  }
  /** @param pressed notes that are down now  @param colour from chordColor(), or null */
  update(dt, pressed, colour) {
    if (colour && (!this.colour || colour.hue !== this.colour.hue || colour.chroma !== this.colour.chroma)) { this.colour = colour; this.dirty = true; }
    for (const n of pressed) if (this.glow.get(n) !== 1) { this.glow.set(n, 1); this.dirty = true; }
    for (const [n, v] of this.glow) if (!pressed.has(n)) {
      const next = v - dt / 0.35;
      if (next > 0) this.glow.set(n, next); else this.glow.delete(n);
      this.dirty = true;
    }
    if (this.dirty) this.draw();
  }
  draw() {
    this.dirty = false;
    const { g, dpr } = this, c = this.colour, px = 1 / dpr;
    const lit = (a) => (c ? `oklch(${c.lightness} ${c.chroma} ${c.hue} / ${a})` : 'transparent');
    const box = (k, v) => {
      const x = Math.round(k.x * dpr) / dpr + px / 2, y = px / 2, w = Math.round((k.x + k.w) * dpr) / dpr - Math.round(k.x * dpr) / dpr, h = k.h;
      if (isBlack(k.note)) { g.fillStyle = '#070708'; g.fillRect(x, y, w, h); }
      if (v) { g.fillStyle = lit(0.15 * v); g.fillRect(x, y, w, h); }
      g.strokeStyle = 'rgb(38 38 42)'; g.strokeRect(x, y, w, h + (isBlack(k.note) ? 0 : 4));
      if (v) { g.strokeStyle = lit(0.62 * v); g.strokeRect(x, y, w, h + (isBlack(k.note) ? 0 : 4)); }
    };
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.width, this.height);
    g.lineWidth = Math.max(px, 0.75);
    for (const k of this.keys.whites) if (!this.glow.has(k.note)) box(k, 0);
    for (const k of this.keys.whites) if (this.glow.has(k.note)) box(k, this.glow.get(k.note));
    for (const k of this.keys.blacks) box(k, this.glow.get(k.note) || 0);
  }
}
