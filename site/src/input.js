// Everything that can play a note. All of it goes through NoteHub, which makes sound first and tells the visuals second.

/** Tracks which source holds which note, so two devices or a pedal never cut each other's notes. */
export class NoteHub {
  /**
   * @param {{sound:{noteOn:Function,noteOff:Function}, emit:(event:object)=>void, now?:()=>number}} io
   *   emit only queues a visual change; it must not do any drawing.
   */
  constructor({ sound, emit, now = () => performance.now() / 1000 }) {
    this.sound = sound; this.emit = emit; this.now = now;
    this.notes = new Map();     // note -> {velocity, at, releasedAt, sources:Set}
    this.pedals = new Set();
  }
  get pedal() { return this.pedals.size > 0; }

  noteOn(source, note, velocity) {
    if (!(note >= 0 && note <= 127)) return;
    this.sound.noteOn(note, velocity);
    const n = this.notes.get(note), t = this.now();
    if (n) { n.velocity = velocity; n.at = t; n.releasedAt = null; n.sources.add(source); }
    else this.notes.set(note, { velocity, at: t, releasedAt: null, sources: new Set([source]) });
    this.emit({ type: 'on', note, velocity, t });
  }
  noteOff(source, note) {
    const n = this.notes.get(note);
    if (!n || !n.sources.delete(source) || n.sources.size) return;
    n.releasedAt = this.now();
    this.emit({ type: 'up', note, duration: n.releasedAt - n.at });
    if (!this.pedal) this.end(note);
  }
  end(note) {
    this.sound.noteOff(note);
    this.notes.delete(note);
    this.emit({ type: 'off', note });
  }
  setPedal(source, down) {
    const was = this.pedal;
    if (down) this.pedals.add(source); else this.pedals.delete(source);
    if (was === this.pedal) return;
    if (!this.pedal) for (const [note, n] of [...this.notes]) if (!n.sources.size) this.end(note);
    this.emit({ type: 'pedal', down: this.pedal });
  }
  /** Let go of everything one source holds, or everything there is. */
  releaseAll(match = () => true) {
    for (const p of [...this.pedals]) if (match(p)) this.setPedal(p, false);
    for (const [note, n] of [...this.notes]) for (const s of [...n.sources]) if (match(s)) this.noteOff(s, note);
  }
}

/**
 * The notes that make up the chord right now. Keys that are down decide. Notes that only ring on under the pedal
 * join in while fewer than three different keys are down (a pedalled arpeggio), if they were struck recently.
 */
export function chordNotes(notes) {
  const all = [...notes], down = all.filter(([, n]) => n.releasedAt === null);
  if (new Set(down.map(([note]) => note % 12)).size >= 3) return down.map(([note]) => note);
  const last = Math.max(...all.map(([, n]) => n.at));
  return all.filter(([, n]) => n.releasedAt === null || last - n.at < 2.5).map(([note]) => note);
}

export const KEY_NOTES = Object.fromEntries(
  ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote']
    .map((code, i) => [code, 60 + i]));
const COMMAND_KEYS = new Set(['MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight']);

export class Keyboard {
  constructor(hub, velocity) {
    this.hub = hub; this.velocity = velocity;
    this.octave = 0;
    this.down = new Map();      // code -> note, so an octave shift can't strand a held note
  }
  /** @returns true when the key did something musical */
  keydown(e) {
    if (COMMAND_KEYS.has(e.code)) { this.release(); return false; }
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const note = KEY_NOTES[e.code], known = note !== undefined || e.code === 'Space' || e.code === 'KeyZ' || e.code === 'KeyX';
    if (!known) return false;
    // Space and Enter still work on a focused button.
    if (e.code === 'Space' && e.target?.closest?.('button')) return false;
    e.preventDefault?.();
    if (e.repeat) return false;
    if (e.code === 'Space') { this.hub.setPedal('keyboard', true); return true; }
    if (e.code === 'KeyZ') { this.octave = Math.max(-3, this.octave - 1); return false; }
    if (e.code === 'KeyX') { this.octave = Math.min(3, this.octave + 1); return false; }
    if (this.down.has(e.code)) return false;
    const played = note + this.octave * 12;
    this.down.set(e.code, played);
    this.hub.noteOn('keyboard:' + e.code, played, this.velocity());
    return true;
  }
  /** On the loading screen any key plays, even ones without a note of their own. */
  playAny(e, note = 62) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || this.down.has(e.code)) return false;
    if (/^(Tab|Escape|CapsLock|Shift|Meta|Control|Alt|Fn|F\d|Audio|Media|Brightness|$)/.test(e.code) || e.target?.closest?.('button')) return false;
    this.down.set(e.code, note);
    this.hub.noteOn('keyboard:' + e.code, note, this.velocity());
    return true;
  }
  keyup(e) {
    if (e.code === 'Space') this.hub.setPedal('keyboard', false);
    const note = this.down.get(e.code);
    if (note === undefined) return;
    this.down.delete(e.code);
    this.hub.noteOff('keyboard:' + e.code, note);
  }
  release() {
    this.down.clear();
    this.hub.releaseAll((s) => s.startsWith('keyboard'));
  }
}

