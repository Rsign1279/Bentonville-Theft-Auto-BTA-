import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three';
import { treeRandom, treeSpecies, woodlandScaffolds, woodlandSpecimens } from './replicaTreeCrown';
export { treeRandom, treeSpecies } from './replicaTreeCrown';

export const treeAtlasColumns = 8, treeAtlasRows = 4;
// Cells are authored in a 128-unit space and rasterised at `scale`x, so close
// canopies magnify real leaf edges instead of upscaled 128px texels.
const logical = 128;
/** Auto Low (compact software) keeps the 1x atlas: 3x cheaper to bake and 4x less to upload. */
const tau = Math.PI * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const neighbors = [[-2,0],[2,0],[0,-2],[0,2],[-4,0],[4,0],[0,-4],[0,4]] as const;
type Color = readonly [number, number, number];
const palettes: readonly (readonly [Color, Color, Color])[] = [
  // Pass 35: muted Ozark forest/olive/deep-emerald greens, far less lime-yellow at the sunlit tip.
  [[27, 41, 28], [56, 75, 39], [102, 117, 68]],
  [[24, 42, 29], [50, 77, 41], [93, 121, 66]],
  [[34, 50, 30], [68, 90, 45], [120, 128, 72]],
  [[22, 42, 35], [47, 68, 50], [76, 97, 63]],
  [[27, 42, 31], [52, 76, 48], [88, 105, 64]],
];
const openPalettes: typeof palettes = [
  [[39,57,35],[76,103,59],[136,153,94]],
  [[37,56,37],[69,99,56],[129,154,91]],
  [[43,62,39],[90,115,68],[146,163,102]],
  [[29,49,42],[58,87,67],[105,129,94]],
  [[36,53,42],[71,99,68],[124,144,99]],
];

class WoodlandAtlas extends DataTexture {
  private users = 0;

  retain() {
    this.users++;
    return this;
  }

  override dispose() {
    if (this.users > 0 && --this.users === 0) super.dispose();
  }
}

const atlases = new Map<number, WoodlandAtlas>();
const openAtlases = new Map<number, WoodlandAtlas>();
let barkNormal: WoodlandAtlas | undefined;

// The first side and the overhead retain the original layout used by the
// illustrated airfield. The unused cells hold two further side projections.
function viewingCell(species: number, view: number) {
  if (view === 0) return 8 + species;
  if (view === 3) return 16 + species;
  if (view === 1) return 25 + species;
  return species < 2 ? 30 + species : 19 + species;
}

function barkHeight(u: number, v: number) {
  const warp = Math.sin(tau * v) * .53 + Math.sin(tau * (v * 2 - u)) * .31;
  const crossGrain = Math.sin(tau * (u * 4 + v * 2)) * .25;
  const ridges = Math.cos(tau * u * 13 + warp * 2 + crossGrain);
  const scale = Math.sin(tau * (u * 6 - v * 7)) * Math.cos(tau * (v * 9 + u * 2));
  const grain = Math.sin(tau * (u * 26 + v) + warp)
    + .64 * Math.sin(tau * (u * 33 - v) + warp * .6)
    + .17 * Math.sin(tau * (u * 57 + 2 * v));
  const furrow = Math.max(0, -.2 - ridges) ** 2 * (.37 + crossGrain * .4);
  return .54 + .155 * ridges + .088 * grain + .092 * scale - furrow;
}

function detailedBarkHeight(u: number, v: number) {
  const warp = Math.sin(tau * v) * .53 + Math.sin(tau * (v * 2 - u)) * .31;
  const drift = .63 * Math.sin(tau * (v * 3 - u * 2)) + Math.sin(tau * (v * 2 + u * 4)) * .49;
  const ridges = Math.cos(tau * (u * 18 + v * 2) + drift * 4.4);
  const growth = Math.sin(tau * (u * 11 + v * 4) + warp * 2.7);
  const plates = Math.sin(tau * (u * 7 + v * 3) + warp) * Math.sin(tau * (v * 9 - u * 8) + drift);
  const split = Math.cos(tau * (v * 27 - u * 5) - drift * 3.3);
  const seam = Math.max(0, ridges + .29 * plates - .75);
  const cracks = Math.max(0, split + .20 * growth - .85);
  return .51 + barkHeight(u + drift * .014, v) * .23 + ridges * .042 + .092 * plates
    - seam * (.36 + .17 * growth) - cracks * .25 + growth * .045;
}

