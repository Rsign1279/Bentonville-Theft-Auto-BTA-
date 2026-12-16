import type {CargoTransfer} from './regionalFleet'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type GearKind = 'tagger' | 'pulse' | 'medkit' | 'repair'
export type ToolKind = 'tagger' | 'pulse'
export type SupplyKind = 'medkit' | 'repair'

export interface GearDef {
  name: string
  short: string
  blurb: string
  cue: string
  color: number
  ink: string
  max: number
  restore?: number
}

export const gearCatalog: Record<GearKind, GearDef> = {
  tagger: {
    name: 'Paint Tagger',
    short: 'Tagger',
    blurb: 'A chalk-paint marker for the practice boards. Harmless arcade prop.',
    cue: 'Marks painted practice boards',
    color: 0xff8f70,
    ink: '#ff8f70',
    max: 4,
  },
  pulse: {
    name: 'Signal Pulse',
    short: 'Pulse',
    blurb: 'A hand radio that pings nearby painted boards. Practice range only.',
    cue: 'Pings painted practice boards',
    color: 0x80e3ac,
    ink: '#80e3ac',
    max: 3,
  },
  medkit: {
    name: 'Trail First-Aid Pouch',
    short: 'First aid',
    blurb: 'A trail pouch for scrapes and long walks home.',
    cue: 'Restores 40 health',
    color: 0xffe6bf,
    ink: '#ffe6bf',
    max: 2,
    restore: 40,
  },
  repair: {
    name: 'Pocket Repair Kit',
    short: 'Repair kit',
    blurb: 'A small toolkit for a dented fender or a tired hinge.',
    cue: 'Repairs 45 vehicle damage',
    color: 0xffbc6d,
    ink: '#ffbc6d',
    max: 2,
    restore: 45,
  },
}

export const gearSaveKey = 'ozark-after-hours.arcade-gear.v1'

export interface LayeredPoint { x: number; z: number }

export const gearSite: LayeredPoint = { x: -78, z: 6 }
export type GearSite = LayeredPoint & { y: number }

export const gearStations: Record<GearKind, LayeredPoint> = {
  tagger: { x: gearSite.x - 6, z: gearSite.z + 5 },
  pulse: { x: gearSite.x + 6, z: gearSite.z + 5 },
  medkit: { x: gearSite.x - 3, z: gearSite.z + 7 },
  repair: { x: gearSite.x + 3, z: gearSite.z + 7 },
}

export const practiceStation: LayeredPoint = { x: gearSite.x, z: gearSite.z + 2 }
export const practiceTargets: LayeredPoint[] = [
  { x: gearSite.x - 8, z: gearSite.z - 4 },
  { x: gearSite.x - 4, z: gearSite.z - 5 },
  { x: gearSite.x, z: gearSite.z - 5 },
  { x: gearSite.x + 4, z: gearSite.z - 5 },
  { x: gearSite.x + 8, z: gearSite.z - 4 },
]

export interface ArcadeGearOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  site?: GearSite
  saveKey?: string
  health?: () => number
  heal?: (amount: number) => void
  vehicleDamage?: () => number
  repair?: (amount: number) => void
  cash?: (delta: number) => void
  toast?: (text: string) => void
  result?: (title: string, body: string, success: boolean) => void
}

export interface GearSaveData {
  version: 1
  counts: Partial<Record<GearKind, number>>
  cleared: boolean
  best: number
  transfer?: CargoTransfer
}

export interface GearCounts { tagger: number; pulse: number; medkit: number; repair: number }

export interface GearEntry {
  kind: GearKind
  name: string
  short: string
  count: number
  max: number
  cue: string
  tool: boolean
}

export interface GearSnapshot {
  counts: GearCounts
  inventory: GearEntry[]
  tool: ToolKind | null
  practice: { active: boolean; left: number; tagged: number; total: number; best: number; cleared: boolean }
}

export type GearInteractionKind = 'pickup' | 'start' | 'tag' | 'pulse' | 'leave' | 'finish' | 'idle'

export interface GearInteraction {
  kind: GearInteractionKind
  text: string
  item?: GearKind
  scored?: number
}

