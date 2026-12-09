import {Texture, TextureLoader} from 'three'

/** Baked CC0 tiles from tools/fetch-foliage-textures.mjs, served from the game origin. */
export const foliageTiles = {
  canopy: '/textures/foliage/canopy-atlas.png',
  roadside: '/textures/foliage/roadside-atlas.png',
  bark: '/textures/foliage/bark.jpg',
  lawn: '/textures/foliage/lawn.jpg',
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
