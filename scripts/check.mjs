// Checks the finished page in a real browser: moving grain in every state, odd setups, simulated MIDI. Exits 1 on failure.
// Usage: node scripts/check.mjs [grain] [setups] [midi] [heart] [phone] [popout]   (no names = all; separate parts can run side by side)
import { mkdir } from 'node:fs/promises';
import { serve, launch } from './browser.mjs';
await mkdir('shots', { recursive: true });
const server = await serve(), browser = await launch();
let bad = 0;
const parts = process.argv.slice(2), want = (n) => !parts.length || parts.includes(n);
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

if (want('grain')) {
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

}
if (want('setups')) {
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

}
if (want('midi')) {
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

}
if (want('heart')) {
console.log('Heart and credit');
{
  const page = await open(); await page.waitForTimeout(2500);
  const shown = () => page.evaluate(() => document.getElementById('credit').textContent === 'Vibe coded by Alhasan');
  const pianoUp = () => page.evaluate(() => +document.getElementById('piano').style.opacity > 0.5);
  await page.click('#heart'); await page.waitForTimeout(300);
  ok('opens on the loading screen without starting the pool', await shown() && !(await pianoUp()));
  await page.mouse.move(300, 300); await page.waitForTimeout(1500);
  ok('buttons step aside for the credit', await page.evaluate(() => getComputedStyle(document.getElementById('controls')).opacity === '0'));
  await page.mouse.click(300, 300); await page.waitForTimeout(2500);
  ok('clicking off closes it and goes on to the pool', !(await shown()) && await pianoUp());
  await page.click('#heart'); await page.waitForTimeout(300); const again = await shown();
  await page.mouse.click(300, 300); ok('opens over the pool, clicking off closes it', again && !(await shown()));
  await page.click('#heart'); await page.keyboard.down('a'); await page.waitForTimeout(100);
  ok('playing closes it', !(await shown())); await page.keyboard.up('a');
  await page.click('#heart'); await page.keyboard.press('Escape'); ok('Escape closes it', !(await shown()));
  await page.click('#heart'); await page.click('#heart'); ok('the heart closes it too', !(await shown()));
  await page.keyboard.down('Space'); ok('Space sustains after a click on the heart', !(await shown())); await page.keyboard.up('Space');
  ok('no errors', !page.problems.length, page.problems.join()); await page.close();
}
{
  const page = await open({ query: '?test' });
  await page.evaluate(() => { __piano.skipIntro(); __piano.step(2000); }); await page.click('#heart'); await step(page, 2600);
  const r = await changed(page, 100); ok('credit grain keeps moving', r.share > 0.3, `${Math.round(r.share * 100)}%`);
  // The heart alone: count lit pixels in its corner, at rest and while playing with the buttons hidden.
  const corner = () => page.evaluate(() => { const c = document.getElementById('pool'), gl = c.getContext('webgl2'), b = document.getElementById('heart').getBoundingClientRect(), k = c.width / innerWidth, w = Math.round(b.width * k), h = Math.round(b.height * k), a = new Uint8Array(w * h * 4); __piano.step(16); gl.readPixels(Math.round(b.left * k), c.height - Math.round(b.bottom * k), w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(a[i], a[i + 1], a[i + 2]) > 24) n++; return n; });
  await page.keyboard.press('Escape'); await page.mouse.move(400, 400); await step(page, 3000); const rest = await corner();
  await page.evaluate(() => { [60, 64, 67].forEach((n) => __piano.noteOn(n, 0.8)); __piano.step(1000); }); const playing = await corner();
  ok('heart always visible, brighter while playing', rest > 60 && playing > rest, `${rest} then ${playing} lit pixels`); await page.close();
}

}
if (want('phone')) {
console.log('Phone');
for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['phone-wide', { width: 844, height: 390 }]]) {
  const page = await open({ query: '?test', viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  await step(page, 4200); await page.screenshot({ path: `shots/${name}-waiting.png` });
  await page.evaluate(() => { __piano.skipIntro(); __piano.step(300); }); await page.touchscreen.tap(viewport.width / 2, viewport.height - 20); await step(page, 100);
  await page.evaluate(() => { [48, 51, 55, 58, 62].forEach((n) => __piano.noteOn(n, 0.9)); __piano.step(1800); }); await page.screenshot({ path: `shots/${name}-chord.png` });
  await page.touchscreen.tap(viewport.width - 34, 34); await step(page, 2600); await page.screenshot({ path: `shots/${name}-credit.png` });
  ok(`${name}: no errors, no page scroll`, !page.problems.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.problems.join()); await page.close();
}

console.log('Outside requests');
{
  const page = await open(); await page.waitForTimeout(2500);
  ok('only the Fontshare stylesheet and its font', [...page.outside].every((h) => /(^|\.)fontshare\.com$/.test(h)), [...page.outside].join(', ')); await page.close();
}
}
if (want('popout')) {
console.log('Pop-out window');
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage(), problems = [];
const watch = (p) => { p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); p.on('pageerror', (e) => problems.push(e.message)); };
watch(page);
await page.addInitScript(() => { window.__sounds = 0; const s = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__sounds++; return s.apply(this, a); }; });
await page.goto(server.url + '?stats', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500);
const pop = async () => { const next = context.waitForEvent('page'); await page.click('#pop'); const p = await next; watch(p); await p.waitForSelector('#pool'); await p.setViewportSize({ width: 720, height: 720 }); await p.waitForTimeout(600); return p; };
const sounds = () => page.evaluate(() => __sounds);
let p = await pop();
await p.screenshot({ path: 'shots/popout-waiting.png' });
ok('everything moves, the tab says where it went', await page.evaluate(() => !document.getElementById('pool') && !document.getElementById('away').hidden));
await page.screenshot({ path: 'shots/popout-tab.png' });
ok('fills the window', await p.evaluate(() => { const c = document.getElementById('pool'); return c.width === Math.round(innerWidth * Math.min(devicePixelRatio, 2)) && c.clientHeight === innerHeight; }));
await p.keyboard.press('a'); await p.waitForTimeout(3000);
let before = await sounds();
for (const k of ['a', 'd', 'g', 'j']) await p.keyboard.down(k);
await p.waitForTimeout(1500);
ok('keys play and the piano is up', await sounds() > before && await p.evaluate(() => +document.getElementById('piano').style.opacity > 0.5));
const a = await p.screenshot({ path: 'shots/popout-chord.png' }); await p.waitForTimeout(100);
ok('the sand is moving', !a.equals(await p.screenshot()));
for (const k of ['a', 'd', 'g', 'j']) await p.keyboard.up(k);
before = await sounds(); await p.mouse.click(360, 712);
ok('mouse plays the piano', await sounds() > before);
await p.click('#heart'); await p.waitForTimeout(1500);
await p.screenshot({ path: 'shots/popout-heart.png' });
ok('heart opens the credit', await p.evaluate(() => /Alhasan/.test(document.getElementById('credit').textContent)));
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
await p.mouse.move(300, 300); await p.waitForTimeout(3000);
await Promise.all([p.waitForEvent('close'), p.click('#pop')]); await page.waitForTimeout(500);
const home = () => page.evaluate(() => document.getElementById('pool')?.width === innerWidth * devicePixelRatio && document.getElementById('away').hidden && document.getElementById('piano').getClientRects().length === 1);
ok('its button puts everything back', await home());
before = await sounds(); await page.keyboard.press('d'); await page.waitForTimeout(3200);
ok('the tab plays again', await sounds() > before);
p = await pop(); await Promise.all([p.waitForEvent('close'), page.click('#back')]); await page.waitForTimeout(400);
ok('opens a second time, and the tab can call it back', await home());
ok('no errors', !problems.length, problems.join()); await context.close();
const old = await open({ init: () => { delete window.documentPictureInPicture; } });
ok('no button where it is not supported', await old.evaluate(() => document.getElementById('pop').hidden)); await old.close();
}
await browser.close(); server.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
