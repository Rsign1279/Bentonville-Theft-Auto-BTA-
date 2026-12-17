/** Real keyboard theft checks against a production-style replica preview.
 *   VERIFY_URL=http://127.0.0.1:4173 VERIFY_RENDERER=swiftshader \
 *     node tools/verify-replica-vehicle-theft.mjs
 * THEFT_SCENES selects a comma-separated subset. The optional online scene uses
 * the replica lobby harness and its local Worker. OUTPUT_DIR selects screenshots.
 * Set REPLICA_ONLINE_REUSE_LOCAL_WORKER=1 only when ONLINE_PORT already has a local Worker.
 */
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {launch, observe, start, state, url} from './browser.mjs';
import {openReplicaLobby, online} from './replica-online-harness.mjs';

const output = resolve(process.env.OUTPUT_DIR ?? 'artifacts/replica-vehicle-theft');
const scenes = new Set((process.env.THEFT_SCENES ?? 'carjack,break-in,aircraft').split(','));
for (const scene of scenes) {
  assert.ok(['carjack', 'break-in', 'aircraft', 'online'].includes(scene), `Unknown theft scene: ${scene}`);
}
const catalog = JSON.parse(await readFile(new URL('../public/replica/v1/parked-actors.json', import.meta.url)));
const checks = [];
const captures = [];
const results = {};
const failures = [];
const timeout = 90_000;

function ok(condition, message) {
  assert.ok(condition, message);
  checks.push(message);
  console.log('PASS', message);
}

const proof = page => page.evaluate(() => window.__game.theftProof());
const replica = page => page.evaluate(() => window.__game.replicaProof());
const until = (page, predicate, arg) => page.waitForFunction(predicate, arg, {timeout});
const mounted = page => until(page, () => window.__game.debug().inVehicle);
const waitSim = async (page, seconds) => {
  const {simulationSeconds} = await state(page);
  await until(page, target => window.__game.debug().simulationSeconds >= target, simulationSeconds + seconds);
};

async function screenshot(page, name) {
  await page.screenshot({path: resolve(output, name), type: 'jpeg', quality: 89, timeout});
  captures.push(name);
}

