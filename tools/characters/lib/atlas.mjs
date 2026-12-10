// Shared texture atlas: shelf packer, per-piece bake (tint-ready albedo + alpha, normal), gutter dilation.
//
// Albedo convention (see manifest.material): linear albedo = C.rgb * mix(1, 2 * tint[region], w)
//   region != hair: w = saturate(2 * C.a - 1) (tint weight: 1 = tinted grey texel, 0 = final baked colour), alpha = 1
//   region == hair: w = 1, alpha = C.a (cutout at 0.5)
import sharp from 'sharp';

export const ATLAS = 2048;
export const GUTTER = 4;

const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055);
const LUT = Float32Array.from({ length: 256 }, (_, i) => s2l(i / 255));
export const hexToLinear = (hex) => [1, 3, 5].map((i) => s2l(parseInt(hex.slice(i, i + 2), 16) / 255));

async function raw(buf, rect, w, h, channels) {
  let img = sharp(buf);
  if (rect) img = img.extract(rect);
  img = img.resize(w, h, { fit: 'fill', kernel: 'lanczos3' });
  img = channels === 4 ? img.ensureAlpha() : img.removeAlpha();
  const { data } = await img.raw().toBuffer({ resolveWithObject: true });
  return data;
}

/** Pixel crop rect for a UV bbox on an image (with margin). */
export async function cropFor(buf, uvBox, marginPx = 6) {
  const m = await sharp(buf).metadata();
  const x0 = Math.max(0, Math.floor(uvBox[0] * m.width) - marginPx);
  const y0 = Math.max(0, Math.floor(uvBox[1] * m.height) - marginPx);
  const x1 = Math.min(m.width, Math.ceil(uvBox[2] * m.width) + marginPx);
  const y1 = Math.min(m.height, Math.ceil(uvBox[3] * m.height) + marginPx);
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0, imgW: m.width, imgH: m.height };
}

/** Skyline bottom-left packing (tries several orderings); returns placements or null when nothing fits. */
export function shelfPack(pieces, size = ATLAS, gutter = GUTTER) {
  const orders = [
    (a, b) => b.h - a.h || b.w - a.w,
    (a, b) => b.w * b.h - a.w * a.h,
    (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h),
    (a, b) => b.w - a.w || b.h - a.h,
  ];
  for (const cmp of orders) {
    const r = skyline([...pieces].sort(cmp), size, gutter);
    if (r) return r;
  }
  return null;
}
function skyline(order, size, gutter) {
  let sky = [{ x: 0, y: 0, w: size }];
  const out = new Map();
  for (const p of order) {
    const w = p.w + 2 * gutter, h = p.h + 2 * gutter;
    let best = null;
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i].x;
      if (x + w > size) break;
      let y = 0, rem = w, j = i;
      while (rem > 0 && j < sky.length) { y = Math.max(y, sky[j].y); rem -= sky[j].w - (j === i ? 0 : 0); j++; }
      if (rem > 0 || y + h > size) continue;
      if (!best || y + h < best.y + best.h || (y + h === best.y + best.h && x < best.x)) best = { x, y, h, i };
    }
    if (!best) return null;
    out.set(p.key, { x: best.x + gutter, y: best.y + gutter, w: p.w, h: p.h });
    // update skyline
    const nx = best.x, nw = w, ny = best.y + h;
    const next = [];
    for (const s of sky) {
      const s0 = s.x, s1 = s.x + s.w;
      if (s1 <= nx || s0 >= nx + nw) { next.push(s); continue; }
      if (s0 < nx) next.push({ x: s0, y: s.y, w: nx - s0 });
      if (s1 > nx + nw) next.push({ x: nx + nw, y: s.y, w: s1 - nx - nw });
    }
    next.push({ x: nx, y: ny, w: nw });
    next.sort((a, b) => a.x - b.x);
    sky = [];
    for (const s of next) { const l = sky.at(-1); if (l && l.y === s.y && l.x + l.w === s.x) l.w += s.w; else sky.push({ ...s }); }
  }
  return out;
}

/**
 * Mean tint-ready colour (linear) of the opaque texels of an image, for a solid hair-cap patch.
 * Returned already halved like a 'tint-alpha' texel (c = texel * gain / 2) and darkened by `shade`.
 */
export async function solidHairColor(image, gain = 1, shade = 0.8) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const acc = [0, 0, 0]; let n = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    if (data[i * 4 + 3] < 230) continue;
    for (let k = 0; k < 3; k++) acc[k] += LUT[data[i * 4 + k]];
    n++;
  }
  if (!n) return [0.1, 0.1, 0.1];
  return acc.map((x) => ((x / n) * gain * shade) / 2);
}

