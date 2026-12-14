import * as T from 'three'

/**
 * Planar reflection for the nearest water body (Ultra).
 *
 * The mirror camera, texture matrix and oblique near-plane clip follow
 * three.js's Reflector (examples/jsm/objects/Reflector.js, MIT licence, see
 * public/licenses/three.txt), which in turn follows Eric Lengyel's oblique
 * frustum paper. Changes here: a horizontal plane at the water level only,
 * the capture is half the drawing-buffer size, it runs outside the main
 * render (before it) on the main camera only, and the texture matrix is
 * kept in world space from the capture so frames that reuse the previous
 * capture still sample it in the right place.
 */
export interface WaterPlanarStats { passes: number; calls: number; triangles: number; width: number; height: number; skipped: string }

const bias = new T.Matrix4().set(
  .5, 0, 0, .5,
  0, .5, 0, .5,
  0, 0, .5, .5,
  0, 0, 0, 1,
)

export class WaterPlanarReflection {
  readonly target: T.WebGLRenderTarget
  /** World position -> capture UV (homogeneous), valid for the last capture. */
  readonly matrix = new T.Matrix4()
  readonly stats: WaterPlanarStats = {passes: 0, calls: 0, triangles: 0, width: 0, height: 0, skipped: ''}
  private readonly camera = new T.PerspectiveCamera()
  private readonly plane = new T.Plane()
  private readonly clip = new T.Vector4()
  private readonly q = new T.Vector4()
  private readonly eye = new T.Vector3()
  private readonly look = new T.Vector3()
  private readonly forward = new T.Vector3()
  private readonly up = new T.Vector3()
  private readonly size = new T.Vector2()
  private captured = false

  constructor(private readonly scale = .5, private readonly clipBias = .003, type: T.TextureDataType = T.HalfFloatType) {
    this.target = new T.WebGLRenderTarget(2, 2, {
      type, samples: 0, depthBuffer: true,
      minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true,
    })
    this.target.texture.name = 'Water planar reflection'
  }

  get ready() { return this.captured }

  /**
   * Render the scene mirrored about y = level from `camera` into the target.
   * `hide` runs before the pass and returns the function that undoes it.
   */
  capture(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, level: number, hide: () => () => void) {
    camera.updateMatrixWorld()
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    if (this.eye.y <= level + .02) { this.stats.skipped = 'camera at or below the water'; return false }
    renderer.getDrawingBufferSize(this.size)
    const width = Math.max(64, Math.round(this.size.x * this.scale)), height = Math.max(64, Math.round(this.size.y * this.scale))
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height)

    // Mirror the eye, the look point and the up vector across the plane.
    const mirror = this.camera
    this.forward.set(0, 0, -1).transformDirection(camera.matrixWorld)
    this.look.copy(this.eye).add(this.forward)
    this.up.set(0, 1, 0).transformDirection(camera.matrixWorld)
    mirror.position.set(this.eye.x, 2 * level - this.eye.y, this.eye.z)
    mirror.up.set(this.up.x, -this.up.y, this.up.z)
    mirror.lookAt(this.look.x, 2 * level - this.look.y, this.look.z)
    mirror.far = Math.min(camera.far, 1400)
    mirror.near = camera.near
    mirror.layers.set(0)
    mirror.updateMatrixWorld()
    mirror.projectionMatrix.copy(camera.projectionMatrix)
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    this.matrix.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse)

    // Oblique near plane at the water so nothing below it reaches the mirror.
    this.plane.set(new T.Vector3(0, 1, 0), -level).applyMatrix4(mirror.matrixWorldInverse)
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant)
    const projection = mirror.projectionMatrix.elements
    this.q.set(
      (Math.sign(this.clip.x) + projection[8]) / projection[0],
      (Math.sign(this.clip.y) + projection[9]) / projection[5],
      -1,
      (1 + projection[10]) / projection[14],
    )
    this.clip.multiplyScalar(2 / this.clip.dot(this.q))
    projection[2] = this.clip.x
    projection[6] = this.clip.y
    projection[10] = this.clip.z + 1 - this.clipBias
    projection[14] = this.clip.w

    const restore = hide()
    const previous = renderer.getRenderTarget()
    const xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate
    const info = renderer.info, autoReset = info.autoReset
    const calls = info.render.calls, triangles = info.render.triangles
    info.autoReset = false
    renderer.xr.enabled = false
    renderer.shadowMap.autoUpdate = false
    try {
      renderer.setRenderTarget(this.target)
      renderer.state.buffers.depth.setMask(true)
      if (!renderer.autoClear) renderer.clear()
      renderer.render(scene, mirror)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.xr.enabled = xr
      renderer.shadowMap.autoUpdate = shadows
      this.stats.calls = info.render.calls - calls
      this.stats.triangles = info.render.triangles - triangles
      info.autoReset = autoReset
      restore()
    }
    this.stats.passes++
    this.stats.width = width
    this.stats.height = height
    this.stats.skipped = ''
    this.captured = true
    return true
  }

  dispose() {
    this.target.dispose()
    this.captured = false
  }
}
