import * as THREE from 'three'
import {campusBlocks} from './campuses'
import {isRegionalVenue, regionalVenues, type RegionalVenue} from './regionalVenues'
import {addInteriorBatches, addInteriorFloor, interiorArchitecture, interiorFinishes, interiorHeight, type InteriorDetail} from './interiorDetails'
import {mainInteriorDetails} from './interiorDetailMain'
import {civicInteriorDetails} from './interiorDetailCivic'
import {interiorPlanFor, interiorSolids} from './interiorPlan'
import {InteriorNavigation} from './interiorNavigation'
import {roomSigns} from './interiorSigns'
import {drawInteriorPeople} from './interiorPeople'
import {lightSoftwareWorldVertices} from './lowWorldLighting'
import type {Models} from '../entities/models'

export type Room = 'shop' | 'garage' | 'museum' | RegionalVenue
export type Point = { x: number; z: number }

export const spaces = {
  shop: { x: 6200, z: 6200, w: 14, d: 16, counter: { x: 0, z: -4 } },
  garage: { x: 6280, z: 6200, w: 20, d: 20, counter: { x: -4, z: -5 } },
  museum: { x: 6380, z: 6200, w: 24, d: 32, counter: { x: 0, z: -12 } },
  ...regionalVenues,
} as const

export const roomIds = Object.keys(spaces) as Room[]
export function isRoom(value: unknown): value is Room {
  return typeof value === 'string' && Object.hasOwn(spaces, value)
}

const box = new THREE.BoxGeometry(1, 1, 1)
const standard = new THREE.MeshLambertMaterial({ emissive: 0x272526 })
const quad = new THREE.PlaneGeometry(1, 1)
const wallPanel = new THREE.PlaneGeometry(1, 1, 1, 4)
const shading = new Float32Array(wallPanel.attributes.position.count * 3)
for (let i = 0; i < wallPanel.attributes.position.count; i++) {
  const height = wallPanel.attributes.position.getY(i) + .5
  const light = .76 + .24 * Math.min(1, height * 2)
  shading.set([light, light, light], i * 3)
}
wallPanel.setAttribute('color', new THREE.BufferAttribute(shading, 3))
const panelMaterial = new THREE.MeshLambertMaterial({ emissive: 0x211d19, vertexColors: true })
const softwarePanels = panelMaterial.clone()
lightSoftwareWorldVertices(softwarePanels)
const mats = new Map<number, THREE.MeshLambertMaterial>()
const mat = (color: number) => {
  let m = mats.get(color)
  if (!m) { m = new THREE.MeshLambertMaterial({ color, emissive: 0x232022 }); mats.set(color, m) }
  return m
}
type Part = [number, number, number, number, number, number, number]
function batch(parent: THREE.Group, parts: Part[]) {
  const m = new THREE.InstancedMesh(box, standard, parts.length)
  const transform = new THREE.Object3D(), color = new THREE.Color()
  for (let i = 0; i < parts.length; i++) {
    const [x, y, z, w, h, d, c] = parts[i]
    transform.position.set(x, y, z); transform.scale.set(w, h, d); transform.updateMatrix()
    m.setMatrixAt(i, transform.matrix); m.setColorAt(i, color.setHex(c))
  }
  m.receiveShadow = true
  parent.add(m)
}
type Panel = [x: number, y: number, z: number, w: number, h: number, yaw: number, color: number, pitch?: number]
function roomPanels(panels: readonly Panel[], software: boolean) {
  const mesh = new THREE.InstancedMesh(wallPanel, software ? softwarePanels : panelMaterial, panels.length)
  const transform = new THREE.Object3D(), color = new THREE.Color()
  for (let i = 0; i < panels.length; i++) {
    const [x,y,z,w,h,yaw,tint,pitch = 0] = panels[i]
    transform.position.set(x,y,z); transform.scale.set(w,h,1); transform.rotation.set(pitch,yaw,0)
    transform.updateMatrix()
    mesh.setMatrixAt(i,transform.matrix); mesh.setColorAt(i,color.setHex(tint))
  }
  mesh.name = 'Interior / walls, ceiling and door'
  return mesh
}

