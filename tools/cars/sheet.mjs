// node tools/cars/sheet.mjs out.png a.png b.png ... -> vertical contact sheet (for review only)
import sharp from 'sharp';
const [out, ...files] = process.argv.slice(2);
const width = Number(process.env.SHEET_W || 760);
const imgs = await Promise.all(files.map(f => sharp(f).resize(width).toBuffer()));
const metas = await Promise.all(imgs.map(b => sharp(b).metadata()));
const H = metas.reduce((a, m) => a + m.height, 0);
let top = 0;
await sharp({create: {width, height: H, channels: 3, background: '#000'}})
  .composite(imgs.map((b, i) => { const o = {input: b, top, left: 0}; top += metas[i].height; return o; }))
  .toFile(out);
