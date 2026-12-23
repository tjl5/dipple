import { Renderer } from './renderer.js';
import { PoolState } from './state.js';
import { Expression, VelocityEstimator } from './expression.js';
import { NoteHub, Keyboard, Midi, Pointers, chordNotes } from './input.js';
import { Synth } from './audio.js';
import { Piano } from './piano.js';
import { chordColor, metalColor } from './color.js';
import { chordName } from './chord.js';
import { loadFont, logoGlyph, NameLine } from './text.js';
import { Controls } from './controls.js';
import { Credits } from './credits.js';
import { PopOut } from './popout.js';
import { Quality } from './quality.js';
import { Intro, PromptLine, PromptPicker, PROMPTS, TOUCH_PROMPTS, SOUND_PROMPT, METAL_ROW } from './intro.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
// Looked up once: the pop-out moves these elements to another document.
const parts = Object.fromEntries(['pool', 'piano', 'prompt', 'credit', 'heart', 'controls', 'away', 'back'].map((id) => [id, document.getElementById(id)]));
const $ = (id) => parts[id];
let win = window; // the window the page is showing in: this tab, or the pop-out
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

const storage = safeStorage();
let renderer, broken = null;
try { renderer = new Renderer($('pool')); } catch (e) {
  // No WebGL2: sound, keys and the piano still work, so carry on without the sand.
  broken = e;
  console.warn('Dipple: no sand,', e.message);
  renderer = { setPalette() {}, resize() {}, render() {}, freeGlyph() {} };
}
const pool = new PoolState((row, fn) => renderer.setPalette(row, fn), { reduced });
const expression = new Expression();
const synth = new Synth();
const piano = new Piano($('piano'));

const paintMetal = () => renderer.setPalette(METAL_ROW, metalColor);
paintMetal();
const names = new NameLine((row, fn) => renderer.setPalette(row, fn));
const credits = new Credits((row, fn) => renderer.setPalette(row, fn));
const line = new PromptLine((text) => { $('prompt').textContent = text; });
names.onDrop = line.onDrop = (glyph) => renderer.freeGlyph(glyph);
const intro = new Intro({ line, reduced, picker: new PromptPicker(coarse ? TOUCH_PROMPTS : PROMPTS, { storage }) });
renderer.onRestore = () => { pool.repaint(); names.repaint(); credits.tint.paint(); paintMetal(); resize(); };
function safeStorage() { try { return localStorage; } catch { return null; } }

let time = 0, view;
const quality = new Quality(coarse || Math.min(innerWidth, innerHeight) < 600 ? 280000 : 700000);
let playedAt = -9, movedAt = -9, delay = 0;

// --- notes: sound happens in the handler, visuals wait in this queue for the next frame
const queue = [];
const clock = () => (TEST ? time : performance.now() / 1000);
const hub = new NoteHub({ sound: synth, emit: (e) => { e.stamp = performance.now(); queue.push(e); }, now: clock });
const estimator = new VelocityEstimator();
const estimate = () => estimator.next(clock());