function roomEnvelope(room: Room, w: number, d: number, h: number, software: boolean) {
  const finish = interiorFinishes[room]
  const datum = w >= 27 ? 1.38 : .9
  const accent = new THREE.Color(finish.accent)
  const panels: Panel[] = []
  const wall = (x: number, z: number, span: number, yaw: number, tint: number) => {
    const lower = new THREE.Color(tint).lerp(accent, room === 'museum' ? .17 : .5).getHex()
    panels.push([x, datum / 2, z, span, datum, yaw, lower],
      [x, (h + datum) / 2, z, span, h - datum, yaw, tint])
  }
  wall(0, -d / 2, w, 0, finish.wall)
  wall(0, d / 2, w, Math.PI, finish.shade)
  wall(-w / 2, 0, d, Math.PI / 2, finish.shade)
  wall(w / 2, 0, d, -Math.PI / 2, finish.wall)
  panels.push([0, h, 0, w, d, 0, finish.ceiling, Math.PI / 2],
    [0, 1.25, d / 2 - .016, 2, 2.5, Math.PI, finish.accent])
  return roomPanels(panels, software)
}

function graphic(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  paint(g)
  const tx = new THREE.CanvasTexture(c)
  tx.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })
}
export function placard(overline: string, title: string, color: string, width: number, height: number) {
  const p = new THREE.Mesh(quad, graphic(768, 256, g => {
    g.fillStyle = '#182d32'; g.fillRect(0, 0, 768, 256)
    g.fillStyle = color; g.fillRect(0, 0, 14, 256)
    g.font = '600 35px monospace'; g.fillText(overline, 44, 80, 685)
    g.fillStyle = '#fff3d8'; g.font = 'bold 76px sans-serif'; g.fillText(title, 40, 192, 690)
  }))
  p.scale.set(width, height, 1)
  return p
}
const posterWidth = 384, posterHeight = 480
function poster(g: CanvasRenderingContext2D, title: string, index: number) {
  const colors = [
    ['#f0dfbd', '#f6a55e', '#aa594d', '#4b7773', '#263e45'],
    ['#d3dcd0', '#fbd17b', '#73a5a3', '#427984', '#204555'],
    ['#f4dfc4', '#ffbb76', '#cb825e', '#7d756b', '#445f65'],
  ][index % 3]
  g.fillStyle = colors[0]; g.fillRect(0, 0, 384, 480)
  g.save(); g.beginPath(); g.rect(22, 20, 340, 365); g.clip()
  g.fillStyle = colors[1]; g.beginPath(); g.arc(105 + index * 40, 103, 54, 0, Math.PI * 2); g.fill()
  for (let j = 0; j < 3; j++) {
    g.fillStyle = colors[2 + j]; g.beginPath(); g.moveTo(10, 220 + j * 45)
    g.bezierCurveTo(155, 60 + j * 95, 240, 270 - j * 2, 380, 105 + j * 67)
    g.lineTo(380, 410); g.lineTo(10, 410); g.fill()
  }
  g.fillStyle = colors[0]
  for (let j = 0; j < 6; j++) g.fillRect(72 + (j % 3) * 37, 294 + j * 12, 140 - j * 14, 2)
  g.restore(); g.fillStyle = colors[4]; g.font = 'bold 26px Georgia'; g.fillText(title, 23, 426, 335)
  g.font = '14px monospace'; g.fillText(`OZARK STUDIES  /  NO. 0${index + 1}`, 24, 456)
}

