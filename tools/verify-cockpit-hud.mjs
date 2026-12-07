import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { frames, launch, observe, start, state, url } from './browser.mjs';

const output = resolve(process.env.OUTPUT_DIR || 'artifacts/cockpit-hud');
const mode = process.env.VERIFY_RENDERER || 'swiftshader';
const slot = 'ozark-after-hours.slot.1';
const query = '?verify&padverify&quality=performance';
const report = { url, mode, checks: [], screenshots: [], controller: 'Mocked browser Gamepad API' };
const ui = (page, name) => page.locator(`[data-ui="${name}"]`);
const action = (page, name) => page.locator(`[data-action="${name}"]`);
const proof = page => page.evaluate(() => window.__game.hudProof());

await mkdir(output, { recursive: true });
const browser = await launch(mode);

function pass(name) {
  report.checks.push(name);
  console.log('PASS', name);
}

async function capture(page, name) {
  await page.screenshot({ path: resolve(output, `${name}.png`), timeout: 60000 });
  report.screenshots.push(name);
}

async function gameSave(page, fixture, saved) {
  // Open a genuine save through the title menu. The init script replaces the
  // journal only once, so pagehide and subsequent saves exercise normal storage.
  await page.addInitScript(({ slot, fixture, saved }) => {
    if (sessionStorage.getItem(fixture)) return;
    sessionStorage.setItem(fixture, '1');
    localStorage.setItem(slot, JSON.stringify(saved));
  }, { slot, fixture, saved });
  await page.goto(url + '/' + query, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Continue game', exact: true }).click();
  await page.waitForFunction(() => window.__game.debug().screen === 'playing');
}

async function setPadButton(page, button, down) {
  await page.evaluate(({ button, down }) => window.mockHudPad.setButton(button, down), { button, down });
}

async function tuning(page, expected, tune) {
  await tune();
  await page.waitForFunction(expected =>
    document.querySelector('[data-ui="station"]')?.textContent?.includes(expected), expected);
}

async function dimensions(page, names) {
  return page.evaluate(names => Object.fromEntries(names.map(name => {
    const node = document.querySelector(`[data-ui="${name}"]`);
    const box = node.getBoundingClientRect();
    return [name, { x: box.x, y: box.y, width: box.width, height: box.height,
      right: box.right, bottom: box.bottom, radius: getComputedStyle(node).borderTopLeftRadius }];
  })), names);
}

function fits(box, { width, height }) {
  return box.width > 0 && box.height > 0 && box.x >= -1 && box.y >= -1 &&
    box.right <= width + 1 && box.bottom <= height + 1;
}

function disjoint(a, b) {
  return a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y;
}

function colorPresent(color) {
  const canvas = document.querySelector('[data-ui="mini"]');
  if (!canvas?.width || !canvas.height) return false;
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const expected = color === 'red' ? [255, 129, 125] : [110, 175, 255];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 240 && expected.every((channel, index) => Math.abs(data[i + index] - channel) < 7)) return true;
  }
  return false;
}

const startingFields = {
  version: 1, x: 7, z: 33, yaw: -Math.PI / 2, cash: 525, health: 83, armor: 37,
  hour: 16.15, stars: 0, activities: {}, vehicle: null,
};

