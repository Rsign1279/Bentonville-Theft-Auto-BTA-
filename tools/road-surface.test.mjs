import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Round three, package G: road wear, wet streaks and decals. Medium and up only.
const root = fileURLToPath(new URL('..', import.meta.url));
const { outputFiles: [module] } = await build({
  stdin: {
    contents: `
      export { planRoadDecals, DECAL_CELLS } from './src/world/roadDecals';
      export { setRoadLamps, roadLampStrength, ROAD_LAMP_SITES, WET_SPECULAR_KNEE } from './src/core/remasterRendering';
      export { edges, nodes } from './src/world/mapData';
      export { realismBudget } from './src/core/graphics';
      export { Color } from 'three';
    `,
    resolveDir: root,
  },
  bundle: true, format: 'esm', write: false, loader: { '.json': 'json' },
});
const m = await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const decals = m.planRoadDecals();

test('decal plan is deterministic and sized for streaming', () => {
  const again = m.planRoadDecals();
  assert.equal(again.length, decals.length);
  assert.deepEqual(again.slice(0, 50).map(d => [d.x, d.z, d.cell]), decals.slice(0, 50).map(d => [d.x, d.z, d.cell]));
  assert.ok(decals.length > 300 && decals.length < 20000, `decal count ${decals.length}`);
  const kinds = new Set(decals.map(d => d.kind));
  for (const kind of ['patch', 'seal', 'manhole', 'oil', 'skid', 'scuff']) assert.ok(kinds.has(kind), `no ${kind} decals`);
  const cells = Object.values(m.DECAL_CELLS);
  for (const d of decals) {
    assert.ok(cells.includes(d.cell) && d.cell >= 0 && d.cell < 16, `cell ${d.cell}`);
    assert.ok(d.strength > 0 && d.strength <= 1);
    assert.ok(d.w > .2 && d.d > .2 && d.w < 12 && d.d < 12, `size ${d.w} x ${d.d}`);
    assert.ok(Number.isFinite(d.x + d.z + d.yaw + d.y));
    assert.ok(d.y > .06 && d.y < .09, `decal height ${d.y}`);
  }
});

test('every decal lies fully on its own carriageway, never on a trail', () => {
  const trails = m.edges.filter(e => e.kind === 'trail');
  assert.ok(trails.length > 0);
  for (const d of decals) {
    const { ax, az, bx, bz, width } = d.road;
    const len = Math.hypot(bx - ax, bz - az), ex = (bx - ax) / len, ez = (bz - az) / len;
    const c = Math.cos(d.yaw), s = Math.sin(d.yaw);
    for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
      // Local x is across (w), local z is along (d), rotated by yaw like the road slabs.
      const lx = u * d.w, lz = v * d.d;
      const x = d.x + lx * c + lz * s, z = d.z - lx * s + lz * c;
      const along = (x - ax) * ex + (z - az) * ez, across = (x - ax) * ez - (z - az) * ex;
      if (d.kind === 'scuff') {
        assert.ok(Math.abs(x - (ax + bx) / 2) <= width / 2 + .01 && Math.abs(z - az) <= width / 2 + .01, 'scuff outside its junction box');
        continue;
      }
      assert.ok(Math.abs(across) <= width / 2 - .1 + 1e-6, `${d.kind} at ${d.x.toFixed(1)},${d.z.toFixed(1)} crosses the kerb (${across.toFixed(2)} of ${width / 2})`);
      assert.ok(along >= -1e-6 && along <= len + 1e-6, `${d.kind} runs off its segment`);
    }
  }
});

test('decal ranges come from the world budget and are zero on Low', () => {
  assert.equal(m.realismBudget('low', false, false).world.roadDecalRange, 0);
  assert.equal(m.realismBudget('high', true, false).world.roadDecalRange, 0);
  assert.equal(m.realismBudget('medium', false, false).world.roadDecalRange, 45);
  assert.equal(m.realismBudget('high', false, false).world.roadDecalRange, 90);
  assert.equal(m.realismBudget('ultra', false, false).world.roadDecalRange, 120);
  const props = source('src/world/props.ts');
  assert.match(props, /realismBudget\(presetByTier\[tier\],false,false\)\.world\.roadDecalRange/);
});