const EMPTY_COUNTS: GearCounts = { tagger: 0, pulse: 0, medkit: 0, repair: 0 }
const KINDS = Object.keys(gearCatalog) as GearKind[]
const TOOLS: ToolKind[] = ['tagger', 'pulse']
const SUPPLIES: SupplyKind[] = ['medkit', 'repair']
const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const clampInt = (n: unknown, lo: number, hi: number) => (valid(n) ? Math.max(lo, Math.min(hi, Math.trunc(n))) : lo)
const near = (a: LayeredPoint, b: LayeredPoint, r: number) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r
const pick = <T,>(list: T[], f: (v: T) => number) => list.reduce((best, v) => (f(v) < f(best) ? v : best), list[0])

function sanitizeCargoTransfer(value: unknown): CargoTransfer | null {
  const raw = value as Partial<CargoTransfer> | null
  if (!raw || typeof raw !== 'object' || typeof raw.kind !== 'string' || !Object.hasOwn(gearCatalog, raw.kind) ||
      typeof raw.seq !== 'number' || !Number.isSafeInteger(raw.seq) || raw.seq < 1) return null
  return { seq: raw.seq, kind: raw.kind as GearKind, toTrunk: raw.toTrunk === true }
}

export function sanitizeGearSave(raw: unknown): GearSaveData {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const counts: Partial<Record<GearKind, number>> = {}
  const rawCounts = source.counts && typeof source.counts === 'object' ? source.counts as Record<string, unknown> : {}
  for (const kind of KINDS) counts[kind] = clampInt(rawCounts[kind], 0, gearCatalog[kind].max)
  return {
    version: 1,
    counts,
    cleared: source.cleared === true,
    best: clampInt(source.best, 0, practiceTargets.length),
    ...(sanitizeCargoTransfer(source.transfer) ? { transfer: sanitizeCargoTransfer(source.transfer)! } : {}),
  }
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1)
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16)
const sphereGeo = new THREE.SphereGeometry(1, 14, 10)
const torusGeo = new THREE.TorusGeometry(1, 0.14, 8, 24)
const discGeo = new THREE.CylinderGeometry(1, 1, 0.06, 28)

function shade(color: number, emissive = 0x000000) {
  return new THREE.MeshLambertMaterial({ color, emissive })
}

type PaintedPart = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>

function paintedParts(group: THREE.Group, dynamicFace?: THREE.MeshLambertMaterial) {
  return group.children.filter((part): part is PaintedPart =>
    part instanceof THREE.Mesh && part.material instanceof THREE.MeshLambertMaterial && part.material !== dynamicFace
  )
}

const paintedBatchMaterial = new THREE.MeshLambertMaterial({ vertexColors: true })
paintedBatchMaterial.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute vec3 partEmissive; varying vec3 vPartEmissive;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvPartEmissive = partEmissive;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\nvarying vec3 vPartEmissive;')
    .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vPartEmissive;')
}

/** Bake the painted solids into one Lambert draw and one matching shadow draw. */
function batchPaintedParts(group: THREE.Group, parts: PaintedPart[], name: string) {
  group.updateWorldMatrix(true, true)
  const local = group.matrixWorld.clone().invert()
  const transform = new THREE.Matrix4()
  const color = new THREE.Color()
  const geometries = parts.map(part => {
    const geometry = part.geometry.clone().applyMatrix4(transform.multiplyMatrices(local, part.matrixWorld))
    geometry.deleteAttribute('uv')
    const count = geometry.getAttribute('position').count
    const diffuse = new Float32Array(count * 3), emissive = new Float32Array(count * 3)
    color.copy(part.material.emissive).multiplyScalar(part.material.emissiveIntensity)
    for (let i = 0; i < count; i++) {
      part.material.color.toArray(diffuse, i * 3)
      color.toArray(emissive, i * 3)
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(diffuse, 3))
    geometry.setAttribute('partEmissive', new THREE.BufferAttribute(emissive, 3))
    return geometry
  })
  const batch = new THREE.Mesh(mergeGeometries(geometries), paintedBatchMaterial)
  batch.name = name
  batch.castShadow = true
  batch.receiveShadow = parts[0].receiveShadow
  batch.matrixAutoUpdate = false
  for (const part of parts) part.removeFromParent()
  for (const geometry of geometries) geometry.dispose()
  group.add(batch)
}

