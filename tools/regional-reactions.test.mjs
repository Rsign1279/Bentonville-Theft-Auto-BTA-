import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: "export {RegionalReactions} from './src/systems/regionalReactions';",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle:true, platform:'node', format:'esm', write:false,
})
const {RegionalReactions} = await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))

const actor = {x:0,z:0,outfit:'navy',vehicle:'van-1',gear:'signal',crew:'team-1',onFoot:true}
const neighbor = {id:'neighbor',name:'Neighbor',kind:'person',x:0,z:-3,yaw:0}
const camera = {id:'camera',name:'Site camera',kind:'camera',x:0,z:-8,yaw:0}
const owner = {id:'owner',name:'Owner',kind:'owner',x:0,z:-4,yaw:Math.PI}

function enabled() {
  const reactions = new RegionalReactions()
  reactions.setEnabled(true)
  return reactions
}

function advance(reactions,seconds,step = 1,stars = 0) {
  const toasts = []
  for (let elapsed = 0; elapsed < seconds-1e-9;) {
    const dt = Math.min(step,seconds-elapsed)
    const update = reactions.update(dt,stars)
    elapsed += dt
    stars = update.patrolStars ?? stars
    toasts.push(...update.toasts)
  }
  return {stars,toasts}
}

test('the regional patrol stays dormant on fresh and legacy saves', () => {
  const reactions = new RegionalReactions()
  for (const save of [null,undefined,{stars:2},{version:2,enabled:true}]) {
    reactions.load(save)
    assert.equal(reactions.enabled,false)
    assert.equal(reactions.incident('vehicle',actor,[owner,camera]).queued,false)
    assert.deepEqual(advance(reactions,6,1,2),{stars:2,toasts:[]})
    assert.deepEqual(reactions.view(actor),{badges:[],pending:0})
  }
})

test('occlusion, distance, camera direction and inactive witnesses suppress reports', () => {
  const reactions = enabled()
  for (const witness of [{...camera,yaw:Math.PI},{...neighbor,z:100},{...owner,active:false}]) {
    assert.equal(reactions.incident('vehicle',actor,[witness]).queued,false)
  }
  assert.equal(reactions.incident('vehicle',actor,[neighbor,camera,owner],()=>true).queued,false)
  assert.equal(reactions.incident('vehicle',{...actor,x:NaN},[owner]).queued,false)
  assert.equal(reactions.incident('vehicle',actor,[owner]).queued,true)
  assert.match(reactions.incident('restricted',actor,[camera]).notice,/camera/)
})

test('small incidents grant grace and neighbors notice, retreat, and report on a clock', () => {
  const reactions = enabled()
  assert.equal(reactions.incident('minor',actor,[neighbor]).queued,false)
  assert.equal(reactions.incident('minor',actor,[neighbor]).queued,false)
  assert.equal(reactions.incident('minor',actor,[neighbor]).queued,true)
  assert.equal(reactions.reaction(neighbor.id).mood,'noticing')
  assert.equal(advance(reactions,1).stars,0)
  assert.equal(reactions.reaction(neighbor.id).mood,'backing-away')
  assert.ok(reactions.reaction(neighbor.id).retreat>0)
  assert.equal(advance(reactions,1).stars,0)
  assert.equal(reactions.reaction(neighbor.id).mood,'reporting')
  assert.equal(advance(reactions,2).stars,1)
  assert.equal(reactions.reaction(neighbor.id).mood,'reported')
  advance(reactions,20)
  assert.equal(reactions.reaction(neighbor.id),null)
  assert.equal(reactions.incident('minor',actor,[neighbor]).queued,false)
})

