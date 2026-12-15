// Runtime half of the glb vehicles (src/vehicles): level-of-detail slots,
// lamp state, asset baking against the shipped models, shader patch points,
// the instanced draw path and the Vehicle.draw seam.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {build} from 'esbuild';

const root = new URL('..', import.meta.url);
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/vehicles/assign';
    export * from './src/vehicles/lamps';
    export * from './src/vehicles/assets';
    export {parkedModelGeometry} from './src/vehicles/parked';
    export {registerDetailedParkedShell,ReplicaParkedArtwork,setParkedVehicleBody,setParkedArtTier} from './src/world/replicaParkedArtwork';
    export {createCarMaterial} from './src/vehicles/paint';
    export {VehicleBodies} from './src/vehicles/index';
    export {Models} from './src/entities/models';
    export {Vehicle} from './src/entities/vehicle';
    export {bodyStyles} from './src/entities/vehicleShells';
    export {realismBudget} from './src/core/graphics';
    export * as THREE from 'three';`,
  resolveDir: root.pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const V = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));
const {LodAssigner, Lamp, lampMask, steerFromYawRate, parseKind, parseWheel, faceGlassOutward, bodyKinds, modelKinds, chassisOf, pickupFor, bikePadFor, createCarMaterial,
  VehicleBodies, Models, Vehicle, bodyStyles, realismBudget, THREE} = V;

const manifest = JSON.parse(readFileSync(new URL('public/vehicles/manifest.json', root), 'utf8'));
const asBuffer = file => {
  const b = readFileSync(new URL('public/vehicles/' + file, root));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

test('authored stationary cars merge panel fittings and all wheels into one grounded LOD', async () => {
  const entry = manifest.kinds.Courier;
  const [car, wheels] = await Promise.all([
    parseKind(asBuffer(entry.file), 'Courier', entry, bodyStyles.Courier.belt),
    parseWheel(asBuffer(manifest.wheel.file)),
  ]);
  const parts = [car.lod0.body, car.lod0.glass, car.lod1.body, wheels.lod0, wheels.lod1];
  const parked = V.parkedModelGeometry(car, wheels.lod1);
  const close = V.parkedModelGeometry(car, wheels.lod1, 0);
  try {
    assert.equal(parked.getIndex().count, car.lod1.body.getIndex().count + 4 * wheels.lod1.getIndex().count);
    assert.equal(parked.boundingBox.min.y, 0, 'all the tread rests on the support');
    assert.equal(parked.getAttribute('surfaceFinish').count, parked.getAttribute('position').count);
    const styles = new Set(parked.getAttribute('surfaceStyle').array);
    for (const id of [0, 1, 2, 3, 5, 6, 9, 10, 11, 13]) assert.ok(styles.has(id), `missing stationary fitting ${id}`);
    assert.equal(close.index.count, car.lod0.body.index.count + car.lod0.glass.index.count + 4 * wheels.lod1.index.count);
    assert.equal(close.boundingBox.min.y, 0);
    assert.ok(close.index.count/3<21_000,'the close body keeps the shared economical wheels');
    const glass=close.attributes.surfaceStyle.array.filter(id=>id===1);
    const authoredGlazing=car.lod0.glass.attributes.carStyle;
    let authoredGlassVertices=0;
    for(let i=0;i<authoredGlazing.count;i++)authoredGlassVertices+=Math.round(authoredGlazing.getX(i)*255)===V.Style.glass;
    assert.ok(authoredGlassVertices>0);
    assert.equal(glass.length,authoredGlassVertices,'curved, separately authored glass survives the merge');
  } finally {
    parked.dispose();
    close.dispose();
    for (const part of parts) part.dispose();
  }
});

test('rich curb detail is lazy and only the nearest individual parked car uses it',()=>{
  const car=(id,x)=>({id,x,y:0,z:0,yaw:0,color:0x797067});
  const parking=new V.ReplicaParkedArtwork([car(0,-7),car(3,8),car(6,9)]);
  const authored=new THREE.BoxGeometry(2,1,4),close=new THREE.BoxGeometry(2,1,4,2,2,2);
  let closeBuilds=0;
  let unregister=V.registerDetailedParkedShell('Courier',()=>authored,()=>{closeBuilds++;return close;});
  const meshes=parking.root.children.filter(node=>node.isInstancedMesh);
  try {
    parking.update(new Map(),true);
    parking.view(0,1.6,0);
    assert.equal(closeBuilds,0,'the same street view on Low never builds the richer hull');
    V.setParkedArtTier(2);
    parking.view(0,25,0);
    assert.equal(closeBuilds,0,'an aerial shot never builds the richer hull');
    parking.view(0,1.6,0);
    assert.equal(closeBuilds,1);
    const closest=parking.root.getObjectByName('Closest curbside car');
    assert.equal(closest.geometry,close);
    assert.equal(closest.count,1);
    assert.equal(meshes.reduce((total,mesh)=>total+mesh.count,0),2,'the other two cars stay in the original batches');
    const matrix=new THREE.Matrix4();
    closest.getMatrixAt(0,matrix);
    assert.equal(matrix.elements[12],-7);
    const camera=new THREE.PerspectiveCamera(55,16/9,.07,2400);
    camera.position.set(0,1.6,0);
    camera.lookAt(12,1.6,0);
    camera.updateMatrixWorld();
    const frustum=new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    parking.view(0,1.6,0,frustum);
    closest.getMatrixAt(0,matrix);
    assert.equal(matrix.elements[12],8,'the rich model follows foreground cars through a camera cut');
    parking.view(0,1.6,0);
    closest.getMatrixAt(0,matrix);
    assert.equal(matrix.elements[12],-7);
    parking.update(new Map([[0,true]]),true);
    assert.equal(closest.count,0,'taking the close car removes the replacement and its original instance');
    parking.view(0,1.6,0);
    closest.getMatrixAt(0,matrix);
    assert.equal(matrix.elements[12],8);
    assert.equal(closeBuilds,1,'model data is shared when the closest vehicle changes');
    unregister();
    const refreshedClose=new THREE.BoxGeometry(2,1,4,2,2,2);
    unregister=V.registerDetailedParkedShell('Courier',()=>new THREE.BoxGeometry(2,1,4),()=>refreshedClose);
    parking.view(0,1.6,0);
    assert.equal(closest.geometry,refreshedClose,'retaining a selected car rebinds a restarted asset loader');
    V.setParkedArtTier(0);
    parking.view(0,1.6,0);
    assert.equal(closest.count,0);
    assert.equal(meshes.reduce((total,mesh)=>total+mesh.count,0),2,'still parked cars return to ordinary batches');
  } finally {
    V.setParkedArtTier(0);
    parking.dispose();
    unregister();
  }
});

test('curb batches prepare authored geometry only nearby, keep one instance draw and retain distant fallback', () => {
  const actor = {id: 0, x: 18, y: 0, z: 0, yaw: 0, color: 0x797067};
  const parking = new V.ReplicaParkedArtwork([actor]);
  const authored = new THREE.BoxGeometry(2, 1, 4);
  let built = 0;
  const unregister = V.registerDetailedParkedShell('Courier', () => { built++; return authored; });
  try {
    parking.update(new Map(), true);
    const mesh = parking.root.children[0];
    parking.view(0, 45, 0);
    assert.equal(built, 0, 'aerial views do not initialize the curb model');
    assert.equal(mesh.count, 1);
    parking.view(6, 1.6, 0);
    assert.equal(mesh.geometry, authored);
    assert.equal(built, 1);
    assert.equal(mesh.count, 1);
    parking.view(-70, 1.6, 0);
    assert.notEqual(mesh.geometry, authored);
    parking.view(6, 1.6, 0);
    assert.equal(mesh.geometry, authored);
    assert.equal(built, 1);
  } finally {
    parking.dispose();
    unregister();
  }
});

test('the replica upgrades a middle curb batch and shades cabin parallax without adding draw passes',()=>{
  const actor={id:0,x:50,y:0,z:0,yaw:0,color:0x797067};
  const parking=new V.ReplicaParkedArtwork([actor]);
  const authored=new THREE.BoxGeometry(2,1,4);
  let built=0;
  const unregister=V.registerDetailedParkedShell('Courier',()=>{built++;return authored;});
  const shader=()=>({uniforms:{},vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader});
  const standard=createCarMaterial('body');
  const replica=createCarMaterial('body',undefined,true);
  try {
    parking.update(new Map(),true);
    parking.view(0,1.6,0);
    assert.equal(built,0,'the same middle curb on Low renders its compact body');
    V.setParkedArtTier(2);
    parking.view(0,1.6,0);
    const meshes=parking.root.children.filter(node=>node.isInstancedMesh);
    assert.equal(meshes.length,1,'authored curb geometry replaces the existing instance draw');
    assert.equal(meshes[0].geometry,authored);
    const parkedShader=shader(),streetShader=shader(),legacyShader=shader();
    meshes[0].material.onBeforeCompile(parkedShader);
    replica.onBeforeCompile(streetShader);
    standard.onBeforeCompile(legacyShader);
    for(const material of [parkedShader,streetShader]){
      assert.match(material.vertexShader,/vCabinEye = vec3\(dot\(cabinOrigin,cabinAxisX\)/);
      assert.match(material.fragmentShader,/cabinBoxHit\(pane,inverseRay/);
    }
    assert.doesNotMatch(legacyShader.fragmentShader,/cabinThroughGlass/);
  } finally {
    V.setParkedArtTier(0);
    parking.dispose();
    unregister();
    standard.dispose(); replica.dispose();
  }
});

test('level of detail: nearest cars win, newcomers take free slots, the driven car ranks first', () => {
  const a = new LodAssigner();
  a.setCaps({lod0: 1, lod0Range: 18, lod1: 2, lod1Range: 70});
  a.begin();
  assert.equal(a.request(1, 30), 1);
  assert.equal(a.request(2, 10), 0);
  assert.equal(a.request(3, 50), 1);
  assert.equal(a.request(4, 40), -1, 'no slot left');
  assert.equal(a.request(5, 80), -1, 'out of range');
  assert.equal(a.request(2, 10), -1, 'a second claim in one frame is refused');
  a.finish();
  assert.deepEqual([1, 2, 3, 4, 5].map(id => a.held(id)), [1, 0, -1, 1, -1]);
  // Next frame: car 4 (40 m) took car 3's slot; the driven car outranks a nearer car.
  a.begin();
  assert.equal(a.request(3, 50), -1);
  assert.equal(a.request(4, 40), 1);
  assert.equal(a.request(7, 16, 0), -1, 'lod0 still reserved for car 2 this frame');
  assert.equal(a.request(2, 10), 0);
  a.finish();
  assert.equal(a.held(7), 0);
  assert.equal(a.held(2), 1);
});

test('level of detail: hysteresis keeps a held car until a rival is clearly nearer', () => {
  const a = new LodAssigner();
  a.setCaps({lod0: 1, lod0Range: 18, lod1: 4, lod1Range: 70});
  a.begin(); a.request(1, 10); a.finish();
  a.begin(); assert.equal(a.request(1, 10), 0); a.request(2, 9.5); a.finish();
  assert.equal(a.held(1), 0, '5% nearer is not enough');
  a.begin(); a.request(1, 10); a.request(2, 8); a.finish();
  assert.equal(a.held(2), 0);
  assert.equal(a.held(1), 1);
  // Range slack: held at 19 m (past 18 m) but not at 21 m.
  a.begin(); a.request(2, 19); a.finish();
  assert.equal(a.held(2), 0);
  a.begin(); assert.equal(a.request(2, 21), 1); a.finish();
  a.begin(); assert.equal(a.request(9, 5, 1, false), -1, 'not ready: recorded, not drawn'); a.finish();
  assert.equal(a.held(9), 0);
});

test('lamp mask: headlights at night, brake, reverse, indicators, hazards and beacons', () => {
  const base = {night: 0, braking: false, reverse: false, steer: 0, speed: 8, time: 0, id: 0, patrol: false,
    traffic: false, doorOpen: false, wrecked: false};
  const has = (mask, bit) => (mask & bit) !== 0;
  assert.ok(has(lampMask(base), Lamp.drl));
  assert.ok(!has(lampMask(base), Lamp.head));
  assert.ok(has(lampMask({...base, night: .8}), Lamp.head) && has(lampMask({...base, night: .8}), Lamp.tail));
  assert.ok(has(lampMask({...base, braking: true}), Lamp.brake));
  assert.ok(has(lampMask({...base, traffic: true, speed: 0}), Lamp.brake), 'traffic holds the brake when stopped');
  assert.ok(has(lampMask({...base, reverse: true}), Lamp.reverse));
  const blinkOn = {...base, time: .1};
  assert.ok(has(lampMask({...blinkOn, steer: .3}), Lamp.indicatorLeft));
  assert.ok(has(lampMask({...blinkOn, steer: -.3}), Lamp.indicatorRight));
  assert.ok(!has(lampMask({...blinkOn, steer: .3, speed: 15}), Lamp.indicatorLeft), 'no indicator on a fast curve');
  assert.ok(!has(lampMask({...base, time: .45, steer: .3}), Lamp.indicatorLeft), 'blink off phase');
  const hazards = lampMask({...blinkOn, doorOpen: true});
  assert.ok(has(hazards, Lamp.indicatorLeft) && has(hazards, Lamp.indicatorRight));
  let red = 0, blue = 0, both = 0;
  for (let i = 0; i < 600; i++) {
    const m = lampMask({...base, patrol: true, time: i / 600});
    red += has(m, Lamp.beaconRed); blue += has(m, Lamp.beaconBlue); both += has(m, Lamp.beaconRed) && has(m, Lamp.beaconBlue);
  }
  assert.ok(red > 60 && blue > 60 && both === 0, 'red and blue alternate');
  assert.ok(steerFromYawRate(.5, 5, 2.66) > .2 && steerFromYawRate(-.5, 5, 2.66) < -.2);
  assert.equal(steerFromYawRate(1, 0, 2.66), 0);
  assert.ok(Math.abs(steerFromYawRate(10, 5, 2.66)) <= .6);
});

test('assets bake into float geometry placed like the manifest says', async () => {
  for (const kind of bodyKinds) {
    const entry = manifest.kinds[kind];
    const g = await parseKind(asBuffer(entry.file), kind, entry, bodyStyles[kind].belt);
    for (const geometry of [g.lod0.body, g.lod0.glass, g.lod1.body]) {
      assert.equal(geometry.getAttribute('position').array.constructor, Float32Array);
      assert.equal(geometry.getAttribute('carStyle').itemSize, 4);
      assert.equal(geometry.getAttribute('color'), undefined);
    }
    g.lod0.body.computeBoundingBox();
    const box = g.lod0.body.boundingBox;
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(box.min.getComponent(i) - entry.bounds.min[i]) < .03, `${kind} min ${i}`);
      assert.ok(Math.abs(box.max.getComponent(i) - entry.bounds.max[i]) < .03, `${kind} max ${i}`);
    }
    assert.equal(g.lod1.body.getIndex().count / 3, entry.lods[1].tris, `${kind} LOD1 body + glass merged`);
    assert.equal((g.lod0.body.getIndex().count + g.lod0.glass.getIndex().count) / 3, entry.lods[0].tris);
    const style = g.lod1.body.getAttribute('carStyle');
    const ids = new Set(); for (let i = 0; i < style.count; i++) ids.add(Math.round(style.getX(i) * 255));
    assert.ok(ids.has(0) && ids.has(5), `${kind} LOD1 holds paint and glass`);
    assert.ok(g.decal.halfWidth > bodyStyles[kind].width * .4 && g.decal.halfWidth < bodyStyles[kind].width * .52, `${kind} decal width`);
    assert.ok(Math.abs(g.decal.roof - bodyStyles[kind].roof) < .12, `${kind} roof ${g.decal.roof}`);
    // Driver door, its glass and the steering wheel all on +x (the game's driver side).
    const side = (geometry, pick) => {
      const p = geometry.getAttribute('position'), c = geometry.getAttribute('carStyle');
      let sum = 0, n = 0;
      for (let i = 0; i < p.count; i++) if (pick(c, i, p)) { sum += Math.sign(p.getX(i)); n++; }
      return n ? sum / n : NaN;
    };
    const door = (c, i) => c.getY(i) > .5;
    assert.equal(side(g.lod0.body, door), 1, `${kind} LOD0 door on +x`);
    assert.equal(side(g.lod0.glass, door), 1, `${kind} LOD0 door glass on +x`);
    assert.equal(side(g.lod1.body, door), 1, `${kind} LOD1 door on +x`);
    const wheel = (c, i, p) => Math.round(c.getX(i) * 255) === 13 && c.getY(i) <= .5 && Math.abs(p.getX(i)) > .2
      && Math.abs(p.getX(i)) < .65 && p.getY(i) > .75 && p.getZ(i) > -.2 && p.getZ(i) < .35;
    assert.ok(side(g.lod0.body, wheel) > .2, `${kind} steering wheel stays on +x`);
    assert.equal(g.door.hingeX, -entry.door.hinge[0]);
    // The shipped panes face the cabin; parsing turns them outward, so a second pass flips none.
    assert.equal(faceGlassOutward(g.lod0.glass), 0, `${kind} LOD0 glass faces out`);
    assert.equal(faceGlassOutward(g.lod1.body), 0, `${kind} LOD1 glass faces out`);
  }
  const w = await parseWheel(asBuffer(manifest.wheel.file));
  w.lod0.computeBoundingBox();
  assert.ok(Math.abs(w.lod0.boundingBox.max.y - .36) < .01 && Math.abs(w.lod0.boundingBox.min.y + .36) < .01, 'wheel centred, radius .36');
  assert.equal(w.lod0.getIndex().count / 3, manifest.wheel.tris[0].wheel + manifest.wheel.tris[0].caliper);
});

test('materials patch every chunk they need and keep distinct program keys', () => {
  const keys = new Set();
  for (const kind of ['body', 'glass', 'wheel']) {
    const material = createCarMaterial(kind);
    const shader = {vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      uniforms: {}, defines: {}};
    material.onBeforeCompile(shader, {});
    assert.match(shader.vertexShader, /attribute vec4 carStyle/);
    assert.match(shader.fragmentShader, /roughnessFactor = carRough/);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= carEmit/);
    assert.match(shader.fragmentShader, /ambientOcclusion = mix\(1\.0, carAO/);
    if (kind === 'glass') assert.match(shader.fragmentShader, /totalDiffuse \* diffuseColor\.a/);
    assert.ok(material.defines.CAR_SURFACE !== undefined);
    keys.add(material.customProgramCacheKey());
  }
  assert.equal(keys.size, 3);
});

test('replica moving glazing reflects the current software sky and keeps the hardware shader independent',()=>{
  const horizon=new THREE.Color('#799abe'),zenith=new THREE.Color('#547fab'),ground=new THREE.Color('#465434');
  const sun=new THREE.Vector3(.3,.8,.4);
  let night=0;
  const material=createCarMaterial('glass',{horizon:()=>horizon,zenith:()=>zenith,ground,sun,night:()=>night});
  const shader={vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader,
    uniforms:{},defines:{}};
  material.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/carReflected = inverseTransformDirection\(reflect/);
  assert.match(shader.fragmentShader,/reflectedLight\.indirectSpecular \+= reflectedLocal/);
  assert.match(shader.fragmentShader,/dot\(carReflected, carSkySun\)/);
  assert.match(shader.fragmentShader,/horizonWidth = \.026 \+ carRough \* \.16/);
  assert.equal(shader.uniforms.carSkyHorizon.value,horizon);
  assert.equal(shader.uniforms.carSkyZenith.value,zenith);
  assert.equal(shader.uniforms.carSkyGround.value,ground);
  assert.equal(shader.uniforms.carSkySun.value,sun);
  night=.8;
  assert.equal(shader.uniforms.carSkyNight.value,.8);
  assert.notEqual(material.customProgramCacheKey(),createCarMaterial('glass').customProgramCacheKey());
});

async function loadedBodies(scene, preset = 'high', replica = false) {
  const files = new Map([['manifest.json', readFileSync(new URL('public/vehicles/manifest.json', root))]]);
  for (const kind of modelKinds) files.set(manifest.kinds[kind].file, readFileSync(new URL('public/vehicles/' + manifest.kinds[kind].file, root)));
  files.set('wheel.glb', readFileSync(new URL('public/vehicles/wheel.glb', root)));
  const requests = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async url => {
    requests.push(String(url));
    const body = files.get(String(url).split('/').pop());
    return body ? new Response(body) : new Response('missing', {status: 404});
  };
  try {
    const bodies = new VehicleBodies({scene, renderer: null, budget: realismBudget(preset, false, false), baseUrl: '/', replica,
      ground: () => 0, reducedMotion: () => false});
    for (let i = 0; i < 200 && !bodies.stats().ready; i++) await new Promise(r => setTimeout(r, 10));
    return {bodies, requests};
  } finally { globalThis.fetch = previous; }
}

test('glb bodies draw through Vehicle.draw, place wheels, open the door, and fall back when out of budget', async () => {
  const scene = new THREE.Scene();
  const {bodies, requests} = await loadedBodies(scene);
  assert.ok(bodies.stats().ready);
  assert.ok(requests.every(url => url.startsWith('/vehicles/')));
  const models = new Models(scene, true);
  models.vehicleBodies = bodies;
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, -6); camera.updateMatrixWorld();
  const car = new Vehicle(1).place('Courier', 0, 0, 0);
  car.color = 0x9c5042;
  const bike = new Vehicle(2).place('Bike', 3, 0, 0);
  const marked = new Vehicle(3).place('Wagon', 6, 0, 0); marked.police = true;
  const frame = (time = 1) => {
    models.begin(); bodies.begin(camera);
    for (const v of [car, bike, marked]) v.draw(models, time, false, v);
    bodies.finish(); models.finish();
  };
  frame();
  const mesh = name => scene.children.find(o => o.name === name);
  const {data,width,height}=mesh('Glb car ground occlusion').material.map.image;
  const occlusion=(u,v)=>data[(Math.floor((v+1)*height*.5)*width+Math.floor((u+1)*width*.5))*4+3];
  for(const side of [-1,1])for(const axle of [-1,1]){
    assert.ok(occlusion(side*.78,axle*.61)>occlusion(side*.78,0),'tire casts a tighter contact than the rocker panel');
  }
  assert.equal(mesh('Glb Courier LOD0').count, 1);
  assert.equal(mesh('Glb Courier LOD0 glass').count, 1);
  assert.equal(mesh('Glb wheels LOD0').count, 4);
  assert.equal(mesh('Glb Wagon LOD0').count, 0, 'police-marked street car stays primitive');
  assert.equal(bodies.stats().lod0, 1);
  // Wheel centres match the manifest, right wheels turned 180 degrees.
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const wheels = mesh('Glb wheels LOD0');
  manifest.kinds.Courier.wheels.forEach((placement, i) => {
    wheels.getMatrixAt(i, m); m.decompose(p, q, s);
    assert.ok(p.distanceTo(new THREE.Vector3(...placement.position)) < 1e-5, placement.name);
    const outward = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    assert.ok(outward.x * Math.sign(placement.position[0]) > .99, `${placement.name} outer face points out`);
  });
  // Primitive path: the body drew none of its own boxes, the bike did.
  assert.ok(scene.children.filter(o => o.isMesh && !o.name.startsWith('Glb')).some(o => o.geometry.instanceCount > 0));
  // Door: the hook passes the game's door angle; lamps: brake bit while braking.
  car.beginDriverExit(1); car.braking = true;
  frame(1.5);
  const state = mesh('Glb Courier LOD0').geometry.getAttribute('carState');
  // Mirrored to the driver's side: hinge on +x, negative angle swings the door out toward +x.
  assert.ok(-state.getX(0) > .9 && -state.getX(0) <= manifest.kinds.Courier.door.maxAngle);
  assert.ok(Math.abs(state.getZ(0) + manifest.kinds.Courier.door.hinge[0]) < 1e-6);
  assert.ok((state.getY(0) & Lamp.brake) !== 0);
  // Far away: no glb.
  car.x = 500; frame(3);
  assert.equal(mesh('Glb Courier LOD0').count + mesh('Glb Courier LOD1').count, 0);
  assert.equal(mesh('Glb Courier LOD0').visible, false);
  // Shadows: none on High; Ultra's near cars cast.
  assert.equal(mesh('Glb Courier LOD0').castShadow, false);
  bodies.setBudget(realismBudget('ultra', false, false));
  assert.equal(mesh('Glb Courier LOD0').castShadow, true);
  assert.equal(mesh('Glb wheels LOD0').castShadow, true);
  assert.equal(mesh('Glb Courier LOD1').castShadow, false);
  bodies.dispose();
  assert.equal(scene.children.filter(o => o.name.startsWith('Glb')).length, 0);
});

test('without the hook Vehicle.draw is the primitive path (Low)', () => {
  const scene = new THREE.Scene(), models = new Models(scene, true);
  const car = new Vehicle(1).place('Courier', 0, 0, 0);
  models.begin(); car.draw(models, 1, false, car); models.finish();
  assert.ok(models.remaining('shell') < 600);
  assert.equal(models.vehicleBodies, undefined);
});

test('a taken replica pickup keeps its visible body on the standard Courier chassis until release', async () => {
  const scene = new THREE.Scene(), {bodies} = await loadedBodies(scene,'high',true);
  try {
    assert.ok(bodies.stats().ready);
    const car = new Vehicle(3000).place('Courier', 0, 0, 0);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 2, -6); camera.updateMatrixWorld();
    const draw = () => {bodies.begin(camera);bodies.draw(car,car,car.color,1);bodies.finish();};
    V.setParkedVehicleBody(car,4);
    draw();
    const pickup = scene.getObjectByName('Glb Pickup LOD0');
    assert.equal(pickup.count,1);
    assert.equal(car.kind,'Courier');
    assert.equal(car.radius,1.04);
    const matrix=new THREE.Matrix4();
    pickup.getMatrixAt(0,matrix);
    const scale=new THREE.Vector3().setFromMatrixScale(matrix);
    assert.ok(Math.abs(scale.z-bodyStyles.Courier.length/bodyStyles.Wagon.length)<1e-6);
    V.setParkedVehicleBody(car);
    draw();
    assert.equal(pickup.count,0);
    assert.equal(scene.getObjectByName('Glb Courier LOD0').count,1);
  } finally { bodies.dispose(); }
});

test('round three: street Wagons wear the Pickup body by id, with the bike pad as a trim bit', async () => {
  assert.deepEqual([...modelKinds], [...bodyKinds, 'Pickup']);
  assert.equal(chassisOf('Pickup'), 'Wagon');
  let pickups = 0, pads = 0;
  for (let id = 0; id < 2000; id++) { pickups += pickupFor(id); pads += bikePadFor(id); assert.equal(pickupFor(id), pickupFor(id)); }
  assert.ok(pickups > 1150 && pickups < 1450, `pickup share ${pickups}`);
  assert.ok(pads > 450 && pads < 750, `bike pad share ${pads}`);
  const entry = manifest.kinds.Pickup;
  const g = await parseKind(asBuffer(entry.file), 'Pickup', entry, bodyStyles.Wagon.belt);
  const style = g.lod0.body.getAttribute('carStyle');
  let pad = 0; for (let i = 0; i < style.count; i++) pad += Math.round(style.getX(i) * 255) === 27;
  assert.ok(pad > 20, 'pickup carries the pad trim part');

  const scene = new THREE.Scene();
  const {bodies} = await loadedBodies(scene);
  assert.ok(bodies.stats().ready);
  const models = new Models(scene, true);
  models.vehicleBodies = bodies;
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, -6); camera.updateMatrixWorld();
  const street = [];
  for (let id = 0; street.length < 2; id++) {
    if (!pickupFor(id) || street.some(v => bikePadFor(v.id) === bikePadFor(id))) continue;
    const v = new Vehicle(id).place('Wagon', street.length * 4, 0, 0); v.traffic = true; street.push(v);
  }
  const mission = new Vehicle(street[0].id + 5000).place('Wagon', -4, 0, 0);
  const mesh = name => scene.children.find(o => o.name === name);
  const frame = () => {
    models.begin(); bodies.begin(camera);
    for (const v of [...street, mission]) v.draw(models, 1, false, v);
    bodies.finish(); models.finish();
  };
  frame();
  assert.equal(mesh('Glb Pickup LOD0').count, 2, 'street wagons drawn as pickups');
  assert.equal(mesh('Glb Wagon LOD0').count, 1, 'a car that never spawned as traffic stays a Wagon');
  const state = mesh('Glb Pickup LOD0').geometry.getAttribute('carState');
  const trims = [0, 1].map(i => (state.getY(i) & Lamp.trim) !== 0).sort();
  assert.deepEqual(trims, [false, true]);
  // The player takes a pickup: it stays a pickup.
  street[0].occupied = true; street[0].traffic = false;
  frame();
  assert.equal(mesh('Glb Pickup LOD0').count, 2);
  bodies.dispose();
});
