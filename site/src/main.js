import { Renderer } from './renderer.js';
import { PoolState } from './state.js';
import { Expression } from './expression.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const canvas = document.getElementById('pool');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new Renderer(canvas);
const pool = new PoolState((row, fn) => renderer.setPalette(row, fn), { reduced });
const expression = new Expression();
renderer.onRestore = () => { pool.repaint(); resize(); };

let time = 0, view;
const count = 700000;
const held = new Map();

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
  const piano = h * 0.104;
  view = { dpr, w, h, cx: w / 2, cy: (h - piano) / 2, poolScale: Math.min(w / 720, (h - piano) / 645) };
  renderer.resize(w * dpr, h * dpr);
}
addEventListener('resize', resize);
resize();

function simulate(dt) {
  time += dt;
  expression.step(dt, time, held.size > 0);
  pool.step(dt, expression);
}
function draw() {
  const { dpr } = view;
  renderer.render({ time: time + 40, flow: pool.flow,
    pool: { ...pool.uniforms(expression), x: view.cx * dpr, y: view.cy * dpr, scale: view.poolScale * dpr, count } });
}
function noteOn(note, vel) {
  held.set(note, vel);
  expression.noteOn(note, vel, time);
  pool.addDrop(expression.droplet(note, vel));
  sync();
}
function noteOff(note) { held.delete(note); expression.noteOff(1); sync(); }
function sync() {
  const v = [...held.values()];
  pool.setNotes([...held.keys()], v.reduce((a, b) => a + b, 0) / (v.length || 1), expression.activity);
}

if (TEST) {
  window.__piano = { noteOn, noteOff, skipIntro() {},
    step(ms) { for (let left = ms; left > 0; left -= 16) simulate(Math.min(16, left) / 1000); draw(); } };
  draw();
} else {
  let last = performance.now();
  const frame = (now) => { simulate(Math.min(0.1, (now - last) / 1000)); last = now; draw(); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
