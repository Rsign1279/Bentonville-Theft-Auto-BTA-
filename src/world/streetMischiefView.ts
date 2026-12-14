import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {RemasterVehiclePhysics} from '../entities/remasterVehiclePhysics'

export type StreetPropKind = 'bench' | 'bin' | 'blaster' | 'shop' | 'mailbox'

export type StreetProp = Readonly<{
  id: string
  kind: StreetPropKind
  name: string
  x: number
  z: number
  yaw: number
  value?: number
  item?: string
}>

const propsAt = (id: string, x: number, z: number, yaw: number, kind: StreetPropKind, name: string) =>
  ({id, x, z, yaw, kind, name})

const streetClusters: readonly StreetProp[][] = [
  [
    propsAt('west-bench', -703, -413, Math.PI / 2, 'bench', 'Cedar street bench'),
    propsAt('west-bin', -703, -435, Math.PI / 2, 'bin', 'Cedar litter bin'),
    propsAt('west-blaster', -703, -451, Math.PI / 2, 'blaster', 'Prism Wave blaster'),
    propsAt('west-mailbox', -703, -463, Math.PI / 2, 'mailbox', 'Juniper post box'),
    {...propsAt('west-paper-cart', -703, -479, Math.PI / 2, 'shop', 'Thimblefern Paper Cart'),
      item: 'Folded field notebook', value: 4},
  ],
  [
    propsAt('south-bench', 470, 693, 0, 'bench', 'South street bench'),
    propsAt('south-bin', 488, 693, 0, 'bin', 'South litter bin'),
    propsAt('south-mailbox', 499, 693, 0, 'mailbox', 'Clover post box'),
    propsAt('south-blaster', 505, 667, Math.PI, 'blaster', 'Prism Wave blaster'),
  ],
  [
    propsAt('east-bench', 1030, 691.8, 0, 'bench', 'Orchard street bench'),
    propsAt('east-bin', 1044, 691.8, 0, 'bin', 'Orchard litter bin'),
    propsAt('east-blaster', 1056, 691.8, 0, 'blaster', 'Prism Wave blaster'),
    {...propsAt('east-pocket-goods', 1068, 691.8, 0, 'shop', 'Buttonpine Pocket Goods'),
      item: 'Button tin', value: 7},
    propsAt('east-mailbox', 1080, 691.8, 0, 'mailbox', 'Fern post box'),
  ],
]
export const streetProps: readonly StreetProp[] = streetClusters.flat()

export function nearestStreetProp(x: number, z: number, used: ReadonlySet<string>, range = 2.4, props:readonly StreetProp[]=streetProps): StreetProp | null {
  let found: StreetProp | null = null, distance = range * range
  for (const prop of props) {
    if (used.has(prop.id)) continue
    const square = (x - prop.x) ** 2 + (z - prop.z) ** 2
    if (square >= distance) continue
    distance = square
    found = prop
  }
  return found
}

type Part = readonly [size: THREE.Vector3Tuple, center: THREE.Vector3Tuple, color: number, shape?: 'cylinder' | 'sphere']
const timber = 0xad8964
const iron = 0x374a45
const counter = 0x6c584e
const trim = 0xd9ae79
const amber = 0xff864d
const cyan = 0x69f7e2

