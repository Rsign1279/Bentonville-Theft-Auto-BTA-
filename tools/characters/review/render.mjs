// Visual check of the baked characters: headless Chromium renders every variant (LOD0 / LOD1, idle / walk,
// front / side / back) to PNG contact sheets.  node tools/characters/review/render.mjs [outDir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.argv[2] || '/mnt/project-files/bta-redesign/round2/characters';
const PORT = 4502;
const CHROME = process.env.CHROME || '/home/claude/tools/chrome/chrome-headless-shell/linux-141.0.7390.37/chrome-headless-shell-linux64/chrome-headless-shell';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.wasm': 'application/wasm' };
fs.mkdirSync(OUT, { recursive: true });

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(REPO, url === '/' ? 'tools/characters/review/index.html' : url);
  if (!file.startsWith(REPO) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT);

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 400, height: 600 } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__ready);
const info = await page.evaluate(() => window.__init());
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const png = (d) => Buffer.from(d.split(',')[1], 'base64');
const W = 360, H = 560;
const lineup = [];
for (let vi = 0; vi < info.variants.length; vi++) {
  const id = info.variants[vi];
  if (only && !only.includes(id)) continue;
  const tiles = [];
  for (const lod of ['lod0', 'lod1']) {
    for (const [clip, t] of [['idle', 1.0], ['walk', 0.25]]) {
      const r = await page.evaluate(([vi, lod, clip, t]) => window.__pose(vi, lod, clip, t), [vi, lod, clip, t]);
      const hh = await page.evaluate((vi) => window.__height(vi), vi);
      for (const view of ['front', 'side', 'back']) tiles.push(png(await page.evaluate(([v, h]) => window.__shot(v, h), [view, hh])));
      if (lod === 'lod0' && clip === 'idle') {
        tiles.push(png(await page.evaluate((h) => window.__shot('front', h, 3.2), hh)));
        lineup.push(tiles[0]);
      } else tiles.push(null);
      void r;
    }
  }
  const comps = tiles.map((b, i) => b && { input: b, left: (i % 4) * W, top: Math.floor(i / 4) * H }).filter(Boolean);
  await sharp({ create: { width: W * 4, height: H * 4, channels: 3, background: '#555' } }).composite(comps).png().toFile(path.join(OUT, `${id}.png`));
  // Clip sheet (LOD0, three-quarter view): run, walk_back, strafe, jump crouch, jump air, fidget.
  const ct = [];
  for (const [clip, t] of [['run', 0.2], ['walk_back', 0.3], ['strafe_left', 0.3], ['jump', 0.5], ['jump', 0.95], ['idle_fidget', 5.0]]) {
    await page.evaluate(([vi, clip, t]) => window.__pose(vi, 'lod0', clip, t), [vi, clip, t]);
    const hh = await page.evaluate((vi) => window.__height(vi), vi);
    ct.push(png(await page.evaluate((h) => window.__shot('three', h), clip === 'jump' ? hh * 1.2 : hh)));
  }
  await sharp({ create: { width: W * 6, height: H, channels: 3, background: '#555' } })
    .composite(ct.map((b, i) => ({ input: b, left: i * W, top: 0 }))).png().toFile(path.join(OUT, `${id}-clips.png`));
  console.log('wrote', id);
}
if (!only) {
  await sharp({ create: { width: W * lineup.length, height: H, channels: 3, background: '#555' } })
    .composite(lineup.map((b, i) => ({ input: b, left: i * W, top: 0 }))).png().toFile(path.join(OUT, 'lineup-lod0.png'));
}
await browser.close();
server.close();
