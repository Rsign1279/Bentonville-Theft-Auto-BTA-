import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/online/mapIdentity'; export * from './src/online/protocol';
      export * from './src/online/ambient'; export * from './src/online/theft';
      export * from './server/src/lobbyCore';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
})
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`)
const map = m.REPLICA_ONLINE_MAP
const pose = {x: 553.48, y: 45, z: -905.43, r: 0, k: 0, a: 0, l: 0}
const kinds = m.vehicleKindsForMap(map)
const sid = n => n.toString(16).padStart(32, '0')
const car = (source, body = {}) => m.toTheftWire({source, kind: 'Courier', ...pose, yaw: 0, ...body}, kinds)
const parked = car({type: 'parked', id: 11}, {kind: 'Pickup', paint: 0x1f4679})
const move = (core, pid, now = 100, fields = pose) => core.message(pid, {t: 'st', s: now, ...fields, w: 1}, now)
const claim = (core, pid, request, target = parked, now = 100) => core.message(pid, {t: 'theft', request, target}, now)

function lobby(meta = m.newMeta('BCDF23', 16, 0, map)) {
  const out = [], writes = []
  const sink = {send(conn, message) { out.push({conn, ...structuredClone(message)}) },
    close() {}, log() {}, save(value) { writes.push(structuredClone(value)) }}
  const core = new m.LobbyCore(meta, sink)
  return {core, out, writes, sink,
    join(n, supported = true) { return core.join(sid(n), `guest${n}`, 0, undefined, false, meta.map, supported) },
    for(n, t) { return out.filter(entry => entry.conn === `guest${n}` && entry.t === t) },
  }
}

test('theft wire carries only a validated replica vehicle tuple and the v5 feature bit is optional', () => {
  const client = value => m.parseClientMessage(m.encode(value), map)
  const hello = {t: 'hello', v: 5, sid: sid(1), map, vt: 1}
  const message = {t: 'theft', request: 17, target: parked}
  assert.deepEqual(client(hello), hello)
  assert.deepEqual(client({...message, label: 'dropped', owner: 99}), message)
  assert.equal(m.parseClientMessage(m.encode(message)), null)
  assert.equal(m.parseServerMessage(m.encode({t: 'theft-status', enabled: true})), null)
  for (const [field, invalid] of [[0, 10], [1, 10_000_001], [2, 1], [3, 0], [3, kinds.indexOf('Plane')], [4, 1e6], [8, 0x1000000]]) {
    const target = [...parked]
    target[field] = invalid
    assert.equal(client({...message, target}), null)
  }
  assert.equal(kinds.indexOf('Plane'), 7, 'existing aircraft wire index stays stable')
  assert.equal(m.vehicleKindsForMap().includes('Pickup'), false)
  assert.deepEqual(client({...message, target: car({type: 'transit', id: 3204}, {kind: 'Bus'})})?.target[3], kinds.indexOf('Bus'))
})

test('simultaneous host and guest parked claims choose one winner, including retried request ids', () => {
  const l = lobby()
  l.join(1)
  l.join(2)
  move(l.core, 1)
  move(l.core, 2)
  claim(l.core, 2, 1)
  claim(l.core, 1, 1)
  claim(l.core, 2, 2)
  assert.equal(l.for(1, 'theft-status').at(-1).enabled, true)
  assert.deepEqual(l.for(2, 'theft-result').map(entry => entry.claim?.owner ?? null), [2, null])
  assert.equal(l.for(1, 'theft-result').at(-1).claim, null)
  assert.deepEqual(l.for(1, 'theft-claims').at(-1).claims, [{owner: 2, target: parked}])
  assert.deepEqual(l.core.meta.thefts, [{owner: 2, target: parked}])
  assert.equal(l.writes.filter(meta => meta.thefts?.length).length, 1)
})

test('claims survive hibernation and host migration and late joiners receive removal history', () => {
  const l = lobby()
  l.join(1)
  l.join(2)
  move(l.core, 1)
  move(l.core, 2)
  claim(l.core, 1, 1)
  l.core.leave(1, 'dropped', 'guest1', 200)
  const rebuilt = new m.LobbyCore(l.writes.at(-1), l.sink)
  for (const r of l.core.players.values()) rebuilt.restore(structuredClone(r))
  assert.equal(rebuilt.meta.host, 2)
  assert.deepEqual(rebuilt.join(sid(3), 'guest3', 300, undefined, false, map, true), {pid: 1})
  assert.deepEqual(l.for(3, 'theft-claims')[0].claims, [{owner: 1, target: parked}])
  assert.equal(l.for(3, 'theft-claims')[0].live, undefined)
  claim(rebuilt, 2, 2, parked, 400)
  assert.equal(l.for(2, 'theft-result').at(-1).claim, null)
  assert.deepEqual(rebuilt.join(sid(4), 'guest4', 500, undefined, false, map), {error: 'version'})
})

test('v5 lobbies with older clients relay the original ambient format and temporarily disable claims', () => {
  const l = lobby()
  l.join(1)
  l.join(2, false)
  move(l.core, 1)
  move(l.core, 2)
  assert.equal(l.for(1, 'theft-status').at(-1).enabled, false)
  assert.equal(l.for(2, 'welcome')[0].vt, undefined)
  l.core.message(1, {t: 'amb', n: 1, c: [[3, 1, pose.x, pose.z, 0, 10, 55, pose.y]], o: [], d: []}, 150)
  assert.deepEqual(l.for(2, 'amb').at(-1).c, [[3, 1, pose.x, pose.z, 0]])
  claim(l.core, 1, 1)
  assert.equal(l.for(1, 'theft-result').at(-1).claim, null)
  l.core.leave(2, 'left', 'guest2', 200)
  assert.equal(l.for(1, 'theft-status').at(-1).enabled, true)
  claim(l.core, 1, 2, parked, 250)
  assert.equal(l.for(1, 'theft-result').at(-1).claim.owner, 1)
})

test('only nearby outdoor players on foot can claim a vehicle at a known apron slot', () => {
  const l = lobby()
  l.join(1)
  const plane = car({type: 'aircraft', id: 2007}, {kind: 'Plane'})
  claim(l.core, 1, 1, plane)
  move(l.core, 1, 200, {...pose, k: 1})
  claim(l.core, 1, 2, plane, 300)
  move(l.core, 1, 600)
  claim(l.core, 1, 3, car({type: 'aircraft', id: 999}, {kind: 'Plane'}), 700)
  claim(l.core, 1, 4, car({type: 'aircraft', id: 2007}, {kind: 'Plane', x: pose.x + 30}), 800)
  assert.deepEqual(l.for(1, 'theft-result').map(e => e.claim), [null, null, null, null])
  claim(l.core, 1, 5, plane, 1200)
  assert.equal(l.for(1, 'theft-result').at(-1).claim.owner, 1)
})

test('guest traffic claims require a fresh host-confirmed generation, paint and kind and filter later snapshots', () => {
  const l = lobby()
  l.join(1)
  l.join(2)
  move(l.core, 1)
  move(l.core, 2)
  const source = {type: 'traffic', id: 7, generation: 90}
  const actual = car(source, {paint: 0x438ee2})
  const snapshot = (n, generation = 90) => ({t: 'amb', n, c: [[7, 1, pose.x, pose.z, 0, generation, 0x438ee2, pose.y]], o: [], d: []})
  claim(l.core, 2, 1, actual, 110)
  l.core.message(1, snapshot(1), 120)
  claim(l.core, 2, 2, car({...source, generation: 89}, {paint: 0x438ee2}), 130)
  claim(l.core, 2, 3, car(source, {paint: 0}), 140)
  claim(l.core, 2, 4, car(source, {kind: 'Wagon', paint: 0x438ee2}), 150)
  assert.deepEqual(l.for(2, 'theft-result').map(e => e.claim), [null, null, null, null])
  claim(l.core, 2, 5, actual, 1150)
  assert.equal(l.for(2, 'theft-result').at(-1).claim.owner, 2)
  l.core.message(1, snapshot(2), 1200)
  assert.deepEqual(l.for(2, 'amb').at(-1).c, [])
  l.core.message(1, snapshot(3, 91), 1300)
  assert.deepEqual(l.for(2, 'amb').at(-1).c[0][5], 91)
  claim(l.core, 2, 6, car({...source, generation: 91}, {paint: 0x438ee2}), 2900)
  assert.equal(l.for(2, 'theft-result').at(-1).claim, null, 'a stale last vehicle is not a valid guest target')
})

test('a maximum-size ambient snapshot with numeric identities and paint fits the existing wire limit', () => {
  const row = (i, form) => [i, form, -10136, 11944, -3.14, Number.MAX_SAFE_INTEGER, 0xffffff, 420.9]
  const message = {t: 'amb', n: 65535,
    c: Array.from({length: m.AMBIENT_CAPS.cars}, (_, i) => row(i + 20, 1)),
    o: Array.from({length: m.AMBIENT_CAPS.police}, (_, i) => row(i + 100, 2)),
    d: Array.from({length: m.AMBIENT_CAPS.peds}, (_, i) => [i + 200, -10136, 11944, -3.14]),
  }
  assert.ok(m.utf8Length(m.encode(message)) <= m.MAX_AMBIENT_BYTES)
  assert.equal(m.parseClientMessage(m.encode(message), map).c[0][5], Number.MAX_SAFE_INTEGER)
  assert.equal(m.parseClientMessage(m.encode(message)), null)
})

test('a claimed ambient puppet disappears immediately and a recycled slot remains takeable', () => {
  const vehicles = new m.AmbientPuppets()
  const collect = (n, gen) => m.collectAmbient(sink => sink.car(3, 1, pose.x, pose.z, 0, gen, 0xa2b6c9, pose.y),
    [pose], n, undefined, value => value + 100)
  const first = collect(7, 20)
  assert.deepEqual(first.c[0], [3, 1, 553.5, -905.4, 0, 120, 0xa2b6c9, 45])
  vehicles.apply(first, 1)
  vehicles.update(1.35, .016)
  assert.equal(vehicles.cars[0].pose.y, 45)
  assert.equal(vehicles.cars[0].paint, 0xa2b6c9)
  vehicles.removeVehicle('car', 3, 119)
  assert.equal(vehicles.cars.length, 1)
  vehicles.removeVehicle('car', 3, 120)
  assert.equal(vehicles.cars.length, 0)
  vehicles.apply(collect(8, 21), 2)
  assert.equal(vehicles.cars.length, 1)
  assert.equal(vehicles.cars[0].generation, 121)
})
