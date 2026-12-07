import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'
import {Mesh, PerspectiveCamera, Raycaster, Scene, Vector3} from 'three'

const {outputFiles:[bundle]} = await build({
  stdin: {
    contents: `export * from './src/systems/waterBodies'
      export {RegionalWater} from './src/systems/regionalWater'
      export {RegionalWaterView, waterTerrainGeometry} from './src/world/regionalWaterView'
      export {roadDistance} from './src/world/mapData'`,
    resolveDir: new URL('..',import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const lib = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {waterBodies, waterBottom, waterBodyAt, waterMargin, waterOutline, waterTerrainGeometry, roadDistance} = lib

test('water registry shares a finite waterline, dry banks, and a room-bound pool', () => {
  for (const id of ['northLake','museumPond','colerCreek','commonsPool']) {
    const body = waterBodies[id], shape = body.shape
    const center = shape.kind === 'ribbon' ? shape.points[3] : shape
    assert.ok(waterMargin(body,center.x,center.z)>0)
    assert.equal(waterBodyAt(center.x,center.z,body.room)?.id,id)
    assert.ok(waterBottom(body,center.x,center.z)<body.surface)
    const bank = waterOutline(body)[0]
    assert.ok(Math.abs(waterMargin(body,bank.x,bank.z))<.001)
    if (body.room) assert.equal(waterBodyAt(center.x,center.z),undefined)
  }
  const creek = waterBodies.colerCreek
  for (const point of waterOutline(creek)) {
    assert.ok(roadDistance(point.x,point.z)>2.5,'creek banks clear the road and trail')
  }
})

test('one divided terrain mesh cuts the real lake, museum pond and creek footprints', () => {
  const bodies = [waterBodies.northLake,waterBodies.museumPond,waterBodies.colerCreek]
  const geometry = waterTerrainGeometry(bodies)
  const terrain = new Mesh(geometry)
  terrain.rotation.x=-Math.PI/2
  terrain.position.y=-.09
  terrain.updateMatrixWorld(true)
  const down = new Raycaster(new Vector3(0,3,0),new Vector3(0,-1,0))
  assert.ok(down.intersectObject(terrain).length>0)
  for (const body of bodies) {
    const shape = body.shape, center = shape.kind==='ribbon'?shape.points[3]:shape
    down.ray.origin.set(center.x,3,center.z)
    assert.equal(down.intersectObject(terrain).length,0,body.name)
  }
  geometry.dispose()
})

test('a creek has drawable surface and bed in outdoor views, and a pool uses its indoor context', () => {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const water = new lib.RegionalWater(), view = new lib.RegionalWaterView(scene)
  const creek = waterBodies.colerCreek, pool = waterBodies.commonsPool
  const stream = creek.shape.points[3]
  camera.position.set(stream.x,2,stream.z)
  view.update(camera,water,1,1,0,0,true,true)
  scene.updateMatrixWorld(true)
  const creekGroup = scene.getObjectByName(creek.name+' / water')
  assert.ok(creekGroup?.visible)
  const ray = new Raycaster(camera.position.clone(),new Vector3(0,-1,0))
  for (const mesh of creekGroup.children.slice(0,2)) {
    assert.ok(ray.intersectObject(mesh).length>0,mesh.name)
  }
  camera.position.set(pool.shape.x,2,pool.shape.z)
  view.update(camera,water,2,1,0,0,false,true,{room:'commons'})
  scene.updateMatrixWorld(true)
  const poolGroup = scene.getObjectByName(pool.name+' / water')
  assert.ok(poolGroup?.visible)
  assert.equal(creekGroup.visible,false)
  ray.ray.origin.copy(camera.position)
  const [bed,surface] = poolGroup.children
  assert.ok(ray.intersectObject(bed)[0]?.point.y<-.9)
  assert.ok(Math.abs(ray.intersectObject(surface)[0]?.point.y-pool.surface)<.001)
  view.update(camera,water,3,1,0,0,false,true,{room:'museum'})
  assert.equal(poolGroup.visible,false)
})

test('free swimming dives below the pool surface and keeps the camera within the clipped water column', () => {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const pool = waterBodies.commonsPool, center = pool.shape
  const water = new lib.RegionalWater(), view = new lib.RegionalWaterView(scene)
  assert.equal(water.enterShore(center.x,center.z,0,'commons'),true)
  for (let step = 0; step < 120; step++) water.step(1/60,{forward:0,side:0,vertical:-1},0)
  assert.equal(water.mode,'swim')
  assert.equal(water.submerged,true)
  let clipCalls = 0
  view.camera(camera,water,2,1,0,.2,true,1/60,() => {
    clipCalls++
    return 0
  })
  assert.equal(clipCalls,1)
  assert.equal(camera.position.x,water.pose.x)
  assert.equal(camera.position.z,water.pose.z)
  assert.ok(camera.position.y>=waterBottom(pool,camera.position.x,camera.position.z)+.289)
  assert.ok(camera.position.y<=pool.surface-.18)
  view.update(camera,water,2,1,0,0,false,true,{room:'commons'})
  view.render(camera,() => assert.notEqual(scene.fog,null))
  assert.equal(scene.fog,null)
})
