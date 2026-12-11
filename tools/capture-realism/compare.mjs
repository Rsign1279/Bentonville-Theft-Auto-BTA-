// Before/after comparison sheets for the realism captures (sharp only).
//
//   node tools/capture-realism/compare.mjs --root <round2 dir> [--presets default,medium,high,ultra]
//        [--highlights preset:scene,preset:scene,...]
//
// Reads <root>/before/<preset>/ and <root>/after/<preset>/ and writes into <root>/compare/:
//   <preset>/<scene>.png        one side-by-side Before | After per scene (montage scenes stack)
//   overview-<preset>.png       six telling scenes, one Before | After row each
//   highlights.png              the pairs named by --highlights, one row each
//   jpg/                        JPG copies (quality 85, max width 1600) of overviews and highlights
//
// Round three adds: --before <dir> and --after <dir> (each holding <preset>/), --out <dir>,
// --scenes a,b,c (default: the round-two scenes), --overview a,b,c, --tag <file-name prefix
// for overviews and highlights>, --title <highlights heading>, --before-label, --after-label.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return acc;
}, []));
const root = args.root;
if (!root && !(args.before && args.after && args.out)) { console.error('--root <round2 dir> (or --before, --after and --out) is required'); process.exit(2); }
const presets = (args.presets || 'default,medium,high,ultra').split(',');
const out = args.out || join(root, 'compare');
const beforeRoot = args.before || join(root, 'before'), afterRoot = args.after || join(root, 'after');
const tag = args.tag ? `${args.tag}-` : '';
const BEFORE_LABEL = args['before-label'] || 'Before', AFTER_LABEL = args['after-label'] || 'After';

