// Round three keep-out (plan section 3.0 rules 6 and 7): every package's site
// list stays off carriageways, trails, kerbs and junction corners, and out of
// ground another package owns. Data lives in src/world/r3Sites.ts; each package
// exports its placements as `sites` from src/<package>/sites.ts.
import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const packages = {A: 'canopy', B: 'nightlights', C: 'places', D: 'streetlife'}
const present = Object.entries(packages).filter(([, dir]) => existsSync(`${root}src/${dir}/sites.ts`))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {edges, nodes, tireRoadDistance} from './src/world/mapData'
      export {WORLD_WEST, WORLD_EDGE} from './src/world/campuses'
      export * as rules from './src/world/r3Sites'
      ${present.map(([owner, dir]) => `export {sites as sites${owner}} from './src/${dir}/sites'`).join('\n')}`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const world = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {edges, nodes, tireRoadDistance, rules} = world
const {ground} = rules

const byId = new Map(nodes.map(n => [n.id, n]))
const inRect = (r, x, z, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad
const segDistance = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - a.x - t * dx, z - a.z - t * dz)
}
/** Lateral offset from a straight street's centre line, or Infinity outside its span. */
const inStrip = (s, x, z) => {
  const across = s.axis === 'x' ? Math.abs(x - s.at) : Math.abs(z - s.at), along = s.axis === 'x' ? z : x
  return along >= s.along0 && along <= s.along1 && across >= s.from && across <= s.to
}
const trailDistance = name => {
  const segments = edges.filter(e => e.name === name).map(e => [byId.get(e.a), byId.get(e.b)])
  return (x, z) => Math.min(...segments.map(([a, b]) => segDistance(x, z, a, b)))
}
const trailBands = ground.C.trailBands.map(band => ({...band, distance: trailDistance(band.trail)}))

// Junction kerb corners: where streets of both orientations meet at a node.
const corners = [], junctions = []
for (const node of nodes) {
  let halfX = 0, halfZ = 0
  for (const e of edges) {
    if (e.kind !== 'street' || (e.a !== node.id && e.b !== node.id)) continue
    const a = byId.get(e.a), b = byId.get(e.b)
    if (a.x === b.x) halfX = Math.max(halfX, e.width / 2)
    else if (a.z === b.z) halfZ = Math.max(halfZ, e.width / 2)
  }
  if (!halfX || !halfZ) continue
  junctions.push(node)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corners.push({x: node.x + sx * halfX, z: node.z + sz * halfZ})
}

/** The package that owns the ground at x,z, or null for public ground. */
function owner(x, z) {
  // D owns the trail surfaces (riders and joggers run on their centre lines).
  if (trailBands.some(b => b.distance(x, z) <= b.halfWidth)) return 'D'
  if (Object.values(ground.C.rects).some(r => inRect(r, x, z))) return 'C'
  if (inStrip(ground.C.mainStreetSidewalks, x, z) || inStrip(ground.C.waltonLots, x, z)) return 'C'
  if (trailBands.some(b => {const d = b.distance(x, z); return d > b.halfWidth && d <= b.halfWidth + b.band})) return 'C'
  if (ground.D.parkingLanes.some(s => inStrip(s, x, z))) return 'D'
  if (!inRect(ground.A.plane, x, z) || Object.values(ground.A.forests).some(r => inRect(r, x, z))) return 'A'
  return null
}

/** Problems with one site of package `pkg`; an empty list means it may stand there. */
function problems(pkg, site) {
  const out = [], {x, z, radius, solid, zone} = site
  if (![x, z, radius].every(Number.isFinite) || radius <= 0) return ['non-finite position or non-positive radius']
  if (zone && !({parking: 'D', lot: 'D', grate: 'A'})[zone]?.includes(pkg)) out.push(`zone ${zone} is not open to package ${pkg}`)
  if (zone === 'parking') {
    if (!ground.D.parkingLanes.some(s => inStrip(s, x, z))) out.push('parked car outside a 12 m street parking lane')
    if (junctions.some(n => Math.hypot(n.x - x, n.z - z) < rules.parkingJunctionClearance)) out.push('parked car within 12 m of a junction centre')
  } else if (solid) {
    const clear = tireRoadDistance(x, z) - radius
    if (clear < rules.kerbClearance) out.push(`solid ${clear.toFixed(2)} m from a carriageway, trail or kerb line`)
    const corner = Math.min(...corners.map(c => Math.hypot(c.x - x, c.z - z))) - radius
    if (corner < rules.junctionCornerClearance) out.push(`solid ${corner.toFixed(2)} m from a junction kerb corner`)
  }
  if (zone === 'lot' && !rules.parkingLots.some(r => inRect(r, x, z))) out.push('lot car outside the parking lots C marked')
  if (zone === 'grate' && !rules.treeGrates.some(g => Math.hypot(g.x - x, g.z - z) < .5)) out.push('grate tree off the grates C marked')
  const held = owner(x, z)
  const shared = (pkg === 'B' || pkg === 'C') && ground.kerbStrip.some(s => inStrip(s, x, z))
  const handedOver = zone === 'lot' || zone === 'grate'
  if (held && held !== pkg && !shared && !handedOver) out.push(`stands in package ${held}'s ground`)
  return out
}

