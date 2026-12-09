import {Texture, TextureLoader} from 'three'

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

const loads = new Map<string, Texture>()

/** Keeps the procedural tile until the photographic one decodes, then updates it in place. */
export function photographicTile(url: string, texture: Texture) {
  const cached = loads.get(url)
  if (cached) return Object.assign(texture, {image: cached.image, needsUpdate: true})
  if (typeof Image === 'undefined') return texture
  new TextureLoader().load(url, loaded => {
    if (!loaded.image) return
    loads.set(url, loaded)
    texture.image = loaded.image
    texture.needsUpdate = true
  }, undefined, () => undefined)
  return texture
}
