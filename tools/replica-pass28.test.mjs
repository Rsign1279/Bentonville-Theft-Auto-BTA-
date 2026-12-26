import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');

test('Pass 28 woodland shaping lives in the existing instanced pools (no new draws or attributes)',async()=>{
  const source=await read('src/world/replicaNaturalFoliage.ts');
  assert.match(source,/compactCrown = kind !== 'detail'/);
  assert.match(source,/groveKeep/);
  assert.match(source,/compactShade/);
  assert.doesNotMatch(source,/new InstancedMesh\([^)]*grove/i);
});

test('Pass 28 aerial captures use one occupancy rule on both builds',async()=>{
  const source=await read('tools/capture-replica-realism.mjs');
  assert.match(source,/aerialCars/);
  assert.match(source,/aerialAttempts/);
});

test('Pass 28 baked-tile tools rewrite colour, materials and instances only',async()=>{
  for(const file of ['tools/p28-parcel-recolor.mjs','tools/p28-brick-restore.mjs']){
    const source=await read(file);
    assert.match(source,/COLOR_0/);
    assert.doesNotMatch(source,/setAttribute\('POSITION'/);
  }
});
