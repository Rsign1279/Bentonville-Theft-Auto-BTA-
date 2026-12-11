import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { Color, Mesh, PerspectiveCamera, Scene, ShaderMaterial, Texture, Vector3, Vector4 } from 'three'

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `export * from './src/world/waterSurfaces';
      export * from './src/world/waterNormals';
      export * from './src/world/waterPlanar';
      export * from './src/world/squareFountainWater';
      export {RegionalWaterView} from './src/world/regionalWaterView';
      export {RegionalWater} from './src/systems/regionalWater';
      export {waterBodies} from './src/systems/waterBodies';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error',
})
const lib = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16)
const rings = () => ({ entries: { value: [] }, active: { value: 0 } })

// Recorded from realism-redesign 167d996, before the realistic tier existed.
// Low, software and the museum overview must keep exactly these programs.
const shippedShaders = {
  bed: 'fb8fe9bad3f74579', top: '6de569c6df03c5b4', topSoftware: '35f3c73491a1dc3f',
  overview: 'e1619a9cc94e8a18', fountain: '0abae515df53aec4',
}
const shippedGeometry = {
  'northLake/bed/hw': 'bafd1adf2711d59b', 'northLake/bed/sw': 'a8f7388db31a0159', 'northLake/top/hw': 'c3b6bb1a5b4c61d0',
  'northLake/top/sw': 'ec867af8301726c1', 'museumPond/bed/hw': 'c2c7c429611494e7', 'museumPond/bed/sw': '0b28701d1e796785',
  'museumPond/top/hw': 'b2b061a419efef25', 'museumPond/top/sw': '1cdcac79935db5fb', 'colerCreek/bed/hw': 'acf632955f535931',
  'colerCreek/bed/sw': '4186fdda39487a7e', 'colerCreek/top/hw': '385ffa2f73be06ea', 'colerCreek/top/sw': '385ffa2f73be06ea',
  'memorialPool/bed/hw': '45e325c352612cde', 'memorialPool/bed/sw': '45e325c352612cde', 'memorialPool/top/hw': '9844631cf24dda1e',
  'memorialPool/top/sw': '9844631cf24dda1e', 'commonsPool/bed/hw': '4de764dcf354b03b', 'commonsPool/bed/sw': '4de764dcf354b03b',
  'commonsPool/top/hw': '1b8a577ea641336d', 'commonsPool/top/sw': '1b8a577ea641336d',
}
const program = material => hash(material.vertexShader + '\n//\n' + material.fragmentShader)

test('shipped water programs and meshes (Low, software, overview) are byte-identical', () => {
  for (const body of Object.values(lib.waterBodies)) {
    assert.equal(program(lib.waterMaterial(body, true, false, rings())), shippedShaders.bed, body.id)
    assert.equal(program(lib.waterMaterial(body, true, true, rings())), shippedShaders.bed, body.id)
    assert.equal(program(lib.waterMaterial(body, false, false, rings())), shippedShaders.top, body.id)
    assert.equal(program(lib.waterMaterial(body, false, true, rings())), shippedShaders.topSoftware, body.id)
    for (const floor of [true, false]) for (const software of [false, true]) {
      const geometry = lib.waterGeometry(body, floor, software)
      const digest = createHash('sha256')
      for (const name of ['position', 'waterData', 'bedColor']) digest.update(Buffer.from(geometry.getAttribute(name).array.buffer))
      digest.update(Buffer.from(new Uint32Array(geometry.index.array).buffer))
      const key = `${body.id}/${floor ? 'bed' : 'top'}/${software ? 'sw' : 'hw'}`
      assert.equal(digest.digest('hex').slice(0, 16), shippedGeometry[key], key)
    }
  }
  assert.equal(program(lib.waterMaterial(lib.waterBodies.museumPond, false, true, rings(), true)), shippedShaders.overview)
  const scene = new Scene()
  new lib.SquareFountainWater(scene, false)
  assert.equal(program(scene.getObjectByName('Bentonville Square / fountain ripples').material), shippedShaders.fountain)
})

test('tier names, numbers and the ?water= override map onto four levels', () => {
  assert.deepEqual(['off', 'low', 'medium', 'high', 'ultra', 0, 1, 2, 3, 7, -2, NaN].map(lib.waterDetailLevel), [0, 0, 1, 2, 3, 0, 1, 2, 3, 3, 0, 0])
  assert.equal(lib.waterDetailOverride(''), null)
  assert.equal(lib.waterDetailOverride('?verify&water=ultra'), 3)
  assert.equal(lib.waterDetailOverride('?water=medium'), 1)
  assert.equal(lib.waterDetailOverride('?water=off'), 0)
})

test('the detail map tiles seamlessly and carries slopes, foam web and height', () => {
  const size = lib.waterNormalSize
  const { bytes } = lib.waterNormalPixels(size)
  assert.equal(bytes.length, size * size * 4)
  // Mean step across the wrap (both axes) matches the mean step inside.
  let seam = 0, inner = 0
  for (let i = 0; i < size; i++) for (let channel = 0; channel < 4; channel++) {
    seam += Math.abs(bytes[(i * size) * 4 + channel] - bytes[(i * size + size - 1) * 4 + channel])
    seam += Math.abs(bytes[i * 4 + channel] - bytes[((size - 1) * size + i) * 4 + channel])
    inner += Math.abs(bytes[(i * size + size / 2) * 4 + channel] - bytes[(i * size + size / 2 - 1) * 4 + channel])
    inner += Math.abs(bytes[(size / 2 * size + i) * 4 + channel] - bytes[((size / 2 - 1) * size + i) * 4 + channel])
  }
  assert.ok(seam < inner * 1.3, `seam ${seam} vs interior ${inner}`)
  for (const wave of lib.waterWaveSet()) assert.ok(Number.isInteger(wave.kx) && Number.isInteger(wave.ky))
  const mean = channel => { let sum = 0; for (let i = channel; i < bytes.length; i += 4) sum += bytes[i]; return sum / (size * size) }
  assert.ok(Math.abs(mean(0) - 127.5) < 6 && Math.abs(mean(1) - 127.5) < 6, 'slopes average to flat water')
  assert.ok(mean(2) > 8 && mean(2) < 200, 'foam web has both cells and edges')
})

test('the default view keeps the shipped look; Medium and up swap outdoor water only on hardware', () => {
  lib.waterDetailBus.set(0, null)
  const scene = new Scene(), camera = new PerspectiveCamera(), water = new lib.RegionalWater()
  const view = new lib.RegionalWaterView(scene)
  const lake = scene.getObjectByName('Lake Bella Vista / water')
  camera.position.set(-416, 2, -1310)
  view.update(camera, water, 3, 1, 0, 0, true, false)
  const [bed, surface] = lake.children
  assert.equal(program(surface.material), shippedShaders.top)
  assert.equal(program(bed.material), shippedShaders.bed)
  view.setDetail('medium')
  view.update(camera, water, 3, 1, 0, 0, true, false)
  assert.match(surface.material.name, /realistic surface/)
  assert.match(bed.material.name, /realistic bed/)
  assert.equal(surface.material.transparent, true)
  assert.equal(surface.material.depthWrite, false)
  assert.equal('WATER_PROBE' in surface.material.defines, false)
  assert.equal(view.stats.planarBody, null)
  view.update(camera, water, 3, 1, 0, 0, true, true)
  assert.equal(program(surface.material), shippedShaders.topSoftware, 'software ignores the tier')
  view.setDetail('off')
  view.update(camera, water, 3, 1, 0, 0, true, false)
  assert.equal(program(surface.material), shippedShaders.top)

  const pool = lib.waterBodies.commonsPool
  view.setDetail('ultra')
  camera.position.set(pool.shape.x, 2, pool.shape.z)
  view.update(camera, water, 3, 1, 0, 0, false, false, { room: 'commons' })
  const indoor = scene.getObjectByName(pool.name + ' / water').children[1]
  assert.equal(program(indoor.material), shippedShaders.top, 'the indoor pool keeps its look')
})

test('High takes the probe; Ultra picks the nearest body within 160 m above its surface', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), water = new lib.RegionalWater()
  const view = new lib.RegionalWaterView(scene)
  const probe = { isRenderTargetTexture: true, image: [{ width: 128 }], isTexture: true }
  view.setDetail('high', { texture: probe, weight: .8 })
  camera.position.set(-416, 2, -1310)
  view.update(camera, water, 3, 1, 0, 0, true, false)
  const surface = scene.getObjectByName('Lake Bella Vista / water').children[1]
  assert.equal('WATER_PROBE' in surface.material.defines, true)
  assert.equal(surface.material.uniforms.probeMap.value, probe)
  assert.equal(surface.material.uniforms.probeLod.value, 7)
  assert.equal(surface.material.uniforms.probeFlip.value, 1)
  assert.equal(surface.material.uniforms.probeWeight.value, .8)
  assert.equal(view.stats.planarBody, null)
  view.setDetail('ultra')
  view.update(camera, water, 3, 1, 0, 0, true, false)
  view.update(camera, water, 3.1, 1, 0, 0, true, false)
  assert.equal(view.stats.planarBody, 'northLake')
  assert.equal('WATER_PLANAR' in surface.material.defines, true)
  camera.position.set(-416, -.5, -1400)
  view.update(camera, water, 3.2, 1, 0, 0, true, false)
  assert.equal(view.stats.planarBody, null, 'no planar from below the surface')
  camera.position.set(-416, 2, -1100)
  view.update(camera, water, 3.3, 1, 0, 0, true, false)
  assert.equal(view.stats.planarBody, null, 'beyond 160 m')
  view.setDetail('medium')
  view.update(camera, water, 3.4, 1, 0, 0, true, false)
  assert.equal('WATER_PLANAR' in surface.material.defines, false)
})

test('the creek carries a downstream flow that slows at its banks', () => {
  const creek = lib.waterBodies.colerCreek
  const geometry = lib.realisticWaterGeometry(creek, false)
  const flow = geometry.getAttribute('flow')
  assert.equal(flow.count, geometry.getAttribute('position').count)
  const first = creek.shape.points[0], last = creek.shape.points.at(-1)
  const downstream = new Vector3(last.x - first.x, 0, last.z - first.z).normalize()
  for (let i = 0; i < flow.count; i++) {
    const speed = Math.hypot(flow.getX(i), flow.getY(i))
    assert.ok(speed > .05 && speed <= 1.1)
    assert.ok(flow.getX(i) * downstream.x + flow.getY(i) * downstream.z > 0)
  }
  assert.ok(Math.hypot(flow.getX(2), flow.getY(2)) > Math.hypot(flow.getX(0), flow.getY(0)), 'centre faster than bank')
  assert.equal(lib.realisticWaterGeometry(lib.waterBodies.northLake, false).getAttribute('flow'), undefined)
})

test('fountain: shipped by default, realistic pool on Medium, soft spray on High, untouched on software', () => {
  lib.waterDetailBus.set(0, null)
  const scene = new Scene()
  const fountain = new lib.SquareFountainWater(scene, false)
  const disc = scene.getObjectByName('Bentonville Square / fountain ripples')
  const lines = scene.getObjectByName('Bentonville Square / fountain jets')
  fountain.update(0, 20, 400, 0, 1)
  assert.equal(program(disc.material), shippedShaders.fountain)
  fountain.setDetail('medium')
  fountain.update(0, 20, 400, 0, 1)
  assert.match(disc.material.name, /realistic fountain/)
  assert.equal(lines.visible, true)
  assert.equal(scene.getObjectByName('Bentonville Square / fountain spray'), undefined)
  fountain.setDetail('high')
  fountain.update(0, 20, 400, 0, 1)
  const spray = scene.getObjectByName('Bentonville Square / fountain spray')
  assert.equal(spray.visible, true)
  assert.equal(lines.visible, false)
  assert.equal(spray.geometry.instanceCount, 12 * 24)
  fountain.setDetail('off')
  fountain.update(0, 20, 400, 0, 1)
  assert.equal(program(disc.material), shippedShaders.fountain)
  assert.equal(spray.visible, false)
  assert.equal(lines.visible, true)
  fountain.dispose()

  const softScene = new Scene()
  const soft = new lib.SquareFountainWater(softScene, true)
  soft.setDetail('ultra')
  soft.update(0, 20, 400, 0, 1)
  assert.equal(softScene.getObjectByName('Bentonville Square / fountain ripples').material.type, 'MeshLambertMaterial')
  soft.dispose()
})

test('the lake view forwards its tier to the fountain through the shared bus', () => {
  const scene = new Scene()
  const fountain = new lib.SquareFountainWater(scene, false)
  const view = new lib.RegionalWaterView(new Scene())
  view.setDetail('medium')
  fountain.update(0, 20, 400, 0, 1)
  assert.match(scene.getObjectByName('Bentonville Square / fountain ripples').material.name, /realistic/)
  view.setDetail(0)
  fountain.update(0, 20, 400, 0, 1)
  assert.equal(program(scene.getObjectByName('Bentonville Square / fountain ripples').material), shippedShaders.fountain)
  fountain.dispose()
})

test('the planar capture mirrors the camera so points on the water land where the camera sees them', () => {
  const planar = new lib.WaterPlanarReflection()
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 1000)
  camera.position.set(3, 4.2, 9)
  camera.lookAt(-7, -1, -30)
  camera.updateMatrixWorld()
  let hidden = 0, restored = 0, rendered = 0
  const info = { autoReset: true, render: { calls: 10, triangles: 100 } }
  const renderer = {
    info, xr: { enabled: false }, shadowMap: { autoUpdate: true }, autoClear: true,
    state: { buffers: { depth: { setMask() {} } } },
    getDrawingBufferSize: target => target.set(1280, 720),
    getRenderTarget: () => null, setRenderTarget() {}, clear() {},
    render: () => { rendered++; info.render.calls += 7; info.render.triangles += 900 },
  }
  const level = .195
  assert.equal(planar.capture(renderer, new Scene(), camera, level, () => { hidden++; return () => restored++ }), true)
  assert.deepEqual([hidden, restored, rendered], [1, 1, 1])
  assert.deepEqual([planar.stats.calls, planar.stats.triangles, planar.stats.width, planar.stats.height], [7, 900, 640, 360])
  assert.equal(info.autoReset, true)
  assert.equal(renderer.shadowMap.autoUpdate, true)
  // A point above the water and the spot on the water where the camera sees
  // its reflection must land on the same texel of the capture.
  const eye = camera.position.clone()
  for (const [x, y, z] of [[-4, 3, -14], [0, 9, -26], [-9, 1.2, -45]]) {
    const image = new Vector3(x, 2 * level - y, z)
    const t = (level - eye.y) / (image.y - eye.y)
    const spot = eye.clone().lerp(image, t)
    const a = new Vector4(x, y, z, 1).applyMatrix4(planar.matrix)
    const b = new Vector4(spot.x, level, spot.z, 1).applyMatrix4(planar.matrix)
    assert.ok(a.w > 0 && b.w > 0)
    assert.ok(Math.abs(a.x / a.w - b.x / b.w) < 1e-6 && Math.abs(a.y / a.w - b.y / b.w) < 1e-6)
  }
  camera.position.y = level - .5
  camera.updateMatrixWorld()
  assert.equal(planar.capture(renderer, new Scene(), camera, level, () => () => {}), false)
  planar.dispose()
})

test('setDetail takes the game call (RealismTier, LocalProbeHook | null) and reads the probe texture live', () => {
  lib.waterDetailBus.set(0, null)
  const scene = new Scene(), camera = new PerspectiveCamera(), water = new lib.RegionalWater()
  const view = new lib.RegionalWaterView(scene)
  const fountainScene = new Scene()
  const fountain = new lib.SquareFountainWater(fountainScene, false)
  // Shaped like core/realismHooks LocalProbeHook: texture is null until the first face is ready.
  const cube = { isRenderTargetTexture: true, image: [{ width: 96 }], isTexture: true }
  let ready = false
  const hook = { get texture() { return ready ? cube : null }, update() {}, setBudget() {}, stats: () => ({}), dispose() {} }
  camera.position.set(-416, 2, -1310)
  for (const tier of [0, 1, 2, 3]) {
    view.setDetail(tier, tier >= 2 ? hook : null)
    fountain.setDetail(tier, tier >= 2 ? hook : null)
    assert.equal(view.detail, tier)
    assert.equal(fountain.detail, tier)
  }
  view.setDetail(2, hook)
  view.update(camera, water, 3, 1, 0, 0, true, false)
  const surface = scene.getObjectByName('Lake Bella Vista / water').children[1]
  assert.equal('WATER_PROBE' in surface.material.defines, false, 'no cube yet: sky only')
  ready = true
  view.update(camera, water, 3.1, 1, 0, 0, true, false)
  assert.equal('WATER_PROBE' in surface.material.defines, true)
  assert.equal(surface.material.uniforms.probeMap.value, cube)
  assert.equal(surface.material.uniforms.probeLod.value, Math.log2(96))
  view.setDetail(0, null)
  view.update(camera, water, 3.2, 1, 0, 0, true, false)
  assert.equal(program(surface.material), shippedShaders.top)
  fountain.dispose()
})

test('the sky probe is trusted only when it was rebuilt while the water watched', () => {
  const sky = new ShaderMaterial({ uniforms: { upper: { value: new Color(.1, .2, .5) }, lower: { value: new Color(.5, .6, .7) },
    solar: { value: new Vector3() }, sunBlend: { value: 0 } } })
  // A probe that already exists (maybe from another hour) is not trusted.
  const scene = new Scene()
  scene.add(new Mesh(undefined, sky))
  scene.environment = new Texture()
  lib.waterSky.watch(scene)
  lib.waterSky.update(scene)
  assert.equal(lib.waterSky.envTrust.value, 0)
  assert.equal(lib.waterSky.skyKnown.value, 1)
  scene.environment = new Texture()
  lib.waterSky.update(scene)
  assert.equal(lib.waterSky.envTrust.value, 1)
  assert.deepEqual(lib.waterSky.envTint.value.toArray(), [1, 1, 1])
  // The live sky darkens before the next rebuild: the probe is scaled down.
  sky.uniforms.upper.value.multiplyScalar(.5); sky.uniforms.lower.value.multiplyScalar(.5)
  lib.waterSky.update(scene)
  assert.ok(lib.waterSky.envTint.value.x < .6)
  // Frames without the water watching: a rebuild may be missed.
  lib.waterSky.idle()
  scene.environment = new Texture()
  lib.waterSky.update(scene)
  assert.equal(lib.waterSky.envTrust.value, 0)
  // A scene watched from before its first probe trusts that probe.
  const fresh = new Scene()
  fresh.add(new Mesh(undefined, sky))
  lib.waterSky.watch(fresh)
  fresh.environment = new Texture()
  lib.waterSky.update(fresh)
  assert.equal(lib.waterSky.envTrust.value, 1)
})
