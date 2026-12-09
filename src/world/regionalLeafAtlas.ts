import {CanvasTexture, SRGBColorSpace, ClampToEdgeWrapping} from 'three'
import {foliageTiles, photographicTile} from './foliageTiles'

export const regionalTreeSpecies = ['oak', 'maple', 'shortleaf pine', 'flowering dogwood'] as const
export type RegionalTreeSpecies = typeof regionalTreeSpecies[number]

export function foliageRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

const foliage: Record<RegionalTreeSpecies, readonly [number, number, number]> = {
  oak: [109, 136, 68],
  maple: [116, 144, 74],
  'shortleaf pine': [106, 135, 76],
  'flowering dogwood': [117, 142, 80],
}

const tile = 256
const tau = Math.PI * 2

function rgb([r, g, b]: readonly number[], light: number) {
  return `rgb(${Math.round(r * light)},${Math.round(g * light)},${Math.round(b * light)})`
}

function broadleaf(paint: CanvasRenderingContext2D, species: RegionalTreeSpecies,
  length: number, width: number, light: number) {
  const palette = foliage[species]
  const lobes = species === 'oak' ? 4 : species === 'maple' ? 3 : 1
  paint.beginPath()
  paint.moveTo(0, 0)
  for (const side of [-1, 1]) {
    for (let i = 0; i < lobes; i++) {
      const step = side === -1 ? i : lobes - 1 - i
      const base = (step + .05) / lobes, end = (step + 1) / lobes
      const reach = width * Math.sin(Math.PI * (step + .45) / lobes) ** .6
      const depth = side === -1 ? end : base
      const notch = species === 'maple' ? .27 : .54
      paint.quadraticCurveTo(side * reach * 1.16, -length * (base + end) * .52,
        side * width * Math.sin(depth * Math.PI) * (lobes === 1 ? 0 : notch), -length * depth)
    }
  }
  paint.closePath()
  paint.fillStyle = rgb(palette, light)
  paint.fill()
  paint.beginPath()
  paint.moveTo(0, 0)
  paint.quadraticCurveTo(width * .12, -length * .32, 0, -length * .8)
  paint.lineWidth = .42
  paint.strokeStyle = rgb(palette, light * 1.28)
  paint.stroke()
}

function needles(paint: CanvasRenderingContext2D, length: number, light: number, random: () => number) {
  const palette = foliage['shortleaf pine']
  // The textured core is a bundle of overlapping needles. It keeps each tuft
  // recognizable once individual needles are smaller than a screen pixel.
  paint.fillStyle = rgb(palette, light * .76)
  paint.beginPath()
  paint.moveTo(0, 0)
  paint.quadraticCurveTo(-length * .35, -length * .32, -length * .22, -length * .69)
  paint.lineTo(-length * .07, -length * .91)
  paint.lineTo(length * .14, -length * .78)
  paint.quadraticCurveTo(length * .34, -length * .43, 0, 0)
  paint.fill()
  paint.beginPath()
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1
    const offset = length * i * .054
    const spread = (2.1 + random() * 5.6) * side
    paint.moveTo(0, -offset)
    paint.quadraticCurveTo(spread * .75, -offset - length * .14, spread, -offset - length * (.28 + random() * .13))
  }
  paint.lineWidth = 1.12
  paint.strokeStyle = rgb(palette, light)
  paint.stroke()
}

/** Eight original branch sprays in one texture. Their edges stay clear of adjacent UV cells. */
export function makeRegionalLeafAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = tile * regionalTreeSpecies.length
  canvas.height = tile * 2
  const paint = canvas.getContext('2d')!
  for (const [index, species] of regionalTreeSpecies.entries()) for (let variation = 0; variation < 2; variation++) {
    const random = foliageRandom(14031 + index * 591 + variation * 8107)
    const originX = index * tile + tile * .5, originY = variation * tile + tile * .5
    const pine = species === 'shortleaf pine'
    const branchCount = pine ? 8 : 7
    paint.save()
    paint.beginPath()
    paint.rect(index * tile + 3, variation * tile + 3, tile - 6, tile - 6)
    paint.clip()
    paint.translate(originX, originY)
    for (let branch = 0; branch < branchCount; branch++) {
      const angle = tau * branch / branchCount + (random() - .5) * .54
      const extent = 53 + random() * 39
      const towardX = Math.cos(angle), towardY = Math.sin(angle)
      const transverse = (random() - .5) * 24
      paint.strokeStyle = '#74684a'
      paint.lineWidth = pine ? .85 : 1.15
      paint.beginPath()
      paint.moveTo(towardX * 9, towardY * 9)
      paint.quadraticCurveTo(towardX * extent * .46 - towardY * transverse,
        towardY * extent * .46 + towardX * transverse, towardX * extent, towardY * extent)
      paint.stroke()

      const count = pine ? 20 : 31
      for (let i = 0; i < count; i++) {
        const growth = .12 + random() * .9
        const displacement = (random() - .5) * (63 - growth * 29) + transverse * (1 - growth)
        const x = towardX * extent * growth - towardY * displacement
        const y = towardY * extent * growth + towardX * displacement
        const lengths = (9.1 + random() * 10.7) * (pine ? 1 : 1.13)
        const widths = lengths * (.33 + random() * .24)
        const light = (.69 + random() * .51) * (.82 + .20 * growth)
        paint.save()
        paint.translate(x, y)
        paint.rotate(angle + Math.PI * .5 + (random() - .5) * 2.9)
        if (pine) needles(paint, lengths, light, random)
        else broadleaf(paint, species, lengths, widths, light)
        paint.restore()
      }
    }
    paint.restore()
  }
  const atlas = new CanvasTexture(canvas)
  atlas.colorSpace = SRGBColorSpace
  atlas.anisotropy = 4
  atlas.wrapS = atlas.wrapT = ClampToEdgeWrapping
  return photographicTile(foliageTiles.roadside, atlas)
}

export function makeRegionalBarkMap() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const paint = canvas.getContext('2d')!
  const random = foliageRandom(625312)
  paint.fillStyle = '#978572'
  paint.fillRect(0, 0, 128, 128)
  for (let grain = 0; grain < 880; grain++) {
    const x = random() * 128, y = random() * 128
    const shade = 65 + Math.round(random() * 165)
    paint.strokeStyle = `rgba(${shade},${Math.round(shade * .9)},${Math.round(shade * .78)},.33)`
    paint.lineWidth = .20 + random() * 1.6
    paint.beginPath()
    paint.moveTo(x, y)
    paint.quadraticCurveTo(x + (random() - .5) * 5, y + 11, x + (random() - .5) * 4, y + 4 + random() * 29)
    paint.stroke()
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return photographicTile(foliageTiles.bark, map)
}
