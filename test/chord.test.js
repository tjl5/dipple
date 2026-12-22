import test from 'node:test';
import assert from 'node:assert/strict';
import { chordName } from '../site/src/chord.js';

const on = (root, ...steps) => steps.map((s) => root + s);

test('every chord type the spec asks for, on every root', () => {
  const types = {
    '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
    7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], mMaj7: [0, 3, 7, 11], add9: [0, 4, 7, 14],
    9: [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], 11: [0, 4, 7, 10, 14, 17], m11: [0, 3, 7, 10, 14, 17], 13: [0, 4, 7, 10, 14, 21],
  };
  for (const [suffix, steps] of Object.entries(types)) for (let r = 48; r < 60; r++) {
    const name = chordName(on(r, ...steps));
    assert.equal(name?.replace(/^[A-G][#b]?/, ''), suffix, `${r} ${suffix} gave ${name}`);
    assert.equal(name[0], chordName([r])[0].replace('D', name[0] === 'C' ? 'C' : 'D').replace('A', name[0] === 'G' ? 'G' : 'A'));
  }
});

test('the reference chords', () => {
  assert.equal(chordName([48, 63, 67, 70, 74]), 'Cm9');
  assert.equal(chordName([60, 64, 67]), 'C');
  assert.equal(chordName([52, 64, 68, 71, 74]), 'E7');
  assert.equal(chordName([47, 62, 66, 69, 73, 76]), 'Bm11');
  assert.equal(chordName([69]), 'A');
  assert.equal(chordName([50, 66, 69, 72]), 'D7');
});

test('the bass decides between chords with the same notes', () => {
  assert.equal(chordName([48, 52, 55, 57]), 'C6');
  assert.equal(chordName([45, 48, 52, 55]), 'Am7');
  assert.equal(chordName([48, 51, 55, 57]), 'Cm6');
  assert.equal(chordName([45, 48, 51, 55]), 'Am7b5');
  assert.equal(chordName([48, 50, 55]), 'Csus2');
  assert.equal(chordName([55, 60, 62]), 'Gsus4');
});

test('inverted triads keep their name', () => {
  assert.equal(chordName([52, 55, 60]), 'C');
  assert.equal(chordName([55, 60, 64]), 'C');
  assert.equal(chordName([48, 52, 57]), 'Am');
});

test('a missing fifth is fine in bigger chords, not in triads', () => {
  assert.equal(chordName([48, 52, 58]), 'C7');
  assert.equal(chordName([48, 52, 59]), 'Cmaj7');
  assert.equal(chordName([48, 51, 58]), 'Cm7');
  assert.equal(chordName([48, 52, 58, 62]), 'C9');
  assert.equal(chordName([48, 51, 58, 62]), 'Cm9');
});

test('order and octave doublings make no difference', () => {
  assert.equal(chordName([67, 48, 60, 64, 72]), 'C');
});

test('no name: nothing held, two notes, clusters', () => {
  assert.equal(chordName([]), null);
  assert.equal(chordName([60, 67]), null);
  assert.equal(chordName([60, 61, 62]), null);
  assert.equal(chordName([60, 61, 62, 63, 64, 65]), null);
});

test('single notes in any octave', () => {
  assert.equal(chordName([60, 72]), 'C');
  assert.equal(chordName([66]), 'F#');
});