function part(parent: THREE.Group, geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const mesh = new THREE.Mesh(geo, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  parent.add(mesh)
  return mesh
}

export function createGearModel(kind: GearKind): THREE.Group {
  const group = new THREE.Group()
  if (kind === 'tagger') {
    const body = shade(0xffe6bf), cap = shade(0xff8f70, 0x2a0d08), paint = shade(0x80e3ac, 0x0d2b20)
    part(group, boxGeo, body, 0, 0.22, 0, 0.2, 0.5, 0.24)
    part(group, cylGeo, cap, 0, 0.51, 0, 0.12, 0.1, 0.12)
    part(group, cylGeo, shade(0x173e39), 0.03, 0.59, 0.01, 0.035, 0.12, 0.035)
    part(group, cylGeo, paint, 0, 0.1, 0.16, 0.075, 0.2, 0.075)
    part(group, boxGeo, shade(0x173e39), 0, 0.28, 0.13, 0.12, 0.05, 0.05)
    const grip = part(group, torusGeo, shade(0x173e39), 0, 0.06, -0.01, 0.11, 0.11, 0.11)
    grip.rotation.y = Math.PI / 2
    group.userData.kind = kind
  } else if (kind === 'pulse') {
    const shell = shade(0x173e39), screen = shade(0x80e3ac, 0x17452e), trim = shade(0xffe6bf)
    part(group, boxGeo, shell, 0, 0.24, 0, 0.22, 0.36, 0.16)
    part(group, boxGeo, screen, 0, 0.3, 0.09, 0.14, 0.12, 0.01)
    part(group, cylGeo, trim, 0, 0.46, 0, 0.02, 0.34, 0.02)
    part(group, sphereGeo, shade(0xff8f70, 0x2a0d08), 0, 0.64, 0, 0.045, 0.045, 0.045)
    part(group, cylGeo, trim, 0.13, 0.24, 0, 0.035, 0.1, 0.035)
    const ring = part(group, torusGeo, shade(0x80e3ac, 0x17452e), 0, 0.06, 0, 0.2, 0.2, 0.2)
    ring.rotation.x = Math.PI / 2
    group.userData.kind = kind
  } else if (kind === 'medkit') {
    const bag = shade(0xffe6bf), cross = shade(0x2b8a74, 0x0c2b24), handle = shade(0x173e39)
    part(group, boxGeo, bag, 0, 0.2, 0, 0.62, 0.36, 0.42)
    part(group, boxGeo, cross, 0, 0.2, 0.215, 0.28, 0.08, 0.012)
    part(group, boxGeo, cross, 0, 0.2, 0.217, 0.08, 0.28, 0.012)
    part(group, boxGeo, handle, 0, 0.43, 0, 0.28, 0.05, 0.05)
    part(group, boxGeo, shade(0xffbc6d), 0, 0.06, -0.08, 0.58, 0.03, 0.2)
    group.userData.kind = kind
  } else {
    const caseMat = shade(0xffbc6d), tray = shade(0x173e39), metal = shade(0xd7e4dd)
    part(group, boxGeo, caseMat, 0, 0.16, 0, 0.66, 0.28, 0.4)
    part(group, boxGeo, tray, 0, 0.32, 0, 0.5, 0.04, 0.26)
    part(group, boxGeo, metal, -0.08, 0.36, 0, 0.06, 0.04, 0.18)
    part(group, boxGeo, metal, 0.18, 0.36, 0, 0.05, 0.12, 0.05)
    part(group, torusGeo, metal, 0.18, 0.42, 0, 0.09, 0.09, 0.09)
    part(group, boxGeo, shade(0x173e39), 0, 0.16, 0.21, 0.7, 0.05, 0.02)
    group.userData.kind = kind
  }
  group.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true } })
  return group
}

