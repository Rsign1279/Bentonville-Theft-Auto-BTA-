// Round three, Package A: leaf litter under the forest stands. One instanced
// draw of soft-edged decals, each tilted to the ground under its tree so it
// neither floats nor sinks on the museum slopes.
import * as T from 'three'
import type {CanopyTree} from './cardModels'

function litterTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const paint = canvas.getContext('2d')!
  let s = 4021
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const c = size / 2
  // A soft brown duff base, densest at the middle.
  const base = paint.createRadialGradient(c, c, size * .05, c, c, size * .5)
  base.addColorStop(0, 'rgba(92,72,46,.88)')
  base.addColorStop(.62, 'rgba(98,80,52,.62)')
  base.addColorStop(1, 'rgba(104,88,58,0)')
  paint.fillStyle = base
  paint.fillRect(0, 0, size, size)
  // Fallen oak and hickory leaves: ochre, tan and a few dull greens.
  const tones = ['#8a6a3c', '#a07a44', '#6f5532', '#7d6a3e', '#5b5a34', '#b08a50', '#5a4328']
  for (let i = 0; i < 1400; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * size * .47
    const x = c + Math.cos(a) * d, y = c + Math.sin(a) * d
    const fade = 1 - d / (size * .5)
    paint.save()
    paint.translate(x, y)
    paint.rotate(r() * Math.PI * 2)
    paint.globalAlpha = Math.min(1, .25 + fade * 1.1) * (.6 + r() * .4)
    paint.fillStyle = tones[Math.floor(r() * tones.length)]
    const l = 2.5 + r() * 4, w = l * (.35 + r() * .25)
    paint.beginPath()
    paint.ellipse(0, 0, w, l, 0, 0, Math.PI * 2)
    paint.fill()
    paint.restore()
  }
  // A few twigs.
  paint.globalAlpha = .55
  paint.strokeStyle = '#4a3826'
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * size * .38, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d
    const b = r() * Math.PI * 2, l = 6 + r() * 16
    paint.lineWidth = .8 + r()
    paint.beginPath()
    paint.moveTo(x, y)
    paint.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l)
    paint.stroke()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  texture.name = 'Canopy leaf litter'
  return texture
}

export class LeafLitter {
  readonly mesh: T.InstancedMesh
  private readonly texture = litterTexture()
  constructor(private readonly scene: T.Scene, private readonly ground?: (x: number, z: number) => number, cap = 2600) {
    const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const material = new T.MeshLambertMaterial({map: this.texture, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4})
    this.mesh = new T.InstancedMesh(geometry, material, cap)
    this.mesh.name = 'Canopy leaf litter'
    this.mesh.receiveShadow = true
    this.mesh.count = 0
    this.mesh.visible = false
    // Just after the ground and road decals, before anything standing.
    this.mesh.renderOrder = -5
    scene.add(this.mesh)
  }
  fill(trees: readonly CanopyTree[]) {
    const matrix = new T.Matrix4(), q = new T.Quaternion(), normal = new T.Vector3(), up = new T.Vector3(0, 1, 0)
    const scale = new T.Vector3(), position = new T.Vector3()
    let n = 0
    for (const tree of trees) {
      if (n >= this.mesh.instanceMatrix.count) break
      const radius = Math.min(5.5, Math.max(2.2, tree.spread * 1.15))
      let tilt = q.identity()
      if (this.ground && tree.y > .05) {
        const e = radius * .7
        const dx = this.ground(tree.x + e, tree.z) - this.ground(tree.x - e, tree.z)
        const dz = this.ground(tree.x, tree.z + e) - this.ground(tree.x, tree.z - e)
        normal.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize()
        if (normal.y > .8) tilt = q.setFromUnitVectors(up, normal)
      }
      const yaw = tree.seed * Math.PI * 2
      tilt.multiply(new T.Quaternion().setFromAxisAngle(up, yaw))
      position.set(tree.x, tree.y + .035, tree.z)
      scale.set(radius * 2, 1, radius * 2 * (.8 + (tree.seed * 7 % 1) * .4))
      matrix.compose(position, tilt, scale)
      this.mesh.setMatrixAt(n++, matrix)
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.computeBoundingSphere()
  }
  update(visible: boolean) { this.mesh.visible = visible && this.mesh.count > 0 }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as T.Material).dispose()
    this.mesh.dispose()
    this.texture.dispose()
  }
}
