import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, InstancedMesh, PerspectiveCamera, Scene, SphereGeometry, Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import RAPIER from '@dimforge/rapier3d-compat';

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      export { ReplicaWorld } from './src/world/replicaWorld';
      export { BentonvilleStream } from './src/world/BentonvilleStream';
      export { WorldMotion } from './src/world/worldMotion';
      export { clusterReplicaFoliage, updateReplicaFoliage } from './src/world/replicaFoliage';
      export { batchReplicaScenery } from './src/world/replicaSceneryBatches';
      export { ReplicaSoftwareScenery } from './src/world/replicaSoftwareScenery';
      export { RemasterVehiclePhysics } from './src/entities/remasterVehiclePhysics';
      export { Vehicle } from './src/entities/vehicle';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'shared-libraries',
    setup(build) {
      build.onResolve({ filter: /^(three(?:\/.*)?|@dimforge\/rapier3d-compat)$/ }, ({ path }) => ({
        path: import.meta.resolve(path), external: true,
      }));
    },
  }],
});
const { ReplicaWorld, BentonvilleStream, WorldMotion, RemasterVehiclePhysics, Vehicle, clusterReplicaFoliage, updateReplicaFoliage,
  batchReplicaScenery, ReplicaSoftwareScenery } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function emptyGlb() {
  let json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{}] });
  json = json.padEnd(Math.ceil(json.length / 4) * 4, ' ');
  const bytes = Buffer.alloc(20 + json.length);
  bytes.writeUInt32LE(0x46546c67, 0);
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(json.length, 12);
  bytes.writeUInt32LE(0x4e4f534a, 16);
  bytes.write(json, 20);
  return bytes;
}

function collision(x, wall, road) {
  const vertices = [x, 40, 0, x, 40, 140, x + 110, 40, 0, x + 110, 40, 140];
  const triangles = [0, 1, 2, 2, 1, 3];
  if (road) {
    vertices.push(x + 14, 41, 65, x + 14, 41, 85, x + 38, 41, 65, x + 38, 41, 85);
    triangles.push(4, 5, 6, 6, 5, 7);
  }
  if (wall) {
    const index = vertices.length / 3;
    vertices.push(x + 10, 40, 75, x + 36, 40, 75, x + 10, 44, 75, x + 36, 44, 75);
    triangles.push(index, index + 2, index + 1, index + 2, index + 3, index + 1);
  }
  const bytes = Buffer.alloc(8 + 4 * (vertices.length + triangles.length));
  bytes.writeUInt32LE(vertices.length / 3, 0);
  bytes.writeUInt32LE(triangles.length / 3, 4);
  vertices.forEach((value, i) => bytes.writeFloatLE(value, 8 + 4 * i));
  triangles.forEach((value, i) => bytes.writeUInt32LE(value, 8 + 4 * (vertices.length + i)));
  return bytes;
}

async function fixture(t, stacked=false) {
  const resources = new Map();
  const near = emptyGlb();
  const tiles = [[0, true], [3, false]].map(([i, wall]) => {
    const id = `${i}_0`, x = i * 1024;
    const road=stacked&&i===0;
    const data = Buffer.from(JSON.stringify({ id, roads: [], lanes: [], sidewalks: [], controls: [], doors: [], water: [] }));
    const paths = {};
    const sizes = {};
    const hashes = {};
    for (const [key, bytes] of Object.entries({ near, far: near, collision: collision(x, wall, road), data })) {
      paths[key] = `${id}-${key}`;
      sizes[key] = bytes.byteLength;
      hashes[key] = hash(bytes);
      resources.set('/' + paths[key], bytes);
    }
    return { ...paths, id, i, j: 0, bounds: [x, 40, 0, x + 110, 44, 140], bytes: sizes, sha256: hashes,
      ranges: {terrain:[0,2],...(road?{roads:[2,2]}:{}),...(wall?{buildings:[road?4:2,2]}:{})} };
  });
  resources.set('/manifest.json', Buffer.from(JSON.stringify({
    schema: 'bentonville-stream/1', size: 1024, origin: [0, 0], tiles,
    spawns: [{ id: 'square', kind: 'walk', at: [20, 20], y: 40, yaw: 0 }],
  })));
  const assets = createServer((request, response) => {
    const data = resources.get(request.url);
    if (!data) response.writeHead(404);
    response.end(data);
  });
  await new Promise(resolve => assets.listen(0, '127.0.0.1', resolve));
  t.after(() => assets.close());
  return new URL(`http://127.0.0.1:${assets.address().port}/manifest.json`);
}

