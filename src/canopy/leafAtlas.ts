// Round three, Package A: the leaf-spray atlas for card trees, shrubs and the
// impostor bake. Painted at start-up on a canvas (original, no downloads):
// four tree forms in columns (oak, hickory/maple, pine/cedar, dogwood/redbud),
// two variants in rows. Each cell is one dense spray of leaves with a dark,
// self-shadowed core and lit leaves at the rim, so a crown of crossed cards
// reads as a solid, leafy mass instead of separate boards.
import * as T from 'three'

export const ATLAS_COLUMNS = 4
export const ATLAS_ROWS = 2
export type CanopyForm = 'oak' | 'maple' | 'pine' | 'dogwood'
export const canopyForms: readonly CanopyForm[] = ['oak', 'maple', 'pine', 'dogwood']

/** Mean leaf colour painted into the atlas; instance tints are relative to this. */
export const ATLAS_MEAN = new T.Color(0x5c7a3e)

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

type Palette = readonly [number, number, number]
const palettes: Record<CanopyForm, readonly [Palette, Palette]> = {
  // Late-summer greens: white and post oak darker and glossy, hickory brighter,
  // shortleaf pine blue-green, eastern red cedar near black-green, dogwood and redbud soft.
  oak: [[70, 98, 46], [78, 104, 50]],
  maple: [[88, 116, 54], [96, 122, 58]],
  pine: [[56, 84, 54], [48, 72, 46]],
  dogwood: [[86, 114, 60], [80, 110, 72]],
}

const rgba = ([r, g, b]: Palette, light: number, alpha = 1) =>
  `rgba(${Math.min(255, Math.round(r * light))},${Math.min(255, Math.round(g * light))},${Math.min(255, Math.round(b * light))},${alpha})`

function leafShape(paint: CanvasRenderingContext2D, length: number, width: number, form: CanopyForm, variant: number) {
  paint.beginPath()
  if (form === 'oak') {
    // Three soft lobes a side.
    paint.moveTo(0, 0)
    for (const side of [-1, 1]) {
      paint.moveTo(0, 0)
      paint.bezierCurveTo(side * width * .9, -length * .2, side * width * .4, -length * .45, side * width * .85, -length * .55)
      paint.bezierCurveTo(side * width * .3, -length * .7, side * width * .7, -length * .85, 0, -length)
    }
  } else if (form === 'dogwood' && variant === 1) {
    // Redbud: a broad heart.
    paint.moveTo(0, -length * .08)
    paint.bezierCurveTo(-width * 1.2, -length * .1, -width * .9, -length * .85, 0, -length)
    paint.bezierCurveTo(width * .9, -length * .85, width * 1.2, -length * .1, 0, -length * .08)
  } else {
    paint.moveTo(0, 0)
    paint.quadraticCurveTo(-width, -length * .45, 0, -length)
    paint.quadraticCurveTo(width, -length * .45, 0, 0)
  }
  paint.fill()
}

function broadleafCell(paint: CanvasRenderingContext2D, size: number, form: CanopyForm, variant: number, random: () => number) {
  const palette = palettes[form][variant]
  const half = size / 2, reach = size * .44
  const lobes = 5 + Math.floor(random() * 3)
  const centres: {x: number; y: number; r: number}[] = []
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + random() * .6, d = reach * (.32 + random() * .3)
    centres.push({x: Math.cos(a) * d, y: Math.sin(a) * d * .9, r: reach * (.34 + random() * .16)})
  }
  centres.push({x: 0, y: 0, r: reach * .5})
  // Dark core: shaded leaves deep in the spray, so mipmaps keep it filled.
  for (const c of centres) {
    const g = paint.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r)
    g.addColorStop(0, rgba(palette, .42))
    g.addColorStop(.72, rgba(palette, .5, .95))
    g.addColorStop(1, rgba(palette, .55, 0))
    paint.fillStyle = g
    paint.beginPath()
    paint.arc(c.x, c.y, c.r, 0, Math.PI * 2)
    paint.fill()
  }
  // Twigs.
  paint.strokeStyle = 'rgba(78,64,46,.9)'
  paint.lineWidth = size / 220
  for (const c of centres) {
    paint.beginPath()
    paint.moveTo(0, half * .9)
    paint.quadraticCurveTo(c.x * .3, c.y * .4 + half * .3, c.x, c.y)
    paint.stroke()
  }
  // Leaves: sorted dark to light so the lit rim lies on top of the shaded core.
  const small = form === 'dogwood' ? .8 : form === 'maple' ? .95 : 1
  const leaves: {x: number; y: number; a: number; l: number; w: number; light: number}[] = []
  const count = Math.round(size * 2.2)
  for (let i = 0; i < count; i++) {
    const c = centres[Math.floor(random() * centres.length)]
    const a = random() * Math.PI * 2, t = Math.sqrt(random())
    const x = c.x + Math.cos(a) * c.r * t * 1.02, y = c.y + Math.sin(a) * c.r * t * 1.02
    if (Math.hypot(x, y) > reach * 1.04) continue
    const rim = Math.min(1, Math.hypot(x, y) / reach)
    const top = .5 - y / (reach * 2)
    const light = (.6 + rim * .34 + top * .22) * (.84 + random() * .32)
    const l = size * (.034 + random() * .022) * small * (form === 'maple' ? 1.18 : 1)
    leaves.push({x, y, a: Math.atan2(y, x) + Math.PI / 2 + (random() - .5) * 1.6, l, w: l * (form === 'maple' ? .3 : .42), light})
  }
  leaves.sort((p, q) => p.light - q.light)
  for (const leaf of leaves) {
    paint.save()
    paint.translate(leaf.x, leaf.y)
    paint.rotate(leaf.a)
    paint.fillStyle = rgba(palette, leaf.light)
    leafShape(paint, leaf.l, leaf.w, form, variant)
    if (leaf.l > size * .045) {
      paint.strokeStyle = rgba(palette, leaf.light * 1.25, .5)
      paint.lineWidth = size / 400
      paint.beginPath()
      paint.moveTo(0, 0)
      paint.lineTo(0, -leaf.l * .85)
      paint.stroke()
    }
    paint.restore()
  }
}

