import * as T from 'three'
import {foliageRandom, makeRegionalBarkMap, makeRegionalLeafAtlas, regionalTreeSpecies,
  type RegionalTreeSpecies} from './regionalLeafAtlas'

type Tree = {
  x: number
  z: number
  /** Trunk base height; 0 on the flat plane, raised on the museum hills. */
  y?: number
  height: number
  spread: number
  species: RegionalTreeSpecies
  tint: number
  bark: number
  seed: number
}
type Site = Tree & {id: number; bounds: T.Sphere}
/** A low visual-only shrub drawn with blob crowns on Low (round-three canopy redraws it). */
export type RegionalShrub = Readonly<{id: number; x: number; y: number; z: number; size: number; rise: number; tint: number; yaw: number}>
/** A registered tree as the round-three canopy module reads it. */
export type RegionalTreeSite = Readonly<Tree & {id: number}>
type Candidate = {site: Site; distanceSq: number; priority: number}
type VisibleTree = {site: Site; grade: number}
type Part = {matrix: T.Matrix4; color: T.Color}
type Leaf = Part & {cell: number}
type Model = {branches: Part[]; primary: Leaf[]; secondary: Leaf[]}

const cellSize = 32
const range = 78
const holdRange = 86
const treeBudget = 28
const branchBudgetPerTree = 18
const leafBudgetPerTree = 63
const cachedModels = 84
const goldenAngle = 2.39996323
const tau = Math.PI * 2
type Registry = {cells: Map<string, Site[]>; count: number; trees: Site[]; shrubs: RegionalShrub[]}
const registries = new WeakMap<T.Scene, Registry>()
const cell = (x: number, z: number) => `${x}:${z}`
const registryOf = (scene: T.Scene) => {
  let registry = registries.get(scene)
  if (!registry) registries.set(scene, registry = {cells: new Map(), count: 0, trees: [], shrubs: []})
  return registry
}

export function registerRegionalTree(scene: T.Scene, tree: Tree) {
  const registry = registryOf(scene)
  const budgetRadius = Math.hypot(tree.spread * 1.45, tree.height * .57) + .45
  const site = {...tree, id: registry.count++,
    bounds: new T.Sphere(new T.Vector3(tree.x, (tree.y ?? 0) + tree.height * .5, tree.z), budgetRadius)}
  const key = cell(Math.floor(tree.x / cellSize), Math.floor(tree.z / cellSize))
  let sites = registry.cells.get(key)
  if (!sites) registry.cells.set(key, sites = [])
  sites.push(site)
  registry.trees.push(site)
  return site.id
}

/** Tags a low shrub so the round-three canopy can hide its blob crowns and redraw it with leaf cards. */
export function registerRegionalShrub(scene: T.Scene, shrub: Omit<RegionalShrub, 'id'>) {
  const registry = registryOf(scene)
  const id = registry.count++
  registry.shrubs.push(Object.freeze({...shrub, id}))
  return id
}

/** Every tagged tree and shrub of a scene, in planting order (round-three canopy). */
export function regionalCanopy(scene: T.Scene): {trees: readonly RegionalTreeSite[]; shrubs: readonly RegionalShrub[]} | undefined {
  const registry = registries.get(scene)
  return registry && {trees: registry.trees, shrubs: registry.shrubs}
}

/** A tag mask that hides every tagged tree and shrub crown in the city batches. */
class EveryTag extends Set<number> {
  override has() { return true }
}
const everyTag: ReadonlySet<number> = new EveryTag()
const takeovers = new WeakSet<T.Scene>()

/**
 * While the round-three canopy module draws the trees (Medium and up), the city
 * hides every tagged blob crown and this module's own Ultra cards stay off.
 * Collision is untouched: it never depended on the drawn crowns.
 */
export function setCanopyTakeover(scene: T.Scene, active: boolean) {
  if (active) takeovers.add(scene)
  else takeovers.delete(scene)
}

const up = new T.Vector3(0, 1, 0)
const offset = new T.Vector3()
const stamp = new T.Object3D()
const atlasTone = new T.Color(0x607b48)
const leafTint = (tint: number) => {
  const color = new T.Color(tint)
  return color.setRGB(color.r / atlasTone.r, color.g / atlasTone.g, color.b / atlasTone.b)
}

