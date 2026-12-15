import type { Models } from './models'

export const transitBusPaint = 0x27606e
export const transitBusHalfWidth = 1.30
export const transitBusHalfLength = 4.22
export const transitBusRoof = 2.82

type Part = [tint: number, x: number, y: number, z: number, width: number, height: number, depth: number]

const cream = 0xf1dfb5
const glass = 0x315462
const boxes: Part[] = [
  [transitBusPaint, 0, 1.45, 0, 2.55, 1.77, 8.1],
  [cream, 0, 2.66, 0, 2.52, .32, 7.94],
  [transitBusPaint, 0, 2.49, 0, 2.43, .38, 7.8],
  [cream, 0, 1.19, 0, 2.58, .15, 8.14],
  [glass, 0, 2.19, 4.06, 2.26, .82, .07],
  [glass, 0, 2.19, -4.06, 2.05, .75, .07],
  [0x374652, 0, .69, 4.08, 2.45, .25, .21],
  [0x374652, 0, .70, -4.08, 2.45, .25, .21],
  [0xf2aa50, 0, 2.64, 4.072, 1.30, .16, .04],
]
const wheels: Part[] = []
for (const side of [-1, 1]) {
  for (const z of [-2.65, -1.34, -.03, 1.28, 2.59, 3.46]) {
    boxes.push([glass, side * 1.284, 2.21, z, .053, .77, z > 3 ? .41 : 1.12])
  }
  for (const z of [-2.5, 2.6]) {
    wheels.push([0x252b2b, side * 1.16, .48, z, .36, .92, .92])
    wheels.push([0x8f948d, side * 1.35, .48, z, .055, .6, .6])
  }
  boxes.push([0xffe9aa, side * .96, 1.05, 4.112, .29, .24, .04])
  boxes.push([0xdf6346, side * .96, 1.34, -4.112, .31, .29, .04])
}

export const transitBusParts = { boxes, wheels }

/** Uses the scheduled shuttle's parts so switching to a drivable body keeps its shape and paint. */
export function drawTransitBus(models: Models, paint: number, inside: boolean, door = 0, side: -1 | 1 = -1) {
  const open = door > .005 && !inside
  for (const [index, [tint, x, y, z, width, height, depth]] of boxes.entries()) {
    if (inside && (y > 2.03 || z > 3.5)) continue
    if (open && (index === 0 || tint === glass && side * x > 1.2 && z > 2.55)) continue
    models.part('box', x, y, z, width, height, depth, tint === transitBusPaint ? paint : tint)
  }
  if (open) {
    const tail = -4.05, end = 4.05, rear = 2.51, hinge = 3.63
    models.part('box', 0, 1.45, (tail + rear) / 2, 2.55, 1.77, rear - tail, paint)
    models.part('box', 0, 1.45, (hinge + end) / 2, 2.55, 1.77, end - hinge, paint)
    models.part('box', -side * .13, 1.45, (rear + hinge) / 2, 2.29, 1.77, hinge - rear, paint)
    models.part('box', side * 1.284, 2.21, 2.27, .053, .77, .46, glass)
    const edge = (hinge - rear) / 2
    const x = side * (1.278 + edge * Math.sin(door)), z = hinge - edge * Math.cos(door)
    models.part('box', x, 1.27, z, .062, 1.30, hinge - rear, paint, 0, -side * door)
    models.part('box', x, 2.16, z, .043, .52, hinge - rear - .05, glass, 0, -side * door)
  }
  if (inside) {
    models.part('box', -.62, 1.98, 2.97, 1.25, .12, .57, 0x374652)
    models.part('wheel', -.58, 2.08, 2.79, .055, .39, .39, 0x252b2b, 0, Math.PI / 2)
    return
  }
  for (const [tint, x, y, z, width, height, depth] of wheels) {
    models.part('wheel', x, y, z, width, height, depth, tint)
  }
}
