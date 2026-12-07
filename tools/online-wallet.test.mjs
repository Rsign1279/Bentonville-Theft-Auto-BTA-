import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './server/src/profiles'; export * from './server/src/wallet';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url))},
  bundle: true, format: 'esm', write: false,
});
const {createProfile, verifyToken, restoreProfile, readProfile, deleteProfile, creditProfile,
  cleanupProfiles, cleanupWallet, dayNumber, purchaseCosmetic, readWallet} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const profileSchema = readFileSync(new URL('../server/migrations/0001_profiles.sql', import.meta.url), 'utf8');
const walletSchema = readFileSync(new URL('../server/migrations/0002_wallet.sql', import.meta.url), 'utf8');
const SECRET = 'phase-five-local-fixture-secret'.repeat(2);
const DAY = 86_400_000;
const NOW = 20_020 * DAY + 60_000;
const EMPTY = {tickets: 0, stamps: 0, owned: []};

function fixture(t, migrateWallet = true) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON');
  sql.exec(profileSchema);
  if (migrateWallet) sql.exec(walletSchema);
  const hooks = {};
  const exec = (query, bindings) => ({meta: {changes: Number(sql.prepare(query).run(...bindings).changes)}});
  const statement = (query, bindings = []) => ({query, bindings,
    bind: (...values) => statement(query, values),
    first: async () => sql.prepare(query).get(...bindings) ?? null,
    run: async () => { if (hooks.beforeRun) await hooks.beforeRun(query); return exec(query, bindings); },
  });
  const db = {
    prepare: statement,
    batch: async list => {
      sql.exec('BEGIN');
      try {
        const results = list.map(({query, bindings}) => exec(query, bindings));
        sql.exec('COMMIT');
        return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return {sql, db, hooks};
}

async function newProfile(db, now = NOW) {
  const made = await createProfile(db, SECRET, now);
  return {who: await verifyToken(SECRET, made.token), recovery: made.recovery};
}
const receipt = index => `77cc8401-9f89-489f-afaf-f1439e8c1a02:${index}`;
const grant = (profile, index, earnedSeconds, when = NOW, progress = {}) => ({profile,
  seconds: 0, meters: 0, sessions: 0, hosted: 0, earnedSeconds, earnedDay: dayNumber(when), earnReceipt: receipt(index), ...progress});

function rows(fixture, table, user) {
  return Number(fixture.sql.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE profile_id = ?1`).get(user.id).total);
}

test('additive wallet migration keeps legacy progress, and new or old wallets start empty', async t => {
  const f = fixture(t, false);
  const {who} = await newProfile(f.db);
  const legacy = {profile: who, seconds: 412, meters: 2150, sessions: 1, hosted: 1};
  await creditProfile(f.db, legacy, NOW);
  f.sql.exec(walletSchema);

  assert.deepEqual(await readWallet(f.db, who), EMPTY);
  assert.equal(rows(f, 'profile_wallets', who), 0, 'an empty balance query does not write');
  const current = await readProfile(f.db, who, NOW);
  assert.deepEqual(current.stats, {playSeconds: 412, distanceM: 2150, sessions: 1, hosted: 1});
  const newer = await newProfile(f.db);
  assert.deepEqual(await readWallet(f.db, newer.who), EMPTY);
});

test('verified receipt seconds cross ticket and stamp thresholds and retries never double legacy or wallet credit', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  await creditProfile(f.db, grant(who, 1, 59), NOW);
  assert.deepEqual(await readWallet(f.db, who), EMPTY);
  await creditProfile(f.db, grant(who, 2, 1), NOW);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 5, stamps: 0, owned: []});
  const earned = grant(who, 3, 240, NOW, {seconds: 250, meters: 800, sessions: 1, hosted: 1});
  await Promise.all([creditProfile(f.db, earned, NOW), creditProfile(f.db, earned, NOW)]);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 25, stamps: 1, owned: []});
  assert.deepEqual((await readProfile(f.db, who, NOW)).stats, {playSeconds: 250, distanceM: 800, sessions: 1, hosted: 1});
  assert.equal(rows(f, 'profile_earn_receipts', who), 3);
});

test('the daily cap is shared across sessions and UTC receipts may arrive out of order', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  await creditProfile(f.db, grant(who, 1, 10760), NOW);
  await creditProfile(f.db, grant(who, 2, 1, NOW + DAY), NOW + DAY);
  const late = grant(who, 3, 7500, NOW);
  await creditProfile(f.db, late, NOW + DAY);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 900, stamps: 36, owned: []});
  await creditProfile(f.db, grant(who, 4, 59, NOW + DAY), NOW + DAY);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 905, stamps: 36, owned: []});
  assert.deepEqual(f.sql.prepare('SELECT seconds FROM profile_wallet_days WHERE profile_id = ?1 ORDER BY earned_day')
    .all(who.id).map(row => row.seconds), [10800, 60]);
});

test('a partial earned minute is carried across UTC days', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  await creditProfile(f.db, grant(who, 1, 59), NOW);
  await creditProfile(f.db, grant(who, 2, 1, NOW + DAY), NOW + DAY);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 5, stamps: 0, owned: []});
});

test('purchase reads the price from the catalog, spends the correct balance, and repeats idempotently', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  assert.deepEqual(await purchaseCosmetic(f.db, who, 1), {error: 'insufficient-funds'});
  for (const invalid of ['1', 0, -1, 1.1, 500, null, {sku: 1, price: 0}]) {
    assert.deepEqual(await purchaseCosmetic(f.db, who, invalid), {error: 'invalid-sku'});
  }
  await creditProfile(f.db, grant(who, 1, 300), NOW);
  assert.deepEqual(await purchaseCosmetic(f.db, who, 1), {wallet: {tickets: 15, stamps: 1, owned: [1]}});
  assert.deepEqual(await purchaseCosmetic(f.db, who, 8), {wallet: {tickets: 15, stamps: 0, owned: [1, 8]}});
  assert.deepEqual(await purchaseCosmetic(f.db, who, 8), {wallet: {tickets: 15, stamps: 0, owned: [1, 8]}}, 'already-owned succeeds even with no remaining stamps');
  assert.deepEqual(await readWallet(f.db, who), {tickets: 15, stamps: 0, owned: [1, 8]});
  assert.equal(rows(f, 'profile_cosmetics', who), 2);
});

test('concurrent purchases compete for the same balance and duplicate requests debit once', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  await creditProfile(f.db, grant(who, 1, 120), NOW);
  let pending = 0, release;
  const bothReady = new Promise(resolve => { release = resolve; });
  f.hooks.beforeRun = async query => {
    if (!query.startsWith('INSERT INTO profile_cosmetics')) return;
    if (++pending === 2) release();
    await bothReady;
  };
  const competing = await Promise.all([purchaseCosmetic(f.db, who, 1), purchaseCosmetic(f.db, who, 5)]);
  assert.equal(competing.filter(result => 'wallet' in result).length, 1);
  assert.deepEqual(competing.find(result => 'error' in result), {error: 'insufficient-funds'});
  await creditProfile(f.db, grant(who, 2, 60), NOW);
  const retry = await Promise.all([purchaseCosmetic(f.db, who, 4), purchaseCosmetic(f.db, who, 4)]);
  assert.deepEqual(retry[0], retry[1]);
  const wallet = await readWallet(f.db, who);
  assert.equal(wallet.tickets, 0);
  assert.equal(wallet.owned.length, 2);
  assert.ok(wallet.owned.includes(4));
});

test('the write checks the token version after a concurrent profile restore', async t => {
  const f = fixture(t);
  const {who, recovery} = await newProfile(f.db);
  await creditProfile(f.db, grant(who, 1, 120), NOW);
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; });
  const resume = new Promise(resolve => { release = resolve; });
  f.hooks.beforeRun = async query => {
    if (query.startsWith('INSERT INTO profile_cosmetics')) { enter(); await resume; }
  };
  const stalePurchase = purchaseCosmetic(f.db, who, 1);
  await entered;
  const moved = await restoreProfile(f.db, SECRET, recovery, NOW);
  const current = await verifyToken(SECRET, moved.token);
  release();
  assert.deepEqual(await stalePurchase, {error: 'signed-out'});
  assert.equal(await readWallet(f.db, who), null);
  await creditProfile(f.db, grant(who, 2, 600), NOW);
  assert.deepEqual(await readWallet(f.db, current), {tickets: 10, stamps: 0, owned: []});
  assert.equal(rows(f, 'profile_earn_receipts', who), 1);
  assert.equal(await deleteProfile(f.db, who), false);
});

test('deleting or aging out a profile removes the wallet, day counters, receipts, and owned cosmetics', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db), old = await newProfile(f.db, NOW - 400 * DAY);
  for (const [user, when] of [[who, NOW], [old.who, NOW - 400 * DAY]]) {
    await creditProfile(f.db, grant(user, 1, 300, when), when);
    assert.ok('wallet' in await purchaseCosmetic(f.db, user, 1));
  }
  assert.equal(await deleteProfile(f.db, who), true);
  await cleanupProfiles(f.db, NOW);
  for (const user of [who, old.who]) {
    assert.equal(await readWallet(f.db, user), null);
    for (const table of ['profile_wallets', 'profile_wallet_days', 'profile_earn_receipts', 'profile_cosmetics']) assert.equal(rows(f, table, user), 0);
  }
});

test('wallet housekeeping removes day counters and receipts while an old replay and malformed grants cannot pay', async t => {
  const f = fixture(t);
  const {who} = await newProfile(f.db);
  const original = grant(who, 1, 300);
  await creditProfile(f.db, original, NOW);
  await cleanupWallet(f.db, dayNumber(NOW + DAY * 8));
  assert.equal(rows(f, 'profile_earn_receipts', who), 0);
  assert.equal(rows(f, 'profile_wallet_days', who), 0);
  await creditProfile(f.db, original, NOW + DAY * 8);
  await creditProfile(f.db, {...grant(who, 2, 800), earnReceipt: 'not-from-a-lobby'}, NOW);
  await creditProfile(f.db, grant(who, 3, 800, NOW + DAY), NOW);
  assert.deepEqual(await readWallet(f.db, who), {tickets: 25, stamps: 1, owned: []});
});
