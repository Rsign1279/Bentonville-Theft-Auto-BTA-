import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Scene, PerspectiveCamera } from 'three';

const esbuild = await import('esbuild').catch(async () => {
  const override = process.env.ESBUILD_MODULE;
  if (!override) throw new Error('winter lights test needs esbuild: run `npm install` in the project root');
  return import(pathToFileURL(override).href);
});

const root = path.resolve(import.meta.dirname, '..');
const entry = path.join(root, 'src/world/squareWinterLights.ts');
const dir = await mkdtemp(path.join(tmpdir(), 'winter-lights-'));
const bundle = path.join(dir, 'squareWinterLights.mjs');
await esbuild.build({
  entryPoints: [entry],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  nodePaths: process.env.NODE_PATH ? [process.env.NODE_PATH] : [],
  logLevel: 'error',
});
const mod = await import(pathToFileURL(bundle).href);
await rm(dir, { recursive: true, force: true });

const { installSquareWinterLights, planWinterLights, WINTER_LIGHTS_CEILING, SQUARE_LAMPS, SQUARE_ARCHES } = mod;

const plan = planWinterLights();
const tierOf = (name) => ({ performance: 0, balanced: 1, cinematic: 2 })[name];

test('an off or daytime update hides the whole installation, including point lights', () => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  const winter = installSquareWinterLights(scene, { quality: 'cinematic' });
  assert.equal(winter.group.visible, false);
  winter.update(.016, 1, 'cinematic', camera);
  assert.equal(winter.group.visible, true);
  assert.equal(winter.group.children.filter(child => child.isPointLight).length, 4);
  winter.update(.016, 0, 'cinematic', camera);
  assert.equal(winter.group.visible, false);
  winter.update(.016, 1, 'cinematic', camera);
  assert.equal(winter.group.visible, true);
  winter.dispose();
});

test('cropped cameras use a smaller bulb batch without mutating the previous pass', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, .07, 2400);
  camera.position.set(0, 22, 103);
  camera.lookAt(0, 2, 6);
  camera.updateMatrixWorld();
  const winter = installSquareWinterLights(scene, { quality: 'cinematic' });
  winter.update(.016, 1, 'cinematic', camera);
  scene.updateMatrixWorld();
  const batch = winter.group.children.find(child => child.isLOD);
  const bulbs = batch.children[0];
  batch.update(camera);
  const full = bulbs.geometry, total = full.instanceCount;
  assert.equal(total, winter.stats.points + winter.stats.halos);

  const cropped = new PerspectiveCamera(8, 1, .07, 160);
  cropped.position.set(24, 5, 60);
  cropped.lookAt(24, 4, 6);
  cropped.updateMatrixWorld();
  batch.update(cropped);
  assert.ok(bulbs.visible && bulbs.geometry.instanceCount < total);
  assert.equal(full.instanceCount, total);

  cropped.lookAt(24, 5, 120);
  cropped.updateMatrixWorld();
  batch.update(cropped);
  assert.equal(bulbs.visible, false);
  batch.update(camera);
  assert.ok(bulbs.visible);
  assert.equal(bulbs.geometry, full);
  winter.dispose();
});

test('plan is deterministic for a fixed seed', () => {
  const a = planWinterLights({ seed: 7 });
  const b = planWinterLights({ seed: 7 });
  assert.deepEqual(a.points, b.points);
  assert.deepEqual(a.pools, b.pools);
  const c = planWinterLights({ seed: 8 });
  assert.notDeepEqual(a.points, c.points);
});

test('per-preset counts are monotonic and inside the stated ceilings', () => {
  for (const tier of [0, 1, 2]) {
    const { points, halos, pools } = plan.counts[tier];
    assert.ok(points <= WINTER_LIGHTS_CEILING.points, `points ${points} over ceiling`);
    assert.ok(halos <= WINTER_LIGHTS_CEILING.halos, `halos ${halos} over ceiling`);
    assert.ok(pools <= WINTER_LIGHTS_CEILING.pools, `pools ${pools} over ceiling`);
    if (tier) {
      assert.ok(points > plan.counts[tier - 1].points);
      assert.ok(pools >= plan.counts[tier - 1].pools);
    }
  }
  assert.ok(plan.counts[0].points >= 500, 'performance preset must still read as wrapped');
});

test('points are ordered by tier so a draw range can slice them', () => {
  let last = 0;
  for (const point of plan.points) {
    assert.ok(point.tier >= last);
    last = point.tier;
  }
  assert.equal(plan.counts[2].points, plan.points.length);
});

test('every point sits above the paving and inside the square block', () => {
  for (const p of plan.points) {
    assert.ok(p.y >= 0.5, `point sunk at y=${p.y}`);
    assert.ok(Math.abs(p.x) <= 47 && Math.abs(p.z) <= 47, `point outside block at ${p.x},${p.z}`);
    assert.ok(p.size > 0.08 && p.size <= 1.0);
    assert.ok(p.gain > 0 && p.gain <= 3.5);
  }
});

test('no two bulbs share a position', () => {
  const seen = new Set();
  for (const p of plan.points) {
    const key = `${p.x.toFixed(3)}|${p.y.toFixed(3)}|${p.z.toFixed(3)}`;
    assert.ok(!seen.has(key), `duplicate bulb at ${key}`);
    seen.add(key);
  }
});

