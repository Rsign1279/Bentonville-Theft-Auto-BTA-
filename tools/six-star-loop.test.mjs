import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export {RegionalReactions,roadIncidentRoute} from './src/systems/regionalReactions'; export {Wanted} from './src/systems/wanted';",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle:true, platform:'node', format:'esm', write:false, logLevel:'silent',
})
const {RegionalReactions, roadIncidentRoute, Wanted} = await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))

const actor = {x:0,z:0,outfit:'lead-town',vehicle:'7-Courier-1',gear:'practice-kit',crew:'relay-crew',onFoot:false}
const stubCar = () => ({active:false,police:false,occupied:false,place(){},steerTo(){},collide(){}})
const grid = {resolve:(x,z)=>({x,z,hit:false}),occluded:()=>true}
const activeEvidence = (reactions, who) => reactions.view(who).badges.filter(b => b.active).length

test('six-star loop: witnesses push to 6, evasion drops evidence, lying low clears', () => {
  const reactions = new RegionalReactions()
  reactions.setEnabled(true)
  const wanted = new Wanted(Array.from({length:23}, stubCar), grid)
  let stars = 0
  for (let wave = 0; wave < 3 && stars < 6; wave++) {
    const watchers = [{id:`cam-${wave}`,name:'Camera',kind:'camera',x:0,z:-6},
      ...Array.from({length:3}, (_,i) => ({id:`w-${wave}-${i}`,name:'Neighbor',kind:'person',x:i+1,z:-3}))]
    reactions.incident('restricted', actor, watchers)
    for (let i = 0; i < 400; i++) {
      const out = reactions.update(1/60, stars)
      if (out.patrolStars !== null) { stars = out.patrolStars; wanted.setRegionalPressure(stars) }
    }
  }
  assert.equal(stars, 6)
  assert.equal(wanted.stars, 6, 'regional pressure unlocks the sixth star')
  assert.equal(wanted.hasRegionalPressure, true)

  // Evidence evasion: each identity change lowers matching evidence.
  assert.equal(activeEvidence(reactions, actor), 5)
  const newOutfit = {...actor, outfit:'lead-rain'}
  const ditched = {...newOutfit, vehicle:undefined, onFoot:true}
  const split = {...ditched, crew:undefined}
  const stowed = {...split, gear:undefined}
  const steps = [newOutfit, ditched, split, stowed].map(who => activeEvidence(reactions, who))
  assert.deepEqual(steps, [3, 2, 1, 0], 'outfit drops outfit+camera, then car, crew, gear')

  // Clearing: out of sight, each star decays until the regional pursuit ends.
  for (let s = 0; s < 6*11*10 && wanted.stars; s++) wanted.update(.1, 0, 0, 0, 0, false, true)
  assert.equal(wanted.stars, 0)
  assert.equal(wanted.hasRegionalPressure, false)
  for (let i = 0; i < 60; i++) reactions.update(1, 0)
  assert.deepEqual(reactions.view(actor), {badges:[], pending:0})
})

test('legacy wanted path still clamps at three stars', () => {
  const wanted = new Wanted(Array.from({length:23}, stubCar), grid)
  for (let i = 0; i < 6; i++) { wanted.grace = 0; wanted.crime() }
  assert.equal(wanted.stars, 3)
})

test('minor road incidents route through witnesses outside contracts only', async () => {
  const open = {contract:false,interior:false,race:false,bus:false,reactions:true}
  assert.equal(roadIncidentRoute(open), 'regional')
  for (const key of ['contract','interior','race','bus']) assert.equal(roadIncidentRoute({...open,[key]:true}), 'legacy')
  assert.equal(roadIncidentRoute({...open,reactions:false}), 'legacy')
  const reactions = new RegionalReactions(); reactions.setEnabled(true)
  const driver = {id:'driver-4',name:'Driver',kind:'owner',x:2,z:0}
  assert.equal(reactions.incident('minor', actor, [driver]).queued, false, 'first bump is graced')
  assert.equal(reactions.incident('minor', actor, [driver]).queued, false, 'second bump is graced')
  assert.equal(reactions.incident('minor', actor, [driver]).queued, true, 'third bump is reported')
  const source = await readFile(new URL('../src/game.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /imp>4&&!o\.police\)wanted\.crime\(\)/)
  assert.match(source, /roadIncident\('minor',o\)/)
  assert.match(source, /p\.stun=3;roadIncident\('disturbance'\)/)
})