const bench: Part[] = [
  [[2.12, .095, .50], [0, .50, .02], timber],
  [[2.12, .44, .11], [0, .75, .29], 0x96714f],
  [[.15, .46, .64], [-.79, .23, .02], iron],
  [[.15, .46, .64], [.79, .23, .02], iron],
  [[2.04, .028, .014], [0, .78, .228], 0xc69a6b],
]
const bin: Part[] = [
  [[.58, .78, .58], [0, .39, 0], 0x567e75, 'cylinder'],
  [[.602, .11, .602], [0, .72, 0], iron, 'cylinder'],
  [[.625, .065, .625], [0, .81, 0], 0x81ae98, 'cylinder'],
  [[.24, .024, .11], [0, .849, -.06], 0x293b36],
]
const mailbox: Part[] = [
  [[.16, .85, .16], [0, .425, 0], 0x825e48],
  [[.31, .15, .27], [0, .78, .005], timber],
  [[.44, .29, .63], [0, .985, 0], 0x527974],
  [[.415, .105, .62], [0, 1.16, 0], 0x6a9991],
  [[.392, .265, .035], [0, .996, .321], 0x385854],
  [[.10, .029, .032], [0, 1.066, .344], 0xc8bc9c],
  [[.036, .32, .05], [.24, 1.124, -.12], 0xc55e47],
  [[.043, .081, .14], [.24, 1.263, -.064], 0xe7855f],
]
const blaster: Part[] = [
  [[.38, .17, .32], [-.10, .62, 0], amber, 'sphere'],
  [[.23, .21, .28], [.069, .624, 0], 0x8b5ebf, 'sphere'],
  [[.16, .27, .30], [.18, .64, 0], cyan, 'sphere'],
  [[.13, .13, .37], [-.15, .72, 0], 0xffc46e, 'sphere'],
  [[.16, .16, .16], [.37, .665, 0], 0xa8ffe9, 'sphere'],
]
const shop: Part[] = [
  [[1.72, .81, .80], [0, .405, .02], counter],
  [[1.94, .145, .96], [0, .87, 0], trim],
  [[1.58, .12, .025], [0, .26, -.387], 0xc2886b],
  [[1.58, .08, .025], [0, .64, -.387], 0x899c8a],
  [[.073, 2.04, .073], [-.76, 1.02, .32], iron],
  [[.073, 2.04, .073], [.76, 1.02, .32], iron],
  [[2.02, .15, 1.05], [0, 1.92, .05], 0x667e75],
  [[1.90, .08, .047], [0, 1.84, -.49], 0xe2ae82],
]
const stock: Part[] = [
  [[.29, .056, .22], [-.24, .97, -.17], 0x9c6679],
  [[.19, .024, .16], [-.24, 1.01, -.18], 0xffefd3],
  [[.22, .105, .18], [.18, .985, -.13], 0x86aeab, 'cylinder'],
]

function makeGeometry(parts: readonly Part[]) {
  const sources = parts.map(([size, center, ink, shape]) => {
    const geom = shape === 'sphere' ? new THREE.SphereGeometry(.5, 10, 6)
      : shape === 'cylinder' ? new THREE.CylinderGeometry(.5, .5, 1, 10)
        : new THREE.BoxGeometry(1, 1, 1)
    geom.scale(...size).translate(...center)
    const color = new THREE.Color(ink)
    const count = geom.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geom
  })
  const geometry = mergeGeometries(sources)!
  for (const source of sources) source.dispose()
  return geometry
}

const material = new THREE.MeshLambertMaterial({vertexColors: true})
const viewReach = 44
const boundsDistance = viewReach * viewReach
const viewingAreas = streetClusters.map(cluster => {
  const xs = cluster.map(prop => prop.x), zs = cluster.map(prop => prop.z)
  return [Math.min(...xs) - viewReach, Math.max(...xs) + viewReach,
    Math.min(...zs) - viewReach, Math.max(...zs) + viewReach] as const
})
const settleTime = .36
const emptyUsed: ReadonlySet<string> = new Set<string>()
const tilts = ['bench', 'bin', 'mailbox'] as const
type Tiltable = typeof tilts[number]
type Batch = StreetPropKind | 'stock'
type Collider = ReturnType<RemasterVehiclePhysics['addStreetFixture']>
type Entry = {
  prop: StreetProp
  ground: number
  sign: THREE.Mesh | null
  colliders: {part: Part; collider: Collider}[]
  started: number | null
  tip: number
}

function kioskSign(prop: StreetProp) {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 88
  const brush = canvas.getContext('2d')!
  brush.fillStyle = prop.id === 'west-paper-cart' ? '#22473e' : '#54404c'
  brush.fillRect(0, 0, canvas.width, canvas.height)
  brush.strokeStyle = '#e7c59b'
  brush.lineWidth = 3
  brush.strokeRect(6, 6, canvas.width - 12, canvas.height - 12)
  const space = prop.name.indexOf(' ')
  brush.fillStyle = '#faf0da'
  brush.textAlign = 'center'
  brush.textBaseline = 'middle'
  brush.font = 'bold 27px Georgia, serif'
  brush.fillText(prop.name.slice(0, space).toUpperCase(), 160, 33, 288)
  brush.font = 'bold 18px Arial, sans-serif'
  brush.fillText(prop.name.slice(space + 1).toUpperCase(), 160, 60, 288)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(new THREE.PlaneGeometry(1.81, .498), new THREE.MeshBasicMaterial({map}))
}

