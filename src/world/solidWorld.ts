import RAPIER from '@dimforge/rapier3d-compat'
import {Matrix4, Quaternion, Vector3, type BufferGeometry} from 'three'

type Position = {x: number; y: number; z: number}
type Rotation = Position & {w: number}
type Placement = {
  position: Position
  driveable: boolean
}
type Primitive = Placement & {
  kind: 'box' | 'cylinder'
  size: Position
  rotation: Rotation
}
type Terrain = Placement & {
  kind: 'terrain'
  vertices: Float32Array
  indices: Uint32Array
}
type Solid = Primitive | Terrain

type HeightTriangle = {
  ax: number; ay: number; az: number
  bx: number; by: number; bz: number
  cx: number; cy: number; cz: number
  inverse: number
}

/**
 * A static solid added after start-up (round-three world modules). x,y,z is the
 * centre; w, h, d the size along local x, y, z; a cylinder takes max(w,d) as its
 * diameter. Runtime solids are obstacles only (never driveable, no height).
 */
export type RuntimeSolid = Readonly<{shape: 'box' | 'cylinder'; x: number; y: number; z: number; w: number; h: number; d: number; yaw: number}>
/** Receives runtime solids as they come and go (the vehicle physics installs one). */
export interface RuntimeSolidSink {
  add(solid: RuntimeSolid): void
  remove(solid: RuntimeSolid): void
}

const cellSize = 32
const cellKey = (x: number, z: number) => x * 16384 + z
const extentEpsilon = .0001

/** Static physics from the same shape transforms and terrain triangles used by the city art. */
export class SolidWorld {
  private readonly solids: Solid[] = []
  private readonly heights = new Map<number, HeightTriangle[]>()
  private readonly position = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly scale = new Vector3()
  private readonly transform = new Matrix4()
  private readonly runtime = new Set<RuntimeSolid>()
  private readonly sinks = new Set<RuntimeSolidSink>()

  /** Runtime solids currently present. */
  get runtimeCount() { return this.runtime.size }

  /**
   * Adds a static solid after start-up. Every attached sink (the vehicle and
   * walker collision worlds) gets it now; a sink attached later gets it on
   * attach. A solid with a non-finite or non-positive size is ignored. remove()
   * is idempotent.
   */
  addRuntime(shape: RuntimeSolid['shape'], x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    const values = [x, y, z, w, h, d, yaw]
    if (!values.every(Number.isFinite) || !(w > 0 && h > 0 && d > 0) || (shape !== 'box' && shape !== 'cylinder')) return {remove() {}}
    const solid: RuntimeSolid = Object.freeze({shape, x, y, z, w, h, d, yaw})
    this.runtime.add(solid)
    for (const sink of this.sinks) sink.add(solid)
    return {remove: () => {
      if (!this.runtime.delete(solid)) return
      for (const sink of this.sinks) sink.remove(solid)
    }}
  }

  /** Replays the present runtime solids into sink and keeps it informed. Returns a detach function. */
  attachRuntime(sink: RuntimeSolidSink) {
    this.sinks.add(sink)
    for (const solid of this.runtime) sink.add(solid)
    return () => { this.sinks.delete(sink) }
  }

  get counts() {
    const result = {boxes: 0, cylinders: 0, meshes: 0, driveable: 0}
    for (const solid of this.solids) {
      if (solid.kind === 'box') result.boxes++
      else if (solid.kind === 'cylinder') result.cylinders++
      else result.meshes++
      if (solid.driveable) result.driveable++
    }
    return result
  }

  box(matrix: Matrix4, driveable = false) {
    this.primitive('box', matrix, driveable)
    if (driveable) {
      const roof = [
        new Vector3(-.5, .5, -.5).applyMatrix4(matrix),
        new Vector3(-.5, .5, .5).applyMatrix4(matrix),
        new Vector3(.5, .5, .5).applyMatrix4(matrix),
        new Vector3(.5, .5, -.5).applyMatrix4(matrix),
      ]
      this.addHeightTriangle(roof[0], roof[1], roof[2])
      this.addHeightTriangle(roof[0], roof[2], roof[3])
    }
  }

  boxAt(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, driveable = false) {
    this.transform.makeRotationY(yaw).scale(this.scale.set(w, h, d)).setPosition(x, y, z)
    this.box(this.transform, driveable)
  }

  cylinder(matrix: Matrix4) {
    this.primitive('cylinder', matrix, false)
  }

