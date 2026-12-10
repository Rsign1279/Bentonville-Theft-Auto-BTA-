// Checks the authored GLB car bodies in public/vehicles against the gameplay chassis:
// bounding box in the chassis slot, wheel-arch clearance at full steering lock,
// triangle caps per LOD, the COLOR_0 contract (style id, driver-door weight, AO) and file sizes.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync, statSync} from 'node:fs';
import {build} from 'esbuild';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';

const dir = new URL('../public/vehicles/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

const {outputFiles: [bundle]} = await build({
  entryPoints: [new URL('../src/entities/vehicleShells.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
});
const {bodyStyles, vehicleShellKinds} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);
// Chassis widths of the Rapier profiles (src/entities/remasterVehiclePhysics.ts).
const physics = readFileSync(new URL('../src/entities/remasterVehiclePhysics.ts', import.meta.url), 'utf8');
const chassisWidth = kind => Number(physics.match(new RegExp(`^\\s*${kind}: \\{mass: [^}]*width: ([\\d.]+)`, 'm'))[1]);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});

const styleIds = new Map(manifest.styles.map(s => [s.name, s.id]));
const glassStyles = new Set(['glass', 'lens', 'tail_lens'].map(n => styleIds.get(n)));

// Positions in vehicle space (node transforms from quantization applied), plus COLOR_0 bytes.
async function readMeshes(file) {
  const doc = await io.read(new URL(file, dir).pathname);
  const out = {};
  for (const node of doc.getRoot().listNodes()) {
    const prim = node.getMesh().listPrimitives()[0];
    const m = node.getWorldMatrix();
    const pos = prim.getAttribute('POSITION'), col = prim.getAttribute('COLOR_0');
    const n = pos.getCount(), p = new Float64Array(n * 3), c = col ? new Uint8Array(n * 4) : null;
    const v = [], e = [];
    for (let i = 0; i < n; i++) {
      pos.getElement(i, v);
      p[i * 3] = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
      p[i * 3 + 1] = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
      p[i * 3 + 2] = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
      if (c) {col.getElement(i, e); for (let k = 0; k < 4; k++) c[i * 4 + k] = Math.round(e[k] * 255);}
    }
    out[node.getName()] = {p, c, n, tris: prim.getIndices().getCount() / 3,
      colorType: col?.getComponentType(), colorNormalized: col?.getNormalized(), colorSize: col?.getElementSize()};
  }
  return out;
}

// Round three: extra visual bodies ride on a gameplay chassis (manifest `chassis`); the Pickup is
// drawn for some traffic Wagons. Sprint and GT bodies sit below their collision roof.
const extraBodies = {Pickup: {chassis: 'Wagon', maxLength: 4.85, maxRoof: 1.72}};
const visualRoof = {Sprint: {roof: 1.335, ratio: .315}, GT: {roof: 1.265, ratio: .29}};
const modelKinds = [...vehicleShellKinds, ...Object.keys(extraBodies)];
const chassisOf = kind => extraBodies[kind]?.chassis ?? kind;
const meshes = {};
for (const kind of modelKinds) meshes[kind] = await readMeshes(manifest.kinds[kind].file);
const wheel = await readMeshes(manifest.wheel.file);

test('every gameplay car kind has a body, and the manifest agrees with the files', () => {
  assert.deepEqual(Object.keys(manifest.kinds).sort(), [...modelKinds].sort());
  for (const kind of Object.keys(extraBodies)) assert.equal(manifest.kinds[kind].chassis, extraBodies[kind].chassis);
  for (const kind of modelKinds) {
    const names = Object.keys(meshes[kind]).sort();
    assert.deepEqual(names, ['body_lod0', 'body_lod1', 'glass_lod0', 'glass_lod1'], kind);
    assert.equal(manifest.kinds[kind].bytes, statSync(new URL(manifest.kinds[kind].file, dir)).size, kind);
  }
  assert.deepEqual(Object.keys(wheel).sort(), ['caliper_lod0', 'caliper_lod1', 'wheel_lod0', 'wheel_lod1']);
});

test('files stay inside the download caps', () => {
  for (const kind of modelKinds) {
    const bytes = statSync(new URL(manifest.kinds[kind].file, dir)).size;
    assert.ok(bytes <= 260 * 1024, `${kind} ${bytes} bytes`);
  }
  assert.ok(statSync(new URL('wheel.glb', dir)).size <= 60 * 1024);
});

