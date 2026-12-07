import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/world/mapData'; export * from './src/world/campuses';
      export {SafeZones, LandmarkActivities, safeZoneAllows, campusForVenue, outdoorStation, STAND_DOWN} from './src/systems/landmarks';
      export {regionalVenues} from './src/world/regionalVenues'; export {regionalLandmarks} from './src/world/regionalPlaces'`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')
const square = {x: 0, z: 2}
const bearing = p => (Math.atan2(p.x - square.x, -(p.z - square.z)) * 180 / Math.PI + 360) % 360
const angle = (a, b) => Math.abs(((a - b + 540) % 360) - 180)
const byId = new Map(m.nodes.map(n => [n.id, n]))
function highwayX(z) {
  for (const e of m.edges.filter(e => e.kind === 'highway')) {
    const a = byId.get(e.a), b = byId.get(e.b)
    if ((z - a.z) * (z - b.z) <= 0) return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)
  }
  throw Error(`no I-49 at ${z}`)
}
const corners = r => [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]].map(([sx, sz]) => ({x: r.x + sx * r.w / 2, z: r.z + sz * r.d / 2}))
const overlaps = (a, b, pad = 0) => Math.abs(a.x - b.x) * 2 < a.w + b.w + pad * 2 && Math.abs(a.z - b.z) * 2 < a.d + b.d + pad * 2
const lotBox = c => ({x: (c.lot.x0 + c.lot.x1) / 2, z: (c.lot.z0 + c.lot.z1) / 2, w: c.lot.x1 - c.lot.x0, d: c.lot.z1 - c.lot.z0})

const wave2 = ['library', 'amazeum', 'orchards', 'memorial', 'airport']
test('real landmarks are placed inside the regional map', () => {
  assert.deepEqual(m.campusList.map(c => c.name), ['Bentonville Community Center', 'Bentonville High School', 'Bentonville West High School',
    'Bentonville Public Library', 'Scott Family Amazeum', 'Orchards Park', 'Memorial Park', 'Thaden Field'])
  assert.ok(m.regionalLandmarks.some(p => p.name === 'Lake Bella Vista Trailhead'), 'Lake Bella Vista on the Town Map')
  for (const c of m.campusList) {
    for (const v of [c.lot.x0, c.lot.x1, c.lot.z0, c.lot.z1]) assert.ok(Math.abs(v) < 2200, `${c.name} outside the map`)
    assert.ok(c.lot.x0 < c.center.x && c.center.x < c.lot.x1 && c.lot.z0 < c.center.z && c.center.z < c.lot.z1)
    assert.notEqual(m.districtAt(c.center.x, c.center.z), 'Interstate 49')
    assert.ok(m.regionalLandmarks.some(p => p.name === c.name), `${c.name} on the Town Map`)
  }
})

test('placements keep the real bearing from the square and the real side of I-49', () => {
  const realKm = {commons: 4.6, tigers: 2.4, wolverines: 7.9, library: .52, amazeum: 1.24, orchards: 1.25, memorial: 2.08, airport: 3.24}
  const realBearing = {library: 178, amazeum: 55, orchards: 71, memorial: 83, airport: 198}
  for (const c of m.campusList) {
    const real = m.projectReal(c.real.lat, c.real.lon)
    const km = Math.hypot(real.x - square.x, real.z - square.z) / 1000
    assert.ok(Math.abs(km - realKm[c.id]) < .35, `${c.name} real distance ${km.toFixed(2)} km`)
    assert.ok(angle(bearing(real), bearing(c.center)) < 25, `${c.name} bearing ${bearing(real).toFixed(0)} vs ${bearing(c.center).toFixed(0)}`)
    if (wave2.includes(c.id)) {
      assert.ok(Math.abs(bearing(real) - realBearing[c.id]) < 1.5, `${c.name} projected bearing ${bearing(real)}`)
      assert.ok(angle(bearing(real), bearing(c.center)) < 12, `${c.name} keeps its compass bearing`)
    }
    // Compressed toward the square, never pushed past the real spot.
    assert.ok(Math.hypot(c.center.x, c.center.z) < km * 1000)
    // Real I-49 through Bentonville/Centerton runs near 94.2345 W at these latitudes.
    const hx = highwayX(c.center.z), realSide = Math.sign(c.real.lon - -94.2345)
    const west = c.id === 'wolverines'
    assert.equal(realSide, west ? -1 : 1, `${c.name} real side of I-49`)
    if (west) assert.ok(c.lot.x1 < hx - 60, `${c.name} must sit west of I-49`)
    else assert.ok(c.lot.x0 > hx + 60, `${c.name} must sit east of I-49`)
  }
  assert.ok(bearing(m.campuses.tigers.center) > 90 && bearing(m.campuses.tigers.center) < 180, 'BHS is south-east of the square')
  assert.ok(angle(bearing(m.campuses.wolverines.center), 270) < 15, 'West HS is due west')
  // Relative scale against nearby landmarks stays believable.
  const d = c => Math.hypot(c.center.x - square.x, c.center.z - square.z), cb = {x: 429, z: -670}
  const {library, amazeum, orchards, memorial, airport, commons} = m.campuses
  assert.ok(d(library) > 400 && d(library) < 525, 'library keeps downtown (1:1 graft) scale')
  assert.ok(amazeum.center.x > cb.x + 250 && Math.hypot(amazeum.center.x - cb.x, amazeum.center.z - cb.z) < 600, 'Amazeum sits east of Crystal Bridges')
  assert.ok(d(amazeum) > Math.hypot(cb.x, cb.z), 'Amazeum is farther out than Crystal Bridges, as in reality')
  assert.ok(orchards.center.x > amazeum.center.x && orchards.center.z > amazeum.center.z, 'Orchards Park is south-east of the Amazeum')
  assert.ok(d(memorial) > d(orchards) + 400 && memorial.center.x > orchards.center.x, 'Memorial Park lies farther east')
  assert.ok(d(airport) < d(commons) && airport.center.z < commons.center.z && airport.center.x > commons.center.x, 'Thaden Field lies between the square and the Community Center')
  // Lake Bella Vista is represented by the existing North Lake (not duplicated).
  const lake = m.projectReal(m.lakeBellaVista.real.lat, m.lakeBellaVista.real.lon)
  assert.ok(angle(bearing(lake), bearing({x: -416, z: -1490})) < 5, 'North Lake sits on the Lake Bella Vista bearing')
  assert.ok(Math.abs(bearing(lake) - 346) < 1.5)
})

test('campuses avoid roads, buildings, contract routes and other anchors', () => {
  const others = m.regionalLandmarks.filter(p => !m.campusList.some(c => c.name === p.name) && p.name !== m.lakeBellaVista.name)
  // The library stays on Main Street (downtown), beside the Main Street delivery corridor: it keeps
  // its solids clear of that road corridor instead of the 200 m used for the outlying landmarks.
  const routeClear = c => c.id === 'library' ? 12 : 200, anchorClear = c => c.id === 'library' ? 150 : 250
  for (const c of m.campusList) {
    const lot = lotBox(c)
    for (const b of m.buildings) assert.ok(!overlaps(lot, b, 2) && !overlaps(c.drive, b, 1), `${c.name} lot or drive overlaps ${b.label ?? b.style} at ${b.x},${b.z}`)
    for (let x = c.lot.x0; x <= c.lot.x1; x += 6) for (let z = c.lot.z0; z <= c.lot.z1; z += 6)
      assert.ok(m.roadDistance(x, z) > 1, `${c.name} lot crosses a road at ${x},${z}`)
    for (const s of [...m.campusSolids(c), ...c.parking]) for (const p of corners(s)) {
      assert.ok(m.roadDistance(p.x, p.z) > 1.5, `${c.name} solid on a road at ${p.x},${p.z}`)
      assert.ok(m.routeDistance(p.x, p.z) > routeClear(c), `${c.name} near a contract route at ${p.x},${p.z}`)
    }
    for (const g of c.grounds ?? []) {
      assert.ok(g.x - g.w / 2 >= c.lot.x0 && g.x + g.w / 2 <= c.lot.x1 && g.z - g.d / 2 >= c.lot.z0 && g.z + g.d / 2 <= c.lot.z1, `${c.name} ${g.kind} off its lot`)
      for (const b of c.blocks) if (!['path', 'apron'].includes(g.kind)) assert.ok(!overlaps(g, b), `${c.name} ${g.kind} overlaps a building`)
      for (const p of c.parking) assert.ok(!overlaps(g, p), `${c.name} ${g.kind} overlaps parking`)
    }
    // The access drive reaches an existing street.
    const ends = corners(c.drive)
    assert.ok(Math.min(...ends.map(p => m.roadDistance(p.x, p.z))) <= 1, `${c.name} drive does not reach a street`)
    assert.ok(c.parking.some(p => overlaps(p, c.drive, .5)), `${c.name} drive does not reach the parking lot`)
    for (const p of [...m.landmarks, ...others]) assert.ok(Math.hypot(p.x - c.center.x, p.z - c.center.z) > anchorClear(c), `${c.name} crowds ${p.name}`)
    for (const d of m.campusList) if (d !== c) assert.ok(!overlaps(lot, lotBox(d), 50))
    for (const s of m.campusSolids(c).filter(s => s.x !== c.sign.x || s.z !== c.sign.z)) assert.ok(s.x > c.lot.x0 - 2 && s.x < c.lot.x1 + 2 && s.z > c.lot.z0 - 2 && s.z < c.lot.z1 + 2, `${c.name} solid off its lot`)
  }
})

test('Lake Bella Vista trailhead, pavilion and dam sit on clear ground beside the North Lake', () => {
  const l = m.lakeBellaVista
  const ends = corners(l.drive)
  assert.ok(Math.min(...ends.map(p => m.roadDistance(p.x, p.z))) <= 1, 'trailhead drive reaches a street')
  assert.ok(overlaps(l.drive, l.parking, .5))
  for (const box of [l.parking, ...m.lakeSolids()]) for (const p of corners(box)) {
    assert.ok(m.roadDistance(p.x, p.z) > 1.5, `trailhead on a road at ${p.x},${p.z}`)
    assert.ok(m.routeDistance(p.x, p.z) > 200)
  }
  for (const b of m.buildings) for (const box of m.lakeLots()) assert.ok(!overlaps(box, b, 1), `lake extra overlaps ${b.style} at ${b.x},${b.z}`)
  const r = p => Math.hypot((p.x + 416) / 198.5, (p.z + 1490) / 175)
  for (const p of m.damPoints()) assert.ok(r(p) > 1.03 && r(p) < 1.1, 'dam hugs the shore outside the water')
  assert.ok(r(l.pavilion) > 1.08, 'pavilion is on dry ground')
  assert.ok(Math.hypot(-416 - l.pavilion.x, -1314 - l.pavilion.z) > 45, 'pavilion leaves the lookout clear')
  assert.ok(m.onCampusLot(l.pavilion.x, l.pavilion.z) && m.onCampusLot(l.parking.x, l.parking.z), 'trees are cleared from the trailhead')
})

test('campus entrances lead into enterable venues inside the safe zone', () => {
  const doors = Object.values(m.regionalVenues).map(v => v.door)
  for (const c of m.campusList.filter(c => c.venue)) {
    const v = m.regionalVenues[c.venue]
    assert.ok(v, `${c.venue} venue`)
    assert.deepEqual(v.door, c.entrance)
    assert.ok(m.insidePoly(c.safeZone, v.door.x, v.door.z))
    const glass = c.blocks.find(b => b.kind === 'glass')
    assert.ok(Math.hypot(c.entrance.x - glass.x, c.entrance.z - glass.z) < 4, `${c.name} door at the glass entrance`)
    for (const s of m.campusSolids(c).filter(s => s.x !== c.sign.x || s.z !== c.sign.z)) assert.ok(!overlaps({...v.door, w: .4, d: .4}, s), `${c.name} door inside a solid`)
    for (const d of doors) if (d !== v.door) assert.ok(Math.hypot(d.x - v.door.x, d.z - v.door.z) > 6.5)
    if (!wave2.includes(c.id)) assert.ok(m.campusStations[c.venue].some(s => s.id === 'hoops'), `${c.name} hoops`)
    else assert.ok(m.campusStations[c.venue].length > 0, `${c.name} interior activity`)
    assert.equal(m.campusForVenue(c.venue), c)
  }
  assert.ok(m.campusStations.commons.some(s => s.id === 'swim'))
  assert.deepEqual(m.campusStations.library.map(s => s.id), ['read', 'kids'])
  assert.deepEqual(m.campusStations.amazeum.map(s => s.id), ['puzzle', 'climb'])
  assert.deepEqual(m.campusStations.thaden.map(s => s.id), ['flightsim'])
  for (const [room, stations] of Object.entries(m.campusStations)) for (const s of stations) {
    const v = m.regionalVenues[room]
    assert.ok(Math.abs(s.x) < v.w / 2 - 1 && Math.abs(s.z) < v.d / 2 - 1, `${room} ${s.id} inside the room`)
    assert.ok(Math.hypot(s.x - v.counter.x, s.z - v.counter.z) > 5.2, `${room} ${s.id} clear of the counter`)
    for (const [x0, x1, z0, z1] of m.campusBlocks[room] ?? []) assert.ok(!(s.x > x0 - .5 && s.x < x1 + .5 && s.z > z0 - .5 && s.z < z1 + .5), `${room} ${s.id} reachable`)
  }
  for (const c of m.campusList) for (const s of c.spots ?? []) assert.ok(m.insidePoly(c.safeZone, s.x, s.z), `${c.name} spot in zone`)
  const xs = Object.values(m.regionalVenues).map(r => [r.x - r.w / 2, r.x + r.w / 2]).sort((a, b) => a[0] - b[0])
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i][0] > xs[i - 1][1], 'interior rooms overlap')
})

test('safe zone rules block wanted, witnesses, gear, tackles, heists and claims', () => {
  for (const action of ['raiseWanted', 'witness', 'combatGear', 'tackle', 'provoke', 'contract', 'relay', 'claim'])
    assert.equal(m.safeZoneAllows(action, true), false, action), assert.equal(m.safeZoneAllows(action, false), true)
  for (const action of ['greet', 'calm']) assert.equal(m.safeZoneAllows(action, true), true, action)
  const zones = new m.SafeZones()
  const tigers = m.campuses.tigers
  let r = zones.update(.1, 0, 2, '')
  assert.equal(r.zone, null); assert.equal(zones.active, false); assert.equal(zones.label, '')
  r = zones.update(.1, tigers.center.x, tigers.center.z, '')
  assert.equal(r.entered, true); assert.equal(zones.label, 'Safe zone · Bentonville High School')
  let stood = 0
  for (let i = 0; i < 60; i++) if (zones.update(.1, tigers.center.x, tigers.center.z, '').standDown) stood++
  assert.equal(stood, 1, 'police stand down once after the grace period')
  assert.equal(zones.update(.1, 0, 0, 'wolverineGym').zone, m.campuses.wolverines, 'campus rooms are safe')
  assert.equal(zones.update(.1, 0, 0, 'diner').zone, null, 'other rooms are not campus zones')
  assert.equal(m.campusAt(m.campuses.commons.entrance.x, m.campuses.commons.entrance.z), m.campuses.commons)
  // Wave 2: the library, Amazeum and both parks are safe zones; Thaden Field is not.
  for (const id of ['library', 'amazeum', 'orchards', 'memorial']) {
    const c = m.campuses[id]
    assert.equal(m.campusAt(c.center.x, c.center.z), c, `${c.name} safe zone`)
    assert.notEqual(c.safe, false)
  }
  assert.equal(zones.update(.1, 0, 0, 'library').zone, m.campuses.library)
  assert.equal(zones.update(.1, 0, 0, 'amazeum').zone, m.campuses.amazeum)
  const airport = m.campuses.airport
  assert.equal(airport.safe, false)
  assert.equal(m.campusAt(airport.center.x, airport.center.z), null, 'Thaden Field is not a safe zone')
  assert.equal(zones.update(.1, 0, 0, 'thaden').zone, null, 'the terminal is not a safe zone')
  assert.equal(zones.update(.1, airport.center.x, airport.center.z, '').zone, null)
  assert.equal(zones.label, '')
  assert.ok(airport.grounds.filter(g => g.kind === 'plane').every(p => m.campusSolids(airport).some(s => s.x === p.x && s.z === p.z)), 'parked planes are solid static props')
})

test('positive activities reward modestly and survive save/load', () => {
  const fun = new m.LandmarkActivities()
  let last
  for (let i = 0; i < 5; i++) { fun.update(.37); last = fun.act('hoops', 'Tiger Gym') }
  assert.match(last.text, /\/5 free throws/)
  assert.equal(fun.shots, 5)
  const study = fun.act('study', 'Tiger Gym'), again = fun.act('study', 'Tiger Gym')
  assert.equal(study.cash, 10); assert.equal(again.cash, 0, 'study stipend has a cooldown')
  assert.equal(fun.act('swim', 'Community Center').health, 10)
  assert.match(fun.act('board', 'Community Center').text, /^Community events · /)
  assert.ok(fun.act('laps', 'Tiger Stadium').cash > 0)
  const copy = new m.LandmarkActivities(); copy.load(JSON.parse(JSON.stringify(fun.save())))
  assert.deepEqual(copy.save(), fun.save())
  copy.load({shots: -4, made: 99, hoopsBest: 'x'})
  assert.ok(Object.values(copy.save()).every(v => v === 0))
  assert.equal(Object.keys(copy.save()).length, 20)
  const t = m.campuses.tigers.laps
  assert.equal(m.outdoorStation(t.x, t.z)?.id, 'laps')
  assert.equal(m.outdoorStation(m.campuses.commons.board.x, m.campuses.commons.board.z)?.id, 'board')
})

test('wave 2 activities: reading, water table puzzle, park loop, batting cage and the airfield', () => {
  const fun = new m.LandmarkActivities()
  const read = fun.act('read', 'Bentonville Public Library'), again = fun.act('read', 'Bentonville Public Library')
  assert.equal(read.cash, 6); assert.equal(again.cash, 0, 'reading prize has a cooldown')
  assert.match(fun.act('kids', 'Bentonville Public Library').text, /Story time/)
  assert.equal(fun.act('study', 'Bentonville Public Library').cash, 10)
  // Water table: toggling the gate under the cursor until the goal pattern matches solves it.
  let solved
  for (let guard = 0; guard < 400 && !solved; guard++) {
    fun.update(.05)
    const c = fun.cursor()
    if (fun.gates[c] !== fun.goal[c]) { const r = fun.act('puzzle', 'Scott Family Amazeum'); if (/solved/.test(r.text)) solved = r }
  }
  assert.ok(solved, 'puzzle can be solved'); assert.equal(solved.cash, 8); assert.equal(fun.puzzles, 1)
  assert.ok(fun.moves >= 2)
  assert.match(fun.cue('Solve the water table puzzle'), /^Gates .* · Goal [O-]{4}$/)
  assert.equal(fun.act('climb', 'Scott Family Amazeum').health, 8)
  assert.match(fun.act('tinker', 'Scott Family Amazeum').text, /You built/)
  const lap = fun.act('loop', 'Orchards Park')
  assert.equal(lap.cash, 3); assert.equal(fun.act('loop', 'Orchards Park').cash, 0)
  let last
  for (let i = 0; i < 5; i++) { fun.update(.37); last = fun.act('batting', 'Memorial Park') }
  assert.match(last.text, /\/5 hits in the batting cage/); assert.equal(fun.swings, 5)
  assert.match(fun.cue('Swing in the batting cage'), /^\[[#-]{10}\]/)
  assert.match(fun.act('flightsim', 'Thaden Field Terminal').text, /landing/)
  assert.match(fun.act('planes', 'Thaden Field Terminal').text, /^Hangar Cafe · /)
  const copy = new m.LandmarkActivities(); copy.load(JSON.parse(JSON.stringify(fun.save())))
  assert.deepEqual(copy.save(), fun.save())
  const o = m.campuses.orchards.spots[0], b = m.campuses.memorial.spots[0]
  assert.equal(m.outdoorStation(o.x, o.z)?.id, 'loop'); assert.equal(m.outdoorStation(b.x, b.z)?.id, 'batting')
})

test('game wiring keeps safe zones localized and kid-friendly', async () => {
  const game = await source('src/game.ts')
  for (const key of ['KeyT', 'KeyN', 'KeyO', 'KeyG']) assert.match(game, new RegExp(`code==='${key}'&&combatOK\\(\\)`))
  assert.match(game, /function combatOK\(\)\{return canUseGear\(\)&&safeZones\.allows\('combatGear'\)\}/)
  assert.match(game, /if\(safeZones\.active\|\|activities\.active\|\|activities\.interior/)
  assert.match(game, /roadIncident\(kind[^\n]*\n  if\(safeZones\.active\)return;/)
  assert.match(game, /interior\|\|safeZones\.active,/)
  assert.match(game, /code==='KeyB'&&safeZones\.active/)
  assert.match(game, /act==='challenge'&&!safeZones\.allows\('provoke'\)/)
  assert.match(game, /hud\.district=safeZones\.active\?safeZones\.label/)
  assert.match(game, /landmarks:landmarkFun\.save\(\)/)
  const missions = await source('src/systems/missions.ts')
  assert.match(missions, /this\.api\.safeZone\?\.\(\)\) this\.api\.toast\('Contracts cannot start on a campus\.'\)/)
  assert.match(game, /landmarkActivity\(station\?\?campus\.counter\?\?'study'/)
  const text = [await source('src/world/campuses.ts'), await source('src/systems/landmarks.ts'), await source('src/world/campusView.ts'), await source('src/world/regionalVenues.ts')].join('\n')
  assert.doesNotMatch(text, /\b(gun|shoot|shooting|weapon|fight|lockdown|steal|crash)\b/i)
})
