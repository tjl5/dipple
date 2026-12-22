// Checks the finished page in a real browser: moving grain in every state, odd setups, simulated MIDI. Exits 1 on failure.
import { mkdir } from 'node:fs/promises';
import { serve, launch } from './browser.mjs';
await mkdir('shots', { recursive: true });
const server = await serve(), browser = await launch();
let bad = 0;
const ok = (name, pass, extra = '') => { if (!pass) bad++; console.log(pass ? '  ok  ' : ' FAIL ', name, extra); };

async function open({ query = '', init, block, ...options } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...options });
  page.problems = [];
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()); });
  page.on('pageerror', (e) => page.problems.push(e.message));
  const outside = page.outside = new Set();
  page.on('request', (r) => { const h = new URL(r.url()); if (h.protocol.startsWith('http') && h.hostname !== 'localhost') outside.add(h.hostname); });
  if (block) await page.route(/fontshare/, (r) => (block === 'hang' ? undefined : r.abort()));
  if (init) await page.addInitScript(init);
  await page.goto(server.url + query, { waitUntil: 'domcontentloaded' });
  if (query.includes('test')) { await page.waitForFunction(() => window.__piano); await page.evaluate(() => __piano.ready); }
  return page;
}
const step = (page, ms) => page.evaluate((ms) => __piano.step(ms), ms);
/** Fraction of lit pixels that changed between two moments */
const changed = (page, ms) => page.evaluate((ms) => {
  const c = document.getElementById('pool'), gl = c.getContext('webgl2'), n = c.width * c.height * 4;
  const grab = () => { const a = new Uint8Array(n); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  __piano.step(16); const a = grab(); __piano.step(ms); const b = grab();
  let lit = 0, diff = 0;
  for (let i = 0; i < n; i += 4) { const x = Math.max(a[i], a[i + 1], a[i + 2]), y = Math.max(b[i], b[i + 1], b[i + 2]); if (x > 40 || y > 40) { lit++; if (Math.abs(x - y) > 12) diff++; } }
  return { lit, share: lit ? diff / lit : 0 };
}, ms);

console.log('Grain keeps moving (frames 100 ms apart)');
for (const reducedMotion of ['no-preference', 'reduce']) {
  const page = await open({ query: '?test', reducedMotion });
  const look = async (name) => { const r = await changed(page, 100); ok(`${reducedMotion === 'reduce' ? 'reduced motion, ' : ''}${name}`, r.lit > 500 && r.share > 0.3, `${Math.round(r.share * 100)}% of ${r.lit} lit pixels changed`); };
  await step(page, 700); await look('gathering');
  await step(page, 3500); await look('waiting');
  await page.evaluate(() => __piano.noteOn(62, 0.6)); await step(page, 700); await look('sinking');
  if (reducedMotion === 'reduce') await page.screenshot({ path: 'shots/reduced-sink.png' });
  await page.evaluate(() => __piano.noteOff(62)); await step(page, 5000); await look('rest');
  await page.evaluate(() => [60, 64, 67].forEach((n) => __piano.noteOn(n, 0.6))); await step(page, 2000); await look('held chord');
  await page.evaluate(() => [60, 64, 67].forEach((n) => __piano.noteOff(n))); await step(page, 500); await look('fading');
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}

console.log('Odd setups');
{
  const page = await open({ block: true }); await page.waitForTimeout(2600);
  await page.screenshot({ path: 'shots/no-fontshare.png' });
  await page.keyboard.press('q'); await page.waitForTimeout(3500);
  ok('without Fontshare: any key opens the pool', await page.evaluate(() => +document.getElementById('piano').style.opacity > 0.5));
  ok('no script errors', !page.problems.filter((p) => !/Failed to load resource/.test(p)).length, page.problems.join()); await page.close();
}
{
  const page = await open({ block: 'hang' }); await page.waitForTimeout(1000);
  await page.keyboard.press('a'); await page.waitForTimeout(3500);
  ok('Fontshare hanging: a key before the logo still opens the pool', await page.evaluate(() => +document.getElementById('piano').style.opacity > 0.5)); await page.close();
}
{
  const page = await open({ init: () => { delete Navigator.prototype.requestMIDIAccess; } }); await page.waitForTimeout(2500);
  await page.keyboard.press('a'); await page.waitForTimeout(700);
  ok('no MIDI: says so briefly', /no MIDI/.test(await page.textContent('#note')) && await page.evaluate(() => document.getElementById('note').classList.contains('show')));
  await page.screenshot({ path: 'shots/no-midi.png' });
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}
{
  const page = await open({ init: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : get.call(this, t, ...a); }; } });
  await page.waitForTimeout(1500);
  await page.keyboard.down('a'); await page.waitForTimeout(200); await page.screenshot({ path: 'shots/no-webgl.png' });
  ok('no WebGL2: message shown, piano usable', /WebGL2/.test(await page.textContent('#note')) && await page.evaluate(() => +document.getElementById('piano').style.opacity === 1));
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}
{
  const page = await open({ query: '?test' });
  await page.evaluate(() => { __piano.skipIntro(); [60, 64, 67].forEach((n) => __piano.noteOn(n, 0.8)); __piano.step(1500); });
  const back = await page.evaluate(async () => {
    const x = document.getElementById('pool').getContext('webgl2').getExtension('WEBGL_lose_context');
    x.loseContext(); await new Promise((r) => setTimeout(r, 200)); __piano.step(100); const lost = __piano.renderer.lost;
    x.restoreContext(); await new Promise((r) => setTimeout(r, 400)); __piano.step(100); return { lost, now: __piano.renderer.lost };
  });
  await page.setViewportSize({ width: 1000, height: 700 }); await step(page, 100);
  const r = await changed(page, 100); await page.screenshot({ path: 'shots/context-restored.png' });
  ok('graphics lost and restored, then resized', back.lost && !back.now && r.lit > 3000, `${r.lit} lit pixels`);
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}

