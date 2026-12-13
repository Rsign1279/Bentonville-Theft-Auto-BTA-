// Round three, package E: the contract bot drives on the carriageway.
// Every leg of every route in tools/contract-routes.mjs (used by
// tools/playthrough.mjs) must stay at least 1 m inside a carriageway edge for
// cars, and on the surface for the race bike on the Greenway. The only open
// ground allowed is the museum grounds getaway, which has no public street,
// junction or kerb corner. The heist receiver once cut the north-west kerb
// corner of NE J Street x Cedar Street into a signal post and stalled there.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {allRoutes, routeStarts, heistRoutes} from './contract-routes.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export {edges, nodes, tireRoadDistance} from './src/world/mapData'`, resolveDir: root},
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {edges, nodes, tireRoadDistance} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

// The getaway runs across the museum grounds between the service roads.
const museumGrounds = {x0: 420, x1: 575, z0: -750, z1: -585}
const inGrounds = (x, z) => x >= museumGrounds.x0 && x <= museumGrounds.x1 && z >= museumGrounds.z0 && z <= museumGrounds.z1
const carMargin = -1.0, bikeMargin = 0
const samples = (a, b) => Array.from({length: 61}, (_, i) => [a[0] + (b[0] - a[0]) * i / 60, a[1] + (b[1] - a[1]) * i / 60])

const legs = Object.entries(allRoutes).flatMap(([name, points]) =>
  points.map((point, i) => ({name, index: i, from: i ? points[i - 1] : null, to: point})))

test('every route point is finite with sensible radius and speed', () => {
  for (const {name, to} of legs) {
    assert.ok(to.length >= 2 && to.length <= 4, name)
    assert.ok(to.every(Number.isFinite), name)
    if (to[2] !== undefined) assert.ok(to[2] >= 2 && to[2] <= 7, `${name} radius`)
    if (to[3] !== undefined) assert.ok(to[3] >= 2.5 && to[3] <= 20, `${name} speed`) // 2.5: the heist's last corner crawls past people
  }
  for (const name of Object.keys(allRoutes)) assert.ok(routeStarts[name], `${name} start`)
})

test('car legs stay 1 m inside a carriageway; bike legs stay on the trail', () => {
  const failures = []
  for (const {name, index, from, to} of legs) {
    if (!from) continue
    const bike = name.startsWith('race.')
    const grounds = samples(from, to).every(([x, z]) => inGrounds(x, z))
    if (grounds && name.startsWith('heist.')) continue
    let worst = -Infinity, at = null
    for (const [x, z] of samples(from, to)) {
      const distance = tireRoadDistance(x, z)
      if (distance > worst) { worst = distance; at = [x, z] }
    }
    if (worst > (bike ? bikeMargin : carMargin))
      failures.push(`${name} leg ${index}: ${JSON.stringify(from)} -> ${JSON.stringify(to)} is ${worst.toFixed(2)} m from the edge at (${at.map(v => v.toFixed(1))})`)
  }
  assert.deepEqual(failures, [])
})

test('first waypoints are on the carriageway or inside the museum grounds', () => {
  for (const [name, points] of Object.entries(allRoutes)) {
    const [x, z] = points[0]
    if (name.startsWith('heist.') && inGrounds(x, z)) continue
    assert.ok(tireRoadDistance(x, z) <= (name.startsWith('race.') ? bikeMargin : carMargin), `${name} first point (${x},${z})`)
  }
})

test('open-ground getaway legs never leave the museum grounds', () => {
  for (const {name, from, to} of legs) {
    if (!from || !name.startsWith('heist.')) continue
    const offRoad = samples(from, to).some(([x, z]) => tireRoadDistance(x, z) > carMargin)
    if (offRoad) assert.ok(samples(from, to).every(([x, z]) => inGrounds(x, z)), `${name} ${JSON.stringify(from)} -> ${JSON.stringify(to)}`)
  }
})

test('no car leg comes near a junction kerb corner', () => {
  // Kerb corners where two straight streets cross; the signal post stands just behind them.
  const byId = new Map(nodes.map(n => [n.id, n]))
  const corners = []
  for (const n of nodes) {
    const touching = edges.filter(e => (e.a === n.id || e.b === n.id) && e.kind !== 'trail')
    if (touching.length < 3) continue
    const w = Math.max(...touching.map(e => e.width))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) corners.push([n.x + sx * w / 2, n.z + sz * w / 2])
  }
  assert.ok(corners.length > 50 && byId.size > 50)
  for (const {name, from, to} of legs) {
    if (!from || name.startsWith('race.')) continue
    for (const [x, z] of samples(from, to)) for (const [cx, cz] of corners) {
      const gap = Math.hypot(x - cx, z - cz)
      if (gap < 1.0 && tireRoadDistance(x, z) > carMargin) assert.fail(`${name} passes ${gap.toFixed(2)} m from the kerb corner (${cx},${cz})`)
    }
  }
})

test('the heist receiver turns at NE J Street x Cedar Street, clear of the corner signal post', () => {
  const receiver = heistRoutes.receiver
  assert.deepEqual(receiver.at(-1).slice(0, 2), [147, 169])
  // Signal post on the north-west corner, old and new kerb offsets (city.ts).
  for (const post of [[175 - 5.5, 166 - 5.5], [175 - 6.3, 166 - 6.3]]) for (let i = 1; i < receiver.length; i++) {
    for (const [x, z] of samples(receiver[i - 1], receiver[i]))
      assert.ok(Math.hypot(x - post[0], z - post[1]) > 3.5, `receiver leg ${i} passes the signal post at (${post})`)
  }
})

test('the playthrough bot drives only these routes and has a recovery', () => {
  const source = readFileSync(new URL('./playthrough.mjs', import.meta.url), 'utf8')
  assert.match(source, /from '\.\/contract-routes\.mjs'/)
  assert.doesNotMatch(source, /\.ride\(\[\[/, 'no inline route literals')
  // Round seven: the steering law moved to contract-bot.mjs, which playthrough.mjs imports.
  assert.match(source, /from '\.\/contract-bot\.mjs'/)
  const bot = readFileSync(new URL('./contract-bot.mjs', import.meta.url), 'utf8')
  assert.match(bot, /recovery cap/)
  assert.match(bot, /no-progress cap/)
  assert.match(bot, /leg time cap/)
})
