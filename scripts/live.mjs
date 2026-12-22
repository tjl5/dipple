// Plays the real page (no test hook) with real key and mouse events: checks sound, delay and errors.
import { serve, launch } from './browser.mjs';
const server = await serve(), browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(e.message));
await page.addInitScript(() => {
  // Watch what the page asks the browser to play, and tap the output so silence can't pass for sound.
  window.__log = [];
  const start = OscillatorNode.prototype.start, connect = AudioNode.prototype.connect;
  let press = 0;
  addEventListener('keydown', (e) => { press = performance.now(); }, true);
  addEventListener('pointerdown', () => { press = performance.now(); }, true);
  OscillatorNode.prototype.start = function (...a) { window.__log.push(performance.now() - press); return start.apply(this, a); };
  AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof AudioDestinationNode && !window.__tap) { window.__tap = this.context.createAnalyser(); connect.call(this, window.__tap); }
    return connect.call(this, to, ...a);
  };
  window.__level = () => { const d = new Float32Array(2048); window.__tap.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
});
await page.goto(server.url + (process.argv[2] || ''));
await page.waitForTimeout(2500);
const out = { silentBefore: await page.evaluate(() => __level()) };
// Time from a real key event until the output is no longer silent.
const timeToSound = async (k) => {
  await page.evaluate(() => { window.__heard = new Promise((ok) => addEventListener('keydown', () => { const t = performance.now(), c = new MessageChannel(); c.port1.onmessage = () => { const ms = performance.now() - t; if (__level() > 0.002 || ms > 3000) ok(+ms.toFixed(1)); else c.port2.postMessage(0); }; c.port2.postMessage(0); }, { once: true, capture: true })); });
  await page.keyboard.down(k); const ms = await page.evaluate(() => __heard); await page.keyboard.up(k); await page.waitForTimeout(3500); return ms;
};
out.firstKeyToSoundMs = await timeToSound('a');
out.laterKeyToSoundMs = [await timeToSound('d'), await timeToSound('g')];
for (const k of ['a', 'd', 'g']) await page.keyboard.down(k);
await page.waitForTimeout(150);
out.levelWhilePlaying = await page.evaluate(() => __level());
out.handlerToSoundMs = await page.evaluate(() => __log.filter((_, i) => i % 3 === 0).map((x) => +x.toFixed(2)));
for (const k of ['a', 'd', 'g']) await page.keyboard.up(k);
await page.waitForTimeout(3500);
out.levelAfterRelease = await page.evaluate(() => __level());
await page.mouse.move(640, 710); await page.mouse.down();
await page.waitForTimeout(100); out.mouse = await page.evaluate(() => __level());
await page.mouse.move(760, 710, { steps: 4 }); await page.mouse.up();
out.oscillatorsStarted = await page.evaluate(() => __log.length);
await page.screenshot({ path: 'shots/live.png' });
console.log(out, problems.length ? problems : 'no console errors');
await browser.close(); server.close();
