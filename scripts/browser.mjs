// Shared by the screenshot and check scripts: serves site/ from a subfolder, as GitHub Pages does, and opens Chromium.
import http from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../site');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

export async function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      let p = new URL(req.url, 'http://x').pathname;
      if (!p.startsWith('/dipple/')) throw new Error('outside the subfolder');
      p = p.slice(7);
      if (p.endsWith('/')) p += 'index.html';
      res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }).end(await readFile(path.join(root, p)));
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://localhost:${server.address().port}/dipple/`, close: () => server.close() };
}

export async function launch(options = {}) {
  const args = ['--use-angle=metal', '--ignore-gpu-blocklist'];
  try { return await chromium.launch({ args, ...options }); } catch (e) {
    if (!/Executable doesn't exist/.test(e.message)) throw e;
    // The matching Chromium isn't downloaded: use an older cached one, then installed Chrome.
    const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
    for (const d of (await readdir(cache).catch(() => [])).filter((x) => x.startsWith('chromium_headless_shell-')).reverse()) {
      const executablePath = path.join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell');
      try { return await chromium.launch({ args, ...options, executablePath }); } catch { /* try the next */ }
    }
    return chromium.launch({ args, ...options, channel: 'chrome' });
  }
}