let currentPage;
try {
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  currentPage = desktop;
  const desktopEvents = observe(desktop);
  desktop.setDefaultTimeout(60000);
  await desktop.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false }));
    const pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true,
      mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    const mock = { connected: false, setButton(index, down) {
      mock.connected = true;
      buttons[index] = { value: Number(down), pressed: down, touched: down };
    } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [mock.connected ? pad : null] });
    window.mockHudPad = mock;
  });

  await gameSave(desktop, 'hud-foot', startingFields);
  await desktop.waitForFunction(() => window.__game.hudProof().radar?.roads > 0);
  const first = await proof(desktop);
  const initialBoxes = await dimensions(desktop, ['mini', 'navigation', 'stars']);
  assert.equal(first.armor, 37);
  assert.equal((await state(desktop)).armor, 37);
  assert.equal(await ui(desktop, 'meter').getAttribute('aria-valuenow'), '83');
  assert.equal(await ui(desktop, 'armorMeter').getAttribute('aria-valuenow'), '37');
  assert.equal(await ui(desktop, 'readout').isVisible(), false);
  assert.ok(fits(initialBoxes.navigation, desktop.viewportSize()));
  assert.ok(initialBoxes.navigation.x < 100 && initialBoxes.navigation.y > 350);
  assert.ok(Math.abs(initialBoxes.mini.width - initialBoxes.mini.height) < 2);
  assert.ok(initialBoxes.stars.x > 750 && initialBoxes.stars.y < 150);
  const radius = await ui(desktop, 'mini').evaluate(canvas => {
    const value = getComputedStyle(canvas.closest('.oz-map-frame')).borderTopLeftRadius;
    return value.endsWith('%') ? parseFloat(value) / 100 : parseFloat(value) / canvas.clientWidth;
  });
  assert.ok(radius >= .44, `Radar frame must be circular. Radius fraction: ${radius}`);
  pass('Ground-level HUD places a circular radar and real health and armor at lower left, with wanted stars at upper right');
  assert.ok(first.radar.roads > 0 && first.radar.shops > 0 && first.radar.pois > 0 && first.radar.missions > 0,
    `Local roads, shops, places and missions should all draw downtown. Radar: ${JSON.stringify(first.radar)}`);
  assert.equal(first.radar.police, 0);
  assert.equal(first.radar.cones, 0);
  assert.equal(await desktop.evaluate(colorPresent, 'red'), false);
  assert.equal(await desktop.evaluate(colorPresent, 'blue'), false);
  pass('Radar renders nearby roads, shops, points of interest and missions without showing patrols during free roam');
  await capture(desktop, 'hud-on-foot');

  const vehicle = { kind: 'Courier', color: 4178080, damage: 26, odometer: 842.5 };
  await gameSave(desktop, 'hud-courier', { ...startingFields, x: 36, z: 44, yaw: 1.2345, vehicle,
    regional: { fleet: { version: 1, ride: { kind: vehicle.kind, color: vehicle.color, fuel: 21.4, loan: null } } } });
  await ui(desktop, 'readout').waitFor();
  await desktop.waitForFunction(() => window.__game.hudProof().dashboard?.model === 'Courier');
  const mounted = (await proof(desktop)).dashboard;
  assert.equal((await state(desktop)).vehicle, 'Courier');
  assert.equal(mounted.name, 'Prairie Forge Courier');
  assert.equal(mounted.tankLitres, 48);
  assert.ok(Math.abs(mounted.fuelLitres - 21.4) < .1);
  assert.equal(mounted.engineCondition, 74);
  assert.equal(mounted.bodyCondition, 74);
  assert.equal(mounted.damagePercent, 26);
  assert.equal(mounted.topSpeedMph, 69);
  assert.equal(mounted.acceleration, 7.1);
  assert.equal(mounted.handling, 1.08);
  assert.equal(mounted.braking, 9.4);
  assert.match(await ui(desktop, 'vehicle').innerText(), /Prairie Forge Courier/i);
  assert.match(await ui(desktop, 'fuelText').innerText(), /21\.4.*48\s*L/);
  assert.match(await ui(desktop, 'engineText').innerText(), /74/);
  assert.match(await ui(desktop, 'bodyText').innerText(), /74/);
  for (const name of ['topSpeedText', 'accelerationText', 'handlingText', 'brakingText']) {
    assert.match(await ui(desktop, name).innerText(), /[0-9]/, `Dashboard ${name} displays the numeric specification`);
  }
  await capture(desktop, 'hud-dashboard-condition');
  pass('Mounted Courier shows its original name, saved fuel and tank, engine and body condition, and four real specifications');

  await desktop.waitForFunction(() => document.querySelector('[data-ui="track"]')?.textContent?.includes('Americana'));
  assert.match(await ui(desktop, 'track').innerText(), /Americana · Kevin MacLeod/);
  await tuning(desktop, 'GLASSHOUSE', () => desktop.keyboard.press('r'));
  await tuning(desktop, 'HOLLOW FM', () => desktop.keyboard.press('ArrowDown'));
  pass('The live track and artist appear, and keyboard R and Down tune forward and back');

  await tuning(desktop, 'GLASSHOUSE', () => setPadButton(desktop, 2, true));
  await setPadButton(desktop, 2, false);
  await frames(desktop, 2);
  await tuning(desktop, 'HOLLOW FM', () => setPadButton(desktop, 13, true));
  await setPadButton(desktop, 13, false);
  await desktop.evaluate(() => { window.mockHudPad.connected = false; });
  await frames(desktop, 2);
  pass('Xbox X and D-pad Down tune the same stations through the product input loop');

  await desktop.evaluate(() => { window.__game.isolateCollisionFixture(); window.__game.drive(110, 33, -Math.PI / 2, 0); });
  assert.ok(Math.abs((await state(desktop)).speed) < .25, 'Reverse control test starts with a stopped vehicle');
  await desktop.keyboard.down('s');
  try {
    await desktop.waitForFunction(() => window.__game.debug().speed < -.5 &&
      document.querySelector('[data-ui="gear"]')?.textContent === 'R' &&
      Number(document.querySelector('[data-ui="speed"]')?.textContent) > 0);
  } finally {
    await desktop.keyboard.up('s');
  }
  assert.equal(await ui(desktop, 'gear').innerText(), 'R');
  pass('Holding S backs up a stopped car and displays reverse gear while speed stays unsigned on the dashboard');

  // Place the live vehicle clear of traffic and give it real initial velocity;
  // RPM, gear and speed are still derived in the normal physics/render loop.
  await desktop.evaluate(() => { window.__game.isolateCollisionFixture(); window.__game.drive(150, 33, -Math.PI / 2, 15); });
  await desktop.waitForFunction(() => {
    const { dashboard } = window.__game.hudProof();
    return dashboard?.speedMph > 15 && Number(dashboard.gear) > 1 &&
      Number(document.querySelector('[data-ui="speed"]').textContent) === dashboard.speedMph;
  });
  await desktop.keyboard.press('c');
  await desktop.waitForFunction(() => window.__game.debug().cockpit);
  const driving = (await proof(desktop)).dashboard;
  assert.equal(await ui(desktop, 'gear').innerText(), driving.gear);
  await capture(desktop, 'hud-dashboard');
  pass('Speed and automatic gear respond to movement and remain readable inside the cockpit');

  // A real Rapier wall impact consumes armor first. Check immediately when the
  // render observes the changed meter, before any second contact can happen.
  await desktop.evaluate(() => window.__game.drive(82, 47, Math.PI, 38));
  await desktop.waitForFunction(() => {
    const player = window.__game.debug();
    const value = Number(document.querySelector('[data-ui="armorMeter"]').getAttribute('aria-valuenow'));
    return player.armor < 37 && value < 37;
  });
  const impact = await state(desktop);
  assert.ok(impact.armor > 0 && impact.armor < 37 && impact.damage > 0);
  assert.equal(impact.health, 83);
  const saved = await desktop.evaluate(slot => {
    window.__game.save();
    return JSON.parse(localStorage.getItem(slot));
  }, slot);
  assert.equal(saved.armor, impact.armor);
  pass('A physical crash reduces armor before health and preserves the new armor level in the journal');

  await desktop.evaluate(() => window.__game.stress());
  await desktop.waitForFunction(() => {
    const { radar } = window.__game.hudProof();
    return window.__game.debug().stars === 2 && radar?.police >= 2 && radar.cones >= 2 &&
      document.querySelectorAll('[data-ui="stars"] .is-active').length === 2;
  });
  await desktop.waitForFunction(colorPresent, 'red');
  await desktop.waitForFunction(colorPresent, 'blue');
  await capture(desktop, 'hud-pursuit');
  await desktop.emulateMedia({ reducedMotion: 'reduce' });
  await desktop.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await desktop.waitForFunction(colorPresent, 'blue');
  const started = Date.now();
  while (Date.now() - started < 1200) {
    assert.equal(await desktop.evaluate(colorPresent, 'red'), false, 'Reduced motion maintains stable, non-flashing police color');
    await frames(desktop, 2);
  }
  await desktop.evaluate(() => window.__game.wanted(0));
  await desktop.waitForFunction(() => {
    const { radar } = window.__game.hudProof();
    return radar?.police === 0 && radar.cones === 0 &&
      document.querySelectorAll('[data-ui="stars"] .is-active').length === 0;
  });
  pass('Live wanted stars reveal police and sight cones, with real red/blue pixels, a reduced-motion fallback, and clear-off behavior');

  await desktop.evaluate(() => {
    const { x, z } = window.__game.doors.garage;
    window.__game.look(x, z - 1.5, Math.PI);
  });
  await desktop.keyboard.press('f');
  await desktop.waitForFunction(() => window.__game.debug().interior === 'garage');
  await desktop.evaluate(() => window.__game.travel(6276, 6197.1, Math.PI));
  await desktop.waitForFunction(() => window.__game.debug().prompt.includes('motor pool'));
  await desktop.keyboard.press('f');
  await action(desktop, 'fitArmor').waitFor();
  const beforePadding = await state(desktop);
  await action(desktop, 'fitArmor').click();
  await desktop.waitForFunction(() => window.__game.debug().armor === 100);
  assert.equal((await state(desktop)).cash, beforePadding.cash);
  pass('The existing Motor Works desk fits protective padding without cash or a purchase flow');

  await desktop.evaluate(() => window.__game.reset());
  await desktop.keyboard.press('p');
  await desktop.getByRole('button', { name: 'Exhibition races', exact: true }).click();
  await action(desktop, 'race-sprint').click();
  await desktop.waitForFunction(() => window.__game.hudProof().dashboard?.model === 'Bike');
  const bike = (await proof(desktop)).dashboard;
  assert.equal(bike.name, 'Briarwheel Bike');
  assert.equal(bike.fuelLitres, null);
  assert.equal(bike.tankLitres, null);
  assert.equal(bike.engineCondition, null);
  assert.equal(await action(desktop, 'radioNext').isVisible(), false);
  assert.equal(await ui(desktop, 'readout').isVisible(), true);
  pass('The pedal bike keeps its own dashboard without a fictional fuel tank, engine or radio');
  desktopEvents.assertClean();
  await desktop.close();

  const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  currentPage = touch;
  const touchEvents = observe(touch);
  touch.setDefaultTimeout(60000);
  await start(touch, query);
  await touch.evaluate(() => window.__game.look(6, 33, -Math.PI / 2));
  await action(touch, 'hudMap').tap();
  await touch.waitForFunction(() => window.__game.debug().screen === 'map');
  await ui(touch, 'full').tap();
  await touch.waitForFunction(() => window.__game.waypoint() !== null);
  await action(touch, 'mapClose').tap();
  await touch.waitForFunction(() => window.__game.debug().screen === 'playing');
  await action(touch, 'hudSeat').tap();
  await touch.waitForFunction(() => window.__game.debug().vehicle === 'Courier');
  await ui(touch, 'readout').waitFor();
  await tuning(touch, 'GLASSHOUSE', () => action(touch, 'radioNext').tap());
  await tuning(touch, 'HOLLOW FM', () => action(touch, 'radioPrevious').tap());
  const touchBoxes = await dimensions(touch, ['navigation', 'readout', 'mini', 'touchSeat']);
  const mobileViewport = touch.viewportSize();
  assert.ok(Object.values(touchBoxes).every(box => fits(box, mobileViewport)), JSON.stringify(touchBoxes));
  assert.ok(disjoint(touchBoxes.navigation, touchBoxes.readout), `Portrait panels overlap: ${JSON.stringify(touchBoxes)}`);
  assert.ok(disjoint(touchBoxes.touchSeat, touchBoxes.readout), `Seat control covers the dashboard: ${JSON.stringify(touchBoxes)}`);
  for (const name of ['radioNext', 'radioPrevious']) {
    const box = await action(touch, name).boundingBox();
    assert.ok(box && fits({ ...box, right: box.x + box.width, bottom: box.y + box.height }, mobileViewport));
    assert.ok(box.width >= 42 && box.height >= 42, 'Radio buttons have touch-sized targets');
  }
  await capture(touch, 'hud-touch-portrait');
  await touch.setViewportSize({ width: 844, height: 390 });
  await frames(touch, 3);
  const landscapeBoxes = await dimensions(touch, ['navigation', 'readout', 'touchSeat']);
  assert.ok(Object.values(landscapeBoxes).every(box => fits(box, touch.viewportSize())), JSON.stringify(landscapeBoxes));
  assert.ok(disjoint(landscapeBoxes.navigation, landscapeBoxes.readout), JSON.stringify(landscapeBoxes));
  assert.ok(disjoint(landscapeBoxes.touchSeat, landscapeBoxes.readout), `Landscape seat control covers the dashboard: ${JSON.stringify(landscapeBoxes)}`);
  await action(touch, 'hudSeat').tap();
  await touch.waitForFunction(() => !window.__game.debug().inVehicle);
  await ui(touch, 'readout').waitFor({ state: 'hidden' });
  pass('Touch taps open the map and set a waypoint, enter and leave the car, and tune both directions; portrait and landscape panels fit without overlap');

  await touch.setViewportSize({ width: 320, height: 240 });
  await touch.evaluate(() => window.__game.look(6, 33, -Math.PI / 2));
  await action(touch, 'hudSeat').waitFor();
  await frames(touch, 3);
  const compactBoxes = await dimensions(touch, ['task', 'navigation', 'touchSeat']);
  assert.ok(Object.values(compactBoxes).every(box => fits(box, touch.viewportSize())), JSON.stringify(compactBoxes));
  assert.ok(compactBoxes.touchSeat.width >= 44 && compactBoxes.touchSeat.height >= 44);
  assert.ok(disjoint(compactBoxes.task, compactBoxes.touchSeat), JSON.stringify(compactBoxes));
  assert.ok(disjoint(compactBoxes.navigation, compactBoxes.touchSeat), JSON.stringify(compactBoxes));
  await action(touch, 'hudSeat').tap();
  await touch.waitForFunction(() => window.__game.debug().inVehicle);
  await ui(touch, 'readout').waitFor();
  const compactDriving = await dimensions(touch, ['navigation', 'readout', 'touchSeat']);
  assert.ok(Object.values(compactDriving).every(box => fits(box, touch.viewportSize())), JSON.stringify(compactDriving));
  assert.ok(disjoint(compactDriving.navigation, compactDriving.readout), JSON.stringify(compactDriving));
  assert.ok(disjoint(compactDriving.touchSeat, compactDriving.readout), JSON.stringify(compactDriving));
  await action(touch, 'hudSeat').tap();
  await touch.waitForFunction(() => !window.__game.debug().inVehicle);
  pass('Compact 320 × 240 touch controls stay visible and usable beside the radar and dashboard');

  touchEvents.assertClean();
  pass('The desktop and touch sessions produced no browser errors or external requests');
  await touch.close();
  console.log(`${report.checks.length} cockpit HUD browser checks passed`);
} catch (error) {
  console.error(error);
  report.failure = String(error);
  if (currentPage && !currentPage.isClosed()) {
    report.state = await state(currentPage).catch(() => null);
    report.hud = await proof(currentPage).catch(() => null);
    await currentPage.screenshot({ path: resolve(output, 'hud-failure.png'), timeout: 10000 }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await writeFile(resolve(output, 'runtime.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
