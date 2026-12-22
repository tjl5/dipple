import test from 'node:test';
import assert from 'node:assert/strict';
import { NoteHub, Keyboard, Midi, Pointers, parseMidi, chordNotes } from '../site/src/input.js';

function rig() {
  const log = [], events = [];
  let t = 0;
  const hub = new NoteHub({
    sound: { noteOn: (n, v) => log.push(`on ${n}`), noteOff: (n) => log.push(`off ${n}`) },
    emit: (e) => { events.push(e); log.push(`draw ${e.type}`); }, now: () => t,
  });
  return { hub, log, events, sounds: () => log.filter((x) => !x.startsWith('draw')), tick: (s) => { t += s; } };
}
const key = (code, more = {}) => ({ code, preventDefault() { this.prevented = true; }, ...more });

test('sound starts before anything visual is queued', () => {
  const r = rig(); r.hub.noteOn('a', 60, 0.5);
  assert.deepEqual(r.log, ['on 60', 'draw on']);
});

test('keys are chromatic from C and ignore repeats', () => {
  const r = rig(), k = new Keyboard(r.hub, () => 0.5);
  for (const c of ['KeyA', 'KeyW', 'KeyK', 'Quote']) k.keydown(key(c));
  k.keydown(key('KeyA', { repeat: true })); k.keydown(key('KeyA'));
  assert.deepEqual(r.sounds(), ['on 60', 'on 61', 'on 72', 'on 77']);
});

test('changing octave while a key is held still releases the right note', () => {
  const r = rig(), k = new Keyboard(r.hub, () => 0.5);
  k.keydown(key('KeyA')); k.keydown(key('KeyX')); k.keyup(key('KeyA')); k.keydown(key('KeyA'));
  assert.deepEqual(r.sounds(), ['on 60', 'off 60', 'on 72']);
});

test('nothing plays with Cmd, Ctrl or Option, and pressing Cmd lets go of everything', () => {
  const r = rig(), k = new Keyboard(r.hub, () => 0.5);
  for (const m of ['metaKey', 'ctrlKey', 'altKey']) { const e = key('KeyS', { [m]: true }); assert.equal(k.keydown(e), false); assert.ok(!e.prevented, 'shortcuts keep working'); }
  k.keydown(key('KeyA')); k.keydown(key('Space')); k.keydown(key('MetaLeft'));
  assert.deepEqual(r.sounds(), ['on 60', 'off 60']);
  assert.equal(r.hub.pedal, false);
  k.keyup(key('KeyA')); k.keydown(key('KeyA'));
  assert.deepEqual(r.sounds(), ['on 60', 'off 60', 'on 60']);
});

test('space sustains, stops the page scrolling, and still presses a focused button', () => {
  const r = rig(), k = new Keyboard(r.hub, () => 0.5), space = key('Space');
  k.keydown(space); assert.ok(space.prevented);
  k.keydown(key('KeyA')); k.keyup(key('KeyA'));
  assert.deepEqual(r.sounds(), ['on 60']);
  k.keyup(key('Space'));
  assert.deepEqual(r.sounds(), ['on 60', 'off 60']);
  const onButton = key('Space', { target: { closest: () => ({}) } });
  k.keydown(onButton); assert.ok(!onButton.prevented); assert.equal(r.hub.pedal, false);
});

test('two sources holding one note: it sounds until both let go', () => {
  const r = rig();
  r.hub.noteOn('a', 60, 0.5); r.hub.noteOn('b', 60, 0.5); r.hub.noteOff('a', 60);
  assert.ok(!r.log.includes('off 60'));
  r.hub.noteOff('b', 60); assert.ok(r.log.includes('off 60'));
});

test('two pedals: notes ring until both are up', () => {
  const r = rig();
  r.hub.setPedal('a', true); r.hub.setPedal('b', true); r.hub.noteOn('k', 60, 0.5); r.hub.noteOff('k', 60); r.hub.setPedal('a', false);
  assert.ok(!r.log.includes('off 60'));
  r.hub.setPedal('b', false); assert.ok(r.log.includes('off 60'));
});

