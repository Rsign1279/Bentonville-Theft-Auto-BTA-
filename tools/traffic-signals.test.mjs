import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export {Traffic} from './src/systems/traffic';
    export {auditTraffic} from './src/systems/trafficAudit';
    export {RoadGraph, lanePose} from './src/world/roadGraph';
    export {trafficSignalApproach} from './src/world/pursuitRoadRules';
  `, resolveDir: root},
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {Traffic, auditTraffic, RoadGraph, lanePose, trafficSignalApproach} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);
const graph = new RoadGraph();

function stage(lane, progress) {
  const traffic = new Traffic(graph);
  traffic.stage(0, lane, progress);
  for (const other of traffic.cars.slice(1)) {
    other.traffic = false;
    // Traffic slots can respawn when inactive. Reserve them away from the test instead.
    other.occupied = true;
    other.active = false;
  }
  const car = traffic.cars[0];
  return {car, step(at) {traffic.update(1 / 60, car.x, car.z, at);}};
}

test('an ambient driver stops behind the marked approach, shows the brake lamps, and continues on green', () => {
  const west = graph.lanes.find(lane => lane.from === '-36:36' && lane.to === '36:36');
  assert.ok(west);
  const approach = trafficSignalApproach(west.from, west.to);
  assert.ok(approach && approach.forwardX === 1);
  const {car, step} = stage(west, west.len - 24);
  const offset = () => (car.x - approach.x) * approach.forwardX + (car.z - approach.z) * approach.forwardZ;
  for (let frame = 0; frame < 360; frame++) {
    step(frame / 60);
    assert.ok(offset() <= -2.5, 'the nose stays behind the painted crossing');
  }
  assert.ok(offset() > -3 && car.speed < .02 && car.braking, 'the driver waits at the crossing rather than an earlier phantom line');
  for (let frame = 0; frame < 180; frame++) step(8 + frame / 60);
  assert.ok(offset() > 2, 'the driver crosses during the east/west green phase');
});

test('ambient traffic does not wait for a red clock at an unsigned intersection', () => {
  const lane = graph.lanes.find(lane => lane.routable && !lane.highway && Math.abs(lane.dx) > .85 &&
    lane.end.length >= 3 && lane.len > 35 && !trafficSignalApproach(lane.from, lane.to));
  assert.ok(lane);
  const {car, step} = stage(lane, lane.len - 22);
  const end = lanePose(lane, lane.len, lane.width * .23);
  for (let frame = 0; frame < 360; frame++) step(frame / 60);
  assert.ok(car.odometer > 26, 'the reservation clears the junction without waiting for a phantom signal');
  assert.ok(Math.hypot(car.x - end.x, car.z - end.z) > 5);
});

test('synchronized approaches retain the existing 12-car flow across the region', () => {
  const audit = auditTraffic(graph);
  for (const scene of audit.cases) {
    assert.equal(scene.smallestPool, 12, scene.name);
    assert.equal(scene.terminalRouting, 0, scene.name);
    assert.equal(scene.violationAt, null, JSON.stringify(scene));
  }
});
