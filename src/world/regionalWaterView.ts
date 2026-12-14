import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../core/time'
import { lakeWave, northLake, northLakeLaunch, type RegionalWater } from '../systems/regionalWater'
import { waterBodies, waterBodyAt, waterBottom, waterMargin, waterOutline, type WaterBody, type WaterBodyId } from '../systems/waterBodies'
import { maxWaterRipples, realisticReflectionUniforms, realisticWaterGeometry, realisticWaterMaterial, syncWaterReflections,
  waterDetailBus, waterDetailLevel, waterSky, waterDetailOverride, waterGeometry, waterMaterial, waterMeshOrigin,
  type RealisticWaterUniforms, type WaterDetailLevel, type WaterDetailTier, type WaterReflectionProbe, type WaterRippleUniforms } from './waterSurfaces'
import { WaterPlanarReflection, type WaterPlanarStats } from './waterPlanar'

const TAU = Math.PI * 2
const radials = 64
const visibleRadius = 570
const marineRange = 59
const launchZ = northLakeLaunch.z
const launchX = northLakeLaunch.x
const splashSlots = 4
const splashDroplets = 8
const splashLifetime = .46

export function northLakeVisible(x: number, z: number) {
  return (x - northLake.x) ** 2 + (z - northLake.z) ** 2 < visibleRadius ** 2
}

export function waterTerrainGeometry(bodies: readonly WaterBody[]) {
  const holes = bodies.map(body => ({origin: waterMeshOrigin(body), outline: waterOutline(body, radials)}))
  // The divided ground keeps depth precision near all playable streets and cuts
  // the real basin opening instead of layering water over solid terrain.
  const edge = 4700, span = edge
  const tiles: T.ShapeGeometry[] = []
  for (let y = -edge; y < edge; y += span) for (let x = -edge; x < edge; x += span) {
    const shape = new T.Shape()
    shape.moveTo(x, y)
    shape.lineTo(x + span, y)
    shape.lineTo(x + span, y + span)
    shape.lineTo(x, y + span)
    shape.closePath()
    for (const {origin, outline} of holes) {
      if (origin.x < x || origin.x >= x + span || -origin.z < y || -origin.z >= y + span) continue
      const hole = new T.Path()
      for (const [index, point] of outline.entries()) {
        if (index === 0) hole.moveTo(point.x, -point.z)
        else hole.lineTo(point.x, -point.z)
      }
      hole.closePath()
      shape.holes.push(hole)
    }
    tiles.push(new T.ShapeGeometry(shape))
  }
  const geometry = mergeGeometries(tiles)!
  for (const tile of tiles) tile.dispose()
  return geometry
}

export function lakeTerrainGeometry() {
  return waterTerrainGeometry([waterBodies.northLake])
}

interface Board { x: number; y: number; z: number; w: number; h: number; d: number; tint: number }

function joinBoards(boards: Board[]) {
  const shapes = boards.map(({x, y, z, w, h, d, tint}) => {
    const geometry = new T.BoxGeometry(w, h, d).translate(x, y, z)
    const color = new T.Color(tint)
    const values = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) color.toArray(values, i)
    geometry.setAttribute('color', new T.BufferAttribute(values, 3))
    return geometry
  })
  const mesh = mergeGeometries(shapes)!
  shapes.forEach(geometry => geometry.dispose())
  return mesh
}

function launchDock() {
  const boards: Board[] = []
  for (let i = 0; i < 40; i++) {
    boards.push({ x: 0, y: .195 + .0035 * i, z: -.2 - i * .389, w: 2.57, h: .15, d: .377,
      tint: [0x8e674a, 0x7a573e, 0xa67855, 0x977051, 0x92735f][i % 5] })
  }
  for (const x of [-1.19, 1.19]) {
    for (const z of [-2.3, -6.1, -9.9, -14]) {
      boards.push({ x, y: -.47, z, w: .21, h: 2.38, d: .21, tint: 0x643e27 })
      boards.push({ x, y: .727, z, w: .26, h: .08, d: .26, tint: 0x886749 })
      boards.push({ x, y: .611, z, w: .225, h: .105, d: .225, tint: 0xe8b35d })
    }
  }
  for (const z of [-12.63,-12.05]) {
    boards.push({x:-1.31,y:.01,z,w:.068,h:1.86,d:.068,tint:0x9facaa})
    boards.push({x:-1.15,y:.914,z,w:.36,h:.068,d:.068,tint:0xb1bbaf})
    boards.push({x:-.99,y:.656,z,w:.068,h:.52,d:.068,tint:0x7c9190})
  }
  for (const y of [-.71,-.43,-.15,.13]) {
    boards.push({x:-1.31,y,z:-12.34,w:.088,h:.058,d:.58,tint:0x849997})
  }
  const geometry = joinBoards(boards)
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true }))
}

