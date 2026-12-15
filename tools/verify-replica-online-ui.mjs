/** Replica online UI rows the other two-browser verifiers do not click: Copy link, mute, report.
 * Local wrangler dev + vite dev (tools/replica-online-harness.mjs), two isolated SwiftShader browsers, ?map=replica. */
import {checker, online, openReplicaLobby} from './replica-online-harness.mjs';

const t = checker();
const lobby = await openReplicaLobby({
  serverPort: Number(process.env.ONLINE_PORT || 8798), webPort: Number(process.env.ONLINE_WEB_PORT || 4674),
});
const {host, guest, code, server, errors} = lobby;
try {
  await host.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await host.bringToFront();
  await host.keyboard.press('z');
  await host.getByRole('button', {name: 'Copy link', exact: true}).click();
  await host.waitForFunction(() => document.body.textContent.includes('Copied'), null, {timeout: 20_000}).catch(() => {});
  const link = await host.evaluate(() => navigator.clipboard.readText());
  t.ok(link === `${new URL(host.url()).origin}/?map=replica&join=${code}`, `Copy link puts the replica join URL on the clipboard (${link})`);
  await host.getByRole('button', {name: 'Copy code', exact: true}).click();
  t.ok(await host.evaluate(() => navigator.clipboard.readText()) === code, 'Copy code puts the share code on the clipboard');

  await guest.evaluate(() => window.__online.chat(6));
  await host.waitForFunction(() => window.__online.state().chat.some(l => l.text === 'Good game'), null, {timeout: 30_000});
  t.ok(true, 'the guest quick chat reaches the host in the replica lobby');
  await host.locator('.bta-players li').nth(1).getByRole('button', {name: 'Mute'}).click();
  await guest.evaluate(() => window.__online.chat(1));
  await host.waitForTimeout(2500);
  const lines = (await online(host)).chat.map(l => l.text);
  t.ok(lines.filter(l => l === 'Good game').length === 1 && !lines.slice(lines.indexOf('Good game') + 1).length, 'after Mute the guest\'s next quick chat is hidden for the host');
  await host.locator('.bta-players li').nth(1).getByRole('button', {name: 'Unmute'}).click();
  await host.locator('.bta-players li').nth(1).getByRole('button', {name: 'Report'}).click();
  await host.getByRole('button', {name: 'Cheating or glitching'}).click();
  await host.waitForTimeout(800);
  t.ok(/"type":"report".*"reason":"cheating"/.test(server.log()), 'Report is logged server-side with its reason from the replica lobby');
  t.ok(errors.length === 0, 'no uncaught page errors' + (errors.length ? `: ${errors[0]}` : ''));
  console.log(`${t.count} checks passed`);
} finally { await lobby.close(); }
