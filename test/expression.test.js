import test from 'node:test';
import assert from 'node:assert/strict';
import { Expression, VelocityEstimator } from '../site/src/expression.js';

const run = (e, from, seconds, sounding) => { for (let t = 0; t < seconds; t += 0.016) e.step(0.016, from + t, sounding); };

test('harder playing gives more energy, and it shows within a tenth of a second', () => {
  const soft = new Expression(), hard = new Expression();
  soft.noteOn(60, 0.25, 0); hard.noteOn(60, 1, 0);
  run(soft, 0, 0.1); run(hard, 0, 0.1);
  assert.ok(hard.energy > 0.25, `${hard.energy}`);
  assert.ok(hard.energy > soft.energy * 3);
});

test('soft after hard is soft again', () => {
  const e = new Expression();
  e.noteOn(60, 1, 0); run(e, 0, 0.5); e.noteOff(0.5);
  e.noteOn(60, 0.25, 0.6); run(e, 0.6, 1);
  assert.ok(e.energy < 0.4, `${e.energy}`);
});

test('energy fades slowly while held, faster once released, slowest with the pedal', () => {
  const after = (pedal, held) => { const e = new Expression(); e.pedal = pedal; e.noteOn(60, 0.9, 0); if (!held) e.noteOff(0.5); run(e, 0, 2, held || pedal); return e.energy; };
  assert.ok(after(true, false) > after(false, true));
  assert.ok(after(false, true) > 0.45 && after(false, true) < 0.8);
  assert.ok(after(false, false) < 0.15);
});

test('energy never leaves 0..1', () => {
  const e = new Expression();
  for (let i = 0; i < 200; i++) { e.noteOn(40 + (i % 40), 1, i * 0.05); run(e, i * 0.05, 0.05); e.noteOff(0.05); assert.ok(e.energy >= 0 && e.energy <= 1); }
});

test('short notes make ripples that die fast, overlapping notes make long ones', () => {
  const short = new Expression(), smooth = new Expression();
  for (let i = 0; i < 8; i++) {
    short.noteOn(60 + i, 0.5, i * 0.4); short.noteOff(0.08);
    smooth.noteOn(60 + i, 0.5, i * 0.4); if (i) smooth.noteOff(0.45);
  }
  assert.ok(short.droplet(60, 0.5).decay > smooth.droplet(60, 0.5).decay * 1.6);
});

test('low notes ripple wide on the left, high notes fine on the right', () => {
  const e = new Expression(), low = e.droplet(30, 0.5), high = e.droplet(96, 0.5);
  assert.ok(low.x < 0 && high.x > 0);
  assert.ok(low.rings < high.rings && low.width > high.width);
});

test('fast playing raises activity', () => {
  const slow = new Expression(), fast = new Expression();
  for (let t = 0; t < 3; t += 0.1) { fast.noteOn(60, 0.5, t); fast.noteOff(0.09); run(fast, t, 0.1); }
  for (let t = 0; t < 3; t += 1) { slow.noteOn(60, 0.5, t); slow.noteOff(0.9); run(slow, t, 1); }
  assert.ok(fast.activity > 0.5 && slow.activity < 0.1);
});

test('estimated velocity starts near 0.45', () => {
  assert.ok(Math.abs(new VelocityEstimator().next(10) - 0.45) < 0.03);
});

test('estimated velocity rises with speed and with notes struck together, and falls after a pause', () => {
  const play = (gaps) => { const v = new VelocityEstimator(); let t = 0, out = v.next(0); for (const g of gaps) out = v.next(t += g); return out; };
  const slow = play([0.6, 0.6, 0.6]);
  assert.ok(play(Array(12).fill(0.1)) > slow + 0.15);
  assert.ok(play([0.6, 0.6, 0.6, 0.01, 0.01, 0.01]) > slow + 0.05);
  assert.ok(play([0.6, 0.6, 0.6, 5]) < slow - 0.05);
});

test('estimated velocity stays between 0.25 and 0.9', () => {
  const v = new VelocityEstimator();
  let t = 0;
  for (let i = 0; i < 300; i++) { t += i % 50 === 0 ? 20 : 0.02; const x = v.next(t); assert.ok(x >= 0.25 && x <= 0.9); }
});
