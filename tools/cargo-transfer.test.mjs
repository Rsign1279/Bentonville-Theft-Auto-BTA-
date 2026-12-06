import assert from 'node:assert/strict'
import test from 'node:test'
import {ArcadeGear, gearSaveKey} from '../src/systems/arcadeGear.ts'
import {RegionalFleet, reconcileCargo} from '../src/systems/regionalFleet.ts'

const car = {x:0,z:0,kind:'Courier',color:0x17694f,speed:0,odometer:0,damage:0,active:true,police:false}
function memory(failWrites = () => false) {
  const data = new Map()
  return {data, getItem: k => data.get(k) ?? null, removeItem: k => data.delete(k),
    setItem: (k, v) => { if (failWrites()) throw new Error('quota'); data.set(k, String(v)) }}
}
/** The fleet trunk lives in the main save, the pocket in its own record. */
function world(storage, main, dropFleetWrite = () => false) {
  const gear = new ArcadeGear(null, {storage})
  const fleet = new RegionalFleet({cash:()=>500,changeCash(){},autosave(){ if (!dropFleetWrite()) main.value = JSON.stringify(fleet.save(null)) }})
  if (main.value) fleet.load(JSON.parse(main.value))
  reconcileCargo(gear, fleet)
  return {gear, fleet}
}
const total = ({gear, fleet}, kind) => gear.countsView[kind] + fleet.view(null).trunk[kind]
const seed = storage => storage.setItem(gearSaveKey, JSON.stringify({version:1,counts:{tagger:1,pulse:1,medkit:2,repair:1},cleared:false,best:0}))

for (const direction of ['stow', 'retrieve']) {
  test(`${direction}: interrupted main-save write self-heals without duplicating or losing items`, () => {
    const storage = memory(), main = {value:''}
    seed(storage)
    let a = world(storage, main)
    assert.equal(a.fleet.stow(car, 'medkit', (k, e) => a.gear.movePocket(k, -1, e)), true)
    assert.equal(total(a, 'medkit'), 2)
    let crash = false
    a = world(storage, main, () => crash)
    crash = true // pocket record lands, then the tab dies before the main save is written
    const ok = direction === 'stow'
      ? a.fleet.stow(car, 'medkit', (k, e) => a.gear.movePocket(k, -1, e))
      : a.fleet.retrieve(car, 'medkit', (k, e) => a.gear.movePocket(k, 1, e))
    assert.equal(ok, true)
    const reloaded = world(storage, main)
    assert.equal(total(reloaded, 'medkit'), 2, 'no duplicate and no loss')
    assert.equal(reloaded.fleet.view(null).trunk.medkit, direction === 'stow' ? 2 : 0)
    assert.equal(total(world(storage, main), 'medkit'), 2, 'reloading again is idempotent')
  })
}

test('failed pocket write with a saved trunk heals the pocket', () => {
  let failGear = false
  const storage = memory(() => failGear), main = {value:''}
  seed(storage)
  const a = world(storage, main)
  failGear = true
  assert.equal(a.fleet.stow(car, 'repair', (k, e) => a.gear.movePocket(k, -1, e)), true)
  failGear = false
  const reloaded = world(storage, main)
  assert.equal(reloaded.fleet.view(null).trunk.repair, 1)
  assert.equal(reloaded.gear.countsView.repair, 0)
  assert.equal(total(world(storage, main), 'repair'), 1)
})

test('legacy saves without a transfer journal load unchanged', () => {
  const storage = memory(), main = {value: JSON.stringify({version:1,trunk:{tagger:0,pulse:0,medkit:1,repair:0},delivered:[],order:null,ride:null})}
  seed(storage)
  const w = world(storage, main)
  assert.equal(w.fleet.view(null).trunk.medkit, 1)
  assert.equal(w.gear.countsView.medkit, 2)
})
