import { Renderer } from './renderer.js';
import { PoolState } from './state.js';
import { Expression, VelocityEstimator } from './expression.js';
import { NoteHub, Keyboard, Midi, Pointers, chordNotes } from './input.js';
import { Synth } from './audio.js';
import { Piano } from './piano.js';
import { chordColor, metalColor } from './color.js';
import { chordName } from './chord.js';
import { loadFont, logoGlyph, NameLine } from './text.js';
import { Intro, PromptLine, PromptPicker, PROMPTS, TOUCH_PROMPTS, SOUND_PROMPT, METAL_ROW } from './intro.js';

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

const paintMetal = () => renderer.setPalette(METAL_ROW, metalColor);
paintMetal();
const names = new NameLine((row, fn) => renderer.setPalette(row, fn));
const line = new PromptLine((text) => { $('prompt').textContent = text; });
names.onDrop = line.onDrop = (glyph) => renderer.freeGlyph(glyph);
const intro = new Intro({ line, reduced, picker: new PromptPicker(coarse ? TOUCH_PROMPTS : PROMPTS, { storage: safeStorage() }) });
renderer.onRestore = () => { pool.repaint(); names.repaint(); paintMetal(); resize(); };
function safeStorage() { try { return localStorage; } catch { return null; } }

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
      if (intro.strike(e.velocity, Math.min(1, Math.max(-1, (e.note - 64) / 30)), time)) pool.openAt = intro.openAt + 0.45;
      names.strike(e.velocity, time);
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
  if (time >= nameAt) { nameAt = Infinity; names.show(chordName(shown.notes), shown.notes, shown.velocity, time); }
}
let nameAt = Infinity, shown = { notes: [], velocity: 0 };
function showChord() {
  settleAt = Infinity;
  const notes = hub.notes.size ? chordNotes(hub.notes) : [];
  const velocity = notes.reduce((s, n) => s + hub.notes.get(n).velocity, 0) / (notes.length || 1);
  pool.setNotes(notes, velocity, expression.activity);
  shown = { notes, velocity };
  // Fingers land a few ms apart; name the chord once they have all arrived.
  nameAt = time + (notes.length ? 0.04 : 0);
  if (notes.length) pianoColour = chordColor(notes, velocity);
}
let pianoColour = null;

// --- events
const keyboard = new Keyboard(hub, estimate);
const midi = new Midi(hub, () => {});
const pointers = new Pointers(hub, estimate, (x, y) => piano.noteAt(x, y - (view.h - view.piano)));
const gesture = () => { synth.unlock(); if (midi.status === 'idle') midi.connect(); };
const releaseAll = () => { keyboard.down.clear(); pointers.release(); hub.releaseAll((s) => !s.startsWith('midi')); };

addEventListener('keydown', (e) => { if (!e.repeat && !e.metaKey && !e.ctrlKey) synth.unlock(); if (keyboard.keydown(e) || (intro.waiting && keyboard.playAny(e))) gesture(); });
addEventListener('keyup', (e) => keyboard.keyup(e));
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); hub.releaseAll(); } });
// On the loading screen the whole window is the instrument: left is low, right is high.
addEventListener('pointerdown', (e) => {
  if (e.button || !intro.waiting || e.target.closest?.('button')) return;
  synth.unlock();
  const scale = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
  hub.noteOn('tap:' + e.pointerId, scale[Math.min(15, Math.floor((e.clientX / view.w) * 16))], estimate());
  taps.add(e.pointerId);
  gesture();
}, true);
const taps = new Set();
$('piano').addEventListener('pointerdown', (e) => {
  if (e.button || taps.has(e.pointerId)) return;
  e.preventDefault();
  synth.unlock();
  if (pointers.down(e.pointerId, e.clientX, e.clientY)) $('piano').setPointerCapture(e.pointerId);
  gesture();
});
addEventListener('pointermove', (e) => pointers.move(e.pointerId, e.clientX, e.clientY));
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { synth.unlock(); pointers.up(e.pointerId); if (taps.delete(e.pointerId)) hub.releaseAll((s) => s === 'tap:' + e.pointerId); });

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
  const keys = coarse || w < 700 ? Math.min(150, Math.max(84, h * 0.17)) : h * 0.104;
  const fit = Math.min(w / 1280, h / 720), textScale = Math.min(w / 780, h / 720);
  view = {
    dpr, w, h, piano: keys, cx: w / 2, cy: (h - keys) / 2, poolScale: Math.min(w / 720, (h - keys) / 645),
    textScale, promptScale: Math.max(textScale, 0.62), nameScale: Math.max(fit, 0.52),
    promptY: (h - keys) / 2 + Math.max(300 * textScale, 170), lowPromptY: h - keys - 26,
  };
  renderer.resize(w * dpr, h * dpr);
  piano.resize(w, keys, dpr, coarse);
}
addEventListener('resize', resize);
resize();

function simulate(dt) {
  time += dt;
  drain();
  intro.step(time);
  soundPrompt();
  expression.step(dt, time, hub.notes.size > 0);
  pool.step(dt, expression);
}
// If MIDI plays before the browser allows sound, say so until it does. The visuals carry on regardless.
function soundPrompt() {
  const need = !intro.waiting && time > intro.openAt && synth.ctx && !synth.running && !synth.unlocking && !synth.muted;
  if (need && !asking) line.show(SOUND_PROMPT, time, true);
  else if (!need && asking) line.hide(time);
  asking = need;
}
let asking = false, pianoOpacity = -1;

function draw(dt) {
  const { dpr } = view, open = intro.opening(time);
  const opacity = open ? open.piano : 0;
  if (opacity !== pianoOpacity) { $('piano').style.opacity = pianoOpacity = opacity; }
  piano.update(dt, new Set([...hub.notes].filter(([, n]) => n.releasedAt === null).map(([n]) => n)), pianoColour);
  const sand = open && { ...pool.uniforms(expression, open.reveal), x: view.cx * dpr, y: view.cy * dpr, scale: view.poolScale * dpr, count };
  if (sand) sand.dim += open.flash;
  renderer.render({
    time: time + 40, flow: pool.flow, quality: 1, motion: reduced ? 0.35 : 1, pool: sand,
    texts: [...intro.items(time, view), ...line.items(time, view), ...names.items(time, expression.energy, { x: 0, y: 0, scale: view.nameScale * dpr })],
  });
}

midi.start();
const ready = loadFont(() => names.clearCache()).then(() => intro.begin(logoGlyph(), time));
if (TEST) {
  window.__piano = { noteOn: (n, v) => hub.noteOn('test', n, v), noteOff: (n) => hub.noteOff('test', n), skipIntro() { intro.skip(time); pool.openAt = 0; }, ready, intro,
    step(ms) { for (let left = ms; left > 0; left -= 16) simulate(Math.min(16, left) / 1000); draw(ms / 1000); }, hub, synth, expression, pool };
  draw(0);
} else {
  let last = performance.now();
  const frame = (now) => { const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; simulate(dt); draw(dt); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
