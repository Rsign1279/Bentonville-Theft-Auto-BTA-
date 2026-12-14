import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `
      export { Box3, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
      export { replicaAtmosphere } from './src/systems/weather';
      export * from './src/world/replicaLighting';
      export { batchReplicaScenery } from './src/world/replicaSceneryBatches';
      export { replicaCloudBytes, replicaCloudVolumeBytes, replicaCloudVolumeSize } from './src/world/replicaCloudAtlas';
      export { ReplicaWaterOptics, isReplicaWaterSurface } from './src/world/replicaWaterOptics';
      export { replicaWaterShore } from './src/world/replicaWaterShore';
      export { refineCrystalLanterns } from './src/world/replicaLanterns';
      export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const {
  Box3, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3,
  replicaAtmosphere, replicaFixtureKind, prepareReplicaShadows, prepareReplicaLights,
  setReplicaNightLighting, updateReplicaLights, batchReplicaScenery, ReplicaLampPools,
  replicaCloudBytes, replicaCloudVolumeBytes, replicaCloudVolumeSize, ReplicaWaterOptics, isReplicaWaterSurface,
  refineCrystalLanterns, mergeGeometries, replicaWaterShore,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

function panel(name, group = 'frontages') {
  const material = new MeshStandardMaterial();
  material.name = name;
  const mesh = new Mesh(new BoxGeometry(.35, .25, .4), material);
  mesh.userData.group = group;
  return mesh;
}

test('flight fog follows loaded visual range and strengthens in humid weather', () => {
  const street = replicaAtmosphere(720, 7, 0, false);
  const takeoff = replicaAtmosphere(3600, 15, 0, true);
  const high = replicaAtmosphere(8500, 240, 0, true);
  const humid = replicaAtmosphere(8500, 240, 1, true);
  assert.ok(street.far < takeoff.far);
  assert.ok(takeoff.near < high.near);
  assert.ok(high.loft > takeoff.loft);
  assert.ok(high.far < 8500 && high.far > 8000);
  assert.ok(humid.near > 0 && humid.far < high.far && humid.far > humid.near);
});

test('near replica walls can cast shadows while native windows light independently at dusk', () => {
  const tile = new Group();
  const wall = panel('Façade and footing', 'buildings');
  const glazing = panel('Window glass', 'buildings');
  const windshield = panel('Vehicle glazing', 'parked');
  const customFacade = panel('Replica original panels', 'new_shells');
  customFacade.material.userData.replicaWindow = true;
  tile.add(wall, glazing, windshield, customFacade);
  prepareReplicaShadows(tile, 'near', true);
  assert.equal(wall.castShadow, false);
  prepareReplicaShadows(tile, 'near', false);
  assert.equal(wall.castShadow, true);
  assert.equal(glazing.receiveShadow, true);
  assert.equal(glazing.castShadow, false);
  assert.equal(windshield.castShadow, false);
  assert.equal(replicaFixtureKind(customFacade.material), 0);
  setReplicaNightLighting(0);
  prepareReplicaLights(tile, 'near');
  assert.equal(glazing.material.emissiveIntensity, 0);
  setReplicaNightLighting(.48);
  updateReplicaLights(tile);
  const dusk = glazing.material.emissiveIntensity;
  setReplicaNightLighting(1);
  updateReplicaLights(tile);
  assert.ok(dusk > 0 && glazing.material.emissiveIntensity > dusk);
  assert.equal(windshield.material.emissive.getHex(), 0);
});

test('a tile packs glazing, walls and emissive material into a single draw', () => {
  const tile = new Group();
  tile.add(panel('Window glass'), panel('Brick'), panel('Lintel'));
  batchReplicaScenery(tile);
  assert.equal(tile.children.length, 1);
  const emission = tile.children[0].geometry.getAttribute('replicaSurfaceEmission');
  assert.equal(emission.itemSize, 4);
  assert.ok(emission.array.some((value, index) => index % 4 === 3 && value === 1));
});

test('streamed lamp pools are night-only and release with streamed bulbs', () => {
  const scene = new Scene(), tile = new Group();
  const lens = panel('Lamp glass', 'furniture');
  lens.position.set(0, 103.8, -14);
  tile.add(lens);
  prepareReplicaShadows(tile, 'near', true);
  const stream = { tileVersion: 0, tiles: new Map([['fixture', { scene: tile }]]) };
  const camera = new PerspectiveCamera(57, 1.6, .15, 200);
  camera.position.set(0, 104, 0);
  camera.lookAt(0, 100, -14);
  camera.updateMatrixWorld(true);
  const lighting = new ReplicaLampPools(scene, () => 100, 5);
  lighting.update(camera, stream, 0, 0, true);
  assert.equal(scene.children.length, 0);
  lighting.update(camera, stream, 1, 0, true);
  assert.equal(scene.children.length, 1);
  const [pool] = scene.children;
  assert.equal(pool.visible, true);
  assert.equal(pool.layers.mask, 1 << 5);
  assert.equal(pool.geometry.drawRange.count, 150);
  lighting.update(camera, stream, 1, 0, false);
  assert.equal(pool.visible, false);
  stream.tiles.clear();
  stream.tileVersion++;
  lighting.update(camera, stream, 1, 0, true);
  assert.equal(pool.visible, false);
  lighting.dispose();
  assert.equal(scene.children.length, 0);
});

test('detailed software shadows give survey walls, roofs and pavement the same cast/receive relationships as native rendering', () => {
  const tile = new Group();
  const wall = panel('Masonry', 'buildings');
  const asphalt = panel('Asphalt', 'paving');
  const water = panel('Water tone 3', 'water');
  tile.add(wall, asphalt, water);
  prepareReplicaShadows(tile, 'near', true, true);
  assert.equal(wall.castShadow, true);
  assert.equal(asphalt.receiveShadow, true);
  assert.equal(asphalt.castShadow, false);
  assert.equal(water.castShadow, false);
  assert.equal(water.receiveShadow, false);
});

test('the generated sky atlas has transparent clear stretches, cloud slopes and distinct high cirrus', () => {
  const dimensions = [192, 80];
  const bytes = replicaCloudBytes(...dimensions);
  assert.deepEqual(bytes, replicaCloudBytes(...dimensions));
  let clear = 0, puffs = 0, shape = 0, ice = 0, seam = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    clear += Number(bytes[i] < 6);
    puffs += Number(bytes[i] > 160);
    shape += Number(bytes[i + 1] > 137 || bytes[i + 1] < 118 || bytes[i + 2] > 137 || bytes[i + 2] < 118);
    ice += Number(bytes[i + 3] > 32);
    if (i % (dimensions[0] * 4) === 0) seam += Math.abs(bytes[i] - bytes[i + (dimensions[0] - 1) * 4]);
  }
  const cells = bytes.length / 4;
  assert.ok(clear > cells * .48 && puffs > cells * .07);
  assert.ok(shape > cells * .12 && ice > cells * .03);
  assert.ok(seam / dimensions[1] < 25, `angular join averages ${seam / dimensions[1]} samples`);
});

test('the weather volume has deterministic shape and erosion with a periodic horizontal seam', () => {
  const [width, height, depth] = replicaCloudVolumeSize;
  const bytes = replicaCloudVolumeBytes();
  assert.equal(bytes.length, 2 * width * height * depth);
  assert.deepEqual(bytes, replicaCloudVolumeBytes());
  let clear = 0, dense = 0, eroded = 0;
  for (let i = 0; i < bytes.length; i += 2) {
    clear += Number(bytes[i] < 105);
    dense += Number(bytes[i] > 150);
    eroded += Number(Math.abs(bytes[i] - bytes[i+1]) > 45);
  }
  const voxels = width * height * depth;
  assert.ok(clear > voxels * .1 && dense > voxels * .15 && eroded > voxels * .12);
  let seam = 0;
  for (let y = 0; y < height; y++) for (let z = 0; z < depth; z++) {
    const first = (z * height + y) * width * 2;
    seam += Math.abs(bytes[first] - bytes[first + (width - 1) * 2]);
  }
  assert.ok(seam / (height * depth) < 13, 'the volume covers a repeat without a visible hard density step');
});

test('water optics preserve the stocked mesh, turn off in Low and never replace banks or museum glazing', () => {
  const tile = new Group();
  const pool = panel('Water tone 3','water');
  const bank = panel('Water bank','water');
  const glass = panel('Pond glazing','places');
  const ripple = panel('Water · basin2','basins');
  ripple.name = 'Surface ripples';
  ripple.material.opacity = .43;
  tile.add(pool, bank, glass, ripple);
  const bakedGeometry = pool.geometry, originalMaterial = pool.material, stock = pool.material.onBeforeCompile;
  const optics = new ReplicaWaterOptics();
  optics.prepare(tile,'near');
  const camera = new PerspectiveCamera();
  const weather = { sunDirection:new Vector3(0,1,0), sunColor:new Color(0xffffff), horizonColor:new Color(0xffffff), zenithColor:new Color(0x698bbc), night:0, wet:.2 };
  const residents = [{scene:tile}];
  assert.equal(isReplicaWaterSurface(pool),true);
  assert.equal(isReplicaWaterSurface(bank),false);
  assert.equal(isReplicaWaterSurface(glass),false);
  optics.update(residents,1,camera,0,12,weather,true);
  assert.equal(pool.material.onBeforeCompile,stock);
  optics.update(residents,1,camera,1,12,weather,true);
  const shader = { vertexShader:'#include <common>\n#include <worldpos_vertex>', fragmentShader:'#include <common>\n#include <opaque_fragment>', uniforms:{} };
  pool.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/fresnel/);
  assert.match(shader.fragmentShader,/shadeReplicaWater\(diffuseColor.rgb\)/);
  assert.equal(ripple.material.opacity,.43 * .20);
  assert.equal(pool.geometry,bakedGeometry);
  assert.equal(pool.material,originalMaterial);
  assert.equal(shader.uniforms.replicaWaterShoreMap.value,null,'Medium skips shoreline texture allocation');
  optics.update(residents,1,camera,0,12,weather,true);
  assert.equal(pool.material.onBeforeCompile,stock);
  assert.equal(ripple.material.opacity,.43);
  optics.dispose();
});

test('Ultra mirrors a mapped pool from a flyover without refreshing shadows or drawing the target water', () => {
  const scene = new Scene(), tile = new Group();
  const material = new MeshStandardMaterial();
  material.name = 'Water tone 3';
  const water = new Mesh(new PlaneGeometry(60, 74, 8, 9).rotateX(-Math.PI / 2), material);
  water.userData.group = 'water';
  water.position.set(0, 11, -170);
  tile.add(water);
  scene.add(tile);
  const camera = new PerspectiveCamera(54, 1.76, .2, 920);
  camera.position.set(0, 119, 0);
  camera.lookAt(water.position);
  camera.updateMatrixWorld(true);
  let captures = 0, target = null;
  const renderer = {
    extensions: {has: () => true}, xr: {enabled: false}, autoClear: true,
    info: {autoReset: true, render: {calls: 0, triangles: 0}},
    shadowMap: {needsUpdate: true, autoUpdate: false},
    state: {buffers: {depth: {setMask() {}}}},
    getRenderTarget: () => target, setRenderTarget(value) { target = value; },
    getDrawingBufferSize(size) { return size.set(896, 503); },
    render(rendered, mirror) {
      captures++;
      assert.equal(rendered, scene);
      assert.equal(mirror.position.y, 2 * water.position.y - camera.position.y);
      assert.equal(water.visible, false);
      assert.equal(this.shadowMap.needsUpdate, false);
    },
  };
  const appearance = { sunDirection:new Vector3(0,1,0), sunColor:new Color(0xffffff), horizonColor:new Color(0xffffff), zenithColor:new Color(0x698bbc), night:0, wet:0 };
  const optics = new ReplicaWaterOptics();
  optics.prepare(tile, 'near');
  optics.update([{scene:tile}], 1, camera, 3, 12, appearance, true);
  optics.capture(renderer, scene, camera);
  optics.capture(renderer, scene, camera);
  assert.equal(captures, 1, 'the otherwise static flyover reuses the first capture');
  assert.equal(water.visible, true);
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.equal(target, null);
  optics.dispose();
});

test('shore distance follows the archived outline and fades across the basin', () => {
  const pool = new Mesh(new PlaneGeometry(20, 26, 2, 2).rotateX(-Math.PI / 2));
  pool.position.set(1030, 7, -2110);
  const {map,transform} = replicaWaterShore(pool, new Box3().setFromObject(pool));
  const { width, data } = map.image;
  const sample = (x,z) => data[Math.floor((z-transform.y)*transform.w*width) * width
    + Math.floor((x-transform.x)*transform.z*width)];
  assert.ok(sample(1030,-2110) > 110);
  assert.ok(sample(1020.4,-2110) < 18);
  assert.equal(sample(1019.7,-2110),0);
  map.dispose();
});

test('wide shore masks resolve individual shallows and retain dry islands', () => {
  const positions = mergeGeometries([
    new PlaneGeometry(120, 52).rotateX(-Math.PI / 2).translate(0,0,34),
    new PlaneGeometry(120, 52).rotateX(-Math.PI / 2).translate(0,0,-34),
    new PlaneGeometry(52, 16).rotateX(-Math.PI / 2).translate(34,0,0),
    new PlaneGeometry(52, 16).rotateX(-Math.PI / 2).translate(-34,0,0),
  ]);
  const pool = new Mesh(positions);
  const {map,transform} = replicaWaterShore(pool, new Box3().setFromObject(pool));
  const { width, data } = map.image;
  const sample = (x,z) => data[Math.floor((z-transform.y)*transform.w*width) * width
    + Math.floor((x-transform.x)*transform.z*width)];
  assert.equal(width,192);
  assert.equal(sample(0,0),0,'the dry island does not become water');
  assert.ok(sample(8.8,0)>0 && sample(8.8,0)<30,'the inner bank forms a shallow shell');
  assert.ok(sample(10.7,0)>sample(8.8,0),'the shelf deepens away from the bank');
  assert.ok(sample(43,43)>180,'open water retains a deeper shelf');
  map.dispose();
  positions.dispose();
});

test('Crystal-type stepped basins use independent mirrors across a flyover', t => {
  let now = 5000;
  t.mock.method(performance, 'now', () => now);
  const scene = new Scene(), tile = new Group();
  const water = (x,y,z,width,depth) => {
    const material = new MeshStandardMaterial();
    material.name = 'Water tone 5';
    const surface=new Mesh(new PlaneGeometry(width,depth,4,4).rotateX(-Math.PI/2),material);
    surface.userData.group = 'water';
    surface.position.set(x,y,z);
    tile.add(surface);
    return surface;
  };
  const lower = water(1042,11,-2056,62,87), upper = water(976,15,-1902,168,208);
  const clipped = water(1056,6,-2131,60,81);
  scene.add(tile);
  const camera = new PerspectiveCamera(54,1.76,.2,920);
  camera.position.set(1057.5,119,-2184);
  camera.lookAt(1135,21,-1984);
  let target = null;
  const levels = [];
  const renderer = {
    extensions: {has: () => false}, xr: {enabled:false}, autoClear:true,
    info:{autoReset:true,render:{calls:0,triangles:0}},shadowMap:{needsUpdate:false,autoUpdate:false},
    state:{buffers:{depth:{setMask(){}}}},getRenderTarget:()=>target,setRenderTarget(value){target=value;},
    getDrawingBufferSize: size=>size.set(896,503),
    render(_scene, mirror){levels.push((mirror.position.y+camera.position.y)/2);},
  };
  const appearance = {sunDirection:new Vector3(0,1,0),sunColor:new Color('white'),horizonColor:new Color('white'),zenithColor:new Color('#7aabff'),night:0,wet:0};
  const optics = new ReplicaWaterOptics();
  optics.prepare(tile,'near');
  optics.update([{scene:tile}],1,camera,3,6,appearance,true);
  optics.capture(renderer,scene,camera);
  now += 1200;
  optics.capture(renderer,scene,camera);
  assert.deepEqual([...levels].sort((a,b)=>a-b),[11,15],'the first reflection cannot starve the second on slow frames');
  now += 1200;
  optics.capture(renderer,scene,camera);
  now += 1200;
  optics.capture(renderer,scene,camera);
  assert.deepEqual(levels.slice(2),levels.slice(0,2),'oldest capture goes first when both reflections are stale');
  const shaderFor = mesh => {
    const shader = {vertexShader:'#include <common>\n#include <worldpos_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>',uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    return shader.uniforms;
  };
  const low = shaderFor(lower), high = shaderFor(upper);
  assert.notEqual(low.replicaWaterMirrorId.value,high.replicaWaterMirrorId.value);
  assert.equal(shaderFor(clipped).replicaWaterMirrorId.value,0,'a nearer sliver does not replace a visible basin');
  assert.equal(low.replicaWaterHasShore.value,1);
  assert.equal(high.replicaWaterHasShore.value,1);
  optics.update([{scene:tile}],1,camera,0,8,appearance,true);
  assert.equal(low.replicaWaterMirror0.value,null);
  assert.equal(low.replicaWaterMirror1.value,null);
  optics.dispose();
});

test('Crystal lantern refinish preserves named poles and replaces the existing head in one draw', () => {
  const tile = new Group();
  const pole = new BoxGeometry(.09,.88,.09).translate(1,.44,2);
  const head = new BoxGeometry(.27,.30,.26).translate(1,1.07,2);
  const source = new Mesh(mergeGeometries([pole,head]),new MeshStandardMaterial());
  source.userData.group = 'campus';
  source.material.name = 'crystal · Path lanterns';
  const other = panel('Gallery glazing','campus');
  tile.add(source,other);
  refineCrystalLanterns(tile);
  assert.equal(source.geometry.index.count,pole.index.count);
  assert.equal(tile.children[1],other);
  const fixture = tile.children[2];
  assert.equal(fixture.isInstancedMesh,true);
  assert.equal(fixture.count,1);
  const position = fixture.instanceMatrix.array.slice(12,15);
  assert.ok(new Vector3(...position).distanceTo(new Vector3(1,1.07,2)) < .001);
});
