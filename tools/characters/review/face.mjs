// Face-light check: renders head close-ups with the game's own character material and measures how much
// of the sunlit face luma a face keeps in shade (side-lit cheek and fully shaded face). Writes a sheet.
//   node tools/characters/review/face.mjs [outDir]   (ONLY=id1,id2 limits the variants)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import sharp from 'sharp';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.argv[2] || '/tmp/face-light';
const PORT = Number(process.env.PORT || 4661);
const CHROME = process.env.CHROME || '/home/claude/tools/chrome/chrome-headless-shell/linux-141.0.7390.37/chrome-headless-shell-linux64/chrome-headless-shell';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
fs.mkdirSync(OUT, { recursive: true });
const { outputFiles: [bundle] } = await build({
  entryPoints: [path.join(REPO, 'src/characters/material.ts')], bundle: true, write: false, format: 'esm', external: ['three'], logLevel: 'silent',
});
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/.review/material.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(bundle.contents); return; }
  const file = path.join(REPO, url === '/' ? 'tools/characters/review/index.html' : url);
  if (!file.startsWith(REPO) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1');

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 400, height: 600 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
await page.goto(`http://127.0.0.1:${PORT}/?${process.env.NOREAL ? '' : 'real'}`);
await page.waitForFunction(() => window.__ready);
if (process.env.DIAG) await page.evaluate(() => { window.__diag = 1; });
const info = await page.evaluate(() => window.__init());
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const W = 360, H = 560;
const tiles = [], rows = [];
for (let vi = 0; vi < info.variants.length; vi++) {
  const id = info.variants[vi];
  if (only && !only.includes(id)) continue;
  const r = await page.evaluate(async ([vi]) => {
    const T = window.__THREE, scene = window.__scene, sun = window.__sun, cam = window.__cam, renderer = window.__renderer;
    window.__pose(vi, 'lod0', 'idle', 1.0);
    // Midday balance close to the game's weather (sun 3.6, hemisphere 1.0 under a blue dome, sky probe).
    sun.intensity = 3.6; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; sun.color.setHex(0xfff2e2); scene.environmentIntensity = 0.3;
    scene.traverse((o) => { if (o.isHemisphereLight) { o.intensity = 1.0; o.color.setHex(0x8fa8c8); o.groundColor.setHex(0x4f4a40); } });
    const rig = window.__current();
    rig.mesh.receiveShadow = true;
    const head = rig.bones.find((b) => b.name === 'head');
    const hp = head.getWorldPosition(new T.Vector3());
    const face = new T.Vector3(hp.x, hp.y + 0.07, hp.z);
    cam.fov = 18; cam.aspect = 360 / 560; cam.updateProjectionMatrix();
    cam.position.set(face.x, face.y + 0.02, face.z + 1.1); cam.lookAt(face);
    // Occluder over the head for the shade shot (casts the sun's shadow on the whole face).
    let roof = scene.getObjectByName('face-roof');
    if (!roof) { roof = new T.Mesh(new T.BoxGeometry(3, 0.02, 3), new T.MeshBasicMaterial({ color: 0x333333 })); roof.name = 'face-roof'; roof.castShadow = true; roof.visible = false; scene.add(roof); }
    roof.position.set(face.x + 0.9, face.y + 0.6, face.z); roof.layers.set(0);
    const shots = {};
    const gl = renderer.getContext();
    const sample = (p) => { const v = p.clone().project(cam); return [Math.round((v.x * 0.5 + 0.5) * 360), Math.round((0.5 - v.y * 0.5) * 560)]; };
    const cheekL = new T.Vector3(face.x + 0.042, face.y - 0.045, face.z + 0.075), cheekR = new T.Vector3(face.x - 0.038, face.y - 0.045, face.z + 0.075);
    const shot = (name, sunPos, shade) => {
      sun.position.set(face.x + sunPos[0], face.y + sunPos[1], face.z + sunPos[2]); sun.target.position.copy(face); sun.target.updateMatrixWorld();
      roof.visible = shade; scene.background = new T.Color(0x9aa3ad);
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      if (window.__debugSun) { sun.intensity = window.__debugSun; }
      renderer.render(scene, cam);
      shots[name] = { url: renderer.domElement.toDataURL('image/png'), lit: sample(cheekL), dark: sample(cheekR) };
    };
    shot('side', [3, 2.2, 1.2], false);       // key from the character's left, slightly in front
    shot('front', [0.8, 2.8, 3], false);
    shot('shade', [3, 2.2, 1.2], true);
    roof.visible = false;
    return Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, { lit: v.lit, dark: v.dark, url: v.url }]));
  }, [vi]);
  for (const k of ['side', 'front', 'shade']) {
    const img = await sharp(Buffer.from(r[k].url.split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    const luma = ([x, y]) => { let s = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const i = ((y + dy) * W + x + dx) * 3; s += 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2]; } return s / 49; };
    r[k].litXY = r[k].lit; r[k].lit = luma(r[k].litXY); r[k].dark = luma(r[k].dark);
  }
  if (process.env.DIAG) console.log(id, r.side.litXY, r.side.lit, r.side.dark);
  const sideRatio = r.side.dark / r.side.lit, shadeRatio = Math.min(r.shade.lit, r.shade.dark) / r.side.lit;
  rows.push({ id, side: [r.side.lit, r.side.dark].map((x) => +x.toFixed(1)), shade: [r.shade.lit, r.shade.dark].map((x) => +x.toFixed(1)), sideRatio: +sideRatio.toFixed(3), shadeRatio: +shadeRatio.toFixed(3) });
  for (const k of ['side', 'front', 'shade']) tiles.push(Buffer.from(r[k].url.split(',')[1], 'base64'));
}
const per = 3, n = tiles.length / per;
await sharp({ create: { width: W * per, height: H * n, channels: 3, background: '#555' } })
  .composite(tiles.map((b, i) => ({ input: b, left: (i % per) * W, top: Math.floor(i / per) * H }))).png().toFile(path.join(OUT, 'faces.png'));
fs.writeFileSync(path.join(OUT, 'faces.json'), JSON.stringify(rows, null, 1));
console.table(rows.map((r) => ({ id: r.id, side: r.side.join('/'), shade: r.shade.join('/'), sideRatio: r.sideRatio, shadeRatio: r.shadeRatio })));
await browser.close(); server.close();