function buildModel(tree: Site): Model {
  const {x, z, height, spread, species, seed} = tree
  const branchModel: Part[] = [], primary: Leaf[] = [], secondary: Leaf[] = []
  const random = foliageRandom((seed * 0xffffffff) ^ 6879521)
  const pine = species === 'shortleaf pine'
  const dogwood = species === 'flowering dogwood'
  const maple = species === 'maple'
  const lower = new T.Color(tree.bark).multiplyScalar(1.24)
  const tint = leafTint(tree.tint)
  const cell = regionalTreeSpecies.indexOf(species)
  const sway = (random() - .5) * height * .05
  const yaw = random() * tau

  const limb = (from: T.Vector3, to: T.Vector3, width: number, light: number) => {
    offset.subVectors(to, from)
    const length = offset.length()
    stamp.position.copy(from).addScaledVector(offset, .5)
    stamp.quaternion.setFromUnitVectors(up, offset.multiplyScalar(1 / length))
    stamp.scale.set(width, length, width)
    stamp.updateMatrix()
    branchModel.push({matrix: stamp.matrix.clone(), color: lower.clone().multiplyScalar(light)})
  }

  const spray = (lx: number, ly: number, lz: number, size: number, shade: number, extra: boolean) => {
    stamp.position.set(x + lx, height * ly, z + lz)
    stamp.rotation.set((random() - .5) * 2.9, random() * tau, (random() - .5) * 2.65)
    stamp.scale.set(size, size * (pine ? .76 : .91), 1)
    stamp.updateMatrix()
    const patch = {matrix: stamp.matrix.clone(), color: tint.clone().multiplyScalar(shade),
      cell: cell + (random() < .51 ? 0 : 4)}
    if (extra) secondary.push(patch)
    else primary.push(patch)
  }

  const lowerFork = (pine ? .42 : dogwood ? .36 : .43) * height
  const trunk = new T.Vector3(x, -.11, z), fork = new T.Vector3(x + sway * .45, lowerFork, z - sway * .36)
  const crown = new T.Vector3(x + sway, height * (pine ? 1.02 : dogwood ? .76 : .87), z - sway * .51)
  limb(trunk, fork, height * (dogwood ? .027 : .035), .98)
  limb(fork, crown, height * (pine ? .020 : .023), 1.05)
  // Boughs fork irregularly around the trunk. Pines use spiraled whorls that
  // narrow toward the tip; dogwoods hold the lower, wider skirt.
  const count = pine ? 8 : 7
  for (let i = 0; i < count; i++) {
    const age = i / (count - 1), around = yaw + i * goldenAngle + (random() - .5) * .40
    const axisX = Math.cos(around), axisZ = Math.sin(around)
    const base = pine ? .35 + age * .47 : (dogwood ? .39 : .44) + age * .25
    const length = spread * (pine ? .95 - age * .69 : .76 + random() * .15 - age * .30)
    const tipHeight = pine ? base + .028 + age * .06 : base + (dogwood ? .12 : .15) + random() * .077
    const bendHeight = pine ? base + .025 : base + .06
    const socket = new T.Vector3(x + sway * base, height * base, z - sway * base * .5)
    const elbow = new T.Vector3(socket.x + axisX * length * .47, height * bendHeight, socket.z + axisZ * length * .47)
    const tip = new T.Vector3(x + axisX * length, height * tipHeight, z + axisZ * length)
    limb(socket, elbow, height * (.0115 - age * .0041), .94 + age * .10)
    limb(elbow, tip, height * (.0064 - age * .0027), 1.13)

    const scale = spread * ((pine ? .67 : maple ? .72 : .80) - age * (pine ? .38 : .12))
    for (let leaf = 0; leaf < 4; leaf++) {
      const inner = leaf === 1 && !pine
      const u = (inner ? .32 : .57) + random() * (inner ? .34 : .54)
      const v = (leaf - 1.5) * (.09 + random() * .066) * spread
      const ly = tipHeight + (random() - .42) * (pine ? .12 : .21) - (inner ? .08 : 0)
      spray(axisX * length * u - axisZ * v, ly, axisZ * length * u + axisX * v,
        scale * (.82 + random() * .29), .82 + age * .12 + random() * .21, inner)
    }
    for (let leaf = 0; leaf < 3; leaf++) {
      const u = .59 + random() * .52, v = (random() - .5) * (pine ? .44 : .62) * spread
      const ly = tipHeight + (random() - .60) * (pine ? .133 : .25)
      spray(axisX * length * u - axisZ * v, ly, axisZ * length * u + axisX * v,
        scale * (.72 + random() * .28), .73 + age * .12 + random() * .28, true)
    }
  }

  for (let i = 0; i < 7; i++) {
    const a = i * goldenAngle + yaw, around = spread * (.07 + random() * (pine ? .26 : .38))
    const top = (pine ? .70 : dogwood ? .48 : .54) + (i / 6) * (pine ? .31 : dogwood ? .32 : .39)
    const size = pine ? .57 - (i / 6) * .38 : .60 - (i / 6) * .19
    spray(Math.cos(a) * around, top, Math.sin(a) * around, spread * size, .83 + i * .045, false)
  }
  return {branches: branchModel, primary, secondary}
}

