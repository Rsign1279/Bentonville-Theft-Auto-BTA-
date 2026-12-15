/** Two-browser replica check of the shared ambient world (protocol v4): the host's traffic, police and
 * pedestrian snapshots arrive on the guest as puppets in the replica world.
 *   node tools/verify-replica-ambient.mjs      (needs public/replica/v1 staged, server deps installed)
 * Ports: ONLINE_PORT (8795), ONLINE_WEB_PORT (4661). Everything is local; nothing is deployed. */
import {openReplicaLobby, checker, online, game, travel} from './replica-online-harness.mjs';

const t = checker();
const lobby = await openReplicaLobby();
const {host, guest} = lobby;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dist = (a, b) => Math.hypot(a[2] - b[2], a[3] - b[3]);
/** Host rows are [id, kind/form, x, z, yaw] (cars/police) or [id, x, z, yaw] (peds); puppets are [id, form, x, z]. */
const hostRows = (s, group) => group === 'peds' ? s.ambient.last.d.map(r => [r[0], 0, r[1], r[2]]) : (group === 'cars' ? s.ambient.last.c : s.ambient.last.o).map(r => [r[0], r[1], r[2], r[3]]);
const sameIds = (a, b) => a.length === b.length && a.every(r => b.some(q => q[0] === r[0]));
/** Waits until the guest puppets equal the host's last sent snapshot (ids and counts), returns both states. */
async function converged(label, predicate = () => true) {
  const until = Date.now() + 120_000;
  for (;;) {
    const [h, g] = [await online(host), await online(guest)];
    if (h.ambient.last && g.ambient.accepted > 0 && predicate(h, g)
      && ['cars', 'police', 'peds'].every(k => sameIds(hostRows(h, k), g.ambient.puppets[k]))) return {h, g};
    if (Date.now() > until) throw new Error(`${label}: guest puppets never matched the host snapshot\nhost ${JSON.stringify(h.ambient.last)}\nguest ${JSON.stringify(g.ambient.puppets)}`);
    await sleep(500);
  }
}
const within = (h, g, tolerance) => ['cars', 'police', 'peds'].every(k => g.ambient.puppets[k].every(p => {
  const row = hostRows(h, k).find(r => r[0] === p[0]);
  return row && dist(row, p) <= tolerance;
}));