  private primitive(kind: Primitive['kind'], matrix: Matrix4, driveable: boolean) {
    const {position, rotation, scale} = this
    matrix.decompose(position, rotation, scale)
    if (!(scale.x > 0 && scale.y > 0 && scale.z > 0)) return
    this.solids.push({
      kind,
      position: {x: position.x, y: position.y, z: position.z},
      size: {x: scale.x, y: scale.y, z: scale.z},
      rotation: {x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w},
      driveable,
    })
  }

  terrainGeometry(geometry: BufferGeometry, matrix: Matrix4, driveable = true, sampleHeight = driveable) {
    const attribute = geometry.getAttribute('position')
    if (!attribute || attribute.count < 3) return
    const index = geometry.getIndex()
    const indices = new Uint32Array(index?.count ?? attribute.count)
    for (let i = 0; i < indices.length; i++) indices[i] = index ? index.getX(i) : i
    const vertices = new Float32Array(attribute.count * 3)
    const position = {x: matrix.elements[12], y: matrix.elements[13], z: matrix.elements[14]}
    const transform = this.transform.copy(matrix).setPosition(0, 0, 0)
    for (let i = 0; i < attribute.count; i++) {
      this.position.fromBufferAttribute(attribute, i).applyMatrix4(transform).toArray(vertices, i * 3)
    }
    this.solids.push({kind: 'terrain', vertices, indices, position, driveable})
    if (!sampleHeight) return
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    for (let i = 0; i + 2 < indices.length; i += 3) {
      a.fromArray(vertices, indices[i] * 3).add(position)
      b.fromArray(vertices, indices[i + 1] * 3).add(position)
      c.fromArray(vertices, indices[i + 2] * 3).add(position)
      this.addHeightTriangle(a, b, c)
    }
  }

  private addHeightTriangle(a: Position, b: Position, c: Position) {
    const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z
    const det = bx * cz - bz * cx
    // The height sampler represents only upward-facing surfaces. Rapier still
    // gets the full mesh, including the sides of bluffs and bridge structures.
    if (det >= -1e-8) return
    const triangle: HeightTriangle = {
      ax: a.x, ay: a.y, az: a.z,
      bx, by: b.y - a.y, bz,
      cx, cy: c.y - a.y, cz,
      inverse: 1 / det,
    }
    const minX = Math.floor((Math.min(a.x, b.x, c.x) - extentEpsilon) / cellSize)
    const maxX = Math.floor((Math.max(a.x, b.x, c.x) + extentEpsilon) / cellSize)
    const minZ = Math.floor((Math.min(a.z, b.z, c.z) - extentEpsilon) / cellSize)
    const maxZ = Math.floor((Math.max(a.z, b.z, c.z) + extentEpsilon) / cellSize)
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
      const key = cellKey(x, z)
      const cell = this.heights.get(key)
      if (cell) cell.push(triangle)
      else this.heights.set(key, [triangle])
    }
  }

  /** Highest terrain/deck surface under the point. A ceiling can exclude a bridge overhead. */
  height(x: number, z: number, fallback = -Infinity, ceiling = Infinity) {
    const cell = this.heights.get(cellKey(Math.floor(x / cellSize), Math.floor(z / cellSize)))
    if (!cell) return fallback
    let height = fallback
    for (const t of cell) {
      const px = x - t.ax, pz = z - t.az
      const u = (px * t.cz - pz * t.cx) * t.inverse
      const v = (t.bx * pz - t.bz * px) * t.inverse
      if (u < -extentEpsilon || v < -extentEpsilon || u + v > 1 + extentEpsilon) continue
      const surface = t.ay + u * t.by + v * t.cy
      if (surface <= ceiling && surface > height) height = surface
    }
    return height
  }

  install(world: RAPIER.World, register: (collider: RAPIER.Collider, driveable: boolean) => void) {
    for (const solid of this.solids) {
      const {x, y, z} = solid.position
      let description: RAPIER.ColliderDesc
      if (solid.kind === 'terrain') {
        description = RAPIER.ColliderDesc.trimesh(solid.vertices, solid.indices,
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES)
      } else {
        const {x: width, y: height, z: depth} = solid.size
        description = solid.kind === 'box' ? RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2) :
          RAPIER.ColliderDesc.cylinder(height / 2, Math.max(width, depth) / 2)
        description.setRotation(solid.rotation)
      }
      const collider = world.createCollider(description.setTranslation(x, y, z)
        .setFriction(solid.driveable ? .82 : .32).setRestitution(solid.driveable ? 0 : .10))
      register(collider, solid.driveable)
    }
  }
}