const batches: readonly Batch[] = ['bench', 'bin', 'blaster', 'shop', 'stock', 'mailbox']
const geometryByKind = {bench, bin, blaster, shop, stock, mailbox}
const propGeometries = new Map<Batch, THREE.BufferGeometry>()
function propGeometry(kind: Batch) {
  let geometry = propGeometries.get(kind)
  if (!geometry) {
    geometry = makeGeometry(geometryByKind[kind])
    propGeometries.set(kind, geometry)
  }
  return geometry
}

/** Draws only the nearby batches. Stable props require no matrix uploads. */
export class StreetMischiefView {
  readonly root = new THREE.Group()
  private readonly entries: Entry[]
  private readonly meshes: Record<Batch, THREE.InstancedMesh>
  private readonly position = new THREE.Vector3()
  private readonly partCenter = new THREE.Vector3()
  private readonly rotation = new THREE.Quaternion()
  private readonly spin = new THREE.Quaternion()
  private readonly tilt = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly east = new THREE.Vector3(1, 0, 0)
  private readonly matrix = new THREE.Matrix4()
  private readonly unit = new THREE.Vector3(1, 1, 1)
  private readonly pulse = new THREE.Mesh(new THREE.TorusGeometry(.15, .04, 5, 16),
    new THREE.MeshBasicMaterial({color: cyan, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}))
  private readonly pulseStart = new THREE.Vector3()
  private readonly pulseEnd = new THREE.Vector3()
  private pulseAt = -Infinity
  private colliderWorld: RemasterVehiclePhysics | null = null
  private shown = 0
  private usedBits = 0
  private hasAnimation = false
  private readonly viewingAreas:readonly (readonly [number,number,number,number])[]

  constructor(private readonly scene: THREE.Scene, private readonly groundAt: (x: number, z: number) => number, props:readonly StreetProp[]=streetProps) {
    this.viewingAreas=props===streetProps?viewingAreas:props.map(({x,z})=>[x-viewReach,x+viewReach,z-viewReach,z+viewReach]);
    this.root.name = 'Side-street furniture and carts'
    this.root.visible = false
    this.root.updateMatrix()
    this.root.matrixAutoUpdate = false
    const sceneMesh = (kind: Batch) => {
      const count = props.filter(prop => prop.kind === (kind === 'stock' ? 'shop' : kind)).length
      const mesh = new THREE.InstancedMesh(propGeometry(kind), material, count)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.updateMatrix()
      mesh.matrixAutoUpdate = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.root.add(mesh)
      return mesh
    }
    this.meshes = {bench: sceneMesh('bench'), bin: sceneMesh('bin'), blaster: sceneMesh('blaster'),
      shop: sceneMesh('shop'), stock: sceneMesh('stock'), mailbox: sceneMesh('mailbox')}
    this.entries = props.map(prop => {
      const ground = groundAt(prop.x, prop.z)
      const sign = prop.kind === 'shop' ? kioskSign(prop) : null
      if (sign) {
        this.setPose(prop, ground, 0)
        sign.position.set(0, 1.63, -.495).applyQuaternion(this.rotation).add(this.position)
        sign.rotation.y = prop.yaw + Math.PI
        sign.updateMatrix()
        sign.matrixAutoUpdate = false
        sign.visible = false
        this.root.add(sign)
      }
      return {prop, ground, sign, colliders: [], started: null, tip: 0}
    })
    this.pulse.name = 'Prism Wave'
    this.pulse.visible = false
    this.pulse.updateMatrix()
    this.pulse.matrixAutoUpdate = false
    scene.add(this.pulse)
  }

