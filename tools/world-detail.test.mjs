import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {OrthographicCamera, PerspectiveCamera, Scene} from 'three';
      export {Fabric} from './src/world/props';
      export {campuses, WORLD_EDGE, WORLD_WEST} from './src/world/campuses';
      export * from './src/world/civicWorldDetail';
      export * from './src/world/regionalStreetDetail';
      export * from './src/world/regionalVegetation';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {OrthographicCamera, PerspectiveCamera, Scene, Fabric, campuses, WORLD_EDGE, WORLD_WEST, drawCivicBlock, drawCivicGrounds, drawRegionalStreetDetail,
  drawRegionalTree, drawRegionalUnderstory} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function recordGeometry() {
  return {
    tier: 'items', parts: [],
    shape(shape, x, y, z, w, h, d, color, surface = 'paint', yaw = 0, roll = 0, pitch = 0) {
      assert.ok([x, y, z, w, h, d, color, yaw, roll, pitch].every(Number.isFinite));
      assert.ok(w > 0 && h > 0 && d > 0);
      this.parts.push({shape, x, y, z, w, h, d, color, surface, yaw, roll, pitch, tier: this.tier});
    },
    box(...args) { this.shape('box', ...args); },
  };
}

function foliage(software) {
  const recorder = recordGeometry();
  const anchors = [];
  drawRegionalUnderstory(recorder, (x, z, radius) => {
    // Reserve a long route corridor to exercise the placement veto in every quadrant.
    if (Math.abs(z - .17 * x) < 82 + radius) return false;
    anchors.push({x, z, radius});
    return true;
  }, software);
  assert.equal(recorder.tier, 'items');
  return {anchors, parts: recorder.parts};
}

test('understory repeats exactly, covers the regional quadrants, and respects map and route clearance', () => {
  const software = foliage(true);
  const hardware = foliage(false);
  assert.deepEqual(software, foliage(true));
  assert.deepEqual(hardware, foliage(false));
  assert.ok(hardware.parts.length > software.parts.length, 'software spends less on foliage');
  const hardwareAnchors = new Set(hardware.anchors.map(({x, z}) => `${x},${z}`));
  assert.ok(software.anchors.every(({x, z}) => hardwareAnchors.has(`${x},${z}`)), 'the lighter view retains the same primary patches');
  for (const {anchors, parts} of [software, hardware]) {
    const quadrants = new Map();
    for (const {x, z, radius} of anchors) {
      assert.ok(x - radius >= WORLD_WEST && x + radius <= WORLD_EDGE && Math.abs(z) + radius <= WORLD_EDGE);
      const quadrant = `${Math.sign(x)},${Math.sign(z)}`;
      if (Math.abs(x) > 600 && Math.abs(z) > 600) quadrants.set(quadrant, (quadrants.get(quadrant) ?? 0) + 1);
    }
    assert.equal(quadrants.size, 4);
    assert.ok(Math.min(...quadrants.values()) > Math.max(...quadrants.values()) * .5, 'no outer quadrant is neglected');
    for (const part of parts) {
      assert.equal(`${part.shape}/${part.surface}/${part.tier}`, 'crown/paint/detail');
      assert.ok(part.x >= WORLD_WEST && part.x <= WORLD_EDGE && Math.abs(part.z) <= WORLD_EDGE);
      assert.ok(Math.abs(part.z - .17 * part.x) >= 82, 'the emitted crown stays clear of the reserved corridor');
    }
  }
});

test('regional trees retain the existing trunk position and share software foliage shapes', () => {
  const shapes = new Set();
  const colors = new Set();
  for (const [x, z] of [[-1050, 1110], [-416, -1490], [320, 500], [1250, -350]]) {
    for (const seed of [.21, .96]) {
      const recorder = recordGeometry();
      drawRegionalTree(recorder, x, z, 9, 2.6, 0x638554, seed, true);
      const [trunk, canopy] = recorder.parts;
      assert.equal(recorder.tier, 'items');
      assert.equal(trunk.shape, 'taper');
      assert.equal(trunk.x, x);
      assert.equal(trunk.z, z);
      assert.equal(canopy.tier, 'items');
      assert.equal(canopy.x, x);
      assert.equal(canopy.z, z);
      for (const {shape} of recorder.parts) shapes.add(shape);
      if (seed < .5) colors.add(canopy.color);
    }
  }
  assert.deepEqual(shapes, new Set(['taper', 'crown', 'cone']));
  assert.ok(colors.size > 1, 'the same seed renders with distinct regional colors');
});

function roadside(kind, name, width, ax, az, bx, bz) {
  const length = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / length, dz = (bz - az) / length;
  const along = (x, z) => (x - ax) * dx + (z - az) * dz;
  const pointDistance = (x, z) => Math.abs((x - ax) * dz - (z - az) * dx) - width / 2;
  return {kind, name, width, a: {x: ax, z: az}, b: {x: bx, z: bz}, length, along, pointDistance};
}

