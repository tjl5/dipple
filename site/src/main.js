import { Renderer } from './renderer.js';
import { PoolState } from './state.js';
import { Expression, VelocityEstimator } from './expression.js';
import { NoteHub, Keyboard, Midi, Pointers, chordNotes } from './input.js';
import { Synth } from './audio.js';
import { Piano } from './piano.js';
import { chordColor } from './color.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

const renderer = new Renderer($('pool'));
const pool = new PoolState((row, fn) => renderer.setPalette(row, fn), { reduced });
const expression = new Expression();
const synth = new Synth();
const piano = new Piano($('piano'));
renderer.onRestore = () => { pool.repaint(); resize(); };

let time = 0, view;
const count = 700000;

// --- notes: sound happens in the handler, visuals wait in this queue for the next frame
const queue = [];
const clock = () => (TEST ? time : performance.now() / 1000);
const hub = new NoteHub({ sound: synth, emit: (e) => queue.push(e), now: clock });
const estimator = new VelocityEstimator();
const estimate = () => estimator.next(clock());

let settleAt = Infinity, strikeAt = -9;
function drain() {
  for (const e of queue) {
    if (e.type === 'on') {
      expression.noteOn(e.note, e.velocity, time);
      pool.addDrop(expression.droplet(e.note, e.velocity));
      strikeAt = time;
      showChord();
    } else if (e.type === 'up') expression.noteOff(e.duration);
    // Fingers leave a chord one by one. Waiting a moment keeps it from flickering through smaller chords,
    // and gives very short notes time to be seen.
    else if (e.type === 'off') settleAt = Math.max(time + 0.09, strikeAt + 0.28);
    else if (e.type === 'pedal') { expression.pedal = e.down; if (!e.down) settleAt = Math.max(time + 0.09, strikeAt + 0.28); }
  }
  queue.length = 0;
  if (time >= settleAt) showChord();
}
function showChord() {
  settleAt = Infinity;
  const notes = hub.notes.size ? chordNotes(hub.notes) : [];
  const velocity = notes.reduce((s, n) => s + hub.notes.get(n).velocity, 0) / (notes.length || 1);
  pool.setNotes(notes, velocity, expression.activity);
  if (notes.length) pianoColour = chordColor(notes, velocity);
}
let pianoColour = null;

// --- events
const keyboard = new Keyboard(hub, estimate);
const midi = new Midi(hub, () => {});
const pointers = new Pointers(hub, estimate, (x, y) => piano.noteAt(x, y - (view.h - view.piano)));
const gesture = () => { synth.unlock(); if (midi.status === 'idle') midi.connect(); };
const releaseAll = () => { keyboard.down.clear(); pointers.release(); hub.releaseAll((s) => !s.startsWith('midi')); };

addEventListener('keydown', (e) => { if (!e.repeat && !e.metaKey && !e.ctrlKey) synth.unlock(); if (keyboard.keydown(e)) gesture(); });
addEventListener('keyup', (e) => keyboard.keyup(e));
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); hub.releaseAll(); } });
$('piano').addEventListener('pointerdown', (e) => {
  if (e.button) return;
  e.preventDefault();
  synth.unlock();
  if (pointers.down(e.pointerId, e.clientX, e.clientY)) $('piano').setPointerCapture(e.pointerId);
  gesture();
});
addEventListener('pointermove', (e) => pointers.move(e.pointerId, e.clientX, e.clientY));
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { synth.unlock(); pointers.up(e.pointerId); });

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
  const keys = coarse || w < 700 ? Math.min(150, Math.max(84, h * 0.17)) : h * 0.104;
  view = { dpr, w, h, piano: keys, cx: w / 2, cy: (h - keys) / 2, poolScale: Math.min(w / 720, (h - keys) / 645) };
  renderer.resize(w * dpr, h * dpr);
  piano.resize(w, keys, dpr, coarse);
}
addEventListener('resize', resize);
resize();

function simulate(dt) {
  time += dt;
  drain();
  expression.step(dt, time, hub.notes.size > 0);
  pool.step(dt, expression);
}
function draw(dt) {
  const { dpr } = view;
  piano.update(dt, new Set([...hub.notes].filter(([, n]) => n.releasedAt === null).map(([n]) => n)), pianoColour);
  renderer.render({ time: time + 40, flow: pool.flow,
    pool: { ...pool.uniforms(expression), x: view.cx * dpr, y: view.cy * dpr, scale: view.poolScale * dpr, count } });
}

midi.start();
if (TEST) {
  window.__piano = { noteOn: (n, v) => hub.noteOn('test', n, v), noteOff: (n) => hub.noteOff('test', n), skipIntro() {},
    step(ms) { for (let left = ms; left > 0; left -= 16) simulate(Math.min(16, left) / 1000); draw(ms / 1000); }, hub, synth, expression, pool };
  draw(0);
} else {
  let last = performance.now();
  const frame = (now) => { const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; simulate(dt); draw(dt); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
