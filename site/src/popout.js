// Moves the whole page into a small window that floats above other apps, and back again when it closes.
// The real elements move, not a copy of the picture, so nothing gets slower. Chrome and Edge on a computer only.
const SIZE = 720;

export class PopOut {
  /** @param onMove called with the window the page now lives in, after it has moved */
  constructor({ button, away, onMove }) {
    this.button = button; this.away = away; this.onMove = onMove;
    this.win = null; this.opening = false;
    button.hidden = !PopOut.supported;
    this.label();
  }
  static get supported() { return 'documentPictureInPicture' in window; }

  async open() {
    if (this.win || this.opening) return;
    this.opening = true;
    try {
      const win = await documentPictureInPicture.requestWindow({ width: SIZE, height: SIZE });
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      this.enter(win);
    } finally { this.opening = false; }
  }
  close() { this.win?.close(); }

  enter(win) {
    const to = win.document, root = document.documentElement;
    to.title = document.title;
    to.documentElement.lang = root.lang;
    to.documentElement.style.cssText = root.style.cssText;
    to.body.className = document.body.className;
    for (const n of document.querySelectorAll('style, link[rel=stylesheet]')) to.head.append(n.cloneNode(true));
    this.nodes = [...document.body.children].filter((n) => n !== this.away && !/^(SCRIPT|NOSCRIPT)$/.test(n.tagName));
    to.body.append(...this.nodes);
    this.win = win;
    this.away.hidden = false;
    this.label();
    // However it closes (its own buttons, ours, the browser), the page comes home.
    win.addEventListener('pagehide', () => this.leave(), { once: true });
    this.onMove(win);
  }
  leave() {
    document.body.prepend(...this.nodes);
    this.win = null;
    this.away.hidden = true;
    this.label();
    this.onMove(window);
  }
  label() {
    const text = this.win ? 'Put back in the tab' : 'Pop out above other apps';
    this.button.title = text;
    this.button.setAttribute('aria-label', text);
    this.button.classList.toggle('on', !!this.win);
  }
}
