import type {InteriorDetail} from './interiorDetails'
import type {Room} from './interiors'

const brass = 0xaa8355
const steel = 0xa5afb0
const iron = 0x303c3e
const paper = 0xede2c9
const cream = 0xffecce

function pendant(parts: InteriorDetail[], x: number, z: number, top: number, bottom: number, color: number, width: number) {
  parts.push(
    ['cylinder', x, (top + bottom) / 2, z, .055, top - bottom, .055, iron],
    ['cylinder', x, bottom, z, width, .16, width, color],
    ['cylinder', x, bottom - .084, z, width * .77, .018, width * .77, cream],
  )
}

function cup(parts: InteriorDetail[], x: number, y: number, z: number, color: number) {
  parts.push(
    ['cylinder', x, y + .016, z, .32, .023, .32, paper],
    ['cylinder', x, y + .12, z, .17, .182, .17, color],
    ['cylinder', x, y + .213, z, .138, .014, .138, 0x594033],
    ['bevel', x + .093, y + .131, z, .055, .064, .053, color],
  )
}

function fiveAndDime(w: number, _d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = [
    ['bevel', 0, 1.13, -4.709, 5.53, .092, .10, 0xc69664],
    ['box', 0, .216, -4.768, 5.13, .16, .072, 0x324f4a],
    ['box', 0, 1.03, -4.765, 5.08, .032, .037, brass],
    ['bevel', 1.55, 1.49, -5.237, .45, .22, .035, 0x243b3b, 0, -.12],
    ['box', 1.55, 1.49, -5.211, .31, .135, .011, 0x8cafab, 0, -.12],
  ]
  for (let i = 0; i < 13; i++) {
    parts.push(['box', -2.34 + i * .39, .62, -4.768, .31, .73, .045, i % 3 === 0 ? 0x587a70 : 0x507469])
  }
  for (let i = 0; i < 3; i++) {
    parts.push(
      ['bevel', -1.86 + .04 * i, 1.247 + .057 * i, -5.4, .73, .055, .45, [0x645b49, 0xad916d, 0xc2ab81][i]],
      ['bevel', -.73 + .35 * i, 1.291, -5.52, .27, .13, .32, [0xb68c58, 0x718c78, 0xa56b50][i]],
    )
  }
  for (const side of [-1, 1]) {
    const shelf = side * (w / 2 - .8)
    for (const z of [-4.77, -.04, 4.77]) {
      parts.push(['bevel', shelf - side * .414, 1.47, z, .13, 2.88, .16, 0x9c7554])
    }
    for (let level = 0; level < 3; level++) {
      const y = .61 + level * .7
      parts.push(
        ['box', shelf - side * .462, y, 0, .073, .064, 9.76, 0xc49066],
        ['box', shelf - side * .47, y - .055, 0, .035, .055, 9.72, 0x654833],
      )
      for (let label = 0; label < 4; label++) {
        parts.push(['box', shelf - side * .257, y + .26, -4.4 + label * 2.64, .023, .115, .115, paper])
      }
    }
  }
  pendant(parts, -1.85, -4.94, h - .1, 3.15, 0x6a7770, .5)
  pendant(parts, 1.85, -4.94, h - .1, 3.15, 0x6a7770, .5)
  return parts
}

