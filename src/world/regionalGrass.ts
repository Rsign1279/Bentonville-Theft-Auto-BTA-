import * as T from 'three'
import {waterBodies, waterMargin} from '../systems/waterBodies'

export type GrassGround = (x: number, z: number) => number
type GrassPatch = {
  x: number
  y: number
  z: number
  reach: number
  distance: number
  transform: T.Matrix4
  tint: T.Color
}

const cellSize = 24
const maximumPatches = 104
const shorelines = [waterBodies.colerCreek, waterBodies.memorialPool, waterBodies.northLake, waterBodies.museumPond]
const grassByScene = new WeakMap<T.Scene, Map<string, GrassPatch[]>>()
const place = new T.Object3D()
const cellId = (x: number, z: number) => `${x}:${z}`

export function addGrassPatch(scene: T.Scene, x: number, z: number, rotation: number, width: number, height: number, color: number,
  groundAt?: GrassGround) {
  const reach = width * .85
  for (const body of shorelines) {
    if (waterMargin(body, x, z) >= -reach) return
  }
  const y = (groundAt?.(x, z) ?? -.09) + .005
  place.position.set(x, y, z)
  place.rotation.y = rotation
  place.scale.set(width, height, width)
  place.updateMatrix()
  const matrix = place.matrix.elements
  if (groundAt) {
    const offset = width * .5
    const left = groundAt(x - offset, z), right = groundAt(x + offset, z)
    const near = groundAt(x, z - offset), far = groundAt(x, z + offset)
    // A planar patch can follow a continuous bank. Skip ledges and terraces
    // where a single clump transform would leave some roots floating.
    const slopeX = (right - left) / width, slopeZ = (far - near) / width
    if (!Number.isFinite(y + slopeX + slopeZ) || Math.hypot(slopeX, slopeZ) > .95 ||
        Math.max(Math.abs((left + right) * .5 - y), Math.abs((near + far) * .5 - y)) > .32) return
    // Raise the horizontal axes while preserving upright blades and wind.
    matrix[1] = matrix[0] * slopeX + matrix[2] * slopeZ
    matrix[9] = matrix[8] * slopeX + matrix[10] * slopeZ
  }
  let patches = grassByScene.get(scene)
  if (!patches) grassByScene.set(scene, patches = new Map())
  const id = cellId(Math.floor(x / cellSize), Math.floor(z / cellSize))
  let cell = patches.get(id)
  if (!cell) patches.set(id, cell = [])
  cell.push({x, y, z, reach, distance: 0, transform: place.matrix.clone(), tint: new T.Color(color)})
}

