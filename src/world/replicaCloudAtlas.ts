const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const soft = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function noiseHash(x: number, y: number, seed: number) {
  const hash = Math.imul(x ^ seed, 0x9e3779b1) ^ Math.imul(y + 71, 0x85ebca6b);
  const scrambled = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  return ((scrambled ^ (scrambled >>> 15)) >>> 0) / 4294967295;
}

function periodicNoise(u: number, v: number, width: number, height: number, seed: number) {
  const x = u * width, y = v * height, i = Math.floor(x), j = Math.floor(y);
  const a = soft(0, 1, x - i), b = soft(0, 1, y - j);
  const left = i % width, right = (i + 1) % width;
  if (a === 0 && b === 0) return noiseHash(left, j, seed);
  return mix(mix(noiseHash(left, j, seed), noiseHash(right, j, seed), a),
    mix(noiseHash(left, j + 1, seed), noiseHash(right, j + 1, seed), a), b);
}

type Lobe = { x: number; y: number; w: number; h: number };

/** Original periodic cloud coverage, two slope channels and high cirrus. */
export function replicaCloudBytes(width = 1024, height = 288) {
  const density = new Float32Array(width * height), cirrus = new Uint8Array(density.length);
  const banks: Lobe[] = [];
  const count = 18;
  for (let bank = 0; bank < count; bank++) {
    const spread = .021 + .034 * noiseHash(bank, 4, 5194);
    const x = (bank + .72 * noiseHash(bank, 5, 1273)) / count;
    const y = .097 + .53 * Math.pow(noiseHash(bank, 0, 5291), 1.5);
    const rise = .055 + .13 * noiseHash(bank, 3, 4171);
    banks.push({ x, y, w: spread, h: rise * .47 });
    for (let puff = 0; puff < 8; puff++) {
      const step = ((puff + noiseHash(bank, puff, 4971)) / 8 - .5) * 1.60;
      const profile = 1 - .64 * Math.abs(step);
      banks.push({ x: x + step * spread, y: y + profile * rise * (.45 + .34 * noiseHash(bank, puff, 4932)),
        w: spread * (.17 + .32 * noiseHash(bank, puff, 2731)), h: rise * (.33 + .37 * noiseHash(bank, puff, 7182)) * profile });
    }
  }

  for (let x = 0; x < width; x++) {
    const u = (x + .5) / width;
    const lobes = banks.flatMap(lobe => {
      const wrapped = u - lobe.x - Math.round(u - lobe.x);
      const d = wrapped / lobe.w;
      return Math.abs(d) < 1.55 ? [{ d: d * d, y: lobe.y, h: lobe.h }] : [];
    });
    for (let y = 0; y < height; y++) {
      const v = (y + .5) / height;
      const index = y * width + x;
      let envelope = -1;
      for (const lobe of lobes) {
        const dy = (v - lobe.y) / lobe.h;
        envelope = Math.max(envelope, 1 - lobe.d - dy * dy);
      }
      if (envelope > -.62) {
        // Three scales give banks a pearled silhouette with bright billows.
        const billow = 1 - Math.abs(periodicNoise(u, v, 58, 9, 1343) * 2 - 1);
        const small = periodicNoise(u, v, 172, 27, 2183) - .5;
        const grain = (periodicNoise(u, v, 372, 58, 9317) - .5) * .05;
        const limit = envelope + (billow - .63) * .77 + small * .21 + grain;
        density[index] = soft(-.14, .68, limit) * soft(0, .21, v);
      }
      const veil = periodicNoise(u, v, 17, 22, 5193) * .72 + periodicNoise(u, v, 34, 41, 9416) * .28;
      cirrus[index] = Math.round(soft(.56, .86, veil) * soft(.40, .86, v) * 255);
    }
  }

  const bytes = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const south = Math.max(0, y - 3) * width, north = Math.min(height - 1, y + 3) * width;
    for (let x = 0; x < width; x++) {
      const index = y * width + x, offset = index * 4;
      const dx = density[y * width + (x + 3) % width] - density[y * width + (x + width - 3) % width];
      const dy = density[north + x] - density[south + x];
      bytes[offset] = Math.round(density[index] * 255);
      bytes[offset + 1] = Math.round(clamp(.5 + dx * .68) * 255);
      bytes[offset + 2] = Math.round(clamp(.5 + dy * .68) * 255);
      bytes[offset + 3] = cirrus[index];
    }
  }
  return bytes;
}

export const replicaCloudVolumeSize = [64, 32, 64] as const;

function cloudLattice(size: number, seed: number) {
  const noise = new Float32Array(size ** 3);
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    noise[(z * size + y) * size + x] = noiseHash(x + z * 29, y - z * 131, seed);
  }
  return (u: number, v: number, w: number) => {
    const x = u * size, y = v * size, z = w * size;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const a = soft(0, 1, x - i), b = soft(0, 1, y - j), c = soft(0, 1, z - k);
    const at = (dx: number, dy: number, dz: number) => noise[(((k + dz) % size * size) + (j + dy) % size) * size + (i + dx) % size];
    const slice = (dz: number) => mix(mix(at(0, 0, dz), at(1, 0, dz), a), mix(at(0, 1, dz), at(1, 1, dz), a), b);
    return mix(slice(0), slice(1), c);
  };
}

/** Periodic original density and erosion fields for sample-based sun transmission. */
export function replicaCloudVolumeBytes(width = 64, height = 32, depth = 64) {
  const bytes = new Uint8Array(width * height * depth * 2);
  const fronts = cloudLattice(7, 4171);
  const billows = cloudLattice(17, 9271);
  const erosion = cloudLattice(31, 3427);
  for (let z = 0; z < depth; z++) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + .5) / width, v = (y + .5) / height, w = (z + .5) / depth;
    const broad = fronts(u, v, w), lumps = billows(u, v, w), fine = erosion(u, v, w);
    const offset = ((z * height + y) * width + x) * 2;
    bytes[offset] = Math.round(clamp(broad * .70 + lumps * .24 + fine * .06) * 255);
    bytes[offset + 1] = Math.round(clamp(lumps * .36 + fine * .64) * 255);
  }
  return bytes;
}
