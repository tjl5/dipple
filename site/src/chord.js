// Names chords from held notes.
// [suffix, intervals, intervals that may be missing]. Earlier entries win ties.
const FIFTH = [7];
const TYPES = [
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]],
  ['7', [0, 4, 7, 10], FIFTH], ['maj7', [0, 4, 7, 11], FIFTH], ['m7', [0, 3, 7, 10], FIFTH], ['mMaj7', [0, 3, 7, 11], FIFTH],
  ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['6', [0, 4, 7, 9], FIFTH], ['m6', [0, 3, 7, 9], FIFTH],
  ['add9', [0, 2, 4, 7], FIFTH], ['madd9', [0, 2, 3, 7], FIFTH], ['7sus4', [0, 5, 7, 10]], ['aug7', [0, 4, 8, 10]],
  ['9', [0, 2, 4, 7, 10], FIFTH], ['maj9', [0, 2, 4, 7, 11], FIFTH], ['m9', [0, 2, 3, 7, 10], FIFTH],
  ['7b9', [0, 1, 4, 7, 10], FIFTH], ['7#9', [0, 3, 4, 7, 10], FIFTH], ['6/9', [0, 2, 4, 7, 9], FIFTH],
  ['11', [0, 2, 4, 5, 7, 10], [7, 4, 2]], ['m11', [0, 2, 3, 5, 7, 10], [7, 2]],
  ['13', [0, 2, 4, 5, 7, 9, 10], [7, 5, 2]], ['maj13', [0, 2, 4, 5, 7, 9, 11], [7, 5, 2]],
];
const MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

const TABLE = TYPES.map(([suffix, notes, loose = []]) => {
  const bits = notes.reduce((b, n) => b | (1 << n), 0);
  return { suffix, bits, loose: loose.reduce((b, n) => b | (1 << n), 0), size: notes.length };
});
const popcount = (b) => { let n = 0; for (; b; b &= b - 1) n++; return n; };

/** @param {number[]} notes MIDI notes @returns {string|null} "Cm9", "A" for a single note, or null */
export function chordName(notes) {
  if (!notes.length) return null;
  const bass = Math.min(...notes) % 12;
  const classes = [...new Set(notes.map((n) => n % 12))];
  if (classes.length === 1) return MAJOR[bass];
  if (classes.length === 2) return null;
  let best = null;
  for (const root of classes) {
    const bits = classes.reduce((b, c) => b | (1 << ((c - root + 12) % 12)), 0);
    for (const type of TABLE) {
      const missing = type.bits & ~bits;
      if (bits & ~type.bits || missing & ~type.loose) continue;
      const gone = popcount(missing);
      if (gone > 2 || classes.length < 3) continue;
      // Complete beats incomplete; then the bass note is the likeliest root. Triads keep their name when inverted.
      const cost = gone + (root === bass ? 0 : type.size === 3 ? 0.5 : 1.5);
      if (!best || cost < best.cost) best = { cost, root, suffix: type.suffix };
    }
  }
  if (!best) return null;
  const minor = /^m(?!aj)|^dim/.test(best.suffix);
  return (minor ? MINOR : MAJOR)[best.root] + best.suffix;
}
