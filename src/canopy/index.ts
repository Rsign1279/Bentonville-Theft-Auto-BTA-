// Round three, Package A. Canopy and ground: card and impostor trees, forest stands, ground, scenery hills.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Low never loads it, so Low is unchanged.
//
// Every tree the city tagged (and every new forest-stand tree) is drawn here:
// the nearest as branch-and-card models, the rest as baked impostors out past
// the draw distance. While this module runs, the city hides its blob crowns;
// trunk collision of the city's trees never changes.
import * as T from 'three'
import type {RealismBudget, WorldBudget, WorldContext, WorldFrame, WorldModule, SolidHandle} from '../core/realismHooks'
import {regionalCanopy, setCanopyTakeover, type RegionalShrub} from '../world/regionalTreeModels'
import {setRegionalGroundDetail} from '../world/regionalGround'
import {standTrees, streetTrees, type StandSpecies} from './standSites'
import {TreeGrid, nearest, pickCards, pickImpostors} from './selection'
import {CardBatch} from './cardBatch'
import {buildCardModel, buildShrubModel, LEAVES_PER_SHRUB, LEAVES_PER_TREE, WOOD_PER_TREE,
  type CanopyTree, type CardModel, type LeafCard} from './cardModels'
import {ImpostorAtlas, ImpostorBatch, type ImpostorSite} from './impostors'
import {ATLAS_COLUMNS, ATLAS_MEAN, canopyForms, makeBarkTexture, makeLeafAtlas, type CanopyForm} from './leafAtlas'
import {Scenery, hillTreeSites} from './scenery'
import {LeafLitter} from './litter'

type Entry = {tree: CanopyTree; stand: boolean; trunk: number; street?: boolean}
type Shrubs = {cap: number; range: number}

const SOLID_POOL = 40
const SOLID_RADIUS = 70
const shrubBudget = (tier: number): Shrubs => tier >= 3 ? {cap: 260, range: 110} : tier === 2 ? {cap: 160, range: 80} : {cap: 60, range: 55}

const regionalForm: Record<string, CanopyForm> = {'oak': 'oak', 'maple': 'maple', 'shortleaf pine': 'pine', 'flowering dogwood': 'dogwood'}
const standForm: Record<StandSpecies, [CanopyForm, 0 | 1]> = {
  oak: ['oak', 0], hickory: ['oak', 1], cedar: ['pine', 1], dogwood: ['dogwood', 0], redbud: ['dogwood', 1],
}
const relative = (hex: number, pull = .55) => {
  const c = new T.Color(hex)
  const r = c.r / ATLAS_MEAN.r, g = c.g / ATLAS_MEAN.g, b = c.b / ATLAS_MEAN.b
  const clamp = (v: number) => Math.min(1.3, Math.max(.72, 1 + (v - 1) * (1 - pull)))
  return c.setRGB(clamp(r), clamp(g), clamp(b))
}
const jitter = (seed: number, amount: number) => {
  const s = Math.sin(seed * 913.7) * 43758.5453, f = s - Math.floor(s)
  const t = Math.sin(seed * 271.3) * 9631.17, g = t - Math.floor(t)
  return new T.Color(1 + (f - .5) * amount, 1 + (g - .5) * amount * .8, 1 + (f - .5) * amount * .6)
}

