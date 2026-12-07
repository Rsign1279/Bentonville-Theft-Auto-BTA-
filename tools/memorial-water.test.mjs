import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'
import {Mesh, Raycaster, Vector3} from 'three'

const {outputFiles:[bundle]} = await build({
  stdin: {
    contents: `export {default as RAPIER} from '@dimforge/rapier3d-compat'
      export {campuses} from './src/world/campuses'
      export {buildCampuses} from './src/world/campusView'
      export {SolidWorld} from './src/world/solidWorld'
      export {WalkableSurface} from './src/world/walkableSurface'
      export {RegionalWater} from './src/systems/regionalWater'
      export * from './src/systems/waterBodies'
      export {waterGeometry, waterMeshOrigin} from './src/world/waterSurfaces'`,
    resolveDir: new URL('..',import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const {RAPIER, campuses, buildCampuses, SolidWorld, WalkableSurface, RegionalWater, waterBodies, waterBodyAt,
  memorialPoolDeckHeight, waterGeometry, waterMeshOrigin} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))

test('Memorial basin matches the existing district pool and leaves its floor visible', () => {
  const body = waterBodies.memorialPool
  const {x,z,w,d} = campuses.memorial.grounds.find(g => g.kind === 'pool')
  assert.deepEqual(body.shape, {kind:'rect',x,z,halfWidth:w/2,halfDepth:d/2})
  assert.equal(waterBodyAt(x,z),body)
  assert.equal(waterBodyAt(x,z,'museum'),undefined)
  assert.equal(waterBodyAt(x,z-d/2-.1),undefined)
  const origin = waterMeshOrigin(body)
  const ray = new Raycaster(new Vector3(x,3,z),new Vector3(0,-1,0))
  for (const floor of [false,true]) {
    const geometry = waterGeometry(body,floor,true)
    const mesh = new Mesh(geometry)
    mesh.position.set(origin.x,0,origin.z)
    mesh.updateMatrixWorld(true)
    const height = ray.intersectObject(mesh)[0]?.point.y
    assert.ok(Math.abs(height - (floor ? body.surface-body.maxDepth : body.surface)) < .01)
    geometry.dispose()
  }
})

test('Memorial retains a walkable deck and its ladders lead out of the water', async () => {
  const body = waterBodies.memorialPool
  const {x,z} = body.shape
  const walkable = new WalkableSurface()
  const solids = new SolidWorld()
  const boxes = []
  const fabric = new Proxy({box:(...args)=>boxes.push(args)},{get:(target,key)=>target[key] ?? (()=>{})})
  buildCampuses(fabric,walkable,[],true,solids)
  assert.equal(solids.counts.boxes,28,'each ladder segment, rung and deck slab receives a fitted box')
  assert.equal(solids.counts.driveable,4,'all four deck slabs support wheels')
  const [ladder] = body.ladders
  assert.equal(walkable.height(ladder.exit.x,ladder.exit.z),memorialPoolDeckHeight)
  assert.equal(walkable.height(x,z),-.09)
  assert.ok(!boxes.some(([cx,cy,cz,w,h,d]) => Math.abs(cx-x)<w/2 && Math.abs(cz-z)<d/2 && cy+h/2>body.surface))
  await RAPIER.init()
  const world = new RAPIER.World({x:0,y:-9.81,z:0})
  solids.install(world,()=>{})
  world.step()
  const deckRay = new RAPIER.Ray({x,z:z-body.shape.halfDepth-2,y:3},{x:0,y:-1,z:0})
  const deckHit = world.castRay(deckRay,4,true)
  assert.ok(Math.abs(3-deckHit?.timeOfImpact-memorialPoolDeckHeight)<.001,'mounted physics meets the visible deck height')
  assert.equal(world.castRay(new RAPIER.Ray({x,y:3,z},{x:0,y:-1,z:0}),4,true),null,'deck colliders leave the basin open')
  const cast = (z, distance = .28) => world.castShape({x:ladder.rungs.x-.58,y:body.surface+.06,z},
    {x:0,y:0,z:0,w:1},{x:distance,y:0,z:0},new RAPIER.Ball(.25),.012,1,false)
  assert.equal(cast(ladder.rungs.z),null,'surface swimmer can reach the climb position between ladder rails')
  assert.ok(cast(ladder.rungs.z+.34),'the same stroke stops when directed into a rail')
  const edgeHit = cast(ladder.rungs.z,.44)
  const ladderDeck = world.castRay(new RAPIER.Ray({x:ladder.rungs.x+1,y:3,z:ladder.rungs.z},{x:0,y:-1,z:0}),4,true)
  assert.ok(edgeHit && ladderDeck && edgeHit.collider.handle===ladderDeck.collider.handle,
    'a longer surface stroke stops at the deck and must transition to climbing')
  world.free()
  const water = new RegionalWater()
  assert.equal(water.enterShore(ladder.rungs.x-.58,ladder.rungs.z,Math.PI/2),true)
  assert.equal(water.bodyId,'memorialPool')
  assert.equal(water.exitKind,'ladder')
  assert.equal(water.leave(true,(cx,cz)=>walkable.height(cx,cz)===memorialPoolDeckHeight),null)
  let exit
  for (let i = 0; i < 90 && !exit; i++) exit = water.step(1/60,{forward:0,side:0,vertical:0},Math.PI/2)
  assert.deepEqual(exit,ladder.exit)
  assert.equal(water.mode,null)
})
