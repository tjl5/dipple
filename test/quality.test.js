import test from 'node:test';
import assert from 'node:assert/strict';
import { Quality } from '../site/src/quality.js';

const run = (q, frames, cost) => { for (let i = 0; i < frames; i++) q.frame(cost(q.count)); return q.count; };

test('a fast computer keeps every grain', () => assert.equal(run(new Quality(700000), 2000, () => 16.7), 700000));

test('a slow one settles at a count it can draw, without going back and forth', () => {
  const q = new Quality(700000), cost = (n) => Math.max(16.7, n / 12000);
  run(q, 3000, cost);
  assert.ok(cost(q.count) <= 21, `${q.count}`);
  assert.ok(q.count > 100000);
  const seen = new Set(); for (let i = 0; i < 6000; i++) seen.add(q.frame(cost(q.count)));
  assert.ok(seen.size <= 3);
});

test('a capped frame rate does not cost grains for good', () => {
  const q = new Quality(700000);
  run(q, 45 * 4, () => 33.3);
  assert.equal(q.count, 700000);
});

test('coming back to the tab is not a slow frame', () => {
  const q = new Quality(700000);
  for (let i = 0; i < 300; i++) q.frame(i % 40 ? 16.7 : 900);
  assert.equal(q.count, 700000);
});