type GalleryPanel = {x: number; y: number; z: number; w: number; h: number; yaw: number; art: number; title: string}
function galleryPanels(panels: readonly GalleryPanel[]) {
  // Each image stays an independent mip chain in the texture array.
  const canvas = document.createElement('canvas')
  canvas.width = posterWidth; canvas.height = posterHeight
  const context = canvas.getContext('2d', {willReadFrequently: true})!
  const layerSize = posterWidth * posterHeight * 4
  const pixels = new Uint8Array(layerSize * panels.length)
  for (let i = 0; i < panels.length; i++) {
    poster(context, panels[i].title, panels[i].art)
    pixels.set(context.getImageData(0,0,posterWidth,posterHeight).data,i*layerSize)
  }
  const atlas = new THREE.DataArrayTexture(pixels,posterWidth,posterHeight,panels.length)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.minFilter = THREE.LinearMipmapLinearFilter
  atlas.magFilter = THREE.LinearFilter
  atlas.generateMipmaps = true
  atlas.needsUpdate = true
  const material = new THREE.MeshBasicMaterial({toneMapped: false})
  material.onBeforeCompile = shader => {
    shader.uniforms.galleryAtlas = {value: atlas}
    shader.vertexShader = 'varying vec2 galleryUv;\nflat varying float galleryLayer;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n galleryUv=vec2(uv.x,1.0-uv.y); galleryLayer=float(gl_InstanceID);')
    shader.fragmentShader = 'uniform highp sampler2DArray galleryAtlas;\nvarying vec2 galleryUv;\nflat varying float galleryLayer;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture(galleryAtlas,vec3(galleryUv,galleryLayer));')
  }
  material.customProgramCacheKey = () => 'museum-gallery-array'
  const mesh = new THREE.InstancedMesh(quad,material,panels.length)
  const transform = new THREE.Object3D()
  for (let i = 0; i < panels.length; i++) {
    const {x,y,z,w,h,yaw} = panels[i]
    transform.position.set(x,y,z); transform.scale.set(w,h,1); transform.rotation.y = yaw
    transform.updateMatrix(); mesh.setMatrixAt(i,transform.matrix)
  }
  mesh.computeBoundingSphere()
  mesh.name = 'Museum / gallery prints'
  return mesh
}

type Guard = { rig: THREE.Group; cone: THREE.Mesh; legs: THREE.InstancedMesh; x: number; z: number; yaw: number }
const legPose = new THREE.Object3D()
legPose.scale.set(.24, .83, .28)

function poseGuardLegs(legs: THREE.InstancedMesh, stride: number) {
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1
    legPose.position.set(side * .14, .43, 0)
    legPose.rotation.x = -side * stride
    legPose.updateMatrix()
    legs.setMatrixAt(i, legPose.matrix)
  }
  legs.instanceMatrix.needsUpdate = true
}

function guard(parent: THREE.Group): Guard {
  const rig = new THREE.Group()
  parent.add(rig)
  batch(rig, [
    [0, 1.19, 0, .53, .68, .34, 0x314e59], [0, .94, 0, .54, .08, .36, 0x19282b],
    [0, 1.73, 0, .35, .37, .34, 0xb47e65], [0, 1.91, 0, .41, .12, .39, 0x19353b],
    [0, 1.86, .19, .4, .05, .19, 0x19353b], [-.11, 1.35, .174, .08, .1, .015, 0xf4c96f],
    [-.33, 1.16, .02, .17, .54, .18, 0x314e59], [.33, 1.16, .02, .17, .54, .18, 0x314e59],
  ])
  const legs = new THREE.InstancedMesh(box, mat(0x26373f), 2)
  legs.frustumCulled = false
  legs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  poseGuardLegs(legs, 0)
  rig.add(legs)
  const wedge = new THREE.BufferGeometry()
  wedge.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -3.04, 0, 6, 3.04, 0, 6], 3))
  const cone = new THREE.Mesh(wedge, new THREE.MeshBasicMaterial({ color: 0xffba42, transparent: true, opacity: .48, depthWrite: false, side: THREE.DoubleSide }))
  rig.add(cone); cone.position.y = .038
  return { rig, cone, legs, x: 0, z: 0, yaw: 0 }
}

export class Interiors {
  private readonly groups = new Map<Room, THREE.Group>()
  private readonly navigation = new Map<Room, InteriorNavigation>()
  private poolCameraNavigation?: InteriorNavigation
  private readonly visibility = new Map<Room, (camera: THREE.Camera) => void>()
  private guards: Guard[] = []
  private gallery: THREE.InstancedMesh | null = null
  private current: Room | '' = ''
  private readonly position: Point = { x: 0, z: 0 }

