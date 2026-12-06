import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { downtownLandmarks, rand, type Footprint } from './mapData'
import { Fabric, lamp } from './props'

const paint = 0xf3eee3
const steel = 0xcad0cc
const mortar = 0xcbbba4
const churchBrick = 0xa14e35
const slate = 0x373842
const tau = Math.PI * 2
const towerCenter = downtownLandmarks.waterTower
const towerSupports = Array.from({length:6}, (_, i) => {
  const a = tau * i / 6 + .16
  return {x:towerCenter.x + Math.cos(a) * 5.4, z:towerCenter.z + Math.sin(a) * 5.4, w:.86, d:.86}
})
towerSupports.push({x:towerCenter.x, z:towerCenter.z, w:.72, d:.72})

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function towerLivery() {
  return canvasTexture(1024, 256, g => {
    g.fillStyle = '#f3efe6'
    g.fillRect(0, 0, 1024, 256)
    const weathering = g.createLinearGradient(0, 0, 0, 256)
    weathering.addColorStop(0, 'rgba(241,248,248,.29)')
    weathering.addColorStop(.6, 'rgba(255,255,255,0)')
    weathering.addColorStop(1, 'rgba(113,102,81,.22)')
    g.fillStyle = weathering
    g.fillRect(0, 0, 1024, 256)
    g.fillStyle = '#a83730'
    g.fillRect(0, 86, 1024, 4)
    g.fillRect(0, 180, 1024, 5)
    g.fillStyle = '#234775'
    g.fillRect(0, 96, 1024, 79)
    const random = rand(8174)
    for (let x = 0; x < 1024; x += 32) {
      g.fillStyle = `rgba(94,83,68,${.06 + random() * .12})`
      g.fillRect(x, 1, 1, 38 + random() * 28)
      g.fillRect(x, 192, 1, 32 + random() * 31)
    }
    g.fillStyle = '#fbf6e9'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = 'bold italic 53px Georgia'
    for (const x of [256, 768]) g.fillText('Bentonville', x, 136, 344)
    for (const x of [40, 96, 416, 472, 552, 608, 928, 984]) {
      g.beginPath()
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5 - Math.PI / 2
        const radius = i % 2 ? 6 : 14
        g.lineTo(x + Math.cos(angle) * radius, 135 + Math.sin(angle) * radius)
      }
      g.closePath()
      g.fill()
    }
  })
}

const tankProfile = [[0, 0], [1.3, .09], [2.75, .44], [4.12, 1.14], [5.21, 2.04], [5.91, 3.05],
  [6.26, 3.88], [6.26, 6.45], [5.93, 7.45], [5.02, 8.27], [3.61, 8.92], [1.70, 9.33], [0, 9.45]]
const catwalkProfile = [[5.84, 3.27], [6.54, 3.27], [6.54, 3.39], [5.84, 3.39]]

function tankGeometry(segments: number) {
  const lathe = (profile: number[][]) => new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)), segments)
  const tank = lathe(tankProfile), catwalk = lathe(catwalkProfile)
  const tankUV = tank.attributes.uv, tankPosition = tank.attributes.position
  for (let i = 0; i < tankUV.count; i++) tankUV.setY(i, tankPosition.getY(i) / 9.45)
  const catwalkUV = catwalk.attributes.uv
  for (let i = 0; i < catwalkUV.count; i++) catwalkUV.setXY(i, .14, .24)
  const geometry = mergeGeometries([tank, catwalk])
  tank.dispose()
  catwalk.dispose()
  return geometry
}