function foliageBytes(open = false, scale = 2) {
  const size = logical * scale, pixelWidth = size * treeAtlasColumns, pixelHeight = size * treeAtlasRows, margin = 3 * scale;
  const bytes = new Uint8Array(pixelWidth * pixelHeight * 4);
  let originX = 0, originY = 0;
  const setCell = (cell: number) => {
    originX = size * (cell % treeAtlasColumns);
    originY = size * Math.floor(cell / treeAtlasColumns);
  };
  const paint = (x: number, y: number, r: number, g: number, b: number, coverage = 1) => {
    if (x < margin || y < margin || x >= size - margin || y >= size - margin || coverage <= 0) return;
    const i = 4 * ((originY + y) * pixelWidth + originX + x);
    if (coverage * 255 >= bytes[i + 3] * .76) {
      bytes[i] = r;
      bytes[i + 1] = g;
      bytes[i + 2] = b;
    }
    bytes[i + 3] = Math.max(bytes[i + 3], Math.round(Math.min(1, coverage) * 255));
  };
  const stroke = (lax: number, lay: number, lbx: number, lby: number, lbase: number, ltip: number) => {
    const ax = lax * scale, ay = lay * scale, bx = lbx * scale, by = lby * scale, base = lbase * scale, tip = ltip * scale;
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 1.4);
    for (let i = 0; i <= n; i++) {
      const t = i / Math.max(1, n), x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const width = base + (tip - base) * t;
      for (let py = Math.floor(y - width - 1); py <= y + width + 1; py++) {
        for (let px = Math.floor(x - width - 1); px <= x + width + 1; px++) {
          const radial = Math.hypot(px - x, py - y);
          const shade = .67 + .36 * Math.max(0, 1 - Math.abs(px - x + width * .26) / (width + .1));
          paint(px, py, 115 * shade, 87 * shade, 58 * shade, width - radial + .7);
        }
      }
    }
  };
  const leaf = (lx: number, ly: number, llength: number, lwidth: number, angle: number, species: number, light: number, seed: number) => {
    const x = lx * scale, y = ly * scale, length = llength * scale, width = lwidth * scale;
    const c = Math.cos(angle), s = Math.sin(angle);
    const max = Math.ceil(Math.max(length, width)) + 1;
    const inks = (open ? openPalettes : palettes)[species], shade = Math.min(1.999, Math.max(0, light * 1.99));
    const floor = Math.floor(shade), mix = shade - floor;
    const aColor = inks[floor], bColor = inks[floor + 1];
    // High/Ultra (open) leaves get a per-leaf warm/cool jitter so a crown is
    // a patchwork of yellow-green and blue-green instead of one flat tone.
    const jitter = open ? (((Math.imul(seed * 7919 + Math.round(lx * 3) * 131 + Math.round(ly * 5), 2654435761) >>> 9) & 255) / 255 - .5) : 0;
    const r = (aColor[0] + (bColor[0] - aColor[0]) * mix) * (1 + jitter * .19);
    const g = (aColor[1] + (bColor[1] - aColor[1]) * mix) * (1 + jitter * .12);
    const b = (aColor[2] + (bColor[2] - aColor[2]) * mix) * (1 - jitter * .32);
    for (let iy = Math.max(margin, Math.round(y) - max); iy <= Math.min(size - margin - 1, Math.round(y) + max); iy++) {
      for (let ix = Math.max(margin, Math.round(x) - max); ix <= Math.min(size - margin - 1, Math.round(x) + max); ix++) {
        const dx = ix - x, dy = iy - y;
        const u = (dx * c + dy * s) / length, v = (-dx * s + dy * c) / width;
        if (Math.abs(u) > 1 || Math.abs(v) > 1.3) continue;
        const serration = open
          ? species === 0 ? .87 + .19 * Math.cos((u + .84 + Math.abs(v) * .11) * 12)
            : species === 1 ? .86 + .22 * Math.sin((u + 1 + Math.abs(v) * .22) * 7.5)
              : species === 2 ? .94 - .13 * u : 1.03
          : species === 0 ? .78 + .21 * Math.sin((u + 1) * 12)
            : species === 1 ? .83 + .16 * Math.cos((u + 1) * 15) : 1;
        const edge = Math.sqrt(1 - u * u) * serration;
        const alpha = (edge - Math.abs(v)) * width + .64;
        if (alpha <= 0) continue;
        const vein = Math.max(0, 1 - Math.abs(v) * width * 2);
        const grain = ((Math.imul((ix >> 1) + seed, 32593) ^ Math.imul((iy >> 1) + seed, 87133)) & 15) / 128;
        const lamina = open
          ? (.94 + u * .04 + v * .09 - v * v * .16) * (.95 + grain * .41 + .13 * vein
            + .032 * (1 - .35 * Math.abs(v)) * Math.max(0, Math.cos((u + Math.abs(v) * .44) * 25)))
          : (.95 + u*.09 + v*.08 - v*v*.14) * (.95 + grain + .18*vein);
        paint(ix, iy, r * lamina, g * lamina, b * lamina, alpha);
      }
    }
  };

  for (let species = 0; species < treeSpecies.length; species++) {
    const rng = treeRandom(348163 + species * 3571), evergreen = species >= 3;
    const broadPetals = species === 2;
    const bakeWidthScale = open ? (broadPetals ? 1.24 : 1.14) : 1;
    setCell(species);
    const legacyBranchCount = 7;
    const legacyLeafCount = evergreen ? 66 : 38;
    if (open) {
      // The distant projections keep the established random stream. The
      // rich twig cells have their own random sequence and do not perturb it.
      const previousDraws = legacyBranchCount * (4 + legacyLeafCount * (evergreen ? 5 : 4));
      const twigRng = treeRandom(348163 + species * 3571);
      for (let draw = 0; draw < previousDraws; draw++) rng();
      // Each packet has a separate spray of leaf petioles. The packets open
      // unevenly along the branch, so no straight line of leaf tips remains.
      const twigs = evergreen ? 69 : 63;
      for (let twig = 0; twig < twigs; twig++) {
        const angle = twig * goldenAngle + (twigRng() - .5) * .26;
        const azimuth = angle + (twigRng() - .42) * 2.48 + Math.sin(angle * 2 + species) * .61;
        const ring = Math.sqrt((twig + .8) / twigs);
        const radius = ring * (48 + 14 * twigRng() + 4 * Math.sin(3 * angle));
        const cx = 64 + Math.cos(angle) * radius, cy = 64 + Math.sin(angle) * radius;
        const dx = Math.cos(azimuth), dy = Math.sin(azimuth);
        const reach = 5.2 + twigRng() * 9.9, fan = 2.8 + twigRng() * 7.7;
        const shade = .26 + twigRng() * .31 + cy / logical * .25;
        stroke(cx - dx * reach * .69, cy - dy * reach * .69, cx + dx * reach * .74, cy + dy * reach * .74, .44, .10);
        const count = evergreen ? 44 : 38;
        for (let i = 0; i < count; i++) {
          const t = (Math.floor(i / 2) + twigRng()) * 2 / count;
          const side = i % 2 === 0 ? -1 : 1;
          const lateral = Math.sin(t * Math.PI) * side * fan * (.22 + .78 * twigRng());
          const along = (t - .54) * reach * 2.1 + (twigRng() - .5) * 3.7;
          const x = cx + dx * along - dy * lateral;
          const y = cy + dy * along + dx * lateral;
          const length = evergreen ? 1.45 + twigRng() * 2.4 : 1.04 + twigRng() * 2.74;
          const width = evergreen ? (species === 3 ? .72 : .48) + twigRng() * .61 : length * (broadPetals ? .79 : .71);
          leaf(x, y, length, width, azimuth + side * (.32 + twigRng() * 1.75), species, shade + (twigRng() - .5) * .39, i + twig * 613);
        }
      }
    } else {
      for (let branch = 0; branch < legacyBranchCount; branch++) {
        const angle = tau * branch / legacyBranchCount + (rng() - .5) * .32;
        const extent = 40 + rng() * 12, dx = Math.cos(angle), dy = Math.sin(angle);
        const cx = 63 + (rng() - .5) * 22, cy = 63 + (rng() - .5) * 16;
        stroke(cx, cy, cx + dx * extent, cy + dy * extent, .95, .21);
        for (let i = 0; i < legacyLeafCount; i++) {
          const t = (i + .6) / legacyLeafCount, side = i % 2 === 0 ? -1 : 1;
          const fan = Math.sin(t * Math.PI) * (.15 + rng() * .48) * extent * side;
          const x = cx + dx * extent * t - dy * fan;
          const y = cy + dy * extent * t + dx * fan;
          const length = (evergreen ? 4.4 : 4.8) + rng() * 5.1;
          const width = evergreen ? 1.25 + rng() * 1.35 : length * (species === 2 ? .60 : .52);
          const light = Math.min(1, .19 + .60 * rng() + .26 * (y / logical));
          leaf(x, y, length, width, angle + side * (.24 + rng()), species, light, i);
        }
      }
    }

    const {form, crown, leanX, leanZ} = (open ? woodlandScaffolds : woodlandSpecimens)[species];
    const leaves: { x: number; y: number; z: number; size: number; width: number; angle: number; light: number; seed: number }[] = [];
    for (const bough of crown) {
      const spray = open ? .13*rng() : 0;
      for (let i = 0; i < 66; i++) {
        const angle = rng() * tau, reachDraw = Math.sqrt(rng());
        const y = bough.y + (rng() - .49) * bough.depth * 1.8;
        // Pass 35: three-lobed bough outline plus natural crown gaps (compact atlas only; the open atlas keeps its look).
        const lobe = open ? 1 : .72 + .5 * Math.max(0, Math.cos(3 * (angle - bough.azimuth) + species * 1.7)) + .18 * Math.sin(5 * angle + bough.y * 9);
        const reach = reachDraw * bough.spread * lobe;
        const x = bough.x + Math.cos(angle) * reach * .99;
        const z = bough.z + Math.sin(angle) * reach;
        const gap = !open && !evergreen && Math.sin(x * 9.1 + z * 5.3 + species) * Math.sin(y * 11.7 - x * 4.1) + Math.sin(z * 8.3 + y * 6.1) * .55 > 1.02;
        const core = open ? 0 : .17 * Math.max(0, 1 - Math.hypot(x - leanX, z - leanZ) / (form.spread * .62)) + .06 * (1 - y / form.height);
        const lit = .18 + .42 * rng() + .29 * (y / form.height) + spray - core;
        const length = 1.2+rng()*3.1;
        const width = evergreen ? .88+rng()*.48 : 1.12+rng()*1.48;
        if (gap) continue;
        leaves.push({x,y,z,size:length*(open?1.08:1),width:width*bakeWidthScale,
          angle,light:lit+(open?.07:0),seed:i});
      }
    }

    // Bake the same 3D crown from three side angles and from above.
    // Far vegetation still uses a single two-triangle card per surveyed tree.
    for (let view = 0; view < 4; view++) {
      setCell(viewingCell(species, view));
      const overhead = view === 3, azimuth = view * tau / 3;
      const c = Math.cos(azimuth), s = Math.sin(azimuth);
      if (!overhead) {
        const x = 64 + (leanX * c + leanZ * s) * 47;
        stroke(64, 9, x, open ? 9+form.height*96 : 91, open ? form.trunk*47 : 3.7, 1.15);
        for (const bough of crown) {
          const side = (bough.x * c + bough.z * s) * 47;
          if(open){
            const elbow=x+(side+64-x)*.55;
            const middle=9+(bough.collar+(bough.y-bough.collar)*.75)*96;
            stroke(x,9+bough.collar*96,elbow,middle,1.86,.98);
            stroke(elbow,middle,side+64,9+bough.y*96,1.03,.35);
          }else stroke(x, 9 + bough.collar * 96, side + 64, 9 + bough.y * 96, 1.39, .35);
        }
      }
      const depth = ({x,y,z}: {x:number;y:number;z:number}) => overhead ? y : z * c - x * s;
      leaves.sort((a, b) => depth(a) - depth(b));
      for (const foliage of leaves) {
        const horizontalScale = open ? 43 : 47;
        const u = 64 + (overhead ? foliage.x : foliage.x*c + foliage.z*s) * horizontalScale;
        const v = overhead ? 64 + foliage.z * horizontalScale : 9 + foliage.y * 96;
        // Open atlas: deeper self-shadowed undersides and interior, bright sunlit tops.
        const base = foliage.light + depth(foliage) * .11;
        const lighting = Math.min(1, Math.max(0, open && !overhead ? (base - .5) * 1.28 + .5 - (1 - foliage.y / form.height) * .1 : base));
        leaf(u, v, foliage.size, foliage.width, foliage.angle, species, lighting, foliage.seed);
      }
    }
  }

  if (open) {
    setCell(15);
    const fern = treeRandom(9763);
    for (let i=0; i<8; i++) {
      const angle=(i-.5)*tau/8, reach=22+fern()*29, height=52+fern()*37;
      const dx=Math.cos(angle)*reach, rise=Math.sin(angle)*16;
      let lastX=64,lastY=9;
      for (let j=1;j<=18;j++) {
        const t=j/18, x=64+dx*t, y=9+height*t+rise*Math.sin(t*Math.PI)-32*t*t;
        stroke(lastX,lastY,x,y,.72-.48*t,.67-.48*t);
        const tangent=Math.atan2(y-lastY,x-lastX), spread=3.5+10*Math.sin(t*Math.PI*.95)*(1-t*.32);
        for(const side of [-1,1]) {
          const direction=tangent+side*(1.32-t*.48);
          const length=spread*(.88+fern()*.24);
          leaf(x+Math.cos(direction)*length*.54,y+Math.sin(direction)*length*.54,
            length,.85+1.4*Math.sin(t*Math.PI),direction,2,.41+fern()*.32,i*19+j);
        }
        lastX=x;lastY=y;
      }
    }
  }

  setCell(13);
  const grass = treeRandom(594164);
  for (let i = 0; i < 62; i++) {
    const root = 32 + grass() * 62, height = 20 + grass() * 83, direction = (grass() - .5) * 64;
    const ink = palettes[i % 9 === 0 ? 2 : 0][i % 3];
    for (let y = 10; y < 10 + height; y++) {
      const t = (y - 10) / height;
      const x = root + direction * t * t + Math.sin(t * 2.1 + i) * 1.8;
      const blade = (1 - t) * 2.1 + .46;
      for (let sy = 0; sy < scale; sy++) for (let p = Math.ceil((x - blade) * scale); p <= Math.floor((x + blade) * scale); p++) {
        paint(p, y * scale + sy, ink[0], ink[1], ink[2], Math.min(1, (blade + .4) * scale - Math.abs(p - x * scale)));
      }
    }
  }

  // Fine broadleaf mound for ground-level ornamentals in the museum gardens.
  setCell(14);
  const shrub = treeRandom(86731);
  for (let stem = 0; stem < 12; stem++) {
    const t = stem / 11, dx = (t - .5) * 95;
    const endY = 28 + Math.sin(Math.PI * t) * 75 + shrub() * 6;
    stroke(62 + dx * .22, 10, 64 + dx, endY, 1.1, .37);
    for (let i = 0; i < 38; i++) {
      const level = .25 + i / 50, drift = (shrub() - .5) * 31 * Math.sin(level * Math.PI);
      const x = 63 + dx * level + drift;
      const y = 12 + (endY - 12) * level + (shrub() - .5) * 22;
      leaf(x, y, 2.7 + shrub() * 4.75, 1.1 + shrub() * 2.0, shrub() * tau, 2,
        .25 + .38 * shrub() + .24 * (y / logical), i + stem);
    }
  }
  setCell(24);
  const sampleBark = open ? detailedBarkHeight : barkHeight;
  for (let y = margin; y < size - margin; y++) {
    for (let x = margin; x < size - margin; x++) {
      const height = sampleBark((x - 7 * scale) / (114 * scale), (y - 7 * scale) / (114 * scale));
      const fleck = ((Math.imul(x, 13829) ^ Math.imul(y, 12109)) & 31) * .15;
      if (open) {
        const lichen = Math.max(0, Math.sin(x / scale * .18 + Math.cos(y / scale * .22) * 1.89)
          * Math.sin(y / scale * .13 + Math.cos(x / scale * .12) * 2.05) - .52) * 14;
        paint(x, y, 72 + height * 67 + fleck + lichen, 64 + height * 65 + fleck + lichen * 1.2, 53 + height * 60 + fleck + lichen * 1.2);
      }
      else paint(x, y, 55 + height * 58 + fleck, 45 + height * 48 + fleck, 35 + height * 39 + fleck);
    }
  }

  // A close branch card has real alpha. Giving the fully transparent edge
  // texels the local opaque color keeps mip levels clear of dark fringes.
  for (let y = 0; y < pixelHeight; y++) {
    for (let x = 0; x < pixelWidth; x++) {
      const i = (y * pixelWidth + x) * 4;
      if (bytes[i + 3]) continue;
      const floorX = x - x % size, floorY = y - y % size;
      for (const [dx,dy] of (scale > 1 ? neighbors : neighbors.slice(0, 4))) {
        const px = x+dx, py = y+dy;
        if (px < floorX || px >= floorX+size || py < floorY || py >= floorY+size) continue;
        const neighbor = (py*pixelWidth+px)*4;
        if (!bytes[neighbor + 3]) continue;
        bytes[i] = bytes[neighbor];
        bytes[i + 1] = bytes[neighbor + 1];
        bytes[i + 2] = bytes[neighbor + 2];
        break;
      }
    }
  }
  return bytes;
}