  constructor(private readonly scene: THREE.Scene, private readonly software = false) {}

  private build(room: Room) {
    const r = spaces[room], g = new THREE.Group()
    const regional = isRegionalVenue(room) ? regionalVenues[room] : null
    const plan = interiorPlanFor(room)
    const h = interiorHeight(room)
    const finish = interiorFinishes[room]
    const parts: Part[] = []
    g.name = `Interior / ${regional?.name ?? room}`
    g.position.set(r.x, 0, r.z)
    addInteriorFloor(g, room, r.w, r.d, this.software)
    g.add(roomEnvelope(room, r.w, r.d, h, this.software), new THREE.HemisphereLight(finish.lighting, 0x818b82, .94))
    for (let z = -r.d / 2 + 2.8; z < r.d / 2; z += room === 'museum' ? 4.6 : 4) {
      parts.push([0, h - .115, z, r.w - .05, .2, .22, finish.trim])
    }
    const banner = room === 'tigerGym' ? 'HOME OF THE TIGERS' : room === 'wolverineGym' ? 'HOME OF THE WOLVERINES' :
      room === 'commons' ? 'GYM  ·  POOL  ·  EVERYONE WELCOME' : regional && 'banner' in regional ? regional.banner : ''
    const header = room === 'roadhouse' ? 'HIGHWAY 71   /   COUNTER SERVICE' :
      room === 'lobby' ? 'CRYSTAL BRIDGES   /   ADMISSIONS' :
      room === 'precinct' ? 'BENTONVILLE   /   PUBLIC FRONT DESK' : banner
    const title = regional ? [header || 'BENTONVILLE   /   NEIGHBORHOOD', regional.name] :
      room === 'shop' ? ['SQUARE   /   MERCANTILE', 'Five & Dime'] : room === 'garage' ? ['BAY  02   /   MOTOR POOL', 'Motor Works'] :
      ['CRYSTAL BRIDGES    /    GALLERY 02', 'The Waterline']
    const titleX = room === 'museum' ? -6.9 : room === 'commons' ? 7.5 : banner ? -7.5 : 0
    g.add(roomSigns([
      {label: 'EXIT   →', header: 'STREET ACCESS', ink: '#92d7a5', x: 0, y: 2.7, z: r.d / 2 - .02, w: 1.8, h: .6, yaw: Math.PI},
      {label: title[1], header: title[0], ink: regional?.ink, x: titleX, y: h - 1.1, z: -r.d / 2 + (room === 'lobby' ? .34 : .07),
        w: room === 'museum' ? 5 : 4, h: room === 'museum' ? 1.4 : 1.15},
      ...(plan.signs ?? []),
    ]))
    if (room === 'museum') {
      const artwork: GalleryPanel[] = []
      for (let i = -1; i <= 1; i++) {
        if (i) artwork.push({x:i*7.1,y:2.5,z:-15.79,w:2.55,h:3.1,yaw:0,art:i+1,title:i<0?'High Water':'Autumn Ridge'})
        parts.push([i * 7.1, 2.5, -15.91, 2.7, 3.25, .13, 0x674c3a])
      }
      for (const side of [-1, 1]) {
        parts.push([side * 7.8, .35, 1.5, 2.8, .65, 1.15, 0x7b5f47], [side * 7.8, .74, 1.5, 3.3, .15, 1.3, 0xbe9165])
        for (let i = 0; i < 7; i++)
          parts.push([side * 11.85, 2.7, -11 + i * 3.8, .19, 5.4, .17, 0xa37a55])
        for (let i = 0; i < 3; i++) {
          artwork.push({x:side*11.83,y:2.65,z:-9.1+i*7.6,w:2.4,h:2.95,yaw:-side*Math.PI/2,art:(i+1+side)%3,title:['Still River','Night Orchard','West Ridge'][i]})
          parts.push([side * 11.92, 2.65, -9.1 + i * 7.6, .12, 3.07, 2.52, 0x674c3a])
        }
      }
      // The contract print is last so the gallery can hide it without an upload.
      artwork.push({x:0,y:2.5,z:-15.79,w:2.55,h:3.1,yaw:0,art:1,title:'Pond at Dusk'})
      this.gallery = galleryPanels(artwork)
      g.add(this.gallery)
      this.guards = [guard(g), guard(g)]
    }
    const furniture: InteriorDetail[] = parts.map(part => ['box', ...part])
    const updateVisibility = addInteriorBatches(g, [
      ...furniture, ...interiorArchitecture(room, r.w, r.d, h),
      ...mainInteriorDetails(room), ...civicInteriorDetails(room),
    ], this.software)
    if (updateVisibility) this.visibility.set(room, updateVisibility)
    this.groups.set(room, g)
    const solids = interiorSolids(room)
    this.navigation.set(room, new InteriorNavigation(r.w, r.d, solids))
    if (room === 'commons') {
      // Walking excludes the whole basin; the swim camera clips against its physical surfaces instead.
      const [basin] = campusBlocks.commons
      this.poolCameraNavigation = new InteriorNavigation(r.w, r.d, solids.filter(solid => solid !== basin))
    }
    return g
  }

