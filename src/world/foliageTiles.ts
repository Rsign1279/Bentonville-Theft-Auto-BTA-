import {Texture, TextureLoader, type CompressedTexture} from 'three'
import {compressedTextures, compressedTexturesEnabled} from '../core/compressedTextures'

/** Baked CC0 tiles from tools/fetch-foliage-textures.mjs, served from the game origin. */
// Relative to the app's base path, so a build served from a sub-folder still finds them.
// Node tests load this module without Vite's env, where the root is right.
const base = import.meta.env?.BASE_URL ?? '/'

export const foliageTiles = {
  canopy: `${base}textures/foliage/canopy-atlas.png`,
  roadside: `${base}textures/foliage/roadside-atlas.png`,
  bark: `${base}textures/foliage/bark.jpg`,
  lawn: `${base}textures/foliage/lawn.jpg`,
} as const

/**
 * Tiles with a block-compressed copy (tools/textures/encode-ktx2.mjs, stored bottom row
 * first because the canvas textures they replace upload with flipY). The copy's file name
 * lives in core/ktx2.ts, so no compressed URL sits in the start-up graph. Used only while
 * core/compressedTextures.ts has its gate open (High and Ultra with a block format); Low,
 * software and Medium never request them.
 */
export const compressedFoliageTiles: ReadonlySet<string> = new Set([foliageTiles.canopy, foliageTiles.roadside])

const loads = new Map<string, Texture>()
const compressedLoads = new Map<string, Promise<CompressedTexture | null>>()

// WebGL2 texture storage cannot be resized with a sub-image upload. Retire
// the procedural allocation before swapping sources, retaining the material's
// texture object and sampler settings. Matching tiles can share GPU storage.
function adoptPhoto(texture: Texture, loaded: Texture) {
  if (texture.source === loaded.source) return texture
  texture.dispose()
  texture.source = loaded.source
  texture.needsUpdate = true
  return texture
}

function loadPhoto(url: string, texture: Texture) {
  new TextureLoader().load(url, loaded => {
    if (!loaded.image) return
    loads.set(url, loaded)
    adoptPhoto(texture, loaded)
  }, undefined, () => undefined)
}

/** One fetch and transcode per tile; null when the runtime or the file is unavailable. */
function loadCompressed(url: string) {
  let pending = compressedLoads.get(url)
  if (!pending) {
    pending = compressedTextures().then(async runtime => {
      if (!runtime) return null
      const file = runtime.copyOf(url)
      const response = await fetch(file)
      if (!response.ok) throw new Error(`${file}: ${response.status}`)
      return runtime.parse(await response.arrayBuffer())
    }).catch(error => {
      console.warn(`Compressed copy of ${url} unavailable, using the PNG`, error)
      return null
    })
    compressedLoads.set(url, pending)
  }
  return pending
}

/** Keeps the procedural tile until the photographic one decodes, then updates it in place. */
export function photographicTile(url: string, texture: Texture) {
  const cached = loads.get(url)
  if (cached) return adoptPhoto(texture, cached)
  if (typeof Image === 'undefined') return texture
  if (compressedFoliageTiles.has(url) && compressedTexturesEnabled()) {
    void loadCompressed(url).then(async source => {
      const runtime = source && await compressedTextures()
      if (source && runtime) runtime.adopt(texture, source)
      else loadPhoto(url, texture)
    })
    return texture
  }
  loadPhoto(url, texture)
  return texture
}