test('an artwork-only tile replacement retains the published floor and roof even if the new visual roof differs', async t => {
  const manifest = await fixture(t, true);
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  let publications = 0;
  const preparedY = [];
  let roofY = 48;
  const stream = await BentonvilleStream.open(manifest, {
    root: new Group(), world,
    onCollidersChanged: () => { publications++; world.step(); },
    prepareModel: () => {
      preparedY.push(roofY);
      return {
        points: new Float32Array([14, roofY, 14, 14, roofY, 26, 26, roofY, 14]),
        faces: new Uint32Array([0, 1, 2]),
      };
    },
  });
  t.after(() => { stream.dispose(); world.free(); });
  assert.ok(await stream.update(20, 20, '0_0'));
  const original = stream.tiles.get('0_0');
  const handles = [...original.colliders];
  assert.ok(original.colliders.has('roof-detail'));
  for (const [enabled, height] of [[true, 49], [false, 47]]) {
    const previous = stream.tiles.get('0_0');
    roofY = height;
    stream.setBakedArtwork(enabled);
    assert.ok(await stream.update(20, 20, '0_0'));
    const tile = stream.tiles.get('0_0');
    assert.notEqual(tile.scene, previous.scene);
    assert.deepEqual([...tile.colliders], handles);
    assert.equal(previous.colliders.size, 0);
    assert.ok(handles.every(([, collider]) => collider.isValid()), 'the new scene owns the same native handles');
    assert.ok(Math.abs(stream.groundAt(20, 20, 200) - 40) < .001);
  }
  assert.deepEqual(preparedY, [48, 49, 47]);
  assert.equal(publications, 1, 'the renderer can swap twice without publishing a new physics topology');
});