function waterTower(f: Fabric, software: boolean) {
  const {x, z} = towerCenter
  const footing = 5.4
  const ring = (index: number, y: number) => {
    const a = tau * index / 6 + .16
    const radius = footing - y * .045
    return [x + Math.cos(a) * radius, y, z + Math.sin(a) * radius] as const
  }
  f.box(x, .019, z, 15.8, .16, 16, 0x7f8569, 'turf')
  f.post(x, 13.3, z, .72, 26.6, steel)
  for (let i = 0; i < 6; i++) {
    const start = ring(i, .36)
    f.box(start[0], .20, start[2], 1.25, .40, 1.25, mortar, 'stone')
    f.bar(...start, ...ring(i, 27.75), .43, paint)
    for (const y of [1.7, 7.6, 14.5, 21.1]) {
      const top = y + 6.2
      f.bar(...ring(i, y), ...ring(i + 1, y), .13, paint)
      f.bar(...ring(i, y), ...ring(i + 1, top), .11, steel)
      f.bar(...ring(i + 1, y), ...ring(i, top), .11, steel)
    }
  }
  const deckY = 29.88
  const rails = software ? 18 : 24
  for (let i = 0; i < rails; i++) {
    const a = i * tau / rails, b = (i + 1) * tau / rails
    const px = x + Math.cos(a) * 6.52, pz = z + Math.sin(a) * 6.52
    const qx = x + Math.cos(b) * 6.52, qz = z + Math.sin(b) * 6.52
    f.bar(px, deckY + .70, pz, qx, deckY + .70, qz, .095, paint)
    f.tier = 'detail'
    f.bar(px, deckY, pz, px, deckY + .70, pz, .075, paint)
    f.bar(px, deckY + .29, pz, qx, deckY + .29, qz, .044, steel)
    f.tier = 'items'
  }
  const ladderX = x + 5.72, ladderZ = z - 1.25
  f.tier = 'detail'
  for (const offset of [-.29, .29]) f.bar(ladderX, .6, ladderZ + offset, ladderX, 31.6, ladderZ + offset, .064, paint)
  for (let y = .8; y < 31.5; y += software ? .56 : .42) f.bar(ladderX, y, ladderZ - .3, ladderX, y, ladderZ + .3, .048, steel)
  f.tier = 'items'
  f.post(x, 36.46, z, .18, 1.05, steel)
  f.shape('ball', x, 37.02, z, .22, .24, .22, 0xb76742, 'lamp')

  const close = tankGeometry(software ? 24 : 48), distant = tankGeometry(software ? 12 : 20)
  const map = towerLivery()
  const material = software ? new T.MeshLambertMaterial({map}) : new T.MeshPhongMaterial({map, shininess:36, specular:0x3c4346})
  const tank = new T.Mesh(close, material)
  tank.name = 'Bentonville water tower tank'
  tank.position.set(x, 26.5, z)
  tank.rotation.y = Math.PI / 2
  tank.castShadow = tank.receiveShadow = true
  f.scene.add(tank)
  return {mesh:tank, close, distant}
}

export function isHistoricChurch(b: Footprint) {
  const { x, z } = downtownLandmarks.brickChurch
  return Math.abs(b.x - x) < .25 && Math.abs(b.z - z) < .25
}

