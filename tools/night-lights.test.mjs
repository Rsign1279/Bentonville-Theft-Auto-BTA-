// Round three, Package B: street lights beyond downtown, their pools, the Medium+
// pool and beam style, and the night exposure lift. Pure checks plus the three.js
// batches in node (no WebGL).
import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const root = new URL('..', import.meta.url).pathname
const load = async contents => {
  const {outputFiles: [bundle]} = await build({stdin: {contents, resolveDir: root}, bundle: true, platform: 'node', format: 'esm', write: false})
  return import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
}
const sites = await load(`export * from './src/nightlights/sites'; export * from './src/nightlights/selection'; export {tireRoadDistance} from './src/world/mapData'`)
const three = await load(`export {PerspectiveCamera, Scene, CustomBlending, AdditiveBlending, DstColorFactor, OneFactor} from 'three'
  export {applyExposure, exposureHint} from './src/core/remasterRendering'
  export * from './src/world/roadLights'
  export {VehicleBeams, setVehicleBeamStyle} from './src/world/vehicleBeams'`)

test('every family is placed and the arterials are lit end to end', () => {
  const count = kind => sites.lamps.filter(l => l.kind === kind).length
  assert.ok(count('cobra') >= 150, `cobra heads: ${count('cobra')}`)
  assert.ok(count('post') >= 150, `globe posts: ${count('post')}`)
  assert.ok(count('corner') >= 80, `junction lamps: ${count('corner')}`)
  for (const street of ['Walton Blvd / US-71B', '14th Street', 'Tiger Boulevard']) {
    const along = sites.lamps.filter(l => l.street === street).map(l => street.startsWith('Walton') ? l.z : l.x).sort((a, b) => a - b)
    assert.ok(along.length >= 40, `${street}: ${along.length}`)
    // No dark stretch longer than three spacings outside the I-49 crossing and the
    // Walton Blvd lots (Package C's ground, where 14th Street meets Walton).
    const exempt = at => at > -1750 && at < -1350 || street === '14th Street' && at > -520 && at < -280
    const gaps = along.slice(1).map((v, i) => [along[i], v - along[i]]).filter(([at, gap]) => gap > 135 && !exempt(at))
    assert.deepEqual(gaps, [], `${street} has long unlit stretches`)
  }
})

test('heads hang over the carriageway and poles stand behind the kerb', () => {
  for (const l of sites.lamps) {
    assert.ok(Number.isFinite(l.x + l.z + l.headX + l.headZ + l.headY + l.yaw))
    const foot = sites.tireRoadDistance(l.x, l.z)
    assert.ok(foot >= .6 + sites.poleRadius[l.kind], `${l.kind} at ${l.x},${l.z} stands ${foot.toFixed(2)} m from the road`)
    if (l.kind === 'cobra') assert.ok(sites.tireRoadDistance(l.headX, l.headZ) < 0, 'cobra head over the road')
    if (l.kind === 'post') {
      assert.ok(Math.abs(l.x) >= 250 || Math.abs(l.z) >= 240, 'posts only beyond the downtown box')
      assert.equal(l.headX, l.x)
    }
    // The arm points from the pole to the head.
    if (l.kind !== 'post') {
      assert.ok(Math.abs(Math.sin(l.yaw) - (l.headX - l.x) / Math.hypot(l.headX - l.x, l.headZ - l.z)) < 1e-9)
    }
  }
})

test('selection: nearest first, capped, ranged, filtered', () => {
  const items = Array.from({length: 200}, (_, i) => ({x: (i % 20) * 30, z: Math.floor(i / 20) * 30}))
  const grid = new sites.LampGrid(items)
  const near = grid.nearest(0, 0, 100, 5)
  assert.equal(near.length, 5)
  assert.equal(near[0], 0)
  const d = i => Math.hypot(items[i].x, items[i].z)
  for (let i = 1; i < near.length; i++) assert.ok(d(near[i]) >= d(near[i - 1]))
  assert.ok(grid.nearest(0, 0, 100, 500).every(i => d(i) <= 100))
  assert.ok(grid.nearest(0, 0, 400, 50, p => p.x > 100).every(i => items[i].x > 100))
  assert.deepEqual(grid.nearest(0, 0, 0, 5), [])
  assert.deepEqual(grid.nearest(0, 0, 100, 0), [])
})

