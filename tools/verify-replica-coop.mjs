/** Two-browser replica check of the crew Detour: a hosted co-op mission runs end to end across two
 * isolated browsers on the replica (host plays Raul, guest claims Samantha, both complete their
 * objectives through the real controls and online transport, the mission result is recorded).
 *   node tools/verify-replica-coop.mjs         (needs public/replica/v1 staged, server deps installed)
 * Ports: ONLINE_PORT (8795), ONLINE_WEB_PORT (4661). Everything is local; nothing is deployed. */
import {openReplicaLobby, checker, online} from './replica-online-harness.mjs';

const t = checker();
const lobby = await openReplicaLobby();
const {host, guest} = lobby;
const detour = page => page.evaluate(() => window.__detour.state());
const dismiss = async page => { const back = page.getByRole('button', {name: 'Back to the game'}); if (await back.isVisible()) await back.click(); };

try {
  await host.bringToFront();
  await host.keyboard.press('z');
  for (const id of [0, 1, 2]) await host.locator(`[data-story-start="${id}"]`).waitFor();
  t.ok((await host.locator('[data-story-start]').allTextContents()).join('|') === 'The Bentonville Detour|Signal at Sundown|A Map for the Rain',
    'Replica lobby crew menu offers the Bentonville Detour and the two side stories');
  await host.locator('[data-story-start="0"]').click();
  await host.waitForFunction(() => window.__online.state().story?.snapshot);
  await dismiss(host);

  await guest.bringToFront();
  await guest.waitForFunction(() => window.__online.state().story?.snapshot);
  await guest.keyboard.press('z');
  await guest.locator('[data-story-seat="1"]').click();
  await guest.waitForFunction(() => window.__online.state().story?.lead === 'samantha');
  await dismiss(guest);
  await host.waitForFunction(() => window.__online.state().story?.snapshot?.seat.every(pid => pid > 0));
  const [hc, gc] = [await online(host), await online(guest)];
  t.ok(JSON.stringify(hc.story.snapshot.seat) === JSON.stringify([hc.you, gc.you]) && (await detour(host)).active === 'raul',
    'Host plays Raul and the guest claims Samantha in the same crew run on the replica');
  t.ok(await host.evaluate(() => window.__game.replicaProof().id) === lobby.release && await guest.evaluate(() => window.__game.replicaProof().id) === lobby.release,
    'Both peers run the same verified replica release while the crew mission is active');

  // Late checkpoint of the Market Morning mission, then play it through the real controls.
  await host.evaluate(() => window.__detour.fixture(2));
  await host.waitForFunction(() => window.__detour.state().view.stepId === 'raul-garage');
  await guest.waitForFunction(() => window.__detour?.state()?.view.stepId === 'samantha-garage');
  const garage = await host.evaluate(() => window.__detour.state().view.target);
  t.ok(garage && Math.hypot(garage.x, garage.z) > 300 && Math.hypot(garage.x - 553, garage.z + 905) < 3000, 'Host objective target is anchored on the replica map (not legacy-map metres)');

  async function conversation(page, peer, stepId) {
    await page.bringToFront();
    await page.waitForFunction(stepId => window.__detour.state().view.stepId === stepId, stepId);
    const target = await page.evaluate(() => window.__detour.state().view.target);
    await page.evaluate(({x, z}) => window.__game.replicaTravel(x, z), target);
    await page.waitForFunction(({x, z}) => Math.hypot(window.__game.debug().x - x, window.__game.debug().z - z) < 4, target);
    // The partner sees this player at the objective (server-stamped pose on the replica).
    await peer.waitForFunction(({x, z}) => window.__online.state().players.some(p => Math.hypot(p.x - x, p.z - z) < 5), target);
    await page.keyboard.press('f');
    await page.waitForFunction(() => !!window.__detour.state().view.dialogue);
    const advance = page.getByRole('dialog').getByRole('button', {name: 'Continue', exact: true});
    for (;;) {
      const line = await page.evaluate(() => window.__detour.state().view.dialogue?.text ?? null);
      if (line === null) break;
      await advance.click();
      await page.waitForFunction(line => window.__detour.state().view.dialogue?.text !== line, line);
    }
  }
  await conversation(host, guest, 'raul-garage');
  await host.waitForFunction(() => window.__detour.state().view.kind === 'waiting');
  t.ok((await detour(host)).view.kind === 'waiting', 'Host finishes the Raul garage objective and waits for the crew');
  await conversation(guest, host, 'samantha-garage');
  t.ok((await detour(guest)).view.stepId !== 'samantha-garage', 'Guest finishes the Samantha garage objective');
  await conversation(guest, host, 'open-case');
  t.ok(await guest.evaluate(() => window.__detour.state().view.stepId) !== 'open-case', 'Guest opens the case (second guest objective)');
  await host.bringToFront();
  await host.waitForFunction(() => window.__detour.state().view.stepId === 'two-leads');
  await host.keyboard.press('f');
  await host.waitForFunction(() => window.__detour.state().completed.includes(2));
  t.ok((await detour(host)).completed.includes(2), 'Host completes the joint objective and the mission result is recorded (Market Morning complete)');
  await guest.waitForFunction(() => window.__detour.state().view.missionName === 'Market Morning');
  const result = await detour(guest);
  t.ok(result.view.missionName === 'Market Morning', 'Guest sees the same mission result through the online transport');
  t.ok(lobby.errors.length === 0, `No uncaught browser errors (${lobby.errors.join('; ')})`);
  console.log(`${t.count} co-op checks passed`);
} catch (error) {
  console.error(error);
  for (const [label, page] of [['host', host], ['guest', guest]]) console.error(label, JSON.stringify(await page.evaluate(() => window.__detour?.state()?.view).catch(() => null)));
  console.error(lobby.server.log().slice(-2000));
  process.exitCode = 1;
} finally {
  await lobby.close();
}
