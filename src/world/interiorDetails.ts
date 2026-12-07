import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {waterBodies} from '../systems/waterBodies'
import {lightSoftwareWorldVertices} from './lowWorldLighting'
import type {Room} from './interiors'

type Shape = 'bevel' | 'round' | 'cylinder' | 'box'
export type InteriorDetail = readonly [shape: Shape, x: number, y: number, z: number,
  width: number, height: number, depth: number, color: number, yaw?: number, pitch?: number, roll?: number]

type Floor = 'oak' | 'polished' | 'slate' | 'mosaic' | 'rubber' | 'court'
type Finish = Readonly<{
  floor: Floor; wall: number; shade: number; ceiling: number; trim: number; accent: number;
  lighting: number; fixture: 'pendant' | 'strip' | 'track';
}>

export const interiorFinishes = {
  shop:         {floor: 'oak',      wall: 0xd2c6a8, shade: 0xa3aa95, ceiling: 0xe1d6bd, trim: 0x6c4f39, accent: 0x41655a, lighting: 0xffdeb6, fixture: 'pendant'},
  garage:       {floor: 'slate',    wall: 0xbbc6c2, shade: 0xa2b0ac, ceiling: 0xc3ceca, trim: 0x414f53, accent: 0x47787b, lighting: 0xeaeeee, fixture: 'strip'},
  museum:       {floor: 'polished', wall: 0xede1cb, shade: 0xd9c9ab, ceiling: 0xe9dec5, trim: 0x775a43, accent: 0x9b7852, lighting: 0xffeada, fixture: 'track'},
  diner:        {floor: 'mosaic',   wall: 0xe5d3ad, shade: 0xbdad90, ceiling: 0xe0cfaf, trim: 0x72513e, accent: 0x537872, lighting: 0xffdfbd, fixture: 'pendant'},
  gym:          {floor: 'rubber',   wall: 0xd4ddcd, shade: 0xa8baad, ceiling: 0xdbe3dc, trim: 0x4b6059, accent: 0x427664, lighting: 0xe7f0e9, fixture: 'strip'},
  pool:         {floor: 'oak',      wall: 0xd2c1a9, shade: 0xa9b4a0, ceiling: 0xcac7ae, trim: 0x604938, accent: 0x376760, lighting: 0xffe3b9, fixture: 'pendant'},
  home:         {floor: 'oak',      wall: 0xe7d3b9, shade: 0xd4b4a0, ceiling: 0xefdcc8, trim: 0x80604a, accent: 0x9c695f, lighting: 0xffe3c3, fixture: 'pendant'},
  station:      {floor: 'polished', wall: 0xd0d8d4, shade: 0xacbec4, ceiling: 0xdce3dc, trim: 0x4a5d68, accent: 0x466981, lighting: 0xebeee7, fixture: 'strip'},
  outfitter:    {floor: 'oak',      wall: 0xdacead, shade: 0xaeb59a, ceiling: 0xddcfb0, trim: 0x68503a, accent: 0x647755, lighting: 0xffe4bd, fixture: 'track'},
  roadhouse:    {floor: 'mosaic',   wall: 0xe8ddc5, shade: 0xbfb5a2, ceiling: 0xe1dcc7, trim: 0x555d59, accent: 0x9a463e, lighting: 0xffece1, fixture: 'pendant'},
  lobby:        {floor: 'polished', wall: 0xded9c8, shade: 0xbecbc4, ceiling: 0xe5d5b7, trim: 0x686354, accent: 0x557875, lighting: 0xffefdd, fixture: 'track'},
  precinct:     {floor: 'polished', wall: 0xd8dcce, shade: 0xb6c2c5, ceiling: 0xe1e4d7, trim: 0x4b5b64, accent: 0x486480, lighting: 0xf0efe3, fixture: 'strip'},
  commons:      {floor: 'polished', wall: 0xd9e0d3, shade: 0xbbd2cc, ceiling: 0xd8e1d9, trim: 0x587575, accent: 0x448299, lighting: 0xf0f9ed, fixture: 'strip'},
  tigerGym:     {floor: 'court',    wall: 0xd8c6ad, shade: 0xc5ad91, ceiling: 0xe9dbbf, trim: 0x695f54, accent: 0x9d5334, lighting: 0xffeece, fixture: 'strip'},
  wolverineGym: {floor: 'court',    wall: 0xd0d9d8, shade: 0xb7c5ca, ceiling: 0xdee3df, trim: 0x546371, accent: 0x516e93, lighting: 0xe6f1ec, fixture: 'strip'},
  library:      {floor: 'oak',      wall: 0xe4d7ba, shade: 0xc0c9b7, ceiling: 0xe9e0c9, trim: 0x785d49, accent: 0x527364, lighting: 0xffedcd, fixture: 'track'},
  amazeum:      {floor: 'rubber',   wall: 0xd7e1d8, shade: 0xb7c8bc, ceiling: 0xe1ddd0, trim: 0x756957, accent: 0x467a80, lighting: 0xeef6ed, fixture: 'strip'},
  thaden:       {floor: 'polished', wall: 0xd9dfdc, shade: 0xaebec5, ceiling: 0xe5e9dd, trim: 0x58636a, accent: 0x496b81, lighting: 0xeaf3f0, fixture: 'track'},
} satisfies Record<Room, Finish>