export function createCanopy(context:WorldContext):WorldModule {
  const {scene, renderer} = context
  let budget: RealismBudget = context.budget
  let world: WorldBudget = budget.world
  let entries: Entry[] = []
  let grid = new TreeGrid([])
  let standIndex: number[] = []
  let standGrid = new TreeGrid([])
  let shrubs: readonly RegionalShrub[] = []
  let shrubGrid = new TreeGrid([])
  let shrubLimits = shrubBudget(budget.tier)

  // High and Ultra: 512 px sprays (2048x1024), crisp for crowns right overhead.
  const leafAtlas = makeLeafAtlas(context.budget.tier >= 2 ? 512 : 256)
  const bark = makeBarkTexture(128)
  let impostorAtlas: ImpostorAtlas | undefined
  let impostors: ImpostorBatch | undefined
  let hillImpostors: ImpostorBatch | undefined
  let cards: CardBatch | undefined
  let scenery: Scenery | undefined
  let litter: LeafLitter | undefined
  let ready = false
  let active = false

  const models = new Map<number, CardModel>()
  const shrubModels = new Map<number, LeafCard[]>()
  let cardSet = new Set<number>()
  let shrubSet = new Set<number>()
  let impostorSet = new Set<number>()
  let cardCount = 0, impostorCount = 0, shrubCount = 0, hillCount = 0
  const lastCards = new T.Vector3(Infinity, 0, 0), lastDirection = new T.Vector3(), lastImpostors = new T.Vector3(Infinity, 0, 0)
  const direction = new T.Vector3()
  const frustum = new T.Frustum(), projection = new T.Matrix4(), sphere = new T.Sphere()
  let dirty = true

  const solids = new Map<number, SolidHandle>()
  const lastSolids = new T.Vector2(Infinity, 0)

  function rebuild() {
    const tagged = regionalCanopy(scene)
    const list: Entry[] = []
    for (const site of tagged?.trees ?? []) {
      const form = regionalForm[site.species] ?? 'oak'
      list.push({stand: false, trunk: 0, tree: {
        x: site.x, y: site.y ?? 0, z: site.z, height: site.height, spread: site.spread, form,
        variant: site.seed > .5 ? 1 : 0, tint: relative(site.tint), bark: site.bark, seed: site.seed,
      }})
    }
    const existing = new TreeGrid(list.map(e => e.tree))
    const want = world.standTrees > 0 ? [...streetTrees, ...standTrees.slice(0, world.standTrees)] : []
    standIndex = []
    for (const stand of want) {
      let crowded = false
      existing.near(stand.x, stand.z, Math.max(2.4, stand.spread * .55), () => { crowded = true })
      if (crowded) continue
      const y = context.ground(stand.x, stand.z, 60)
      // Off a deck, boardwalk or bridge: the ground there is not the forest floor.
      if (!Number.isFinite(y) || (y > .25 && y < 1.2)) continue
      const [form, variant] = standForm[stand.species]
      standIndex.push(list.length)
      list.push({stand: true, street: stand.forest === 'mainStreet', trunk: stand.trunk, tree: {
        x: stand.x, y: Math.max(0, y), z: stand.z, height: stand.height, spread: stand.spread, form, variant,
        tint: jitter(stand.seed, .22), bark: 0x6f5a48, seed: stand.seed,
      }})
    }
    entries = list
    grid = new TreeGrid(list.map(e => e.tree))
    standGrid = new TreeGrid(standIndex.map(i => list[i].tree))
    shrubs = tagged?.shrubs ?? []
    shrubGrid = new TreeGrid(shrubs)
    models.clear()
    shrubModels.clear()
    cardSet = new Set()
    shrubSet = new Set()
    impostorSet = new Set()
    // Leaf litter belongs on the forest floor, not on the Main Street sidewalk.
    litter?.fill(standIndex.filter(i => !list[i].street).map(i => list[i].tree))
    dirty = true
  }

  function ensureBatches() {
    const leafCap = world.cardTrees * LEAVES_PER_TREE + shrubLimits.cap * LEAVES_PER_SHRUB
    const woodCap = world.cardTrees * WOOD_PER_TREE
    if (!cards || cards.leafCap !== leafCap || cards.woodCap !== woodCap) {
      cards?.dispose()
      cards = new CardBatch(scene, leafAtlas, bark, leafCap, woodCap)
    }
  }

  function bake() {
    impostorAtlas = new ImpostorAtlas(budget.tier >= 3 ? 384 : 256)
    impostorAtlas.bake(renderer, leafAtlas, bark)
    impostors = new ImpostorBatch(scene, impostorAtlas, 4096)
    const hills = hillTreeSites()
    hillImpostors = new ImpostorBatch(scene, impostorAtlas, hills.length, true)
    hillCount = hillImpostors.fill(hills.map(site => {
      const pine = site.seed > .8
      return {x: site.x, y: site.y, z: site.z, height: site.height, spread: site.height * (pine ? .2 : .36),
        cell: pine ? ATLAS_COLUMNS + 2 : site.seed > .5 ? ATLAS_COLUMNS : 0, flip: site.seed * 7 % 1 > .5,
        tint: jitter(site.seed, .3).multiplyScalar(.7)}
    }))
    hillImpostors.mesh.frustumCulled = false
    scenery = new Scenery(scene)
    litter = new LeafLitter(scene, (x, z) => context.ground(x, z, 60))
    rebuild()
    ready = true
  }

  function setTakeover(on: boolean) {
    if (active === on) return
    active = on
    setCanopyTakeover(scene, on)
  }

  function hideAll() {
    cards?.hide()
    if (impostors) impostors.mesh.visible = false
    if (hillImpostors) hillImpostors.mesh.visible = false
    scenery?.update(false)
    litter?.update(false)
  }

  function clearSolids() {
    for (const handle of solids.values()) handle.remove()
    solids.clear()
    lastSolids.set(Infinity, 0)
  }

  function updateSolids(x: number, z: number) {
    if (Math.hypot(x - lastSolids.x, z - lastSolids.y) < 5) return
    lastSolids.set(x, z)
    const keep = new Set(nearest(standGrid, x, z, SOLID_POOL, SOLID_RADIUS).map(i => standIndex[i]))
    for (const [index, handle] of solids) if (!keep.has(index)) { handle.remove(); solids.delete(index) }
    for (const index of keep) {
      if (solids.has(index)) continue
      const {tree, trunk} = entries[index]
      solids.set(index, context.addSolid({x: tree.x, z: tree.z, w: trunk, d: trunk, h: Math.min(4.5, tree.height * .4), shape: 'cylinder', y: tree.y}))
    }
  }

  const modelOf = (index: number) => {
    let model = models.get(index)
    if (!model) {
      model = buildCardModel(entries[index].tree)
      if (models.size > world.cardTrees * 2.5) models.delete(models.keys().next().value!)
      models.set(index, model)
    }
    return model
  }
  const shrubCell = (shrub: RegionalShrub) => [3, 4, 7, 3][shrub.id % 4]
  const shrubOf = (index: number) => {
    let cards = shrubModels.get(index)
    if (!cards) {
      const s = shrubs[index]
      cards = buildShrubModel(s.x, s.y, s.z, s.size, s.rise, relative(s.tint, .4), s.id * .618 % 1, shrubCell(s))
      if (shrubModels.size > shrubLimits.cap * 2.5) shrubModels.delete(shrubModels.keys().next().value!)
      shrubModels.set(index, cards)
    }
    return cards
  }

  function updateCards(camera: T.PerspectiveCamera) {
    const p = camera.position
    camera.getWorldDirection(direction)
    if (!dirty && p.distanceToSquared(lastCards) < 4 && direction.dot(lastDirection) > .996) return false
    lastCards.copy(p)
    lastDirection.copy(direction)
    camera.updateMatrixWorld()
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection)
    const visible = (tree: CanopyTree, radius: number) => {
      const d2 = (tree.x - p.x) ** 2 + (tree.z - p.z) ** 2
      // Near trees stay cards even behind the camera: they cast the shadows that fall into view.
      if (d2 < 1225) return true
      sphere.center.set(tree.x, tree.y + tree.height * .55, tree.z)
      sphere.radius = radius
      return frustum.intersectsSphere(sphere)
    }
    // A generous margin keeps the trees just outside the view as cards, so a
    // turn of the head shows no impostor-to-card swap at the screen edge.
    const nextCards = pickCards(grid, p.x, p.z, world.cardTrees, world.cardRange, cardSet,
      i => visible(entries[i].tree, Math.max(entries[i].tree.height * .85, entries[i].tree.spread * 2.2)))
    const nextShrubs = pickCards(shrubGrid, p.x, p.z, shrubLimits.cap, shrubLimits.range, shrubSet, i => {
      const s = shrubs[i]
      sphere.center.set(s.x, s.y + s.rise * .5, s.z)
      sphere.radius = s.size + s.rise
      return frustum.intersectsSphere(sphere)
    })
    const changed = dirty || nextCards.length !== cardSet.size || nextCards.some(i => !cardSet.has(i)) ||
      nextShrubs.length !== shrubSet.size || nextShrubs.some(i => !shrubSet.has(i))
    if (!changed) return false
    cardSet = new Set(nextCards)
    shrubSet = new Set(nextShrubs)
    const fill = cards!.fill(nextCards.map(modelOf), nextShrubs.map(shrubOf))
    cardCount = nextCards.length
    shrubCount = nextShrubs.length
    void fill
    return true
  }

  const site = (tree: CanopyTree, flip: boolean): ImpostorSite => ({
    x: tree.x, y: tree.y, z: tree.z, height: tree.height, spread: tree.spread,
    cell: (tree.variant * ATLAS_COLUMNS) + canopyForms.indexOf(tree.form), flip, tint: tree.tint,
  })

  function updateImpostors(camera: T.PerspectiveCamera, cardsChanged: boolean) {
    const p = camera.position
    if (!dirty && !cardsChanged && p.distanceToSquared(lastImpostors) < 64) return
    lastImpostors.copy(p)
    const range = Math.max(world.impostorRange * 1.6, 420) + Math.max(0, p.y - 20) * 3
    const next = pickImpostors(grid, p.x, p.z, range, impostorSet, cardSet)
    impostorSet = new Set(next)
    const list = next.map(i => site(entries[i].tree, entries[i].tree.seed * 13 % 1 > .5))
    // Shrubs past the card range stand in as small dogwood and redbud impostors.
    const shrubRange = Math.min(range, 260)
    shrubGrid.near(p.x, p.z, shrubRange, index => {
      if (shrubSet.has(index)) return
      const s = shrubs[index]
      list.push({x: s.x, y: s.y, z: s.z, height: s.rise * 1.45 + .4, spread: s.size * 1.1,
        cell: shrubCell(s), flip: s.id % 2 === 0, tint: relative(s.tint, .4)})
    })
    impostorCount = impostors!.fill(list)
  }

  function applyBudget(next: RealismBudget) {
    const before = world
    budget = next
    world = next.world
    shrubLimits = shrubBudget(next.tier)
    if (next.tier === 0) {
      hideAll()
      clearSolids()
      setTakeover(false)
      setRegionalGroundDetail(0)
      return
    }
    if (ready && (before.standTrees !== world.standTrees || before.cardTrees !== world.cardTrees)) {
      clearSolids()
      rebuild()
    }
    if (ready) ensureBatches()
    dirty = true
  }

  const module: WorldModule & {debug(): unknown} = {
    /** ?verify debugging: the baked impostor atlas and batches. */
    debug: () => ({atlas: impostorAtlas, impostors, hillImpostors, cards, scenery, renderer}),
    update(frame: WorldFrame) {
      if (budget.tier === 0) return
      if (!ready) {
        bake()
        ensureBatches()
      }
      if (!frame.outdoor) {
        hideAll()
        return
      }
      setTakeover(true)
      setRegionalGroundDetail(1)
      const camera = frame.camera
      cards!.time.value = frame.time
      const cardsChanged = updateCards(camera)
      updateImpostors(camera, cardsChanged)
      dirty = false
      impostors!.mesh.visible = impostorCount > 0
      hillImpostors!.mesh.visible = hillCount > 0
      cards!.leaves.visible = cards!.leaves.count > 0
      cards!.wood.visible = cards!.wood.count > 0
      scenery!.update(true)
      litter!.update(true)
      updateSolids(frame.player.x, frame.player.z)
    },
    stats: () => ({
      loading: budget.tier > 0 && !ready,
      trees: cardCount,
      impostors: impostorCount,
      shrubs: shrubCount,
      hillTrees: hillCount,
      stands: standIndex.length,
      solids: solids.size,
      takeover: active,
    }),
    setBudget: applyBudget,
    dispose() {
      clearSolids()
      setTakeover(false)
      setRegionalGroundDetail(0)
      cards?.dispose()
      impostors?.dispose()
      hillImpostors?.dispose()
      impostorAtlas?.dispose()
      scenery?.dispose()
      litter?.dispose()
      leafAtlas.dispose()
      bark.dispose()
      models.clear()
      shrubModels.clear()
    },
  }
  return module
}
