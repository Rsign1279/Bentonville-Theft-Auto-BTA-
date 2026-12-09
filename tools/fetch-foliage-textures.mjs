/**
 * Bakes the shipped foliage tiles from CC0 sources.
 *
 *   node tools/fetch-foliage-textures.mjs
 *
 * Sources (all CC0):
 *   ambientCG Leaf001 / Leaf002 / Leaf003, Grass004 — https://ambientcg.com/license
 *   Poly Haven bark_willow — https://polyhaven.com/license
 *
 * The leaf plates are single-leaf scans with a separate opacity map. This script
 * composes them into per-species branch sprays with authored silhouettes so the
 * game ships one alpha-tested atlas per tree family instead of a photo library.
 * Downloads are cached under the system temp directory; only the derived tiles
 * are written to public/textures/foliage/.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const output = resolve(process.env.TEXTURE_OUT || 'public/textures/foliage');
const cache = join(tmpdir(), 'bta-foliage-sources');
const cell = 256;
const canopySize = [cell * 4, cell * 4];
const roadsideSize = [cell * 4, cell * 2];
const margin = 8;

const sources = {
  leafA: {
    name: 'ambientCG Leaf001 (Color)',
    url: 'https://ambientcg.com/get?file=Leaf001_1K-JPG.zip',
    archive: 'Leaf001_1K-JPG_Color.jpg',
    source: 'https://ambientcg.com/view?id=Leaf001',
    license: 'CC0 1.0',
  },
  leafAMask: {
    name: 'ambientCG Leaf001 (Opacity)',
    url: 'https://ambientcg.com/get?file=Leaf001_1K-JPG.zip',
    archive: 'Leaf001_1K-JPG_Opacity.jpg',
  },
  leafB: {
    name: 'ambientCG Leaf002 (Color)',
    url: 'https://ambientcg.com/get?file=Leaf002_1K-JPG.zip',
    archive: 'Leaf002_1K-JPG_Color.jpg',
    source: 'https://ambientcg.com/view?id=Leaf002',
    license: 'CC0 1.0',
  },
  leafBMask: {
    name: 'ambientCG Leaf002 (Opacity)',
    url: 'https://ambientcg.com/get?file=Leaf002_1K-JPG.zip',
    archive: 'Leaf002_1K-JPG_Opacity.jpg',
  },
  leafC: {
    name: 'ambientCG Leaf003 (Color)',
    url: 'https://ambientcg.com/get?file=Leaf003_1K-JPG.zip',
    archive: 'Leaf003_1K-JPG_Color.jpg',
    source: 'https://ambientcg.com/view?id=Leaf003',
    license: 'CC0 1.0',
  },
  leafCMask: {
    name: 'ambientCG Leaf003 (Opacity)',
    url: 'https://ambientcg.com/get?file=Leaf003_1K-JPG.zip',
    archive: 'Leaf003_1K-JPG_Opacity.jpg',
  },
  lawn: {
    name: 'ambientCG Grass004 (Color)',
    url: 'https://ambientcg.com/get?file=Grass004_1K-JPG.zip',
    archive: 'Grass004_1K-JPG_Color.jpg',
    source: 'https://ambientcg.com/view?id=Grass004',
    license: 'CC0 1.0',
  },
  bark: {
    name: 'Poly Haven bark_willow (Diffuse)',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/bark_willow/bark_willow_diff_1k.jpg',
    source: 'https://polyhaven.com/a/bark_willow',
    license: 'CC0 1.0',
  },
};

async function download(key, entry) {
  const target = join(cache, key);
  if (existsSync(target)) return readFile(target);
  const response = await fetch(entry.url);
  if (!response.ok) throw new Error(`${entry.name}: ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  await writeFile(entry.archive ? `${target}.zip` : target, body);
  if (entry.archive) {
    const { execFileSync } = await import('node:child_process');
    execFileSync('unzip', ['-o', '-q', `${target}.zip`, entry.archive, '-d', cache]);
    const extracted = join(cache, entry.archive);
    const bytes = await readFile(extracted);
    await writeFile(target, bytes);
    return bytes;
  }
  return body;
}

const jpeg = buffer => `data:image/jpeg;base64,${buffer.toString('base64')}`;

/* Runs inside the browser: decodes the CC0 plates, cuts them out with their
   opacity maps, then paints the atlas cells. */