const highCeilings: Partial<Record<Room, number>> = {
  museum: 6, commons: 6, tigerGym: 7.2, wolverineGym: 7.2, library: 5.6, amazeum: 6.3, thaden: 5.8,
}
export const interiorHeight = (room: Room) => highCeilings[room] ?? 4.8

const expandedBevel = new RoundedBoxGeometry(1, 1, 1, 1, .12)
expandedBevel.deleteAttribute('uv')
const partGeometry: Record<Shape, THREE.BufferGeometry> = {
  box: new THREE.BoxGeometry(1, 1, 1),
  bevel: mergeVertices(expandedBevel, 1e-6),
  round: new THREE.SphereGeometry(.5, 10, 7),
  cylinder: new THREE.CylinderGeometry(.5, .5, 1, 12),
}
const furnishings = new THREE.MeshLambertMaterial({emissive: 0x181818})
const softwareFurnishings = furnishings.clone()
lightSoftwareWorldVertices(softwareFurnishings)

type CullBatch = {
  mesh: THREE.InstancedMesh
  boxes: THREE.Box3[]
  matrices: Float32Array
  colors: Float32Array
}

function furnishingVisibility(batches: readonly CullBatch[]) {
  const frustum = new THREE.Frustum()
  const transform = new THREE.Matrix4()
  const projection = new THREE.Matrix4()
  const lastPosition = new THREE.Vector3(Infinity, Infinity, Infinity)
  const lastDirection = new THREE.Vector3()
  const direction = new THREE.Vector3()
  return (camera: THREE.Camera) => {
    direction.setFromMatrixColumn(camera.matrixWorld, 2)
    // Padded bounds cover the small changes between updates while the camera settles.
    if (lastPosition.distanceToSquared(camera.position) < .12 ** 2 && lastDirection.dot(direction) > .999992 &&
      projection.equals(camera.projectionMatrix)) return
    lastPosition.copy(camera.position)
    lastDirection.copy(direction)
    projection.copy(camera.projectionMatrix)
    frustum.setFromProjectionMatrix(transform.multiplyMatrices(projection, camera.matrixWorldInverse))
    for (const {mesh, boxes, matrices, colors} of batches) {
      let count = 0
      const matrixBuffer = mesh.instanceMatrix.array
      const colorBuffer = mesh.instanceColor!.array
      for (let i = 0; i < boxes.length; i++) {
        if (!frustum.intersectsBox(boxes[i])) continue
        matrixBuffer.set(matrices.subarray(i * 16, (i + 1) * 16), count * 16)
        colorBuffer.set(colors.subarray(i * 3, (i + 1) * 3), count * 3)
        count++
      }
      mesh.count = count
      if (!count) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceColor!.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, count * 16)
      mesh.instanceColor!.addUpdateRange(0, count * 3)
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    }
  }
}

export function addInteriorBatches(parent: THREE.Group, details: readonly InteriorDetail[], software = false) {
  const byShape = new Map<Shape, InteriorDetail[]>()
  for (const detail of details) {
    const shape = detail[0]
    const batch = byShape.get(shape)
    if (batch) batch.push(detail)
    else byShape.set(shape, [detail])
  }
  const transform = new THREE.Object3D(), color = new THREE.Color()
  const cullBatches: CullBatch[] = []
  for (const [shape, batch] of byShape) {
    const mesh = new THREE.InstancedMesh(partGeometry[shape], software ? softwareFurnishings : furnishings, batch.length)
    mesh.name = `Interior furnishings / ${shape}`
    mesh.receiveShadow = true
    const bounds = software && batch.length >= 12 ? [] as THREE.Box3[] : null
    for (const [i, part] of batch.entries()) {
      const [, x, y, z, w, h, d, tint, yaw = 0, pitch = 0, roll = 0] = part
      transform.position.set(x, y, z)
      transform.scale.set(w, h, d)
      transform.rotation.set(pitch, yaw, roll, 'YXZ')
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
      mesh.setColorAt(i, color.setHex(tint))
      if (bounds) {
        bounds.push(new THREE.Box3(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5))
          .applyMatrix4(transform.matrix).translate(parent.position).expandByScalar(.45))
      }
    }
    if (bounds) {
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage)
      cullBatches.push({mesh, boxes: bounds, matrices: mesh.instanceMatrix.array.slice() as Float32Array,
        colors: mesh.instanceColor!.array.slice() as Float32Array})
    }
    parent.add(mesh)
  }
  return cullBatches.length ? furnishingVisibility(cullBatches) : undefined
}

