import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export * from './src/world/mapData'; export * from './src/world/scale'; export {regionalVenues} from './src/world/regionalVenues'",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('every road carries lanes close to the 3.5 m norm', () => {
  for (const e of m.edges) {
    if (e.kind === 'trail') { assert.ok(e.width >= 3 && e.width <= 4.5, `${e.name} trail ${e.width}`); continue }
    const lanes = m.laneCount(e.width, e.kind)
    assert.ok(lanes >= 1, `${e.name} has no lane`)
    const per = e.kind === 'highway' ? (e.width - 6.2) / lanes : e.width / lanes
    assert.ok(per >= 3.3 && per <= 7, `${e.name} ${e.width} m over ${lanes} lanes`)
  }
  for (const e of m.edges.filter(e => /ramp|entrance/.test(e.name))) assert.equal(m.laneCount(e.width, e.kind), 1)
  assert.equal(m.laneCount(22, 'highway'), 4)
})

test('storefronts and houses use real storey heights', () => {
  const storefronts = new Set([m.storefrontHeight(6), m.storefrontHeight(14)])
  assert.deepEqual([...storefronts].sort((a, b) => a - b), [8.7, 12.3])
  for (const b of m.buildings) {
    if (b.style === 'house') {
      assert.ok(b.h >= 3.2 && b.h <= 6.2, `house height ${b.h}`)
      assert.ok(Math.min(b.w, b.d) >= 10 && Math.max(b.w, b.d) <= 20, `house ${b.w}x${b.d}`)
    }
    if (!b.label && ['shop', 'cafe', 'mercantile'].includes(b.style)) assert.ok(storefronts.has(b.h), `storefront ${b.h}`)
  }
  assert.equal(m.upperStoreys(12.3), 2)
  assert.equal(m.upperStoreys(8.7), 1)
})

test('regional density adds suburbs and an interstate corridor without crowding roads', () => {
  assert.ok(m.infill.houses >= 600, `houses ${m.infill.houses}`)
  assert.ok(m.infill.corridor >= 30, `corridor ${m.infill.corridor}`)
  const corridor = m.buildings.filter(b => b.x < -1350 && ['gas', 'retail', 'hotel'].includes(b.style))
  assert.ok(corridor.length >= 30)
  for (const b of m.buildings.slice(-m.infill.houses - m.infill.corridor)) {
    assert.ok(m.roadDistance(b.x, b.z) >= Math.min(b.w, b.d) / 2 + 1.4, `building on road at ${b.x},${b.z}`)
  }
})

test('new venues are enterable from real street doors', () => {
  const {regionalVenues: v, venueBuildings} = m
  for (const key of ['roadhouse', 'lobby', 'precinct']) assert.ok(v[key], key)
  const xs = Object.values(v).map(r => r.x)
  assert.equal(new Set(xs).size, xs.length, 'interior spaces overlap')
  for (const [key, b] of [['roadhouse', venueBuildings.roadhouse], ['precinct', venueBuildings.precinct]]) {
    assert.ok(m.buildings.some(f => f.label === b.label), `${b.label} placed`)
    const {door} = v[key]
    assert.ok(Math.abs(door.x - (b.x + b.w / 2)) < 2 && Math.abs(door.z - b.z) < 3, `${key} door off its front`)
    assert.ok(!m.buildingNear(door.x, door.z, .2, .2), `${key} door inside a building`)
  }
  const museumDoor = {x: 429, z: -651}
  assert.ok(Math.hypot(v.lobby.door.x - museumDoor.x, v.lobby.door.z - museumDoor.z) >= 30, 'lobby door within 30 m of the gallery')
  assert.ok(Math.hypot(v.lobby.door.x - museumDoor.x, v.lobby.door.z - museumDoor.z) > 6.5, 'lobby shares the gallery door')
  for (const a of Object.values(v)) for (const b of Object.values(v)) {
    if (a !== b) assert.ok(Math.hypot(a.door.x - b.door.x, a.door.z - b.door.z) > 6.5, `${a.name} / ${b.name} doors collide`)
  }
})

test('interiors and the game hook stay data driven', async () => {
  const interiors = await source('src/world/interiors.ts')
  for (const room of ['roadhouse', 'lobby', 'precinct']) assert.match(interiors, new RegExp(`room === '${room}'`))
  const game = await source('src/game.ts')
  assert.match(game, /v\.notice\)ui\.toast\(v\.notice\)/)
  const city = await source('src/world/city.ts')
  assert.match(city, /highwayCorridor\(f,at,len,e\.width,yaw\)/)
  assert.match(city, /rows=upperStoreys\(h\)/)
})

test('density lots stay off contract routes and never shift the seeded tree stream', async () => {
  const added = m.buildings.filter(b => b.infill)
  assert.ok(added.length >= m.infill.houses + m.infill.corridor)
  for (const b of added.filter(b => b.style === 'house')) {
    assert.ok(m.routeDistance(b.x, b.z) > 60, `lot near a contract route at ${b.x},${b.z}`)
  }
  // Tree that blocked the heist getaway when infill shifted the tree stream.
  assert.ok(!m.buildingNear(514, -664, 8, 8))
  const city = await source('src/world/city.ts')
  assert.match(city, /buildingNear\(x,z,rad\*\.73,rad\*\.73,false\)\)return/)
})
