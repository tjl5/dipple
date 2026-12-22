// Measures what one frame costs on this machine's GPU at MacBook resolution, with a chord and droplets in flight.
import { serve, launch } from './browser.mjs';
const server = await serve(), browser = await launch();
const page = await browser.newPage({ viewport: { width: 1512, height: 860 }, deviceScaleFactor: 2 });
await page.goto(server.url + '?test'); await page.waitForFunction(() => window.__piano);
const result = await page.evaluate(async () => {
  const p = window.__piano, gl = document.getElementById('pool').getContext('webgl2'), px = new Uint8Array(4);
  const read = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU
  p.skipIntro(); p.step(100);
  const run = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { p.step(16); read(); } return +((performance.now() - t) / n).toFixed(2); };
  run(20);
  const rest = run(60);
  for (const n of [48, 63, 67, 70, 74]) p.noteOn(n, 1);
  p.step(50);
  const chord = run(60);
  for (let i = 0; i < 12; i++) p.noteOn(50 + i, 1);
  return { rest, chord, manyDroplets: run(30), gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) };
});
console.log('ms per frame', result);
await browser.close(); server.close();