function rng() {
  let seed = 2230509
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
}

function wood(g: CanvasRenderingContext2D, light: boolean, random: () => number) {
  for (let strip = 0; strip < 8; strip++) {
    const y = strip * 32, tone = Math.floor(random() * 19)
    g.fillStyle = light ? `rgb(${164 + tone} ${120 + tone} ${72 + tone})` : `rgb(${113 + tone} ${74 + tone} ${43 + tone})`
    g.fillRect(0, y, 256, 32)
    g.fillStyle = '#301e1a55'; g.fillRect(0, y, 256, 1)
    g.fillStyle = '#ffedc45e'; g.fillRect(0, y + 1, 256, 1)
    const joint = (strip * 73 + 18) % 256
    g.fillStyle = '#301e1a66'; g.fillRect(joint, y + 2, 1, 30)
    for (let grain = 0; grain < 21; grain++) {
      g.fillStyle = grain % 2 ? '#3a211b26' : '#f8d1a02b'
      const x = Math.floor(random() * 256), line = y + 2 + Math.floor(random() * 29), length = 8 + random() * 65
      g.fillRect(x, line, length, 1)
      if (x + length > 256) g.fillRect(0, line, x + length - 256, 1)
    }
  }
}

function stone(g: CanvasRenderingContext2D, finish: Floor, random: () => number) {
  const mosaic = finish === 'mosaic', polished = finish === 'polished'
  const size = mosaic ? 32 : 64
  g.fillStyle = mosaic ? '#8b8373' : polished ? '#aea292' : '#686f6d'
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += size) for (let x = 0; x < 256; x += size) {
    const tone = Math.floor(random() * 13)
    const blueTile = mosaic && (x / size + y / size) % 4 === 0
    const base = blueTile ? [109, 122, 118] : mosaic ? [189, 174, 144] : polished ? [184, 172, 149] : [117, 122, 117]
    g.fillStyle = `rgb(${base[0] + tone} ${base[1] + tone} ${base[2] + tone})`
    g.fillRect(x + 1, y + 1, size - 2, size - 2)
    if (!mosaic) {
      g.fillStyle = '#ffead34b'; g.fillRect(x + 1, y + 1, size - 2, 1)
    }
  }
  for (let i = 0; i < (mosaic ? 400 : 1450); i++) {
    const x = Math.floor(random() * 256), y = Math.floor(random() * 256)
    if (x % size < 2 || y % size < 2 || x % size === size - 1 || y % size === size - 1) continue
    g.fillStyle = i % 3 === 0 ? '#594b384f' : '#e2d6b15e'
    g.fillRect(x, y, i % 7 === 0 ? 2 : 1, 1)
  }
}

const floorMaterials = new Map<string, THREE.MeshLambertMaterial>()

function materialForFloor(finish: Floor, software: boolean) {
  const key = `${finish}:${software}`
  const existing = floorMaterials.get(key)
  if (existing) return existing
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  const random = rng()
  if (finish === 'oak' || finish === 'court') wood(context, finish === 'court', random)
  else if (finish === 'rubber') {
    context.fillStyle = '#535b56'; context.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 3900; i++) {
      context.fillStyle = i % 3 ? '#9da99e68' : '#353627a5'
      context.fillRect(random() * 256, random() * 256, i % 9 ? 1 : 2, 1)
    }
  } else stone(context, finish, random)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = software ? 1 : 4
  if (software) map.minFilter = THREE.LinearMipmapNearestFilter
  const material = new THREE.MeshLambertMaterial({map, emissive: 0x181716, vertexColors: true})
  if (software) lightSoftwareWorldVertices(material)
  floorMaterials.set(key, material)
  return material
}

