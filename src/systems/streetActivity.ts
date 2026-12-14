import { campusAt, campusList, lakeBellaVista, lakeLots, WORLD_EDGE, WORLD_WEST } from '../world/campuses'

type Box = { x: number; z: number; w: number; d: number }
type Point = { x: number; z: number }

// The free-roam actions have no targets inside any building. These additional
// outdoor boundaries protect named public properties and their approaches.
const protectedSites: readonly Box[] = [
  { x: 0, z: 0, w: 94, d: 62 }, // Square and the two street-facing museum fronts
  { x: -56, z: 11.5, w: 30, d: 41 }, // Five & Dime and Terry Block
  { x: 334, z: -748, w: 470, d: 400 }, // Crystal Bridges grounds
  { x: 115, z: -330, w: 200, d: 310 }, // Compton Gardens
  { x: 108, z: -123, w: 77, d: 79 }, // Lawrence Plaza
  { x: -149, z: -136, w: 47, d: 36 }, // Water tower and church
  { x: 81.7, z: 4, w: 63, d: 55 }, // Courthouse and its plaza
  { x: -140, z: 1, w: 57, d: 49 }, // Police front desk
  { x: -555, z: 340, w: 180, d: 180 }, // Home Office campus
  { x: 455, z: 485, w: 145, d: 131 }, // The Momentary and 8th Street Market
  { x: -1055, z: 1070, w: 540, d: 455 }, // Coler preserve
  { x: -410, z: -1430, w: 490, d: 405 }, // Lake, dam and wildlife lookout
  ...campusList.map(({ lot }) => ({
    x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2, w: lot.x1 - lot.x0 + 8, d: lot.z1 - lot.z0 + 8,
  })),
  ...campusList.flatMap(({ drive, parking }) => [drive, ...parking]),
  lakeBellaVista.drive,
  ...lakeLots(),
]

export function streetActivityAllowed(x: number, z: number) {
  return Number.isFinite(x) && Number.isFinite(z) && x > WORLD_WEST && x < WORLD_EDGE && Math.abs(z) < WORLD_EDGE &&
    !campusAt(x, z) && !protectedSites.some(site => Math.abs(x - site.x) <= site.w / 2 && Math.abs(z - site.z) <= site.d / 2)
}

/** Interactions may not reach a protected property from across its boundary. */
export function streetInteractionClear(actor: Point, target: Point) {
  if (!streetActivityAllowed(actor.x, actor.z) || !streetActivityAllowed(target.x, target.z)) return false
  const dx = target.x - actor.x, dz = target.z - actor.z
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz)))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (!streetActivityAllowed(actor.x + dx * t, actor.z + dz * t)) return false
  }
  return true
}

export class StreetActivity {
  private readonly taken = new Set<string>()
  private usableAt = 0
  hasBlaster = false

  get used(): ReadonlySet<string> { return this.taken }

  load(raw: unknown, ids: Pick<ReadonlySet<string>, 'has' | 'size'>) {
    const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    this.taken.clear()
    if (Array.isArray(value.used)) for (const id of value.used.slice(0, Math.min(16384, ids.size))) {
      if (typeof id === 'string' && ids.has(id)) this.taken.add(id)
    }
    this.usableAt = 0
    this.hasBlaster = value.hasBlaster === true
  }

  save(walletMask: number) {
    return { used: [...this.taken], hasBlaster: this.hasBlaster, walletMask }
  }

  ready(now: number) { return now >= this.usableAt }

  cooldown(now: number, seconds = .65) { this.usableAt = now + seconds }

  take(id: string) {
    if (this.taken.has(id)) return false
    this.taken.add(id)
    return true
  }
}