export function createPracticeBoard(index: number): THREE.Group {
  const group = new THREE.Group()
  const frame = shade(0x173e39), cream = shade(0xffe6bf), coral = shade(0xff8f70, 0x3a150d), mint = shade(0x80e3ac, 0x12382a)
  const board = shade(0xffe6bf)
  part(group, boxGeo, frame, -0.38, 0.74, 0, 0.06, 1.48, 0.06).rotation.z = 0.16
  part(group, boxGeo, frame, 0.38, 0.74, 0, 0.06, 1.48, 0.06).rotation.z = -0.16
  part(group, boxGeo, frame, 0, 1.24, -0.02, 0.9, 0.06, 0.06)
  const face = new THREE.Mesh(discGeo, board)
  face.rotation.x = Math.PI / 2
  face.position.set(0, 1.34, 0.04)
  face.scale.setScalar(0.62)
  group.add(face)
  const ringA = new THREE.Mesh(discGeo, cream)
  ringA.rotation.x = Math.PI / 2
  ringA.position.set(0, 1.34, 0.08)
  ringA.scale.setScalar(0.48)
  group.add(ringA)
  const ringB = new THREE.Mesh(discGeo, index % 2 ? coral : mint)
  ringB.rotation.x = Math.PI / 2
  ringB.position.set(0, 1.34, 0.1)
  ringB.scale.setScalar(0.32)
  group.add(ringB)
  const bull = new THREE.Mesh(discGeo, shade(0x173e39))
  bull.rotation.x = Math.PI / 2
  bull.position.set(0, 1.34, 0.12)
  bull.scale.setScalar(0.14)
  group.add(bull)
  const splat = new THREE.Group()
  const ink = index % 2 ? 0x80e3ac : 0xff8f70
  for (let i = 0; i < 4; i++) {
    const dot = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: ink, toneMapped: false }))
    dot.position.set((i - 1.5) * 0.12, 1.34 + ((i % 2) - 0.5) * 0.1, 0.14)
    dot.scale.set(0.1, 0.1, 0.02)
    splat.add(dot)
  }
  splat.visible = false
  group.add(splat)
  const pennant = part(group, boxGeo, index % 2 ? shade(0x80e3ac) : shade(0xff8f70), 0.58, 1.76, 0, 0.03, 0.36, 0.03)
  pennant.rotation.z = index % 2 ? 0.1 : -0.1
  group.userData.board = board
  group.userData.splat = splat
  group.userData.index = index
  group.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = true })
  return group
}

function labelPanel(overline: string, title: string, ink: string, accent: number): THREE.Material {
  if (typeof document === 'undefined') return new THREE.MeshBasicMaterial({ color: accent, toneMapped: false })
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 168
  const g = canvas.getContext('2d')!
  g.fillStyle = '#173e39'; g.fillRect(0, 0, 512, 168)
  g.fillStyle = ink; g.fillRect(0, 0, 16, 168)
  g.fillStyle = ink; g.font = '700 22px system-ui, sans-serif'; g.fillText(overline, 38, 52)
  g.fillStyle = '#f7f4e8'; g.font = '700 35px system-ui, sans-serif'; g.fillText(title, 38, 102)
  g.fillStyle = '#b9cfc4'; g.font = '400 17px system-ui, sans-serif'; g.fillText('PRACTICE PROP · NOT A REAL TOOL', 38, 138)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
}

function panel(overline: string, title: string, ink: string, accent: number, w: number, h: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), labelPanel(overline, title, ink, accent))
  mesh.material.side = THREE.DoubleSide
  return mesh
}

function cueSprite(text: string, ink: string, accent: number): THREE.Sprite | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 128
  const g = canvas.getContext('2d')!
  g.fillStyle = 'rgba(23,62,57,0.92)'; g.fillRect(0, 0, 512, 128)
  g.fillStyle = ink; g.fillRect(0, 0, 12, 128)
  g.fillStyle = '#f7f4e8'; g.font = '700 28px system-ui, sans-serif'; g.fillText(text, 34, 62)
  g.fillStyle = ink; g.font = '600 18px system-ui, sans-serif'; g.fillText('ARCADE GEAR', 34, 98)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }))
  sprite.scale.set(2.6, 0.65, 1)
  sprite.position.y = 2.16
  return sprite
}

function pickupVisual(kind: GearKind) {
  const def = gearCatalog[kind]
  const group = new THREE.Group()
  part(group, cylGeo, shade(0x173e39), 0, 0.08, 0, 0.62, 0.16, 0.62)
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.92, 32), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.62, toneMapped: false }))
  halo.rotation.x = -Math.PI / 2
  halo.position.y = 0.05
  group.add(halo)
  const icon = createGearModel(kind)
  batchPaintedParts(icon, paintedParts(icon), 'Arcade gear / pickup')
  icon.scale.setScalar(1.15)
  icon.position.y = 1.02
  group.add(icon)
  const label = cueSprite(def.name.toUpperCase(), def.ink, def.color)
  if (label) group.add(label)
  return { group, icon, halo }
}