test('owner and camera evidence tracks identity fields independently and expires', () => {
  const reactions = enabled()
  assert.equal(reactions.incident('vehicle',actor,[neighbor,camera,owner]).queued,true)
  assert.equal(reactions.view(actor).pending,1)
  assert.equal(advance(reactions,4.5).stars,1)
  assert.deepEqual(reactions.view(actor).badges.map(b=>b.kind),['outfit','vehicle','gear','crew','camera'])
  assert.ok(reactions.view(actor).badges.every(b=>b.active && b.seconds===50))
  const swap = {...actor,outfit:'red',vehicle:'bike-2',gear:'',crew:''}
  assert.ok(reactions.view(swap).badges.every(b=>!b.active))
  const carSwap = {...actor,vehicle:'bike-2'}
  assert.deepEqual(reactions.view(carSwap).badges.filter(b=>b.active).map(b=>b.kind),['outfit','gear','crew'])
  assert.equal(reactions.view(actor).badges.length,5)
  advance(reactions,50)
  assert.deepEqual(reactions.view(actor),{badges:[],pending:0})
})

test('talking reaches nearby pedestrians and relaxes only an early unfilmed disturbance', () => {
  const reactions = enabled()
  assert.equal(reactions.talk('greet',{...actor,onFoot:false},neighbor),null)
  assert.equal(reactions.talk('greet',actor,{...neighbor,x:4}),null)
  assert.equal(reactions.talk('greet',actor,neighbor,()=>true),null)
  assert.equal(reactions.talk('greet',actor,neighbor).credit,true)
  assert.equal(reactions.reaction(neighbor.id).mood,'friendly')
  assert.match(reactions.talk('challenge',actor,neighbor).line,/moment/)
  advance(reactions,5)
  assert.equal(reactions.talk('challenge',actor,neighbor).credit,false)
  assert.equal(reactions.reaction(neighbor.id).mood,'backing-away')
  assert.equal(reactions.incident('disturbance',actor,[neighbor]).queued,true)
  advance(reactions,4.5)
  assert.equal(reactions.talk('calm',actor,neighbor).credit,false)
  assert.equal(advance(reactions,.5).stars,1)
  advance(reactions,1)
  reactions.incident('disturbance',actor,[neighbor])
  assert.equal(reactions.talk('calm',actor,neighbor).credit,true)
  assert.equal(reactions.reaction(neighbor.id).mood,'calm')
  assert.equal(advance(reactions,5).stars,0)
  reactions.incident('disturbance',actor,[neighbor,camera])
  assert.equal(reactions.talk('calm',actor,neighbor).credit,false)
  assert.equal(advance(reactions,5).stars,1)
  assert.ok(reactions.view(actor).badges.some(b=>b.kind==='camera'))
})

test('crowded incidents are bounded and patrol escalation is consistent at 30, 60 and 144 Hz', () => {
  for (const rate of [30,60,144]) {
    const reactions = enabled()
    for (let i = 0; i < 100; i++) {
      const result = reactions.incident('restricted',actor,[{...neighbor,id:`near-${i}`}])
      assert.equal(result.queued,i<6)
    }
    assert.equal(reactions.view(actor).pending,6)
    assert.equal(advance(reactions,3,1/rate).stars,0)
    const reports = advance(reactions,.2,1/rate,5)
    assert.equal(reports.stars,6)
    assert.equal(reports.toasts.length,6)
    assert.equal(reactions.view(actor).pending,0)
    assert.equal(reactions.view(actor).badges.length,4)
  }
})

test('save round-trips pending reports and identity proof without sharing mutable state', () => {
  const reactions = enabled(), restored = new RegionalReactions()
  const full = {...actor,outfit:'\u0001'.repeat(64),vehicle:'\u0002'.repeat(64)}
  reactions.incident('vehicle',full,[camera])
  advance(reactions,1)
  restored.load(JSON.parse(JSON.stringify(reactions.save())))
  assert.equal(restored.view(full).pending,1)
  assert.equal(advance(restored,1.4).stars,1)
  assert.equal(reactions.view(full).pending,1)
  reactions.load(restored.save())
  assert.ok(reactions.view(full).badges.every(b=>b.active))
  const snapshot = reactions.save()
  snapshot.evidence.length = 0
  assert.equal(reactions.view(full).badges.length,5)
  reactions.load({version:1,enabled:true,now:Infinity,pending:[{},null,{kind:'toString',witness:'invalid'}],evidence:[null,{kind:'unknown',token:'a',expires:99}]})
  assert.deepEqual(reactions.view(actor),{badges:[],pending:0})
  assert.deepEqual(reactions.update(NaN,0),{patrolStars:null,toasts:[]})
})