function motorWorks(w: number, d: number): InteriorDetail[] {
  const parts: InteriorDetail[] = [
    ['bevel', 4.7, .83, -.8, 2.18, .43, 4.60, 0x765043],
    ['bevel', 4.7, .985, -.8, 2.27, .63, 4.64, 0xb76a46],
    ['bevel', 4.7, 1.238, .75, 2.19, .19, 1.51, 0xc07952],
    ['bevel', 4.7, 1.226, -2.66, 2.16, .16, .83, 0xb57752],
    ['bevel', 4.7, 1.537, -1.045, 1.78, .49, 2.23, 0x49616b],
    ['bevel', 4.7, 1.809, -1.07, 1.86, .133, 2.11, 0xb57754],
    ['bevel', 4.7, .78, 1.53, 2.27, .15, .13, steel],
    ['bevel', 4.7, .78, -3.13, 2.27, .15, .13, 0x869498],
    ['bevel', 4.7, 1.59, .196, 1.59, .37, .078, 0x7396a0, 0, -.25],
    ['box', 4.7, .99, 1.602, .87, .13, .03, 0x303b3f],
    ['box', 4.7, .78, 1.605, .32, .098, .02, paper],
    ['bevel', -4.3, 1.17, -5.653, 4.56, .085, .06, steel],
    ['bevel', -5.15, 1.34, -6.39, .68, .25, .47, 0x447171],
    ['box', -5.16, 1.49, -6.39, .43, .08, .38, steel],
    ['bevel', -3.44, 1.264, -6.46, .82, .08, .51, 0x66675b],
  ]
  for (const side of [-1, 1]) {
    const x = 4.7 + side * 1.14
    for (const z of [-2.25, .65]) {
      parts.push(
        ['cylinder', x, .61, z, .82, .37, .82, 0x22272a, 0, 0, Math.PI / 2],
        ['cylinder', x + side * .192, .61, z, .68, .048, .68, 0x323a3c, 0, 0, Math.PI / 2],
        ['cylinder', x + side * .222, .61, z, .43, .047, .43, steel, 0, 0, Math.PI / 2],
        ['cylinder', x + side * .253, .61, z, .20, .032, .20, 0x54616a, 0, 0, Math.PI / 2],
      )
    }
    parts.push(
      ['bevel', 4.7 + side * .76, 1.065, 1.55, .48, .18, .12, 0xf4e1ad],
      ['bevel', 4.7 + side * .76, 1.036, -3.10, .38, .13, .14, 0x9b4839],
      ['bevel', 4.7 + side * .897, 1.548, -1.121, .061, .305, 1.79, 0x6d929b],
      ['box', 4.7 + side * .929, 1.555, -1.095, .03, .341, .064, 0x455c64],
      ['box', 4.7 + side * 1.128, 1.084, -.605, .039, .044, 3.65, 0xc58e6b],
      ['box', x, .214, -.82, .63, .025, 7.62, 0x66757a],
    )
    for (let line = 0; line < 9; line++) {
      parts.push(['box', x, .23, -4.08 + line * .82, .57, .017, .047, 0x809096])
    }
  }
  for (let drawer = 0; drawer < 4; drawer++) {
    const y = .38 + drawer * .46
    parts.push(
      ['bevel', -7.9, y, -4.989, 1.23, .38, .034, drawer % 2 ? 0x4e5d61 : 0x455458],
      ['bevel', -7.9, y + .067, -4.929, .72, .045, .09, steel],
    )
  }
  parts.push(
    ['box', -w / 2 + .075, 2.12, -d / 2 + 3.18, .12, 1.36, 1.37, 0x394d4e],
    ['cylinder', -w / 2 + .172, 2.13, -d / 2 + 3.18, 1.02, .17, 1.02, 0x5c6a69, 0, 0, Math.PI / 2],
    ['cylinder', -w / 2 + .277, 2.13, -d / 2 + 3.18, .43, .07, .43, steel, 0, 0, Math.PI / 2],
  )
  return parts
}

function waterlineGallery(w: number, d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = []
  const back = -d / 2 + .215
  for (const x of [-7.1, 0, 7.1]) {
    parts.push(
      ['box', x, 4.102, back, 2.67, .053, .039, brass],
      ['box', x, .898, back, 2.67, .053, .039, brass],
      ['box', x - 1.307, 2.5, back, .052, 3.19, .04, brass],
      ['box', x + 1.307, 2.5, back, .052, 3.19, .04, brass],
      ['bevel', x, .717, back - .045, .53, .145, .05, 0xf3ecda],
      ['box', x, .718, back - .018, .38, .015, .013, 0x938776],
      ['cylinder', x, h - .31, back + 1.15, .27, .31, .27, 0x4a5251, 0, -.36],
      ['cylinder', x, h - .465, back + 1.205, .21, .018, .21, cream, 0, -.36],
    )
  }
  for (const side of [-1, 1]) {
    const edge = side * (w / 2 - .177)
    for (const z of [-9.1, -1.5, 6.1]) {
      parts.push(
        ['box', edge, 4.164, z, .045, .055, 2.5, brass],
        ['box', edge, 1.137, z, .045, .055, 2.5, brass],
        ['box', edge, 2.65, z - 1.223, .045, 3.014, .047, brass],
        ['box', edge, 2.65, z + 1.223, .045, 3.014, .047, brass],
        ['bevel', edge + side * .018, .94, z, .043, .14, .59, 0xf3ecda],
        ['cylinder', edge - side * 1.16, h - .32, z, .26, .32, .26, 0x4a5251, 0, 0, side * .36],
      )
    }
    for (const offset of [-.79, .79]) {
      parts.push(['bevel', side * 7.8 + offset, .856, 1.5, 1.47, .126, 1.22, 0xb2aa97])
    }
  }
  return parts
}