test('native ground rays match filtered Rapier heights through far and near LOD swaps',async t=>{
  const manifest=await fixture(t,true),city=new ReplicaWorld(new Scene(),true);
  const physics=await RemasterVehiclePhysics.boot({obstacles:[],includeFlatGround:false,
    solidWorld:city.solidWorld,...city.physicsOptions()});
  t.after(()=>{city.dispose();physics.dispose()});
  await city.open(physics,manifest);
  const stream=city.stream,world=physics.queryWorld,points=[[20,70,200],[20,70,40.5],[20,70,39.99],[50,70,200],[150,70,200]];
  const expected=points.map(([x,z,ceiling])=>{
    const hit=world.castRay(new RAPIER.Ray({x,y:ceiling,z},{x:0,y:-1,z:0}),500,false,
      undefined,undefined,undefined,undefined,stream.supportsGround);
    return hit?ceiling-hit.timeOfImpact:undefined;
  });
  assert.deepEqual(expected.map(value=>value===undefined?undefined:Math.round(value)),[41,40,undefined,40,undefined]);
  const filtered=t.mock.method(world,'castRay');
  assert.deepEqual(points.map(args=>stream.groundAt(...args)),expected);
  assert.equal(filtered.mock.callCount(),0);
  await stream.update(20,20,'0_0',{radius:4000,forwardX:1,forwardZ:0,tileLimit:1});
  for(let i=0;i<100&&!stream.tiles.has('3_0');i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(stream.tiles.get('3_0')?.lod,'far');
  const terrain=t.mock.method(stream.tiles.get('0_0').colliders.get('terrain'),'castRay');
  assert.deepEqual(points.map(args=>stream.groundAt(...args)),expected);
  assert.equal(filtered.mock.callCount(),0,'render-only LODs do not affect the choice of ground ray');
  assert.equal(terrain.mock.callCount(),points.length);
  assert.deepEqual(points.map(args=>stream.groundAt(...args)),expected);
  assert.equal(terrain.mock.callCount(),points.length,'unchanged inputs reuse cached native results');
  assert.equal(stream.groundAt(20,70,39.991),undefined);
  assert.equal(terrain.mock.callCount(),points.length+1,'a nearby ceiling with the same cache slot still needs a ray');
  assert.equal(stream.groundAt(3092,20,200),undefined);

  await stream.update(20,20,'3_0');
  assert.equal(stream.tiles.get('3_0')?.lod,'near');
  assert.equal(stream.tiles.get('0_0')?.lod,'near');
  const previous=filtered.mock.callCount();
  assert.deepEqual(points.map(args=>stream.groundAt(...args)),expected);
  assert.equal(filtered.mock.callCount()-previous,points.length);
  assert.deepEqual(points.map(args=>stream.groundAt(...args)),expected);
  assert.equal(filtered.mock.callCount()-previous,points.length,'unchanged inputs reuse cached native results');
  assert.equal(stream.groundAt(20,70,39.991),undefined);
  assert.equal(filtered.mock.callCount()-previous,points.length+1,'a nearby ceiling with the same cache slot still needs a ray');
  assert.equal(stream.groundAt(3092,20,200),40,'LOD promotion invalidates cached missing ground');

  await stream.update(3092,20,'3_0');
  assert.equal(stream.tiles.has('0_0'),false);
  const afterEviction=filtered.mock.callCount();
  assert.equal(stream.groundAt(20,70,200),undefined,'ground rays never use the evicted owner');
  assert.equal(stream.groundAt(3092,20,200),40);
  assert.equal(filtered.mock.callCount(),afterEviction);
});

test('empty road probe cells skip the road cast without losing road hits at cell edges', async t => {
  const manifest = await fixture(t, true);
  const city = new ReplicaWorld(new Scene(), true);
  const physics = await RemasterVehiclePhysics.boot({obstacles:[], includeFlatGround:false,
    solidWorld:city.solidWorld, ...city.physicsOptions()});
  t.after(() => { city.dispose(); physics.dispose(); });
  await city.open(physics, manifest);
  const {stream} = city;
  const roads = stream.tiles.get('0_0').colliders.get('roads');
  const direct = t.mock.method(roads, 'castRay');
  assert.equal(stream.groundAt(50, 70, 60), 40);
  assert.equal(direct.mock.callCount(), 0);
  for (const [x, z, ceiling] of [[14.001, 67, 60], [15.999, 72, 60], [16.001, 72, 60],
      [37.999, 80, 60], [38.001, 80, 60], [24, 67, 40.5]]) {
    const hit = physics.queryWorld.castRay(new RAPIER.Ray({x,y:ceiling,z},{x:0,y:-1,z:0}),500,false,
      undefined,undefined,undefined,undefined,stream.supportsGround);
    assert.equal(stream.groundAt(x, z, ceiling), hit && ceiling - hit.timeOfImpact);
  }
  assert.equal(direct.mock.callCount(), 6);
});

test('streamed collision supports walkers and vehicle wheels, then leaves no stale walls after eviction', async t => {
  const manifest = await fixture(t);
  const world = new ReplicaWorld(new Scene());
  world.addGroundPatch({ minX: 5000, maxX: 5250, minZ: 20, maxZ: 200 }, 52);
  const physics = await RemasterVehiclePhysics.boot({
    obstacles: [], includeFlatGround: false, solidWorld: world.solidWorld, ...world.physicsOptions(),
  });
  t.after(() => { world.dispose(); physics.dispose(); });
  const motion = new WorldMotion(physics.queryWorld);
  const spawn = await world.open(physics, manifest);
  assert.ok(Math.abs(spawn.y - 40) < .001);
  assert.equal(world.groundAt(20, 20, 39.9), undefined);
  assert.equal(world.containsArchive(900, 20), false, 'a partial tile is not a full square of walkable land');
  assert.equal(world.collisionReady(3092, 20), false);
  assert.ok(motion.cameraFraction(20, 41, 60, 20, 41, 100) < .4);
  assert.ok(motion.moveActor(20, 40, 60, 20, 40, 100).z < 75);
  assert.equal(world.containsArchive(5100, 50), false);
  assert.equal(world.groundAt(5100, 50), 52);
  assert.equal(motion.canStand(5100, 52, 50), true);

  const car = new Vehicle(1).place('GT', 20, 20, 0);
  assert.equal(physics.mount(car), true);
  let maximumSpeed = 0, contacted = false;
  for (let step = 0; step < 420; step++) {
    const impact = physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    maximumSpeed = Math.max(maximumSpeed, car.speed);
    contacted ||= impact.wall > 0;
    assert.ok(car.z < 75, `the vehicle may never travel through the streamed wall (step ${step}, x ${car.x}, z ${car.z}, height ${car.bodyHeight}, speed ${car.speed})`);
  }
  assert.ok(maximumSpeed > 20, 'the vehicle was driven at speed into the wall');
  assert.ok(contacted, 'the solver reports a collision response');
  assert.equal(await world.warm(3092, 20), true);
  assert.equal(world.collisionReady(20, 20), false);
  assert.equal(motion.cameraFraction(20, 41, 60, 20, 41, 100), 1);
  assert.ok(Math.abs(world.groundAt(3092, 20) - 40) < .001);
  physics.place(3092, 20, 0);
  for (let step = 0; step < 380; step++) physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  assert.ok(car.z > 75 && car.z < 140, 'the second tile has usable ground, no retained wall, and a bounded edge');
  physics.detach();
  assert.equal(await world.warm(5100, 50), true);
  car.place('GT', 5100, 50, 0);
  car.bodyHeight = 52;
  assert.equal(physics.mount(car), true);
  physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  physics.detach();
  car.x = 5210; car.z = 140; car.bodyHeight = 52;
  assert.equal(physics.mount(car), true, 'landing restores the chassis on the previously detached apron');
  for (let step = 0; step < 12; step++) physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  assert.ok(car.z > 140);
});

test('walking and camera sweeps use the parked plane wings without filling empty space around the tail', async t => {
  const physics = await RemasterVehiclePhysics.boot({ obstacles: [] });
  t.after(() => physics.dispose());
  const motion = new WorldMotion(physics.queryWorld);
  const plane = new Vehicle(2).place('Plane', 0, 0, 0);
  assert.ok(motion.cameraFraction(4.5, .97, 3, 4.5, .97, -3, [plane]) < .45);
  assert.ok(motion.moveActor(4.5, 0, 3, 4.5, 0, -3, [plane]).z > 1);
  assert.equal(motion.cameraFraction(4.5, .97, -1, 4.5, .97, -5, [plane]), 1);
});

test('forest cells preserve tree instances and switch away from distant detailed geometry', () => {
  const scene = new Group();
  const forest = new InstancedMesh(new SphereGeometry(1, 16, 12), new MeshStandardMaterial(), 3);
  forest.name = 'Forest_Red_maple';
  forest.setMatrixAt(0, new Matrix4().makeTranslation(9, 40, 15));
  forest.setMatrixAt(1, new Matrix4().makeTranslation(11, 40, 13));
  forest.setMatrixAt(2, new Matrix4().makeTranslation(240, 46, 10));
  scene.add(forest);
  const species = clusterReplicaFoliage(scene);
  assert.equal(species.length, 1);
  const [{cells, mid}] = species;
  assert.equal(forest.parent, null);
  assert.equal(cells.length, 2);
  assert.equal(cells.reduce((total, cell) => total + cell.near.count, 0), 3);
  const [roadside, distant] = cells;
  const nearMatrix = new Matrix4(), midMatrix = new Matrix4();
  distant.near.getMatrixAt(0, nearMatrix);
  updateReplicaFoliage(species, 10, 41, 14, 0);
  mid.getMatrixAt(0, midMatrix);
  assert.deepEqual(nearMatrix.toArray(), midMatrix.toArray());
  assert.ok(mid.geometry.getAttribute('position').count / 3 < distant.near.geometry.index.count / 3);
  assert.equal(roadside.near.visible, true);
  assert.equal(mid.count, 1);
  updateReplicaFoliage(species, 240, 46, 10, 0);
  assert.equal(mid.count, 2);
  assert.equal(distant.near.visible, true);
});

test('opaque scenery batches preserve the source PBR properties and leave editable parking meshes alone', () => {
  const scene = new Group();
  const authored = new Group();
  scene.add(authored);
  authored.position.set(10, 15, 20);
  const geometry = new BoxGeometry();
  const paint = [0xde2f10, 0x3a9fcb, 0x1a544f];
  for (const [i, color] of paint.entries()) {
    const material = new MeshStandardMaterial({ color, roughness: .28 * i, metalness: .2 * i,
      emissive: color, emissiveIntensity: i });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(i * 4, 0, 0);
    authored.add(mesh);
  }
  const parking = new Mesh(geometry, new MeshStandardMaterial());
  parking.userData.group = 'streetscape';
  const textured = new Mesh(geometry, new MeshStandardMaterial({ map: new Texture() }));
  authored.add(parking, textured);
  batchReplicaScenery(scene);
  assert.deepEqual(authored.children, [parking, textured]);
  const batch = scene.children.find(node => node instanceof Mesh);
  assert.ok(batch);
  const batchPositions = batch.geometry.getAttribute('position');
  const batchFinish = batch.geometry.getAttribute('replicaSurfaceFinish');
  const batchEmission = batch.geometry.getAttribute('replicaSurfaceEmission');
  const authorVertexCount = geometry.getAttribute('position').count;
  assert.equal(batchPositions.count, authorVertexCount * 3);
  assert.equal(batchPositions.getX(authorVertexCount) - batchPositions.getX(0), 4);
  assert.ok(Math.abs(batchFinish.getX(authorVertexCount) - .28) < 1e-6);
  assert.ok(Math.abs(batchFinish.getY(authorVertexCount) - .2) < 1e-6);
  assert.ok(batchEmission.getZ(authorVertexCount) > 0);
});

test('software scenery compacts distant indices without changing close geometry or continuous terrain', () => {
  const scene = new Group();
  const block = new BoxGeometry(2, 2, 2, 8, 8, 8);
  const terrain = new Mesh(new BoxGeometry(500, .5, 500, 8, 8, 8), new MeshStandardMaterial());
  terrain.userData.group = 'terrain';
  const mesh = new Mesh(mergeGeometries([block.clone().translate(4, 40, -15), block.clone().translate(350, 40, -15),
    block.clone().translate(4, 40, 30)]), new MeshStandardMaterial());
  const originalPositions = mesh.geometry.getAttribute('position');
  scene.add(mesh, terrain);
  const camera = new PerspectiveCamera(45, 1, .07, 1000);
  camera.position.set(4, 41, 0);
  camera.lookAt(4, 41, -15);
  const renderer = new ReplicaSoftwareScenery();
  renderer.prepare(scene);
  renderer.update(camera, [scene], 180);
  assert.equal(mesh.geometry.drawRange.count, block.index.count, 'only the in-view close block is submitted');
  assert.equal(mesh.geometry.getAttribute('position'), originalPositions, 'near positions and triangles remain exact');
  assert.equal(terrain.geometry.drawRange.count, Infinity);
  camera.lookAt(90,41,0);
  renderer.update(camera,[scene],180,true);
  assert.equal(mesh.geometry.drawRange.count,0);
  assert.equal(mesh.visible,false);
  camera.position.x = 350;
  camera.lookAt(350, 41, -15);
  renderer.update(camera, [scene], 180);
  assert.equal(mesh.geometry.drawRange.count, block.index.count);
  assert.equal(mesh.visible,true);
  assert.ok(mesh.geometry.index.getX(0) >= block.getAttribute('position').count, 'the other exact block enters the draw range');
});

test('Auto Low culls off-camera landmark cells and restores the complete landmark for higher tiers',()=>{
  const scene=new Group();
  const block=new BoxGeometry(2,2,2,8,8,8);
  const landmark=new Mesh(mergeGeometries([block.clone().translate(0,40,-90),block.clone().translate(0,40,90)]),
    new MeshStandardMaterial());
  landmark.userData.group='landmarks';
  scene.add(landmark);
  const camera=new PerspectiveCamera(45,1,.07,1000);
  camera.position.set(0,41,0);
  camera.lookAt(0,41,-90);
  const renderer=new ReplicaSoftwareScenery(),tiles=[scene];
  renderer.prepare(scene);
  renderer.update(camera,tiles,180,true);
  // Only the far face of this cube lies beyond the camera travel guard.
  // Check both the retained face set and the tile's original vertex IDs.
  function checkBlock(offset, away) {
    const expected=Array.from(block.index.array)
      .filter(i=>block.attributes.normal.getZ(i)!==away).map(i=>i+offset);
    const actual=Array.from(landmark.geometry.index.array.slice(0,landmark.geometry.drawRange.count));
    assert.deepEqual(actual.sort((a,b)=>a-b),expected.sort((a,b)=>a-b));
  }
  checkBlock(0,-1);
  const version=landmark.geometry.index.version;
  camera.position.z=-.5;
  renderer.update(camera,tiles,180,true);
  assert.equal(landmark.geometry.index.version,version);
  camera.lookAt(0,41,90);
  renderer.update(camera,tiles,180,true);
  checkBlock(block.getAttribute('position').count,1);
  renderer.update(camera,tiles,180,false);
  assert.equal(landmark.geometry.drawRange.count,2*block.index.count);
});

test('Auto Low skips fully offscreen triangles inside a shared building cell',()=>{
  const scene=new Group();
  const block=new BoxGeometry(2,2,2,8,8,8);
  const mesh=new Mesh(mergeGeometries([
    block.clone().translate(8,40,-31),block.clone().translate(33,40,-31),block.clone().translate(8,40,-84),
  ]),new MeshStandardMaterial());
  scene.add(mesh);
  const camera=new PerspectiveCamera(35,1,.07,1000);
  camera.position.set(8,41,0);camera.lookAt(8,41,-84);
  const renderer=new ReplicaSoftwareScenery(),tiles=[scene];
  renderer.prepare(scene);
  renderer.update(camera,tiles,180,true);
  assert.equal(mesh.geometry.drawRange.count,2*block.index.count);
  for(let i=0;i<mesh.geometry.drawRange.count;i++){
    const vertex=mesh.geometry.index.getX(i);
    assert.ok(mesh.geometry.attributes.position.getX(vertex)<10,'the in-frame geometry stays intact');
  }
  renderer.update(camera,tiles,180,false);
  assert.equal(mesh.geometry.drawRange.count,3*block.index.count,'richer presets retain their original cell contents');
});

test('rich aerial views keep visible roof cells beyond the street scenery radius',()=>{
  const scene=new Group();
  const block=new BoxGeometry(2,2,2,8,8,8);
  const roofs=new Mesh(mergeGeometries([block.clone().translate(0,40,-100),block.clone().translate(0,40,-215),
    block.clone().translate(300,40,-215)]),new MeshStandardMaterial());
  scene.add(roofs);
  const camera=new PerspectiveCamera(45,1,.58,1500);
  camera.position.set(0,125,0);
  camera.lookAt(0,40,-215);
  const renderer=new ReplicaSoftwareScenery(),tiles=[scene];
  renderer.prepare(scene);
  renderer.update(camera,tiles,180,true);
  assert.equal(roofs.geometry.drawRange.count,block.index.count);
  renderer.update(camera,tiles,180,false,true);
  assert.equal(roofs.geometry.drawRange.count,2*block.index.count,'keep both visible blocks and still cull the offscreen block');
  renderer.update(camera,tiles,180,true);
  assert.equal(roofs.geometry.drawRange.count,block.index.count,'returning to Auto Low restores its range');
});

test('an aerial look loads a remote GLB without its navigation or collision',async t=>{
  const manifest=await fixture(t);
  const city=new ReplicaWorld(new Scene(),true);
  const physics=await RemasterVehiclePhysics.boot({
    obstacles:[],includeFlatGround:false,solidWorld:city.solidWorld,...city.physicsOptions(),
  });
  t.after(()=>{city.dispose();physics.dispose()});
  await city.open(physics,manifest);
  assert.equal(city.stream.tiles.has('3_0'),false);
  assert.ok(await city.stream.update(20,20,'0_0',{radius:4000,forwardX:1,forwardZ:0,tileLimit:1}));
  for(let i=0;i<100&&!city.stream.tiles.has('3_0');i++)await new Promise(resolve=>setTimeout(resolve,10));
  const far=city.stream.tiles.get('3_0');
  assert.equal(far?.lod,'far');
  assert.equal(far?.data,undefined);
  assert.equal(far?.colliders.size,0);
  assert.equal(city.collisionReady(3090,20),false);
  assert.equal(city.groundAt(3090,20),undefined);
  assert.ok(await city.warm(3090,20));
  assert.equal(city.stream.tiles.get('3_0').lod,'near');
  assert.ok(city.collisionReady(3090,20));
});

test('door prompts preserve distance, direction, height and tie order across grid and tile boundaries', () => {
  const stream = Object.create(BentonvilleStream.prototype);
  const door = (x, y, z, nx = 1) => ({point: [x, y, z], normal: [nx, 0]});
  const filler = Array.from({length: 30}, (_, i) => door(300 + i, 0, 100));
  const first = door(-17, 0, 15), second = door(-17, 0, 17);
  const tile = {data: {doors: [...filler, door(-15.5, 0, 16, -1), door(-16, 3, 16), first, second]}};
  stream.live = new Map([['town', tile]]);
  assert.equal(stream.nearbyDoor([-15, 0, 16], 2.65), first);
  assert.equal(stream.nearbyDoor([-15, 0, 17], 2), undefined);
  assert.equal(stream.nearbyDoor([-15, 0, 17], 2.01), second);
  assert.equal(stream.nearbyDoor([-8, 0, 17], 10), second);
  const next = door(-15.2, 0, 16);
  stream.live.set('neighbor', {data: {doors: [...filler, next]}});
  assert.equal(stream.nearbyDoor([-15, 0, 16]), next);
  stream.live.delete('neighbor');
  tile.data.doors = [...filler, second];
  assert.equal(stream.nearbyDoor([-15, 0, 16]), second);
});
