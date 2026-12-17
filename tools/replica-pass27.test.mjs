import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');

test('Pass 27 tree variety lives inside the existing instanced pools (no new draws or attributes)',async()=>{
  const source=await read('src/world/replicaNaturalFoliage.ts');
  assert.match(source,/crownA = fract\(dot\(instanceMatrix\[3\]\.xz/,'crossed crowns vary from the instance position');
  assert.match(source,/vMapUv\.x = 1\.0 - vMapUv\.x/,'baked crowns mirror per instance');
  assert.match(source,/cardX = transformed\.x/,'impostor cards get lopsided, leaning silhouettes');
  assert.doesNotMatch(source,/new InstancedMesh\([^)]*variety/i);
});

test('Pass 27 capture mode uses one clear-lane rule and a seeded Math.random on both builds',async()=>{
  const source=await read('tools/capture-replica-realism.mjs');
  assert.match(source,/addInitScript/);
  assert.match(source,/laneClear/);
  assert.match(source,/no moving ground/);
});

test('Pass 27 parcel and roof recolour scripts keep geometry untouched',async()=>{
  for(const file of ['tools/p27-parcel-recolor.mjs','tools/p27-roof-recolor.mjs']){
    const source=await read(file);
    assert.match(source,/COLOR_0/);
    assert.doesNotMatch(source,/setAttribute\('POSITION'|setIndices|createPrimitive/);
  }
});