try {
  const proof = await host.evaluate(() => window.__game.replicaProof().id);
  t.ok((await online(host)).isHost && !(await online(guest)).isHost && proof === lobby.release && proof === await guest.evaluate(() => window.__game.replicaProof().id),
    'Host and guest are in one invite-only lobby (share code) and both are playing the same verified replica release');

  // 1. Traffic and pedestrians.
  const {h, g} = await converged('initial', (h, g) => h.ambient.last.c.length > 0 && h.ambient.last.d.length > 0);
  t.ok(h.ambient.sent > 0 && h.ambient.accepted === 0 && g.ambient.accepted > 0 && (await online(host)).ambient.accepted === 0,
    'Host sends ambient snapshots; only the guest applies them (host applied 0)');
  t.ok(g.ambient.cars > 0 && g.ambient.peds > 0 && g.ambient.cars === h.ambient.last.c.length && g.ambient.peds === h.ambient.last.d.length,
    `Guest shows ${g.ambient.cars} traffic and ${g.ambient.peds} pedestrian puppets, the same ids and counts the host sent`);
  await guest.waitForFunction(() => window.__online.state().ambient.suppressed);
  t.ok((await online(guest)).ambient.suppressed, 'Guest suppresses its own traffic and pedestrians while the host feed is fresh (no doubles)');
  const live = await converged('positions');
  t.ok(within(live.h, live.g, 12), 'Every guest puppet sits within 12 m of the host entity position (replica coordinates)');
  const finite = ['cars', 'police', 'peds'].every(k => live.g.ambient.puppets[k].every(p => p.every(Number.isFinite)));
  const spawn = await game(host);
  t.ok(finite && live.g.ambient.puppets.cars.concat(live.g.ambient.puppets.peds).every(p => Math.hypot(p[2] - spawn.x, p[3] - spawn.z) < 400),
    'Puppets are finite and near the shared players in the replica (not legacy-map coordinates)');

  // 2. Police (wanted level on the host).
  await host.evaluate(() => window.__game.wanted(2));
  const police = await converged('police', h => h.ambient.last.o.length > 0);
  t.ok(police.g.ambient.police === police.h.ambient.last.o.length && police.g.ambient.police > 0,
    `Police units reach the guest as puppets (${police.g.ambient.police} police, ids match host)`);
  t.ok(within(police.h, police.g, 12), 'Police puppet positions follow the host units');
  await host.evaluate(() => window.__game.wanted(0));
  await converged('police cleared', h => h.ambient.last.o.length === 0);
  const cleared = await online(guest);
  t.ok(cleared.ambient.police === 0, 'Police puppets disappear on the guest when the host clears the wanted level');

  // 3. The shared area follows the players: move the host along the replica and the puppets follow.
  const before = (await online(guest)).ambient.puppets;
  const idsOf = p => p.cars.concat(p.peds).map(r => `${r[0]}@${Math.round(r[2])},${Math.round(r[3])}`).sort().join();
  // A destination can momentarily hold no traffic or pedestrians, so try known populated replica areas in turn
  // (the original far offset first) and require the puppet set to change and to equal the host snapshot.
  const candidates = [{x: spawn.x - 180, z: spawn.z + 160}, {x: 1000, z: -250}, {x: 557, z: -953}, {x: 1372, z: -17}];
  let dest, moved;
  for (const candidate of candidates) {
    const arrived = await travel(host, candidate.x, candidate.z, 0);
    t.ok(arrived !== undefined, `Host teleports to a far replica position (${candidate.x}, ${candidate.z})`);
    await host.waitForFunction(({x, z}) => Math.hypot(window.__game.debug().x - x, window.__game.debug().z - z) < 8, candidate);
    try {
      const near = h => h.ambient.last.d.concat(h.ambient.last.c).some(r => r.length === 4 ? Math.hypot(r[1] - candidate.x, r[2] - candidate.z) < 160 : Math.hypot(r[2] - candidate.x, r[3] - candidate.z) < 160);
      const state = await converged('moved', near);
      if (idsOf(state.g.ambient.puppets) !== idsOf(before) && state.g.ambient.peds + state.g.ambient.cars > 0) { dest = candidate; moved = state; break; }
    } catch (error) { console.log('destination had no matching snapshot, trying the next area:', String(error.message).split('\n')[0]); }
  }
  t.ok(moved, 'After the host travels, the guest puppet set changes to match the new area and still equals the host snapshot');
  const {x: hx, z: hz} = await game(host);
  t.ok(Math.hypot(hx - dest.x, hz - dest.z) < 8 && await guest.evaluate(() => window.__game.debug().screen) === 'playing',
    'Guest keeps playing the replica locally while receiving the host feed');

  // 4. Host removes the guest: puppets clear and local ambient resumes.
  await host.bringToFront();
  await host.keyboard.press('z');
  await host.locator('.bta-players li').nth(1).getByRole('button', {name: 'Remove', exact: true}).click();
  await guest.waitForFunction(() => window.__online.state().status === 'closed');
  const after = await online(guest);
  t.ok(after.ambient.cars + after.ambient.police + after.ambient.peds === 0 && !after.ambient.suppressed,
    'Closing the lobby clears all puppets and re-enables the guest’s own traffic and pedestrians');
  t.ok(lobby.errors.length === 0, `No uncaught browser errors (${lobby.errors.join('; ')})`);
  console.log(`${t.count} ambient checks passed`);
} catch (error) {
  console.error(error);
  console.error(lobby.server.log().slice(-2000));
  process.exitCode = 1;
} finally {
  await lobby.close();
}
