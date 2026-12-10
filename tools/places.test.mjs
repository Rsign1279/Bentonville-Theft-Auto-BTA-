// Round three, Package C (plan 3.4): Bentonville places. Per-place draw and
// triangle caps, atlas packing, keep-out data agreement and the names rule.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync, readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Kit, kitMeshes} from './src/places/kit'
      export {buildMomentary, buildMarket} from './src/places/arts'
      export {buildMuseum, buildColer, buildGreenway, buildWalton, buildMainStreet, mainStreetLamps} from './src/places/regional'
      export {placements, placeCentres, showRange, placeLots, mainStreet} from './src/places/layout'
      export {cellSpecs, packCells, atlasText} from './src/places/atlas'
      export {treeGrates, parkingLots} from './src/world/r3Sites'`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const builders = {
  momentary: m.buildMomentary, market: m.buildMarket, museum: m.buildMuseum, coler: m.buildColer,
  greenway: m.buildGreenway, walton: m.buildWalton, mainStreet: m.buildMainStreet,
}
const ids = new Set(m.cellSpecs.map(s => s.id))
const used = new Set()
const atlas = {size: 2048, texture: null, cell(id) {
  assert.ok(ids.has(id), `atlas cell ${id} exists`)
  used.add(id)
  return {u0: 0, v0: 0, u1: 1, v1: 1, w: 1, h: 1}
}}
const materials = Object.fromEntries(['matte', 'sheen', 'lit', 'sign', 'ground', 'blink'].map(b => [b, {name: b}]))
const ground = (x, z) => .02 * Math.sin(x * .1) + .015 * Math.cos(z * .07)

function measure(id, level) {
  const kit = new m.Kit(level), lights = []
  builders[id](kit, {ground, atlas, light: (...a) => lights.push(a)})
  const meshes = m.kitMeshes(kit, materials, id)
  const triangles = meshes.reduce((n, mesh) => n + mesh.geometry.attributes.position.count / 3, 0)
  for (const mesh of meshes) for (const v of mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(v), `${id} positions finite`)
  return {draws: meshes.length, triangles, lights: lights.length}
}

test('each place stays within 6 draws and the triangle caps at every level', () => {
  const caps = {1: 60000 * .45, 2: 60000, 3: 60000 * 1.65}
  for (const id of Object.keys(builders)) {
    let previous = 0
    for (const level of [1, 2, 3]) {
      const {draws, triangles} = measure(id, level)
      assert.ok(draws >= 1 && draws <= 6, `${id} level ${level}: ${draws} draws`)
      assert.ok(triangles <= caps[level], `${id} level ${level}: ${triangles} triangles`)
      assert.ok(triangles >= previous, `${id} adds detail with the level`)
      previous = triangles
    }
  }
})

test('two places in view stay inside the High budget (14 draws, 90k triangles)', () => {
  const high = Object.keys(builders).map(id => ({id, ...measure(id, 2)})).sort((a, b) => b.triangles - a.triangles)
  const [a, b] = high
  assert.ok(a.draws + b.draws <= 14, `${a.id}+${b.id} draws`)
  assert.ok(a.triangles + b.triangles <= 90000, `${a.id}+${b.id}: ${a.triangles + b.triangles} triangles`)
})

test('every atlas cell is used and packs into one 2048 canvas', () => {
  for (const id of Object.keys(builders)) for (const level of [1, 2, 3]) measure(id, level)
  assert.deepEqual([...ids].filter(id => !used.has(id)), [], 'every cell is painted somewhere')
  const {at, height} = m.packCells()
  assert.ok(height <= 2048, `atlas height ${height}`)
  const boxes = m.cellSpecs.map(s => ({id: s.id, ...at.get(s.id)}))
  for (const p of boxes) assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= 2048 && p.y + p.h <= 2048, `${p.id} inside`)
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} and ${b.id} overlap`)
})

test('every placement is inside its place radius, so it shows when the place shows', () => {
  for (const p of m.placements()) {
    const c = m.placeCentres[p.place]
    assert.ok(Math.hypot(p.x - c.x, p.z - c.z) <= c.radius, `${p.place} ${p.label} at ${p.x},${p.z}`)
    assert.ok(p.w > 0 && p.d > 0 && p.h > 0, `${p.label} has size`)
  }
  assert.equal(m.showRange, 320)
})

test('tree grates and lots handed to A and D match the layout, clear of the downtown lamps', () => {
  assert.deepEqual(m.treeGrates.map(g => [g.x, g.z]), m.mainStreet.grates.map(g => [g.x, g.z]))
  for (const g of m.treeGrates) for (const [x, z] of m.mainStreetLamps) assert.ok(Math.hypot(g.x - x, g.z - z) >= 3.5, `grate ${g.x},${g.z}`)
  for (const lot of m.placeLots) assert.ok(m.parkingLots.some(r => r.x0 === lot.x0 && r.x1 === lot.x1 && r.z0 === lot.z0 && r.z1 === lot.z1), lot.label)
})

test('new place text carries no retailer trade names, slogans, alcohol or tobacco', () => {
  const banned = /wal-?mart|sam'?s\b|\bspark\b|5-10|five\s*(and|&)\s*dime|rockstar|grand theft|\bgta\b|razorback|\bhogs?\b|capital of|beer|brew|wine|liquor|tobacco|vape|cigar|smoke|casey'?s|murphy|exxon|\bshell\b|phillips 66|tractor supply|discount tire|o'?reilly|starbucks|mcdonald|sonic\b/i
  const dir = `${root}src/places/`
  const literals = readdirSync(dir).filter(f => f.endsWith('.ts')).flatMap(f =>
    [...readFileSync(dir + f, 'utf8').matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)].map(x => x[1] ?? x[2] ?? x[3]))
  for (const text of [...m.atlasText(), ...literals]) assert.doesNotMatch(text, banned, text)
})