/** Bakes the albedo (RGBA, sRGB bytes) for one piece at w x h. */
export async function bakeAlbedo(piece, w, h) {
  if (piece.mode === 'solid') {
    const out = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(255 * l2s(Math.min(1, piece.color[k])));
      out[i * 4 + 3] = 255;
    }
    return out;
  }
  const src = await raw(piece.albedo.image, piece.rect, w, h, 4);
  const mask = piece.mask ? await raw(piece.mask.image, piece.maskRect, w, h, 3) : null;
  const out = Buffer.alloc(w * h * 4);
  const g = piece.gain ?? 1;
  const f = piece.factor ?? [1, 1, 1];
  const sec = piece.secondary ? hexToLinear(piece.secondary) : null;
  for (let i = 0; i < w * h; i++) {
    const t = [LUT[src[i * 4]], LUT[src[i * 4 + 1]], LUT[src[i * 4 + 2]]];
    const a = src[i * 4 + 3] / 255;
    let c, wgt, alpha;
    switch (piece.mode) {
      case 'tint': // grey texel, full tint weight
        c = t.map((x) => (x * g) / 2); wgt = 1; break;
      case 'tint-alpha': // hair, brows, lashes: alpha channel = coverage
        c = t.map((x) => (x * g) / 2); alpha = a; break;
      case 'tint-mask': { // garment with secondary region
        const m = mask ? mask[i * 3] / 255 : 0;
        c = t.map((x, k) => x * g * (m * (sec ? sec[k] : 0.5) + (1 - m) * 0.5));
        wgt = 1 - m; break;
      }
      case 'fixed': // final colour baked
        c = t.map((x, k) => x * f[k]); wgt = 0; break;
      default: throw new Error(piece.mode);
    }
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(255 * l2s(Math.min(1, c[k])));
    // Non-hair alpha stores the tint weight in [0.5, 1] so no opaque texel ever has alpha 0
    // (encoders and premultiplying decoders drop RGB under alpha 0).
    out[i * 4 + 3] = alpha !== undefined ? Math.round(255 * alpha) : Math.round(255 * (0.5 + 0.5 * wgt));
  }
  return out;
}

/** Bakes the tangent-space normal (RGB bytes) with the material normal scale folded in. */
export async function bakeNormal(piece, w, h) {
  const out = Buffer.alloc(w * h * 3);
  if (!piece.normal) {
    for (let i = 0; i < w * h; i++) { out[i * 3] = 128; out[i * 3 + 1] = 128; out[i * 3 + 2] = 255; }
    return out;
  }
  const src = await raw(piece.normal.image, piece.normalRect, w, h, 3);
  const s = piece.normalScale ?? 1;
  for (let i = 0; i < w * h; i++) {
    let x = (src[i * 3] / 255) * 2 - 1, y = (src[i * 3 + 1] / 255) * 2 - 1, z = (src[i * 3 + 2] / 255) * 2 - 1;
    x *= s; y *= s; z = Math.max(0.05, z);
    const l = Math.hypot(x, y, z);
    out[i * 3] = Math.round(((x / l) * 0.5 + 0.5) * 255);
    out[i * 3 + 1] = Math.round(((y / l) * 0.5 + 0.5) * 255);
    out[i * 3 + 2] = Math.round(((z / l) * 0.5 + 0.5) * 255);
  }
  return out;
}

/** Fills every uncovered texel from the nearest covered ones (iterative dilation, then push-pull). */
export function fillEmpty(buf, covered, size, channels) {
  let cov = Uint8Array.from(covered);
  // Dilation rings (exact neighbour colours) across the gutters.
  for (let ring = 0; ring < GUTTER * 2 + 2; ring++) {
    const next = Uint8Array.from(cov);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (cov[i]) continue;
      let n = 0; const acc = new Array(channels).fill(0);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const j = yy * size + xx;
        if (!cov[j]) continue;
        n++; for (let k = 0; k < channels; k++) acc[k] += buf[j * channels + k];
      }
      if (n) { for (let k = 0; k < channels; k++) buf[i * channels + k] = Math.round(acc[k] / n); next[i] = 1; }
    }
    cov = next;
  }
  // Push-pull for the rest (keeps mip averages close to the neighbouring content).
  const levels = [{ buf: Float32Array.from(buf), cov: Float32Array.from(cov), size }];
  while (levels.at(-1).size > 1) {
    const { buf: b, cov: c, size: s } = levels.at(-1);
    const h = s >> 1; const nb = new Float32Array(h * h * channels); const nc = new Float32Array(h * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
      let wsum = 0; const acc = new Array(channels).fill(0);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const j = (y * 2 + dy) * s + x * 2 + dx; const w = c[j];
        wsum += w; for (let k = 0; k < channels; k++) acc[k] += b[j * channels + k] * w;
      }
      const o = y * h + x; nc[o] = wsum > 0 ? 1 : 0;
      for (let k = 0; k < channels; k++) nb[o * channels + k] = wsum > 0 ? acc[k] / wsum : 0;
    }
    levels.push({ buf: nb, cov: nc, size: h });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const { buf: b, cov: c, size: s } = levels[l]; const up = levels[l + 1];
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = y * s + x; if (c[i]) continue;
      const j = (y >> 1) * up.size + (x >> 1);
      for (let k = 0; k < channels; k++) b[i * channels + k] = up.buf[j * channels + k];
      c[i] = 1;
    }
  }
  const top = levels[0].buf;
  for (let i = 0; i < size * size; i++) if (!cov[i]) for (let k = 0; k < channels; k++) buf[i * channels + k] = Math.round(top[i * channels + k]);
}
