import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Box3, Object3D, Vector3} from 'three';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {roomIds, spaces} from './src/world/interiors';
      export {interiorHeight} from './src/world/interiorDetails';
      export {interiorPlanFor, interiorSolids} from './src/world/interiorPlan';
      export {campusStations} from './src/world/campuses';
      export {SafeZones} from './src/systems/landmarks';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {roomIds, spaces, interiorHeight, interiorPlanFor, interiorSolids, campusStations, SafeZones} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

const expectedRooms = ['shop', 'garage', 'museum', 'diner', 'gym', 'pool', 'home', 'station', 'outfitter',
  'roadhouse', 'lobby', 'precinct', 'commons', 'tigerGym', 'wolverineGym', 'library', 'amazeum', 'thaden'];
const civicActivityRooms = ['commons', 'tigerGym', 'wolverineGym', 'library', 'amazeum'];
const unitBox = new Box3(new Vector3(-.5, -.5, -.5), new Vector3(.5, .5, .5));
const unitSign = new Box3(new Vector3(-.5, -.5, 0), new Vector3(.5, .5, 0));
const transform = new Object3D();

function bounds(unit, x, y, z, w, h, d, yaw, pitch = 0, roll = 0) {
  transform.position.set(x, y, z);
  transform.scale.set(w, h, d);
  transform.rotation.set(pitch, yaw, roll, 'YXZ');
  transform.updateMatrix();
  return unit.clone().applyMatrix4(transform.matrix);
}

test('all 18 rooms have featured furnishings that fit the playable shell', () => {
  assert.deepEqual([...roomIds].sort(), expectedRooms.toSorted());
  for (const room of roomIds) {
    const {w, d} = spaces[room];
    const h = interiorHeight(room);
    const shell = new Box3(new Vector3(-w / 2 - .025, -.025, -d / 2 - .025),
      new Vector3(w / 2 + .025, h + .025, d / 2 + .025));
    const plan = interiorPlanFor(room);
    assert.ok(plan.parts.length >= 8, `${room} has a furnished plan`);
    assert.ok(new Set(plan.parts.map(part => part[0])).size >= 2, `${room} has shaped details`);
    for (const [shape, x, y, z, width, height, depth, tint, yaw = 0, pitch = 0, roll = 0] of plan.parts) {
      assert.ok(['box', 'bevel', 'round', 'cylinder'].includes(shape), `${room} batch shape ${shape}`);
      assert.ok([x, y, z, width, height, depth, yaw, pitch, roll].every(Number.isFinite), `${room} finite geometry`);
      assert.ok(width > 0 && height > 0 && depth > 0, `${room} positive dimensions`);
      assert.ok(Number.isInteger(tint) && tint >= 0 && tint <= 0xffffff, `${room} valid tint`);
      assert.ok(shell.containsBox(bounds(unitBox, x, y, z, width, height, depth, yaw, pitch, roll)),
        `${room} ${shape} at (${x}, ${y}, ${z}) fits the shell`);
    }
    for (const {label, x, y, z, w: width, h: height, yaw = 0} of plan.signs ?? []) {
      assert.ok(label.trim(), `${room} has readable signage`);
      assert.ok([x, y, z, width, height, yaw].every(Number.isFinite) && width > 0 && height > 0);
      assert.ok(shell.containsBox(bounds(unitSign, x, y, z, width, height, 1, yaw)), `${room} sign ${label} fits the shell`);
    }
  }
});

function occupied(regions, x, z, clearance = 0) {
  return regions.some(([left, right, back, front]) => x > left - clearance && x < right + clearance &&
    z > back - clearance && z < front + clearance);
}

function assertAccessible(room, regions, from, goals) {
  const {w, d} = spaces[room];
  const step = .5, inset = .50, padding = .24;
  const x0 = -w / 2 + inset, z0 = -d / 2 + inset;
  const columns = Math.floor((w - 2 * inset) / step) + 1;
  const rows = Math.floor((d - 2 * inset) / step) + 1;
  const cell = ({x, z}) => Math.round((x - x0) / step) + Math.round((z - z0) / step) * columns;
  const queue = [cell(from)];
  const seen = new Set(queue);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i], col = id % columns, row = Math.floor(id / columns);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = col + dc, r = row + dr, neighbor = r * columns + c;
      if (c < 0 || c >= columns || r < 0 || r >= rows || seen.has(neighbor)) continue;
      if (occupied(regions, x0 + c * step, z0 + r * step, padding)) continue;
      seen.add(neighbor);
      queue.push(neighbor);
    }
  }
  for (const goal of goals) assert.ok(seen.has(cell(goal)), `${room} can walk from the door to ${goal.name}`);
}