test('budgets: nothing on Low, more poles and pools per tier', () => {
  assert.deepEqual(sites.poleBudget(0, 48, 24), {poles: 0, range: 0, pools: 0, solids: 0})
  const medium = sites.poleBudget(1, 24, 12), high = sites.poleBudget(2, 48, 24), ultra = sites.poleBudget(3, 80, 40)
  assert.ok(medium.poles < high.poles && high.poles < ultra.poles)
  assert.ok(medium.range <= high.range && high.range <= ultra.range)
  assert.equal(high.pools, 24)
})

test('the solid pool moves with the player in steps and empties on Low', () => {
  const grid = new sites.LampGrid(sites.lamps)
  const pool = new sites.SolidPool(grid, 150, 20)
  const first = pool.update(-360, 100, 40)
  assert.ok(first && first.size > 0 && first.size <= 40)
  assert.equal(pool.update(-360, 105, 40), null, 'no churn for a short move')
  assert.ok(pool.update(-360, 160, 40))
  const off = pool.update(-360, 160, 0)
  assert.equal(off.size, 0)
  for (const i of first) assert.ok(Math.hypot(sites.lamps[i].x + 360, sites.lamps[i].z - 100) <= 150)
})

function camera() {
  const view = new three.PerspectiveCamera(54, 16 / 9, .08, 900)
  view.position.set(0, 4, 12)
  view.lookAt(0, 0, -40)
  view.updateMatrixWorld(true)
  return view
}

test('late lamps join an installed batch, a style raises the cap, removal restores it', () => {
  const scene = new three.Scene()
  for (let z = -6; z > -90; z -= 3) for (const x of [-4, 3]) three.registerRoadLight(scene, x, z, 5, 0xffdfa5)
  const update = three.installRoadLights(scene, () => .06, 5)
  const [mesh] = scene.children
  update(camera(), 1, 0, true)
  assert.equal(mesh.geometry.drawRange.count, 24 * 150, 'base cap without a style')
  assert.equal(scene.children.length, 1, 'no colour pass without a style')
  assert.equal(mesh.material.blending, three.AdditiveBlending)
  const remove = three.addRoadLights(scene, Array.from({length: 30}, (_, i) => ({x: 10, z: -4 - i * 3, height: 9.4, color: 0xffb867})))
  three.setRoadLightStyle(scene, {extraPools: 24, range: 175, gain: .3, lift: .05})
  update(camera(), 1, 0, true)
  assert.equal(mesh.geometry.drawRange.count, 48 * 150, 'style adds pools')
  const colour = scene.children[1]
  assert.equal(colour.visible, true, 'a lift adds the warm colour pass')
  assert.equal(colour.geometry, mesh.geometry, 'the colour pass shares the pool patches')
  assert.equal(colour.material.blendSrc, three.OneFactor)
  assert.equal(mesh.material.blending, three.CustomBlending)
  assert.equal(mesh.material.blendSrc, three.DstColorFactor, 'pools scale the lit surface, they do not paint over it')
  assert.equal(mesh.material.blendDst, three.OneFactor)
  remove()
  three.setRoadLightStyle(scene, null)
  update(camera(), 1, 0, true)
  assert.equal(mesh.geometry.drawRange.count, 24 * 150)
  assert.equal(mesh.material.blending, three.AdditiveBlending)
  assert.equal(colour.visible, false, 'Low look is back to one draw')
  assert.equal(scene.children.length, 2, 'no lights; only the hidden colour pass')
  remove()
})