const examples = [
  [roadside('street', 'Central Avenue', 11, 155, 152, 242, 200), 4.25],
  [roadside('street', 'Park Avenue', 9, 460, 560, 830, 855), 1.7],
  [roadside('trail', 'Coler Trail', 3.4, -1050, 810, -910, 1090), 0],
  [roadside('highway', 'Interstate 49', 24, -1550, 540, -1600, 710), 0],
];

test('roadside geometry stays outside the lane and sidewalk and inside its usable segment', () => {
  for (const [fixture, sidewalk] of examples) for (const software of [true, false]) {
    const recorder = recordGeometry();
    drawRegionalStreetDetail(recorder, [fixture], software);
    assert.ok(recorder.parts.length > 0, `${fixture.name} has roadside details`);
    assert.equal(recorder.tier, 'items');
    const expected = software && fixture.name.startsWith('Coler') ? 'tile/paint/detail' : 'box/paint/detail';
    for (const {shape, x, z, w, d, yaw, pitch, surface, tier} of recorder.parts) {
      if (surface === 'lamp') {
        assert.equal(software, false);
        assert.equal(shape, 'bulb');
      } else assert.equal(`${shape}/${surface}/${tier}`, expected);
      const projectedDepth = d * Math.abs(Math.cos(pitch));
      for (const u of [-w / 2, w / 2]) for (const v of [-projectedDepth / 2, projectedDepth / 2]) {
        const cx = x + u * Math.cos(yaw) + v * Math.sin(yaw);
        const cz = z - u * Math.sin(yaw) + v * Math.cos(yaw);
        assert.ok(fixture.pointDistance(cx, cz) > sidewalk, `${fixture.name} leaves its full sidewalk clear`);
        const position = fixture.along(cx, cz);
        assert.ok(position > 0 && position < fixture.length, `${fixture.name} leaves room at the end of the segment`);
      }
    }
  }
});

test('roadside detail honors lot and nearby-road vetoes and skips short edges', () => {
  const [open] = examples[1];
  const recorder = recordGeometry();
  drawRegionalStreetDetail(recorder, [
    {...open, canPlace: () => false},
    {...open, pointDistance: () => -1},
    roadside('street', 'Short connector', 8, 750, 450, 753, 454),
  ], false);
  assert.equal(recorder.tier, 'items');
  assert.equal(recorder.parts.length, 0);
});

function useCanvasForMaterialSetup(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const pixelData = (width, height) => ({data: new Uint8ClampedArray(width * height * 4)});
  const context = new Proxy({
    createImageData: pixelData,
    getImageData: (_x, _y, width, height) => pixelData(width, height),
    createLinearGradient: () => ({addColorStop() {}}),
  }, {get: (target, name) => target[name] ?? (() => {})});
  Object.defineProperty(globalThis, 'document', {value: {createElement: () => ({getContext: () => context})}, configurable: true});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
}

test('software box faces reuse exact camera samples and recompute when the view or instance list changes', t => {
  useCanvasForMaterialSetup(t);
  const fabric = new Fabric(new Scene(), true);
  fabric.box(0, 2, 0, 2, 3, 2, 0x887755);
  const camera = new PerspectiveCamera(70, 1, .2, 200);
  const aim = (view, x, targetX = 0) => {
    view.position.set(x, 4, 18);
    view.lookAt(targetX, 2, 0);
    view.updateMatrixWorld();
  };
  const stream = (view = camera) => fabric.stream(view.position.x, view.position.z, 180, view);
  aim(camera, -2);
  stream();
  const batch = fabric.buckets.get('box/paint');
  assert.equal(batch.faces[0], 1, 'the negative half of the box faces the first eye');
  const uploaded = batch.pool.instanceMatrix.version;
  let lookups = 0;
  batch.items = new Proxy(batch.items, {
    get(items, key, receiver) {
      if (key === '0') lookups++;
      return Reflect.get(items, key, receiver);
    },
  });
  stream();
  assert.equal(lookups, 0, 'a fixed eye skips orientation work as well as uploads');
  assert.equal(batch.pool.instanceMatrix.version, uploaded);

  aim(camera, 2);
  stream();
  assert.equal(batch.faces[0], 0, 'crossing a box plane exposes the opposite face');
  assert.ok(batch.pool.instanceMatrix.version > uploaded);

  fabric.box(4, 2, 0, 2, 3, 2, 0x887755);
  fabric.stream(camera.position.x, camera.position.z, 180);
  assert.equal(batch.faces[1], -1, 'a camera-free upload has yet to set the new face');
  stream();
  assert.deepEqual([...batch.faces.subarray(0, 2)], [0, 1], 'the same eye orients newly uploaded boxes');

  const ortho = new OrthographicCamera(-20, 20, 15, -15, .2, 200);
  aim(ortho, 2, 4);
  stream(ortho);
  assert.deepEqual([...batch.faces.subarray(0, 2)], [1, 1], 'orthographic orientation uses the view direction');
  aim(ortho, 2, 0);
  stream(ortho);
  assert.deepEqual([...batch.faces.subarray(0, 2)], [0, 0], 'rotating an orthographic view picks a fresh side');
});