export const PRESET_NAMES = { default: 'Default (Low)', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
// Scenes whose capture is a montage of several frames.
const MONTAGE = { 'walk-strip': 'walk-strip-montage.png', 'car-hit': 'car-hit-montage.png', 'car-hit-hook': 'car-hit-hook-montage.png' };
const ROUND_TWO_SCENES = ['square', 'residential', 'night', 'noon', 'golden', 'squarenight', 'ped-closeup', 'walk-strip',
  'car-closeup-day', 'car-closeup-night', 'car-reflection', 'car-hit', 'water-lake', 'water-pond', 'water-creek',
  'fountain', 'wet-road-night'];
const SCENES = args.scenes ? args.scenes.split(',') : ROUND_TWO_SCENES;
const OVERVIEW = args.overview ? args.overview.split(',') : ['ped-closeup', 'car-closeup-day', 'car-hit', 'water-lake', 'wet-road-night', 'square'];

const BG = '#16181c';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function imageFor(dir, scene) {
  const f = join(dir, MONTAGE[scene] || `${scene}.png`);
  return existsSync(f) ? f : null;
}

function textSvg(width, height, text, { size = 28, weight = 600, color = '#f2f2f2', bg = BG, align = 'left', pad = 14 } = {}) {
  const x = align === 'center' ? width / 2 : pad;
  const anchor = align === 'center' ? 'middle' : 'start';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${bg}"/>
    <text x="${x}" y="${height / 2}" dominant-baseline="central" text-anchor="${anchor}"
      font-family="Inter, DejaVu Sans, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(text)}</text>
  </svg>`);
}

async function resized(file, width) {
  const img = sharp(file).resize({ width });
  const buf = await img.png().toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, width: meta.width, height: meta.height };
}

// One labelled cell: a "Before"/"After" tag band above the picture.
async function cell(file, width, tag, tagColor) {
  const pic = await resized(file, width);
  const band = 40;
  const canvas = sharp({ create: { width: pic.width, height: pic.height + band, channels: 3, background: BG } });
  return {
    width: pic.width,
    height: pic.height + band,
    buf: await canvas.composite([
      { input: textSvg(pic.width, band, tag, { size: 24, color: tagColor }), top: 0, left: 0 },
      { input: pic.buf, top: band, left: 0 },
    ]).png().toBuffer(),
  };
}

const BEFORE_TAG = '#c9c9c9';
const AFTER_TAG = '#7fd6a0';

// A titled pair. side: cells left/right; stack: before above after.
async function pair(beforeFile, afterFile, title, { width, stack = false, gap = 12 }) {
  const b = await cell(beforeFile, width, BEFORE_LABEL, BEFORE_TAG);
  const a = await cell(afterFile, width, AFTER_LABEL, AFTER_TAG);
  const titleH = 52;
  const w = stack ? width + gap * 2 : width * 2 + gap * 3;
  const h = titleH + (stack ? b.height + a.height + gap * 2 : Math.max(b.height, a.height) + gap);
  const parts = [{ input: textSvg(w, titleH, title, { size: 30, weight: 700 }), top: 0, left: 0 }];
  if (stack) {
    parts.push({ input: b.buf, top: titleH, left: gap }, { input: a.buf, top: titleH + b.height + gap, left: gap });
  } else {
    parts.push({ input: b.buf, top: titleH, left: gap }, { input: a.buf, top: titleH, left: gap * 2 + width });
  }
  const buf = await sharp({ create: { width: w, height: h, channels: 3, background: BG } }).composite(parts).png().toBuffer();
  return { buf, width: w, height: h };
}

async function column(rows, file, header) {
  const width = Math.max(...rows.map((r) => r.width));
  const headH = header ? 70 : 0;
  const height = headH + rows.reduce((s, r) => s + r.height + 10, 0);
  const parts = header ? [{ input: textSvg(width, headH, header, { size: 36, weight: 800, align: 'left', pad: 16 }), top: 0, left: 0 }] : [];
  let y = headH;
  for (const r of rows) { parts.push({ input: r.buf, top: y, left: 0 }); y += r.height + 10; }
  await sharp({ create: { width, height, channels: 3, background: BG } }).composite(parts).png({ compressionLevel: 9 }).toFile(file);
  return file;
}

async function toJpg(file, dest) {
  await sharp(file).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toFile(dest);
}

const sceneTitle = (preset, scene) => `${PRESET_NAMES[preset] || preset}  ·  ${scene}`;

async function main() {
  mkdirSync(join(out, 'jpg'), { recursive: true });
  const made = [];
  for (const preset of presets) {
    const bdir = join(beforeRoot, preset), adir = join(afterRoot, preset);
    if (!existsSync(bdir) || !existsSync(adir)) { console.log(`skip ${preset}: missing before or after`); continue; }
    mkdirSync(join(out, preset), { recursive: true });
    for (const scene of SCENES) {
      const b = imageFor(bdir, scene), a = imageFor(adir, scene);
      if (!b || !a) { console.log(`${preset} ${scene}: missing ${!b ? 'before' : 'after'}`); continue; }
      const stack = Boolean(MONTAGE[scene]);
      const p = await pair(b, a, sceneTitle(preset, scene), { width: stack ? 1932 : 1280, stack });
      const f = join(out, preset, `${scene}.png`);
      await sharp(p.buf).png({ compressionLevel: 9 }).toFile(f);
      made.push(f);
    }
    const rows = [];
    for (const scene of OVERVIEW) {
      const b = imageFor(bdir, scene), a = imageFor(adir, scene);
      if (b && a) rows.push(await pair(b, a, scene, { width: 800 }));
    }
    if (rows.length) {
      const f = await column(rows, join(out, `${tag}overview-${preset}.png`), `${PRESET_NAMES[preset] || preset}: ${BEFORE_LABEL.toLowerCase()} | ${AFTER_LABEL.toLowerCase()}`);
      await toJpg(f, join(out, 'jpg', `${tag}overview-${preset}.jpg`));
      made.push(f);
    }
  }
  if (args.highlights) {
    const rows = [];
    for (const item of args.highlights.split(',')) {
      const [preset, scene] = item.split(':');
      const b = imageFor(join(beforeRoot, preset), scene), a = imageFor(join(afterRoot, preset), scene);
      if (!b || !a) { console.log(`highlight ${item}: missing image`); continue; }
      rows.push(await pair(b, a, sceneTitle(preset, scene), { width: 800 }));
    }
    const f = await column(rows, join(out, `${tag}highlights.png`), args.title || 'Round-two realism: before | after highlights');
    await toJpg(f, join(out, 'jpg', `${tag}highlights.jpg`));
    made.push(f);
  }
  console.log(`${made.length} sheets in ${out}`);
  console.log(readdirSync(join(out, 'jpg')).join(' '));
}

main().catch((e) => { console.error(e); process.exit(1); });
