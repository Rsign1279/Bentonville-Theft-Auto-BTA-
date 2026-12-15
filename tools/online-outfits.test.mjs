/** Town Shop avatar outfits: catalog, avatar codec, in-game-currency purchase, server-side ownership
 * gating of the avatar ID that already rides in movement packets, and client fallbacks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `
    export * from './server/src/profiles'; export * from './server/src/wallet';
    export * from './src/core/customization'; export * from './src/entities/avatars';
    export * from './server/src/lobbyCore'; export * from './src/online/protocol';
    export {readWalletView} from './src/online/profile';
  `, resolveDir: root},
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const schema = ['0001_profiles.sql', '0002_wallet.sql'].map(f => readFileSync(new URL(`../server/migrations/${f}`, import.meta.url), 'utf8'));
const SECRET = 'outfit-local-fixture-secret-value'.repeat(2);
const DAY = 86_400_000, NOW = 20_020 * DAY + 60_000;

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON');
  for (const s of schema) sql.exec(s);
  const exec = (q, b) => ({meta: {changes: Number(sql.prepare(q).run(...b).changes)}});
  const statement = (q, b = []) => ({q, b, bind: (...v) => statement(q, v),
    first: async () => sql.prepare(q).get(...b) ?? null, run: async () => exec(q, b)});
  return {prepare: statement, batch: async list => {
    sql.exec('BEGIN');
    try { const out = list.map(({q, b}) => exec(q, b)); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
  }};
}
async function richProfile(db) {
  const made = await m.createProfile(db, SECRET, NOW);
  const who = await m.verifyToken(SECRET, made.token);
  await m.creditProfile(db, {profile: who, seconds: 0, meters: 0, sessions: 0, hosted: 0, earnedSeconds: 10800, earnedDay: m.dayNumber(NOW),
    earnReceipt: '77cc8401-9f89-489f-afaf-f1439e8c1a02:1'}, NOW);
  return who;
}

test('six original-named outfits are shop-only, in-game-currency items that match the wardrobe', () => {
  assert.equal(m.outfitCatalog.length, 6);
  const skus = new Set(m.customizationCatalog.map(i => i.sku));
  for (const [i, item] of m.outfitCatalog.entries()) {
    assert.equal(item.preset, m.FIRST_SHOP_OUTFIT + i);
    assert.equal(item.name, m.avatarChoices.outfit[item.preset].label);
    assert.ok(['tickets', 'stamps'].includes(item.currency), 'earned currency only');
    assert.ok(Number.isInteger(item.cost) && item.cost > 0);
    assert.ok(!skus.has(item.sku), 'sku does not collide with styles'); skus.add(item.sku);
    assert.equal(m.shopItemBySku(item.sku), item);
  }
  const text = JSON.stringify(m.avatarChoices.outfit.map(o => o.label));
  assert.ok(!/jason|lucia|rockstar|gta/i.test(text));
  assert.equal(m.avatarChoices.outfit.length, 5 + 6);
  assert.equal(m.cosmeticKinds.length, 3, 'protocol style kinds are unchanged');
});

test('avatar IDs carry shop outfits, old IDs keep their meaning, and freeAvatar drops to the default outfit', () => {
  assert.equal(m.encodeAvatar(m.defaultAvatarOptions), 258);
  const opts = {body: 2, face: 1, hair: 4, skin: 5, outfit: 10};
  const id = m.encodeAvatar(opts);
  assert.deepEqual(m.decodeAvatar(id), opts);
  assert.equal(m.encodeAvatar({...opts, outfit: 11}), null);
  assert.equal(m.avatarAppearance(id).jacket, m.avatarChoices.outfit[10].jacket);
  assert.equal(m.freeAvatar(id), m.encodeAvatar({...opts, outfit: 0}));
  assert.equal(m.freeAvatar(258), 258);
  assert.equal(m.freeAvatar(0), 0);
  assert.equal(m.withAvatarOutfit(0, 6), m.encodeAvatar({...m.defaultAvatarOptions, outfit: 6}));
  assert.equal(m.withAvatarOutfit(258, 11), null);
  const wire = JSON.stringify({t: 'st', s: 1, av: id});
  assert.deepEqual(m.parseClientMessage(wire), {t: 'st', s: 1, av: id});
});

test('outfits are bought with earned tickets or stamps only, once, and cannot be bought without funds', async t => {
  const db = database(t);
  const poor = await m.createProfile(db, SECRET, NOW), poorWho = await m.verifyToken(SECRET, poor.token);
  assert.deepEqual(await m.purchaseCosmetic(db, poorWho, 101), {error: 'insufficient-funds'});
  const who = await richProfile(db);
  const before = await m.readWallet(db, who);
  assert.ok(before.tickets >= 40);
  const first = await m.purchaseCosmetic(db, who, 101);
  assert.deepEqual(first.wallet.owned, [101]);
  assert.equal(first.wallet.tickets, before.tickets - m.outfitCatalog[0].cost);
  assert.deepEqual((await m.purchaseCosmetic(db, who, 101)).wallet, first.wallet, 'repeat purchase is free and idempotent');
  const stamps = await m.purchaseCosmetic(db, who, 103);
  assert.equal(stamps.wallet.stamps, before.stamps - m.outfitCatalog[2].cost);
  assert.deepEqual((await m.purchaseCosmetic(db, who, 999)), {error: 'invalid-sku'});
  assert.deepEqual((await m.purchaseCosmetic(db, who, '101')), {error: 'invalid-sku'});
  assert.deepEqual((await m.readWallet(db, who)).owned, [101, 103]);
  assert.deepEqual(m.readWalletView({tickets: 1, stamps: 1, owned: [103, 101, 555, 101]}).owned, [101, 103]);
});

const own = {id: 'outfit-profile-a', tv: 1};
const sid = p => String(p).padStart(32, '0');
const slotId = p => `00000000-0000-4000-8000-${String(p).padStart(12, '0')}`;
const pose = {x: 0, y: 0, z: 0, r: 0, k: 0, a: 0, l: 0};
function lobby(owned = new Set()) {
  const inbox = [], checks = [];
  const sink = {send: (c, msg) => inbox.push([c, msg]), close() {}, log() {}, save() {},
    ownsCosmetic: async (who, sku) => { checks.push([who.id, sku]); return owned.has(sku); }};
  const core = new m.LobbyCore(m.newMeta('BCDF23'), sink);
  return {core, inbox, checks};
}
const tick = () => new Promise(r => setTimeout(r, 0));
const withOutfit = outfit => m.encodeAvatar({...m.defaultAvatarOptions, outfit});

test('the lobby shows a shop outfit only to verified owners; others get the default outfit', async () => {
  const l = lobby(new Set([102]));
  l.core.join(sid(1), slotId(1), 1000, own);
  l.core.join(sid(2), slotId(2), 1000);          // guest without a profile
  l.inbox.length = 0;
  // Free outfits and unknown ids need no wallet lookup.
  await l.core.message(1, {t: 'st', s: 1, ...pose, av: withOutfit(3)}, 1100);
  assert.equal(l.core.players.get(1).av, withOutfit(3));
  assert.deepEqual(l.checks, []);
  // Guest wearing a shop outfit falls back.
  await l.core.message(2, {t: 'st', s: 1, ...pose, av: withOutfit(7)}, 1100);
  assert.equal(l.core.players.get(2).av, withOutfit(0));
  // Not owned: falls back, throttled lookups.
  await l.core.message(1, {t: 'st', s: 2, ...pose, av: withOutfit(5)}, 1200);
  await tick();
  assert.equal(l.core.players.get(1).av, withOutfit(0));
  await l.core.message(1, {t: 'st', s: 3, ...pose, av: withOutfit(5)}, 1300);
  assert.equal(l.checks.length, 1, 'a denied outfit is not looked up again right away');
  assert.equal(l.core.players.get(1).av, withOutfit(0));
  // Owned (sku 102 = outfit 6): default first, then broadcast once verified.
  l.inbox.length = 0;
  await l.core.message(1, {t: 'st', s: 4, ...pose, av: withOutfit(6)}, 1400);
  await tick();
  assert.equal(l.core.players.get(1).av, withOutfit(6));
  assert.ok(l.inbox.some(([c, msg]) => c === slotId(2) && msg.t === 'd' && msg.p === 1 && msg.av === withOutfit(6)));
  assert.deepEqual(l.core.players.get(1).outfits, [102]);
  // Verified once; later switches need no new lookup.
  const lookups = l.checks.length;
  await l.core.message(1, {t: 'st', s: 5, ...pose, av: withOutfit(0)}, 3500);
  await l.core.message(1, {t: 'st', s: 6, ...pose, av: withOutfit(6)}, 5500);
  assert.equal(l.core.players.get(1).av, withOutfit(6));
  assert.equal(l.checks.length, lookups);
  // A restored (hibernated) record that was never verified drops its outfit.
  const stale = structuredClone(l.core.players.get(2)); stale.pid = 9; stale.av = withOutfit(8); stale.outfits = [999];
  l.core.restore(stale);
  assert.equal(l.core.players.get(9).av, withOutfit(0));
  assert.deepEqual(l.core.players.get(9).outfits, []);
});

test('client wiring: outfit equips through the existing avatar path, real money stays a disabled stub', () => {
  const menu = readFileSync(new URL('../src/online/menu.ts', import.meta.url), 'utf8');
  const runtime = readFileSync(new URL('../src/online/runtime.ts', import.meta.url), 'utf8');
  assert.match(menu, /kind: 'outfit', heading: 'Avatar outfits'/);
  assert.match(menu, /Town Shop\)/);
  assert.match(menu, /class="bta-btn" aria-describedby="bta-shop-real-note" disabled>Real-money store/);
  assert.match(runtime, /effectiveAvatar\(\)/);
  assert.match(runtime, /withAvatarOutfit\(this\.avatarId, preset\)/);
  assert.ok(!/stripe|paypal|checkout/i.test(menu + runtime));
});
