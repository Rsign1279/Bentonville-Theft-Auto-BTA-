import type {Fabric} from './props'
import type {RegionalStreetFixture} from './regionalStreetDetail'

type UtilityPole = {x: number; z: number; top: number; side: number}

const poleWood = 0x746252
const iron = 0x464943

function streetHash(name: string) {
  let hash = 17
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) >>> 0
  return hash
}

function wireSpan(f: Fabric, a: UtilityPole, b: UtilityPole, nx: number, nz: number, software: boolean) {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const sag = Math.min(1.18, length * .021)
  const sections = software ? 3 : 5
  for (const offset of software ? [0] : [-.68, .68, 0]) {
    const height = offset === 0 && !software ? -.72 : 0
    const point = (t: number) => ({
      x: a.x + (b.x - a.x) * t + nx * offset,
      y: a.top + (b.top - a.top) * t - 4 * sag * t * (1 - t) + height,
      z: a.z + (b.z - a.z) * t + nz * offset,
    })
    let from = point(0)
    for (let i = 1; i <= sections; i++) {
      const to = point(i / sections)
      f.bar(from.x, from.y, from.z, to.x, to.y, to.z, .030, iron)
      from = to
    }
  }
}

/** Overhead lines occupy the verge and follow street runs, leaving crossings and doors open. */
export function drawRoadsideUtilities(f: Fabric, streets: readonly RegionalStreetFixture[], software: boolean) {
  const occupied = new Set<string>()
  for (const {a, b, kind, name, width, pointDistance, canPlace} of streets) {
    if (kind !== 'street' || name.endsWith('off-ramp') || name.endsWith('entrance')) continue
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
    if (length < 73) continue
    const ex = dx / length, ez = dz / length, nx = ez, nz = -ex
    const hash = streetHash(name)
    if (width < 12 && hash % (software ? 4 : 2) !== 0) continue
    const spacing = software ? 76 : 51
    const count = Math.max(2, Math.ceil((length - 36) / spacing) + 1)
    const preferredSide = hash % 2 ? 1 : -1
    let previous: UtilityPole | undefined
    f.tier = 'mid'
    for (let i = 0; i < count; i++) {
      const t = 18 + i * (length - 36) / (count - 1)
      const roadX = a.x + ex * t, roadZ = a.z + ez * t
      const downtown = Math.abs(roadX) < 248 && Math.abs(roadZ) < 245
      const verge = downtown ? 4.25 : 1.7
      const offset = width / 2 + verge + 2.6
      let pole: UtilityPole | undefined
      const firstSide = previous?.side ?? preferredSide
      for (const side of [firstSide, -firstSide]) {
        const x = roadX + nx * side * offset, z = roadZ + nz * side * offset
        const cell = `${Math.floor(x / 31)},${Math.floor(z / 31)}`
        if (occupied.has(cell) || pointDistance(x, z) < verge + 1.8 || canPlace && !canPlace(x, z, .47)) continue
        pole = {x, z, top: 7.26 + ((hash + i) % 3) * .2, side}
        occupied.add(cell)
        break
      }
      if (!pole) {
        previous = undefined
        continue
      }
      const {x, z, top} = pole
      f.shape('taper', x, top / 2, z, .38, top + .08, .38, poleWood)
      if (!software) {
        f.bar(x - nx * .93, top - .13, z - nz * .93, x + nx * .93, top - .13, z + nz * .93, .12, poleWood, 'paint', 'box')
        for (const offset of [-.68, .68]) f.post(x + nx * offset, top - .02, z + nz * offset, .12, .17, 0x797c70)
      }
      if (previous && previous.side === pole.side) {
        const lead = previous
        const open = [.25, .5, .75].every(t => {
          const bx = lead.x + (x - lead.x) * t, bz = lead.z + (z - lead.z) * t
          return pointDistance(bx, bz) > 1.6 && (!canPlace || canPlace(bx, bz, .25))
        })
        if (open) wireSpan(f, lead, pole, nx, nz, software)
      }
      previous = pole
    }
  }
  f.tier = 'items'
}

/** Flush utility covers and curb inlets decorate paved lanes without adding obstacles. */
export function drawPavingUtilities(f: Fabric, streets: readonly RegionalStreetFixture[], software: boolean) {
  for (const {a, b, kind, width, pointDistance} of streets) {
    if (kind !== 'street') continue
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
    if (length < 37) continue
    const ex = dx / length, ez = dz / length, yaw = Math.atan2(dx, dz)
    f.tier = 'detail'
    const count = Math.max(1, Math.floor(length / (software ? 115 : 76)))
    for (let i = 0; i < count; i++) {
      const t = 18 + (i + .64) * (length - 36) / count
      const x = a.x + ex * t, z = a.z + ez * t
      const side = (i + Math.floor(x / 17 + z / 23)) % 2 === 0 ? 1 : -1
      const offset = side * (width / 2 - .47)
      const grateX = x + ez * offset, grateZ = z - ex * offset
      if (pointDistance(grateX, grateZ) > -.75) {
        f.box(grateX, .061, grateZ, .32, .011, .62, 0x404543, 'metal', yaw)
        if (!software) for (const spacing of [-.17, 0, .17]) {
          f.box(grateX + ex * spacing, .069, grateZ + ez * spacing, .26, .006, .026, 0x73756f, 'metal', yaw)
        }
      }
      if (width >= 12 || !software) {
        const lateral = side * width * .22
        if (software) f.box(x + ez * lateral, .071, z - ex * lateral, .53, .008, .53, 0x454946, 'paint', yaw + Math.PI / 4)
        else f.shape('crown', x + ez * lateral, .067, z - ex * lateral, .75, .018, .75, 0x454946, 'metal', yaw)
      }
    }
  }
  f.tier = 'items'
}
