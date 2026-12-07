import * as T from 'three'
import {rand} from './mapData'
import type {SolidWorld} from './solidWorld'

const tau = Math.PI * 2
const centerZ = 2
const terraceRadius = 7.6
export const squareSceneryMargin = 80 // Fabric can retain plaza instances beyond the nominal reach at diagonal chunk bounds.

function squarePavingTexture(software: boolean) {
  const atlasTile = software ? 256 : 512
  const canvas = document.createElement('canvas')
  canvas.width = atlasTile * 2
  canvas.height = atlasTile
  const g = canvas.getContext('2d')!
  const rng = rand(2908)
  const brick = ['#a56954','#ac6d57','#a66853','#ab715b','#9d624e','#b3735e']
  const stone = ['#c9bda7','#d6cbb4','#c6b89f','#cdbfa9']
  const radius = atlasTile / 2 - 2
  const unit = radius / terraceRadius
  const band = (inner: number, outer: number, a: number, b: number) => {
    g.beginPath()
    g.arc(0, 0, outer, a, b)
    g.arc(0, 0, inner, b, a, true)
    g.closePath()
  }
  g.fillStyle = '#785c4e'
  g.fillRect(0, 0, atlasTile, atlasTile)
  g.save()
  g.translate(atlasTile / 2, atlasTile / 2)
  for (let i = 0; i < 17; i++) {
    const inner = (3.66 + i * .230) * unit
    const outer = inner + .207 * unit
    const edging = i === 5 || i === 16
    const count = Math.round(tau * inner / ((edging ? .94 : .44) * unit))
    const turn = tau / count
    for (let j = 0; j < count; j++) {
      const a = (j + (i % 2) / 2) * turn
      const colors = edging ? stone : brick
      g.fillStyle = colors[Math.floor(rng() * colors.length)]
      band(inner, outer, a, a + turn - .027 * unit / inner)
      g.fill()
    }
  }
  g.restore()
  for (let i = 0; i < (software ? 900 : 3600); i++) {
    g.fillStyle = rng() < .54 ? 'rgba(75,47,33,.12)' : 'rgba(228,191,151,.16)'
    g.fillRect(rng() * atlasTile, rng() * atlasTile, 1 + rng() * 2, 1)
  }
  // Each coping segment reads the same strip in UV space. The narrow dark
  // joints and skirting remain visible without 24 overlapping solid blocks.
  const joint = atlasTile * .018
  g.fillStyle = '#b8ad97'
  g.fillRect(atlasTile, 0, atlasTile, atlasTile)
  g.save()
  g.beginPath(); g.rect(atlasTile, 0, atlasTile, atlasTile); g.clip()
  const profile = g.createLinearGradient(0, 0, 0, atlasTile)
  profile.addColorStop(0, '#aaa28f')
  profile.addColorStop(.28, '#b8ac94')
  profile.addColorStop(.34, '#ddd3bc')
  profile.addColorStop(.72, '#cec1a9')
  profile.addColorStop(1, '#a49a87')
  g.fillStyle = profile
  g.fillRect(atlasTile + joint, 0, atlasTile - joint * 2, atlasTile)
  for (let i = 0; i < 380; i++) {
    g.fillStyle = rng() < .5 ? 'rgba(77,62,45,.11)' : 'rgba(255,249,223,.31)'
    g.fillRect(atlasTile + rng() * atlasTile, rng() * atlasTile, 1 + 3 * rng(), 1)
  }
  g.restore()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = software ? 1 : 4
  return map
}

