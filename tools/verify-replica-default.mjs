/** Default-world verifier: VERIFY_URL=<vite preview of a build with the package staged>. SwiftShader. */
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {launch, url} from './browser.mjs';

if (!existsSync(new URL('../public/replica/v1/manifest.json', import.meta.url))) {
  console.log('SKIP replica package not staged'); process.exit(0);
}
const browser = await launch(process.env.VERIFY_RENDERER || 'swiftshader');
let checked = 0;
const pass = m => { checked++; console.log('PASS', m) };
const world = async (page, target, {block = false, play = false} = {}) => {
  let tiles = 0;
  page.on('response', r => { if (/\/replica\/v1\/tiles\/.*\.(glb|col)$/.test(r.url()) && r.ok()) tiles++ });
  if (block) await page.route('**/replica/v1/manifest.json', route => route.fulfill({status: 404, body: 'nope'}));
  await page.goto(target, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__btaWorld && window.__game, null, {timeout: 120_000});
  if (play) {
    await page.getByRole('button', {name: /Explore in free roam/i}).click();
    await page.waitForFunction(() => window.__game.debug().screen === 'playing', null, {timeout: 120_000});
    await page.waitForTimeout(block || /original/.test(target) ? 8000 : 1000);
    if (!block && !/original/.test(target)) await page.waitForFunction(() => true).then(async () => { for (let i = 0; i < 90 && !tiles; i++) await page.waitForTimeout(1000) });
  }
  return {choice: await page.evaluate(() => window.__btaWorld), tiles};
};
try {
  let page = await browser.newPage();
  let r = await world(page, `${url}/`, {play: true});
  assert.equal(r.choice.map, 'replica'); assert.equal(r.choice.explicit, false); assert.ok(r.tiles > 0, 'replica tiles streamed');
  pass(`bare URL defaults to the replica (${r.choice.reason})`); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/?map=original`, {play: true});
  assert.equal(r.choice.map, 'legacy'); assert.equal(r.choice.explicit, true); assert.equal(r.tiles, 0, 'no replica tiles requested');
  pass('?map=original forces the original map'); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/?map=replica`, {play: true});
  assert.equal(r.choice.map, 'replica'); pass('?map=replica still forces the replica'); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/`, {block: true, play: true});
  assert.equal(r.choice.map, 'legacy'); assert.equal(r.choice.explicit, false); assert.equal(r.tiles, 0, 'no replica tiles requested');
  
  pass(`missing package falls back to the original map (${r.choice.reason})`); await page.close();
  console.log(`${checked} checks passed`);
} finally { await browser.close() }
