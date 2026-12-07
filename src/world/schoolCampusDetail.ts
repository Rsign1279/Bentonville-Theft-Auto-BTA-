import {facadeCell} from './blockFacades'
import {stadiumParts, type Block, type Campus} from './campuses'
import type {Fabric} from './props'

const schoolPalettes = {
  tigers: {brick: 0x934d41, coping: 0xe6ded0, panel: 0xb0a494, glass: 0x75969b, frame: 0x515e62},
  wolverines: {brick: 0xa2694f, coping: 0xcfcab9, panel: 0x727d84, glass: 0x769299, frame: 0x414b55},
} as const
type SchoolPalette = typeof schoolPalettes[keyof typeof schoolPalettes]

/** Exterior styling on the existing compressed school volumes. */
export function drawSchoolBlock(f: Fabric, b: Block, c: Campus, software: boolean): boolean {
  if (c.id !== 'tigers' && c.id !== 'wolverines') return false
  const colors = schoolPalettes[c.id]
  const {x, z, w, d, h} = b
  if (b.kind === 'glass') {
    schoolEntry(f, b, colors, software)
    return true
  }
  if (b.kind !== 'brick' && b.kind !== 'gym') return false

  f.box(x, h / 2, z, w, h, d, colors.brick, 'brick')
  f.box(x, .66, z, w + .10, 1.32, d + .10, colors.panel, 'stone')
  if (!software) f.box(x, h - .32, z, w + .16, .38, d + .16, colors.frame)
  f.box(x, h + .26, z, w + .64, .52, d + .64, colors.coping, 'stone')
  if (b.kind === 'gym') {
    const head = h - 1.32
    f.box(x, head, z, w + .20, .60, d + .20, c.stadium?.color ?? colors.frame)
    f.box(x - w * .12, h + 1.31, z, w * .68, 1.62, d * .71, colors.panel)
    if (!software) f.box(x - w * .12, h + 2.18, z, w * .70, .12, d * .72, colors.coping, 'stone')
    for (const side of [-1, 1]) {
      const facadeZ = z + side * (d / 2 + .052)
      if (software && c.id === 'wolverines') {
        for (const u of [-.27, .27]) {
          f.facade(x + u * w, h - 3.4, facadeZ, w * .25, 1.58, side > 0 ? 0 : Math.PI, facadeCell.office, colors.brick)
        }
      } else {
        f.box(x, h - 3.4, facadeZ, w - 6, 1.59, .09, colors.frame)
        for (const u of [-.32, -.21, .21, .32]) {
          f.box(x + u * w, h - 3.4, facadeZ + side * .03, w * .096, 1.27, .085, colors.glass, 'glass')
        }
      }
    }
    return true
  }

  // Wrap the classroom wings with separate punched bays, sills and belt courses.
  f.box(x, 5.27, z, w + .10, .22, d + .10, colors.coping, 'stone')
  const wasDetail = f.detail
  for (const side of [-1, 1]) for (const across of [false, true]) {
    const span = across ? d : w
    const normal = side * ((across ? w : d) / 2 + .06)
    const bays = Math.max(3, Math.round(span / 8.2)), step = span / bays
    const yaw = across ? side * Math.PI / 2 : side < 0 ? Math.PI : 0
    for (let i = 0; i < bays; i++) {
      const u = (i + .5) * step - span / 2
      const bx = x + (across ? normal : u), bz = z + (across ? u : normal)
      for (const floor of [2.9, 7.22]) {
        if (software) {
          // The shared atlas includes pane mullions and the surrounding trim.
          f.facade(bx, floor, bz, step * .68, 2.10, yaw, facadeCell.office, colors.brick)
        } else {
          f.box(bx, floor, bz, step * .62, 1.80, .09, colors.glass, 'glass', yaw)
          f.detail = true
          f.box(bx, floor - .93, bz, step * .68, .14, .32, colors.coping, 'stone', yaw)
          f.detail = wasDetail
        }
      }
    }
  }
  const roofOffset = c.id === 'tigers' ? w * .29 : -w * .24
  const rise = c.id === 'tigers' ? 3.36 : 1.94
  f.box(x + roofOffset, h + .5 + rise * .5, z - d * .16, w * .26, rise, d * .56, colors.panel, 'stone')
  if (!software) {
    f.box(x + roofOffset, h + .62 + rise, z - d * .16, w * .27, .24, d * .58, colors.coping, 'stone')
    f.box(x - roofOffset, h + .73, z + d * .17, 6, .42, 3.4, colors.frame)
  }
  return true
}