console.log('Simulated MIDI keyboard');
const fakeMidi = () => {
  const port = { id: 'x', name: 'Test Piano', state: 'connected', onmidimessage: null };
  window.__midi = (...d) => port.onmidimessage({ data: new Uint8Array(d) });
  window.__access = { inputs: new Map([['x', port]]), onstatechange: null };
  Navigator.prototype.requestMIDIAccess = async () => window.__access;
  Permissions.prototype.query = async () => ({ state: 'granted' });
};
{
  // The notes are timed from inside the page: anything run through page.evaluate counts as a user gesture and would unlock sound.
  const page = await open({ init: `(${fakeMidi})(); setTimeout(() => { for (const n of [60, 64, 67]) __midi(0x90, n, 100); }, 2500);` });
  await page.waitForTimeout(6500); await page.screenshot({ path: 'shots/midi-locked.png' });
  ok('already allowed: connects by itself and shows its name', (await page.textContent('#midi')).includes('Test Piano'));
  ok('sound still locked: pool open, sound prompt showing', await page.evaluate(() => document.getElementById('prompt').textContent === 'Tap or press any key for sound' && +document.getElementById('piano').style.opacity > 0.5));
  await page.keyboard.press('s'); await page.waitForTimeout(1200);
  ok('a key press unlocks it and the prompt goes', await page.evaluate(() => document.getElementById('prompt').textContent === ''));
  ok('controls hide while playing', await page.evaluate(() => document.getElementById('controls').classList.contains('quiet')));
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}

console.log('Phone');
for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['phone-wide', { width: 844, height: 390 }]]) {
  const page = await open({ query: '?test', viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  await step(page, 4200); await page.screenshot({ path: `shots/${name}-waiting.png` });
  await page.evaluate(() => { __piano.skipIntro(); __piano.step(300); }); await page.touchscreen.tap(viewport.width / 2, viewport.height - 20); await step(page, 100);
  await page.evaluate(() => { [48, 51, 55, 58, 62].forEach((n) => __piano.noteOn(n, 0.9)); __piano.step(1800); }); await page.screenshot({ path: `shots/${name}-chord.png` });
  ok(`${name}: no errors, no page scroll`, !page.problems.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.problems.join()); await page.close();
}

console.log('Outside requests');
{
  const page = await open(); await page.waitForTimeout(2500);
  ok('only the Fontshare stylesheet and its font', [...page.outside].every((h) => /(^|\.)fontshare\.com$/.test(h)), [...page.outside].join(', ')); await page.close();
}
await browser.close(); server.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