function buildKiosk() {
  const group = new THREE.Group()
  const post = shade(0x173e39), trim = shade(0xffbc6d)
  part(group, boxGeo, post, -0.72, 1.15, 0, 0.08, 2.3, 0.08)
  part(group, boxGeo, post, 0.72, 1.15, 0, 0.08, 2.3, 0.08)
  const sign = panel('PRACTICE CIRCUIT', 'Fresh Paint', '#ff8f70', 0xff8f70, 2.4, 0.8)
  sign.position.set(0, 2.02, 0.04)
  group.add(sign)
  part(group, boxGeo, trim, 0, 0.68, 0, 0.95, 0.16, 0.58)
  part(group, boxGeo, post, 0, 0.38, 0, 0.72, 0.52, 0.42)
  part(group, boxGeo, shade(0xffe6bf), 0.17, 0.8, 0.08, 0.24, 0.04, 0.15)
  part(group, boxGeo, shade(0x80e3ac), -0.2, 0.8, 0.04, 0.2, 0.03, 0.13)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 40), new THREE.MeshBasicMaterial({ color: 0x80e3ac, transparent: true, opacity: 0.45, toneMapped: false }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.06
  group.add(ring)
  group.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true } })
  batchPaintedParts(group, paintedParts(group), 'Arcade gear / kiosk')
  return group
}

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    const store = globalThis.localStorage
    const probe = '__arcade_gear_probe__'
    store.setItem(probe, '1'); store.removeItem(probe)
    return store
  } catch { return null }
}

export class ArcadeGear {
  readonly root = new THREE.Group()
  readonly site: GearSite
  private api: ArcadeGearOptions
  private storage: Pick<Storage, 'getItem' | 'setItem'> | null
  private counts: GearCounts = { ...EMPTY_COUNTS }
  private stowed: GearCounts = { ...EMPTY_COUNTS }
  private journal: CargoTransfer | null = null
  private cleared = false
  private best = 0
  private selected: ToolKind = 'tagger'
  private actor: LayeredPoint = { x: 0, z: 0 }
  private time = 0
  private pickups = new Map<GearKind, { group: THREE.Group; icon: THREE.Group; halo: THREE.Mesh; baseY: number; phase: number }>()
  private boards: { group: THREE.Group; board: THREE.MeshLambertMaterial; splat: THREE.Group; point: LayeredPoint }[] = []
  private kiosk: THREE.Group | null = null
  private session: { left: number; tagged: Set<number>; total: number; reward: number } | null = null
  private cueTick = -1

  constructor(scene: THREE.Scene | null, options: ArcadeGearOptions = {}) {
    this.api = options
    this.site = options.site ?? {...gearSite, y: 0}
    this.root.position.set(this.site.x - gearSite.x, this.site.y, this.site.z - gearSite.z)
    this.storage = options.storage === undefined ? memoryStorage() : options.storage
    this.load()
    this.root.name = 'arcade-gear'
    if (!scene) return
    scene.add(this.root)
    for (const kind of KINDS) {
      const visual = pickupVisual(kind)
      visual.group.position.set(gearStations[kind].x, 0, gearStations[kind].z)
      this.root.add(visual.group)
      this.pickups.set(kind, { ...visual, baseY: 0, phase: KINDS.indexOf(kind) * 1.7 })
    }
    this.kiosk = buildKiosk()
    this.kiosk.position.set(practiceStation.x, 0, practiceStation.z)
    this.root.add(this.kiosk)
    const trim: PaintedPart[] = []
    for (let i = 0; i < practiceTargets.length; i++) {
      const group = createPracticeBoard(i)
      const p = practiceTargets[i]
      group.position.set(p.x, 0, p.z)
      group.rotation.y = Math.atan2(practiceStation.x - p.x, practiceStation.z - p.z)
      this.root.add(group)
      const board = group.userData.board as THREE.MeshLambertMaterial
      trim.push(...paintedParts(group, board))
      this.boards.push({ group, board, splat: group.userData.splat as THREE.Group, point: p })
    }
    batchPaintedParts(this.root, trim, 'Arcade gear / practice board supports and rings')
    this.syncPickups()
    this.paintBoards()
  }

  get countsView(): GearCounts { return { ...this.counts } }
  get practiceActive() { return this.session !== null }

