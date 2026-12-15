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
const world = async (page, target, {block = false} = {}) => {
  if (block) await page.route('**/replica/v1/manifest.json', route => route.fulfill({status: 404, body: 'nope'}));
  await page.goto(target, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__btaWorld && window.__game, null, {timeout: 120_000});
  return page.evaluate(() => ({choice: window.__btaWorld, search: location.search, proof: !!window.__game.replicaProof?.()}));
};
try {
  let page = await browser.newPage();
  let r = await world(page, `${url}/`);
  assert.equal(r.choice.map, 'replica'); assert.match(r.search, /map=replica/);
  pass(`bare URL defaults to the replica (${r.choice.reason})`); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/?map=original`);
  assert.equal(r.choice.map, 'legacy'); assert.equal(r.choice.explicit, true); assert.equal(r.proof, false);
  pass('?map=original forces the original map'); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/?map=replica`);
  assert.equal(r.choice.map, 'replica'); pass('?map=replica still forces the replica'); await page.close();

  page = await browser.newPage();
  r = await world(page, `${url}/`, {block: true});
  assert.equal(r.choice.map, 'legacy'); assert.equal(r.choice.explicit, false); assert.equal(r.proof, false);
  assert.doesNotMatch(r.search, /map=replica/);
  pass(`missing package falls back to the original map (${r.choice.reason})`); await page.close();
  console.log(`${checked} checks passed`);
} finally { await browser.close() }