/** One MIDI message as something the hub understands, or null. */
export function parseMidi(data) {
  const [status = 0, a = 0, b = 0] = data, kind = status & 0xf0;
  if (kind === 0x90 && b > 0) return { type: 'on', note: a, velocity: b / 127 };
  if (kind === 0x80 || kind === 0x90) return { type: 'off', note: a };
  if (kind === 0xb0 && a === 64) return { type: 'pedal', down: b >= 64 };
  if (kind === 0xb0 && (a === 120 || a === 123)) return { type: 'panic' };
  return null;
}

export class Midi {
  /** @param onStatus called with 'unsupported' | 'idle' | 'asking' | 'denied' | 'empty' | 'connected' and device names */
  constructor(hub, onStatus, nav = navigator) {
    this.hub = hub; this.onStatus = onStatus; this.nav = nav;
    this.access = null; this.status = 'idle'; this.inputs = new Map();
  }
  set(status, names = []) { this.status = status; this.onStatus(status, names); }
  get supported() { return typeof this.nav.requestMIDIAccess === 'function'; }

  /** Connect on load only if the visitor has already allowed MIDI, so no permission box covers the logo. */
  async start() {
    if (!this.supported) return this.set('unsupported');
    try {
      const p = await this.nav.permissions.query({ name: 'midi' });
      if (p.state === 'granted') return await this.connect();
      if (p.state === 'denied') return this.set('denied');
    } catch { /* this browser can't tell us; wait for the first key press */ }
    if (this.status === 'idle') this.set('idle');
  }
  async connect() {
    if (!this.supported) return this.set('unsupported');
    if (this.access || this.status === 'asking') return;
    this.set('asking');
    try {
      this.access = await this.nav.requestMIDIAccess({ sysex: false });
      this.access.onstatechange = () => this.refresh();
      this.refresh();
    } catch { this.set('denied'); }
  }
  refresh() {
    const live = new Map([...this.access.inputs.values()].filter((i) => i.state !== 'disconnected').map((i) => [i.id, i]));
    for (const [id, input] of this.inputs) if (!live.has(id)) {
      input.onmidimessage = null;
      this.inputs.delete(id);
      this.hub.releaseAll((s) => s.startsWith(`midi:${id}:`));
    }
    for (const [id, input] of live) if (this.inputs.get(id) !== input) {
      this.inputs.set(id, input);
      input.onmidimessage = (e) => this.message(id, e.data);
    }
    this.set(live.size ? 'connected' : 'empty', [...live.values()].map((i) => i.name || 'MIDI keyboard'));
  }
  message(id, data) {
    const m = parseMidi(data);
    if (!m) return;
    const source = `midi:${id}:${data[0] & 15}`;
    if (m.type === 'on') this.hub.noteOn(source, m.note, m.velocity);
    else if (m.type === 'off') this.hub.noteOff(source, m.note);
    else if (m.type === 'pedal') this.hub.setPedal(source, m.down);
    else this.hub.releaseAll((s) => s === source);
  }
}

/** Mouse and touch. Each finger is its own source; sliding moves its note. */
export class Pointers {
  /** @param noteAt (x, y, sliding) -> note or null */
  constructor(hub, velocity, noteAt) { this.hub = hub; this.velocity = velocity; this.noteAt = noteAt; this.active = new Map(); }
  down(id, x, y) {
    const note = this.noteAt(x, y, false);
    if (note === null) return false;
    this.active.set(id, note);
    this.hub.noteOn('pointer:' + id, note, this.velocity());
    return true;
  }
  move(id, x, y) {
    if (!this.active.has(id)) return;
    const was = this.active.get(id), note = this.noteAt(x, y, true);
    if (note === was) return;
    this.active.set(id, note);
    if (note !== null) this.hub.noteOn('pointer:' + id, note, this.velocity());
    if (was !== null) this.hub.noteOff('pointer:' + id, was);
  }
  up(id) {
    const note = this.active.get(id);
    this.active.delete(id);
    if (note !== undefined && note !== null) this.hub.noteOff('pointer:' + id, note);
  }
  release() { for (const id of [...this.active.keys()]) this.up(id); }
}
