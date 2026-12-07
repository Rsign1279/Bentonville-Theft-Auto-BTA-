import * as THREE from 'three'
import {isRegionalVenue, regionalVenues, type RegionalVenue} from './regionalVenues'
import {campusBlocks} from './campuses'
import {addInteriorBatches, addInteriorFloor, interiorArchitecture, interiorFinishes, interiorHeight, type InteriorDetail} from './interiorDetails'
import {mainInteriorDetails} from './interiorDetailMain'
import {civicInteriorDetails} from './interiorDetailCivic'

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
const mats = new Map<number, THREE.MeshLambertMaterial>()
const mat = (color: number) => {
  let m = mats.get(color)
  if (!m) { m = new THREE.MeshLambertMaterial({ color, emissive: 0x232022 }); mats.set(color, m) }
  return m
}
type Part = [number, number, number, number, number, number, number]
function regionalFurniture(room: RegionalVenue, parts: Part[]) {
  const service = regionalVenues[room].counter.z
  if (room !== 'tigerGym' && room !== 'wolverineGym') {
    parts.push([0,.53,service-1.25,5.6,1.06,1.05,0x4c645f],
      [0,1.09,service-1.25,5.8,.12,1.25,0xddc5a0])
  }
  if (room === 'diner') {
    for (const x of [-4.3,4.3]) for (const z of [-1.5,2.8]) {
      parts.push([x,.76,z,1.6,.12,1.03,0xcfaa7b],[x,.36,z,.24,.72,.24,0x56635b],
        [x,.57,z+1,.95,1.14,.44,0x9e564a],[x,.57,z-1,.95,1.14,.44,0x9e564a])
    }
    for (let i=0;i<5;i++) parts.push([-2+i*.85,1.3,service-1.33,.21,.31,.21,[0x7f9c74,0xd99a56,0x9f7795][i%3]])
  } else if (room === 'gym') {
    for (const x of [-5.4,5.4]) for (const z of [-2,1.5,5]) {
      parts.push([x,.06,z,2,.12,2.65,0x506b67],[x,.46,z,1.15,.67,.23,0x677779],
        [x,.83,z,.48,.12,1.75,0x4b535b],[x,.61,z+.93,.12,1.16,.12,0x879b9d])
    }
  } else if (room === 'pool') {
    for (const x of [-3.3,3.3]) {
      parts.push([x,1.35,1.4,2.36,.1,1.13,0x347054])
    }
  } else if (room === 'home') {
    parts.push([-3.5,.51,.55,1.9,1.02,1.52,0xb28167],[-3.65,.65,.95,1.67,.33,1.4,0xcf9d7a],
      [3.4,.6,-2.6,1.1,1.2,2.49,0x857262],[3.4,1.27,-2.6,1.2,.14,2.55,0xcfb292],
      [0,.055,2.2,4.35,.08,3.5,0xa48069])
  } else if (room === 'roadhouse') {
    // Counter stools plus window booths along both long walls.
    for (let i=0;i<6;i++) parts.push([-2.6+i*1.04,.38,service-.25,.1,.76,.1,0x9aa3a5],[-2.6+i*1.04,.78,service-.25,.46,.1,.46,0xc8453a])
    for (const x of [-6.2,6.2]) for (const z of [-1,3,6.6]) {
      parts.push([x,.76,z,1.25,.08,1.3,0xe9e2cf],[x,.36,z,.2,.72,.2,0x666e70],
        [x,.5,z+1.05,1.5,1,.5,0xb8352f],[x,.5,z-1.05,1.5,1,.5,0xb8352f])
    }
    parts.push([0,2.1,service-2.15,5.4,.9,.3,0x37474c])
  } else if (room === 'lobby') {
    // Admissions desk, benches, a pond-style floor inlay and a glass wall.
    parts.push([0,.012,2.2,8,.02,5.6,0x6d8f93],[0,.02,2.2,7.2,.02,4.8,0x9cc1c2])
    for (const x of [-7,7]) parts.push([x,.42,1.5,1.1,.12,4.2,0xb58b62],[x,.2,1.5,.9,.4,3.6,0x51463d])
    for (let i=0;i<5;i++) parts.push([-9.85,2.4,-6+i*3,.12,4.6,.1,0x8a9a98])
    parts.push([-9.9,2.4,0,.05,4.6,17,0xa8c8cc],[9.85,1.4,-5,.2,2.8,2.4,0x674c3a],[9.83,1.6,-5,.06,2.2,2,0xd9b77c])
  } else if (room === 'precinct') {
    // Front desk with partition, waiting chairs, notice board and flags.
    parts.push([0,1.75,service-1.25,5.8,.9,.06,0xbfd5dc])
    for (let i=0;i<4;i++) parts.push([-4.4+i*1.1,.45,3.6,.9,.1,.9,0x3a5170],[-4.4+i*1.1,.85,4.05,.9,.8,.1,0x3a5170])
    parts.push([6.4,1.7,1,.08,1.6,3,0x8c6a4b],[6.36,1.7,1,.04,1.4,2.8,0xe8dcc4],
      [-6.6,1.3,-6,.06,2.6,.06,0x9a9a90],[-6.4,2.2,-6,.6,.4,.02,0x2a4f8f])
  } else if (room === 'commons' || room === 'tigerGym' || room === 'wolverineGym') {
    campusFurniture(room, parts)
  } else if (room === 'library' || room === 'amazeum' || room === 'thaden') {
    landmarkFurniture(room, parts)
  }
}
/** Hoop near a wall; f = +1 when the backboard faces +z. */
function hoop(parts: Part[], x: number, z: number, f: number) {
  const rim = 0xe0582a
  parts.push([x,1.75,z-f*.55,.16,3.5,.16,0x50575b],[x,3.45,z,1.8,1.05,.06,0xf4f4f2],[x,3.3,z+f*.035,.6,.45,.02,0xd8452f],
    [x,3.05,z+f*.3,.5,.035,.05,rim],[x,3.05,z+f*.75,.5,.035,.05,rim],[x-.24,3.05,z+f*.52,.05,.035,.5,rim],[x+.24,3.05,z+f*.52,.05,.035,.5,rim])
}
/** Hardwood court with painted keys, centre line and hoops at both ends. */
function court(parts: Part[], cx: number, cz: number, w: number, d: number, key: number, both: boolean) {
  if (!both) {
    parts.push([cx,.012,cz,w,.02,d,0xc99a5e])
    for (let i=1;i<w/1.2;i++) parts.push([cx-w/2+i*1.2,.023,cz,.02,.004,d,0xb3824a])
  }
  const line = 0xf6f1e4, ends = both ? [-1, 1] : [-1]
  parts.push([cx,.03,cz-d/2,w,.01,.08,line],[cx-w/2,.03,cz,.08,.01,d,line],[cx+w/2,.03,cz,.08,.01,d,line])
  if (both) parts.push([cx,.03,cz,w,.01,.08,line])
  else parts.push([cx,.03,cz+d/2,w,.01,.08,line])
  for (const s of ends) {
    const base = cz + s * d / 2
    parts.push([cx,.032,base-s*2.9,4.9,.01,5.8,key],[cx,.034,base-s*5.8,4.9,.01,.08,line],[cx,.036,base-s*5.8,3.6,.01,.6,line])
    hoop(parts, cx, base - s * 1.2, -s)
  }
}
function campusFurniture(room: 'commons' | 'tigerGym' | 'wolverineGym', parts: Part[]) {
  if (room === 'commons') {
    court(parts, -7.5, -7, 13.6, 19.6, 0x3f7fa8, false)
    // Indoor pool: deck, water, lane ropes and coping.
    parts.push([7.5,.01,-8.4,13.6,.02,16.4,0xd8d4c8],[7.5,.03,-8.4,12.2,.02,15.6,0x3f9fc6],[7.5,.034,-8.4,11.4,.01,14.8,0x58b4d6])
    for (let i=1;i<5;i++) parts.push([1.4+i*2.44,.06,-8.4,.09,.05,15.4,i%2?0xf2dd55:0xd8452f])
    parts.push([7.5,.09,-.5,12.4,.14,.25,0xf3efe6],[7.5,.09,-16.3,12.4,.14,.25,0xf3efe6],[1.3,.09,-8.4,.25,.14,15.8,0xf3efe6],[13.7,.09,-8.4,.25,.14,15.8,0xf3efe6])
    parts.push([13.9,1.2,-.9,.08,2.4,.08,0xb7c2c5],[13.6,2.2,-.9,.6,.08,.08,0xb7c2c5])
    // Community events board and lobby benches.
    parts.push([-14.9,1.7,9,.1,1.7,3,0x8c6a4b],[-14.84,1.7,9,.04,1.5,2.8,0xe8dcc4])
    for (let i=0;i<6;i++) parts.push([-14.8,1.3+(i%2)*.55,7.95+Math.floor(i/2)*.95,.02,.42,.6,[0xf2c76a,0x9fd0e6,0xe79a8c][i%3]])
    for (const x of [-6, 6]) parts.push([x,.42,13,3,.12,.9,0xb58b62],[x,.2,13,2.6,.4,.7,0x51463d])
  } else {
    const key = room === 'tigerGym' ? 0xe36f1e : 0x3a5f9b, trim = room === 'tigerGym' ? 0x1d1d1f : 0xd9a531
    court(parts, 0, -4, 22, 20, key, true)
    // Pull-out bleachers along the east wall and a library study table by the doors.
    for (let i=0;i<4;i++) parts.push([12.4-i*.01+i*.55,.25+i*.45,-4,.9,.5+i*.9,18,i%2?trim:0x8c7a62])
    for (const x of [-6, 6]) {
      parts.push([x,.76,11.3,3.4,.08,1.4,0xcfaa7b],[x,.38,11.3,.2,.76,.2,0x56635b])
      for (const s of [-1,1]) parts.push([x+s*.9,.46,11.3+s*1.05,.5,.08,.5,key],[x-s*.9,.46,11.3-s*1.05,.5,.08,.5,key])
      for (let b=0;b<3;b++) parts.push([x-1+b*.9,.84,11.2,.5,.06,.36,[0xd8452f,0x5a8fbf,0xe8d070][b]])
    }
    parts.push([-13.85,2.2,-4,.1,1.2,6,trim],[-13.8,2.2,-4,.06,.9,5.6,key])
  }
}
/** Wave 2 landmark rooms: library, Amazeum and the Thaden Field terminal. */
function landmarkFurniture(room: 'library' | 'amazeum' | 'thaden', parts: Part[]) {
  const books = [0xc7563f, 0x3f7fa8, 0xe8c25a, 0x5f9a62, 0x8a5a9e, 0xe08a4a]
  if (room === 'library') {
    // Reading room: tall shelves on the west wall, armchairs and a reading lamp.
    for (let i = 0; i < 4; i++) {
      const z = -12 + i * 3.4
      parts.push([-14.3, 1.5, z, .7, 3, 3, 0x7a5a40])
      for (let s = 0; s < 4; s++) for (let b = 0; b < 6; b++) parts.push([-13.9, .45 + s * .7, z - 1.2 + b * .48, .22, .5, .36, books[(i + s + b) % 6]])
    }
    for (const [x, z] of [[-9, -10], [-6.2, -9.2], [-11.4, -4.8]]) parts.push([x, .32, z, 1.2, .5, 1.1, 0x8c4a3a], [x, .8, z - .5, 1.2, .8, .22, 0x8c4a3a])
    parts.push([-9, .012, -8, 7, .02, 6, 0x9a6b4a], [-12.3, 1.1, -8.6, .1, 2.2, .1, 0x3c4746], [-12.3, 2.25, -8.6, .6, .35, .6, 0xf2deb0])
    // Kids' corner: bright rug, low shelves and beanbags.
    parts.push([9, .014, -8.5, 9, .02, 7, 0x7fc6e6], [9, .018, -8.5, 5, .02, 3.6, 0xf2c76a])
    for (let i = 0; i < 3; i++) parts.push([13.9, .5, -12 + i * 3, .7, 1, 2.6, [0xe36f1e, 0x5f9a62, 0x8a5a9e][i]])
    for (const [x, z, c] of [[7, -10.8, 0xd8452f], [10, -11, 0x3f7fa8], [12, -6.4, 0x5f9a62]] as const) parts.push([x, .3, z, 1.2, .6, 1.2, c])
    // Study tables between the stacks.
    for (const x of [-6, 6]) for (const z of [1, 4.2]) {
      parts.push([x, .76, z, 3.4, .08, 1.5, 0xcfaa7b], [x, .38, z, .2, .76, .2, 0x56635b])
      for (const s of [-1, 1]) parts.push([x + s * .9, .46, z + s * 1.1, .5, .08, .5, 0x4f6d5a], [x - s * .9, .46, z - s * 1.1, .5, .08, .5, 0x4f6d5a])
      parts.push([x - .6, .84, z, .5, .06, .36, books[(x + z) & 3]], [x + .7, .9, z + .1, .3, .2, .2, 0xf2deb0])
    }
    for (let i = 0; i < 3; i++) parts.push([-3 + i * 3, 1.5, -14.3, 2.6, 3, .7, 0x7a5a40])
  } else if (room === 'amazeum') {
    // Water table: basin, channels and four gates.
    parts.push([-9, .45, -7.6, 7, .9, 4.8, 0x3f6f8f], [-9, .92, -7.6, 6.4, .06, 4.2, 0x58b4d6])
    for (let i = 0; i < 4; i++) parts.push([-11.4 + i * 1.6, 1.1, -7.6, .14, .35, 3.6, [0xf2c76a, 0xe36f1e, 0x5f9a62, 0xd8452f][i]])
    // Tree canopy climbing net: posts, platforms and a rope web.
    for (const x of [6, 12]) for (const z of [-11.5, -5.8]) parts.push([x, 2, z, .4, 4, .4, 0x8c6a4b])
    parts.push([9, 1.6, -8.6, 6, .12, 5.6, 0x6f8f4f], [9, 3.2, -8.6, 6, .12, 5.6, 0x6f8f4f], [9, 4.1, -8.6, 7, .5, 6.6, 0x5f9a48])
    for (let i = 0; i < 6; i++) parts.push([6.4 + i, 2.4, -5.8, .05, 3, .05, 0xe8dcc4])
    // Tinkering lab benches by the front counter and colourful exhibit walls.
    for (const x of [-7, 7]) parts.push([x, .76, 6, 4, .1, 1.8, 0xcfaa7b], [x, .38, 6, .3, .76, .3, 0x56635b], [x - 1, .9, 6, .6, .25, .5, 0xe36f1e], [x + 1, .9, 6, .4, .4, .4, 0x3f7fa8])
    for (let i = 0; i < 5; i++) parts.push([-15.3, 2, -12 + i * 5, .2, 2.6, 4, [0xf2c76a, 0x7fc6e6, 0xe79a8c, 0xc8e08a, 0xb5a0e0][i]])
    for (let i = 0; i < 4; i++) parts.push([15.3, 1.2 + (i % 2) * .8, -3 + i * 3, .2, 1, 2, [0xd8452f, 0x5f9a62, 0xe8c25a, 0x3f7fa8][i]])
  } else {
    // Hangar Cafe: runway window wall, cafe tables and the flight-sim kiosk.
    parts.push([0, 2.2, -11.9, 24, 2.6, .1, 0x9cc1c2])
    for (let i = 0; i < 7; i++) parts.push([-12 + i * 4, 2.2, -11.85, .16, 2.8, .14, 0x3c4746])
    for (const x of [-8, -3, 3]) for (const z of [-7, -2.5]) {
      parts.push([x, .76, z, 1.4, .08, 1.4, 0xe9e2cf], [x, .38, z, .18, .76, .18, 0x666e70])
      for (const s of [-1, 1]) parts.push([x + s * 1, .46, z, .5, .08, .5, 0xb8352f])
    }
    parts.push([8, .9, -6.2, 1.6, 1.8, 1.1, 0x2f4f6f], [8, 1.75, -5.9, 1.3, .8, .08, 0x9fd0e6], [8, .5, -4.8, .8, .5, .7, 0x3a3f44])
    parts.push([11.5, 2.4, 2, .2, 1.4, 4, 0x2c4f8f], [11.4, 2.4, 2, .05, 1.1, 3.6, 0xe8dcc4], [-11, 1.6, 4, .1, 2, 2.4, 0x7d8487])
  }
}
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
function roomPanels(panels: readonly Panel[]) {
  const mesh = new THREE.InstancedMesh(wallPanel, panelMaterial, panels.length)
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

function roomEnvelope(room: Room, w: number, d: number, h: number) {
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
  return roomPanels(panels)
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

type Guard = { rig: THREE.Group; cone: THREE.Mesh; legs: THREE.Mesh[]; x: number; z: number; yaw: number }
function guard(parent: THREE.Group): Guard {
  const rig = new THREE.Group()
  parent.add(rig)
  batch(rig, [
    [0, 1.19, 0, .53, .68, .34, 0x314e59], [0, .94, 0, .54, .08, .36, 0x19282b],
    [0, 1.73, 0, .35, .37, .34, 0xb47e65], [0, 1.91, 0, .41, .12, .39, 0x19353b],
    [0, 1.86, .19, .4, .05, .19, 0x19353b], [-.11, 1.35, .174, .08, .1, .015, 0xf4c96f],
    [-.33, 1.16, .02, .17, .54, .18, 0x314e59], [.33, 1.16, .02, .17, .54, .18, 0x314e59],
  ])
  const legs = [-1, 1].map(k => {
    const m = new THREE.Mesh(box, mat(0x26373f)); m.position.set(k * .14, .43, 0); m.scale.set(.24, .83, .28); rig.add(m); return m
  })
  const wedge = new THREE.BufferGeometry()
  wedge.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -3.04, 0, 6, 3.04, 0, 6], 3))
  const cone = new THREE.Mesh(wedge, new THREE.MeshBasicMaterial({ color: 0xffba42, transparent: true, opacity: .48, depthWrite: false, side: THREE.DoubleSide }))
  rig.add(cone); cone.position.y = .038
  return { rig, cone, legs, x: 0, z: 0, yaw: 0 }
}