test('published collision plans preserve the entry lane and paths to each activity', () => {
  assert.deepEqual([spaces.commons.w, spaces.commons.d], [44, 34]);
  for (const room of ['tigerGym', 'wolverineGym']) assert.deepEqual([spaces[room].w, spaces[room].d], [54, 30]);
  for (const room of roomIds) {
    const {w, d, counter} = spaces[room];
    const regions = interiorSolids(room);
    for (const [minX, maxX, minZ, maxZ] of regions) {
      assert.ok([minX, maxX, minZ, maxZ].every(Number.isFinite), `${room} has finite obstacles`);
      assert.ok(minX < maxX && minZ < maxZ, `${room} has ordered obstacles`);
    }
    // Wall-aligned obstacles can extend by the player's clearance beyond the shell.
    const margin = .32;
    for (const [minX, maxX, minZ, maxZ] of interiorPlanFor(room).solids ?? []) {
      assert.ok(-w / 2 - margin <= minX && maxX <= w / 2 + margin && minX < w / 2 && maxX > -w / 2,
        `${room} obstacles fit the width`);
      assert.ok(-d / 2 - margin <= minZ && maxZ <= d / 2 + margin && minZ < d / 2 && maxZ > -d / 2,
        `${room} obstacles fit the depth`);
    }
    const entry = {x: 0, z: d / 2 - 3.5};
    const exit = {name: 'street exit', x: 0, z: d / 2 - .6};
    for (let z = entry.z; z <= exit.z; z += .25) {
      assert.equal(occupied(regions, 0, z, .5), false, `${room} keeps the entrance clear`);
    }
    const stations = (campusStations[room] ?? []).map(station => ({...station, name: station.id}));
    const goals = [exit, {...counter, name: 'service counter'}, ...stations];
    if (room === 'museum') {
      goals.push({name: 'contract print', x: 0, z: -14.5});
      for (let z = -13.8; z <= 14.5; z += .2) {
        assert.equal(occupied(regions, 11.4, z, .12), false, 'Gallery 02 retains the original east-wall stealth route');
      }
    }
    for (const {x, z, name} of goals) {
      assert.equal(occupied(regions, x, z, .24), false, `${room} keeps ${name} clear`);
    }
    assertAccessible(room, regions, entry, goals);
  }
});

test('indoor people use everyday roles and campus interiors keep safe activities available', () => {
  const actions = new Set(['read', 'desk', 'chat', 'work', 'stretch', 'walk']);
  const encounteredRoles = new Set();
  for (const room of roomIds) {
    const {w, d} = spaces[room];
    const plan = interiorPlanFor(room);
    for (const {x, z, yaw = 0, action, to} of plan.people ?? []) {
      assert.ok([x, z, yaw].every(Number.isFinite) && Math.abs(x) < w / 2 && Math.abs(z) < d / 2, `${room} person fits the floor`);
      assert.ok(actions.has(action), `${room} uses an everyday role`);
      encounteredRoles.add(action);
      if (action === 'walk') {
        assert.ok(to, `${room} walking person has an endpoint`);
        assert.equal(to.length, 2);
        assert.ok(to.every(Number.isFinite) && Math.abs(to[0]) < w / 2 && Math.abs(to[1]) < d / 2, `${room} walking endpoint fits the floor`);
        const regions = interiorSolids(room);
        for (let fraction = 0; fraction <= 1; fraction += .125) {
          const px = x + (to[0] - x) * fraction, pz = z + (to[1] - z) * fraction;
          assert.equal(occupied(regions, px, pz, .12), false, `${room} walking person stays clear of furnishings`);
        }
      }
    }
  }
  assert.ok(encounteredRoles.size > 1, 'the room population has multiple ordinary roles');
  const zone = new SafeZones();
  for (const room of civicActivityRooms) {
    const plan = interiorPlanFor(room);
    assert.ok(plan.people?.length, `${room} is populated`);
    assert.ok(campusStations[room]?.length, `${room} retains a positive activity`);
    zone.update(0, spaces[room].x, spaces[room].z, room);
    assert.equal(zone.active, true);
    for (const action of ['greet', 'calm']) assert.equal(zone.allows(action), true, `${room} permits ${action}`);
    for (const action of ['raiseWanted', 'witness', 'combatGear', 'tackle', 'provoke', 'contract', 'relay', 'claim']) {
      assert.equal(zone.allows(action), false, `${room} blocks ${action}`);
    }
  }
  zone.update(0, spaces.thaden.x, spaces.thaden.z, 'thaden');
  assert.equal(zone.active, false, 'the terminal preserves its normal landmark status');
});