/** Alpha-test threshold the rich canopy materials use; mips preserve coverage at this cut. */
export const treeAlphaCut = .31;

/**
 * Mip chain whose alpha keeps the same fraction of texels above the alpha-test
 * cut per atlas cell, with alpha-weighted colour. Plain box mips thin the leaf
 * mass with distance so canopies shimmer and break into pixel noise.
 */
export function coveragePreservingMips(base: Uint8Array, width: number, height: number, cell: number, cut = treeAlphaCut) {
  const levels: { data: Uint8Array; width: number; height: number }[] = [{ data: base, width, height }];
  const columns = width / cell;
  const rows = height / cell;
  const cutByte = Math.ceil(cut * 255);
  const target: number[] = [];
  for (let c = 0; c < columns * rows; c++) {
    const ox = (c % columns) * cell, oy = Math.floor(c / columns) * cell;
    let n = 0;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) if (base[((oy + y) * width + ox + x) * 4 + 3] >= cutByte) n++;
    target.push(n / (cell * cell));
  }
  let prev = levels[0];
  while (prev.width > 1 || prev.height > 1) {
    const w = Math.max(1, prev.width >> 1), h = Math.max(1, prev.height >> 1);
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, a = 0, weight = 0;
        for (let k = 0; k < 4; k++) {
          const sx = Math.min(prev.width - 1, x * 2 + (k & 1)), sy = Math.min(prev.height - 1, y * 2 + (k >> 1));
          const i = (sy * prev.width + sx) * 4, alpha = prev.data[i + 3];
          r += prev.data[i] * alpha; g += prev.data[i + 1] * alpha; b += prev.data[i + 2] * alpha;
          a += alpha; weight += alpha;
        }
        const o = (y * w + x) * 4;
        if (weight > 0) { data[o] = r / weight; data[o + 1] = g / weight; data[o + 2] = b / weight; }
        data[o + 3] = a / 4;
      }
    }
    const tile = Math.floor(cell * w / width);
    if (tile >= 2) {
      for (let c = 0; c < columns * rows; c++) {
        const ox = (c % columns) * tile, oy = Math.floor(c / columns) * tile;
        const want = target[c];
        if (want <= 0 || want >= 1) continue;
        // Find the alpha gain that puts `want` of the cell's texels over the cut.
        let lo = .5, hi = 6;
        for (let it = 0; it < 7; it++) {
          const gain = (lo + hi) / 2;
          let n = 0;
          for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) if (data[((oy + y) * w + ox + x) * 4 + 3] * gain >= cutByte) n++;
          if (n / (tile * tile) < want) lo = gain; else hi = gain;
        }
        const gain = hi;
        for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
          const o = ((oy + y) * w + ox + x) * 4 + 3;
          data[o] = Math.min(255, data[o] * gain);
        }
      }
    }
    prev = { data, width: w, height: h };
    levels.push(prev);
  }
  return levels;
}