test('triangle caps per LOD (body + glass)', () => {
  for (const kind of modelKinds) {
    const m = meshes[kind];
    const lod0 = m.body_lod0.tris + m.glass_lod0.tris, lod1 = m.body_lod1.tris + m.glass_lod1.tris;
    assert.ok(lod0 <= 16000, `${kind} lod0 ${lod0}`);
    assert.ok(lod1 <= 4500, `${kind} lod1 ${lod1}`);
    assert.ok(lod1 < lod0 / 2.5, `${kind} lod1 is a real reduction`);
    assert.equal(manifest.kinds[kind].lods[0].tris, lod0);
  }
  assert.ok(wheel.wheel_lod0.tris <= 6000 && wheel.wheel_lod1.tris <= 1500);
});

test('bounding boxes sit in the chassis slot with the roof at gameplay height', () => {
  for (const kind of modelKinds) {
    const spec = bodyStyles[chassisOf(kind)], cw = chassisWidth(chassisOf(kind)), extra = extraBodies[kind], low = visualRoof[kind];
    for (const lod of [0, 1]) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const name of [`body_lod${lod}`, `glass_lod${lod}`]) {
        const {p, n} = meshes[kind][name];
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], p[i * 3 + k]); max[k] = Math.max(max[k], p[i * 3 + k]);
        }
      }
      const label = `${kind} lod${lod}`;
      // mirrors may reach 1.5 cm past the chassis on each side
      assert.ok(max[0] - min[0] <= cw + .03, `${label} width ${max[0] - min[0]}`);
      assert.ok(max[0] - min[0] >= spec.width - .15, `${label} not too narrow`);
      assert.ok(Math.abs(max[0] + min[0]) < .01, `${label} centred in x`);
      assert.ok(max[2] - min[2] <= (extra?.maxLength ?? spec.length + .02), `${label} length ${max[2] - min[2]}`);
      assert.ok(max[2] - min[2] >= spec.length - .1, `${label} not too short`);
      if (low) {
        // a low visual roof inside the gameplay box; proportions of the class
        assert.ok(max[1] >= low.roof - .01 && max[1] <= low.roof + .03, `${label} top ${max[1]} vs visual roof ${low.roof}`);
        assert.ok(max[1] / spec.length <= low.ratio, `${label} height/length ${max[1] / spec.length}`);
      } else if (extra) assert.ok(max[1] >= spec.roof - .02 && max[1] <= extra.maxRoof, `${label} top ${max[1]}`);
      else assert.ok(max[1] >= spec.roof && max[1] <= spec.roof + .08, `${label} top ${max[1]} vs roof ${spec.roof}`);
      assert.ok(min[1] > .08 && min[1] < .25, `${label} ground clearance ${min[1]}`);
    }
  }
});

test('wheels sit at the gameplay wheel centres and clear the arches at full lock', () => {
  const radius = manifest.wheel.radius + .012, half = manifest.wheel.width / 2 + .008;
  for (const kind of modelKinds) {
    const info = manifest.kinds[kind], spec = bodyStyles[chassisOf(kind)];
    assert.equal(info.wheels.length, 4);
    for (const w of info.wheels) {
      assert.ok(Math.abs(Math.abs(w.position[2]) - spec.length * .306) < .002, `${kind} ${w.name} z`);
      assert.ok(Math.abs(w.position[1] - .37) < 1e-6, `${kind} ${w.name} y`);
      assert.ok(Math.abs(w.position[0]) + manifest.wheel.width / 2 <= spec.width / 2, `${kind} ${w.name} inside the body`);
    }
    for (const lod of [0, 1]) {
      const {p, n} = meshes[kind][`body_lod${lod}`];
      for (const w of info.wheels) {
        const steer = w.steers ? [-.56, -.28, 0, .28, .56] : [0];
        for (const travel of [-.03, 0, .03]) for (const a of steer) {
          const cs = Math.cos(a), sn = Math.sin(a);
          for (let i = 0; i < n; i++) {
            const dx = p[i * 3] - w.position[0], dy = p[i * 3 + 1] - w.position[1] - travel, dz = p[i * 3 + 2] - w.position[2];
            const ax = dx * cs - dz * sn, along = dx * sn + dz * cs;
            if (Math.abs(ax) < half && Math.hypot(dy, along) < radius)
              assert.fail(`${kind} lod${lod} ${w.name} touches the body at steer ${a} travel ${travel}: ${[p[i * 3], p[i * 3 + 1], p[i * 3 + 2]].map(x => x.toFixed(3))}`);
          }
        }
      }
    }
  }
});