test('midi messages, including note-on with velocity 0', () => {
  assert.deepEqual(parseMidi([0x90, 60, 127]), { type: 'on', note: 60, velocity: 1 });
  assert.deepEqual(parseMidi([0x93, 60, 0]), { type: 'off', note: 60 });
  assert.deepEqual(parseMidi([0x80, 60, 64]), { type: 'off', note: 60 });
  assert.deepEqual(parseMidi([0xb0, 64, 127]), { type: 'pedal', down: true });
  assert.deepEqual(parseMidi([0xb0, 64, 10]), { type: 'pedal', down: false });
  assert.equal(parseMidi([0xf8]), null);
  assert.equal(parseMidi([0xe0, 0, 64]), null);
});

const port = (id) => ({ id, name: id, state: 'connected', onmidimessage: null });
const nav = (inputs, permission = 'granted', refuse = false) => {
  const access = { inputs: new Map(inputs.map((i) => [i.id, i])) };
  return { access, asked: 0, permissions: { query: async () => ({ state: permission }) }, async requestMIDIAccess() { this.asked++; if (refuse) throw new Error('no'); return access; } };
};

test('midi connects on load only when already allowed', async () => {
  const waiting = nav([port('p')], 'prompt'), m = new Midi(rig().hub, () => {}, waiting);
  await m.start(); assert.equal(waiting.asked, 0);
  await m.connect(); assert.equal(m.status, 'connected');
  const allowed = nav([port('p')]); const m2 = new Midi(rig().hub, () => {}, allowed);
  await m2.start(); assert.equal(m2.status, 'connected');
});

test('midi missing or refused is reported, not thrown', async () => {
  const seen = [];
  await new Midi(rig().hub, (s) => seen.push(s), {}).start();
  const m = new Midi(rig().hub, (s) => seen.push(s), nav([], 'prompt', true)); await m.connect();
  assert.equal(seen[0], 'unsupported'); assert.equal(seen.at(-1), 'denied');
});

test('several devices, unplugging one mid-note releases only its notes, plugging in works', async () => {
  const r = rig(), a = port('a'), b = port('b'), n = nav([a, b]), m = new Midi(r.hub, () => {}, n);
  await m.connect();
  a.onmidimessage({ data: [0x90, 60, 100] }); b.onmidimessage({ data: [0x90, 64, 100] }); a.onmidimessage({ data: [0xb0, 64, 127] });
  n.access.inputs.delete('a'); n.access.onstatechange();
  assert.deepEqual(r.sounds(), ['on 60', 'on 64', 'off 60']);
  assert.equal(r.hub.pedal, false);
  const c = port('c'); n.access.inputs.set('c', c); n.access.onstatechange();
  c.onmidimessage({ data: [0x90, 67, 100] }); assert.ok(r.log.includes('on 67'));
});

test('fingers slide from key to key without stopping each other', () => {
  const r = rig(), p = new Pointers(r.hub, () => 0.5, (x) => (x < 0 ? null : 60 + x));
  p.down(1, 0); p.down(2, 7); p.move(1, 1); p.move(1, 1); p.move(1, -1); p.move(1, 2); p.up(1); p.up(2);
  assert.deepEqual(r.sounds(), ['on 60', 'on 67', 'on 61', 'off 60', 'off 61', 'on 62', 'off 62', 'off 67']);
});

test('with the pedal down, a new chord replaces the old one but an arpeggio adds up', () => {
  const r = rig();
  r.hub.setPedal('p', true);
  for (const n of [60, 64, 67]) { r.hub.noteOn('k', n, 0.5); r.hub.noteOff('k', n); r.tick(0.3); }
  assert.deepEqual(chordNotes(r.hub.notes), [60, 64, 67]);
  r.tick(1);
  for (const n of [62, 65, 69]) r.hub.noteOn('k', n, 0.5);
  assert.deepEqual(chordNotes(r.hub.notes), [62, 65, 69]);
});