  setStowedSupplies(counts: GearCounts) {
    this.stowed = { ...counts }
    this.syncPickups()
  }

  get cargoJournal() { return this.journal && { ...this.journal } }

  /** Roll the pocket forward to a transfer the fleet record already holds. */
  healCargo(entry: CargoTransfer) {
    if ((this.journal?.seq ?? 0) >= entry.seq) return false
    this.counts[entry.kind] = clampInt(this.counts[entry.kind] + (entry.toTrunk ? -1 : 1), 0, gearCatalog[entry.kind].max)
    this.journal = { ...entry }
    this.save()
    this.syncPickups()
    return true
  }

  movePocket(kind: GearKind, amount: -1 | 1, entry?: CargoTransfer) {
    const next = this.counts[kind] + amount
    if (next < 0 || next > gearCatalog[kind].max) return false
    this.counts[kind] = next
    if (entry) this.journal = { ...entry }
    this.save()
    this.syncPickups()
    return true
  }

  private load() {
    if (!this.storage) return
    try {
      const raw = this.storage.getItem(this.api.saveKey ?? gearSaveKey)
      if (!raw) return
      const save = sanitizeGearSave(JSON.parse(raw))
      this.counts = save.counts as GearCounts
      this.cleared = save.cleared
      this.best = save.best
      this.journal = save.transfer ?? null
    } catch { this.counts = { ...EMPTY_COUNTS }; this.cleared = false; this.best = 0; this.journal = null }
  }

  private save() {
    if (!this.storage) return
    const data: GearSaveData = { version: 1, counts: { ...this.counts }, cleared: this.cleared, best: this.best,
      ...(this.journal ? { transfer: { ...this.journal } } : {}) }
    try { this.storage.setItem(this.api.saveKey ?? gearSaveKey, JSON.stringify(data)) } catch { /* storage can be full or blocked */ }
  }

  private syncPickups() {
    for (const [kind, visual] of this.pickups) visual.group.visible = this.counts[kind] + this.stowed[kind] <= 0
  }