async function travel(page, {x, z, yaw}) {
  const arrived = await page.evaluate(pos => window.__game.replicaTravel(pos.x, pos.z, pos.yaw), {x, z, yaw});
  assert.ok(arrived, `Could not stand at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  await until(page, pos => {
    const d = window.__game.debug();
    return Math.hypot(d.x - pos.x, d.z - pos.z) < 4.2 && d.screen === 'playing';
  }, {x, z});
}

function outsideDoor(vehicle, offset = 1.9, side = -1) {
  return {
    x: vehicle.x + side * Math.cos(vehicle.yaw) * offset,
    z: vehicle.z - side * Math.sin(vehicle.yaw) * offset,
    yaw: vehicle.yaw + (side < 0 ? 1 : -1) * Math.PI / 2,
  };
}

async function hold(page, keys, seconds) {
  for (const key of keys) await page.keyboard.down(key);
  try {
    await waitSim(page, seconds);
    return await state(page);
  } finally {
    for (const key of [...keys].reverse()) await page.keyboard.up(key);
  }
}

/** A screenshot per sampled phase, chosen after the real input finishes. Chromium
 * screencast frames carry a wall timestamp, as do the page's animation samples.
 */
async function record(page, perform) {
  const client = await page.context().newCDPSession(page);
  const frames = [];
  let evicted = 0;
  const listener = ({data, metadata, sessionId}) => {
    client.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
    if (!Number.isFinite(metadata.timestamp)) return;
    frames.push({data, at: metadata.timestamp * 1000});
    if (frames.length > 130) { frames.shift(); evicted++; }
  };
  client.on('Page.screencastFrame', listener);
  await client.send('Page.startScreencast', {format: 'jpeg', quality: 88, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1});
  // Root cause of the Pass 28 flake: the first screencast frame can arrive more than a second after startScreencast
  // (measured 440-1090 ms after the carjack's opening phase centre in healthy Pass 29 runs), i.e. after the short
  // opening phase had already passed. Let the screencast deliver steady frames before the real input starts.
  {
    const warmUntil = Date.now() + 10_000;
    while (frames.length < 4 && Date.now() < warmUntil) await page.waitForTimeout(100);
    console.log(`FRAMEDIAG screencast warm: ${frames.length} frames before input`);
  }
  await page.evaluate(() => {
    const samples = [];
    const record = {samples, shots: {}, active: true};
    window.__theftCapture = record;
    function tick() {
      if (!record.active) return;
      const snapshot = window.__game.theftProof();
      const game = window.__game.debug();
      samples.push({at: performance.timeOrigin + performance.now(), phase: snapshot.phase, x: game.x,
        z: game.z});
      // Pass 29: the compositor screencast delivers only a few frames per second on SwiftShader, and a stalled
      // frame left no screencast frame within 1 s of a phase that lasts one to three animation frames. This tick runs
      // after the game's own frame callback in the same task, so the world canvas still holds that frame: keep one
      // JPEG of the real render the first time each phase is seen.
      if (snapshot.phase && !record.shots[snapshot.phase]) {
        try { record.shots[snapshot.phase] = {at: performance.timeOrigin + performance.now(),
          data: document.getElementById('world').toDataURL('image/jpeg', .9).split(',')[1]}; } catch {}
      }
      if (samples.length > 400) samples.shift();
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
  try {
    await perform();
    const {samples, shots} = await page.evaluate(() => {
      const record = window.__theftCapture;
      record.active = false;
      delete window.__theftCapture;
      return {samples: record.samples, shots: record.shots};
    });
    return {samples, async imageFor(phase, name) {
      // Preferred: the world frame kept by the page at the first animation frame of this phase. A blank or tiny
      // JPEG (the canvas buffer had already been cleared) is not accepted.
      const shot = shots[phase];
      if (shot && shot.data.length > 24_000) {
        await writeFile(resolve(output, name), Buffer.from(shot.data, 'base64'));
        captures.push(name);
        console.log(`FRAMEDIAG ${phase}: in-page world frame kept (${Math.round(shot.data.length * .75 / 1024)} KiB)`);
        return true;
      }
      if (shot) console.log(`FRAMEDIAG ${phase}: in-page frame was blank (${shot.data.length} base64 chars), falling back to the screencast`);
      const active = samples.filter(sample => sample.phase === phase);
      if (!active.length || !frames.length) {
        console.log(`FRAMEDIAG ${phase}: no ${active.length ? 'frames' : 'samples'} (samples ${samples.length}, frames ${frames.length}, evicted ${evicted})`);
        return false;
      }
      const center = active[Math.floor(active.length / 2)].at;
      const image = frames.reduce((best, frame) => Math.abs(frame.at - center) < Math.abs(best.at - center) ? frame : best);
      const gap = Math.abs(image.at - center);
      console.log(`FRAMEDIAG ${phase}: nearest frame ${gap.toFixed(0)} ms from the phase centre; ${frames.length} frames kept, ${evicted} evicted, oldest ${(center - frames[0].at).toFixed(0)} ms before the centre, ${active.length} phase samples`);
      if (gap >= 1_000) return false;
      await writeFile(resolve(output, name), Buffer.from(image.data, 'base64'));
      captures.push(name);
      return true;
    }};
  } finally {
    await page.evaluate(() => {if (window.__theftCapture) window.__theftCapture.active = false;}).catch(() => {});
    await client.send('Page.stopScreencast').catch(() => {});
    await client.detach().catch(() => {});
  }
}

async function boot(browser, label, run, quality = 'medium') {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const telemetry = observe(page);
  page.setDefaultTimeout(timeout);
  await page.routeWebSocket('**/*', socket => {
    const address = new URL(socket.url());
    if (address.hostname === '127.0.0.1' && address.origin === new URL(url).origin.replace(/^http/, 'ws')
      && address.searchParams.has('token')) socket.connectToServer();
    else socket.close();
  });
  try {
    await start(page, `?map=replica&verify&quality=${quality}`);
    await until(page, () => window.__game.debug().screen === 'playing'
      && typeof window.__game.theftProof === 'function');
    await page.evaluate(() => window.__game.setHour(14.5));
    results[label] = await run(page);
    telemetry.assertClean();
  } catch (error) {
    console.error('THEFT FAILURE', label, error, await page.evaluate(() => ({
      game: window.__game?.debug?.(), theft: window.__game?.theftProof?.(),
      toast: document.querySelector('[data-ui=toast]')?.textContent,
    })).catch(() => null));
    await page.screenshot({path: resolve(output, `${label}-failure.jpg`), type: 'jpeg', timeout: 8_000}).catch(() => {});
    failures.push({label, error: error.message});
  } finally {
    await page.context().close();
  }
}

async function stealTraffic(page, side, speed, kind, capture) {
  // A mapped downtown traffic corridor with a clear doorway on each side.
  const pose = {x: 820, z: -615.667, yaw: -1.601};
  console.log(`CASE ${kind}, approach side ${side}, starting speed ${speed}`);
  await travel(page, outsideDoor(pose, 2.35, side));
  const before = await state(page);
  const fixture = await page.evaluate(({pose, side, speed, kind}) =>
    window.__game.stageStreetDriver(pose.x, pose.z, pose.yaw, {side, speed, kind, offset: 2.25, passengers: 1}), {pose, side, speed, kind});
  assert.ok(fixture, `Could not arrange the occupied ${kind} at the route fixture`);
  if (capture) {
    const approach = outsideDoor(pose, 2.25, side);
    approach.x -= .9 * Math.sin(pose.yaw);
    approach.z -= .9 * Math.cos(pose.yaw);
    await page.evaluate(p => window.__game.travel(p.x, p.z, p.yaw), approach);
  }
  if (speed) await until(page, start => {
    const moving = window.__game.theftProof().stage;
    return moving?.speed > .3 && Math.hypot(moving.x - start.x, moving.z - start.z) > .12;
  }, fixture);
  const perform = async () => {
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__game.theftProof().phase !== null || window.__game.debug().inVehicle,
      undefined, {timeout: 16_000});
    await mounted(page);
  };
  const recording = capture ? await record(page, perform) : (await perform(), null);
  const [after, completed] = await Promise.all([state(page), proof(page)]);
  ok(after.vehicle === kind && completed.last?.id === fixture.id, `E boards the same occupied ${kind} from side ${side}`);
  ok(after.health === before.health && after.stars > before.stars, 'Carjacking raises wanted without hurting the player');
  ok(completed.last?.driverEjected, 'The existing driver left the target as part of the sequence');
  const exits = completed.drivers.filter(driver => driver.id === fixture.id);
  ok(exits.length === 2 && exits.some(driver => driver.ragdoll || driver.stun > 0),
    'The dazed driver is outside the car and the passenger also bails out');
  ok(completed.last?.side === side, 'The theft route uses the side from which the player approached');
  if (speed) ok(completed.last?.startSpeed > .3, 'A slow-moving occupied vehicle can be taken');
  if (recording) {
    const trace = completed.phases ?? recording.samples;
    const phases = new Set(trace.map(sample => sample.phase));
    ok(['approach', 'opening', 'ejecting', 'boarding'].every(phase => phases.has(phase)),
      'Carjacking completes the walk-up, door opening, driver ejection and boarding');
    const approach = trace.find(sample => sample.phase === 'approach');
    const opening = trace.find(sample => sample.phase === 'opening');
    ok(approach && opening && Math.hypot(approach.x - opening.x, approach.z - opening.z) > .2,
      'The player moves to the door before opening it');
    const doorFrame = await recording.imageFor('opening', 'carjack-1-door.jpg');
    const driverFrame = await recording.imageFor('ejecting', 'carjack-2-driver.jpg');
    assert.ok(doorFrame || driverFrame, 'No real opening or ejection frame was captured');
    await screenshot(page, 'carjack-3-seated.jpg');
  }
  const moving = await hold(page, ['w'], 1.05);
  ok(moving.speed > 1 && moving.odometer > 0, 'The stolen traffic vehicle drives with the normal keyboard controls');
  return {side, startingSpeed: speed, vehicle: after.vehicle, stars: after.stars, odometer: moving.odometer};
}

async function prepareParked(page, id, side = -1) {
  const car = catalog.cars.find(record => record.id === id);
  assert.ok(car, `Mapped parking record ${id} is missing`);
  await travel(page, outsideDoor(car, 1.9, side));
  await until(page, id => window.__game.theftProof().parked?.id === id, id);
  return {...car, appearance: (await proof(page)).parked};
}

async function breakIn(page, id, key, capture) {
  // Record 4 straddles the Museum protection radius. Its nearer street
  // approach is protected while access from the far side is valid.
  if (id === 4) {
    const actor = catalog.cars.find(record => record.id === id);
    await travel(page, outsideDoor(actor));
    await page.keyboard.press('e');
    await waitSim(page, .25);
    ok(!(await state(page)).inVehicle && (await proof(page)).phase === null,
      'The Museum protection radius blocks theft from inside its boundary');
  }
  const car = await prepareParked(page, id, id === 4 ? 1 : -1);
  const before = await state(page);
  await page.keyboard.press('e');
  await until(page, () => window.__game.theftProof().phase === 'choice');
  const whileLocked = await state(page);
  ok(!whileLocked.inVehicle, 'A locked mapped vehicle requires a distinct break-in choice');
  if (capture) await screenshot(page, 'break-in-1-locked.jpg');
  const perform = async () => {
    await page.keyboard.press(key);
    await mounted(page);
  };
  const recording = capture ? await record(page, perform) : (await perform(), null);
  const [after, completed] = await Promise.all([state(page), proof(page)]);
  ok(after.inVehicle && after.vehicle === car.appearance.kind && after.vehicle !== 'Courier' && completed.last?.parkingId === id,
    `The mapped vehicle ${id} keeps its non-Courier model after the break-in`);
  ok(completed.last?.paint === car.appearance.paint && Number.isInteger(completed.last?.paint),
    'The drivable vehicle keeps the parking actor’s paint');
  ok(completed.last?.method === (key === 'f' ? 'window' : 'bypass'), 'The selected break-in method completes');
  ok(after.stars > before.stars, 'Taking a parked vehicle raises wanted');
  if (recording) {
    const shatterFrame = await recording.imageFor('opening', 'break-in-2-window.jpg');
    assert.ok(shatterFrame, 'No real window-break frame was captured');
    await screenshot(page, 'break-in-3-seated.jpg');
  }
  return {id, mapPaint: car.color, paint: completed.last?.paint, vehicle: after.vehicle, stars: after.stars, control: key};
}

async function stealPlane(page, stand, capture) {
  console.log(`CASE ${stand.name}, apron aircraft ${stand.id}`);
  await travel(page, stand.approach);
  await until(page, id => window.__game.replicaProof().vehicles.some(vehicle => vehicle.kind === 'Plane' && vehicle.id === id), stand.id);
  const before = await state(page);
  // Set the verifier's player outside the actual cockpit, ahead of its wing
  // clearance, even if an occupied apron plane has started to taxi.
  const plane = await page.evaluate(id => {
    const plane = window.__game.replicaProof().vehicles.find(vehicle => vehicle.kind === 'Plane' && vehicle.id === id);
    const across = -2.15, forward = 2.48;
    const sin = Math.sin(plane.yaw), cos = Math.cos(plane.yaw);
    const x = plane.x + across * cos + forward * sin;
    const z = plane.z - across * sin + forward * cos;
    window.__game.travel(x, z, Math.atan2(plane.x - x, plane.z - z));
    return plane;
  }, stand.id);
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__game.theftProof().phase !== null || window.__game.debug().inVehicle,
    undefined, {timeout: 16_000});
  // Set takeoff controls as the avatar boards, before a screenshot can give
  // a responding patrol extra time to reach the stand.
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  try {
    await mounted(page);
    const [after, completed, startingPose] = await Promise.all([state(page), proof(page), replica(page)]);
    ok(after.vehicle === 'Plane' && completed.last?.id === plane.id && after.stars >= Math.max(2, before.stars + 1),
      `The apron aircraft at ${stand.name} can be stolen with E and raises wanted`);
    if (stand.occupied) ok(completed.last?.driverEjected, 'The pilot leaves the occupied Thaden plane during theft');
    await waitSim(page, 2.35);
    const airborne = await replica(page);
    ok(airborne.airborne && airborne.height > startingPose.height + 8,
      `The stolen ${stand.name} apron plane rolls and climbs with W and Space`);
    if (capture) await screenshot(page, 'stolen-apron-plane-in-flight.jpg');
    return {site: stand.name, plane: plane.id, groundHeight: startingPose.height, flightHeight: airborne.height};
  } finally {
    await page.keyboard.up('Space');
    await page.keyboard.up('w');
  }
}

async function onlineRace() {
  const lobby = await openReplicaLobby();
  const {host, guest} = lobby;
  try {
    await Promise.all([prepareParked(host, 0), prepareParked(guest, 0)]);
    await Promise.all([host.keyboard.press('e'), guest.keyboard.press('e')]);
    await Promise.all([host, guest].map(page => until(page,
      () => window.__online.state().theft.claimed.length === 1)));
    const [h, g] = await Promise.all([online(host), online(guest)]);
    const shared = h.theft.claimed;
    assert.deepEqual(shared, g.theft.claimed);
    ok(shared.length === 1 && shared[0].source.type === 'parked' && shared[0].source.id === 0,
      'Both peers see one authoritative claim for the contested mapped car');
    await Promise.any([mounted(host), mounted(guest)]);
    const [hostSeat, guestSeat] = await Promise.all([state(host), state(guest)]);
    ok(Number(hostSeat.inVehicle) + Number(guestSeat.inVehicle) === 1,
      'Simultaneous real E presses board exactly one shared vehicle');
    const [hostAfter, guestAfter] = await Promise.all([proof(host), proof(guest)]);
    ok(hostAfter.parked?.id !== 0 && guestAfter.parked?.id !== 0,
      'Neither peer can take a duplicate from the now-empty parking space');
    ok(lobby.errors.length === 0, 'The shared theft had no uncaught browser errors');
    return {model: shared[0].kind, hostBoarded: hostSeat.inVehicle, guestBoarded: guestSeat.inVehicle};
  } finally {
    await lobby.close();
  }
}

await mkdir(output, {recursive: true});
if (scenes.has('online')) {
  try {results.online = await onlineRace();}
  catch (error) {
    console.error('THEFT FAILURE online', error);
    failures.push({label: 'online', error: error.message});
  }
}
if ([...scenes].some(scene => scene !== 'online')) {
  const browser = await launch();
  try {
    if (scenes.has('carjack')) {
      await boot(browser, 'driverSide', page => stealTraffic(page, -1, 0, 'Courier', true));
      await boot(browser, 'oppositeSide', page => stealTraffic(page, 1, 1.35, 'Wagon', false), 'low');
    }
    if (scenes.has('break-in')) {
      await boot(browser, 'breakIn', page => breakIn(page, 4, 'f', true));
      await boot(browser, 'bypass', page => breakIn(page, 1, 'e', false), 'low');
    }
    if (scenes.has('aircraft')) {
      await boot(browser, 'xna', page => stealPlane(page, {
        name: 'XNA', id: 2010, approach: {x: -8130.61, z: 9206.59, yaw: -1.28},
      }, true));
      await boot(browser, 'thaden', page => stealPlane(page, {
        name: 'Thaden Field', id: 2007, occupied: true, approach: {x: -512.85, z: 1518.2, yaw: -1.94},
      }, false), 'low');
    }
  } finally {
    await browser.close();
  }
}
await writeFile(resolve(output, 'result.json'), JSON.stringify({checks, captures, results, failures}, null, 2) + '\n');
console.log(`${checks.length} vehicle theft checks passed`);
if (failures.length) process.exitCode = 1;