export function addInteriorFloor(parent: THREE.Group, room: Room, w: number, d: number, software = false) {
  const {floor, fixture} = interiorFinishes[room]
  const plane = (width: number, depth: number, cols: number, rows: number) =>
    new THREE.PlaneGeometry(width, depth, cols, rows).rotateX(-Math.PI / 2)
  const columns = software ? 10 : 16
  const rows = software ? 10 : 18
  const pool = waterBodies.commonsPool.shape
  let geometry
  if (room === 'commons' && pool.kind === 'rect') {
    const x = pool.x - parent.position.x, z = pool.z - parent.position.z
    const left = x - pool.halfWidth, right = x + pool.halfWidth
    const front = z - pool.halfDepth, back = z + pool.halfDepth
    const west = -(w + .6) / 2, east = -west, north = -(d + .6) / 2, south = -north
    const patches = [[west,left,north,south], [right,east,north,south], [left,right,north,front], [left,right,back,south]].map(
      ([x0,x1,z0,z1]) => plane(x1-x0,z1-z0,Math.max(1,Math.round(columns*(x1-x0)/(w+.6))),
        Math.max(1,Math.round(rows*(z1-z0)/(d+.6)))).translate((x0+x1)/2,0,(z0+z1)/2))
    geometry = mergeGeometries(patches)!
    for (const patch of patches) patch.dispose()
  } else geometry = plane(w + .6,d + .6,columns,rows)
  const point = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
  const colors = new Float32Array(uv.count * 3)
  const rotate = room === 'shop' || room === 'pool'
  const wood = floor === 'oak' || floor === 'court'
  const xRepeat = w / (wood && !rotate ? 5.6 : 3.6), zRepeat = d / (wood && rotate ? 5.6 : 3.6)
  for (let i = 0; i < uv.count; i++) {
    const u = (room === 'commons' ? .5 + point.getX(i) / (w + .6) : uv.getX(i)) * xRepeat
    const v = (room === 'commons' ? .5 - point.getZ(i) / (d + .6) : uv.getY(i)) * zRepeat
    uv.setXY(i, rotate ? v : u, rotate ? u : v)
    const x = Math.abs(point.getX(i)) / w, z = point.getZ(i) / d
    const edge = Math.min(.5 - x, .5 - Math.abs(z))
    // Bake the muted glow under each bank of fixtures and the wall's contact shadow.
    const spill = fixture === 'pendant' ? 1 - 3 * Math.abs(z + .27) : 1 - 4 * Math.abs(x - .28)
    const light = .72 + .25 * THREE.MathUtils.clamp(edge * 7, 0, 1) + .1 * Math.max(0, spill)
    colors.set([light + .025, light, light - .018], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mesh = new THREE.Mesh(geometry, materialForFloor(floor, software))
  mesh.name = `Interior floor / ${floor}`
  if (software) mesh.renderOrder = 1
  mesh.position.y = -.003
  mesh.receiveShadow = true
  parent.add(mesh)
}

export function interiorArchitecture(room: Room, w: number, d: number, h: number): InteriorDetail[] {
  const {accent, trim, ceiling, fixture, lighting} = interiorFinishes[room]
  const wide = w >= 27
  const plinth = .16, rail = wide ? 1.38 : .9
  const details: InteriorDetail[] = [
    ['box', -w / 2 + .035, plinth / 2, 0, .09, plinth, d, trim],
    ['box', w / 2 - .035, plinth / 2, 0, .09, plinth, d, trim],
    ['box', 0, plinth / 2, -d / 2 + .035, w, plinth, .09, trim],
    ['box', 0, .012, d / 2 - .16, 2.25, .023, .28, 0x85795e],
  ]
  for (const s of [-1, 1]) {
    details.push(['box', s * (w / 2 - .026), rail, 0, .058, .055, d - .15, accent],
      ['box', s * (w / 2 - .035), h - .1, 0, .08, .14, d, trim],
      ['box', s * (w / 2 - .022), h - .19, 0, .06, .025, d - .15, ceiling],
      ['box', s * 1.1, 1.21, d / 2 - .025, .14, 2.42, .09, trim],
      ['box', s * (w / 4 + .67), plinth / 2, d / 2 - .035, w / 2 - 1.34, plinth, .09, trim])
  }
  details.push(['box', 0, 2.44, d / 2 - .025, 2.34, .13, .09, trim],
    ['box', 0, h - .09, -d / 2 + .04, w, .15, .09, trim])

  if (fixture === 'pendant') {
    // Several small pendants above the service area keep sightlines open at eye height.
    for (const x of [-w * .26, 0, w * .26]) {
      const y = h - .72, z = -d * .27
      details.push(['cylinder', x, h - .27, z, .045, .52, .045, trim],
        ['bevel', x, y + .07, z, .53, .27, .44, accent],
        ['bevel', x, y - .07, z, .43, .075, .35, lighting])
    }
  } else {
    const run = fixture === 'track' ? .72 : wide ? 3.2 : 1.95
    for (const s of [-1, 1]) {
      const x = s * w * .28
      for (let z = -d / 2 + 2.4; z < d / 2 - 1; z += wide ? 5.1 : 4) {
        details.push(['box', x, h - .09, z, .3, .17, run + .16, trim],
          ['bevel', x, h - .187, z, .22, .045, run, lighting])
      }
    }
  }
  return details
}