test('lamp streak sites are bounded and clear to zero', () => {
  const lamps = Array.from({ length: 12 }, (_, i) => ({ x: i, z: -i, height: 5 + i, color: new m.Color(1, .9, .7) }));
  m.setRoadLamps(lamps, 3);
  assert.equal(m.roadLampStrength(), 1.5);
  m.setRoadLamps([], 1);
  assert.equal(m.roadLampStrength(), 0);
  m.setRoadLamps(lamps.slice(0, 2), -1);
  assert.equal(m.roadLampStrength(), 0);
  assert.equal(m.ROAD_LAMP_SITES, 8);
  assert.ok(m.WET_SPECULAR_KNEE > 0 && m.WET_SPECULAR_KNEE < .2);
});

test('the wet knee keeps reflected light under its ceiling', () => {
  const knee = (luma, cap) => cap * (1 - Math.exp(-luma / cap));
  for (const luma of [0, .01, .05, .2, 1, 5, 50]) {
    const kept = knee(luma, m.WET_SPECULAR_KNEE);
    assert.ok(kept <= m.WET_SPECULAR_KNEE && kept <= luma + 1e-12);
  }
  const rendering = source('src/core/remasterRendering.ts');
  assert.match(rendering, /rmKnee \* \( 1\.0 - exp\( - rmLuma \/ rmKnee \) \)/);
});

test('Low and the software renderer keep the shipped road', () => {
  const props = source('src/world/props.ts');
  // Software forces tier 0; the street material is only picked above tier 0.
  assert.match(props, /const next=\(this\.software\?0:tier\)/);
  assert.match(props, /this\.roadTier>0&&this\.streetRoad\?this\.streetRoad:this\.flatRoad/);
  assert.match(props, /if\(software\)this\.facingBoxes=facingBoxGeometry\(\)\n    else\{/);
  // Decals are a lazy chunk, imported only on a tier above Low.
  assert.match(props, /if\(next>0&&!this\.decals&&!this\.decalsLoading\)\{[\s\S]*?import\('\.\/roadDecals'\)/);
  assert.doesNotMatch(props, /^import (?!type ).*'\.\/roadDecals'/m);
  const rendering = source('src/core/remasterRendering.ts');
  const flat = rendering.slice(rendering.indexOf('const FRAG_FLAT ='), rendering.indexOf('/** Blinn-Phong'));
  assert.doesNotMatch(flat, /rmRoadWear|rmLampStreaks|rmAntiTile/);
});

test('road shaders keep the round-two shader rules', () => {
  const decalsSource = source('src/world/roadDecals.ts');
  for (const call of decalsSource.matchAll(/pow\(([^;]*)/g)) assert.match(call[1], /^\s*clamp\(/, 'unclamped pow in roadDecals');
  const rendering = source('src/core/remasterRendering.ts');
  const road = rendering.slice(rendering.indexOf('const ROAD_PARS ='), rendering.indexOf('const VERT_ROAD ='));
  assert.doesNotMatch(road, /pow\(/);
  assert.match(rendering, /material\.customProgramCacheKey = \(\) => `remaster:\$\{kind\}:\$\{mode\}/);
  assert.match(rendering, /export type SurfaceMode = 'lit' \| 'wet' \| 'lite' \| 'flat' \| 'street' \| 'pbr';/);
});

test('Medium lane paint wears only above Low, with its own program key', () => {
  const props = source('src/world/props.ts');
  assert.match(props, /if\(b\.surface==='marking'&&this\.roadTier>0&&this\.streetMarking\)return this\.streetMarking/);
  assert.match(props, /if\(next>0\)\{this\.streetRoad\?\?=[^\n]*this\.streetMarking\?\?=streetMarkingMaterial\(\)\}/);
  const rendering = source('src/core/remasterRendering.ts');
  const marking = rendering.slice(rendering.indexOf('export function streetMarkingMaterial'), rendering.indexOf('/** String.replace that fails loudly'));
  assert.match(marking, /customProgramCacheKey = \(\) => 'remaster:marking:street:1'/);
  assert.match(marking, /rmMarkingWear\( vRmMark, rmWet \)/);
});

test('the lake mirror fades with range so far shores do not float', () => {
  const water = source('src/world/waterSurfaces.ts');
  assert.match(water, /float mirrorReach=kind<\.5\?1\.0-smoothstep\(40\.0,90\.0,range\):1\.0;/);
  assert.match(water, /reflection=mix\(reflection,probe,probeWeight\*mirrorReach\);/);
  assert.match(water, /reflection=mix\(reflection,captured,inside\*planarWeight\*mirrorReach\);/);
  // The environment map holds the far tree line too: far lake water reads it from above.
  assert.match(water, /max\(ray\.y,\.11\*\(1\.0-mirrorReach\)\)/);
  assert.match(water, /vec3 reflection=reflectedSky\(skyRay,roughness\);/);
});
