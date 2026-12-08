import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundle = await build({entryPoints: ['src/world/worldOcclusion.ts'], bundle: true, write: false, format: 'esm'});
const {WorldOcclusion, opaqueBuildingBoxes} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const building = {minX: -3, maxX: 3, minZ: 10, maxZ: 15, bottom: .08, top: 4};
const direction = {x: 0, y: 0, z: 1};

test('only complete far actor bounds disappear behind a solid model face', () => {
  const visibility = new WorldOcclusion([building]);
  visibility.prepare({x: 0, y: 2.8, z: 0}, direction);
  assert.equal(visibility.hidden(0, 1.05, 45, 2.9, 1.1), true);
  assert.equal(visibility.hidden(13, 1.05, 45, 2.9, 1.1), false, 'a visible side remains');
  assert.equal(visibility.hidden(0, 16, 40, 2.9, 1.1), false, 'a visible roof remains');
  assert.equal(visibility.hidden(0, 1.05, 26, 2.9, 1.1), false, 'near actors retain detail');
  assert.equal(visibility.hidden(0, 1.05, -45, 2.9, 1.1), false, 'the wall is behind the target');
  visibility.prepare({x: 11, y: 2.8, z: 0}, direction);
  assert.equal(visibility.hidden(0, 1.05, 45, 2.9, 1.1), false, 'moving around opens the view');
  visibility.prepare({x: 0, y: 2.8, z: 12}, direction);
  assert.equal(visibility.hidden(0, 1.05, 50, 2.9, 1.1), false, 'camera starts inside the solid shell');
});

test('a cull guarantees a real face hit for each bound corner from multiple viewing quadrants', () => {
  const visibility = new WorldOcclusion([building]);
  let hidden = 0;
  for (const eye of [{x: 0, y: 4, z: -14}, {x: -15, y: 3, z: 12}, {x: 13, y: 3, z: 30}]) {
    visibility.prepare(eye, {x: (0 - eye.x) / 20, y: 0, z: (12 - eye.z) / 20});
    for (let x = -100; x <= 100; x += 3) {
      for (let z = -100; z <= 100; z += 3) {
        if (!visibility.hidden(x, 1.2, z, 1.8, 1.2)) continue;
        hidden++;
        for (const cx of [x - 1.8, x + 1.8]) for (const cy of [0, 2.4]) for (const cz of [z - 1.8, z + 1.8]) {
          function crossing(axis, bound) {
            const end = {x: cx, y: cy, z: cz};
            const fraction = (bound - eye[axis]) / (end[axis] - eye[axis]);
            if (fraction <= 0 || fraction >= 1) return false;
            const ix = eye.x + (cx - eye.x) * fraction;
            const iy = eye.y + (cy - eye.y) * fraction;
            const iz = eye.z + (cz - eye.z) * fraction;
            return iy >= building.bottom && iy <= building.top &&
              (axis === 'x' ? iz >= building.minZ && iz <= building.maxZ : ix >= building.minX && ix <= building.maxX);
          }
          assert.ok(crossing('x', building.minX) || crossing('x', building.maxX) ||
            crossing('z', building.minZ) || crossing('z', building.maxZ));
        }
      }
    }
  }
  assert.ok(hidden > 100);
});

test('partial massing and the surroundings of enterable doors never supply occluders', () => {
  const lot = {x: 0, z: 0, w: 10, d: 12, h: 4, style: 'house'};
  const shells = opaqueBuildingBoxes([lot, {...lot, x: 10, label: 'Sample Venue'},
    {...lot, x: 20}, {...lot, x: 30, style: 'museum'}, {...lot, x: 40, style: 'garage'},
    {...lot, x: 50, style: 'retail'}, {...lot, x: 60, style: 'court'}], [{x: 27, z: 0}]);
  assert.deepEqual(shells, [
    {minX: -4.88, maxX: 4.88, minZ: -5.88, maxZ: 5.88, bottom: .08, top: 3.84},
    {minX: 45.12, maxX: 54.88, minZ: -5.88, maxZ: 5.88, bottom: .08, top: 3.84},
  ]);
});
