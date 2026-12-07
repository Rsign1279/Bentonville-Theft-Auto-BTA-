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

test('three real landmarks are placed inside the regional map', () => {
  assert.deepEqual(m.campusList.map(c => c.name), ['Bentonville Community Center', 'Bentonville High School', 'Bentonville West High School'])
  for (const c of m.campusList) {
    for (const v of [c.lot.x0, c.lot.x1, c.lot.z0, c.lot.z1]) assert.ok(Math.abs(v) < 2200, `${c.name} outside the map`)
    assert.ok(c.lot.x0 < c.center.x && c.center.x < c.lot.x1 && c.lot.z0 < c.center.z && c.center.z < c.lot.z1)
    assert.notEqual(m.districtAt(c.center.x, c.center.z), 'Interstate 49')
    assert.ok(m.regionalLandmarks.some(p => p.name === c.name), `${c.name} on the Town Map`)
  }
})

test('placements keep the real bearing from the square and the real side of I-49', () => {
  const realKm = {commons: 4.6, tigers: 2.4, wolverines: 7.9}
  for (const c of m.campusList) {
    const real = m.projectReal(c.real.lat, c.real.lon)
    const km = Math.hypot(real.x - square.x, real.z - square.z) / 1000
    assert.ok(Math.abs(km - realKm[c.id]) < .35, `${c.name} real distance ${km.toFixed(2)} km`)
    assert.ok(angle(bearing(real), bearing(c.center)) < 25, `${c.name} bearing ${bearing(real).toFixed(0)} vs ${bearing(c.center).toFixed(0)}`)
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
})

test('campuses avoid roads, buildings, contract routes and other anchors', () => {
  const others = m.regionalLandmarks.filter(p => !m.campusList.some(c => c.name === p.name))
  for (const c of m.campusList) {
    const lot = lotBox(c)
    for (const b of m.buildings) assert.ok(!overlaps(lot, b, 2), `${c.name} lot overlaps ${b.label ?? b.style} at ${b.x},${b.z}`)
    for (let x = c.lot.x0; x <= c.lot.x1; x += 6) for (let z = c.lot.z0; z <= c.lot.z1; z += 6)
      assert.ok(m.roadDistance(x, z) > 1, `${c.name} lot crosses a road at ${x},${z}`)
    for (const s of [...m.campusSolids(c), ...c.parking]) for (const p of corners(s)) {
      assert.ok(m.roadDistance(p.x, p.z) > 1.5, `${c.name} solid on a road at ${p.x},${p.z}`)
      assert.ok(m.routeDistance(p.x, p.z) > 200, `${c.name} near a contract route`)
    }
    // The access drive reaches an existing street.
    const ends = corners(c.drive)
    assert.ok(Math.min(...ends.map(p => m.roadDistance(p.x, p.z))) <= 1, `${c.name} drive does not reach a street`)
    assert.ok(c.parking.some(p => overlaps(p, c.drive, .5)), `${c.name} drive does not reach the parking lot`)
    for (const p of [...m.landmarks, ...others]) assert.ok(Math.hypot(p.x - c.center.x, p.z - c.center.z) > 250, `${c.name} crowds ${p.name}`)
    for (const d of m.campusList) if (d !== c) assert.ok(!overlaps(lot, lotBox(d), 50))
    for (const s of m.campusSolids(c).filter(s => s.x !== c.sign.x || s.z !== c.sign.z)) assert.ok(s.x > c.lot.x0 - 2 && s.x < c.lot.x1 + 2 && s.z > c.lot.z0 - 2 && s.z < c.lot.z1 + 2, `${c.name} solid off its lot`)
  }
})

test('campus entrances lead into enterable venues inside the safe zone', () => {
  const doors = Object.values(m.regionalVenues).map(v => v.door)
  for (const c of m.campusList) {
    const v = m.regionalVenues[c.venue]
    assert.ok(v, `${c.venue} venue`)
    assert.deepEqual(v.door, c.entrance)
    assert.ok(m.insidePoly(c.safeZone, v.door.x, v.door.z))
    for (const s of m.campusSolids(c).filter(s => s.x !== c.sign.x || s.z !== c.sign.z)) assert.ok(!overlaps({...v.door, w: .4, d: .4}, s), `${c.name} door inside a solid`)
    for (const d of doors) if (d !== v.door) assert.ok(Math.hypot(d.x - v.door.x, d.z - v.door.z) > 6.5)
    assert.ok(m.campusStations[c.venue].some(s => s.id === 'hoops'), `${c.name} hoops`)
    assert.equal(m.campusForVenue(c.venue), c)
  }
  assert.ok(m.campusStations.commons.some(s => s.id === 'swim'))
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
  copy.load({shots: -4, made: 99, hoopsBest: 'x'}); assert.deepEqual(copy.save(), {hoopsBest: 0, shots: 0, made: 0, laps: 0, study: 0, swims: 0, events: 0})
  const t = m.campuses.tigers.laps
  assert.equal(m.outdoorStation(t.x, t.z)?.id, 'laps')
  assert.equal(m.outdoorStation(m.campuses.commons.board.x, m.campuses.commons.board.z)?.id, 'board')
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
  const text = [await source('src/world/campuses.ts'), await source('src/systems/landmarks.ts'), await source('src/world/campusView.ts')].join('\n')
  assert.doesNotMatch(text, /\b(gun|shoot|weapon|fight|lockdown)\b/i)
})