test('the beam style is opt-in and reversible', () => {
  const scene = new three.Scene()
  const beams = new three.VehicleBeams(scene, 5, () => 0, () => 1)
  const pose = {x: 0, y: 0, z: 0, yaw: 0, kind: 'Courier'}
  beams.update(pose, 1, 0)
  const [mesh] = scene.children
  assert.equal(mesh.material.blending, three.AdditiveBlending)
  const legacy = mesh.material.uniforms.strength.value
  three.setVehicleBeamStyle({gain: .26})
  beams.update(pose, 1, 0)
  assert.equal(mesh.material.blending, three.CustomBlending)
  assert.ok(mesh.material.uniforms.strength.value < legacy)
  three.setVehicleBeamStyle(null)
  beams.update(pose, 1, 0)
  assert.equal(mesh.material.blending, three.AdditiveBlending)
  assert.equal(mesh.material.uniforms.strength.value, legacy)
})

test('the night exposure lift applies only while the module sets it', () => {
  const renderer = {toneMapping: 0, toneMappingExposure: 1}
  const base = three.exposureHint(21.3).exposure
  three.applyExposure(renderer, 21.3)
  assert.equal(renderer.toneMappingExposure, base)
  globalThis.__btaNightExposure = 1.3
  three.applyExposure(renderer, 21.3)
  assert.ok(Math.abs(renderer.toneMappingExposure - base * 1.3) < 1e-9)
  globalThis.__btaNightExposure = undefined
  three.applyExposure(renderer, 21.3)
  assert.equal(renderer.toneMappingExposure, base)
})

test('with the style, overlapping pools share their light instead of compounding', () => {
  const scene = new three.Scene()
  three.registerRoadLight(scene, 0, -20, 5, 0xffffff)
  three.registerRoadLight(scene, 40, -60, 5, 0xffffff)
  three.registerRoadLight(scene, 43, -60, 5, 0xffffff)
  const update = three.installRoadLights(scene, () => 0, 5)
  const [mesh] = scene.children
  const peak = () => {
    const tint = mesh.geometry.attributes.bulbTint, out = []
    for (let i = 0; i < mesh.geometry.drawRange.count / 150; i++) out.push(tint.getX(i * 36))
    return out.sort((a, b) => b - a)
  }
  update(camera(), 1, 0, true)
  assert.deepEqual(peak(), [1, 1, 1], 'Low keeps full tint')
  three.setRoadLightStyle(scene, {extraPools: 0, range: 175, gain: 2})
  update(camera(), 1, 0, true)
  const styled = peak()
  assert.equal(styled[0], 1, 'a lone lamp keeps its full share')
  assert.ok(styled[1] < .6 && styled[2] < .6, `crowded lamps share: ${styled}`)
  three.setRoadLightStyle(scene, null)
  update(camera(), 1, 0, true)
  assert.deepEqual(peak(), [1, 1, 1])
})

test('room windows patch the lit-window batches and restore them untouched', async () => {
  const lib = await load(`export {roomWindows} from './src/nightlights/rooms'; export {setFacadeWindowLight, facadeWindows} from './src/world/blockFacades'
    export {Scene, Mesh, BoxGeometry, MeshLambertMaterial} from 'three'`)
  const scene = new lib.Scene()
  const material = new lib.MeshLambertMaterial({emissive: 0xffffff})
  const original = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;') }
  material.onBeforeCompile = original
  const mesh = new lib.Mesh(new lib.BoxGeometry(), material)
  mesh.name = 'City / face sashLit'
  const other = new lib.Mesh(new lib.BoxGeometry(), new lib.MeshLambertMaterial())
  other.name = 'City / box lamp'
  scene.add(mesh, other)
  const rooms = lib.roomWindows()
  assert.equal(rooms.apply(scene), 1)
  const shader = {uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <emissivemap_fragment>'}
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /facadeRoom\(vRoomBay,vRoomPane\)/)
  assert.ok(shader.uniforms.facadeLit && shader.uniforms.facadeTime)
  assert.notEqual(material.customProgramCacheKey(), new lib.MeshLambertMaterial().customProgramCacheKey())
  rooms.restore()
  assert.equal(material.onBeforeCompile, original)
  assert.equal(rooms.count, 0)
  // Lit share follows the evening.
  lib.setFacadeWindowLight(20.5, 0); const evening = lib.facadeWindows.lit.value
  lib.setFacadeWindowLight(3.5, 0); const late = lib.facadeWindows.lit.value
  assert.ok(evening >= .55 && evening <= .6 && late >= .35 && late < evening, `${evening} ${late}`)
})
