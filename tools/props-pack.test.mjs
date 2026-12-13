// Round seven, package D (plan step 7): the Sculta-authored street prop pack.
// File size, one primitive per prop LOD with COLOR_0 and no texture, LOD
// triangle caps, bounding boxes against the box props they replace, the
// run-time append into the Kit buckets (same draws, LOD swap at 40 m), the box
// fallback, the committed sources and the licence boundary (Sculta never in
// package.json, src/ or the build).
import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'

const root = fileURLToPath(new URL('..', import.meta.url))
const packFile = `${root}public/props/props.glb`
const CAPS = {lod0: 600, lod1: 150, bytes: 150 * 1024}

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Kit, kitMeshes} from './src/places/kit'
      export * as props from './src/places/props'
      export {propNames, parsePropPack, setPropPack, attachPropLods, lodRange} from './src/places/glbProps'
      export {buildMomentary, buildMarket} from './src/places/arts'
      export {buildMuseum, buildColer, buildGreenway, buildWalton, buildMainStreet} from './src/places/regional'`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const bytes = readFileSync(packFile)
const pack = await m.parsePropPack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))

test('props.glb is within 150 KB and holds one primitive per prop LOD, COLOR_0, no textures', async () => {
  assert.ok(statSync(packFile).size <= CAPS.bytes, `props.glb ${statSync(packFile).size} bytes`)
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder})
  const doc = await io.read(packFile)
  const rootDoc = doc.getRoot()
  assert.equal(rootDoc.listTextures().length, 0, 'no textures')
  const names = new Set(rootDoc.listMeshes().map(x => x.getName()))
  for (const prop of m.propNames) for (const lod of [0, 1]) {
    const mesh = rootDoc.listMeshes().find(x => x.getName() === `${prop}_lod${lod}`)
    assert.ok(mesh, `${prop}_lod${lod}`)
    names.delete(`${prop}_lod${lod}`)
    const prims = mesh.listPrimitives()
    assert.equal(prims.length, 1, `${prop}_lod${lod} one primitive`)
    const p = prims[0]
    assert.ok(p.getAttribute('COLOR_0'), `${prop}_lod${lod} COLOR_0`)
    assert.equal(p.getAttribute('COLOR_0').getElementSize(), 4)
    assert.equal(p.getAttribute('TEXCOORD_0'), null, 'no uv')
    assert.equal(p.getMaterial()?.getBaseColorTexture() ?? null, null)
    const tris = p.getIndices().getCount() / 3
    assert.ok(tris <= (lod ? CAPS.lod1 : CAPS.lod0), `${prop}_lod${lod}: ${tris} triangles`)
  }
  assert.deepEqual([...names], [], 'no stray meshes')
})

test('LOD1 is much lighter than LOD0 for every prop', () => {
  for (const [name, [l0, l1]] of pack.props) {
    assert.ok(l0.triangles <= CAPS.lod0 && l1.triangles <= CAPS.lod1, name)
    assert.ok(l1.triangles * 2.5 <= l0.triangles, `${name}: ${l1.triangles} vs ${l0.triangles}`)
  }
})

/** Bounds of everything one prop call writes into a fresh kit at the origin. */
function bounds(draw) {
  const kit = new m.Kit(3)
  draw(kit)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const buckets = []
  for (const [bucket, s] of Object.entries(kit.streams)) {
    if (s.count) buckets.push(bucket)
    for (let i = 0; i < s.p.length; i += 3) for (let a = 0; a < 3; a++) {min[a] = Math.min(min[a], s.p[i + a]); max[a] = Math.max(max[a], s.p[i + a])}
  }
  return {min, max, buckets: buckets.sort(), kit}
}
const calls = {
  bench: k => m.props.bench(k, 0, 0, 0, 0),
  picnic: k => m.props.picnicTable(k, 0, 0, 0, 0),
  bikerack: k => m.props.bikeRack(k, 0, 0, 0, 0),
  bollard: k => m.props.bollard(k, 0, 0, 0),
  lightpole6: k => m.props.lightPole(k, 0, 0, 0, 6),
  lightpole7: k => m.props.lightPole(k, 0, 0, 0, 7),
  planter: k => m.props.planter(k, 0, 0, 0),
  boulder_a: k => m.props.boulder(k, 0, 0, 0, 1.2, 0),
  boulder_b: k => m.props.boulder(k, 0, 0, 0, .8, 1),
  bin: k => m.props.litterBin(k, 0, 0, 0),
  mailbox: k => m.props.mailbox(k, 0, 0, 0, 0),
  hydrant: k => m.props.hydrant(k, 0, 0, 0),
  shelter: k => m.props.busShelter(k, 0, 0, 0, 0),
  signboard: k => m.props.signBoard(k, 0, 0, 0, 0),
  signpost: k => m.props.signPost(k, 0, 0, 0, 0),
}

test('every prop fits the box prop it replaces (solids still fit) and keeps its buckets', () => {
  for (const [name, draw] of Object.entries(calls)) {
    m.setPropPack(undefined)
    const box = bounds(draw)
    m.setPropPack(pack)
    const glb = bounds(draw)
    m.setPropPack(undefined)
    // A boulder's box version is a 6-9 sided prism; its nominal footprint is the circle of radius r.
    const r = {boulder_a: 1.2, boulder_b: .8}[name]
    if (r) {box.min[0] = box.min[2] = -r; box.max[0] = box.max[2] = r}
    const size = box.max.map((x, a) => x - box.min[a]), big = Math.max(...size)
    for (let a = 0; a < 3; a++) {
      // No more than 5% (of the prop's largest dimension) past the box version on any side.
      assert.ok(glb.min[a] >= box.min[a] - .05 * big, `${name} axis ${a} min ${glb.min[a].toFixed(3)} vs ${box.min[a].toFixed(3)}`)
      assert.ok(glb.max[a] <= box.max[a] + .05 * big, `${name} axis ${a} max ${glb.max[a].toFixed(3)} vs ${box.max[a].toFixed(3)}`)
      assert.ok(glb.max[a] - glb.min[a] >= size[a] - .2 * big, `${name} axis ${a} not shrunk`)
    }
    assert.deepEqual(glb.buckets, box.buckets, `${name} draws into the same buckets`)
  }
})

const builders = {
  momentary: m.buildMomentary, market: m.buildMarket, museum: m.buildMuseum, coler: m.buildColer,
  greenway: m.buildGreenway, walton: m.buildWalton, mainStreet: m.buildMainStreet,
}
const atlas = {size: 2048, texture: null, cell: () => ({u0: 0, v0: 0, u1: 1, v1: 1, w: 1, h: 1})}
const materials = Object.fromEntries(['matte', 'sheen', 'lit', 'sign', 'ground', 'blink'].map(b => [b, {name: b}]))
const ground = (x, z) => .02 * Math.sin(x * .1) + .015 * Math.cos(z * .07)
function place(id, level, withPack) {
  m.setPropPack(withPack ? pack : undefined)
  const kit = new m.Kit(level), lights = []
  builders[id](kit, {ground, atlas, light: (...a) => lights.push(a)})
  const meshes = m.kitMeshes(kit, materials, id)
  const lods = m.attachPropLods(kit, meshes)
  m.setPropPack(undefined)
  const drawn = () => meshes.reduce((n, x) => n + (x.geometry.index ? Math.min(x.geometry.drawRange.count, x.geometry.index.count) : x.geometry.attributes.position.count) / 3, 0)
  return {meshes, lods, drawn, lights, names: meshes.map(x => x.name)}
}

test('places keep the same meshes (draws) and lights with the pack, and stay within the triangle caps', () => {
  const caps = {1: 60000 * .45, 2: 60000, 3: 60000 * 1.65}
  for (const id of Object.keys(builders)) for (const level of [1, 2, 3]) {
    const before = place(id, level, false), after = place(id, level, true)
    assert.deepEqual(after.names, before.names, `${id} level ${level} same buckets`)
    assert.deepEqual(after.lights, before.lights, `${id} level ${level} same lights`)
    // Worst case: every prop at LOD0.
    after.lods?.update(1e9, 1e9)
    const all = after.meshes.reduce((n, x) => n + (x.geometry.index ? x.geometry.index.count : x.geometry.attributes.position.count) / 3, 0)
    assert.ok(all <= caps[level], `${id} level ${level}: ${all}`)
  }
})

test('props swap to LOD1 beyond 40 m and back inside 36 m; the index holds the place geometry plus one LOD per prop', () => {
  const {meshes, lods, drawn} = place('market', 3, true)
  assert.ok(lods && lods.props > 10, 'market has GLB props')
  lods.update(1e6, 1e6)
  assert.equal(lods.near(), 0)
  const far = drawn()
  // Every vertex not in a prop is still drawn exactly once.
  lods.update(480, 539)
  const nearCount = lods.near(), near = drawn()
  assert.ok(nearCount > 0 && near > far, `${nearCount} props near, ${near} vs ${far} triangles`)
  // Moving 1 m does not churn; crossing back out does.
  const swaps = lods.swaps()
  assert.equal(lods.update(480.2, 539.2), false)
  assert.equal(lods.swaps(), swaps)
  lods.update(1e6, 1e6)
  assert.equal(drawn(), far)
  for (const mesh of meshes) if (mesh.geometry.index) {
    const index = mesh.geometry.index, n = mesh.geometry.drawRange.count, count = mesh.geometry.attributes.position.count
    for (let i = 0; i < n; i++) assert.ok(index.array[i] < count)
    assert.equal(n % 3, 0)
  }
})

test('the box props come back when no pack is loaded (fallback)', () => {
  const before = place('mainStreet', 2, false)
  assert.equal(before.lods, undefined)
  for (const mesh of before.meshes) assert.equal(mesh.geometry.index, null)
})

test('the Sculta sources, pinned version and credits are committed; Sculta stays out of the game', () => {
  const sources = readdirSync(`${root}tools/props/src`).filter(f => f.endsWith('.sc')).map(f => f.replace(/\.sc$/, '')).sort()
  assert.deepEqual(sources, [...m.propNames].sort())
  const script = readFileSync(`${root}tools/props/build.mjs`, 'utf8')
  assert.match(script, /'sculta-3d@0\.4\.6'/)
  const pkg = readFileSync(`${root}package.json`, 'utf8') + (existsSync(`${root}package-lock.json`) ? readFileSync(`${root}package-lock.json`, 'utf8') : '')
  assert.doesNotMatch(pkg, /sculta/i)
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`])
  for (const file of walk(`${root}src`)) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /from\s+['"]sculta|require\(['"]sculta|import\(['"]sculta/, file)
  }
  const credits = readFileSync(`${root}tools/props/CREDITS-fragment.md`, 'utf8')
  assert.match(credits, /Sculta/)
  assert.match(credits, /GPL-3\.0-or-later/)
  assert.match(credits, /CC0/)
  assert.match(readFileSync(`${root}public/props/LICENSES.md`, 'utf8'), /CC0/)
})