  attachCollisions(physics: RemasterVehiclePhysics, refresh = true) {
    if (this.colliderWorld) return
    this.colliderWorld = physics
    for (const entry of this.entries) {
      const {prop, ground} = entry
      if (prop.kind === 'blaster') continue
      this.setPose(prop, ground, entry.tip)
      const parts = geometryByKind[prop.kind]
      const blockers = prop.kind === 'bench' ? parts.slice(0, 4)
        : prop.kind === 'bin' ? parts.slice(0, 1)
          : prop.kind === 'mailbox' ? parts.slice(0, 5)
            : [parts[0], parts[1], parts[4], parts[5], parts[6]]
      for (const part of blockers) {
        const [size, center, , shape] = part
        const [x, y, z] = size
        this.partCenter.set(...center).applyQuaternion(this.rotation).add(this.position)
        const collider = physics.addStreetFixture({x, y, z}, this.partCenter, this.rotation, shape === 'cylinder')
        entry.colliders.push({part, collider})
      }
    }
    if (refresh) physics.refreshStreetFixtures()
  }

  dispose(refresh = true) {
    const physics = this.colliderWorld
    for (const entry of this.entries) {
      for (const {collider} of entry.colliders) physics?.removeStreetFixture(collider)
      entry.colliders.length = 0
      const sign = entry.sign
      if (sign && sign.material instanceof THREE.MeshBasicMaterial) {
        sign.material.map?.dispose()
        sign.material.dispose()
        sign.geometry.dispose()
      }
    }
    if (refresh) physics?.refreshStreetFixtures()
    this.colliderWorld = null
    this.root.removeFromParent()
    for (const mesh of Object.values(this.meshes)) mesh.dispose()
    this.pulse.removeFromParent()
    this.pulse.geometry.dispose()
    this.pulse.material.dispose()
  }

  reset(used: ReadonlySet<string> = emptyUsed) {
    this.hasAnimation = false
    this.pulseAt = -Infinity
    this.pulse.visible = false
    let changed = false
    for (const entry of this.entries) {
      entry.started = null
      if (this.canTip(entry.prop.kind)) changed = this.setTip(entry, Number(used.has(entry.prop.id))) || changed
    }
    if (changed) this.colliderWorld?.refreshStreetFixtures()
    this.shown = -1
  }

  topple(id: string, nowSeconds: number) {
    const entry = this.entries.find(item => item.prop.id === id)
    if (!entry || !this.canTip(entry.prop.kind) || entry.tip || entry.started !== null) return
    entry.started = nowSeconds
    this.hasAnimation = true
  }

  /** Searches only after a contact, using the caller's actual impact-footprint check. */
  hitFurniture(x: number, z: number, canHit: (prop: StreetProp) => boolean): StreetProp | null {
    let nearest: StreetProp | null = null, best = 3.75 ** 2
    for (const {prop, started, tip} of this.entries) {
      if (started !== null || tip || !this.canTip(prop.kind)) continue
      const square = (prop.x - x) ** 2 + (prop.z - z) ** 2
      if (square >= best || !canHit(prop)) continue
      nearest = prop
      best = square
    }
    return nearest
  }

  emitPulse(from: {x: number; z: number; yaw: number}, target: {x: number; z: number} | undefined, nowSeconds: number) {
    const dx = Math.sin(from.yaw), dz = Math.cos(from.yaw)
    this.pulseStart.set(from.x + dx * .53, this.groundAt(from.x, from.z) + 1.13, from.z + dz * .53)
    const x = target?.x ?? from.x + dx * 13
    const z = target?.z ?? from.z + dz * 13
    this.pulseEnd.set(x, this.groundAt(x, z) + .98, z)
    this.pulse.rotation.y = Math.atan2(x - this.pulseStart.x, z - this.pulseStart.z)
    this.pulseAt = nowSeconds
  }