function schoolEntry(f: Fabric, b: Block, colors: SchoolPalette, software: boolean) {
  const {x, z, w, d, h} = b
  const front = z + d * .5
  f.box(x, h * .5, z, w, h, d, colors.glass, 'glass')
  f.box(x, h + .16, z, w + .64, .32, d + .70, colors.coping, 'stone')
  if (!software) f.box(x, .31, front + .032, w, .62, .10, colors.panel, 'stone')
  const transoms = software ? [3.2] : [3.2, 6.08, h - .45]
  for (const y of transoms) f.box(x, y, front + .063, w + .08, .13, .17, colors.frame)
  const bays = Math.round(w / 3.3), step = w / bays
  for (let i = 0; i < bays; i++) {
    const bx = x + (i + .5) * step - w * .5
    f.facade(bx, 1.88, front + .08, step - .075, 2.48, 0, facadeCell.office, 0xb5b0a5)
    f.facade(bx, 5.99, front + .08, step - .075, 5.50, 0, facadeCell.office, 0xb5b0a5)
  }
  for (const side of [-1, 1]) {
    const bx = x + side * (w / 2 + .039)
    f.facade(bx, h * .5, z, d - .10, h - .58, side * Math.PI / 2, facadeCell.office, 0xa4aaa9)
    if (!software) f.box(bx, h * .5, front + .07, .22, h, .24, colors.frame)
  }
  f.box(x, 3.24, front + .63, 10.6, .19, 1.50, software ? colors.coping : colors.frame)
  if (!software) f.box(x, 3.36, front + .63, 10.8, .09, 1.56, colors.coping)
}

/** Public sports fixtures and markings on the original field and stand footprints. */
export function drawSchoolStadium(f: Fabric, s: NonNullable<Campus['stadium']>, software: boolean) {
  const {x, z, color, trim} = s
  const {bleachers, scoreboard} = stadiumParts(s)
  const linen = 0xf2ece0, rail = 0xb6bec1
  // Chords meet the existing lane straights at both ends of every curve.
  const previousTier = f.tier
  if (software) f.tier = 'mid'
  for (const side of [-1, 1]) for (let lane = 1; lane <= 5; lane++) {
    const radius = 24.5 + lane * 1.33
    for (let i = 0; i < 12; i++) {
      const from = (i / 12 - .5) * Math.PI, to = ((i + 1) / 12 - .5) * Math.PI
      const dx = side * radius * (Math.cos(to) - Math.cos(from)), dz = radius * (Math.sin(to) - Math.sin(from))
      f.box(x + side * (55 + radius * (Math.cos(to) + Math.cos(from)) / 2), .075,
        z + radius * (Math.sin(to) + Math.sin(from)) / 2, .084, .007, Math.hypot(dx, dz) + .02, linen, 'paint', Math.atan2(dx, dz))
    }
  }
  for (const side of [-1, 1]) f.box(x, .092, z + side * 23.81, 109.9, .01, .07, linen)
  f.tier = previousTier
  const wasDetail = f.detail
  f.detail = true
  for (let u = -44; u <= 44; u += 2) for (const side of [-1, 1]) {
    f.box(x + u, .095, z + side * 19.6, .08, .008, .55, linen)
  }
  for (const [index, b] of bleachers.entries()) {
    const side = Math.sign(b.z - z), rows = Math.round(b.d / 2)
    const top = rows * .7, end = b.z + side * (b.d / 2 - .24)
    f.box(x, top + .70, end, b.w - .6, .10, .14, rail)
    for (let u = -b.w / 2 + 2; u < b.w / 2; u += 6) {
      f.box(x + u, top + .41, end, .13, .74, .13, rail)
    }
    for (const dir of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        f.box(x + dir * (b.w / 2 - 1.4), .69 + r * .70, b.z - side * b.d / 2 + side * (2 * r + 1), 2.6, .12, 1.9, 0xd1c7b5)
      }
    }
    if (index === 0) {
      const back = b.z + side * (b.d / 2 + 2)
      f.box(x, top + 4.14, back, 27.8, .28, 4.75, trim)
      f.box(x, top + 4.38, back, 24.8, .20, 3.70, 0xa6adb0)
      for (let u = -9; u <= 9; u += 3) f.box(x + u, top + 2.60, back - side * 2.11, .12, 1.49, .11, 0x414a4e)
    }
  }
  f.box(scoreboard.x, 13.3, scoreboard.z, .83, .17, 17.4, color)
  f.detail = wasDetail
}
