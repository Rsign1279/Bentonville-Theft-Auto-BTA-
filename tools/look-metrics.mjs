#!/usr/bin/env node
/**
 * Visual regression metrics for the fixed camera set.
 *
 * Reads PNG captures and reports the numbers a reviewer can argue about:
 * mean luma and channel means, saturation, specular share, local flat-fill
 * share, adjacent-pixel delta and the corner-to-centre vignette ratio.
 * With two paths it also prints the per-pixel change share.
 *
 *   node tools/look-metrics.mjs artifacts/look/square.png artifacts/look-ultra/ultra-square.png
 *
 * Dependency-free on purpose: PNG decode is zlib plus the five filter types,
 * so CI can score captures without a browser or an image library.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const channels = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let offset = 8, width = 0, height = 0, depth = 8, colorType = 6, interlace = 0;
  const data = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset), type = buffer.toString('ascii', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      depth = body[8]; colorType = body[9]; interlace = body[12];
    } else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (depth !== 8 || interlace) throw new Error(`unsupported PNG: depth ${depth}, interlace ${interlace}`);
  const count = channels[colorType];
  if (!count) throw new Error(`unsupported colour type ${colorType}`);
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * count;
  const out = new Uint8Array(width * height * 3);
  const prior = new Uint8Array(stride), line = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const start = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const value = raw[start + x];
      const left = x >= count ? line[x - count] : 0;
      const above = prior[x];
      const upperLeft = x >= count ? prior[x - count] : 0;
      let recon;
      switch (filter) {
        case 0: recon = value; break;
        case 1: recon = value + left; break;
        case 2: recon = value + above; break;
        case 3: recon = value + ((left + above) >> 1); break;
        case 4: {
          const estimate = left + above - upperLeft;
          const toLeft = Math.abs(estimate - left), toAbove = Math.abs(estimate - above), toCorner = Math.abs(estimate - upperLeft);
          recon = value + (toLeft <= toAbove && toLeft <= toCorner ? left : toAbove <= toCorner ? above : upperLeft);
          break;
        }
        default: throw new Error(`bad filter ${filter}`);
      }
      line[x] = recon & 0xff;
    }
    prior.set(line);
    for (let x = 0; x < width; x++) {
      const target = (y * width + x) * 3, source = x * count;
      out[target] = line[source];
      out[target + 1] = count >= 3 ? line[source + 1] : line[source];
      out[target + 2] = count >= 3 ? line[source + 2] : line[source];
    }
  }
  return { width, height, pixels: out };
}

const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const saturation = (r, g, b) => {
  const high = Math.max(r, g, b), low = Math.min(r, g, b);
  return high ? (high - low) / high : 0;
};

export function measure({ width, height, pixels }) {
  const total = width * height;
  let r = 0, g = 0, b = 0, light = 0, saturationSum = 0, specular = 0, flat = 0, adjacent = 0;
  let centre = 0, centreCount = 0, corner = 0, cornerCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 3;
      const red = pixels[index], green = pixels[index + 1], blue = pixels[index + 2];
      r += red; g += green; b += blue; light += luma(red, green, blue);
      saturationSum += saturation(red, green, blue);
      if (Math.min(red, green, blue) > 235) specular++;
      if (x + 1 < width) adjacent += Math.abs(luma(red, green, blue) - luma(pixels[index + 3], pixels[index + 4], pixels[index + 5]));
      const dx = x / width - .5, dy = y / height - .5, radius = dx * dx + dy * dy;
      if (radius < .02) { centre += luma(red, green, blue); centreCount++; }
      if (radius > .20) { corner += luma(red, green, blue); cornerCount++; }
      if (x > 4 && x < width - 5 && y > 4 && y < height - 5) {
        let local = 0;
        for (const [ox, oy] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) {
          const near = ((y + oy) * width + x + ox) * 3;
          local += Math.abs(luma(red, green, blue) - luma(pixels[near], pixels[near + 1], pixels[near + 2]));
        }
        if (local / 4 < 2) flat++;
      }
    }
  }
  return {
    width, height,
    luma: light / total,
    red: r / total, green: g / total, blue: b / total,
    blueRatio: b / Math.max(1, g),
    saturation: saturationSum / total,
    specularShare: specular / total,
    flatShare: flat / total,
    adjacentDelta: adjacent / ((width - 1) * height),
    vignette: centreCount && cornerCount ? (corner / cornerCount) / (centre / centreCount) : 1,
  };
}

export function compare(first, second) {
  if (first.width !== second.width || first.height !== second.height) throw new Error('shot sizes differ');
  let changed = 0;
  const total = first.width * first.height;
  for (let i = 0; i < total * 3; i += 3) {
    const delta = Math.max(Math.abs(first.pixels[i] - second.pixels[i]),
      Math.abs(first.pixels[i + 1] - second.pixels[i + 1]), Math.abs(first.pixels[i + 2] - second.pixels[i + 2]));
    if (delta > 40) changed++;
  }
  return changed / total;
}

const format = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';

function report(label, metrics) {
  console.log(`${label}: luma ${format(metrics.luma)} | RGB ${format(metrics.red, 0)}/${format(metrics.green, 0)}/${format(metrics.blue, 0)}` +
    ` | B/G ${format(metrics.blueRatio, 2)} | sat ${format(metrics.saturation, 2)} | specular ${format(metrics.specularShare * 100, 2)}%` +
    ` | flat ${format(metrics.flatShare * 100)}% | edge ${format(metrics.adjacentDelta, 1)} | vignette ${format(metrics.vignette, 2)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('usage: node tools/look-metrics.mjs <shot.png> [after.png]');
    process.exit(1);
  }
  const shots = files.map(file => decodePng(readFileSync(file)));
  shots.forEach((shot, index) => report(files[index], measure(shot)));
  if (shots.length === 2) console.log(`changed >40 levels: ${format(compare(shots[0], shots[1]) * 100, 1)}%`);
}