  update(camera: {position: {x: number; z: number}}, outdoor: boolean, used: ReadonlySet<string>, nowSeconds: number) {
    if (this.pulseAt !== -Infinity) this.updatePulse(outdoor, nowSeconds)
    let changed = false
    if (this.hasAnimation) {
      this.hasAnimation = false
      for (const entry of this.entries) {
        if (entry.started === null) continue
        const ratio = THREE.MathUtils.clamp((nowSeconds - entry.started) / settleTime, 0, 1)
        if (ratio < 1) {
          this.hasAnimation = true
          changed = this.setTip(entry, ratio * ratio * (3 - 2 * ratio)) || changed
        } else {
          entry.started = null
          changed = this.setTip(entry, Number(used.has(entry.prop.id))) || changed
        }
      }
      if (changed) {
        this.colliderWorld?.refreshStreetFixtures()
        this.shown = -1
      }
    }

    const {x, z} = camera.position
    let nearby = false
    if (outdoor) for (const [minX, maxX, minZ, maxZ] of this.viewingAreas) {
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        nearby = true
        break
      }
    }
    if (!nearby) {
      this.showProps(false)
      return
    }
    let shown = 0, usedBits = 0, animating = false
    for (const [i, {prop, started}] of this.entries.entries()) {
      if ((x - prop.x) ** 2 + (z - prop.z) ** 2 > boundsDistance) continue
      if (used.has(prop.id)) {
        if (prop.kind === 'blaster') continue
        usedBits |= 1 << i
      }
      animating ||= started !== null
      shown |= 1 << i
    }
    this.showProps(shown !== 0)
    if (!shown || (shown === this.shown && usedBits === this.usedBits && !animating)) return
    this.shown = shown
    this.usedBits = usedBits

    const count = {bench: 0, bin: 0, blaster: 0, shop: 0, stock: 0, mailbox: 0}
    for (const [i, {prop, ground, sign, tip}] of this.entries.entries()) {
      const visible = (shown & (1 << i)) !== 0
      if (sign) sign.visible = visible
      if (!visible) continue
      this.setPose(prop, ground, tip)
      this.matrix.compose(this.position, this.rotation, this.unit)
      this.meshes[prop.kind].setMatrixAt(count[prop.kind]++, this.matrix)
      if (prop.kind === 'shop' && !(usedBits & (1 << i))) this.meshes.stock.setMatrixAt(count.stock++, this.matrix)
    }
    for (const kind of batches) {
      const mesh = this.meshes[kind]
      mesh.count = count[kind]
      if (!mesh.count) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  private showProps(visible: boolean) {
    if (this.root.visible === visible) return
    this.root.visible = visible
    if (visible) this.scene.add(this.root)
    else this.root.removeFromParent()
  }

  private canTip(kind: StreetPropKind): kind is Tiltable {
    return kind === 'bench' || kind === 'bin' || kind === 'mailbox'
  }

  private updatePulse(outdoor: boolean, nowSeconds: number) {
    const ratio = Math.max(0, (nowSeconds - this.pulseAt) / .32)
    if (ratio >= 1) this.pulseAt = -Infinity
    this.pulse.visible = outdoor && ratio < 1
    if (!this.pulse.visible) return
    this.pulse.position.lerpVectors(this.pulseStart, this.pulseEnd, ratio)
    this.pulse.scale.setScalar(.75 + 2 * ratio)
    this.pulse.updateMatrix()
    this.pulse.material.opacity = .95 * (1 - ratio ** 3)
  }

  private setTip(entry: Entry, tip: number) {
    const {prop, ground} = entry
    if (entry.tip === tip) return false
    entry.tip = tip
    this.setPose(prop, ground, tip)
    for (const {part, collider} of entry.colliders) {
      this.partCenter.set(...part[1]).applyQuaternion(this.rotation).add(this.position)
      collider.setTranslation(this.partCenter)
      collider.setRotation(this.rotation)
    }
    return true
  }

  private setPose(prop: StreetProp, ground: number, tip: number) {
    const angle = tip * Math.PI / 2
    const shift = .28 * tip
    this.position.set(prop.x + Math.sin(prop.yaw) * shift,
      ground + Math.sin(angle) * (prop.kind === 'mailbox' ? .36 : prop.kind === 'bench' ? .35 : .32),
      prop.z + Math.cos(prop.yaw) * shift)
    this.spin.setFromAxisAngle(this.up, prop.yaw)
    this.tilt.setFromAxisAngle(this.east, angle)
    this.rotation.multiplyQuaternions(this.spin, this.tilt)
  }
}