export class Interiors {
  private groups = {} as Record<Room, THREE.Group>
  private guards: Guard[] = []
  private gallery!: THREE.InstancedMesh
  private current: Room | '' = ''
  private bounded: Point = { x: 0, z: 0 }
  constructor(scene: THREE.Scene) {
    for (const k of roomIds) {
      const r = spaces[k], g = new THREE.Group()
      const regional = isRegionalVenue(k) ? regionalVenues[k] : null
      this.groups[k] = g; scene.add(g); g.position.set(r.x, 0, r.z); g.visible = false
      const h = interiorHeight(k)
      const parts: Part[] = []
      const finish = interiorFinishes[k]
      addInteriorFloor(g, k, r.w, r.d)
      g.add(roomEnvelope(k, r.w, r.d, h), new THREE.HemisphereLight(finish.lighting, 0x818b82, .94))
      for (let z = -r.d / 2 + 2.8; z < r.d / 2; z += k === 'museum' ? 4.6 : 4) {
        parts.push([0, h - .115, z, r.w - .05, .2, .22, finish.trim])
      }
      const exit = placard('STREET ACCESS', 'EXIT   →', '#92d7a5', 1.8, .6)
      exit.position.set(0, 2.7, r.d / 2 - .02); exit.rotation.y = Math.PI; g.add(exit)
      const banner = k === 'tigerGym' ? 'HOME OF THE TIGERS' : k === 'wolverineGym' ? 'HOME OF THE WOLVERINES' : k === 'commons' ? 'GYM  ·  POOL  ·  EVERYONE WELCOME' :
        regional && 'banner' in regional ? regional.banner : ''
      const title = regional ? [banner || 'BENTONVILLE   /   NEIGHBORHOOD', regional.name] : k === 'shop' ? ['SQUARE   /   MERCANTILE', 'Five & Dime'] :
        k === 'garage' ? ['BAY  02   /   MOTOR POOL', 'Motor Works'] : ['CRYSTAL BRIDGES    /    GALLERY 02', 'The Waterline']
      const sign = placard(title[0], title[1], regional?.ink ?? '#f5bf70', k === 'museum' ? 5 : 4, k === 'museum' ? 1.4 : 1.15)
      sign.position.set(k === 'museum' ? -6.9 : k === 'commons' ? 7.5 : banner ? -7.5 : 0, h - 1.1, -r.d / 2 + .07); g.add(sign)
      if (k === 'shop') {
        parts.push([0, .57, -5.5, 5.1, 1.1, 1.45, 0x446b62], [0, 1.15, -5.5, 5.5, .15, 1.6, 0xe3b583],
          [1.55, 1.42, -5.45, .6, .42, .4, 0x324a48])
        for (const side of [-1, 1]) for (let level = 0; level < 3; level++) {
          parts.push([side * 6.2, .58 + level * .7, 0, .9, .1, 9.8, 0x755442])
          for (let j = 0; j < 14; j++)
            parts.push([side * 6.2, .85 + level * .7, -4.4 + j * .66, .5, .43, .4, [0xc77b5a, 0xe7bf78, 0x739c8f, 0xa9b990][(j + level) % 4]])
        }
      } else if (k === 'garage') {
        parts.push([-4.3, .56, -6.5, 4.3, 1.12, 1.6, 0x38666b], [-4.3, 1.17, -6.5, 4.6, .12, 1.7, 0xdcba84],
          [4.7, .11, -.8, 4.2, .2, 7.8, 0x48575c])
        for (let i = 0; i < 14; i++) parts.push([1.75, .014, -5.4 + i * .72, .3, .024, .38, 0xf0c063])
        for (let i = 0; i < 4; i++) parts.push([-7.9, .38 + i * .46, -5.9, 1.25, .42, 1.8, 0x313c40])
      } else if (k === 'museum') {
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
      } else {
        regionalFurniture(k, parts)
      }
      const furniture: InteriorDetail[] = parts.map(part => ['box', ...part])
      addInteriorBatches(g, [
        ...furniture, ...interiorArchitecture(k, r.w, r.d, h),
        ...mainInteriorDetails(k, r.w, r.d, h), ...civicInteriorDetails(k, r.w, r.d, h),
      ])
    }
  }
  show(room: Room | '') {
    if (this.current) this.groups[this.current].visible = false
    this.current = room
    if (room) this.groups[room].visible = true
  }
  update(t: number, sneaking: boolean, taken: boolean) {
    if (this.current !== 'museum') return
    this.gallery.count = this.gallery.instanceMatrix.count - Number(taken)
    for (let i = 0; i < 2; i++) {
      const p = this.guards[i], a = t * (i ? .26 : .32) + i * 2.4
      p.x = Math.sin(a) * (i ? 6.5 : 7.5)
      p.z = (i ? -7.3 : 4.1) + Math.cos(a) * 1.9
      p.yaw = Math.atan2(Math.cos(a) * (i ? 6.5 : 7.5), -Math.sin(a) * 1.9)
      p.rig.position.set(p.x, 0, p.z); p.rig.rotation.y = p.yaw
      p.legs[0].rotation.x = .22 * Math.sin(t * 7 + i); p.legs[1].rotation.x = -p.legs[0].rotation.x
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
  clamp(x: number, z: number): Point {
    const p = this.bounded
    if (!this.current) { p.x = x; p.z = z; return p }
    const r = spaces[this.current], edge = .48
    p.x = Math.max(-r.w / 2 + edge, Math.min(r.w / 2 - edge, x - r.x))
    p.z = Math.max(-r.d / 2 + edge, Math.min(r.d / 2 - edge, z - r.z))
    if (this.current === 'shop') {
      if (Math.abs(p.z) < 5.45) p.x = Math.max(-5.28, Math.min(5.28, p.x))
      avoid(p, -3.2, 3.2, -6.7, -4.25)
    } else if (this.current === 'garage') {
      avoid(p, -6.95, -1.65, -7.8, -5.25); avoid(p, 2.1, 7.3, -5.2, 3.6)
    } else if (this.current === 'museum') {
      avoid(p, -9.9, -5.7, .4, 2.6); avoid(p, 5.7, 9.9, .4, 2.6)
    } else if (isRegionalVenue(this.current)) {
      const service = regionalVenues[this.current].counter.z
      avoid(p, -3.1, 3.1, service-1.95, service-.55)
      for (const [x0,x1,z0,z1] of campusBlocks[this.current] ?? []) avoid(p,x0,x1,z0,z1)
      if(this.current==='pool'){
        avoid(p,-4.85,-1.75,.47,2.33); avoid(p,1.75,4.85,.47,2.33)
      }
    }
    p.x += r.x; p.z += r.z; return p
  }
}
function avoid(p: Point, x0: number, x1: number, z0: number, z1: number) {
  if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) return
  const closest = Math.min(p.x - x0, x1 - p.x, p.z - z0, z1 - p.z)
  if (closest === p.x - x0) p.x = x0
  else if (closest === x1 - p.x) p.x = x1
  else if (closest === p.z - z0) p.z = z0
  else p.z = z1
}
