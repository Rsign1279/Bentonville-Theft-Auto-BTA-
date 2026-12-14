import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three';
import { openWoodlandSpecimens, treeRandom, treeSpecies, woodlandSpecimens } from './replicaTreeCrown';
export { treeRandom, treeSpecies } from './replicaTreeCrown';

export const treeAtlasColumns = 8, treeAtlasRows = 4;
const size = 128, pixelWidth = size * treeAtlasColumns, pixelHeight = size * treeAtlasRows;
const tau = Math.PI * 2;
const neighbors = [[-2,0],[2,0],[0,-2],[0,2]] as const;
type Color = readonly [number, number, number];
const palettes: readonly (readonly [Color, Color, Color])[] = [
  [[36, 52, 32], [71, 89, 43], [124, 138, 75]],
  [[31, 49, 29], [64, 91, 44], [122, 144, 71]],
  [[42, 61, 34], [80, 106, 51], [149, 155, 84]],
  [[26, 49, 39], [55, 78, 55], [87, 108, 68]],
  [[33, 50, 35], [63, 89, 53], [112, 125, 70]],
];
const openPalettes: typeof palettes = [
  [[44,60,34],[91,112,54],[147,157,85]],
  [[35,61,31],[82,113,52],[141,166,79]],
  [[49,68,35],[103,127,59],[163,176,95]],
  [[26,53,43],[58,91,67],[107,133,91]],
  [[38,60,36],[79,106,62],[135,144,89]],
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

let atlas: WoodlandAtlas | undefined;
let openAtlas: WoodlandAtlas | undefined;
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

function foliageBytes(open = false) {
  const bytes = new Uint8Array(pixelWidth * pixelHeight * 4);
  let originX = 0, originY = 0;
  const setCell = (cell: number) => {
    originX = size * (cell % treeAtlasColumns);
    originY = size * Math.floor(cell / treeAtlasColumns);
  };
  const paint = (x: number, y: number, r: number, g: number, b: number, coverage = 1) => {
    if (x < 3 || y < 3 || x >= size - 3 || y >= size - 3 || coverage <= 0) return;
    const i = 4 * ((originY + y) * pixelWidth + originX + x);
    if (coverage * 255 >= bytes[i + 3] * .76) {
      bytes[i] = r;
      bytes[i + 1] = g;
      bytes[i + 2] = b;
    }
    bytes[i + 3] = Math.max(bytes[i + 3], Math.round(Math.min(1, coverage) * 255));
  };
  const stroke = (ax: number, ay: number, bx: number, by: number, base: number, tip: number) => {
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
  const leaf = (x: number, y: number, length: number, width: number, angle: number, species: number, light: number, seed: number) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const max = Math.ceil(Math.max(length, width)) + 1;
    const inks = (open ? openPalettes : palettes)[species], shade = Math.min(1.999, Math.max(0, light * 1.99));
    const floor = Math.floor(shade), mix = shade - floor;
    const aColor = inks[floor], bColor = inks[floor + 1];
    const r = aColor[0] + (bColor[0] - aColor[0]) * mix;
    const g = aColor[1] + (bColor[1] - aColor[1]) * mix;
    const b = aColor[2] + (bColor[2] - aColor[2]) * mix;
    for (let iy = Math.max(3, Math.round(y) - max); iy <= Math.min(size - 4, Math.round(y) + max); iy++) {
      for (let ix = Math.max(3, Math.round(x) - max); ix <= Math.min(size - 4, Math.round(x) + max); ix++) {
        const dx = ix - x, dy = iy - y;
        const u = (dx * c + dy * s) / length, v = (-dx * s + dy * c) / width;
        if (Math.abs(u) > 1 || Math.abs(v) > 1.3) continue;
        const serration = species === 0 ? .78 + .21 * Math.sin((u + 1) * 12)
          : species === 1 ? .83 + .16 * Math.cos((u + 1) * 15)
          : open && species === 2 ? .91 - .09 * u : 1;
        const edge = Math.sqrt(1 - u * u) * serration;
        const alpha = (edge - Math.abs(v)) * width + .64;
        if (alpha <= 0) continue;
        const vein = Math.max(0, 1 - Math.abs(v) * width * 2);
        const grain = ((Math.imul(ix + seed, 32593) ^ Math.imul(iy + seed, 87133)) & 15) / 128;
        const lamina = (.95 + u * .09 + v * .08 - v * v * .14) * (.95 + grain + .18 * vein);
        paint(ix, iy, r * lamina, g * lamina, b * lamina, alpha);
      }
    }
  };

  for (let species = 0; species < treeSpecies.length; species++) {
    const rng = treeRandom(348163 + species * 3571), evergreen = species >= 3;
    setCell(species);
    if (open) {
      // Draw connected petioles and individual leaves in a radial spray.
      // Open space between the sprays survives reduction at street distance.
      const stems = species === 3 ? 7 : species === 4 ? 5 : 6;
      for(let stem=0;stem<stems;stem++){
        const angle=tau*stem/stems+(rng()-.5)*.41;
        const dx=Math.cos(angle), dy=Math.sin(angle), span=38+rng()*16;
        const cx=61+(rng()-.5)*14,cy=62+(rng()-.5)*11;
        stroke(cx,cy,cx+dx*span,cy+dy*span,.89,.27);
        const pairs=evergreen?8:4;
        for(let i=0;i<pairs;i++)for(const side of [-1,1]){
          const t=(i+1)/pairs,run=(species===4?8:6)+rng()*8;
          const x=cx+dx*span*t,y=cy+dy*span*t;
          const arm=angle+side*(.54+rng()*.69);
          const ax=Math.cos(arm),ay=Math.sin(arm);
          const tipX=x+ax*run,tipY=y+ay*run;
          stroke(x,y,tipX,tipY,.39,.16);
          const length=evergreen?4+rng()*6:5+rng()*5;
          const width=evergreen?1.06+rng()*.84:length*(species===2?.52:.42);
          const light=.32+.49*rng()+.14*t;
          leaf(tipX,tipY,length,width,arm,species,light,i);
          if(evergreen)leaf(tipX-ax*3,tipY-ay*3,length*.84,width*.85,arm+side*.42,species,light*.87,stem);
        }
      }
    } else for (let branch = 0; branch < 7; branch++) {
      const angle = tau * branch / 7 + (rng() - .5) * .32;
      const extent = 40 + rng() * 12, dx = Math.cos(angle), dy = Math.sin(angle);
      const cx = 63 + (rng() - .5) * 22, cy = 63 + (rng() - .5) * 16;
      stroke(cx, cy, cx + dx * extent, cy + dy * extent, .95, .21);
      const count = evergreen ? 66 : 38;
      for (let i = 0; i < count; i++) {
        const t = (i + .6) / count, side = i % 2 === 0 ? -1 : 1;
        const fan = Math.sin(t * Math.PI) * (.15 + rng() * .48) * extent * side;
        const x = cx + dx * extent * t - dy * fan;
        const y = cy + dy * extent * t + dx * fan;
        const length = (evergreen ? 4.4 : 4.8) + rng() * 5.1;
        const width = evergreen ? 1.25 + rng() * 1.35 : length * (species === 2 ? .60 : .52);
        const light = Math.min(1, .19 + .60 * rng() + .26 * (y / size));
        leaf(x, y, length, width, angle + side * (.24 + rng()), species, light, i);
      }
    }

    const {form, crown, leanX, leanZ} = (open ? openWoodlandSpecimens : woodlandSpecimens)[species];
    const leaves: { x: number; y: number; z: number; size: number; width: number; angle: number; light: number; seed: number }[] = [];
    for (const bough of crown) {
      const amount = open ? (species===3 ? 44 : 32) : 66;
      for (let i = 0; i < amount; i++) {
        const angle = rng() * tau, reach = Math.sqrt(rng()) * bough.spread;
        const y = bough.y + (rng() - .49) * bough.depth * 1.8;
        const x = bough.x + Math.cos(angle) * reach * .99;
        const z = bough.z + Math.sin(angle) * reach;
        const lit = .18 + .42 * rng() + .29 * (y / form.height);
        leaves.push({x,y,z,size:(open?1.6:1.2)+rng()*3.1,width:evergreen?.88+rng()*.48:1.12+rng()*1.48,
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
        const u = 64 + (overhead ? foliage.x : foliage.x*c + foliage.z*s) * 47;
        const v = overhead ? 64 + foliage.z * 47 : 9 + foliage.y * 96;
        const lighting = Math.min(1, Math.max(0, foliage.light + depth(foliage) * .11));
        leaf(u, v, foliage.size, foliage.width, foliage.angle, species, lighting, foliage.seed);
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
      for (let p = Math.ceil(x - blade); p <= Math.floor(x + blade); p++) {
        paint(p, y, ink[0], ink[1], ink[2], Math.min(1, blade + .4 - Math.abs(p - x)));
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
        .25 + .38 * shrub() + .24 * (y / size), i + stem);
    }
  }
  setCell(24);
  for (let y = 3; y < size - 3; y++) {
    for (let x = 3; x < size - 3; x++) {
      const height = barkHeight((x - 7) / 114, (y - 7) / 114);
      const fleck = ((Math.imul(x, 13829) ^ Math.imul(y, 12109)) & 31) * .15;
      paint(x, y, 55 + height * 58 + fleck, 45 + height * 48 + fleck, 35 + height * 39 + fleck);
    }
  }

  // A close branch card has real alpha. Giving the fully transparent edge
  // texels the local opaque color keeps mip levels clear of dark fringes.
  for (let y = 0; y < pixelHeight; y++) {
    for (let x = 0; x < pixelWidth; x++) {
      const i = (y * pixelWidth + x) * 4;
      if (bytes[i + 3]) continue;
      const floorX = x - x % size, floorY = y - y % size;
      for (const [dx,dy] of neighbors) {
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

function configure(texture: WoodlandAtlas) {
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}

/** One immutable atlas shares albedo and alpha between resident tiles. */
export function replicaTreeAtlas() {
  if (!atlas) {
    atlas = configure(new WoodlandAtlas(foliageBytes(), pixelWidth, pixelHeight, RGBAFormat));
    atlas.colorSpace = SRGBColorSpace;
  }
  return atlas.retain();
}

/** Rich cards share a separate alpha atlas so the compact path keeps its coverage. */
export function replicaOpenTreeAtlas() {
  if (!openAtlas) {
    openAtlas=configure(new WoodlandAtlas(foliageBytes(true),pixelWidth,pixelHeight,RGBAFormat));
    openAtlas.colorSpace=SRGBColorSpace;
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
        const nx = (barkHeight(u - du, v) - barkHeight(u + du, v)) * 2.1;
        const ny = (barkHeight(u, v - du) - barkHeight(u, v + du)) * 1.5;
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