/** Same lot and collision bounds as the existing shop on this block. */
function historicChurch(f: Fabric, b: Footprint) {
  const { x, z, w, d } = b
  const front = z - d / 2
  const eaves = 7.15, ridge = 13.85
  const towerX = x - w * .34, towerZ = front + 3
  f.box(x, .34, z, w, .68, d, mortar, 'stone')
  f.box(x, (eaves + .65) / 2, z, w, eaves - .65, d, churchBrick, 'brick')
  for (const south of [false, true]) {
    const faceZ = south ? z + d / 2 : front
    const dir = south ? 1 : -1
    // Reuse the roof primitive turned across the gable; its two end
    // triangles close the masonry under the slate roof.
    f.shape('roof', x, (ridge + eaves) / 2 - .18, faceZ, w - .09, ridge - eaves - .08, .21, churchBrick, 'brick')
    for (const side of [-1, 1]) {
      f.bar(x + (w + .14) / 2 * side, eaves, faceZ + dir * .14, x, ridge, faceZ + dir * .14, .18, slate, 'paint', 'box', .23)
    }
  }
  f.box(towerX, 4.75, towerZ, 5.25, 8.2, 5.2, churchBrick, 'brick')
  f.box(towerX, 8.92, towerZ, 5.5, .29, 5.45, mortar, 'stone')
  for (const dx of [-2.23, 2.23]) for (const dz of [-2.22, 2.22]) {
    f.box(towerX + dx, 10.06, towerZ + dz, .80, 2.04, .79, churchBrick, 'brick')
  }
  f.post(towerX, 9.8, towerZ, 1.2, 1.05, 0x74604c)
  f.box(towerX, 11.16, towerZ, 5.69, .26, 5.63, mortar, 'stone')
  f.box(towerX, 11.38, towerZ, 5.96, .20, 5.95, slate)
  const hip = new T.LatheGeometry([
    new T.Vector2(4.22, 0), new T.Vector2(2.78, 1.1), new T.Vector2(1.34, 3.77),
    new T.Vector2(.21, 6.58), new T.Vector2(0, 6.72),
  ], 4)
  hip.rotateY(Math.PI / 4)
  hip.translate(towerX - x, 11.42, towerZ - z)
  const shingles = canvasTexture(256, 256, g => {
    const random = rand(54112)
    for (let row = 0; row < 32; row++) for (let col = -1; col < 32; col++) {
      const color = Math.round(52 + random() * 26)
      g.fillStyle = `rgb(${color},${color + 1},${color + 5})`
      g.fillRect(col * 8 + row % 2 * 4, row * 8, 8, 8)
      g.fillStyle = '#2e2e35'
      g.fillRect(col * 8 + row % 2 * 4, row * 8 + 7, 8, 1)
      g.fillStyle = 'rgba(200,190,180,.12)'
      g.fillRect(col * 8 + row % 2 * 4, row * 8 + 6, 8, 1)
    }
  })
  shingles.wrapS = shingles.wrapT = T.RepeatWrapping
  const nave = new T.BufferGeometry()
  const sx = w / 2 + .14, sz = d / 2 + .18
  nave.setAttribute('position',new T.Float32BufferAttribute([
    -sx,eaves,sz, -sx,eaves,-sz, 0,ridge,-sz, 0,ridge,sz,
    0,ridge,sz, 0,ridge,-sz, sx,eaves,-sz, sx,eaves,sz,
  ],3))
  const across = Math.hypot(sx,ridge-eaves)/5.4, along = d/6.4
  nave.setAttribute('uv',new T.Float32BufferAttribute([0,0, along,0, along,across, 0,across, 0,across, along,across, along,0, 0,0],2))
  nave.setIndex([0,2,1,0,3,2,4,6,5,4,7,6])
  nave.computeVertexNormals()
  const roof = new T.Mesh(mergeGeometries([hip,nave]),new T.MeshLambertMaterial({map:shingles,flatShading:true}))
  hip.dispose()
  nave.dispose()
  roof.name = 'First Christian Church shingled roof and steeple'
  roof.position.set(x,0,z)
  roof.castShadow = roof.receiveShadow = true
  f.scene.add(roof)
  f.post(towerX, 18.28, towerZ, .20, .43, 0x8e785f)
  f.bar(towerX - .27,18.31,towerZ,towerX + .27,18.31,towerZ,.085,0x8e785f)

  const window = (wx: number, wz: number, base: number, width: number, height: number, yaw: number) => {
    const dx = Math.sin(yaw) * .046, dz = Math.cos(yaw) * .046
    f.gothic(wx, base + height / 2, wz, width + .29, height + .24, yaw, 0x855649, 'stone')
    f.gothic(wx + dx, base + height / 2, wz + dz, width, height, yaw, 0xc0bbad, 'churchWindow')
    f.box(wx, base - .06, wz, width + .40, .20, .24, mortar, 'stone', yaw)
    if (height > 2.7) {
      const frameX = wx + dx * 1.45, frameZ = wz + dz * 1.45
      const alongX = Math.cos(yaw), alongZ = -Math.sin(yaw)
      const point = (u:number,y:number) => [frameX + alongX*u, y, frameZ + alongZ*u] as const
      const rail = width > 2 ? .074 : .043
      for (const sign of [-1, 1]) {
        const stem = width * sign * .17
        f.bar(...point(stem, base), ...point(stem, base + height * .67), rail, 0x514b40)
        f.bar(...point(stem, base + height * .67), ...point(0, base + height * .89), rail, 0x514b40)
      }
      f.bar(...point(-width * .45, base + height * .42), ...point(width * .45, base + height * .42), rail, 0x514b40)
    }
  }
  window(x + 2.8, front - .13, 2.13, 4.12, 5.15, Math.PI)
  window(x + 2.8, front - .17, 8.3, .86, 1.85, Math.PI)
  for (const dx of [-.96, .96]) window(towerX + dx, towerZ - 2.64, 3.52, 1.40, 3.04, Math.PI)
  for (const side of [-1, 1]) for (const dz of [-4.55, -.52, 3.51]) {
    window(x + side * (w / 2 + .07), z + dz, 2.36, 1.5, 4.2, side * Math.PI / 2)
  }
  for (const side of [-1, 1]) for (const dz of [-6.95, -2.58, 1.56, 6.94]) {
    const buttressX = x + side * (w / 2 - .07)
    f.box(buttressX, 2.40, z + dz, .54, 4.73, .56, 0xa75439, 'brick')
    f.box(buttressX, 4.82, z + dz, .57, .19, .65, mortar, 'stone')
    f.box(buttressX, 5.35, z + dz, .31, .90, .44, churchBrick, 'brick')
    f.box(buttressX, 5.85, z + dz, .34, .10, .49, mortar, 'stone')
  }
  f.gothic(towerX,1.74,towerZ-.04-2.6,2.46,3.16,Math.PI,0x936655,'stone')
  f.box(towerX,1.45,towerZ - 2.666,1.92,2.65,.12,0x44332c)
  f.box(towerX,.23,towerZ - 2.82,2.7,.19,.64,mortar,'stone')
  f.box(towerX,.108,towerZ - 3.04,2.94,.19,.68,mortar,'stone')
  f.box(towerX,1.45,towerZ - 2.755,.042,2.60,.052,0x554136)
  for (const off of [-.39,.39]) f.box(towerX + off,1.26,towerZ - 2.748,.13,.065,.075,0xba956b)
  f.plaque(x + 3, 1.21, front - .087, 4.96, .55, Math.PI,
    'THE PREACHER’S SON', '#462e27', '#ead7af')
  f.plaque(towerX, 3.04, towerZ - 2.686, .84, .29, Math.PI, '201', '#5b3d30', '#f4e7ce', false)
  f.tier = 'detail'
  const gardenZ = front - .53
  f.box(x + 4.6, .18, gardenZ, 8.95, .25, .83, 0x705842, 'stone')
  for (let i = 0; i < 15; i++) {
    const gx = x + .9 + i * .53
    f.shape('crown', gx, .33, gardenZ + Math.sin(i) * .12, .61, .27, .51, 0x6c7b46)
    if (i % 2 === 0) f.shape('bulb', gx, .50, gardenZ, .23, .19, .23, 0xd9ae52)
  }
  f.tier = 'items'
  lamp(f, x + w / 2 - 1.2, front - 1.22, 3.35)
  return roof
}