function configure(texture: WoodlandAtlas) {
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** One immutable atlas per resolution shares albedo and alpha between resident tiles. */
export function replicaTreeAtlas(scale = 2) {
  let atlas = atlases.get(scale);
  if (!atlas) {
    const size = logical * scale;
    atlas = configure(new WoodlandAtlas(foliageBytes(false, scale), size * treeAtlasColumns, size * treeAtlasRows, RGBAFormat));
    atlas.colorSpace = SRGBColorSpace;
    atlases.set(scale, atlas);
  }
  return atlas.retain();
}

/** Rich cards share a separate alpha atlas so the compact path keeps its coverage. */
export function replicaOpenTreeAtlas(scale = 2) {
  let openAtlas = openAtlases.get(scale);
  if (!openAtlas) {
    const size = logical * scale;
    const bytes = foliageBytes(true, scale), width = size * treeAtlasColumns, height = size * treeAtlasRows;
    openAtlas = configure(new WoodlandAtlas(bytes, width, height, RGBAFormat));
    if (scale > 1) {
      // Only the High/Ultra atlas: coverage-preserving mips and stronger anisotropy.
      const chain = coveragePreservingMips(bytes, width, height, size);
      openAtlas.mipmaps = chain;
      openAtlas.generateMipmaps = false;
      openAtlas.anisotropy = 8;
      openAtlas.needsUpdate = true;
    }
    openAtlas.colorSpace = SRGBColorSpace;
    openAtlases.set(scale, openAtlas);
  }
  return openAtlas.retain();
}

export function replicaTreeBarkNormal() {
  if (!barkNormal) {
    const width = 128, bytes = new Uint8Array(width * width * 4);
    const du = 1 / width;
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const u = x * du, v = y * du;
        const nx = (detailedBarkHeight(u - du, v) - detailedBarkHeight(u + du, v)) * 2.1;
        const ny = (detailedBarkHeight(u, v - du) - detailedBarkHeight(u, v + du)) * 1.5;
        const inv = 1 / Math.hypot(nx, ny, 1);
        const i = (y * width + x) * 4;
        bytes[i] = 127.5 + nx * inv * 127.5;
        bytes[i + 1] = 127.5 + ny * inv * 127.5;
        bytes[i + 2] = 127.5 + inv * 127.5;
        bytes[i + 3] = 255;
      }
    }
    barkNormal = configure(new WoodlandAtlas(bytes, width, width, RGBAFormat));
  }
  return barkNormal.retain();
}
