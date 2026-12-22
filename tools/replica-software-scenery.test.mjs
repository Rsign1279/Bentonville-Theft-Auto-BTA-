import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BoxGeometry, InstancedMesh, BufferGeometry, Float32BufferAttribute, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';

const { outputFiles: [bundle] } = await build({
  stdin: { contents: `export {ReplicaSoftwareScenery} from './src/world/replicaSoftwareScenery';
    export {ReplicaFlatDraws} from './src/world/replicaSceneryBatches';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{ name: 'share-three', setup(bundler) {
    bundler.onResolve({ filter: /^three$/ }, ({path}) => ({path: import.meta.resolve(path), external: true}));
  } }],
});
const { ReplicaSoftwareScenery, ReplicaFlatDraws } = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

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
