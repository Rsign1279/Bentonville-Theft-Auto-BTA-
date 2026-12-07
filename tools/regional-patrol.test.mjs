import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {RegionalPatrol} from './src/systems/regionalPatrol';
      export {PursuitRoutes} from './src/world/pursuitRoutes';
      export {RoadGraph,lanePose} from './src/world/roadGraph';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const {RegionalPatrol, PursuitRoutes, RoadGraph, lanePose} = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

const driver = {x:0,z:0,yaw:0,speed:14,stars:3,riding:true,outdoor:true,night:0}
const wait = (patrol, actor, seconds, blocked, environment) => {
  let support
  for (let i = 0; i < Math.ceil(seconds/.05); i++) support=patrol.step(.05,actor,blocked,environment)
  return support
}
const ahead = (x,z,yaw) => ({x:x+32*Math.sin(yaw),z:z+32*Math.cos(yaw),yaw})

test('level three roadblock is marked ahead, can be bypassed and slows a crossing without stopping the car', () => {
  const patrol = new RegionalPatrol()
  let tries=0
  const environment = {routeRoadblock:(x,z,yaw) => {tries++;return {...ahead(x,z,yaw),width:3}}}
  wait(patrol,{...driver,stars:2},4,undefined,environment)
  assert.equal(tries,0)
  wait(patrol,driver,3.2,undefined,environment)
  assert.equal(tries,1)
  const roadblock = patrol.roadblock
  assert.ok(roadblock.z>20)
  assert.equal(roadblock.width,3)
  const bypass = {...driver,x:roadblock.x+3,z:roadblock.z-.9}
  patrol.step(.05,bypass,undefined,environment)
  assert.equal(patrol.step(.05,{...bypass,z:roadblock.z+1.3},undefined,environment).slow,1)
  assert.ok(patrol.roadblock)
  patrol.step(.05,{...driver,z:roadblock.z-1.3},undefined,environment)
  const crossed = patrol.step(.05,{...driver,z:roadblock.z+1.3},undefined,environment)
  assert.ok(crossed.slow>0 && crossed.slow<1)
  assert.equal(patrol.roadblock,null)
})

test('roadblock rejects unsafe, blocked or uneven ground across its whole footprint', () => {
  const patrol = new RegionalPatrol()
  const routeRoadblock = ahead
  for (const environment of [
    {routeRoadblock:() => null},
    {routeRoadblock,safeAt:x => x>3},
    {routeRoadblock,ground:x => x>3?.35:0},
  ]) {
    wait(patrol,driver,3,undefined,environment)
    assert.equal(patrol.roadblock,null)
    patrol.reset()
  }
  wait(patrol,driver,3,x => x>3,{routeRoadblock})
  assert.equal(patrol.roadblock,null)
})

test('a high-speed ramp roadblock projects from the reported driver position once', () => {
  const graph = new RoadGraph(), routes = new PursuitRoutes(graph)
  const ramp = graph.lanes.find(lane => lane.from === '-1552:540' && lane.to === '-1680:680')
  const moving = {...driver,...lanePose(ramp,40,0),speed:31}
  const expected = routes.roadblock(moving.x,moving.z,moving.yaw)
  assert.ok(expected)
  const patrol = new RegionalPatrol()
  wait(patrol,moving,2.5,undefined,{routeRoadblock:routes.roadblock})
  const mat = patrol.roadblock
  assert.ok(mat)
  assert.deepEqual({x:mat.x,z:mat.z,yaw:mat.yaw},{x:expected.x,z:expected.z,yaw:expected.yaw})
})

test('level five searchlight works in daylight but cover blocks reacquisition', () => {
  const patrol = new RegionalPatrol()
  const observer = {...driver,stars:5,speed:0,riding:false}
  wait(patrol,{...observer,stars:4},1.5)
  assert.equal(patrol.searchlight,null)
  let lampY=0
  const environment = {ground:() => 7,covered:(_x,_z,y) => {lampY=y;return true}}
  assert.equal(wait(patrol,observer,.5,undefined,environment).illuminated,false)
  assert.equal(patrol.searchlight.open,false)
  assert.ok(lampY>24,'the ray starts at the actual aircraft elevation')
  const {targetX,targetZ}=patrol.searchlight
  const lit={...observer,x:targetX,z:targetZ}
  const open={...environment,covered:() => false,aim:observer}
  assert.equal(patrol.step(.05,lit,undefined,open).illuminated,true)
  assert.equal(patrol.searchlight.open,true)
  assert.ok(patrol.searchlight.beam>.4)
  assert.ok(patrol.step(.05,lit,undefined,{...open,covered:(_x,_z,_y,x,z) => x===lit.x&&z===lit.z}).illuminated===false)
})

test('the beam rechecks expensive cover within a fraction of a second and honors safe zones immediately', () => {
  const patrol = new RegionalPatrol(), actor = {...driver,stars:5,speed:0}
  let rays=0, underCover=false, protectedGround=false
  const environment = {
    covered:() => {rays++;return underCover},
    safeAt:(x,z) => protectedGround && (x!==actor.x || z!==actor.z),
  }
  wait(patrol,actor,1.1,undefined,environment)
  assert.equal(patrol.searchlight.open,true)
  const before=rays
  for (let i=0;i<6;i++) patrol.step(1/60,actor,undefined,environment)
  assert.ok(rays-before<=2)
  underCover=true
  for (let i=0;i<7;i++) patrol.step(1/60,actor,undefined,environment)
  assert.equal(patrol.searchlight.open,false)
  underCover=false
  for (let i=0;i<7;i++) patrol.step(1/60,actor,undefined,environment)
  assert.equal(patrol.searchlight.open,true)
  protectedGround=true
  assert.equal(patrol.step(1/60,actor,undefined,environment).illuminated,false)
  assert.equal(patrol.searchlight.open,false)
})

test('searching moves support around the reported site without following the hidden player', () => {
  const patrol = new RegionalPatrol()
  const hidden = {...driver,x:140,z:180,stars:6}
  const environment = {aim:driver,searching:true}
  const support = wait(patrol,hidden,4,undefined,environment)
  assert.ok(Math.hypot(patrol.searchlight.targetX,patrol.searchlight.targetZ)<25)
  assert.ok(Math.hypot(patrol.roadblock.x,patrol.roadblock.z)<50)
  assert.equal(support.illuminated,false)
  assert.equal(support.pinned,false)
  const sheltered=patrol.step(.05,hidden,undefined,{...environment,safeAt:()=>true})
  assert.equal(sheltered.slow,1)
  assert.equal(patrol.roadblock,null)
  assert.equal(patrol.searchlight,null)
})
