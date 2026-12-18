import assert from 'node:assert/strict';
import test from 'node:test';
import { buildArchitectureGeometry, indexBuildingSurvey } from './replica-architecture.mjs';
import { architectureKits } from './replica-architectural-kits.mjs';
import { promenadeWindow } from './replica-promenade-block.mjs';

const wallX = 619.8;
const site = { id: 2565, key: 'w912478090', kind: 'shop', type: 'retail', layer: 'buildings',
  roof: 'flat', base: 43, top: 54, eave: 54, area: 2000, width: 1.6,
  rings: [[[570, -915], [wallX, -915], [wallX, -877], [570, -877], [570, -915]]],
  door: [wallX, 43.2, -895], normal: [1, 0] };
const lookup = indexBuildingSurvey([site]);

function bake(points, indices, far, roof = false) {
  const name = far ? 'Roof and wall tones' : roof ? 'Survey roof' : 'Facade and footing';
  const group = far ? 'skyline' : 'buildings';
  return buildArchitectureGeometry({
    nodes: [{ mesh: 0, extras: { group } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name }],
  }, i => i ? indices : points, lookup, far);
}

function pointsFor(batch, style) {
  const points = [];
  for (const { origin, surfaces } of batch.cells.values()) {
    const data = surfaces.get(style)?.position ?? [];
    for (let i = 0; i < data.length; i += 3) points.push(origin.map((value, axis) => value + data[i + axis]));
  }
  return points;
}

test('the four A Street Promenade volumes have independent keyed material and glazing profiles', () => {
  const kits = [2565, 2566, 2567, 2892].map(id => architectureKits.get(id));
  assert.equal(new Set(kits.map(({promenade}) => promenade)).size, 4);
  assert.equal(new Set(kits.map(({roofColor}) => roofColor)).size, 4);
  assert.equal(new Set(kits.map(({roofTreatment}) => roofTreatment)).size, 3);
  assert.ok(kits.every(({key, inset}) => /^w\d+$/.test(key) && inset >= .23));
  assert.deepEqual(promenadeWindow('workrooms', -3, 1), promenadeWindow('workrooms', 2, 1));
  assert.ok(promenadeWindow('workrooms', 3, 1).sill > promenadeWindow('showroom', 3, 1).sill);
});

test('Promenade facade glazing keeps depth in near LOD and stays clear of the measured entrance', () => {
  const positions = [wallX,43,-877, wallX,43,-915, wallX,54,-915, wallX,54,-877];
  const triangles = [0,1,2,0,2,3];
  const near = bake(positions, triangles, false);
  const far = bake(positions, triangles, true);
  const glass = pointsFor(near.batch, 'glass');
  const distance = architectureKits.get(site.id).inset;
  assert.deepEqual(near.sourceNodes, [0]);
  assert.deepEqual(near.sourceCuts, {});
  assert.ok(near.batch.kitWallSites.has(site.id));
  assert.ok(near.batch.glazed > 6 && glass.length > 6);
  assert.ok(glass.every(([x,y,z])=>Math.abs(wallX-x-distance)<.001 && (y>45.88||Math.abs(z+895)>1)));
  assert.ok(far.batch.kitWallSites.has(site.id));
  assert.ok(far.batch.faces < near.batch.faces);
});

test('Promenade planted roof courts maintain the surveyed roof edge and collision height in both LODs', () => {
  const positions = [573,54,-912, 573,54,-881, 617,54,-881];
  for (const far of [false,true]) {
    const {batch, sourceNodes} = bake(positions, [0,1,2], far, true);
    assert.deepEqual(sourceNodes, [0]);
    assert.ok(batch.roofWells.has(site.id));
    const court = pointsFor(batch, 'flat');
    assert.ok(court.some(([,y])=>y<53.55));
    assert.ok(court.every(([x,y,z])=>x>=573&&x<=617&&z>=-912&&z<=-881&&y<=54));
    assert.ok(batch.faces <= 42);
  }
});
