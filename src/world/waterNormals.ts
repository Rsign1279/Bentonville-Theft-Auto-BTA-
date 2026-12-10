import * as T from 'three'

/**
 * Tileable water detail built once on the CPU (no download).
 *
 * R,G: surface slope (dh/du, dh/dv) of a sum of sines whose wave numbers are
 *      integers, so the pattern wraps exactly on the unit torus. The spectrum
 *      leans along one wind axis, with amplitude falling as k^-1.55 so short
 *      wavelets still read as sparkle.
 * B:   cellular web (tileable Worley F2-F1), used for foam breakup and, sampled
 *      twice with different drift, for bed caustics.
 * A:   normalised height, for subtle crest brightening.
 */
export const waterNormalSize = 256
const TAU = Math.PI * 2

/** Deterministic wave set. Exposed for tests. */
export function waterWaveSet(count = 44, seed = 911) {
  let state = seed >>> 0
  const random = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296
  const waves: {kx: number; ky: number; amplitude: number; phase: number}[] = []
  const used = new Set<string>()
  for (let attempt = 0; waves.length < count && attempt < 4000; attempt++) {
    const magnitude = 2 + (random() ** 1.35) * 30
    // Most energy within ±55 degrees of the wind, a little in the cross sea.
    const spread = random() < .8 ? (random() - .5) * 1.9 : (random() - .5) * TAU
    const angle = .62 + spread
    const kx = Math.round(Math.cos(angle) * magnitude), ky = Math.round(Math.sin(angle) * magnitude)
    const key = `${kx},${ky}`
    if ((kx === 0 && ky === 0) || used.has(key) || used.has(`${-kx},${-ky}`)) continue
    used.add(key)
    const k = Math.hypot(kx, ky)
    waves.push({kx, ky, amplitude: k ** -1.55 * (.75 + random() * .5), phase: random() * TAU})
  }
  return waves
}

function worley(size: number, cells: number, seed: number) {
  let state = seed >>> 0
  const random = () => (state = Math.imul(state, 22695477) + 1 >>> 0) / 4294967296
  const points = Array.from({length: cells * cells}, () => [random(), random()])
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * cells, v = (y + .5) / size * cells
    const cx = Math.floor(u), cy = Math.floor(v)
    let f1 = 9, f2 = 9
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const gx = cx + ox, gy = cy + oy
      const point = points[((gy + cells) % cells) * cells + (gx + cells) % cells]
      const d = Math.hypot(gx + point[0] - u, gy + point[1] - v)
      if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
    }
    out[y * size + x] = f2 - f1
  }
  return out
}

/** Pure pixel builder (Uint8 RGBA), separate from the texture for tests. */
export function waterNormalPixels(size = waterNormalSize) {
  const waves = waterWaveSet()
  const slopeX = new Float32Array(size * size), slopeY = new Float32Array(size * size), height = new Float32Array(size * size)
  // Separable trig tables: sin(a+b) = sin a cos b + cos a sin b.
  const table = (k: number, phase: number) => {
    const s = new Float32Array(size), c = new Float32Array(size)
    for (let i = 0; i < size; i++) { const a = TAU * k * i / size + phase; s[i] = Math.sin(a); c[i] = Math.cos(a) }
    return {s, c}
  }
  for (const {kx, ky, amplitude, phase} of waves) {
    const a = table(kx, phase), b = table(ky, 0)
    for (let y = 0; y < size; y++) {
      const sb = b.s[y], cb = b.c[y]
      for (let x = 0; x < size; x++) {
        const sine = a.s[x] * cb + a.c[x] * sb
        const cosine = a.c[x] * cb - a.s[x] * sb
        const i = y * size + x
        height[i] += amplitude * sine
        slopeX[i] += amplitude * TAU * kx * cosine
        slopeY[i] += amplitude * TAU * ky * cosine
      }
    }
  }
  let peak = 0, low = Infinity, high = -Infinity
  for (let i = 0; i < size * size; i++) {
    peak = Math.max(peak, Math.abs(slopeX[i]), Math.abs(slopeY[i]))
    low = Math.min(low, height[i]); high = Math.max(high, height[i])
  }
  const cells = worley(size, 9, 4021), fine = worley(size, 23, 77)
  const bytes = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const web = Math.max(0, 1 - cells[i] / .16) ** 2 * .72 + Math.max(0, 1 - fine[i] / .12) ** 2 * .45
    bytes[i * 4] = Math.round(127.5 + 127.5 * slopeX[i] / peak)
    bytes[i * 4 + 1] = Math.round(127.5 + 127.5 * slopeY[i] / peak)
    bytes[i * 4 + 2] = Math.round(255 * Math.min(1, web))
    bytes[i * 4 + 3] = Math.round(255 * (height[i] - low) / (high - low))
  }
  return {bytes, slopeScale: peak}
}

let shared: {texture: T.DataTexture; slopeScale: number} | undefined

/** One shared texture for every water surface, built on first use. */
export function waterNormalMap() {
  if (shared) return shared
  const {bytes, slopeScale} = waterNormalPixels()
  const texture = new T.DataTexture(bytes, waterNormalSize, waterNormalSize, T.RGBAFormat)
  texture.name = 'Water detail (slopes, foam web, height)'
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  shared = {texture, slopeScale}
  return shared
}