function basinPaving(software: boolean) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  const vertex = (x: number, y: number, z: number, u: number, v: number) => {
    positions.push(x, y, z + centerZ)
    uv.push(u, v)
  }
  const segments = software ? 36 : 72
  vertex(0, .369, 0, .25, .5)
  for (let i = 0; i < segments; i++) {
    const a = i / segments * tau, c = Math.cos(a), s = Math.sin(a)
    vertex(c * terraceRadius, .369, s * terraceRadius, .25 + c * .246, .5 - s * .492)
    indices.push(0, (i + 1) % segments + 1, i + 1)
  }
  const profile = [[3.95,.51,0],[4.00,.55,.24],[4.00,.594,.32],[3.91,.651,.42],[3.58,.651,.68],[3.50,.623,.88],[3.50,.51,1]]
  const stones = 24, cuts = software ? 2 : 3
  for (let i = 0; i < stones; i++) {
    const first = positions.length / 3
    for (let j = 0; j <= cuts; j++) {
      const a = (i + j / cuts) / stones * tau, c = Math.cos(a), s = Math.sin(a)
      for (const [radius, height, v] of profile) {
        vertex(c * radius, height, s * radius, .502 + .496 * j / cuts, 1 - v)
      }
    }
    for (let j = 0; j < cuts; j++) for (let k = 0; k < profile.length - 1; k++) {
      const a = first + j * profile.length + k, b = a + profile.length
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({map: squarePavingTexture(software)}))
  mesh.name = 'Bentonville Square / circular pavers and limestone fountain coping'
  mesh.receiveShadow = true
  return mesh
}

/** All low planting in the square shares one static vertex buffer. */
export class SquareDetails {
  private readonly paving: T.Mesh
  private readonly plants: T.Mesh
  private readonly positions: number[] = []
  private readonly colours: number[] = []
  private readonly rng = rand(53107)
  private readonly colour = new T.Color()
  private readonly software: boolean

  constructor(scene: T.Scene, software: boolean, solids?: SolidWorld) {
    this.software = software
    this.paving = basinPaving(software)
    solids?.terrainGeometry(this.paving.geometry, new T.Matrix4(), false)
    this.plants = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide}))
    this.plants.name = 'Bentonville Square / native grasses and bedding flowers'
    this.plants.receiveShadow = true
    scene.add(this.paving, this.plants)
  }

  private triangle(color: number, ...vertices: number[]) {
    this.positions.push(...vertices)
    this.colour.setHex(color)
    const {r, g, b} = this.colour
    this.colours.push(r,g,b,r,g,b,r,g,b)
  }

  flower(x: number, y: number, z: number, color: number, size = 1) {
    const a = this.rng() * tau, c = Math.cos(a) * size, s = Math.sin(a) * size
    const h = (.24 + .12 * this.rng()) * size
    this.triangle(0x536b3b, x-.024,y,z, x+.024,y,z, x+.045*c,y+h,z+.045*s)
    this.triangle(0x6a8545, x-.056*s,y,z+.056*c, x+.05*s,y+.07*size,z-.05*c, x+.18*c,y+.17*size,z+.18*s)
    this.triangle(0x688246, x-.055*c,y,z-.055*s, x+.05*c,y+.075*size,z+.05*s, x-.19*s,y+.12*size,z+.19*c)
    const px = x+.045*c, py = y+h, pz = z+.045*s
    for (const direction of [-1,1]) {
      const bx = .12*c*direction, bz = .12*s*direction
      this.triangle(color, px,py-.045*size,pz, px+bx-.055*s,py+.047*size,pz+bz+.055*c, px+bx+.055*s,py+.033*size,pz+bz-.055*c)
      if (!this.software) this.triangle(color, px,py-.045*size,pz, px-.11*s*direction-.06*c,py+.038*size,pz+.11*c*direction-.06*s, px-.11*s*direction+.06*c,py+.057*size,pz+.11*c*direction+.06*s)
    }
  }

  finish() {
    const geometry = this.plants.geometry
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colours, 3))
    geometry.computeVertexNormals()
    this.positions.length = this.colours.length = 0
  }

  update(x: number, z: number, reach: number) {
    const distance = x * x + (z - centerZ) ** 2
    this.paving.visible = reach > 3 && distance < (reach + squareSceneryMargin) ** 2
    this.plants.visible = reach > 3 && distance < Math.min(reach + 26, this.software ? 78 : 116) ** 2
  }
}
