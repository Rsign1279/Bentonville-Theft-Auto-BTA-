import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Box3, BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, Frustum, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';

const { outputFiles: [bundle] } = await build({
  stdin: { contents: `export {ReplicaSoftwareScenery} from './src/world/replicaSoftwareScenery';
    export {ReplicaFlatDraws} from './src/world/replicaSceneryBatches';
    export {ReplicaParkedDraws} from './src/world/replicaParkedDraws';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{ name: 'share-three', setup(bundler) {
    bundler.onResolve({ filter: /^three$/ }, ({path}) => ({path: import.meta.resolve(path), external: true}));
  } }],
});
const { ReplicaSoftwareScenery, ReplicaFlatDraws, ReplicaParkedDraws } = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

test('parked compaction preserves the archive slots through culling, theft and return to High', () => {
  const tile = new Group(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  const draws = new ReplicaParkedDraws();
  const source = new InstancedMesh(new BoxGeometry(2, 1, 4), new MeshStandardMaterial(), 3);
  source.userData.group = 'parked';
  source.layers.enable(4);
  const first = new Matrix4().makeTranslation(0, 0, -10);
  const offscreen = new Matrix4().makeTranslation(0, 0, 10);
  const nearEdge = new Matrix4().makeTranslation(5.5, 0, -10);
  source.setMatrixAt(0, first);
  source.setMatrixAt(1, offscreen);
  source.setMatrixAt(2, nearEdge);
  tile.add(source);
  draws.prepare(tile);
  draws.prepare(tile);
  assert.equal(source.children.length, 1);
  const [view] = source.children;
  assert.equal(view.geometry === source.geometry, true);
  assert.equal(view.material === source.material, true);
  const render = active => {
    camera.updateMatrixWorld();
    const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    draws.update([tile], new Frustum().setFromProjectionMatrix(clip), active);
    return Array.from({length:view.count}, (_, index) => {
      const matrix = new Matrix4();
      view.getMatrixAt(index,matrix);
      return matrix;
    });
  };
  assert.deepEqual(render(true), [first, nearEdge]);
  assert.equal(source.layers.mask, 0);
  assert.equal(view.layers.mask, 17);
  const version = view.instanceMatrix.version;
  render(true);
  assert.equal(view.instanceMatrix.version, version);
  source.setMatrixAt(1, offscreen);
  source.instanceMatrix.needsUpdate = true;
  assert.deepEqual(render(true), [first, nearEdge]);
  assert.equal(view.instanceMatrix.version, version, 'an unchanged visible set needs no upload after an offscreen source update');

  source.setMatrixAt(0, new Matrix4().makeScale(0,0,0).copyPosition(first));
  source.instanceMatrix.needsUpdate = true;
  assert.deepEqual(render(true), [nearEdge]);
  camera.rotateY(Math.PI);
  assert.deepEqual(render(true), [offscreen]);
  source.setMatrixAt(0, first);
  source.instanceMatrix.needsUpdate = true;
  camera.rotateY(-Math.PI);
  assert.deepEqual(render(true), [first, nearEdge]);
  render(false);
  assert.equal(view.visible, false);
  assert.equal(source.layers.mask, 17);
  assert.equal(source.count, 3);
  assert.deepEqual([0, 1, 2].map(slot => {
    const matrix = new Matrix4();
    source.getMatrixAt(slot, matrix);
    return matrix;
  }), [first, offscreen, nearEdge]);

  const leased = new Matrix4().makeScale(0, 0, 0).copyPosition(nearEdge);
  source.setMatrixAt(2, leased);
  source.instanceMatrix.needsUpdate = true;
  render(false);
  assert.equal(view.visible, false);
  assert.equal(source.layers.mask, 17);
  const stored = new Matrix4();
  source.getMatrixAt(2, stored);
  assert.deepEqual(stored, leased);
  assert.deepEqual(render(true), [first]);
  assert.equal(source.layers.mask, 0);
});

test('moving parked trim matches exact archive frustum tests after turns, theft and a parent transform', () => {
  const camera = new PerspectiveCamera(55, 16 / 9, .07, 2400);
  const draws = new ReplicaParkedDraws();
  const tile = new Group(), parking = new Group();
  const capacity = 55;
  const source = new InstancedMesh(new BoxGeometry(2, 1, 4), new MeshStandardMaterial(), capacity);
  source.userData.group = 'parked';
  tile.add(parking);
  parking.add(source);
  for (let i = 0; i < capacity; i++) {
    const side = i % 2 ? 1 : -1;
    const matrix = new Matrix4().makeRotationY(side * .33);
    matrix.setPosition(550 + side * (6 + i % 3), 42, -893 - i * 1.7);
    source.setMatrixAt(i, matrix);
  }
  draws.prepare(tile);
  const [view] = source.children;
  const clip = new Matrix4(), instance = new Matrix4(), world = new Matrix4();
  const frustum = new Frustum(), bounds = new Box3();
  const expected = (matrix) => {
    if (matrix.getMaxScaleOnAxis() === 0) return false;
    world.multiplyMatrices(source.matrixWorld, matrix);
    bounds.copy(source.geometry.boundingBox).applyMatrix4(world).expandByScalar(.025);
    return frustum.intersectsBox(bounds);
  };
  const original = new Matrix4();
  source.getMatrixAt(10, original);
  for (let step = 0; step <= 90; step++) {
    if (step === 24) {
      source.setMatrixAt(10, new Matrix4().makeScale(0, 0, 0).copyPosition(original));
      source.instanceMatrix.needsUpdate = true;
    }
    if (step === 38) {
      source.setMatrixAt(10, original);
      source.instanceMatrix.needsUpdate = true;
    }
    if (step === 61) parking.position.set(2, 0, -3);
    camera.position.set(550 + Math.sin(step / 15) * 2, 44, -890 - step * .85);
    camera.rotation.set(-.08, Math.sin(step / 16) * Math.PI, 0);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    draws.update([tile], frustum, true);
    const visible = [];
    let slot = 0;
    for (let i = 0; i < capacity; i++) {
      source.getMatrixAt(i, instance);
      if (!expected(instance)) continue;
      const actual = new Matrix4();
      view.getMatrixAt(slot++, actual);
      assert.deepEqual(actual.elements, instance.elements, `archive instance ${i} at step ${step}`);
      visible.push(i);
    }
    assert.equal(view.count, visible.length, `visible count at step ${step}`);
  }
});

test('a wholly culled parking row picks up archive transforms when it re-enters the view', () => {
  const tile = new Group(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  const draws = new ReplicaParkedDraws();
  const source = new InstancedMesh(new BoxGeometry(2, 1, 4), new MeshStandardMaterial(), 2);
  source.userData.group = 'parked';
  source.setMatrixAt(0, new Matrix4().makeTranslation(-1, 0, -10));
  source.setMatrixAt(1, new Matrix4().makeTranslation(1, 0, -10));
  tile.add(source);
  draws.prepare(tile);
  const [view] = source.children;
  const update = () => {
    camera.updateMatrixWorld();
    const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    draws.update([tile], new Frustum().setFromProjectionMatrix(clip), true);
  };
  update();
  assert.equal(view.count, 2);
  const lastVisible = view.instanceMatrix.version;
  camera.rotation.y = Math.PI;
  const returned = new Matrix4().makeRotationY(.3).setPosition(-1.4, 0, -10);
  source.setMatrixAt(0, returned);
  source.instanceMatrix.needsUpdate = true;
  update();
  assert.equal(view.visible, false);
  assert.equal(view.instanceMatrix.version, lastVisible);
  camera.rotation.y = 0;
  update();
  assert.equal(view.count, 2);
  const displayed = new Matrix4();
  view.getMatrixAt(0, displayed);
  assert.deepEqual(displayed.elements, returned.elements.map(Math.fround));
});

test('packed Low street draws follow parking cuts and restore the original sources on a tier change', () => {
  const tile = new Group(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  const draws = new ReplicaFlatDraws();
  const make = (x, z, group = 'markings', options = {}) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, .5, 0, 0, .5, .5, 0, 0, .5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = new Mesh(geometry, new MeshStandardMaterial({flatShading: true, ...options}));
    mesh.position.set(x,0,z);
    mesh.userData.group = group;
    tile.add(mesh);
    return mesh;
  };
  const parking = make(0,-10), building = make(2,-10,'streetscape'), offscreen = make(0,10,'corridors');
  const excluded = make(0,-10,'streetscape',{transparent:true});
  const differentFinish = make(0,-10,'markings',{roughness:.22});
  const sources = [parking,building,offscreen,excluded,differentFinish];
  const originals = sources.map(mesh => mesh.geometry);
  draws.prepare(tile);
  draws.prepare(tile);
  const packed = tile.children.at(-1);
  assert.equal(tile.children.length, 6);
  assert.notEqual(packed, excluded);
  assert.equal(packed.material.flatShading, true);
  assert.equal(packed.material.roughness, parking.material.roughness);
  assert.equal(packed.geometry.hasAttribute('replicaSurfaceFinish'), false);
  const view = () => {
    camera.updateMatrixWorld();
    return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  const drain = () => [...packed.geometry.index.array].slice(0,packed.geometry.drawRange.count);
  draws.update([tile],view(),true);
  assert.equal(parking.layers.mask, 0);
  assert.equal(excluded.layers.mask, 1);
  assert.equal(differentFinish.layers.mask, 1);
  assert.deepEqual(drain(), [0,1,2,0,2,3,4,5,6,4,6,7]);
  // Reusing one source triangle prefix is how BentonvilleStream suppresses leased cars.
  parking.geometry.index.array.set([0,2,3]);
  parking.geometry.index.needsUpdate = true;
  parking.geometry.setDrawRange(0,3);
  draws.update([tile],view(),true);
  assert.deepEqual(drain(),[0,2,3,4,5,6,4,6,7]);
  const unchanged = packed.geometry.index.version;
  draws.update([tile],view(),true);
  assert.equal(packed.geometry.index.version, unchanged);
  packed.geometry.index.clearUpdateRanges();
  building.visible = false;
  draws.update([tile],view(),true);
  assert.deepEqual(drain(),[0,2,3]);
  assert.equal(packed.geometry.index.version, unchanged);
  assert.deepEqual(packed.geometry.index.updateRanges, []);
  camera.rotateY(Math.PI);
  draws.update([tile],view(),true);
  assert.deepEqual(drain(),[8,9,10,8,10,11]);
  draws.update([tile],view(),false);
  assert.equal(packed.visible,false);
  assert.ok(sources.every(mesh=>mesh.layers.mask===1));
  assert.deepEqual(sources.map(mesh=>mesh.geometry), originals);
  assert.deepEqual(parking.geometry.drawRange,{start:0,count:3});
  assert.equal(building.visible,false);
});

function broadSurface(group, options = {}) {
  const geometry = new BufferGeometry();
  // The far patch matters even when the normal building-detail radius ends
  // before it. The two offscreen patches must contribute zero draw indices.
  geometry.setAttribute('position', new Float32BufferAttribute([
    -1, 0, -351, 1, 0, -351, 0, 0, -350,
    349, 0, -101, 351, 0, -101, 350, 0, -100,
    -1, 0, 50, 1, 0, 50, 0, 0, 51,
  ], 3));
  const indices = [];
  for (let triangle = 0; triangle < 3; triangle++) {
    for (let repeat = 0; repeat < 80; repeat++) indices.push(triangle * 3, triangle * 3 + 1, triangle * 3 + 2);
  }
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshStandardMaterial(options));
  mesh.userData.group = group;
  return mesh;
}

test('software Low clips wide opaque surface batches without shortening draw distance', () => {
  const mesh = broadSurface('markings'), tile = new Group();
  tile.add(mesh);
  const indices = Array.from(mesh.geometry.index.array);
  const scenery = new ReplicaSoftwareScenery(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  camera.position.y = 3;
  scenery.prepare(tile);

  scenery.update(camera, [tile], 180, true);
  assert.equal(mesh.geometry.drawRange.count, 240);
  assert.deepEqual(Array.from(mesh.geometry.index.array.slice(0, 240)), indices.slice(0, 240));

  scenery.update(camera, [tile], 180, false);
  assert.equal(mesh.geometry.drawRange.count, Infinity);
  assert.deepEqual(Array.from(mesh.geometry.index.array), indices);
});

test('far software tiles compact only terrain and restore it when leaving street view', () => {
  const tile = new Group();
  const terrain = broadSurface('terrain');
  const untouched = ['skyline', 'water', 'markings'].map(group => broadSurface(group));
  const originalGeometry = untouched.map(mesh => mesh.geometry);
  const originalIndices = terrain.geometry.index.array.slice();
  tile.add(terrain, ...untouched);
  const scenery = new ReplicaSoftwareScenery();
  const camera = new PerspectiveCamera(55, 1, .07, 2400);
  camera.position.y = 3;
  const tiles = [tile];

  scenery.prepareViewport(tile, true);
  scenery.update(camera, tiles, 180, true);
  assert.equal(terrain.geometry.drawRange.count, 240);
  assert.deepEqual(terrain.geometry.index.array.slice(0, 240), originalIndices.slice(0, 240));

  terrain.visible = false;
  camera.rotation.y = Math.PI;
  scenery.update(camera, tiles, 180, true);
  assert.equal(terrain.geometry.drawRange.count, 240);
  assert.deepEqual(terrain.geometry.index.array.slice(0, 240), originalIndices.slice(-240));
  assert.equal(terrain.visible, false, 'underwater rendering owns terrain visibility');

  scenery.update(camera, tiles, 180, false, true);
  assert.equal(terrain.geometry.drawRange.count, Infinity);
  assert.deepEqual(terrain.geometry.index.array, originalIndices);
  assert.equal(terrain.visible, false, 'restoring the full mesh does not hide the water bed');
  assert.deepEqual(untouched.map(mesh => mesh.geometry), originalGeometry);
});

test('turning at a loaded tile uploads only the changing tail of its visible indices', () => {
  const tile = new Group(), mesh = broadSurface('markings'), scenery = new ReplicaSoftwareScenery();
  const position = mesh.geometry.getAttribute('position');
  // One patch remains in both views; the other enters at the right edge.
  position.setXYZ(3, 68, 0, -100);
  position.setXYZ(4, 70, 0, -100);
  position.setXYZ(5, 69, 0, -101);
  tile.add(mesh);
  scenery.prepare(tile);
  const camera = new PerspectiveCamera(55, 1, .07, 2400), tiles = [tile];
  scenery.update(camera, tiles, 180, true);
  const {index} = mesh.geometry;
  assert.equal(mesh.geometry.drawRange.count, 240);
  const prefix = index.array.slice(0, 240);
  index.clearUpdateRanges();
  const initial = index.version;

  camera.rotation.y = -.23;
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 480);
  assert.deepEqual(index.array.slice(0, 240), prefix);
  assert.ok(index.array.slice(240, 480).every(i => i >= 3 && i < 6));
  assert.deepEqual(index.updateRanges, [{start: 240, count: 240}]);
  assert.equal(index.version, initial + 1);

  index.clearUpdateRanges();
  camera.rotation.y = 0;
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 240);
  assert.deepEqual(index.array.slice(0, 240), prefix);
  assert.equal(index.version, initial + 1);
  assert.deepEqual(index.updateRanges, []);
});

test('water and transparent furniture remain on their original render paths', () => {
  const scenery = new ReplicaSoftwareScenery(), tile = new Group();
  const meshes = [broadSurface('water'), broadSurface('streetscape', {transparent:true})];
  const original = meshes.map(mesh => mesh.geometry);
  tile.add(...meshes);
  scenery.prepare(tile);
  scenery.update(new PerspectiveCamera(55, 1, .07, 2400), [tile], 180, true);
  assert.deepEqual(meshes.map(mesh => mesh.geometry), original);
});

test('an equal-size scenery swap keeps the matching index suffix in its GPU slots', () => {
  const tile = new Group(), mesh = broadSurface('markings'), scenery = new ReplicaSoftwareScenery();
  const position = mesh.geometry.getAttribute('position');
  for (const [patch,x,z] of [[0,-52,-72],[1,52,-72],[2,0,-102]]) {
    position.setXYZ(patch * 3, x, 0, z);
    position.setXYZ(patch * 3 + 1, x + 1, 0, z);
    position.setXYZ(patch * 3 + 2, x, 0, z - 1);
  }
  tile.add(mesh);
  scenery.prepare(tile);
  const camera = new PerspectiveCamera(55, 1, .07, 2400), tiles = [tile];
  camera.rotation.y = .32;
  scenery.update(camera, tiles, 180, true);
  const {index} = mesh.geometry;
  assert.equal(mesh.geometry.drawRange.count, 480);
  assert.ok(index.array.slice(0, 240).every(i => i < 3));
  const suffix = index.array.slice(240, 480);
  assert.ok(suffix.every(i => i >= 6));
  index.clearUpdateRanges();

  camera.rotation.y = -.32;
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 480);
  assert.ok(index.array.slice(0, 240).every(i => i >= 3 && i < 6));
  assert.deepEqual(index.array.slice(240, 480), suffix);
  assert.deepEqual(index.updateRanges, [{start: 0, count: 240}]);
});

test('entering software Low prepares the viewport once and leaving restores the original range', () => {
  const tile = new Group(), mesh = broadSurface('terrain'), scenery = new ReplicaSoftwareScenery();
  const fallback = new Mesh(mesh.geometry, mesh.material);
  fallback.visible = false;
  tile.add(mesh, fallback);
  const source = mesh.geometry, sourceOrder = source.index.array.slice();
  const camera = new PerspectiveCamera(55, 1, .07, 2400), tiles = [tile];
  let disposed = false;
  source.addEventListener('dispose', () => { disposed = true; });
  scenery.prepare(tile, false);
  scenery.update(camera, tiles, 180);
  assert.equal(mesh.geometry, source);

  scenery.prepareViewport(tile);
  scenery.update(camera, tiles, 180, true);
  const compact = mesh.geometry;
  assert.notEqual(compact, source);
  assert.equal(compact.drawRange.count, 240);
  assert.equal(disposed, false);
  assert.deepEqual(fallback.geometry.index.array, sourceOrder);

  scenery.update(camera, tiles, 180);
  assert.equal(compact.drawRange.count, Infinity);
  assert.deepEqual(compact.index.array, sourceOrder);
  scenery.prepareViewport(tile);
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry, compact);
  assert.equal(compact.drawRange.count, 240);
});

test('the viewport guard retains distant markings through a cached portrait camera turn', () => {
  const tile = new Group(), mesh = broadSurface('markings'), scenery = new ReplicaSoftwareScenery();
  const camera = new PerspectiveCamera(55, .3, .07, 2400), marker = new Vector3(249.6, 0, -1400);
  const position = mesh.geometry.getAttribute('position');
  position.setXYZ(0, marker.x, 0, marker.z);
  position.setXYZ(1, 252, 0, -1400);
  position.setXYZ(2, 250, 0, -1401);
  tile.add(mesh);
  const view = () => {
    camera.updateMatrixWorld();
    return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  assert.equal(view().containsPoint(marker), false);
  scenery.prepare(tile);
  const tiles = [tile];
  scenery.update(camera, tiles, 180, true);

  camera.rotation.y = -1.247 * Math.PI / 180;
  assert.equal(view().containsPoint(marker), true);
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 240);
  assert.equal(mesh.geometry.index.getX(0), 0);
});

test('an opaque landmark edge clips offscreen subcells without dropping nearby geometry', () => {
  const tile = new Group(), mesh = broadSurface('landmarks'), scenery = new ReplicaSoftwareScenery();
  const position = mesh.geometry.getAttribute('position');
  // The first two patches share a 48 m cell but sit on different sides of the view.
  position.setXYZ(0, 4, 0, -36);
  position.setXYZ(1, 6, 0, -36);
  position.setXYZ(2, 5, 0, -37);
  position.setXYZ(3, 35, 0, -36);
  position.setXYZ(4, 37, 0, -36);
  position.setXYZ(5, 36, 0, -37);
  tile.add(mesh);
  const camera = new PerspectiveCamera(55, 1, .07, 2400);
  camera.position.y = 3;
  const tiles = [tile];

  scenery.prepare(tile);
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 240);
  assert.ok(mesh.geometry.index.array.slice(0, 240).every(index => index < 3));

  camera.lookAt(36, 0, -36);
  scenery.update(camera, tiles, 180, true);
  assert.equal(mesh.geometry.drawRange.count, 240);
  assert.ok(mesh.geometry.index.array.slice(0, 240).every(index => index >= 3 && index < 6));

  scenery.update(camera, tiles, 180);
  assert.equal(mesh.geometry.drawRange.count, 720);
});

function landmarkRoof(materialOptions = {}) {
  const geometry = new BufferGeometry(), indices = [], positions = [];
  for (const [x, y, upward, pitch] of [[0,5,true,0],[3,5,false,0],[6,5,true,.25],[35,5,true,0]]) {
    const start = positions.length / 3;
    positions.push(x-1,y,-36, x+1,y,-36, x,y+pitch,-37);
    for (let i = 0; i < 80; i++) {
      if (upward) indices.push(start,start+1,start+2);
      else indices.push(start,start+2,start+1);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshStandardMaterial(materialOptions));
  mesh.material.name = 'roof_white';
  mesh.userData.group = 'landmarks';
  return mesh;
}

const drawnIndices = mesh => Array.from(mesh.geometry.index.array.slice(0, mesh.geometry.drawRange.count));

test('compact street views omit only horizontal roof backfaces and restore the original order above or at higher settings', () => {
  const tile = new Group(), roof = landmarkRoof(), scenery = new ReplicaSoftwareScenery();
  const camera = new PerspectiveCamera(55,1,.07,2400), tiles = [tile];
  const original = Array.from(roof.geometry.index.array);
  tile.add(roof);
  scenery.prepare(tile);
  camera.position.y = 2;
  scenery.update(camera,tiles,180,true);
  assert.deepEqual(drawnIndices(roof),original.slice(240,720));

  const version = roof.geometry.index.version;
  camera.position.y = 3.23;
  scenery.update(camera,tiles,180,true);
  assert.equal(roof.geometry.index.version,version,'a cached eye move remains below the horizontal faces');
  assert.deepEqual(drawnIndices(roof),original.slice(240,720));

  camera.position.y = 3.8;
  scenery.update(camera,tiles,180,true);
  assert.deepEqual(drawnIndices(roof),original.slice(0,720),'keep the faces before the cached eye can cross the roof');
  camera.position.y = 6;
  scenery.update(camera,tiles,180,true);
  assert.deepEqual(drawnIndices(roof),original.slice(0,720));

  camera.position.y = 2;
  scenery.update(camera,tiles,180,true);
  assert.deepEqual(drawnIndices(roof),original.slice(240,720));
  scenery.update(camera,tiles,180,false);
  assert.deepEqual(drawnIndices(roof),original);
});

test('roof backface compaction leaves mirrored, deformed, two-sided and orthographic draws intact', () => {
  for (const mode of ['mirrored','custom deformation','double-sided','orthographic']) {
    const tile = new Group(), scenery = new ReplicaSoftwareScenery();
    const roof = landmarkRoof(mode==='double-sided'?{side:DoubleSide}:{});
    const camera = mode==='orthographic'?new OrthographicCamera(-44,44,30,-30,.07,2400):new PerspectiveCamera(55,1,.07,2400);
    if(mode==='mirrored')tile.scale.x = -1;
    if(mode==='custom deformation')roof.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.y -= 7.0;');
    };
    const original = Array.from(roof.geometry.index.array);
    tile.add(roof);
    scenery.prepare(tile);
    camera.position.y = 2;
    scenery.update(camera,[tile],180,true);
    assert.ok(drawnIndices(roof).length >= 720,mode);
    assert.deepEqual(drawnIndices(roof).slice(0,720),original.slice(0,720),mode);
  }
});

test('shallow roof faces are culled only below their slopes over the cached eye volume', () => {
  const tile = new Group(), roof = landmarkRoof(), scenery = new ReplicaSoftwareScenery();
  const position = roof.geometry.getAttribute('position');
  position.setY(8, 5.02);
  tile.add(roof);
  const camera = new PerspectiveCamera(55, 1, .07, 2400), tiles = [tile];
  const original = Array.from(roof.geometry.index.array);
  scenery.prepare(tile);

  camera.position.y = 2;
  scenery.update(camera, tiles, 180, true);
  assert.deepEqual(drawnIndices(roof), original.slice(240, 480));
  camera.position.y = 3.2;
  scenery.update(camera, tiles, 180, true);
  assert.deepEqual(drawnIndices(roof), original.slice(240, 480));

  camera.position.y = 3.5;
  scenery.update(camera, tiles, 180, true);
  assert.deepEqual(drawnIndices(roof), original.slice(240, 720));
  camera.position.y = 5.5;
  scenery.update(camera, tiles, 180, true);
  assert.deepEqual(drawnIndices(roof), original.slice(0, 720));
  const rig = new Group();
  rig.position.y = 8;
  rig.add(camera);
  camera.position.y = 1;
  scenery.update(camera, tiles, 180, true);
  assert.deepEqual(drawnIndices(roof), original.slice(0, 720));
  scenery.update(camera, tiles, 180, false, true);
  assert.deepEqual(drawnIndices(roof), original);
});

test('small chase-camera lens changes fit the existing guard and depth changes invalidate it', t => {
  const tile = new Group(), scenery = new ReplicaSoftwareScenery();
  const camera = new PerspectiveCamera(55, 1, .07, 2400);
  const projections = t.mock.method(Frustum.prototype, 'setFromProjectionMatrix');
  tile.add(broadSurface('markings'));
  scenery.prepare(tile);
  const tiles = [tile];
  scenery.update(camera, tiles, 180, true);
  const initial = projections.mock.callCount();
  assert.ok(initial > 0);

  camera.fov += .35;
  camera.updateProjectionMatrix();
  scenery.update(camera, tiles, 180, true);
  assert.equal(projections.mock.callCount(), initial);

  camera.near = .09;
  camera.updateProjectionMatrix();
  scenery.update(camera, tiles, 180, true);
  assert.ok(projections.mock.callCount() > initial);
});

test('a cached compact turn retains geometry that enters the GPU depth range', () => {
  const tile = new Group(), mesh = broadSurface('terrain'), scenery = new ReplicaSoftwareScenery();
  const marker = new Vector3(95,0,-201.65);
  const camera = new PerspectiveCamera(50,1.4,.07,200);
  const actual = new Frustum(), clip = new Matrix4();
  const position = mesh.geometry.getAttribute('position');
  position.setXYZ(0,marker.x,0,marker.z);
  position.setXYZ(1,marker.x+.2,0,marker.z);
  position.setXYZ(2,marker.x,0,marker.z-.4);
  tile.add(mesh);
  scenery.prepare(tile);
  const tiles = [tile];
  const markerInView = () => {
    camera.updateMatrixWorld();
    return actual.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      .containsPoint(marker);
  };

  assert.equal(markerInView(),false);
  scenery.update(camera,tiles,180,true);
  camera.rotation.y=.0205;
  assert.equal(markerInView(),true);
  scenery.update(camera,tiles,180,true);
  assert.equal(mesh.geometry.drawRange.count,240);
});

test('a 70 m Low drive submits a fraction of a street grid and uploads the index only when the visible set changes', () => {
  // 40 x 40 cells of 10 m terrain quads (3,200 triangles, 9,600 indices) laid out like a tile at the downtown start.
  const side = 40, cell = 10, positions = [], indices = [];
  for (let i = 0; i <= side; i++) for (let j = 0; j <= side; j++) positions.push(-200 + i * cell, 0, -200 + j * cell);
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    const a = i * (side + 1) + j, b = a + 1, c = a + side + 1, d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshStandardMaterial());
  mesh.userData.group = 'terrain';
  const tile = new Group();
  tile.add(mesh);
  const scenery = new ReplicaSoftwareScenery(), camera = new PerspectiveCamera(60, 16 / 9, .1, 400);
  camera.position.set(-60, 3, 0);
  camera.rotation.y = -Math.PI / 2; // looking along +x
  scenery.prepare(tile);
  const tiles = [tile]; // the world keeps one stable list between tile changes
  scenery.update(camera, tiles, 180, true);
  const total = indices.length, start = mesh.geometry.drawRange.count;
  assert.ok(start < total * .5, `view cone should drop most of the grid, drew ${start} of ${total}`);
  const version = mesh.geometry.index.version;
  let worst = start;
  // 60 fps steps at 15 m/s: 0.25 m. The cached view must absorb most of them.
  for (let step = 0; step < 280; step++) {
    camera.position.x += .25;
    scenery.update(camera, tiles, 180, true);
    worst = Math.max(worst, mesh.geometry.drawRange.count);
  }
  const uploads = mesh.geometry.index.version - version;
  assert.ok(worst < total * .6, `drive never submits more than 60% of the grid, peak ${worst} of ${total}`);
  assert.ok(uploads <= 70, `index uploads per 280 frames stay bounded, saw ${uploads}`);
});

test('Low trim retains archive IDs across turns, car leases, returns and preset switches', () => {
  const tile = new Group(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  const source = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 3);
  source.userData.group = 'parked';
  tile.add(source);
  const original = new Matrix4().makeTranslation(1,0,-11);
  source.setMatrixAt(0, new Matrix4().makeTranslation(0,0,15));
  source.setMatrixAt(1, original);
  source.setMatrixAt(2, new Matrix4().makeTranslation(2,0,-12));
  const draws = new ReplicaFlatDraws();
  draws.prepare(tile);
  const trim = tile.children.at(-1);
  const update = (active=true,riding=false) => {
    camera.updateMatrixWorld();
    draws.update([tile], new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)), active, riding);
  };
  update();
  assert.equal(source.layers.mask,0);
  assert.equal(trim.count,2);
  const version = trim.instanceMatrix.version;
  update();
  assert.equal(trim.instanceMatrix.version,version);
  source.setMatrixAt(1,new Matrix4().makeScale(0,0,0).copyPosition(original));
  source.instanceMatrix.needsUpdate=true;
  update();
  assert.equal(trim.count,1);
  assert.equal(trim.instanceMatrix.array[14],-12);
  source.setMatrixAt(1,original);
  source.instanceMatrix.needsUpdate=true;
  update();
  assert.equal(trim.count,2);
  assert.equal(trim.instanceMatrix.array[14],-11);
  camera.rotation.y=Math.PI;
  update();
  assert.equal(trim.count,1);
  assert.equal(trim.instanceMatrix.array[14],15);
  update(true,true);
  assert.equal(source.layers.mask,1);
  assert.equal(trim.visible,false);
  update();
  assert.equal(source.layers.mask,0);
  assert.equal(trim.visible,true);
  update(false);
  assert.equal(source.layers.mask,1);
  assert.equal(source.count,3);
  assert.equal(trim.visible,false);
});

test('Low front-face filtering keeps the camera guard and restores both sides for other passes', () => {
  const tile=new Group(), camera=new PerspectiveCamera(55,1,.07,2400);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    -1,-1,-10, 1,-1,-10, 0,1,-10, 100,-1,-10, 101,-1,-10, 100,1,-10,
  ],3));
  const indices=[...Array(100).fill([0,1,2,2,1,0]),...Array(100).fill([3,4,5])].flat();
  geometry.setIndex(indices);
  const mesh=new Mesh(geometry,new MeshStandardMaterial());
  mesh.userData.group='landmarks';
  tile.add(mesh);
  const scenery=new ReplicaSoftwareScenery(),tiles=[tile];
  scenery.prepare(tile);
  const update=(active=true)=>scenery.update(camera,tiles,180,active);
  update();
  assert.equal(mesh.geometry.drawRange.count,300);
  assert.deepEqual([...mesh.geometry.index.array.slice(0,3)],[0,1,2]);
  camera.position.z=-7;
  update();
  assert.equal(mesh.geometry.drawRange.count,600);
  camera.position.z=-20;
  camera.rotation.y=Math.PI;
  update();
  assert.equal(mesh.geometry.drawRange.count,300);
  assert.deepEqual([...mesh.geometry.index.array.slice(0,3)],[2,1,0]);
  update(false);
  assert.equal(mesh.geometry.drawRange.count,indices.length);
  assert.deepEqual([...mesh.geometry.index.array],indices);
});

test('hardware parking filters only the main pass and leaves shadow casters alone', () => {
  const tile = new Group(), camera = new PerspectiveCamera(55, 1, .07, 2400);
  const source = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 2);
  source.userData.group = 'parked';
  source.layers.enable(3);
  source.setMatrixAt(0,new Matrix4().makeTranslation(0,0,-10));
  source.setMatrixAt(1,new Matrix4().makeTranslation(0,0,10));
  const caster = source.clone();
  caster.castShadow = true;
  tile.add(source,caster);
  const draws = new ReplicaFlatDraws();
  draws.prepareParking(tile);
  assert.equal(tile.children.length,3);
  const trim = tile.children.at(-1);
  const view = new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  for(let i=0;i<2;i++){
    draws.cameraParking(tile,view,true);
    assert.equal(trim.count,1);
    assert.equal(trim.instanceMatrix.array[14],-10);
    assert.equal(trim.layers.mask,9);
    assert.equal(caster.layers.mask,9);
    assert.equal(source.layers.mask,0);
    draws.cameraParking(tile,view,false);
    assert.equal(trim.visible,false);
    assert.equal(source.layers.mask,9);
    assert.equal(source.count,2);
    assert.equal(source.instanceMatrix.array[30],10);
  }
  assert.equal(trim.instanceMatrix.version,1);
});
