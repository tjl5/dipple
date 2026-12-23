// The few buttons: sound, full screen, MIDI. They fade out while playing.
import { metalColor } from './color.js';

const MIDI_TEXT = {
  idle: 'Connect MIDI', asking: 'Waiting for permission', denied: 'MIDI blocked', empty: 'No MIDI keyboard found', connected: '',
};
const MIDI_NOTE = {
  unsupported: 'This browser has no MIDI. Chrome or Edge on a computer does. Everything else works here.',
  denied: 'MIDI access was refused. Allow it from the icon beside the address, then reload. Everything else works.',
};
const css = (p) => { const c = metalColor(p); return `oklch(${c.lightness} ${c.chroma} ${c.hue})`; };

export class Controls {
  constructor(root, { onMute, onMidi, onPop, muted }) {
    const $ = (s) => root.querySelector(s);
    this.root = root; this.midi = $('#midi'); this.mute = $('#mute'); this.full = $('#full'); this.note = $('#note'); this.status = $('#status');
    document.documentElement.style.setProperty('--gold', css(0.2));
    document.documentElement.style.setProperty('--bronze', css(0.7));
    this.setMuted(muted);
    this.mute.onclick = () => { this.setMuted(!this.muted); onMute(this.muted); };
    this.midi.onclick = onMidi;
    this.pop = $('#pop');
    this.pop.onclick = onPop;
    if (!document.fullscreenEnabled) this.full.hidden = true;
    this.full.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    document.addEventListener('fullscreenchange', () => {
      const on = !!document.fullscreenElement;
      this.full.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); this.full.title = on ? 'Leave full screen' : 'Full screen';
      this.full.classList.toggle('on', on);
    });
    // After a click, Space should sustain again instead of pressing the button.
    root.addEventListener('pointerup', (e) => e.view.setTimeout(() => root.ownerDocument.activeElement?.blur?.(), 0));
  }
  /** The floating window can't go full screen, so hide that button there. */
  setFloating(on) { this.full.hidden = on || !document.fullscreenEnabled; }
  setMuted(m) {
    this.muted = m;
    this.mute.classList.toggle('off', m);
    this.mute.title = m ? 'Turn sound on' : 'Turn sound off';
    this.mute.setAttribute('aria-label', this.mute.title);
  }
  setMidi(status, names) {
    this.midi.hidden = status === 'unsupported';
    this.midi.dataset.status = status;
    const text = status === 'connected' ? names.join(', ') : MIDI_TEXT[status] || '';
    this.midi.lastElementChild.textContent = text;
    this.midi.title = text;
    if (status === 'connected') this.say(`MIDI connected: ${text}`, 0);
  }
  midiNote(status) { if (MIDI_NOTE[status]) this.say(MIDI_NOTE[status]); }
  /** A short message on screen, with the same text for screen readers. ms 0: screen readers only. */
  say(text, ms = 7000) {
    this.status.textContent = text;
    if (!ms || this.lasting) return; // a lasting message is about something broken: keep it
    this.lasting = ms === Infinity;
    this.showing = true;
    this.note.textContent = text;
    this.note.classList.add('show');
    clearTimeout(this.timer);
    if (ms !== Infinity) this.timer = setTimeout(() => { this.showing = false; this.note.classList.remove('show'); }, ms);
  }
  setVisible(v, covered = false) { v = !covered && (v || !!this.showing); if (v !== this.visible) { this.visible = v; this.root.classList.toggle('quiet', !v); } }
}