test('software masonry shares three-face boxes while camera-free passes and shadows keep complete casters', t => {
  useCanvasForMaterialSetup(t);
  const fabric = new Fabric(new Scene(), true);
  const surfaces = ['brick', 'stone', 'paving'];
  for (const surface of surfaces) fabric.box(0, 2, 0, 2, 3, 4, 0x887755, surface);
  const camera = new PerspectiveCamera(70, 1, .2, 200);
  const aim = x => {
    camera.position.set(x, 4, 18);
    camera.lookAt(0, 2, 0);
    camera.updateMatrixWorld();
    fabric.stream(x, 18, 180, camera);
  };
  aim(-2);
  const batches = surfaces.map(surface => fabric.buckets.get(`box/${surface}`));
  const shared = batches[0].pool.geometry;
  const versions = batches.map(batch => batch.pool.instanceMatrix.version);
  assert.equal(shared.index.count, 18);
  assert.ok(batches.every(batch => batch.faces[0] === 1 && batch.pool.geometry === shared));
  aim(-2);
  assert.deepEqual(batches.map(batch => batch.pool.instanceMatrix.version), versions);
  aim(2);
  assert.ok(batches.every(batch => batch.faces[0] === 0));

  aim(-2);
  fabric.shadows(true);
  aim(-2);
  assert.ok(batches.every(batch => batch.faces[0] === -1 && batch.pool.geometry.index.count === 36));
  for (const batch of batches) {
    assert.deepEqual(batch.pool.instanceMatrix.array.slice(0, 16), batch.items[0].m);
  }
  fabric.shadows(false);
  aim(-2);
  assert.ok(batches.every(batch => batch.faces[0] === 1 && batch.pool.geometry === shared));
  fabric.stream(-2, 18, 180);
  assert.ok(batches.every(batch => batch.faces[0] === -1 && batch.pool.geometry.index.count === 36));
  aim(-2);
  assert.ok(batches.every(batch => batch.faces[0] === 1 && batch.pool.geometry === shared));
});

test('civic art stays in its campus and reuses that site’s software batch types', t => {
  useCanvasForMaterialSetup(t);
  const siteBatches = {
    library: ['box/paint', 'box/stone'],
    amazeum: ['box/paint'],
    commons: ['box/paint', 'box/stone', 'roof/paint'],
    orchards: ['box/paint', 'tile/paint'],
    memorial: ['box/paint', 'tile/paint'],
  };
  for (const [id, originalBatches] of Object.entries(siteBatches)) {
    const campus = campuses[id];
    const fabric = new Fabric(new Scene(), true);
    const shells = campus.blocks.filter(block => block.kind !== 'glass' && block.kind !== 'bathhouse');
    for (const block of shells) assert.equal(drawCivicBlock(fabric, block, campus), true, `${id} has its shell detail`);
    for (const block of campus.blocks.filter(block => !shells.includes(block))) {
      assert.equal(drawCivicBlock(fabric, block, campus), false, `${id} retains its existing entrance or pool house`);
    }
    drawCivicGrounds(fabric, campus);
    assert.equal(fabric.tier, 'items');
    assert.ok(fabric.buckets.size > 0, `${id} emitted detail`);
    for (const batch of fabric.buckets.keys()) assert.ok(originalBatches.includes(batch), `${id} emitted a new batch type ${batch}`);
    for (const chunk of fabric.chunks.values()) for (const {m} of [...chunk.items, ...chunk.detail, ...chunk.mid]) {
      const x = m[12], z = m[14];
      assert.ok(m.every(Number.isFinite), `${id} emitted a valid transform`);
      assert.ok(x >= campus.lot.x0 && x <= campus.lot.x1 && z >= campus.lot.z0 && z <= campus.lot.z1, `${id} is in its lot`);
    }
  }
});

test('High uses only the base building chunks and Ultra swaps the nearby shell',t=>{
  useCanvasForMaterialSetup(t);
  const fabric=new Fabric(new Scene());
  fabric.withRefinement(4,5,70,
    ()=>fabric.box(4,2,5,8,4,7,0x978371),
    ()=>fabric.box(4,2,5,8,4,7,0xcab793));
  assert.equal(fabric.chunks.get('0:0').items.length,1);
  assert.equal(fabric.refinedChunks.get('0:0').items.length,1);
  const get=fabric.refinedChunks.get.bind(fabric.refinedChunks);
  let lookups=0;
  fabric.refinedChunks.get=id=>{
    lookups++;
    return get(id);
  };
  const batch=fabric.buckets.get('box/paint');
  fabric.setSurfaceQuality(true);
  fabric.stream(0,0,265);
  assert.equal(lookups,0,'the default profile never traverses refined architecture');
  assert.equal(batch.pool.count,1);
  assert.equal(batch.items[0],fabric.chunks.get('0:0').items[0]);

  fabric.setRefinedBuildings(true);
  fabric.stream(0,0,385);
  assert.ok(lookups>0);
  assert.equal(batch.pool.count,1);
  assert.equal(batch.items[0],get('0:0').items[0]);
  fabric.stream(100,100,385);
  assert.equal(batch.pool.count,1);
  assert.equal(batch.items[0],fabric.chunks.get('0:0').items[0]);
});