function needleCell(paint: CanvasRenderingContext2D, size: number, variant: number, random: () => number) {
  const palette = palettes.pine[variant]
  const half = size / 2
  // A drooping bough seen from the side: main twig from the card's foot to its
  // tip, side twigs, and needle tufts (pine) or scale sprays (cedar) along them.
  const twigs: {x0: number; y0: number; x1: number; y1: number}[] = [{x0: 0, y0: half * .92, x1: (random() - .5) * size * .1, y1: -half * .86}]
  for (let i = 0; i < 14; i++) {
    const t = .1 + i * .058, side = i % 2 ? 1 : -1
    const x0 = twigs[0].x1 * t, y0 = half * .92 - t * half * 1.78
    twigs.push({x0, y0, x1: x0 + side * size * (.2 + random() * .16) * (1 - t * .5), y1: y0 - size * (.08 + random() * .1)})
  }
  const core = paint.createRadialGradient(0, 0, 0, 0, 0, half * .8)
  core.addColorStop(0, rgba(palette, .45, .95))
  core.addColorStop(1, rgba(palette, .5, 0))
  paint.fillStyle = core
  paint.beginPath()
  paint.ellipse(0, 0, half * .42, half * .85, 0, 0, Math.PI * 2)
  paint.fill()
  paint.strokeStyle = 'rgba(86,66,46,.95)'
  for (const twig of twigs) {
    paint.lineWidth = size / (twig === twigs[0] ? 110 : 200)
    paint.beginPath()
    paint.moveTo(twig.x0, twig.y0)
    paint.lineTo(twig.x1, twig.y1)
    paint.stroke()
  }
  const tufts = variant === 0 ? 360 : 280
  for (let i = 0; i < tufts; i++) {
    const twig = twigs[Math.floor(random() * twigs.length)], t = random()
    const x = twig.x0 + (twig.x1 - twig.x0) * t, y = twig.y0 + (twig.y1 - twig.y0) * t
    const light = (.62 + random() * .5) * (.86 + .25 * (.5 - y / size))
    if (variant === 0) {
      // Long needles in fascicles.
      paint.strokeStyle = rgba(palette, light)
      paint.lineWidth = size / 260
      paint.beginPath()
      for (let n = 0; n < 9; n++) {
        const a = -Math.PI / 2 + (random() - .5) * 2.9, l = size * (.05 + random() * .045)
        paint.moveTo(x, y)
        paint.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      }
      paint.stroke()
    } else {
      // Cedar: flat sprays of tiny scales.
      paint.fillStyle = rgba(palette, light)
      paint.beginPath()
      paint.ellipse(x, y, size * (.012 + random() * .012), size * (.022 + random() * .02), random() * Math.PI, 0, Math.PI * 2)
      paint.fill()
    }
  }
}

/** The atlas canvas (cell px square). Columns follow canopyForms, rows the two variants. */
export function paintLeafAtlas(cell = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = cell * ATLAS_COLUMNS
  canvas.height = cell * ATLAS_ROWS
  const paint = canvas.getContext('2d')!
  canopyForms.forEach((form, column) => {
    for (let row = 0; row < ATLAS_ROWS; row++) {
      const random = rng(9127 + column * 613 + row * 7351)
      paint.save()
      paint.beginPath()
      paint.rect(column * cell + 2, row * cell + 2, cell - 4, cell - 4)
      paint.clip()
      paint.translate(column * cell + cell / 2, row * cell + cell / 2)
      if (form === 'pine') needleCell(paint, cell, row, random)
      else broadleafCell(paint, cell, form, row, random)
      paint.restore()
    }
  })
  return canvas
}

export function makeLeafAtlas(cell = 256) {
  const texture = new T.CanvasTexture(paintLeafAtlas(cell))
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping
  texture.name = 'Round-three leaf sprays'
  return texture
}

/** A bark tile: vertical ridges and furrows (oak-hickory), painted, tiling. */
export function makeBarkTexture(size = 128) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const paint = canvas.getContext('2d')!
  const random = rng(40213)
  paint.fillStyle = '#6e5e4e'
  paint.fillRect(0, 0, size, size)
  for (let i = 0; i < size * 5; i++) {
    const x = random() * size, y = random() * size, l = size * (.1 + random() * .35), shade = 50 + random() * 120
    paint.strokeStyle = `rgba(${shade | 0},${(shade * .9) | 0},${(shade * .78) | 0},.45)`
    paint.lineWidth = .6 + random() * 2.2
    paint.beginPath()
    paint.moveTo(x, y)
    paint.quadraticCurveTo(x + (random() - .5) * 4, y + l / 2, x + (random() - .5) * 3, y + l)
    paint.stroke()
    paint.beginPath()
    paint.moveTo(x, y - size)
    paint.quadraticCurveTo(x + (random() - .5) * 4, y - size + l / 2, x + (random() - .5) * 3, y - size + l)
    paint.stroke()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  texture.name = 'Round-three bark'
  return texture
}
