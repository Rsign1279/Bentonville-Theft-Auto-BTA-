import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { frames, launch, observe, start } from './browser.mjs';

// This archive home sits beside the standard residential driveway gallery view.
const tile = '-1_-1';
const doorId = 1265;
const layers = ['architecture', 'parcels'];
const assets = new URL('../public/replica/v1/', import.meta.url);
const read = async name => JSON.parse(await readFile(new URL(name, assets), 'utf8'));
const navigation = await read(`navigation/${tile}.json`);
const door = navigation.doors.find(entry => entry.id === doorId);
assert.equal(door?.kind, 'home', `The surveyed neighborhood entrance ${doorId} is in tile ${tile}`);
for (const layer of layers) {
  const index = await read(`${layer}/index.json`);
  assert.ok(index.tiles[tile]?.near, `The surveyed neighborhood has a ${layer} near payload`);
}

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/replica-baked-artwork');
await mkdir(output, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.setDefaultTimeout(120_000);
const traffic = observe(page);
const fetched = new Set();
page.on('response', response => {
  if (response.ok()) fetched.add(new URL(response.url()).pathname);
});
const captures = [];
const checks = [];
const poses = [];
function pass(label) {
  checks.push(label);
  console.log('PASS', label);
}

async function selectPreset(value) {
  const menu = page.locator('[data-ui="menu"]');
  const waitForPausePage = name => page.waitForFunction(name => {
    const menu = document.querySelector('[data-ui="menu"]');
    return window.__game.debug().screen === 'pause' && !menu?.hidden && menu?.dataset.page === name;
  }, name);
  await page.keyboard.press('p');
  await waitForPausePage('home');
  await menu.locator('button[data-action="settings"]').click();
  await waitForPausePage('settings');
  const preset = menu.getByRole('combobox', { name: 'Graphics preset', exact: true });
  await preset.selectOption(value);
  assert.equal(await preset.inputValue(), value);
  await page.waitForFunction(value => {
    const state = window.__game.debug();
    return state.screen === 'pause' && state.graphicsPreset === value;
  }, value);
  await menu.locator('button[data-action="home"]').click();
  await waitForPausePage('home');
  // The primary menu row includes a decorative CSS arrow in its accessible name.
  const resume = menu.locator('button[data-action="resume"]');
  await resume.waitFor({ state: 'visible' });
  assert.equal((await resume.textContent()).trim(), 'Resume game');
  await resume.click();
  await page.waitForFunction(preset => {
    const state = window.__game.debug();
    return state.screen === 'playing' && state.graphicsPreset === preset;
  }, value);
  await menu.waitFor({ state: 'hidden' });
}

function snapshot() {
  return page.evaluate(id => {
    const game = window.__game;
    const { x, z, hudPrompt, graphicsPreset } = game.debug();
    const { ground, player, supported } = game.spawnProof.camera();
    const { bakedArtwork, resident, room, height, clearance, streaming, groundArtPending } = game.replicaProof();
    return { x, y: player.y, z, hudPrompt, graphicsPreset, ground, supported, bakedArtwork, room,
      height, clearance, streaming, groundArtPending, resident,
      local: resident.find(entry => entry.id === id) };
  }, tile);
}

async function placeAtEntrance() {
  const [x, , z] = door.point;
  const [nx, nz] = door.normal;
  const yaw = Math.atan2(-nx, -nz);
  // The existing verifier hook warms a nearby outdoor test pose. F still owns room entry and exit.
  for (const [offset, across] of [[1.45, 0], [.95, 0], [1.95, 0], [1.45, .6], [1.45, -.6]]) {
    const point = { x: x + nx * offset - nz * across, z: z + nz * offset + nx * across, yaw };
    const arrived = await page.evaluate(({ x, z, yaw }) => window.__game.replicaTravel(x, z, yaw), point);
    if (!arrived) continue;
    await frames(page, 4);
    const current = await snapshot();
    if (current.supported && /Enter building/.test(current.hudPrompt)) return current;
  }
  assert.fail(`The surveyed neighborhood entrance ${doorId} has no usable approach`);
}

async function awaitArtwork(enabled) {
  await page.waitForFunction(({ enabled, tile }) => {
    const proof = window.__game.replicaProof();
    const local = proof?.resident.find(entry => entry.id === tile && entry.lod === 'near');
    const art = proof?.bakedArtwork;
    if (!local?.colliders || !art) return false;
    if (enabled) return art.near.architecture > 0 && art.near.parcels > 0;
    return Object.values(art).every(lod => lod.architecture === 0 && lod.parcels === 0);
  }, { enabled, tile });
  await frames(page, 3);
}

function sameOutside(before, current) {
  assert.equal(current.room, null);
  assert.equal(current.local?.lod, 'near');
  assert.ok(current.local.colliders > 0, 'The surveyed approach retains resident collision');
  assert.equal(current.local.colliders, before.local.colliders, 'The local collision groups survive the preset changes');
  assert.ok(current.supported && Number.isFinite(current.ground), 'Native collision supports the player at the surveyed entrance');
  assert.ok(Math.abs(current.ground - before.ground) < .15, 'The entrance stays on its surveyed floor');
  assert.ok(Math.hypot(current.x - before.x, current.z - before.z) < .55, 'The player stays at the surveyed entrance');
  assert.match(current.hudPrompt, /Enter building/);
}

async function tryDoor(approach) {
  await page.keyboard.press('f');
  await page.waitForFunction(id => window.__game.replicaProof()?.room === id, doorId);
  await page.waitForFunction(() => /Return to the street/.test(window.__game.debug().hudPrompt));
  await page.keyboard.press('f');
  await page.waitForFunction(({ x, z }) => {
    const game = window.__game;
    const here = game.debug();
    return game.replicaProof()?.room === null && Math.hypot(x - here.x, z - here.z) < .55 &&
      /Enter building/.test(here.hudPrompt);
  }, { x: approach.x, z: approach.z });
  sameOutside(approach, await snapshot());
}

async function capture(label, baseline) {
  const current = await snapshot();
  poses.push({ label, ...current });
  sameOutside(baseline, current);
  captures.push({ label, ...current });
  await page.screenshot({ path: resolve(output, `${label}.jpg`), type: 'jpeg', quality: 92 });
}

try {
  await start(page, '?map=replica&verify');
  const skip = page.getByRole('button', { name: /skip intro/i });
  const ready = page.waitForFunction(() => window.__game.debug().screen === 'playing');
  await Promise.race([skip.click().catch(() => {}), ready]);
  await ready;
  const approach = await placeAtEntrance();
  poses.push({ label: 'native-low-approach', ...approach });

  await selectPreset('high');
  await awaitArtwork(true);
  for (const layer of layers) {
    assert.ok(fetched.has(`/replica/v1/${layer}/${tile}.glb`), `High fetched the local ${layer} layer`);
  }
  await capture('01-high', approach);
  pass('The real High preset mounts both baked layers around the surveyed home');

  await selectPreset('low');
  await awaitArtwork(false);
  await capture('02-low', approach);
  pass('The real Low preset releases all resident baked artwork while preserving the supported outdoor pose');
  await tryDoor(approach);
  pass('The existing home enters and exits through real input on Low');

  await selectPreset('high');
  await awaitArtwork(true);
  await capture('03-high-restored', approach);
  pass('Returning to High remounts the baked artwork at the same entrance with collision intact');
  await tryDoor(approach);
  pass('The same home enters and exits through real input after restoring High');
  traffic.assertClean();
  pass('The full preset and doorway sequence produces no page errors or external requests');

  await writeFile(resolve(output, 'result.json'), JSON.stringify({ tile, door: doorId, checks, captures }, null, 2) + '\n');
  console.log(`${checks.length} checks passed`);
} catch (error) {
  const details = await page.evaluate(() => {
    const menu = document.querySelector('[data-ui="menu"]');
    const debug = window.__game?.debug();
    const visibleButtons = [...document.querySelectorAll('button')].filter(button => button.checkVisibility())
      .map(button => ({ action: button.dataset.action, label: button.getAttribute('aria-label'),
        text: button.textContent.trim(), disabled: button.disabled, decoration: getComputedStyle(button, '::after').content }));
    return { screen: debug?.screen, modal: debug?.modal, graphicsPreset: debug?.graphicsPreset,
      menu: { page: menu?.dataset.page, hidden: menu?.hidden }, visibleButtons };
  }).catch(reason => ({ unavailable: String(reason) }));
  await Promise.allSettled([
    writeFile(resolve(output, 'failure.json'), JSON.stringify({ ...details, poses }, null, 2) + '\n'),
    page.screenshot({ path: resolve(output, 'failure.jpg'), type: 'jpeg', quality: 88, timeout: 15_000 }),
  ]);
  console.error('Preset verifier state', JSON.stringify(details));
  throw error;
} finally {
  await browser.close();
}