/** Two crossed alpha-tested cards per spray keep the silhouette open from every heading. */
function leafCards() {
  const geometry = new T.BufferGeometry()
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = []
  const angle = .17
  for (let card = 0; card < 2; card++) {
    const yaw = card ? Math.PI / 2 + angle : angle * .5
    const rightX = Math.cos(yaw), rightZ = Math.sin(yaw)
    const normalX = -Math.sin(yaw), normalZ = Math.cos(yaw)
    const first = position.length / 3
    for (const [u, v] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) {
      position.push(rightX * u * .5, v * .5, rightZ * u * .5)
      normal.push(normalX, card ? .22 : -.22, normalZ)
      uv.push((u + 1) * .5, (v + 1) * .5)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

/** Slices the atlas cell per spray and swaps far sprays for a camera-facing impostor. */
export function sprayLeafShader(treeTime: {value: number}) {
  return (shader: T.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.regionalTreeTime = treeTime
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute float aSprayCell;
      attribute float aImpostor;
      uniform float regionalTreeTime;`).replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv = (vMapUv * .972 + .014 + vec2(mod(aSprayCell, 4.), floor(aSprayCell * .25))) / vec2(4., 2.);`)
      .replace('#include <project_vertex>', `
      vec3 sprayed = (instanceMatrix * vec4(transformed, 1.0)).xyz;
      if (aImpostor > .5) {
        // Beyond the near range one camera-facing billboard stands in for the spray cluster.
        vec3 centre = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 facing = normalize(cameraPosition - centre);
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), facing));
        vec3 up = cross(facing, right);
        vec2 extent = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        sprayed = centre + right * transformed.x * extent.x + up * transformed.y * extent.y;
      }
      float swayPhase = sprayed.x * .12 + sprayed.z * .087;
      float sway = .045 * sin(regionalTreeTime * 1.49 + swayPhase) + .015 * sin(regionalTreeTime * 3.02 - swayPhase * .8);
      vec4 mvPosition = modelViewMatrix * vec4(sprayed + vec3(sway * .91, sway * .24, sway * .52), 1.0);
      gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', `#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
      vec4 worldPosition = modelMatrix * vec4(sprayed + vec3(sway * .91, sway * .24, sway * .52), 1.0);
      #endif`)
  }
}

function makeBatches(scene: T.Scene) {
  const leaves = leafCards()
  const leafCount = treeBudget * leafBudgetPerTree
  const cellIds = new T.InstancedBufferAttribute(new Float32Array(leafCount), 1).setUsage(T.DynamicDrawUsage)
  const impostors = new T.InstancedBufferAttribute(new Float32Array(leafCount), 1).setUsage(T.DynamicDrawUsage)
  leaves.setAttribute('aSprayCell', cellIds)
  leaves.setAttribute('aImpostor', impostors)
  const atlas = makeRegionalLeafAtlas()
  const paint = new T.MeshLambertMaterial({map: atlas, alphaTest: .31, side: T.DoubleSide})
  const depth = new T.MeshDepthMaterial({map: atlas, alphaTest: .31, side: T.DoubleSide, depthPacking: T.RGBADepthPacking})
  const treeTime = {value: 0}
  const useAtlas = sprayLeafShader(treeTime)
  paint.onBeforeCompile = shader => {
    useAtlas(shader)
    // Keep each card's facing (so a crown seen from below still shows its darker
    // undersides) but tilt it toward the sky, so crowns seen from the street read as
    // lit masses instead of random dark and bright boards.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      // Daylight only: under moonlight the tilt would frost the crowns.
      float crownDay = 0.0;
      #if NUM_DIR_LIGHTS > 0
      crownDay = smoothstep(.6, 1.6, dot(directionalLights[0].color, vec3(.3, .59, .11)));
      #endif
      normal = normalize(normal + (viewMatrix * vec4(0.0, 1.2 * crownDay, 0.0, 0.0)).xyz);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      // Light bounces around inside a crown and shines through thin leaves, so
      // the shaded side stays green rather than going black.
      reflectedLight.indirectDiffuse *= 1.0 + .3 * crownDay;
      #if NUM_DIR_LIGHTS > 0
      {
        float through = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.0), 4.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(.55, .72, .2) * through * .12;
      }
      #endif`)
  }
  paint.customProgramCacheKey = () => 'regional-spray-crown-light'
  depth.onBeforeCompile = useAtlas
  const canopy = new T.InstancedMesh(leaves, paint, leafCount)
  canopy.customDepthMaterial = depth
  canopy.name = 'Refined regional tree sprays'
  const branchCount = treeBudget * branchBudgetPerTree
  const wood = new T.InstancedMesh(new T.CylinderGeometry(.57, 1, 1, 7, 1, true),
    new T.MeshLambertMaterial({map: makeRegionalBarkMap()}), branchCount)
  wood.name = 'Refined regional branches'
  for (const mesh of [canopy, wood]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(mesh.count * 3), 3).setUsage(T.DynamicDrawUsage)
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  // Most masked pixels are holes. Draw these after opaque city geometry so
  // shadowed foliage never shades fragments already covered by closer walls.
  canopy.renderOrder = 7200
  return {canopy, wood, cellIds, impostors, treeTime}
}

/** Keep two batches for the nearest visible regional trees. The old model and collision remain resident. */
export function installRegionalTreeModels(scene: T.Scene) {
  const registry = registries.get(scene)
  let batches: ReturnType<typeof makeBatches> | undefined
  let active: ReadonlySet<number> | undefined
  let visible: VisibleTree[] = []
  const matrix = new T.Matrix4(), frustum = new T.Frustum()
  const direction = new T.Vector3(), previousDirection = new T.Vector3()
  const last = new T.Vector3(Infinity, Infinity, Infinity)
  const models = new Map<number, Model>()
  let projectionX = 0, projectionY = 0

  return (camera: T.Camera, enabled: boolean, elapsed: number) => {
    if (takeovers.has(scene)) {
      if (batches) batches.canopy.visible = batches.wood.visible = false
      last.set(Infinity, Infinity, Infinity)
      active = undefined
      visible = []
      return everyTag
    }
    if (!enabled || !registry || !registry.count || camera.position.y > 48) {
      if (active) {
        if (batches) batches.canopy.visible = batches.wood.visible = false
        last.set(Infinity, Infinity, Infinity)
        active = undefined
        visible = []
      }
      return undefined
    }
    if (batches) batches.treeTime.value = elapsed
    const {position} = camera
    camera.getWorldDirection(direction)
    const px = camera.projectionMatrix.elements[0], py = camera.projectionMatrix.elements[5]
    if (position.distanceToSquared(last) < 5.5 && direction.dot(previousDirection) > .9982 &&
      Math.abs(projectionX - px) < .015 && Math.abs(projectionY - py) < .015) return active
    last.copy(position)
    previousDirection.copy(direction)
    projectionX = px
    projectionY = py
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    // A slightly wider selection keeps the near trees and their shadows stable
    // at the viewport edges as the driving camera eases into a turn.
    for (let i = 0; i < 4; i++) frustum.planes[i].constant += 10
    const candidates: Candidate[] = []
    const {x, z} = position
    for (let i = Math.floor((x - holdRange) / cellSize); i <= Math.floor((x + holdRange) / cellSize); i++) {
      for (let j = Math.floor((z - holdRange) / cellSize); j <= Math.floor((z + holdRange) / cellSize); j++) {
        const sites = registry.cells.get(cell(i, j))
        if (!sites) continue
        for (const site of sites) {
          // Hill trees stand on raised ground; only the round-three canopy places them.
          if (site.y) continue
          const wasVisible = active?.has(site.id)
          const distanceSq = (site.x - x) ** 2 + (site.z - z) ** 2
          if (distanceSq > (wasVisible ? holdRange : range) ** 2 || !frustum.intersectsSphere(site.bounds)) continue
          candidates.push({site, distanceSq, priority: distanceSq - (wasVisible ? 120 : 0)})
        }
      }
    }
    candidates.sort((a, b) => a.priority - b.priority || a.site.id - b.site.id)
    const next = candidates.slice(0, treeBudget).map(({site, distanceSq}) => ({site, grade: distanceSq < 29 ** 2 ? 2 : distanceSq < 56 ** 2 ? 1 : 0}))
      .sort((a, b) => a.site.id - b.site.id)
    if (next.length === visible.length && next.every((item, i) => item.site.id === visible[i].site.id && item.grade === visible[i].grade)) return active
    if (next.length !== visible.length || next.some(({site}) => !active?.has(site.id))) {
      active = next.length ? new Set(next.map(({site}) => site.id)) : undefined
    }
    visible = next
    if (!next.length) {
      if (batches) batches.canopy.visible = batches.wood.visible = false
      return active
    }
    batches ??= makeBatches(scene)
    const {canopy, wood, cellIds, impostors, treeTime} = batches
    treeTime.value = elapsed
    let leafIndex = 0, woodIndex = 0
    const addLeaf = (leaf: Leaf) => {
      canopy.setMatrixAt(leafIndex, leaf.matrix)
      canopy.setColorAt(leafIndex, leaf.color)
      cellIds.setX(leafIndex, leaf.cell)
      impostors.setX(leafIndex++, 0)
    }
    // One billboard card replaces the spray cluster once a tree leaves the near range.
    const addImpostor = (site: Site) => {
      stamp.position.set(site.x, site.height * .62, site.z)
      stamp.rotation.set(0, 0, 0)
      stamp.scale.set(site.spread * 1.75, site.spread * 1.55, 1)
      stamp.updateMatrix()
      canopy.setMatrixAt(leafIndex, stamp.matrix)
      const tint = leafTint(site.tint).multiplyScalar(.94)
      canopy.setColorAt(leafIndex, tint)
      cellIds.setX(leafIndex, regionalTreeSpecies.indexOf(site.species))
      impostors.setX(leafIndex++, 1)
    }
    for (const {site, grade} of next) {
      let model = models.get(site.id)
      if (!model) {
        if (models.size >= cachedModels) models.delete(models.keys().next().value!)
        models.set(site.id, model = buildModel(site))
      }
      for (const branch of model.branches) {
        wood.setMatrixAt(woodIndex, branch.matrix)
        wood.setColorAt(woodIndex++, branch.color)
      }
      if (!grade) addImpostor(site)
      else {
        model.primary.forEach(addLeaf)
        for (let i = 0; i < model.secondary.length; i += grade === 2 ? 1 : 3) addLeaf(model.secondary[i])
      }
    }
    canopy.count = leafIndex
    wood.count = woodIndex
    for (const mesh of [canopy, wood]) {
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.addUpdateRange(0, mesh.count * 3)
      mesh.instanceColor!.needsUpdate = true
    }
    cellIds.addUpdateRange(0, leafIndex)
    cellIds.needsUpdate = true
    impostors.addUpdateRange(0, leafIndex)
    impostors.needsUpdate = true
    return active
  }
}