  private paintBoards() {
    const active = !!this.session
    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i]
      const tagged = !!this.session?.tagged.has(i)
      b.splat.visible = tagged
      b.board.color.setHex(tagged ? 0xffc9a8 : 0xffe6bf)
      b.board.emissive.setHex(tagged ? 0x61321f : active ? 0x213a30 : 0x141d18)
    }
  }

  private nearestPickup(radius: number): GearKind | null {
    const available = KINDS.filter(kind => this.counts[kind] + this.stowed[kind] <= 0)
    if (!available.length) return null
    const scored = available.map(kind => ({ kind, d: (this.actor.x - gearStations[kind].x) ** 2 + (this.actor.z - gearStations[kind].z) ** 2 }))
    const found = pick(scored, v => v.d)
    return found.d <= radius * radius ? found.kind : null
  }

  private nearestBoard(radius: number): number {
    const scored = practiceTargets.map((point, i) => ({ i, d: (this.actor.x - point.x) ** 2 + (this.actor.z - point.z) ** 2 }))
    const found = pick(scored, v => v.d)
    return found.d <= radius * radius ? found.i : -1
  }

  private toolWithCharges(): ToolKind | null {
    if (this.counts[this.selected] > 0) return this.selected
    return TOOLS.find(kind => this.counts[kind] > 0) ?? null
  }

  private boardsWithin(radius: number, tagged: boolean): number[] {
    return practiceTargets
      .map((point, i) => ({ i, d: (this.actor.x - point.x) ** 2 + (this.actor.z - point.z) ** 2 }))
      .filter(({ d, i }) => d <= radius * radius && !!this.session?.tagged.has(i) === tagged)
      .sort((a, b) => a.d - b.d)
      .map(({ i }) => i)
  }

  private markBoard(index: number, tool: ToolKind) {
    if (!this.session || this.session.tagged.has(index)) return false
    this.session.tagged.add(index)
    this.session.reward += tool === 'pulse' ? 20 : 15
    this.paintBoards()
    return true
  }

  private finishPractice(completed: boolean) {
    if (!this.session) return
    const scored = this.session.tagged.size
    const total = this.session.total
    const reward = completed ? this.session.reward + 45 : 0
    const first = completed && !this.cleared
    this.best = Math.max(this.best, scored)
    if (completed) this.cleared = true
    if (reward > 0) this.api.cash?.(reward)
    if (first) {
      this.counts.repair = Math.min(gearCatalog.repair.max, this.counts.repair + 1)
      this.syncPickups()
    }
    const title = completed ? 'Fresh Paint cleared' : 'Practice ended'
    const body = completed
      ? `All five boards tagged. +${reward} practice credit${first ? ' and a pocket repair kit.' : '.'}`
      : `${scored}/${total} boards tagged. No payout without a full clear.`
    this.session = null
    this.paintBoards()
    this.save()
    this.api.result?.(title, body, completed)
    this.api.toast?.(completed ? `Fresh Paint · +${reward}` : `Practice over · ${scored}/${total} · no payout`)
  }

  abandonPractice(): GearInteraction {
    if (!this.session) return { kind: 'idle', text: '' }
    const scored = this.session.tagged.size
    this.best = Math.max(this.best, scored)
    this.session = null
    this.paintBoards()
    this.save()
    this.api.toast?.(`Fresh Paint left · ${scored}/${practiceTargets.length} · no payout`)
    return { kind: 'leave', text: 'Left Fresh Paint without payout', scored }
  }

  resetForNewGame() {
    this.counts = { ...EMPTY_COUNTS }
    this.journal = null
    this.cleared = false
    this.best = 0
    this.selected = 'tagger'
    this.session = null
    this.syncPickups()
    this.paintBoards()
    this.save()
  }

  startPractice(): GearInteraction {
    if (this.session) return { kind: 'idle', text: 'Fresh Paint is already running' }
    if (!this.toolWithCharges()) {
      this.api.toast?.('Find a paint tagger or signal pulse first')
      return { kind: 'idle', text: 'Find a paint tagger or signal pulse first' }
    }
    this.session = { left: 45, tagged: new Set(), total: practiceTargets.length, reward: 0 }
    this.paintBoards()
    this.api.toast?.('Fresh Paint · tag all five boards')
    return { kind: 'start', text: 'Fresh Paint · tag all five boards' }
  }

  leavePractice(): GearInteraction {
    return this.abandonPractice()
  }

  usePulse(): GearInteraction {
    if (!this.session) return { kind: 'idle', text: 'The signal pulse only works at the practice circuit' }
    if (this.counts.pulse <= 0) return { kind: 'idle', text: 'No signal pulse charges' }
    const targets = this.boardsWithin(10, false).slice(0, 2)
    if (!targets.length) return { kind: 'idle', text: 'No fresh boards in range' }
    this.counts.pulse -= 1
    for (const i of targets) this.markBoard(i, 'pulse')
    this.api.toast?.(`Signal pulse · ${targets.length} board${targets.length === 1 ? '' : 's'} pinged`)
    if (this.session.tagged.size === this.session.total) this.finishPractice(true)
    this.save()
    return { kind: 'pulse', text: `Pinged ${targets.length} board${targets.length === 1 ? '' : 's'}`, scored: targets.length }
  }

  private useToolAt(index: number): GearInteraction {
    if (!this.session) return { kind: 'idle', text: '' }
    if (this.session.tagged.has(index)) return { kind: 'idle', text: 'That board is already tagged' }
    const tool = this.toolWithCharges()
    if (!tool) {
      this.api.toast?.('Out of prop charges · find a refill')
      return { kind: 'idle', text: 'Out of prop charges' }
    }
    this.counts[tool] -= 1
    this.markBoard(index, tool)
    this.syncPickups()
    const left = this.session.total - this.session.tagged.size
    this.api.toast?.(`${tool === 'tagger' ? 'Tagged' : 'Pinged'} board · ${left} left`)
    if (left === 0) this.finishPractice(true)
    else this.save()
    return { kind: 'tag', text: `${gearCatalog[tool].name} · ${left} left`, item: tool, scored: 1 }
  }

  private setActor(actor: LayeredPoint | undefined) {
    if (actor) this.actor = this.api.site
      ? {x:actor.x - this.root.position.x,z:actor.z - this.root.position.z}
      : actor
  }

  interact(actor?: LayeredPoint): GearInteraction {
    this.setActor(actor)
    if (this.session) {
      const board = this.nearestBoard(2.5)
      if (board >= 0) return this.useToolAt(board)
      if (near(this.actor, practiceStation, 3)) return this.leavePractice()
      return { kind: 'idle', text: 'Stand by a painted board to tag it' }
    }
    const pickup = this.nearestPickup(2.3)
    if (pickup) {
      const def = gearCatalog[pickup]
      this.counts[pickup] = def.max
      this.syncPickups()
      this.save()
      this.api.toast?.(`${def.name} · ${def.cue}`)
      return { kind: 'pickup', text: `${def.name} acquired`, item: pickup }
    }
    if (near(this.actor, practiceStation, 3)) return this.startPractice()
    return { kind: 'idle', text: '' }
  }

  useSupply(kind: SupplyKind): boolean {
    if (!SUPPLIES.includes(kind) || this.counts[kind] <= 0) return false
    const def = gearCatalog[kind]
    if (kind === 'medkit') {
      if ((this.api.health?.() ?? 0) >= 99.5) {
        this.api.toast?.('Health is already full')
        return false
      }
      this.api.heal?.(def.restore ?? 40)
    } else {
      if ((this.api.vehicleDamage?.() ?? 0) <= 0.5) {
        this.api.toast?.('That vehicle needs no repair')
        return false
      }
      this.api.repair?.(def.restore ?? 45)
    }
    this.counts[kind] -= 1
    this.syncPickups()
    this.save()
    this.api.toast?.(`${def.name} used`)
    return true
  }

  get inventory(): GearEntry[] {
    return KINDS.filter(kind => this.counts[kind] > 0).map(kind => ({
      kind,
      name: gearCatalog[kind].name,
      short: gearCatalog[kind].short,
      count: this.counts[kind],
      max: gearCatalog[kind].max,
      cue: gearCatalog[kind].cue,
      tool: kind === 'tagger' || kind === 'pulse',
    }))
  }

  inventoryCue(): string {
    const entries = this.inventory
    return entries.length ? entries.map(e => `${e.short} ${e.count}`).join(' · ') : 'No arcade gear'
  }

  practiceCue(): string {
    if (!this.session) return this.best > 0 ? `Fresh Paint · best ${this.best}/${practiceTargets.length}` : ''
    return `Fresh Paint · ${this.session.tagged.size}/${this.session.total} · ${Math.ceil(this.session.left)}s`
  }

  prompt(actor?: LayeredPoint): string {
    this.setActor(actor)
    if (this.session) {
      if (this.nearestBoard(2.5) >= 0) {
        const tool = this.toolWithCharges()
        return tool ? `F · Tag practice board (${this.counts[tool]} ${gearCatalog[tool].short.toLowerCase()})` : 'F · Out of prop charges'
      }
      if (near(this.actor, practiceStation, 3)) return 'F · Leave Fresh Paint (no payout)'
      return ''
    }
    const pickup = this.nearestPickup(2.3)
    if (pickup) return `F · Take ${gearCatalog[pickup].name.toLowerCase()}`
    if (near(this.actor, practiceStation, 3)) return 'F · Start Fresh Paint circuit'
    return ''
  }

  snapshot(): GearSnapshot {
    return {
      counts: { ...this.counts },
      inventory: this.inventory,
      tool: this.toolWithCharges(),
      practice: {
        active: !!this.session,
        left: this.session?.left ?? 0,
        tagged: this.session?.tagged.size ?? 0,
        total: practiceTargets.length,
        best: this.best,
        cleared: this.cleared,
      },
    }
  }

  update(dt: number, actor?: LayeredPoint) {
    this.setActor(actor)
    this.time += dt
    if (this.session) {
      this.session.left -= dt
      if (this.session.left <= 0) this.finishPractice(this.session.tagged.size === this.session.total)
    }
    for (const [, visual] of this.pickups) {
      if (!visual.group.visible) continue
      visual.icon.rotation.y += dt * 0.85
      visual.icon.position.y = 1.02 + Math.sin(this.time * 2 + visual.phase) * 0.06
      visual.halo.rotation.z += dt * 0.4
    }
    if (this.session) {
      const pulse = 0.16 + Math.sin(this.time * 4.5) * 0.05
      for (let i = 0; i < this.boards.length; i++) {
        const b = this.boards[i]
        if (!this.session.tagged.has(i)) b.board.emissiveIntensity = pulse
      }
    }
    const tick = Math.floor(this.time * 5)
    if (tick !== this.cueTick) { this.cueTick = tick; if (this.session) this.paintBoards() }
  }
}
