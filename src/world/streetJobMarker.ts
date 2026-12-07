import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { REFLECTION_EXCLUDED_LAYER } from '../core/remasterRendering'

type GroundPoint = { readonly x: number; readonly z: number }
type CameraLocation = { position: { x: number; z: number } }

const viewRange = 92
let checkpointGeometry: THREE.BufferGeometry | undefined
let tokenGeometry: THREE.BufferGeometry | undefined
let markerMaterial: THREE.MeshBasicMaterial | undefined

function painted(shape: THREE.BufferGeometry, ink: number) {
  const geometry = shape.index ? shape.toNonIndexed() : shape
  if (geometry !== shape) shape.dispose()
  const color = new THREE.Color(ink)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.deleteAttribute('normal')
  geometry.deleteAttribute('uv')
  return geometry
}

function ring(inner: number, outer: number, radiusSteps: number, color: number, from = 0, length = Math.PI * 2) {
  return painted(new THREE.RingGeometry(inner, outer, radiusSteps, 1, from, length).rotateX(-Math.PI / 2), color)
}

function buildMarker(collecting: boolean) {
  const mint = 0x79dccb
  const gold = 0xffbb64
  const parts = collecting
    ? [
        ring(.56, .66, 20, gold),
        painted(new THREE.CylinderGeometry(.29, .29, .105, 8).rotateX(Math.PI / 2).translate(0, .56, 0), gold),
        painted(new THREE.OctahedronGeometry(.145).scale(.84, 1, .44).translate(0, .56, 0), 0xffedb5),
      ]
    : [
        ring(1.36, 1.44, 32, mint),
        painted(new THREE.OctahedronGeometry(.28).scale(1, 1.24, 1).translate(0, .55, 0), 0xbaf2df),
      ]
  if (!collecting) for (let i = 0; i < 4; i++) parts.push(ring(1.24, 1.45, 4, mint, i * Math.PI / 2 - .19, .38))
  const geometry = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return geometry
}

/** A single, depth-tested landmark for the current Side Jobs checkpoint. */
export class StreetJobMarker {
  private mesh?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

  constructor(private readonly scene: THREE.Scene, private readonly groundAt: (x: number, z: number) => number) {}

  update(point: GroundPoint | null, camera: CameraLocation, time: number, collecting = false) {
    if (!point || (point.x - camera.position.x) ** 2 + (point.z - camera.position.z) ** 2 > viewRange ** 2) {
      if (this.mesh) this.mesh.visible = false
      return
    }

    const geometry = collecting ? tokenGeometry ??= buildMarker(true) : checkpointGeometry ??= buildMarker(false)
    if (!this.mesh) {
      markerMaterial ??= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      this.mesh = new THREE.Mesh(geometry, markerMaterial)
      this.mesh.name = 'Side Jobs · checkpoint'
      this.mesh.layers.set(REFLECTION_EXCLUDED_LAYER)
      this.mesh.position.set(point.x, this.groundAt(point.x, point.z) + .065, point.z)
      this.scene.add(this.mesh)
    }

    const marker = this.mesh
    marker.geometry = geometry
    marker.visible = true
    if (point.x !== marker.position.x || point.z !== marker.position.z)
      marker.position.set(point.x, this.groundAt(point.x, point.z) + .065, point.z)
    marker.rotation.y = time * (collecting ? 1.7 : .46)
  }
}