/** A clump bends individual blades in several directions and shades the roots. */
function bladeGeometry() {
  const positions: number[] = [], indices: number[] = [], colors: number[] = []
  const blades = [
    [-.54, -.23, .48, .49, .029, .12], [-.39, .32, 2.53, .34, .023, .09],
    [-.19, -.46, 2.89, .38, .022, .11], [-.03, .08, 1.17, .56, .035, .17],
    [.18, .38, .29, .43, .024, .11], [.34, -.09, 2.18, .28, .026, .08],
    [.56, -.30, .87, .37, .020, .13], [.60, .42, 3.02, .53, .029, .18],
  ]
  for (const [x, z, yaw, height, width, bend] of blades) {
    const dx = Math.cos(yaw), dz = Math.sin(yaw)
    const origin = positions.length / 3
    const point = (u: number, v: number, r: number, tint: number) => {
      positions.push(x + dx * u - dz * r, v, z + dz * u + dx * r)
      colors.push(tint, tint, tint * .92)
    }
    point(-width, 0, 0, .52)
    point(width, 0, 0, .52)
    point(-width * .64, height * .58, bend * .37, .90)
    point(width * .64, height * .58, bend * .37, .90)
    point(0, height, bend, 1.12)
    indices.push(origin, origin + 1, origin + 2, origin + 1, origin + 3, origin + 2, origin + 2, origin + 3, origin + 4)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Uploads just one visible cluster batch and moves its tips on the GPU. */
export function installRegionalGrass(scene: T.Scene) {
  const cells = grassByScene.get(scene)
  if (!cells?.size) return undefined
  const time = {value: 0}, range = {value: 0}
  const material = new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide})
  material.onBeforeCompile = shader => {
    shader.uniforms.regionalGrassTime = time
    shader.uniforms.regionalGrassRange = range
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
uniform float regionalGrassTime;
uniform float regionalGrassRange;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 patchOffset = instanceMatrix[3].xyz;
float travel = 0.086 * patchOffset.x + 0.052 * patchOffset.z;
float strength = 0.59 + 0.37 * sin(regionalGrassTime * 0.96 - travel);
float tipFlex = transformed.y * transformed.y;
transformed.x += (0.60 * strength + 0.21 * sin(regionalGrassTime * 2.7 + travel + position.z * 3.7)) * tipFlex;
transformed.z += 0.34 * strength * tipFlex;
transformed.y *= 1.0 - smoothstep(regionalGrassRange - 13.0, regionalGrassRange, length(patchOffset - cameraPosition));`)
  }
  const grass = new T.InstancedMesh(bladeGeometry(), material, maximumPatches)
  grass.name = 'Ozark grass and sedge clusters'
  grass.count = 0
  grass.visible = false
  grass.frustumCulled = false
  grass.instanceMatrix.setUsage(T.DynamicDrawUsage)
  grass.instanceColor = new T.InstancedBufferAttribute(new Float32Array(maximumPatches * 3), 3).setUsage(T.DynamicDrawUsage)
  scene.add(grass)

  const projection = new T.Matrix4(), frustum = new T.Frustum(), bound = new T.Sphere()
  const direction = new T.Vector3(), previousDirection = new T.Vector3(), previousPosition = new T.Vector3(Infinity, Infinity, Infinity)
  const candidates: GrassPatch[] = []
  let previousProjection = 0, previousRadius = 0
  return (clock: number, camera: T.Camera | undefined, outdoor: boolean, radius: number) => {
    if (!outdoor || !camera || !radius || camera.position.y > 57) {
      grass.visible = false
      previousRadius = 0
      return
    }
    time.value = clock
    range.value = radius
    const zoom = camera.projectionMatrix.elements[0]
    camera.getWorldDirection(direction)
    if (previousRadius === radius && Math.abs(previousProjection - zoom) < .006 &&
      previousPosition.distanceToSquared(camera.position) < 4 && previousDirection.dot(direction) > .9993) return

    previousRadius = radius
    previousProjection = zoom
    previousPosition.copy(camera.position)
    previousDirection.copy(direction)
    const {x, y, z} = camera.position
    const rangeSquared = radius * radius
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    candidates.length = 0
    for (let ix = Math.floor((x - radius) / cellSize); ix <= Math.floor((x + radius) / cellSize); ix++) {
      for (let iz = Math.floor((z - radius) / cellSize); iz <= Math.floor((z + radius) / cellSize); iz++) {
        const patches = cells.get(cellId(ix, iz))
        if (!patches) continue
        for (const patch of patches) {
          patch.distance = (patch.x - x) ** 2 + (patch.y - y) ** 2 + (patch.z - z) ** 2
          if (patch.distance > rangeSquared) continue
          bound.center.set(patch.x, patch.y + .3, patch.z)
          bound.radius = patch.reach + 2.7
          if (frustum.intersectsSphere(bound)) candidates.push(patch)
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance)
    const count = Math.min(maximumPatches, candidates.length)
    for (let i = 0; i < count; i++) {
      const patch = candidates[i]
      grass.setMatrixAt(i, patch.transform)
      grass.setColorAt(i, patch.tint)
    }
    grass.count = count
    grass.visible = count > 0
    if (grass.visible) {
      grass.instanceMatrix.addUpdateRange(0, count * 16)
      grass.instanceMatrix.needsUpdate = true
      grass.instanceColor!.addUpdateRange(0, count * 3)
      grass.instanceColor!.needsUpdate = true
    }
  }
}