async function bake(plates, spec) {
  const paint = async ({cell, margin, size, spec, plates}) => {
    const tau = Math.PI * 2;
    const canvas = (width, height) => {
      const element = document.createElement('canvas');
      element.width = width;
      element.height = height;
      return element;
    };
    const surfaceOf = (width, height) => {
      const element = canvas(width, height);
      const context = element.getContext('2d');

      return {element, context};
    };
    const decode = source => new Promise((done, fail) => {
      const image = new Image();
      image.onload = () => done(image);
      image.onerror = () => fail(new Error('decode'));
      image.src = source;
    });
    const cutout = async (color, mask) => {
      const [paintLayer, maskLayer] = await Promise.all([decode(color), decode(mask)]);
      const width = paintLayer.width, height = paintLayer.height;
      const {element: surface, context} = surfaceOf(width, height);
      context.drawImage(paintLayer, 0, 0);
      context.drawImage(maskLayer, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const {element: both, context: out} = surfaceOf(width, height);
      const image = out.createImageData(width, height);
      for (let i = 0; i < pixels.length; i += 4) {
        image.data[i] = pixels[i];
        image.data[i + 1] = pixels[i + 1];
        image.data[i + 2] = pixels[i + 2];
        image.data[i + 3] = pixels[i + 4];
      }
      out.putImageData(image, 0, 0);
      return surface;
    };
    const tint = (sprite, color, shade) => {
      const {element: surface, context} = surfaceOf(sprite.width, sprite.height);
      context.drawImage(sprite, 0, 0);
      context.globalCompositeOperation = 'source-atop';
      context.globalAlpha = .42;
      context.fillStyle = color;
      context.fillRect(0, 0, surface.width, surface.height);
      context.globalAlpha = .16;
      context.fillStyle = shade > .5 ? '#e9f6c4' : '#1b2c0e';
      context.fillRect(0, 0, surface.width, surface.height);
      return surface;
    };
    const seeded = seed => {
      let state = seed >>> 0;
      return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    };

    // Every species gets a different twig skeleton and leaf rhythm.
    const species = {
      oak: {leaves: [30, 40], scale: [.13, .19], clusters: 6, twigs: 5, droop: .10},
      elm: {leaves: [40, 54], scale: [.09, .14], clusters: 5, twigs: 6, droop: .26},
      maple: {leaves: [26, 34], scale: [.14, .20], clusters: 5, twigs: 5, droop: .07},
      ornamental: {leaves: [30, 40], scale: [.08, .12], clusters: 5, twigs: 4, droop: .20},
      hedge: {leaves: [52, 70], scale: [.09, .14], clusters: 7, twigs: 5, droop: .34},
      pine: {needles: true},
      dogwood: {leaves: [24, 32], scale: [.12, .17], clusters: 4, twigs: 3, droop: .14},
    };
    const sprites = {};
    for (const key of ['leafA', 'leafB', 'leafC']) sprites[key] = await cutout(plates[key], plates[`${key}Mask`]);
    const build = (name, random, plate, color, shade, cellSize, detail) => {
      const form = species[name];
      const {element: surface, context} = surfaceOf(cellSize, cellSize);
      const leaf = tint(sprites[plate], color, shade);
      const centre = cellSize * .5;
      // Twigs fan from a thin socket so the card reads as one branch spray.
      const twigCount = form.twigs;
      for (let twig = 0; twig < twigCount; twig++) {
        const heading = (twig / twigCount) * tau + (random() - .5) * .9 - Math.PI * .5;
        const reach = cellSize * (.30 + random() * .17);
        const tipX = centre + Math.cos(heading) * reach, tipY = centre + Math.sin(heading) * reach;
        const bend = (random() - .5) * cellSize * .12;
        context.strokeStyle = 'rgba(92,80,52,.92)';
        context.lineWidth = Math.max(1, cellSize * .010);
        context.beginPath();
        context.moveTo(centre, centre + cellSize * .04);
        context.quadraticCurveTo(centre + Math.cos(heading) * reach * .5 - Math.sin(heading) * bend,
          centre + Math.sin(heading) * reach * .5 + Math.cos(heading) * bend, tipX, tipY);
        context.stroke();
        const leaves = Math.round((form.leaves[0] + random() * (form.leaves[1] - form.leaves[0])) * detail ** 1.55);
        for (let i = 0; i < leaves; i++) {
          const along = .18 + random() * .86;
          const px = centre + Math.cos(heading) * reach * along - Math.sin(heading) * bend * along * 2 * (1 - along);
          const py = centre + Math.sin(heading) * reach * along + Math.cos(heading) * bend * along * 2 * (1 - along)
            + form.droop * cellSize * along * along * .32;
          const size = cellSize * (form.scale[0] + random() * (form.scale[1] - form.scale[0])) * detail ** -.02;
          const angle = heading + Math.PI * .5 + (random() - .5) * 2.4;
          context.save();
          context.translate(px, py);
          context.rotate(angle);
          const flip = random() < .5 ? -1 : 1;
          context.scale(size * flip, size);
          context.globalAlpha = .93 + random() * .07;
          context.drawImage(leaf, -.5, -.5, 1, 1);
          context.restore();
        }
      }
      // Loose filler leaves close the holes between twigs so a small card still
      // masks the sky behind it.
      const filler = Math.round((10 + random() * 10) * detail);
      for (let i = 0; i < filler; i++) {
        const px = cellSize * (.14 + random() * .72), py = cellSize * (.14 + random() * .72);
        const size = cellSize * (form.scale[0] + random() * (form.scale[1] - form.scale[0])) * .82 * detail ** -.02;
        context.save();
        context.translate(px, py);
        context.rotate(random() * tau);
        context.scale(size, size * (.8 + random() * .35));
        context.globalAlpha = .88 + random() * .12;
        context.drawImage(leaf, -.5, -.5, 1, 1);
        context.restore();
      }
      // A few terminal tufts keep the silhouette from reading as a star.
      const clusters = form.clusters;
      for (let cluster = 0; cluster < clusters; cluster++) {
        const angle = (cluster / clusters) * tau + random() * .8;
        const radius = cellSize * (.16 + random() * .26);
        for (let i = 0; i < 4; i++) {
          const px = centre + Math.cos(angle) * radius + (random() - .5) * cellSize * .17;
          const py = centre + Math.sin(angle) * radius + (random() - .5) * cellSize * .17;
          const size = cellSize * (form.scale[0] + random() * (form.scale[1] - form.scale[0])) * .9 * detail ** -.02;
          context.save();
          context.translate(px, py);
          context.rotate(random() * tau);
          context.scale(size, size * (.82 + random() * .3));
          context.drawImage(leaf, -.5, -.5, 1, 1);
          context.restore();
        }
      }
      return surface;
    };
    const needles = (name, random, color, cellSize) => {
      const {element: surface, context} = surfaceOf(cellSize, cellSize);
      const centre = cellSize * .5;
      for (let twig = 0; twig < 7; twig++) {
        const heading = (twig / 7) * tau + (random() - .5) * .5 - Math.PI * .5;
        const reach = cellSize * (.28 + random() * .17);
        context.strokeStyle = '#6c5c40';
        context.lineWidth = Math.max(1, cellSize * .008);
        context.beginPath();
        context.moveTo(centre, centre);
        context.lineTo(centre + Math.cos(heading) * reach, centre + Math.sin(heading) * reach);
        context.stroke();
        for (let needle = 0; needle < 22; needle++) {
          const along = .14 + random() * .86;
          const side = needle % 2 ? 1 : -1;
          const spread = (random() - .5) * .5;
          const length = cellSize * (.06 + random() * .055);
          const rootX = centre + Math.cos(heading) * reach * along;
          const rootY = centre + Math.sin(heading) * reach * along;
          const angle = heading + side * (.42 + spread);
          context.strokeStyle = color;
          context.lineWidth = Math.max(1, cellSize * .0072);
          context.beginPath();
          context.moveTo(rootX, rootY);
          context.lineTo(rootX + Math.cos(angle) * length, rootY + Math.sin(angle) * length);
          context.stroke();
        }
      }
      return surface;
    };
    const {element: atlas, context} = surfaceOf(spec.size[0], spec.size[1]);
    for (const [index, recipe] of spec.entries.entries()) {
      const random = seeded(9173 + index * 5779);
      const column = index % 4, row = Math.floor(index / 4);
      const surface = recipe.needles
        ? needles(recipe.name, random, recipe.needleColor, cell - margin * 2)
        : build(recipe.name, random, recipe.plate, recipe.color, recipe.shade, cell - margin * 2,
          recipe.detail ?? 1);
      context.drawImage(surface, column * cell + margin, row * cell + margin);
    }
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = 'rgba(0,0,0,.09)';
    context.fillRect(0, 0, spec.size[0], spec.size[1]);
    context.globalCompositeOperation = 'source-over';
    // Crisp leaf edges survive alpha testing and mip thinning; the photo plates
    // carry soft mattes that would otherwise erode every leaf.
    const frame = context.getImageData(0, 0, spec.size[0], spec.size[1]);
    for (let i = 3; i < frame.data.length; i += 4) {
      frame.data[i] = Math.max(0, Math.min(255, (frame.data[i] - 52) * 2.15));
    }
    context.putImageData(frame, 0, 0);
    return atlas.toDataURL('image/png');
  };
  return chromium.launch({ headless: true }).then(async browser => {
    try {
      const page = await browser.newPage();
      return await page.evaluate(paint, {spec, plates, cell, margin});
    } finally {
      await browser.close();
    }
  });
}

// Rows are green/autumn at coarse detail then green/autumn at fine detail.
// Cards near the camera sample the fine rows; cards past ~22 m sample coarse.
const canopyAtlas = {
  size: canopySize,
  entries: [
    {name: 'oak', plate: 'leafA', color: '#8fb95c', shade: .38, detail: 6},
    {name: 'elm', plate: 'leafC', color: '#9cc165', shade: .44, detail: 6},
    {name: 'maple', plate: 'leafB', color: '#92b85a', shade: .46, detail: 6},
    {name: 'ornamental', plate: 'leafA', color: '#86ab59', shade: .40, detail: 6},
    {name: 'oak', plate: 'leafA', color: '#d7a24f', shade: .30, detail: 6},
    {name: 'elm', plate: 'leafC', color: '#dcb05c', shade: .34, detail: 6},
    {name: 'maple', plate: 'leafB', color: '#cf8046', shade: .28, detail: 6},
    {name: 'hedge', plate: 'leafC', color: '#79a555', shade: .34, detail: 6},
    {name: 'oak', plate: 'leafA', color: '#8fb95c', shade: .38, detail: 6},
    {name: 'elm', plate: 'leafC', color: '#9cc165', shade: .44, detail: 6},
    {name: 'maple', plate: 'leafB', color: '#92b85a', shade: .46, detail: 6},
    {name: 'ornamental', plate: 'leafA', color: '#86ab59', shade: .40, detail: 6},
    {name: 'oak', plate: 'leafA', color: '#d7a24f', shade: .30, detail: 6},
    {name: 'elm', plate: 'leafC', color: '#dcb05c', shade: .34, detail: 6},
    {name: 'maple', plate: 'leafB', color: '#cf8046', shade: .28, detail: 6},
    {name: 'hedge', plate: 'leafC', color: '#79a555', shade: .34, detail: 6},
  ],
};
const roadsideAtlas = {
  size: roadsideSize,
  entries: [
    {name: 'oak', plate: 'leafB', color: '#8fb95c', shade: .40},
    {name: 'maple', plate: 'leafA', color: '#96bd5f', shade: .42},
    {name: 'pine', needles: true, needleColor: '#4f6c3c'},
    {name: 'dogwood', plate: 'leafC', color: '#9fc56a', shade: .48},
    {name: 'oak', plate: 'leafC', color: '#93ba60', shade: .36},
    {name: 'maple', plate: 'leafB', color: '#9dbd61', shade: .44},
    {name: 'pine', needles: true, needleColor: '#5b7440'},
    {name: 'dogwood', plate: 'leafA', color: '#a9c971', shade: .46},
  ],
};

const write = async (name, dataUrl) => {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bytes = Buffer.from(base64, 'base64');
  await writeFile(join(output, name), bytes);
  console.log(`${name} ${(bytes.length / 1024).toFixed(0)} kB`);
  return bytes.length;
};

await mkdir(cache, {recursive: true});
await mkdir(output, {recursive: true});
const files = {};
for (const [key, entry] of Object.entries(sources)) files[key] = jpeg(await download(key, entry));
const plates = {leafA: files.leafA, leafB: files.leafB, leafC: files.leafC,
  leafAMask: files.leafAMask, leafBMask: files.leafBMask, leafCMask: files.leafCMask};

let total = 0;
total += await write('canopy-atlas.png', await bake(plates, canopyAtlas));
total += await write('roadside-atlas.png', await bake(plates, roadsideAtlas));

const browser = await chromium.launch({headless: true});
try {
  const page = await browser.newPage();
  // Both tiles multiply an existing surface tint, so they are graded back to the
  // mean of the painted tile they replace before they ship.
  for (const [name, source, width, quality, mean] of [
    ['bark.jpg', files.bark, 512, .86, [151, 133, 114]],
    ['lawn.jpg', files.lawn, 512, .84, [222, 218, 196]],
  ]) {
    const dataUrl = await page.evaluate(async ({source, width, quality, mean}) => {
      const image = new Image();
      await new Promise((done, fail) => { image.onload = done; image.onerror = fail; image.src = source; });
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = width;
      const context = canvas.getContext('2d');

      context.drawImage(image, 0, 0, width, width);
      const frame = context.getImageData(0, 0, width, width);
      const sum = [0, 0, 0];
      for (let i = 0; i < frame.data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += frame.data[i + c];
      const pixels = width * width;
      const gain = mean.map((target, c) => target / (sum[c] / pixels));
      for (let i = 0; i < frame.data.length; i += 4) {
        for (let c = 0; c < 3; c++) frame.data[i + c] = Math.min(255, frame.data[i + c] * gain[c]);
      }
      context.putImageData(frame, 0, 0);
      return canvas.toDataURL('image/jpeg', quality);
    }, {source, width, quality, mean});
    total += await write(name, dataUrl);
  }
} finally {
  await browser.close();
}

const manifest = {
  generated: 'node tools/fetch-foliage-textures.mjs',
  license: 'All sources are CC0 1.0; see CREDITS.md.',
  sources: Object.values(sources).filter(entry => entry.source)
    .map(({name, source, license}) => ({name, source, license})),
  tiles: {canopy: {cell, grid: [4, 4]}, roadside: {cell, grid: [4, 2]}},
};
await writeFile(join(output, 'sources.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`foliage payload ${(total / 1024).toFixed(0)} kB`);