test('COLOR_0 carries style ids, the driver door weight and baked AO', () => {
  const known = new Set(manifest.styles.map(s => s.id));
  for (const kind of modelKinds) {
    const door = manifest.kinds[kind].door;
    for (const [name, m] of Object.entries(meshes[kind])) {
      assert.equal(m.colorType, 5121, `${kind} ${name} uint8`);
      assert.equal(m.colorNormalized, true);
      assert.equal(m.colorSize, 4);
      let doorVerts = 0, aoMin = 255, aoMax = 0;
      for (let i = 0; i < m.n; i++) {
        const id = m.c[i * 4], g = m.c[i * 4 + 1], ao = m.c[i * 4 + 2];
        assert.ok(known.has(id), `${kind} ${name} unknown style ${id}`);
        assert.equal(glassStyles.has(id), name.startsWith('glass'), `${kind} ${name} style ${id} on the wrong mesh`);
        assert.ok(g === 0 || g === 255, 'door weight is binary');
        if (g) {
          doorVerts++;
          const x = m.p[i * 3], z = m.p[i * 3 + 2];
          assert.ok(x < 0, `${kind} ${name} door vertex on the driver (-x) side`);
          assert.ok(z <= door.frontZ + .12 && z >= door.rearZ - .12, `${kind} ${name} door vertex z ${z}`);
        }
        aoMin = Math.min(aoMin, ao); aoMax = Math.max(aoMax, ao);
      }
      if (name.startsWith('body')) {
        assert.ok(doorVerts > 40, `${kind} ${name} has a driver door (${doorVerts})`);
        assert.ok(aoMin < 100 && aoMax > 230, `${kind} ${name} AO range ${aoMin}..${aoMax}`);
      }
    }
    // hinge on the driver side at the door's leading edge
    assert.ok(door.hinge[0] < -.7 && Math.abs(door.hinge[2] - door.frontZ) < 1e-6, kind);
  }
});

test('licence and credits cover every shipped file', () => {
  const licences = readFileSync(new URL('LICENSES.md', dir), 'utf8');
  assert.match(licences, /CC0/);
  for (const kind of modelKinds) assert.ok(licences.includes(manifest.kinds[kind].file), kind);
  assert.ok(licences.includes('wheel.glb') && licences.includes('manifest.json'));
  const credits = readFileSync(new URL('../tools/cars/CREDITS-fragment.md', import.meta.url), 'utf8');
  assert.match(credits, /CC0/);
});

test('round three: bike.glb holds a road and a mountain bike under 1.2k triangles each, with rider anchors', async () => {
  const bike = manifest.bike;
  assert.ok(bike, 'manifest.bike');
  const bytes = statSync(new URL(bike.file, dir)).size;
  assert.equal(bike.bytes, bytes);
  assert.ok(bytes <= 40 * 1024, `bike ${bytes} bytes`);
  const m = await readMeshes(bike.file);
  assert.deepEqual(Object.keys(m).sort(), ['crank', 'frame_mountain', 'frame_road', 'wheel_mountain', 'wheel_road']);
  for (const trim of ['road', 'mountain']) {
    const t = bike.trims[trim];
    const total = m[t.frame].tris + 2 * m[t.wheel].tris + m.crank.tris;
    assert.ok(total <= 1200, `${trim} ${total} triangles`);
    assert.equal(t.tris.total, total);
    // seat above the bars' grips height minus a hand span, hands ahead of the seat, wheels on the ground
    assert.ok(t.seat[1] > .85 && t.seat[1] < 1.0 && t.seat[2] < 0, `${trim} seat`);
    assert.ok(t.hands.left[0] > 0 && t.hands.right[0] < 0 && t.hands.left[2] > .35, `${trim} hands`);
    assert.ok(Math.abs(t.wheels.front[2] - t.wheels.rear[2] - (trim === 'road' ? .99 : 1.15)) < .01, `${trim} wheelbase`);
    let maxR = 0;
    const {p, n} = m[t.wheel];
    for (let i = 0; i < n; i++) maxR = Math.max(maxR, Math.hypot(p[i * 3 + 1], p[i * 3 + 2]));
    assert.ok(Math.abs(maxR - t.radius) < .006, `${trim} wheel radius ${maxR}`);
    assert.equal(t.wheels.rear[1], t.radius);
    const known = new Set(manifest.styles.map(s => s.id));
    for (const name of [t.frame, t.wheel]) for (let i = 0; i < m[name].n; i++) assert.ok(known.has(m[name].c[i * 4]));
  }
  const licences = readFileSync(new URL('LICENSES.md', dir), 'utf8');
  assert.ok(licences.includes('bike.glb'));
});
