// Chord colour algorithm. No presets: colour is computed from the held notes.
// Hues are OKLCH degrees. Each pitch class sits on the circle of fifths.
const EPS = 1e-6;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mod = (x, n) => ((x % n) + n) % n;

export const pitchHue = (note) => 30 * mod(7 * note, 12);

/**
 * @param {number[]} notes MIDI note numbers. Octave doublings count, so they pull the average.
 * @param {number} velocity average velocity, 0..1
 * @returns {{hue:number, spread:number, lightness:number, chroma:number}|null}
 *   centre hue = hue; edge hue = hue + spread (signed, -180..180)
 */
export function chordColor(notes, velocity) {
  if (!notes.length) return null;
  const sorted = [...notes].sort((a, b) => a - b);
  let x = 0, y = 0;
  for (const n of sorted) {
    const a = (pitchHue(n) * Math.PI) / 180;
    x += Math.cos(a);
    y += Math.sin(a);
  }
  // Symmetric chords (tritone, augmented, dim7) cancel out: the lowest note decides.
  const hue = Math.hypot(x, y) / sorted.length < EPS
    ? pitchHue(sorted[0])
    : mod((Math.atan2(y, x) * 180) / Math.PI, 360);
  let spread = 0;
  for (const n of sorted) {
    const d = mod(pitchHue(n) - hue + 180, 360) - 180;
    if (Math.abs(d) > Math.abs(spread) + EPS) spread = d; // on a tie the lower note wins
  }
  const mean = sorted.reduce((s, n) => s + n, 0) / sorted.length;
  return {
    hue,
    spread,
    lightness: clamp(0.7 + (mean - 60) * 0.006, 0.58, 0.84),
    chroma: 0.1 + 0.08 * clamp(velocity, 0, 1),
  };
}

/** Number of spikes: distinct pitch classes. 0 means round (one or two notes). */
export function spikeCount(notes) {
  const n = new Set(notes.map((m) => mod(m, 12))).size;
  return n < 3 ? 0 : n;
}

/** Gold to bronze, used only by the logo, the prompts and the resting pool. p runs 0..1. */
const METAL = [
  [0, 0.84, 0.14, 84],
  [0.3, 0.77, 0.135, 76],
  [0.65, 0.65, 0.12, 65],
  [1, 0.53, 0.1, 56],
];
export function metalColor(p) {
  const x = clamp(p, 0, 1);
  const i = Math.max(1, METAL.findIndex((s) => s[0] >= x));
  const a = METAL[i - 1], b = METAL[i];
  const f = (x - a[0]) / (b[0] - a[0]);
  const at = (k) => a[k] + (b[k] - a[k]) * f;
  return { lightness: at(1), chroma: at(2), hue: at(3) };
}
