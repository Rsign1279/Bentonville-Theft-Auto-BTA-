import * as THREE from 'three'
import type {RegionalTraining} from '../systems/regionalTraining'

const crateMaterial = new THREE.MeshLambertMaterial()
const indicatorMaterial = new THREE.MeshLambertMaterial({emissive: 0x7a8f87, emissiveIntensity: .32})
const crateShape = new THREE.BoxGeometry(1, 1, 1)
const lightShape = new THREE.CylinderGeometry(.5, .5, 1, 16)
const colors = {
  canvas: 0x274844, cream: 0xffe6bf, amber: 0xffba63, mint: 0x8df7bf,
  coral: 0xffb18a, indigo: 0x50658b, rubber: 0x223740, pale: 0xdeefe8,
}

type CameraLocation = {position: {x: number; z: number}}

export class RegionalTrainingView {
  readonly root = new THREE.Group()
  private readonly frames = new THREE.InstancedMesh(crateShape, crateMaterial, 24)
  private readonly panels = new THREE.InstancedMesh(lightShape, indicatorMaterial, 9)
  private readonly position = new THREE.Vector3()
  private readonly rotation = new THREE.Quaternion()
  private readonly scale = new THREE.Vector3()
  private readonly matrix = new THREE.Matrix4()
  private readonly color = new THREE.Color()
  private readonly upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * .5)
  private readonly hitCounts = {frames: 0, panels: 0}

  constructor(scene: THREE.Scene, private readonly groundAt: (x: number, z: number) => number = () => 0) {
    this.root.name = 'Coler Trail Skills'
    this.root.visible = false
    for (const mesh of [this.frames, this.panels]) {
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      // This activity already has exact outdoor and radial visibility checks.
      mesh.frustumCulled = false
      this.root.add(mesh)
    }
    scene.add(this.root)
  }

  /** Allocate the eventual color attribute without activating the practice site. */
  prepareShaderMeshes() {
    for (const mesh of [this.frames, this.panels]) {
      if (!mesh.instanceColor) mesh.setColorAt(0, this.color.setHex(0xffffff))
    }
    return this.root
  }

  private instance(group: keyof RegionalTrainingView['hitCounts'], color: number, x: number, y: number, z: number,
                   width: number, height: number, depth: number, vertical = false) {
    const mesh = this[group]
    const i = this.hitCounts[group]++
    this.position.set(x, y, z)
    this.scale.set(width, height, depth)
    this.matrix.compose(this.position, vertical ? this.upright : this.rotation, this.scale)
    mesh.setMatrixAt(i, this.matrix)
    mesh.setColorAt(i, this.color.setHex(color))
  }

  update(camera: CameraLocation, training: RegionalTraining, outdoor: boolean) {
    const dx = training.site.x - camera.position.x
    const dz = training.site.z - camera.position.z
    this.root.visible = outdoor && dx * dx + dz * dz < 74 * 74
    if (!this.root.visible) return

    this.hitCounts.frames = 0
    this.hitCounts.panels = 0
    const {x, z} = training.site
    const y = this.groundAt(x, z)
    this.instance('frames', colors.canvas, x, y + .34, z, 1.25, .68, .87)
    this.instance('frames', colors.cream, x, y + .72, z, 1.34, .12, .94)
    this.instance('panels', training.active ? colors.mint : colors.amber, x, y + .83, z, .41, .09, .41)

    for (const block of training.cover) {
      const level = this.groundAt(block.x, block.z)
      this.instance('frames', colors.canvas, block.x, level + .62, block.z, block.width, 1.24, block.depth)
      this.instance('frames', colors.cream, block.x, level + 1.1, block.z, block.width + .04, .15, block.depth + .04)
      this.instance('frames', colors.mint, block.x, level + .24, block.z, block.width + .04, .08, block.depth + .04)
    }

    for (const target of training.targets) {
      if (target.status === 'returned') continue
      const {x, z} = target
      const level = this.groundAt(x, z)
      const base = target.closeOnly ? colors.indigo : colors.canvas
      const face = target.status === 'paused' ? colors.amber : target.status === 'ready' ? colors.coral : colors.mint
      this.instance('frames', colors.rubber, x, level + .15, z, .96, .29, .8)
      this.instance('frames', base, x, level + .49, z, .75, .54, .62)
      this.instance('frames', colors.pale, x, level + .85, z, .54, .26, .36)
      this.instance('panels', face, x, level + .92, z + .21, .49, .1, .49, true)
      this.instance('panels', face, x, level + .92, z - .21, .49, .1, .49, true)
    }

    for (const key of ['frames', 'panels'] as const) {
      const mesh = this[key]
      mesh.count = this.hitCounts[key]
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}