let settleAt = Infinity, strikeAt = -9;
function drain() {
  for (const e of queue) {
    playedAt = time;
    if (e.type === 'on') {
      delay = performance.now() - e.stamp;
      expression.noteOn(e.note, e.velocity, time);
      pool.addDrop(expression.droplet(e.note, e.velocity));
      // Playing sends the credit away. If it was covering the logo, go straight to the pool.
      if (intro.waiting && credits.hush.x > 0.5) intro.logo = null;
      closeCredits();
      credits.strike(e.velocity, time);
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
  if (notes.length || tinted) credits.tint.set(notes, velocity, time);
  tinted = notes.length > 0;
  // Fingers land a few ms apart; name the chord once they have all arrived.
  nameAt = time + (notes.length ? 0.04 : 0);
  if (notes.length) pianoColour = chordColor(notes, velocity);
}
let pianoColour = null, tinted = false;

// --- the heart
const heart = $('heart');
function openCredits() {
  credits.show(time);
  heart.setAttribute('aria-expanded', 'true');
  $('credit').textContent = 'Vibe coded by Alhasan';
}
function closeCredits() {
  if (!credits.open) return;
  credits.hide(time);
  heart.setAttribute('aria-expanded', 'false');
  $('credit').textContent = '';
}
heart.addEventListener('click', () => { if (credits.open) closeCredits(); else openCredits(); });
heart.addEventListener('pointerup', (e) => e.view.setTimeout(() => heart.blur(), 0)); // so Space sustains again
for (const [t, v] of [['pointerenter', 1], ['focus', 1], ['pointerleave', 0], ['blur', 0]]) heart.addEventListener(t, () => { credits.hover.target = v; });

// --- events
const keyboard = new Keyboard(hub, estimate);
const midi = new Midi(hub, (status, devices) => {
  controls.setMidi(status, devices);
  // Say it once someone is playing, not over the loading screen.
  if (status === 'denied' && !intro.waiting) controls.midiNote(status);
});
const controls = new Controls($('controls'), {
  muted: storage?.getItem('dipple.muted') === '1',
  onMute(m) { synth.unlock(); synth.setMuted(m); try { storage?.setItem('dipple.muted', m ? '1' : '0'); } catch { /* private window */ } },
  onPop() {
    if (popout.win) return popout.close();
    synth.unlock();
    popout.open().catch(() => controls.say('The pop-out window couldn’t open. Click the button again to retry.'));
    if (midi.status === 'idle') midi.connect(); // the browser asks in the tab, so ask before attention leaves it
  },
  onMidi() { if (midi.status === 'denied') controls.midiNote('denied'); else midi.connect(); },
});
synth.setMuted(controls.muted);
const pointers = new Pointers(hub, estimate, (x, y) => piano.noteAt(x, y - (view.h - view.piano)));
let first = true;
const gesture = () => {
  synth.unlock();
  if (midi.status === 'idle') midi.connect();
  else if (first) controls.midiNote(midi.status);
  first = false;
};
const releaseAll = () => { keyboard.down.clear(); pointers.release(); hub.releaseAll((s) => !s.startsWith('midi')); };

// Everything that listens to a whole window. The tab and the pop-out each get their own set.
function listen(w) {
  const addEventListener = w.addEventListener.bind(w);
  addEventListener('pointerdown', (e) => { if (!heart.contains(e.target)) closeCredits(); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape') closeCredits(); });
  addEventListener('keydown', (e) => { if (!e.repeat && !e.metaKey && !e.ctrlKey) synth.unlock(); if (keyboard.keydown(e) || (intro.waiting && keyboard.playAny(e))) gesture(); });
  addEventListener('keyup', (e) => keyboard.keyup(e));
  addEventListener('blur', releaseAll);
  w.document.addEventListener('visibilitychange', () => { if (w === win && w.document.hidden) { releaseAll(); hub.releaseAll(); } });
  // On the loading screen the whole window is the instrument: left is low, right is high.
  addEventListener('pointerdown', (e) => {
    if (w !== win || e.button || !intro.waiting || e.target.closest?.('button')) return;
    synth.unlock();
    const scale = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
    hub.noteOn('tap:' + e.pointerId, scale[Math.min(15, Math.floor((e.clientX / view.w) * 16))], estimate());
    taps.add(e.pointerId);
    gesture();
  }, true);
  addEventListener('pointermove', (e) => { if (w !== win) return; movedAt = time; pointers.move(e.pointerId, e.clientX, e.clientY); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { synth.unlock(); pointers.up(e.pointerId); if (taps.delete(e.pointerId)) hub.releaseAll((s) => s === 'tap:' + e.pointerId); });
  addEventListener('resize', () => { if (w === win) resize(); });
}
const taps = new Set();
$('piano').addEventListener('pointerdown', (e) => {
  if (e.button || taps.has(e.pointerId)) return;
  e.preventDefault();
  synth.unlock();
  if (pointers.down(e.pointerId, e.clientX, e.clientY)) $('piano').setPointerCapture(e.pointerId);
  gesture();
});

function resize() {
  const dpr = Math.min(win.devicePixelRatio || 1, 2), w = win.innerWidth, h = win.innerHeight;
  const keys = coarse || w < 700 ? Math.min(150, Math.max(84, h * 0.17)) : h * 0.104;
  const fit = Math.min(w / 1280, h / 720), textScale = Math.min(w / 780, h / 720);
  view = {
    dpr, w, h, piano: keys, cx: w / 2, cy: (h - keys) / 2, poolScale: Math.min(w / 720, (h - keys) / 645),
    textScale, promptScale: Math.max(textScale, 0.62), nameScale: Math.max(fit, 0.52),
    promptY: (h - keys) / 2 + Math.max(300 * textScale, 170), lowPromptY: h - keys - 26,
  };
  const h0 = $('heart').getBoundingClientRect();
  view.heart = { x: h0.left + h0.width / 2, y: h0.top + h0.height / 2 };
  renderer.resize(w * dpr, h * dpr);
  piano.resize(w, keys, dpr, coarse);
}
listen(window);
resize();

const popout = new PopOut({
  button: controls.pop, away: $('away'),
  onMove(w) {
    releaseAll();
    win = w;
    if (w !== window) listen(w);
    controls.setFloating(w !== window);
    movedAt = time; // show the buttons for a moment
    resize();
    startFrames();
  },
});
$('back').onclick = () => popout.close();

function simulate(dt) {
  time += dt;
  drain();
  intro.step(time);
  soundPrompt();
  expression.step(dt, time, hub.notes.size > 0);
  pool.step(dt, expression);
  credits.step(dt, time);
}
// If MIDI plays before the browser allows sound, say so until it does. The visuals carry on regardless.
function soundPrompt() {
  const need = !intro.waiting && time > intro.openAt && synth.ctx && !synth.running && !synth.unlocking && !synth.muted;
  if (need && !asking) line.show(SOUND_PROMPT, time, true);
  else if (!need && asking) line.hide(time);
  asking = need;
}
let asking = false, pianoOpacity = -1, loop = 0;

// Graphics can be taken away (sleep, driver reset). It normally comes back by itself.
$('pool').addEventListener('webglcontextlost', () => setTimeout(() => { if (renderer.lost) controls.say('The graphics stopped. Reload to bring the pool back.', Infinity); }, 4000));

const stats = params.has('stats') && document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'stats' }));
let fps = 60, statsAt = 0;
function showStats(ms) {
  fps += (1000 / Math.max(ms, 1) - fps) * 0.05;
  if (time - statsAt < 0.25) return;
  statsAt = time;
  stats.textContent = `${fps.toFixed(0)} fps\n${quality.count.toLocaleString('en')} grains\nkey to next frame ${delay.toFixed(1)} ms\nsound output ${synth.running ? (synth.latency * 1000).toFixed(0) + ' ms' : synth.ctx?.state ?? 'none'}\nMIDI ${midi.status}`;
}

function draw(dt) {
  const { dpr } = view, open = intro.opening(time);
  const opacity = open ? open.piano : 0;
  if (opacity !== pianoOpacity) { $('piano').style.opacity = pianoOpacity = opacity; }
  piano.update(dt, new Set([...hub.notes].filter(([, n]) => n.releasedAt === null).map(([n]) => n)), pianoColour);
  // Buttons stay while waiting, show when the mouse moves, and get out of the way of playing.
  controls.setVisible(intro.waiting || (!hub.notes.size && time - playedAt > 2.5 && time - movedAt < 6), credits.open);
  const count = quality.count;
  const sand = open && { ...pool.uniforms(expression, open.reveal), x: view.cx * dpr, y: view.cy * dpr, scale: view.poolScale * dpr, count };
  const rest = 1 - credits.hush.x;   // everything else steps back while the credit is up
  if (sand) sand.dim = (sand.dim + open.flash) * (0.1 + 0.9 * rest);
  renderer.render({
    time: time + 40, flow: pool.flow, quality: count / quality.max, motion: reduced ? 0.35 : 1, pool: sand,
    texts: [...intro.items(time, view, rest), ...line.items(time, view, rest), ...credits.items(time, view, expression.energy), ...names.items(time, expression.energy, { x: 0, y: 0, scale: view.nameScale * dpr })],
  });
}

midi.start();
if (broken) { document.body.classList.add('plain'); intro.skip(0); controls.say('This browser can’t draw the sand (WebGL2 is off), but you can still play.', Infinity); }
const ready = loadFont(() => { names.clearCache(); credits.lines = credits.openedAt === null ? null : credits.lines; }).then(() => { if (intro.waiting) intro.begin(logoGlyph(), time); });
if (TEST) {
  window.__piano = { noteOn: (n, v) => hub.noteOn('test', n, v), noteOff: (n) => hub.noteOff('test', n), skipIntro() { intro.skip(time); pool.openAt = 0; }, ready, intro, renderer, credits,
    step(ms) { for (let left = ms; left > 0; left -= 16) simulate(Math.min(16, left) / 1000); draw(ms / 1000); }, hub, synth, expression, pool };
  draw(0);
} else {
  startFrames();
}
// Frames come from the window on screen: a hidden tab gets none, but the pop-out in front of it does.
function startFrames() {
  if (TEST) return draw(0);
  const w = win, mine = ++loop; // only the newest loop runs, even if a hidden tab wakes with an old frame waiting
  let last = null; // each window's clock starts at a different moment, so never compare across a move
  const frame = (now) => {
    if (mine !== loop) return;
    const ms = last === null ? 0 : now - last;
    last = now;
    if (ms && intro.openAt !== null && !w.document.hidden) quality.frame(ms);
    if (stats && ms) showStats(ms);
    const dt = Math.max(0, Math.min(0.1, ms / 1000));
    simulate(dt); draw(dt);
    w.requestAnimationFrame(frame);
  };
  w.requestAnimationFrame(frame);
}