/** Original public art, painted against the brick grain of the north wall. */
function mural(scene: T.Scene, lot: Footprint) {
  const palette = ['#ffd665', '#b94237', '#e0814b', '#286ca2', '#4b979c', '#233a56', '#efddaf']
  const art = canvasTexture(1024, 384, g => {
    g.scale(4/3,1.5)
    const random = rand(7814)
    g.fillStyle = palette[5]
    g.fillRect(0, 0, 768, 256)
    g.lineCap = 'round'
    for (let layer = 0; layer < 8; layer++) {
      g.fillStyle = palette[layer % palette.length]
      g.beginPath()
      g.moveTo(-16, 112 + layer * 23)
      for (let i = 0; i <= 6; i++) {
        const x = i * 132, y = 88 + layer * 23 + Math.sin(i * 1.55 + layer * .2) * 62
        g.quadraticCurveTo(x - 75, y - 36, x, y)
      }
      g.lineTo(784, 256)
      g.lineTo(-16, 256)
      g.fill()
    }
    // Sun, spokes and switchbacks reference the trail network.
    g.fillStyle = '#f5c35b'
    g.beginPath()
    g.arc(529, 85, 56, 0, tau)
    g.fill()
    for (let i = 0; i < 15; i++) {
      const angle = i / 15 * tau
      const x = 529 + Math.cos(angle) * 67, y = 85 + Math.sin(angle) * 67
      if (y < 22 || y > 120) continue
      g.strokeStyle = i%2 ? '#f6d883' : '#e9a04a'
      g.lineWidth = 2 + random()*2
      g.beginPath()
      g.moveTo(x,y)
      g.lineTo(x+Math.cos(angle)*12,y+Math.sin(angle)*12)
      g.stroke()
    }
    g.strokeStyle = '#edd6ac'
    g.lineWidth = 3
    for (const [cx, cy, radius] of [[234, 160, 52], [371, 153, 53]]) {
      g.beginPath()
      g.arc(cx, cy, radius, 0, tau)
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12
        g.moveTo(cx, cy)
        g.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
      }
      g.stroke()
    }
    g.strokeStyle = '#f6e5c4'
    g.lineWidth = 8
    g.beginPath()
    g.moveTo(234, 160)
    g.lineTo(274, 100)
    g.lineTo(310, 156)
    g.lineTo(234, 160)
    g.moveTo(274, 100)
    g.lineTo(339, 86)
    g.lineTo(310, 156)
    g.moveTo(339, 86)
    g.lineTo(371, 153)
    g.moveTo(327, 83)
    g.lineTo(345, 77)
    g.moveTo(263, 93)
    g.lineTo(286, 94)
    g.stroke()
    g.fillStyle = '#f0debb'
    g.font = 'bold italic 32px Georgia'
    g.fillText('Bentonville', 495, 188)
    g.font = 'bold 9px Arial'
    g.fillText('WHERE THE OZARKS MEET THE ROAD', 497, 204)
    for (let i = 0; i < 18700; i++) {
      g.fillStyle = i % 2 ? 'rgba(37,26,23,.15)' : 'rgba(244,224,188,.16)'
      g.fillRect(random() * 768, random() * 256, 1 + random() * 4, 1)
    }
    g.fillStyle = 'rgba(98,76,61,.21)'
    for (let i = 0; i < 52; i++) {
      g.fillRect(0, i * 5, 768, 1)
      for (let x = i % 2 * 7; x < 768; x += 14) g.fillRect(x, i * 5, 1, 5)
    }
  })
  const height = lot.h-.95
  const paint = new T.Mesh(new T.PlaneGeometry(lot.w-.95,height),new T.MeshLambertMaterial({map:art}))
  paint.name = 'Ozark switchback mural'
  paint.position.set(lot.x,height/2+.49,lot.z-lot.d/2-.043)
  paint.rotation.y = Math.PI
  paint.receiveShadow = true
  scene.add(paint)
  return paint
}

