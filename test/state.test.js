import test from 'node:test';
import assert from 'node:assert/strict';
import { PoolState, Spring } from '../site/src/state.js';
import { Expression } from '../site/src/expression.js';

const make = () => ({ pool: new PoolState(() => {}), ex: new Expression() });
const run = ({ pool, ex }, s) => { for (let t = 0; t < s; t += 0.016) pool.step(0.016, ex); };

test('springs settle without overshooting, even with a huge time step', () => {
  const s = new Spring(); s.target = 1;
  for (let i = 0; i < 300; i++) assert.ok(s.step(0.016, 6) <= 1);
  const big = new Spring(); big.target = 1; big.step(5, 6);
  assert.ok(Math.abs(big.x - 1) < 1e-6);
});

test('changing chord crossfades whole spike counts and never overfills', () => {
  const m = make();
  m.pool.setNotes([60, 64, 67], 0.5); run(m, 1.5);
  m.pool.setNotes([52, 64, 68, 71, 74], 0.5); run(m, 0.2);
  const w = m.pool.weights.map((s) => s.x), sum = w.reduce((a, b) => a + b);
  assert.ok(w[0] > 0.05 && w[1] > 0.05, 'both shapes present halfway');
  assert.ok(sum > 0.9 && sum < 1.05, `${sum}`);
});

test('released pool goes back to round gold in about two seconds', () => {
  const m = make();
  m.pool.setNotes([60, 64, 67], 0.8); run(m, 2); m.pool.setNotes([], 0); run(m, 2.4);
  assert.ok(m.pool.weights[0].x < 0.06);
  run(m, 2);
  assert.equal(m.pool.layers.length, 1);
});

test('notes of one chord landing a few ms apart share one gradient', () => {
  const m = make();
  m.pool.setNotes([60], 0.5); run(m, 0.02); m.pool.setNotes([60, 64], 0.5); run(m, 0.02); m.pool.setNotes([60, 64, 67], 0.5);
  assert.equal(m.pool.layers.length, 2);
});

test('fast changes layer up to a limit', () => {
  const m = make();
  for (let i = 0; i < 40; i++) { m.pool.setNotes([48 + i], 0.5); run(m, 0.1); }
  assert.ok(m.pool.layers.length <= 8);
  assert.equal(new Set(m.pool.layers.map((l) => l.row)).size, m.pool.layers.length);
});