  show(room: Room | '') {
    if (room === this.current) return
    const previous = this.current && this.groups.get(this.current)
    if (previous) this.scene.remove(previous)
    this.current = room
    if (room) this.scene.add(this.groups.get(room) ?? this.build(room))
  }

  prepareView(models: Models, camera: THREE.Camera, time: number, visible: (x: number, z: number) => boolean) {
    if (!this.current) return
    this.visibility.get(this.current)?.(camera)
    const {x, z} = spaces[this.current]
    drawInteriorPeople(models, interiorPlanFor(this.current).people, x, z, time, visible)
  }

  update(t: number, sneaking: boolean, taken: boolean) {
    if (this.current !== 'museum' || !this.gallery) return
    this.gallery.count = this.gallery.instanceMatrix.count - Number(taken)
    for (let i = 0; i < 2; i++) {
      const p = this.guards[i], a = t * (i ? .26 : .32) + i * 2.4
      p.x = Math.sin(a) * (i ? 6.5 : 7.5)
      p.z = (i ? -7.3 : 4.1) + Math.cos(a) * 1.9
      p.yaw = Math.atan2(Math.cos(a) * (i ? 6.5 : 7.5), -Math.sin(a) * 1.9)
      p.rig.position.set(p.x, 0, p.z); p.rig.rotation.y = p.yaw
      poseGuardLegs(p.legs, .22 * Math.sin(t * 7 + i))
      p.cone.scale.setScalar(sneaking ? .72 : 1)
    }
  }
  spotted(x: number, z: number, sneaking: boolean) {
    for (const p of this.guards) {
      const dx = x - spaces.museum.x - p.x, dz = z - spaces.museum.z - p.z
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), depth = dx * sin + dz * cos
      if (depth > 0 && depth < (sneaking ? 4.32 : 6) && Math.abs(dx * cos - dz * sin) < depth * .506) return true
    }
    return false
  }
  move(x: number, z: number, toX: number, toZ: number): Point {
    const room = this.current
    const position = this.position
    if (!room) {
      position.x = toX
      position.z = toZ
      return position
    }
    const origin = spaces[room]
    const next = this.navigation.get(room)!.move(x - origin.x, z - origin.z, toX - origin.x, toZ - origin.z)
    position.x = next.x + origin.x
    position.z = next.z + origin.z
    return position
  }

  clipCamera(x: number, z: number, toX: number, toZ: number, swimming = false) {
    const room = this.current
    if (!room) return 1
    const origin = spaces[room]
    const navigation = swimming && room === 'commons' ? this.poolCameraNavigation! : this.navigation.get(room)!
    return navigation.clipCamera(x - origin.x, z - origin.z, toX - origin.x, toZ - origin.z)
  }
}