function recordMural(scene: T.Scene, lot: Footprint) {
  const art = canvasTexture(512, 224, g => {
    const random = rand(65359)
    g.fillStyle = '#263f4d'
    g.fillRect(0, 0, 512, 224)
    g.strokeStyle = '#a6c5b1'
    g.lineWidth = 1.5
    g.strokeRect(9, 9, 494, 206)
    g.strokeRect(13, 13, 486, 198)
    g.fillStyle = '#dbb581'
    g.beginPath()
    g.arc(124, 112, 66, 0, tau)
    g.fill()
    g.fillStyle = '#302e39'
    g.beginPath()
    g.arc(124, 112, 56, 0, tau)
    g.fill()
    for (const r of [19, 26, 36, 44, 48, 52]) {
      g.strokeStyle = '#71675d'
      g.beginPath()
      g.arc(124, 112, r, .23, 5.43)
      g.stroke()
    }
    g.fillStyle = '#c48065'
    g.beginPath()
    g.arc(124, 112, 15, 0, tau)
    g.fill()
    g.fillStyle = '#f2e3c1'
    g.font = 'bold 29px Arial'
    g.fillText('DOWNTOWN', 213, 100)
    g.font = 'italic bold 34px Georgia'
    g.fillText('in grooves', 219, 143)
    g.fillStyle = '#d1aa7a'
    g.font = 'bold 11px Arial'
    g.fillText('BENTONVILLE • ARKANSAS', 226, 166)
    for (let i = 0; i < 4200; i++) {
      g.fillStyle = i % 3 ? 'rgba(104,84,72,.10)' : 'rgba(244,224,188,.13)'
      g.fillRect(random()*512, random()*224, 1 + random()*3, 1)
    }
    g.fillStyle = 'rgba(67,50,36,.20)'
    for (let y = 2, row = 0; y < 224; y += 6, row++) {
      g.fillRect(0, y, 512, 1)
      for (let x = row%2*7; x < 512; x += 14) g.fillRect(x, y, 1, 6)
    }
  })
  const mural = new T.Mesh(new T.PlaneGeometry(8.9, 3.89), new T.MeshLambertMaterial({map:art}))
  mural.name = 'Downtown in Grooves masonry mural'
  mural.position.set(lot.x + lot.w / 2 + .044, 4.37, lot.z + 6.85)
  mural.rotation.y = Math.PI / 2
  mural.receiveShadow = true
  scene.add(mural)
  return mural
}

export class DowntownLandmarks {
  readonly towerSupports = towerSupports
  private readonly tower: ReturnType<typeof waterTower>
  private readonly murals: T.Mesh[]
  private readonly steeple?: T.Mesh

  constructor(f: Fabric, footprints: Footprint[], software = false) {
    this.tower = waterTower(f,software)
    this.murals = []
    const dryGoods = footprints.find(b => b.label === 'DRY GOODS')
    if (dryGoods) this.murals.push(mural(f.scene,dryGoods))
    const recordShop = footprints.find(b => b.label === 'VINYL ROOM')
    if (recordShop) this.murals.push(recordMural(f.scene, recordShop))
    const church = footprints.find(isHistoricChurch)
    if (church) this.steeple = historicChurch(f, church)
  }

  update(x: number, z: number, reach: number) {
    const {mesh,close,distant} = this.tower
    const distance = Math.hypot(x - mesh.position.x,z - mesh.position.z)
    mesh.visible = reach > 3 && distance < reach + 35
    if (mesh.visible) {
      const threshold = mesh.geometry === close ? 116 : 104
      mesh.geometry = distance < threshold ? close : distant
    }
    for (const mural of this.murals) mural.visible = reach > 3 && Math.hypot(x - mural.position.x, z - mural.position.z) < Math.min(reach,125)
    if (this.steeple) this.steeple.visible = reach > 3 && Math.hypot(x - this.steeple.position.x, z - this.steeple.position.z) < reach + 15
  }
}
