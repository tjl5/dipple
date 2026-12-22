// A soft electric piano. Notes start inside the event handler, at the earliest moment the browser allows.
const MAX_VOICES = 32;

export class Synth {
  constructor() {
    this.voices = new Map();   // note -> voice
    this.ending = new Set();   // released, still fading
    this.muted = false;
    this.unlocking = false;    // a gesture just asked for sound and the browser is about to allow it
    this.onState = null;
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;
    // Made at load so the first key press doesn't pay for it. It stays silent until a gesture unlocks it.
    const ctx = this.ctx = new Ctx({ latencyHint: 'interactive' });
    this.out = ctx.createGain();
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.30;
    // Rounds off loud chords. Unlike a compressor it has no look-ahead, so it adds no delay.
    const clip = ctx.createWaveShaper(), n = 2049, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * 1.4) / Math.tanh(1.4);
    clip.curve = curve;
    this.bus.connect(clip); clip.connect(this.out); this.out.connect(ctx.destination);
    // Reverb sits beside the dry path, never in it.
    const reverb = ctx.createConvolver(), wet = ctx.createGain();
    reverb.buffer = this.room(ctx, 1.9);
    wet.gain.value = 0.16;
    this.bus.connect(reverb); reverb.connect(wet); wet.connect(this.out);
    ctx.onstatechange = () => { if (this.running) this.unlocking = false; this.onState?.(this.running); };
  }
  get running() { return this.ctx?.state === 'running'; }
  /** Seconds between starting a note and hearing it, as reported by the browser. */
  get latency() { return this.ctx ? (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0) : 0; }

  room(ctx, seconds) {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0, low = 0; i < n; i++) {
        const t = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.5 - 0.42 * t); // darker as it fades
        d[i] = low * Math.pow(1 - t, 3.2) * Math.min(1, i / 400);
      }
    }
    return b;
  }

  /** Call from key, mouse or touch handlers. A plain MIDI message usually isn't enough to unlock sound. */
  unlock() {
    if (!this.ctx || this.running) return;
    this.unlocking = true;
    clearTimeout(this.giveUp);
    this.giveUp = setTimeout(() => { this.unlocking = false; }, 1500);
    this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.015);
  }

  noteOn(note, velocity) {
    const ctx = this.ctx;
    // Once the page has been clicked or typed on, even a MIDI note may wake sound again, say after the Mac slept.
    if (ctx && !this.running && !this.unlocking && globalThis.navigator?.userActivation?.hasBeenActive) this.unlock();
    if (!ctx || this.muted || (!this.running && !this.unlocking)) return; // locked: don't pile up notes that would all burst out later
    const old = this.voices.get(note);
    if (old) this.stop(old, 0.03);
    while (this.voices.size + this.ending.size >= MAX_VOICES) this.steal();

    const t = ctx.currentTime, f = 440 * 2 ** ((note - 69) / 12), v = Math.max(0.02, velocity);
    const osc = (freq) => { const o = ctx.createOscillator(); o.frequency.value = freq; return o; };
    const gain = (value) => { const g = ctx.createGain(); g.gain.value = value; return g; };
    const high = Math.min(1, Math.max(0, (note - 40) / 60));
    const tau = 2.6 * 2 ** (-(note - 60) / 26);

    // body: a sine bent by a second one, brighter when struck harder and mellowing as it rings
    const body = osc(f), bend = osc(f), depth = gain(0), tine = osc(f * (note < 84 ? 7 : 3)), tineLevel = gain(0);
    const level = gain(0), release = gain(1);
    const amp = (0.10 + 0.90 * v ** 1.5) * (1.05 - 0.35 * high);
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(amp, t + 0.003);
    level.gain.setTargetAtTime(amp * 0.55, t + 0.003, 0.12);
    level.gain.setTargetAtTime(0, t + 0.35, tau);
    depth.gain.setValueAtTime(f * (0.35 + 2.1 * v) * (1 - 0.65 * high), t);
    depth.gain.setTargetAtTime(f * 0.28 * (1 - 0.6 * high), t, 0.22);
    tineLevel.gain.setValueAtTime(0.10 * v * v + 0.012, t);
    tineLevel.gain.setTargetAtTime(0, t, 0.06);
    bend.connect(depth); depth.connect(body.frequency);
    body.connect(level); tine.connect(tineLevel); tineLevel.connect(level);
    level.connect(release); release.connect(this.bus);

    const voice = { note, at: t, oscs: [body, bend, tine], release, nodes: [depth, tineLevel, level, release] };
    for (const o of voice.oscs) o.start(t);
    body.onended = () => { this.ending.delete(voice); if (this.voices.get(note) === voice) this.voices.delete(note); for (const x of [...voice.oscs, ...voice.nodes]) x.disconnect(); };
    this.voices.set(note, voice);
  }

  noteOff(note) {
    const v = this.voices.get(note);
    // A tap that also unlocks sound can be over before sound starts; let that note be heard.
    if (v) this.stop(v, 0.09, this.running ? 0 : 0.3);
  }
  stop(v, tau, wait = 0) {
    if (this.voices.get(v.note) === v) this.voices.delete(v.note);
    if (v.stopped) return;
    v.stopped = true;
    this.ending.add(v);
    const t = this.ctx.currentTime + wait;
    v.release.gain.setTargetAtTime(0, t, tau);
    for (const o of v.oscs) o.stop(t + tau * 8);
  }
  steal() {
    const fading = this.ending.values().next().value;
    if (fading) { this.ending.delete(fading); fading.release.gain.cancelScheduledValues(0); fading.release.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004); for (const o of fading.oscs) o.stop(this.ctx.currentTime + 0.03); return; }
    const oldest = [...this.voices.values()].reduce((a, b) => (a.at <= b.at ? a : b));
    this.stop(oldest, 0.01);
    this.ending.delete(oldest);
  }
}
