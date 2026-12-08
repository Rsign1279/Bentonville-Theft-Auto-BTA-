import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  entryPoints: [new URL('../src/entities/vehicleShells.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {bodyStyles, createVehicleShell, vehicleShellKinds} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);
const chassisWidths = {Courier: 2.02, Wagon: 2.06, Sprint: 1.98, GT: 2.05, Patrol: 2.04};

test('sculpted vehicle variants stay within the chassis slot and triangle budget', () => {
  const silhouettes = new Set();
  for (const kind of vehicleShellKinds) {
    const geometry = createVehicleShell(kind);
    geometry.computeBoundingBox();
    const {max, min} = geometry.boundingBox;
    const spec = bodyStyles[kind];
    assert.ok(max.x - min.x <= chassisWidths[kind] + 1e-5, kind);
    assert.ok(max.z - min.z <= spec.length + 1e-5, kind);
    assert.ok(max.y >= spec.roof && max.y <= spec.roof + .08, kind);
    assert.ok(geometry.index.count / 3 < 1700, kind);
    silhouettes.add([max.x, max.y, max.z].join(','));
    geometry.dispose();
  }
  assert.equal(silhouettes.size, vehicleShellKinds.length);
});

test('bowed glazing faces outwards and material slots stay uniform across seams', () => {
  for (const kind of vehicleShellKinds) {
    const geometry = createVehicleShell(kind);
    const {position, normal, surfaceStyle} = geometry.attributes;
    const directions = new Set();
    for (let index = 0; index < position.count; index++) {
      const [x,y,z] = [normal.getX(index), normal.getY(index), normal.getZ(index)];
      assert.ok(Math.abs(Math.hypot(x,y,z)-1)<.001, `${kind}: vertex ${index}`);
      if (surfaceStyle.getX(index) !== 1) continue;
      if (Math.abs(x) > .7) directions.add(x > 0 ? 'right' : 'left');
      if (z > .55 && position.getZ(index) > 0) directions.add('windshield');
      if (z < -.55 && position.getZ(index) < 0) directions.add('rear glass');
    }
    assert.deepEqual(directions, new Set(['windshield','rear glass','left','right']), kind);
    const indices = geometry.index.array;
    for (let index = 0; index < indices.length; index += 3) {
      const [a,b,c] = indices.subarray(index,index+3);
      const style = surfaceStyle.getX(a);
      assert.equal(surfaceStyle.getX(b), style, `${kind}: triangle ${index / 3}`);
      assert.equal(surfaceStyle.getX(c), style, `${kind}: triangle ${index / 3}`);
    }
    geometry.dispose();
  }
});