function kayakGeometry() {
  const geometry = new T.SphereGeometry(1, 16, 9)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  const hull = new T.Color(0xbd5626), deck = new T.Color(0xf09b37), trim = new T.Color(0xf2c266)
  const vertex = geometry.attributes.position
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i), y = vertex.getY(i), z = vertex.getZ(i)
    vertex.setXYZ(i, x * .53 * (1 - .52 * Math.abs(z)), y * (y > 0 ? .10 : .19), z * 1.95)
    const color = Math.abs(y) < .24 ? trim : y > 0 ? deck : hull
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function faunaGeometry() {
  const parts: T.BufferGeometry[] = []
  const add = (source: T.BufferGeometry, turtle: boolean, tint: number) => {
    const shape = source.index ? source.toNonIndexed() : source
    const count = shape.getAttribute('position').count
    const colors = new Float32Array(count * 3), color = new T.Color(tint)
    shape.setAttribute('faunaKind', new T.Float32BufferAttribute(new Float32Array(count).fill(Number(turtle)), 1))
    if (!shape.hasAttribute('uv')) shape.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(count * 2), 2))
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
    shape.setAttribute('color', new T.BufferAttribute(colors, 3))
    parts.push(shape)
    if (source !== shape) source.dispose()
  }
  add(new T.SphereGeometry(1, 6, 4).scale(.085, .11, .31), false, 0xd9d7cc)
  const fin = new T.BufferGeometry()
  fin.setAttribute('position', new T.Float32BufferAttribute([
    0, 0, -.23, 0, .14, -.49, 0, -.14, -.49,
    0, .08, -.09, 0, .19, -.21, 0, .065, -.24,
  ], 3))
  fin.computeVertexNormals()
  add(fin, false, 0xada684)

  add(new T.SphereGeometry(1, 7, 4).scale(.26, .137, .33), true, 0x61713e)
  add(new T.SphereGeometry(1, 5, 3).scale(.101, .083, .14).translate(0,.017,.34), true, 0x91a368)
  for (const side of [-1, 1]) {
    add(new T.SphereGeometry(1, 4, 2).scale(.118,.023,.058).translate(side*.245,-.043,.09), true, 0x759255)
    add(new T.SphereGeometry(1, 4, 2).scale(.086,.021,.04).translate(side*.19,-.052,-.19), true, 0x79915b)
  }
  const geometry = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return geometry
}