test('the checker itself rejects bad placements and accepts good ones', () => {
  assert.ok(problems('C', {x: 36, z: 450, radius: .3, solid: true}).some(p => p.includes('carriageway')), 'on Main Street')
  assert.ok(problems('B', {x: 36 + 6.3, z: 450, radius: .2, solid: true}).some(p => p.includes('kerb')), '0.3 m behind the kerb')
  assert.deepEqual(problems('B', {x: 36 + 7.3, z: 450, radius: .2, solid: true}), [], 'B lamp line in the shared kerb strip')
  assert.ok(problems('B', {x: 175 + 4.5 + 2, z: 166 + 4.5 + 2, radius: .2, solid: true}).some(p => p.includes('junction')), 'beside a junction corner')
  assert.ok(problems('B', {x: 450, z: 500, radius: .5, solid: true}).some(p => p.includes("package C's ground")), 'in the arts district')
  assert.deepEqual(problems('C', {x: 450, z: 500, radius: .5, solid: true}), [], 'C in its own arts district')
  assert.ok(problems('C', {x: -2300, z: 0, radius: 1, solid: false}).some(p => p.includes("package A's ground")), 'beyond the plane')
  assert.deepEqual(problems('D', {x: 36 + 4.75, z: 450, radius: 2.4, solid: true, zone: 'parking'}), [], 'a parked car in the lane')
  assert.ok(problems('D', {x: 36 + 1.75, z: 450, radius: 2.4, solid: true, zone: 'parking'}).length, 'a parked car in a travel lane')
  assert.ok(problems('D', {x: 36 + 4.75, z: 36 + 9, radius: 2.4, solid: true, zone: 'parking'}).some(p => p.includes('junction')), 'parked at the corner')
  assert.ok(problems('B', {x: 36 + 4.75, z: 450, radius: .5, solid: false, zone: 'parking'}).length, 'parking is D only')
  assert.equal(owner(-1030 + .5, 984), 'D', 'the Coler trail surface is D\'s')
  assert.equal(owner(-1000, 1100), 'A', 'the Coler hollow away from the trail is A\'s')
  assert.equal(owner(175 + 4, -485), 'C', 'beside the Greenway is C\'s band')
})

for (const [pkg, dir] of Object.entries(packages)) {
  test(`package ${pkg} (src/${dir}/sites.ts) keeps out`, () => {
    const sites = world[`sites${pkg}`]
    assert.ok(Array.isArray(sites), `src/${dir}/sites.ts exports sites`)
    const bad = sites.flatMap((site, i) => problems(pkg, site).map(p => `#${i} ${site.label ?? ''} (${site.x.toFixed(1)}, ${site.z.toFixed(1)}): ${p}`))
    assert.deepEqual(bad.slice(0, 20), [], `${bad.length} site(s) break the keep-out rules`)
  })
}

test('solids of different packages do not overlap', () => {
  const all = present.flatMap(([pkg]) => world[`sites${pkg}`].filter(s => s.solid).map(s => ({...s, pkg})))
  const cells = new Map(), clashes = []
  for (const s of all) {
    const key = `${Math.floor(s.x / 20)}:${Math.floor(s.z / 20)}`
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of cells.get(`${Math.floor(s.x / 20) + i}:${Math.floor(s.z / 20) + j}`) ?? []) {
        if (o.pkg !== s.pkg && Math.hypot(o.x - s.x, o.z - s.z) < o.radius + s.radius + rules.crossPackageGap) clashes.push(`${o.pkg} ${o.label ?? ''} / ${s.pkg} ${s.label ?? ''} at (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)
      }
    }
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(s)
  }
  assert.deepEqual(clashes.slice(0, 20), [])
})

test('ground rectangles are well formed and the shared data lists start valid', () => {
  for (const r of [...Object.values(ground.C.rects), ...Object.values(ground.A.forests), ground.A.plane, ...rules.parkingLots]) {
    assert.ok(r.x0 < r.x1 && r.z0 < r.z1, JSON.stringify(r))
  }
  assert.equal(ground.A.plane.x0, world.WORLD_WEST)
  assert.equal(ground.A.plane.x1, world.WORLD_EDGE)
  for (const g of rules.treeGrates) assert.equal(owner(g.x, g.z), 'C', `grate (${g.x}, ${g.z}) is on C's ground`)
  for (const lot of rules.parkingLots) assert.ok(tireRoadDistance((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2) > 0, `${lot.label} centre is off the road`)
})