function ozarkCoffee(_w: number, d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = [
    ['bevel', 0, 1.1, -5.246, 5.73, .07, .10, 0xaf895f],
    ['box', 0, .211, -5.313, 5.41, .137, .065, 0x344f4b],
    ['bevel', 1.91, 1.434, -5.92, .78, .53, .58, 0x4f6564],
    ['bevel', 1.91, 1.435, -5.608, .65, .37, .055, steel],
    ['box', 1.91, 1.315, -5.559, .59, .024, .13, 0x445657],
    ['box', 1.91, 1.533, -5.574, .51, .069, .028, 0x283a3a],
    ['bevel', -2.38, 1.259, -5.91, .59, .21, .37, 0xb69274],
    ['box', -2.38, 1.331, -5.703, .43, .076, .035, paper],
  ]
  for (let slat = 0; slat < 12; slat++) {
    parts.push(['box', -2.49 + slat * .453, .68, -5.314, .29, .71, .043, slat % 3 ? 0x52716a : 0x607f74])
  }
  for (const x of [-4.3, 4.3]) {
    for (const z of [-1.5, 2.8]) {
      cup(parts, x - .28, .822, z, x > 0 ? 0x829a95 : 0xb7886a)
      parts.push(['box', x + .31, .831, z + .18, .25, .014, .217, paper, .1])
      pendant(parts, x, z, h - .1, 2.98, 0x977459, .47)
    }
  }
  for (const x of [-4.12, 4.12]) {
    parts.push(
      ['bevel', x, 2.22, -d / 2 + .18, 1.25, .10, .35, 0x8a674d],
      ['cylinder', x - .22, 2.36, -d / 2 + .23, .19, .22, .19, 0xadc2ae],
      ['cylinder', x + .22, 2.38, -d / 2 + .22, .20, .26, .20, 0xc99f78],
    )
  }
  return parts
}

function highwayDiner(w: number, d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = [
    ['bevel', 0, 1.122, -6.243, 5.73, .068, .101, 0xc6cdcc],
    ['box', 0, .326, -6.319, 5.55, .054, .058, 0xa5afac],
    ['box', 0, .41, -6.32, 5.55, .026, .058, 0xc2cbcc],
    ['bevel', .62, 1.264, -6.81, .42, .18, .26, steel],
    ['box', .62, 1.37, -6.81, .30, .037, .18, paper],
  ]
  for (let i = 0; i < 6; i++) {
    const x = -2.6 + i * 1.04
    parts.push(
      ['cylinder', x, .06, -5.85, .37, .105, .37, steel],
      ['cylinder', x, .728, -5.85, .455, .045, .455, 0xa6afb0],
    )
  }
  for (const x of [-6.2, 6.2]) {
    for (const z of [-1, 3, 6.6]) {
      parts.push(
        ['bevel', x, .826, z - .235, .34, .046, .22, steel],
        ['bevel', x - .092, .92, z - .236, .09, .145, .09, 0xab4941],
        ['bevel', x + .085, .91, z - .239, .082, .13, .082, 0xcb9e43],
        ['box', x + .26, .814, z + .23, .20, .021, .22, paper, .08],
      )
    }
  }
  for (let item = 0; item < 4; item++) {
    const x = -1.96 + item * 1.31
    parts.push(
      ['bevel', x, 2.099, -7.58, 1.11, .59, .053, paper],
      ['box', x, 2.25, -7.55, .86, .048, .02, [0x9c514a, 0x758a72, 0xa37e4d, 0x57797b][item]],
      ['box', x, 2.088, -7.546, .77, .018, .02, 0x8c7b69],
      ['box', x - .055, 1.985, -7.546, .66, .014, .02, 0x9f8e7c],
    )
  }
  for (const side of [-1, 1]) {
    parts.push(['box', side * (w / 2 - .068), 2.41, .72, .105, .064, d - 3, 0xbc8a6d])
    pendant(parts, side * 2.44, -5.44, h - .1, 3.11, 0x8f999a, .5)
  }
  return parts
}

