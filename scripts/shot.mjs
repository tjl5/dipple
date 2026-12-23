// Saves screenshots to shots/. Usage: node scripts/shot.mjs [name ...]  (no names = all)
import { mkdir } from 'node:fs/promises';
import { serve, launch } from './browser.mjs';

const CM9 = [48, 63, 67, 70, 74];
const chord = (notes, vel, ms = 1600) => async (p) => { await p.skip(); await p.on(notes, vel); await p.step(ms); };
const SHOTS = {
  waiting: async (p) => { await p.step(4200); },
  'prompt-1': async (p) => { await p.step(3300); },
  'prompt-2': async (p) => { await p.step(7900); },
  sink: async (p) => { await p.step(4500); await p.on([62], 0.6); await p.step(250); await p.save('sink-1'); await p.step(1100); await p.save('sink-2'); await p.step(550); await p.save('sink-3'); await p.step(1200); },

  heart: async (p) => { await p.skip(); await p.step(2500); await p.page.click('#heart'); await p.step(2600); },
  'heart-gathering': async (p) => { await p.skip(); await p.step(2500); await p.page.click('#heart'); await p.step(850); },
  'heart-leaving': async (p) => { await p.skip(); await p.step(2500); await p.page.click('#heart'); await p.step(2600); await p.on([48, 63, 67, 70, 74], 0.8); await p.step(520); },
  'heart-chord': async (p) => { await p.skip(); await p.on([48, 63, 67, 70, 74], 0.7); await p.step(1500); await p.page.click('#heart'); await p.step(2600); },
  'heart-intro': async (p) => { await p.step(4200); await p.page.click('#heart'); await p.step(2600); },
  'sound-locked': chord([60, 64, 67], 0.5, 2500),
  rest: async (p) => { await p.skip(); await p.step(3000); },
  'soft-note': chord([69], 0.25),
  C: chord([60, 64, 67], 0.45),
  'Cm9-soft': chord(CM9, 0.25),
  'Cm9-hard': chord(CM9, 1),
  E7: chord([52, 64, 68, 71, 74], 1),
  Bm11: chord([47, 62, 66, 69, 73, 76], 0.6),
  'C-to-E7': async (p) => { await p.skip(); await p.on([60, 64, 67], 0.6); await p.step(1500); await p.off([60, 64, 67]); await p.on([52, 64, 68, 71, 74], 0.6); await p.step(260); },
  'Cm9-released': async (p) => { await p.skip(); await p.on(CM9, 0.7); await p.step(1500); await p.off(CM9); await p.step(750); },
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(SHOTS);
await mkdir('shots', { recursive: true });
const server = await serve(), browser = await launch();
const open = await launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }); // sound allowed, so its prompt stays away
for (const name of names) {
  const page = await (name === 'sound-locked' ? browser : open).newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(process.env.DPR) || 1.5 });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(name, m.type(), m.text()); });
  page.on('pageerror', (e) => console.log(name, 'ERROR', e.message));
  await page.goto(server.url + '?test');
  await page.waitForFunction(() => window.__piano);
  await page.evaluate(() => window.__piano.ready);
  const p = {
    page,
    step: (ms) => page.evaluate((ms) => window.__piano.step(ms), ms),
    skip: async () => { await page.evaluate(() => window.__piano.skipIntro()); await p.step(400); },
    on: (n, v) => page.evaluate(([n, v]) => n.forEach((x) => window.__piano.noteOn(x, v)), [n, v]),
    off: (n) => page.evaluate((n) => n.forEach((x) => window.__piano.noteOff(x)), n),
    save: (s) => page.screenshot({ path: `shots/${s}.png` }),
  };
  await SHOTS[name](p);
  await p.save(name);
  await page.close();
}
await browser.close(); await open.close(); server.close();
console.log('saved', names.join(', '));