function faunaMaterial() {
  const material = new T.MeshLambertMaterial({side: T.DoubleSide, vertexColors: true})
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float faunaKind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float turtle = gl_InstanceID<2?1.0:0.0;
      if (abs(faunaKind-turtle)>.5) transformed=vec3(0.0);`)
  }
  material.customProgramCacheKey = () => 'water-fauna-v1'
  return material
}

function shaftsGeometry() {
  return new T.PlaneGeometry(1, 1)
}

function shaftsMaterial() {
  return new T.ShaderMaterial({
    uniforms: { light: { value: 1 } },
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 beam;
      void main() {
        beam=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader: `
      varying vec2 beam;
      uniform float light;
      void main() {
        float core=pow(max(0.0,1.0-abs(beam.x-.5)*2.0),5.0);
        float falloff=1.0-smoothstep(.23,1.0,1.0-beam.y);
        gl_FragColor=vec4(vec3(.34,.65,.61),core*falloff*light*.12);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

type BasinView = {
  root: T.Group
  floor: T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  surface: T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  beds: T.BufferGeometry[]
  tops: T.BufferGeometry[]
  floors: T.ShaderMaterial[]
  water: T.ShaderMaterial[]
  /** Realistic tier, built the first time it is shown. */
  real?: { top: T.ShaderMaterial; bed: T.ShaderMaterial; geometry: T.BufferGeometry; reflections: RealisticWaterUniforms }
}

/** Planar reflection reaches the nearest body within this many metres. */
const planarRange = 160

export interface WaterDetailStats {
  level: WaterDetailLevel
  realistic: string[]
  planarBody: WaterBodyId | null
  planar: WaterPlanarStats | null
}

export type WaterCameraClip = (x: number, y: number, z: number, toX: number, toY: number, toZ: number) => number
export interface WaterVisualContext { room?: string; wake?: {x: number; z: number; speed: number; yaw?: number} }
type Splash = { body: WaterBodyId | null; x: number; y: number; z: number; time: number; strength: number; heading: number }

function visualWave(body: WaterBody, x: number, z: number, time: number) {
  if (body.id === 'northLake') return lakeWave(x, z, time)
  const strength = body.shape.kind === 'rect' ? .028 : body.id === 'colerCreek' ? .36 : .61
  const edge = clamp(waterMargin(body, x, z) * .09143, 0, 1)
  return strength * edge * (.062 * Math.sin(x * .29 + z * .19 + time * 1.55) + .035 * Math.sin(x * -.22 + z * .48 - time * 1.25))
}

const views = [waterBodies.museumPond,waterBodies.colerCreek,waterBodies.memorialPool,waterBodies.commonsPool]

function waterVisible(body: WaterBody, x: number, z: number) {
  if (body.id === 'northLake') return northLakeVisible(x,z)
  if (body.id === 'museumPond') return Math.hypot(x-329,z+751)<420
  if (body.id === 'memorialPool') return Math.hypot(x-1700,z+405)<200
  return body.id === 'colerCreek' && x>-1340 && x<-845 && z>810 && z<1275
}

export class RegionalWaterView {
  readonly root = new T.Group()
  private readonly basins = new Map<WaterBodyId, BasinView>()
  private readonly rings: WaterRippleUniforms = {
    entries: {value: Array.from({length: maxWaterRipples}, () => new T.Vector4())},
    active: {value: 0},
  }
  private nextRing = 0
  private clock = 0
  private lastWake = -Infinity
  private active: WaterBodyId | null = null
  private submerged: WaterBody | undefined
  private climbing = false
  private nextSplash = 0
  private readonly splashBursts: Splash[] = Array.from({length:splashSlots}, () => ({
    body:null,x:0,y:0,z:0,time:-Infinity,strength:0,heading:0,
  }))
  private readonly dock = launchDock()
  private readonly kayak = new T.Mesh(kayakGeometry(), new T.MeshLambertMaterial({ vertexColors: true }))
  private readonly fish = new T.InstancedMesh(faunaGeometry(), faunaMaterial(), 21)
  private readonly shafts = new T.InstancedMesh(shaftsGeometry(), shaftsMaterial(), 7)
  private readonly droplets = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({
    transparent:true,opacity:.82,depthWrite:false,forceSinglePass:true,
  }),splashSlots*splashDroplets)
  private readonly poseMatrix = new T.Object3D()
  private readonly aim = new T.Vector3()
  private readonly eye = new T.Vector3()
  private readonly desiredEye = new T.Vector3()
  private readonly fog = new T.Fog(0x315b60, 1.1, 39)
  private readonly deepDay = new T.Color(0x376b71)
  private readonly deepNight = new T.Color(0x14272e)
  private readonly urlDetail = waterDetailOverride()
  private requested: WaterDetailLevel = 0
  private probe: WaterReflectionProbe | null = null
  private planar: WaterPlanarReflection | null = null
  private planarBody: WaterBody | undefined
  private planarFrame = 0
  private renderer: T.WebGLRenderer | undefined
  private readonly grabRenderer = (renderer: T.WebGLRenderer) => { this.renderer = renderer }
  /** Realistic-tier counters, also published as globalThis.__waterStats for captures. */
  readonly stats: WaterDetailStats = {level: 0, realistic: [], planarBody: null, planar: null}

  constructor(private readonly scene: T.Scene) {
    this.root.name = 'Lake Bella Vista / recreation'
    this.root.visible = false
    this.build(waterBodies.northLake, this.root)
    this.dock.position.set(launchX, 0, launchZ)
    this.fish.frustumCulled = this.shafts.frustumCulled = false
    this.kayak.visible = this.fish.visible = this.shafts.visible = false
    this.droplets.name = 'Water splash droplets'
    this.droplets.visible = this.droplets.frustumCulled = false
    this.droplets.renderOrder = 11
    this.droplets.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.scene.add(this.droplets)
    for (let i = 0; i < this.fish.count; i++) {
      this.fish.setColorAt(i, new T.Color(i < 2 ? 0xf0e4ad : i % 3 === 0 ? 0xc8a96b : i % 3 === 1 ? 0x9eaa87 : 0x789b88))
    }
    this.root.add(this.dock, this.kayak)
    waterSky.watch(scene)
    if (this.urlDetail !== null) this.setDetail(this.urlDetail)
    ;(globalThis as {__waterStats?: WaterDetailStats}).__waterStats = this.stats
  }

  /**
   * Water tier: 'off'/'low'/0 keeps the shipped look (the default until this
   * is called); 'medium'/1 adds the realistic surface with sky reflection;
   * 'high'/2 adds the local probe when one is passed; 'ultra'/3 adds a planar
   * reflection of the nearest body. The software renderer, the museum
   * overview and the indoor pool always keep the shipped look. A `?water=`
   * URL value wins over the tier passed here. The tier and probe are shared
   * with the square fountain through waterDetailBus.
   */
  setDetail(tier: WaterDetailTier, probe: WaterReflectionProbe | null = null) {
    this.requested = waterDetailLevel(tier)
    this.probe = probe
    if (probe?.renderer) this.renderer = probe.renderer
    const level = this.detail
    if (level < 3 && this.planar) {
      this.planar.dispose()
      this.planar = null
    }
    this.stats.level = level
    waterDetailBus.set(level, this.probe)
  }

  get detail(): WaterDetailLevel { return this.urlDetail ?? this.requested }

  private build(body: WaterBody, root = new T.Group()) {
    const beds = [waterGeometry(body,true,false), waterGeometry(body,true,true)]
    const tops = [waterGeometry(body,false,false), waterGeometry(body,false,true)]
    const floors = [waterMaterial(body,true,false,this.rings), waterMaterial(body,true,true,this.rings)]
    const water = [waterMaterial(body,false,false,this.rings), waterMaterial(body,false,true,this.rings)]
    if (body.id === 'museumPond') {
      tops.push(waterGeometry(body,false,true,true))
      water.push(waterMaterial(body,false,true,this.rings,true))
    }
    const floor = new T.Mesh(beds[0],floors[0]), surface = new T.Mesh(tops[0],water[0])
    const origin = waterMeshOrigin(body)
    floor.position.set(origin.x,0,origin.z)
    surface.position.copy(floor.position)
    floor.name = body.name + ' / basin'
    surface.name = body.name + ' / surface'
    surface.renderOrder = 10
    root.name = body.name + ' / water'
    root.add(floor,surface)
    const basin = {root,floor,surface,beds,tops,floors,water}
    this.basins.set(body.id,basin)
    this.scene.add(root)
    return basin
  }

  private matrix(mesh: T.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    rx = 0, ry = 0, rz = 0) {
    const pose = this.poseMatrix
    pose.position.set(x, y, z)
    pose.rotation.set(rx, ry, rz)
    pose.scale.set(sx, sy, sz)
    pose.updateMatrix()
    mesh.setMatrixAt(index, pose.matrix)
  }

  splash(x: number, z: number, strength = 1, body?: WaterBody, heading = 0) {
    if (![x,z,strength].every(Number.isFinite) || strength <= 0) return
    this.rings.entries.value[this.nextRing].set(x,z,this.clock,Math.min(strength,1))
    this.nextRing = (this.nextRing + 1) % maxWaterRipples
    this.rings.active.value = 1
    if (!body || waterMargin(body,x,z) < 0) return
    const burst = this.splashBursts[this.nextSplash]
    burst.body = body.id
    burst.x = x
    burst.y = body.surface + visualWave(body,x,z,this.clock)
    burst.z = z
    burst.time = this.clock
    burst.strength = Math.min(strength,1)
    burst.heading = heading
    this.nextSplash = (this.nextSplash + 1) % splashSlots
  }

  private drawSplash(body: WaterBody | undefined, eye: T.Vector3, time: number, light: number, software: boolean) {
    this.droplets.visible = false
    if (!body || this.submerged) return
    let count = 0
    for (const burst of this.splashBursts) {
      const age = time - burst.time
      if (burst.body !== body.id || age < 0 || age >= splashLifetime ||
        (eye.x-burst.x)**2 + (eye.z-burst.z)**2 > 20**2) continue
      const droplets = software ? 5 : splashDroplets
      const force = .5 + burst.strength
      for (let i = 0; i < droplets; i++) {
        const angle = burst.heading + i * 2.39996
        const speed = (.36 + (i % 4) * .23) * force
        const rise = (1.05 + (i % 5) * .28) * force
        const height = .05 + age * (rise - age * 4.9)
        if (height <= 0) continue
        const trail = .06 + age * speed
        const size = (.029 + i % 3 * .012) * force * (1-age/splashLifetime)
        this.matrix(this.droplets,count++,burst.x+Math.sin(angle)*trail,burst.y+height,burst.z+Math.cos(angle)*trail,
          size,size*(1.28+Math.abs(rise-age*9.8)*.23),size,Math.PI*.14,angle)
      }
    }
    if (!count) return
    this.droplets.count = count
    this.droplets.material.color.setRGB(.66*light,.84*light,.91*light)
    this.droplets.instanceMatrix.needsUpdate = true
    this.droplets.visible = true
  }

  private bodyFor(water: RegionalWater) {
    return water.mode ? water.currentBody ?? waterBodies.northLake : undefined
  }

  camera(camera: T.PerspectiveCamera, water: RegionalWater, time: number, alpha: number, yaw: number, pitch: number,
    snap: boolean, dt: number, clip?: WaterCameraClip) {
    const pose = water.sample(alpha)
    const body = this.bodyFor(water) ?? waterBodies.northLake
    const level = body.surface
    const wave = visualWave(body,pose.x,pose.z,time)
    const beneath = !!water.mode && water.mode !== 'kayak' && pose.y < level - .38
    const craft = water.mode === 'kayak'
    const underwaterBoom = body.id==='replicaWater'&&!body.room ? .73 : .19
    const back = beneath ? underwaterBoom : craft ? 4.8 : body.room ? 2.75 : 3.4
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const ceiling = level - .19
    const floor = Math.min(ceiling,waterBottom(body,pose.x,pose.z)+.29)
    const eyeY = beneath ? clamp(pose.y+.23,floor,ceiling) :
      level + wave + (craft ? 1.95 : 1.48) + Math.max(-.31, pitch * back * .71)
    this.desiredEye.set(pose.x - sin * back, eyeY, pose.z - cos * back)
    if (snap || (this.eye.y < level - .08) !== beneath) this.eye.copy(this.desiredEye)
    else this.eye.lerp(this.desiredEye, -Math.expm1(-17 * dt))
    if (beneath) {
      const eyeFloor = Math.min(ceiling,waterBottom(body,this.eye.x,this.eye.z)+.29)
      this.eye.y = clamp(this.eye.y,eyeFloor,ceiling)
    }
    if (clip) {
      // Start underwater sweeps inside the swimmer's clear collision sphere.
      const fromY = beneath ? pose.y + .06 : level + .42
      const fraction = clip(pose.x,fromY,pose.z,this.eye.x,this.eye.y,this.eye.z)
      const factor = Number.isFinite(fraction) ? clamp(fraction,0,1) : 1
      this.eye.set(pose.x+(this.eye.x-pose.x)*factor,fromY+(this.eye.y-fromY)*factor,pose.z+(this.eye.z-pose.z)*factor)
    }
    camera.position.copy(this.eye)
    const aimDistance = beneath ? 3.9 : 1.85
    this.aim.set(pose.x + sin * aimDistance, beneath ? this.eye.y - pitch * 3.8 : level + .58 - pitch * 1.3, pose.z + cos * aimDistance)
    camera.up.set(0, 1, 0)
    camera.lookAt(this.aim)
  }

  private present(body: WaterBody, visible: boolean, time: number, brightness: number, wet: number, software: boolean,
    overview = false) {
    const basin = this.basins.get(body.id)
    if (!visible) {
      if (basin) basin.root.visible = false
      return
    }
    const view = basin ?? this.build(body)
    const {root,floor,surface,beds,tops,floors,water} = view
    root.visible = true
    floor.visible = !overview
    if (this.detail > 0 && !software && !overview && !body.room) {
      this.presentRealistic(body,view,time,brightness,wet)
      return
    }
    if (surface.onBeforeRender === this.grabRenderer) surface.onBeforeRender = T.Mesh.prototype.onBeforeRender
    const lod = Number(software)
    floor.geometry = beds[lod]
    floor.material = floors[lod]
    surface.geometry = tops[overview ? 2 : lod]
    surface.material = water[overview ? 2 : lod]
    for (const material of overview ? [surface.material] : [floor.material,surface.material]) {
      material.uniforms.time.value = time
      material.uniforms.daylight.value = brightness
      material.uniforms.wet.value = wet
    }
  }

  private presentRealistic(body: WaterBody, view: BasinView, time: number, brightness: number, wet: number) {
    const real = view.real ??= (() => {
      const reflections = realisticReflectionUniforms()
      return {
        reflections, geometry: realisticWaterGeometry(body,false),
        top: realisticWaterMaterial(body,false,this.rings,reflections), bed: realisticWaterMaterial(body,true,this.rings),
      }
    })()
    view.floor.geometry = view.beds[0]
    view.floor.material = real.bed
    view.surface.geometry = real.geometry
    view.surface.material = real.top
    view.surface.onBeforeRender = this.grabRenderer
    const level = this.detail
    const probe = level >= 2 ? this.probe?.texture ?? null : null
    const planar = level >= 3 && this.planar ? this.planar.target.texture : null
    syncWaterReflections(real.top,this.scene.environment,probe,planar)
    real.reflections.probeWeight.value = this.probe?.weight ?? 1
    if (this.probe?.maxLod) real.reflections.probeLod.value = this.probe.maxLod
    if (planar && this.planar) {
      real.reflections.planarMatrix.value = this.planar.matrix
      real.reflections.planarWeight.value = this.planarBody === body && this.planar.ready ? 1 : 0
    }
    for (const material of [real.bed,real.top]) {
      material.uniforms.time.value = time
      material.uniforms.daylight.value = brightness
      material.uniforms.wet.value = wet
    }
    this.stats.realistic.push(body.id)
  }

  private choosePlanar(camera: T.Camera) {
    this.planarBody = undefined
    if (this.detail < 3) return
    let best = planarRange
    const {x, y, z} = camera.position
    for (const body of [waterBodies.northLake, ...views]) {
      const view = this.basins.get(body.id)
      if (body.room || !view?.root.visible || view.surface.material !== view.real?.top || y <= body.surface + .05) continue
      const gap = Math.max(0, -waterMargin(body,x,z))
      if (gap < best) { best = gap; this.planarBody = body }
    }
    if (this.planarBody) this.planar ??= new WaterPlanarReflection()
  }

  private fauna(body: WaterBody, eye: T.Vector3, time: number, brightness: number, wet: number, underwater: boolean, software: boolean) {
    const north = body.id === 'northLake'
    const creek = body.id === 'colerCreek'
    const origin = waterMeshOrigin(body)
    const near = north ? Math.hypot(eye.x-launchX,eye.z-(launchZ-37))<marineRange :
      creek ? Math.hypot(eye.x-origin.x+51,eye.z-origin.z-32)<65 :
      Math.hypot(eye.x-319,eye.z+653)<72
    if (!body.room && near && (underwater || !software || eye.y<6)) {
      const group = this.basins.get(body.id)?.root
      if (group && this.fish.parent!==group) group.add(this.fish)
      this.fish.visible = true
      this.fish.count = creek ? 5 : software ? 9 : 21
      for (let i = 0; i < this.fish.count; i++) {
        const school = i % 3, turtle = i < 2
        const a = time * (turtle ? .15 : .25 + school * .09) + i * .69
        const centerX = north ? launchX + [0,-11.2,13.7][school] : creek ? -1083 - school * 8 : 315-school*12.4
        const centerZ = north ? launchZ - [23,35,44][school] : creek ? 1043 + school * 5.2 : -657-school*3.7
        const x = centerX+Math.cos(a)*(creek ? 1.1 : 2.6+school*1.28)
        const z = centerZ+Math.sin(a)*(creek ? .55 : 2+school*1.15)
        const floor = waterBottom(body,x,z)
        const depth = creek ? .16 : turtle ? .66 : .79 + school*.55
        const y = Math.min(body.surface-.10,Math.max(floor+.17,body.surface-depth+Math.sin(a*1.7+i)*.12))
        const scale = (creek ? .42 : .84) + i % 7 * .06
        this.matrix(this.fish,i,x,y,z,scale,scale,scale,0,Math.atan2(-Math.sin(a),Math.cos(a))+Math.sin(a*9)*.11,0)
      }
      this.fish.instanceMatrix.needsUpdate = true
    } else this.fish.visible = false

    this.shafts.visible = underwater && brightness > .38 && wet < .86
    if (!this.shafts.visible) return
    const group = this.basins.get(body.id)?.root
    if (group && this.shafts.parent!==group) group.add(this.shafts)
    this.shafts.count = software ? 3 : 7
    this.shafts.material.uniforms.light.value = brightness * (1-wet*.81) * (body.room ? .45 : 1)
    for (let i = 0; i < this.shafts.count; i++) {
      const x = eye.x + Math.sin(i*2.4)*(body.room ? .9+i*.55 : 3+i*2)
      const z = eye.z + Math.cos(i*2.4)*(body.room ? 1.2+i*.35 : 4+i*1.73)
      const height = Math.min(8,Math.max(.15,body.surface-waterBottom(body,x,z)))
      this.matrix(this.shafts,i,x,body.surface-height*.51,z,3.0+i*.32,height,1,.15,
        Math.atan2(eye.x-x,eye.z-z),.17+Math.sin(time*.4+i)*.09)
    }
    this.shafts.instanceMatrix.needsUpdate = true
  }

  update(camera: T.Camera, water: RegionalWater, time: number, alpha: number, night: number, wet: number, outdoor: boolean,
    software: boolean, context: WaterVisualContext = {}) {
    if (time < this.clock) {
      for (const entry of this.rings.entries.value) entry.w = 0
      for (const burst of this.splashBursts) burst.body = null
      this.lastWake = -Infinity
      this.climbing = false
    }
    this.clock = time
    this.stats.realistic.length = 0
    // Watch the sky probe every frame so its rebuilds are seen as they happen.
    if (this.detail > 0 && !software) waterSky.update(this.scene)
    else waterSky.idle()
    const position = camera.position
    const brightness = 1 - night * .81
    const active = this.bodyFor(water)
    const body = active ?? (outdoor ? (northLakeVisible(position.x,position.z) ? waterBodies.northLake :
      views.find(view => waterVisible(view,position.x,position.z))) : undefined)
    this.present(waterBodies.northLake,outdoor&&northLakeVisible(position.x,position.z),time,brightness,wet,software)
    for (const other of views) {
      const visible = other.room ? context.room === other.room : outdoor && waterVisible(other,position.x,position.z)
      const overview = software && other.id === 'museumPond' && position.y > other.surface + 9
      this.present(other,visible,time,other.room ? .94 : brightness,other.room ? 0 : wet,software,overview)
    }
    this.choosePlanar(camera)
    this.stats.planarBody = this.planarBody?.id ?? null
    this.dock.visible = this.root.visible && Math.hypot(position.x-launchX,position.z-launchZ)<145
    this.submerged = active && water.mode!=='kayak' && position.y<active.surface-.08 ? active : undefined
    if (this.submerged) {
      const underLight = this.submerged.room ? .85 : brightness * (1 - wet * .43)
      this.fog.color.copy(this.deepNight).lerp(this.deepDay,underLight)
      this.fog.far = this.submerged.room ? 31 : this.submerged.id === 'colerCreek' ? 21 : 43
    }
    if (body) this.fauna(body,position,time,body.room ? .9 : brightness,body.room ? 0 : wet,!!this.submerged,software)
    else this.fish.visible = this.shafts.visible = false

    this.rings.active.value = Number(this.rings.entries.value.some(entry => entry.w>0 && time-entry.z>=0 && time-entry.z<2.1))
    const motion = context.wake
    if (motion && motion.speed>.35 && time-this.lastWake>.27 && waterBodyAt(motion.x,motion.z,context.room)) {
      this.splash(motion.x,motion.z,Math.min(.66,motion.speed*.21))
      this.lastWake = time
    }
    if (active && this.active!==active.id) {
      const root = this.basins.get(active.id)?.root
      if (root) root.add(this.kayak)
      this.splash(water.pose.x,water.pose.z,.82,active,water.pose.yaw)
    }
    this.active = active?.id ?? null
    this.kayak.visible = false
    const climbing = water.climbProgress > 0
    if (active) {
      const pose = water.sample(alpha)
      if (climbing && !this.climbing) this.splash(pose.x,pose.z,.58,active,pose.yaw)
      if (!this.submerged && !climbing && pose.speed>.27 && time-this.lastWake>(water.mode==='kayak'?.34:.24)) {
        const side = Math.sin(pose.stroke)>0 ? 1 : -1
        this.splash(pose.x+Math.cos(pose.yaw)*side*.45,pose.z-Math.sin(pose.yaw)*side*.45,
          Math.min(.68,.22+pose.speed*.12),active,pose.yaw)
        this.lastWake = time
      }
      if (water.mode === 'kayak') {
        const wave = visualWave(active,pose.x,pose.z,time)
        this.kayak.visible = true
        this.kayak.position.set(pose.x,pose.y+wave+.12,pose.z)
        this.kayak.rotation.set(wave*.38,pose.yaw,pose.roll+wave*.62,'YXZ')
      }
    }
    this.climbing = climbing
    this.drawSplash(body,position, time, body?.room ? .95 : Math.max(.39,brightness),software)
  }

  /** Replica water surfaces are streamed. Reuse the original recreational kayak and underwater fog. */
  updateReplica(camera:T.Camera,water:RegionalWater,alpha:number,night:number,wet:number){
    const body=water.currentBody??undefined
    this.submerged=water.submerged&&body&&camera.position.y<body.surface-.08?body:undefined
    if(this.submerged){
      const light=this.submerged.room? .85 : (1-night*.75)*(1-wet*.43)
      this.fog.color.copy(this.deepNight).lerp(this.deepDay,light)
      this.fog.far=this.submerged.room?31:39
    }
    this.kayak.visible=water.mode==='kayak'
    if(!this.kayak.visible)return
    if(this.kayak.parent!==this.scene)this.scene.add(this.kayak)
    const pose=water.sample(alpha)
    this.kayak.position.set(pose.x,pose.y+.12,pose.z)
    this.kayak.rotation.set(0,pose.yaw,pose.roll,'YXZ')
  }

  /** Ultra: refresh the planar capture on every second frame before the main pass. */
  private capturePlanar(camera: T.Camera) {
    const body = this.planarBody, planar = this.planar, renderer = this.renderer
    if (!body || !planar || !renderer || !(camera as T.PerspectiveCamera).isPerspectiveCamera || this.submerged) return
    if (planar.ready && this.planarFrame++ % 2 === 1) return
    const hidden: T.Object3D[] = []
    const captured = planar.capture(renderer,this.scene,camera as T.PerspectiveCamera,body.surface,() => {
      for (const view of this.basins.values()) if (view.root.visible) { view.root.visible = false; hidden.push(view.root) }
      if (this.droplets.visible) { this.droplets.visible = false; hidden.push(this.droplets) }
      return () => { for (const object of hidden) object.visible = true }
    })
    this.stats.planar = planar.stats
    // The capture is ready now; let this frame's surface use it.
    if (captured) {
      const real = this.basins.get(body.id)?.real
      if (real) real.reflections.planarWeight.value = 1
    }
  }

  render(camera: T.Camera, draw: () => void) {
    this.capturePlanar(camera)
    if (!this.submerged || camera.position.y >= this.submerged.surface - .08) {
      draw()
      return
    }
    const originalFog = this.scene.fog, originalBackground = this.scene.background
    this.scene.fog = this.fog
    if (this.submerged.id === 'replicaWater' && !this.submerged.room) this.scene.background = this.fog.color
    try { draw() } finally {
      this.scene.fog = originalFog
      this.scene.background = originalBackground
    }
  }
}