function strideHouse(w: number, d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = []
  for (const x of [-5.4, 5.4]) {
    for (const z of [-2, 1.5, 5]) {
      parts.push(
        ['bevel', x, 1.19, z + .945, .72, .16, .27, 0x485d61, 0, -.2],
        ['box', x, 1.275, z + .94, .59, .018, .177, 0x23464e, 0, -.2],
        ['box', x, 1.286, z + .97, .31, .014, .024, 0x81bdb3, 0, -.2],
        ['cylinder', x, .874, z - .812, .101, .57, .101, 0x596a6e, 0, 0, Math.PI / 2],
      )
      for (const side of [-1, 1]) {
        parts.push(
          ['bevel', x + side * .271, .835, z - .014, .077, .11, 1.71, 0x778888],
          ['bevel', x + side * .276, 1.086, z + .625, .088, .085, .58, 0x415658],
        )
      }
    }
  }
  for (const side of [-1, 1]) {
    const wall = side * (w / 2 - .088)
    for (const z of [-2.9, .94, 4.78]) {
      parts.push(
        ['bevel', wall, 1.99, z, .13, 1.94, 3.58, 0x596d6a],
        ['box', wall - side * .078, 1.99, z, .04, 1.77, 3.40, 0x99b5b9],
        ['box', wall - side * .099, 2.71, z, .014, .035, 3.31, 0xb9cac9],
      )
    }
  }
  parts.push(
    ['box', 0, h - .78, -d / 2 + .105, 2.24, .45, .17, 0x748781],
    ['box', 0, h - .75, -d / 2 + .2, 2.07, .059, .028, 0x4c615d],
    ['box', 0, h - .87, -d / 2 + .2, 2.07, .059, .028, 0x4c615d],
  )
  return parts
}

function gameRoom(w: number, d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = []
  for (const x of [-3.3, 3.3]) {
    parts.push(
      ['bevel', x, 1.109, 1.4, 2.6, .397, 1.35, 0x694b38],
      ['bevel', x, .49, 1.4, 2.15, .14, .25, 0x604534],
    )
    for (const side of [-1, 1]) {
      parts.push(
        ['bevel', x, 1.433, 1.4 + side * .616, 2.54, .114, .145, 0x8a6045],
        ['bevel', x + side * 1.227, 1.427, 1.4, .148, .110, 1.15, 0x80563e],
        ['box', x, 1.28, 1.4 + side * .684, 2.49, .057, .042, brass],
      )
      for (const shift of [-1.139, 0, 1.139]) {
        parts.push(['cylinder', x + shift, 1.490, 1.4 + side * .563, .152, .024, .152, 0x2a2a25])
      }
      for (const offset of [-.947, .947]) {
        const z = 1.4 + side * .453
        parts.push(
          ['bevel', x + offset, .553, z, .252, .956, .241, 0x75533c, 0, -side * .115, Math.sign(offset) * .09],
          ['cylinder', x + offset * 1.046, .061, z + side * .06, .264, .11, .255, 0x473930],
        )
      }
    }
    const balls = [0xf1cc70, 0x9a604b, 0x8196aa, 0xeaddc5]
    for (let i = 0; i < balls.length; i++) {
      parts.push(['round', x - .27 + i * .16, 1.453, 1.42, .104, .104, .104, balls[i]])
    }
    pendant(parts, x - .52, 1.4, h - .12, 3.18, 0x577158, .49)
    pendant(parts, x + .52, 1.4, h - .12, 3.18, 0x577158, .49)
  }
  const wallRack = -w / 2 + .16, z = -d / 2 + 2.25
  parts.push(
    ['bevel', wallRack, 1.31, z, .21, 1.94, 1.28, 0x66513e],
    ['box', wallRack + .12, 1.94, z, .047, .10, 1.22, 0xa28057],
    ['box', wallRack + .12, .56, z, .047, .10, 1.22, 0xa28057],
  )
  for (let cue = 0; cue < 5; cue++) {
    parts.push(['cylinder', wallRack + .158, 1.25, z - .4 + cue * .2, .052, 1.59, .052, cue % 2 ? 0xcba573 : 0xb89c76])
  }
  return parts
}

