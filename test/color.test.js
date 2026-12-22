import test from 'node:test';
import assert from 'node:assert/strict';
import { chordColor, metalColor, spikeCount } from '../site/src/color.js';

const near = (a, b, tol = 0.06) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test('matches the colours in the reference stills', () => {
  for (const [notes, vel, hue, spread] of [
    [[69], 0.25, 90, 0],
    [[60, 64, 67], 0.45, 45, 75],
    [[52, 64, 68, 71, 74], 1, 129.9, 110.1],
    [[47, 62, 66, 69, 73, 76], 0.6, 135, -75],
  ]) {
    const c = chordColor(notes, vel);
    near(c.hue, hue);
    near(c.spread, spread);
  }
});

test('order of key presses does not change the colour', () => {
  assert.deepEqual(chordColor([60, 64, 67], 0.5), chordColor([67, 60, 64], 0.5));
});

test('symmetric chords fall back to the lowest note', () => {
  near(chordColor([60, 64, 68], 0.5).hue, 0);       // C aug
  near(chordColor([60, 63, 66, 69], 0.5).hue, 0);   // C dim7
  near(chordColor([62, 68], 0.5).hue, 60);          // D-G# tritone
});

test('no notes gives no colour', () => assert.equal(chordColor([], 0.5), null));

test('spikes count distinct notes, ignoring octaves', () => {
  assert.equal(spikeCount([60]), 0);
  assert.equal(spikeCount([60, 67]), 0);
  assert.equal(spikeCount([48, 60, 64, 67]), 3);
  assert.equal(spikeCount([48, 63, 67, 70, 74]), 5);
});

test('metal runs from gold to bronze and stays in range', () => {
  assert.deepEqual(metalColor(-1), { lightness: 0.84, chroma: 0.14, hue: 84 });
  assert.equal(metalColor(2).hue, 56);
  near(metalColor(0.15).hue, 80);
});