test('every wrapped tree is actually wired: trunk-axis coverage from the foliage export', () => {
  const anchors = plan.anchors;
  assert.ok(anchors.length >= 12);
  for (const trees of ['performance', 'cinematic']) {
    const limit = plan.counts[tierOf(trees)].points;
    const pts = plan.points.slice(0, limit);
    const wrapped = plan.wrappedTrees.filter((t) => t.tier <= tierOf(trees));
    assert.ok(wrapped.length >= 4);
    for (const entry of wrapped) {
      const anchor = anchors.find((a) => a.id === entry.id);
      const near = pts.filter(
        (p) => Math.abs(p.x - anchor.x) < 0.6 && Math.abs(p.z - anchor.z) < 0.6 && p.y > 0.5 && p.y < anchor.limb,
      ).length;
      assert.ok(near >= 12, `${entry.id} has only ${near} trunk bulbs at ${trees}`);
    }
  }
});

test('the plaza four are the trees that survive the performance preset', () => {
  const tier0 = plan.wrappedTrees.filter((t) => t.tier === 0).map((t) => t.id);
  assert.deepEqual(tier0.sort(), ['plaza-ne', 'plaza-nw', 'plaza-se', 'plaza-sw']);
});

test('lamp pools sit under every lamp and never brighter than the lamp itself', () => {
  for (const lamp of SQUARE_LAMPS) {
    const pool = plan.pools.find((p) => Math.abs(p.x - lamp.x) < 0.01 && Math.abs(p.z - lamp.z) < 0.01);
    assert.ok(pool, `no pool under lamp ${lamp.x},${lamp.z}`);
    assert.ok(pool.radius >= 3 && pool.radius <= 5);
    assert.ok(pool.gain > 0.5 && pool.gain <= 1.5, 'lamp pools carry the ground read; keep them under 1.5 so they never clip');
  }
  for (const pool of plan.pools) {
    assert.ok(pool.y >= 0.28 && pool.y < 0.5, 'pools must clear the 0.28 m lawns without floating over the fountain circle');
    assert.ok(pool.radius > 1 && pool.radius < 6);
  }
});

test('every garland sags between two real fixtures and stays on the square', () => {
  const strands = plan.points.filter((p) => p.strandId >= 0);
  assert.ok(strands.length >= 100, `only ${strands.length} garland bulbs`);
  const groups = new Map();
  for (const p of strands) {
    assert.ok(p.strand >= 0 && p.strand <= 1);
    assert.ok(p.y > 3.3 && p.y < 6.5, `garland bulb at y=${p.y}`);
    assert.ok(Math.abs(p.x) <= 28.5 && Math.abs(p.z) <= 28.5, `garland bulb off the square at ${p.x},${p.z}`);
    if (!groups.has(p.strandId)) groups.set(p.strandId, []);
    groups.get(p.strandId).push(p);
  }
  assert.ok(groups.size >= 10, `only ${groups.size} strands`);
  const onFixture = (p) =>
    SQUARE_ARCHES.some((a) => Math.abs(p.z - a.z) < 0.3) ||
    SQUARE_LAMPS.some((l) => Math.hypot(p.x - l.x, p.z - l.z) < 0.3) ||
    plan.anchors.some((a) => Math.hypot(p.x - a.x, p.z - a.z) < 0.3);
  for (const [id, bulbs] of groups) {
    bulbs.sort((a, b) => a.strand - b.strand);
    assert.ok(bulbs.length >= 6, `strand ${id} has ${bulbs.length} bulbs`);
    const y0 = bulbs[0].y;
    const y1 = bulbs[bulbs.length - 1].y;
    const deepest = Math.max(...bulbs.map((b) => y0 + (y1 - y0) * b.strand - b.y));
    assert.ok(deepest > 0.03, `strand ${id} hangs on a straight line, not a catenary`);
    assert.ok(onFixture(bulbs[0]) && onFixture(bulbs[bulbs.length - 1]), `strand ${id} does not start and end on a fixture`);
  }
});

test('real light candidates are bounded to the lamp heads', () => {
  assert.equal(plan.lights.length, SQUARE_LAMPS.length);
  for (const light of plan.lights) {
    assert.ok(light.y > 4 && light.y < 6);
    assert.ok(Math.abs(light.x) <= 28 && Math.abs(light.z) <= 26);
  }
});

test('halos are a strict, small subset of the brightest fixtures', () => {
  assert.ok(plan.halos.length <= WINTER_LIGHTS_CEILING.halos);
  const lampHalos = plan.halos.filter((h) => h.size > 0.8);
  assert.equal(lampHalos.length, SQUARE_LAMPS.length);
  for (const halo of plan.halos) assert.ok(halo.size >= 0.4 && halo.size <= 1.0);
});

test('the cinematic plan fits under the hard ceilings, so nothing is silently truncated', () => {
  assert.equal(plan.points[plan.points.length - 1].tier, 2);
  assert.ok(plan.counts[2].points < WINTER_LIGHTS_CEILING.points, 'cinematic plan must not hit the point ceiling');
  assert.ok(plan.counts[2].halos < WINTER_LIGHTS_CEILING.halos, 'cinematic plan must not hit the halo ceiling');
  assert.equal(plan.counts[2].halos, plan.halos.length);
  assert.equal(plan.counts[2].pools, plan.pools.length);
});