function paperAndInk(w: number, _d: number, h: number): InteriorDetail[] {
  const parts: InteriorDetail[] = [
    ['bevel', -3.86, .955, .8, .38, .34, .245, 0x688b85, .12, -.18, .11],
    ['bevel', -3.42, .968, .79, .37, .31, .25, 0xd0a777, -.11, -.21, -.12],
    ['bevel', -2.96, .946, .817, .35, .33, .24, 0x9e7061, .15, -.16, .13],
    ['cylinder', 3.44, 1.367, -3.43, .29, .053, .29, 0x484c43],
    ['cylinder', 3.44, 1.555, -3.43, .043, .33, .043, brass],
    ['cylinder', 3.44, 1.797, -3.43, .43, .24, .43, 0xd5ba96],
    ['cylinder', 3.44, 1.671, -3.43, .37, .02, .37, cream],
    ['bevel', 3.35, 1.367, -2.03, .35, .052, .48, 0x5f817b, .09],
    ['box', 3.35, 1.4, -2.03, .31, .015, .42, paper, .09],
    ['bevel', 3.33, 1.438, -2.04, .34, .051, .44, 0xaa785e, -.17],
  ]
  const shelf = -w / 2 + .24
  const colors = [0xa26c58, 0x958563, 0x617d76, 0x96575d, 0x746a64]
  for (let level = 0; level < 3; level++) {
    const y = 1.15 + level * .465
    parts.push(['bevel', shelf, y, -2.45, .46, .082, 2.18, 0xae8864])
    for (let book = 0; book < 8; book++) {
      const height = .215 + (book % 3) * .036
      const z = -3.28 + book * .226
      parts.push(
        ['bevel', shelf + .065, y + .041 + height / 2, z, .246, height, .165, colors[(book + level) % colors.length]],
        ['box', shelf + .19, y + .11, z, .015, .02, .125, paper],
      )
    }
  }
  pendant(parts, -2.16, .73, h - .13, 3.04, 0xb78e6e, .56)
  return parts
}

function trailheadOutfitters(w: number, d: number): InteriorDetail[] {
  const parts: InteriorDetail[] = []
  const packs = [0x6d825a, 0xb17c59, 0x678191, 0xb39965]
  for (let i = 0; i < packs.length; i++) {
    const x = -4 + i * 2.7
    const color = packs[i]
    parts.push(
      ['bevel', x, 1.074, 2.55, 1.07, .077, .50, 0xacb3a1],
      ['bevel', x, 1.373, 2.54, .48, .51, .263, color],
      ['bevel', x, 1.29, 2.701, .35, .209, .087, color],
      ['box', x - .124, 1.44, 2.682, .028, .259, .019, 0x52625a],
      ['box', x + .124, 1.44, 2.682, .028, .259, .019, 0x52625a],
      ['bevel', x, 1.635, 2.54, .18, .069, .085, 0x506259],
      ['box', x, 1.27, 2.751, .104, .036, .012, paper],
    )
  }
  for (const side of [-1, 1]) {
    const x = side * 5.4
    parts.push(
      ['bevel', x, 1.465, -2.888, 1.21, 2.64, .082, 0x719087],
      ['bevel', x, 2.37, -2.84, 1.12, .55, .04, 0x90a49a],
      ['box', x, 1.35, -2.828, .89, .055, .042, 0x526e68],
      ['box', x, 2.228, -2.806, .36, .072, .02, paper],
      ['bevel', side * (w / 2 - .08), 2.089, -d / 2 + 2.05, .126, 1.19, 1.75, 0x715b46],
      ['box', side * (w / 2 - .151), 2.089, -d / 2 + 2.05, .029, 1.039, 1.59, 0xb8c1a2],
    )
    for (let strip = 0; strip < 4; strip++) {
      parts.push(['box', side * (w / 2 - .174), 1.79 + strip * .175, -d / 2 + 2.05, .012, .033, 1.30, 0x809170])
    }
  }
  return parts
}

type DetailBuilder = (w: number, d: number, h: number) => InteriorDetail[]
const details: Partial<Record<Room, DetailBuilder>> = {
  shop: fiveAndDime,
  garage: motorWorks,
  museum: waterlineGallery,
  diner: ozarkCoffee,
  roadhouse: highwayDiner,
  gym: strideHouse,
  pool: gameRoom,
  home: paperAndInk,
  outfitter: trailheadOutfitters,
}

export function mainInteriorDetails(room: Room, w: number, d: number, h: number): InteriorDetail[] {
  return details[room]?.(w, d, h) ?? []
}
