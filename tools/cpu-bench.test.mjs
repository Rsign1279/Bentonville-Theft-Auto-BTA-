// Round seven P0 harness: the fake-GL render of the Low square is real three.js culling
// (GL draw count equals renderer.info.render.calls), positive and the same twice in a row;
// and the Low invariants (section D) still match tools/fixtures/low-invariants.json.
// Regenerate the fixture only on purpose: npm run bench -- --preset low-software,low --write-fixture
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildWorld} from './bench/world.mjs';
import {runView,runInvariants,frameState,prepare,benchViews} from './bench/run.mjs';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/low-invariants.json',import.meta.url),'utf8'));

for(const preset of ['low-software','low']){
  test(`${preset}: fake GL renders the square with stable counts and matches the invariants`,async()=>{
    const w=await buildWorld(preset);
    prepare(w);
    const f=frameState(w);
    // Section D on the fresh world first, exactly as tools/cpu-bench.mjs runs it.
    const invariants=runInvariants(w,f);
    assert.deepEqual(invariants,fixture[preset],`${preset} invariants changed; see tools/fixtures/low-invariants.json`);
    const square=benchViews(w.m).find(v=>v.name==='street-square');
    const a=runView(w,f,square),b=runView(w,f,square);
    assert.ok(a.draws>0&&a.triangles>0,`${preset} square draws ${a.draws}, triangles ${a.triangles}`);
    assert.equal(a.glDraws,a.draws,'fake-GL draw count equals renderer.info.render.calls');
    assert.ok(a.glMatchesInfo&&b.glMatchesInfo);
    assert.equal(b.draws,a.draws,'draws stable across two runs');
    assert.equal(b.triangles,a.triangles,'triangles stable across two runs');
    assert.deepEqual(b.passes,a.passes);
    assert.equal(a.passes.shadow,0,'Low has no shadow pass');
    assert.deepEqual(w.unmeasured,[],`${preset} builds every system headless`);
  });
}
