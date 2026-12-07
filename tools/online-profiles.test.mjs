/** Anonymous profiles (server/src/profiles.ts) against a real SQLite database (node:sqlite),
 * with the repository's D1 migration applied. The adapter below gives node:sqlite the small
 * D1 surface profiles.ts uses: prepare/bind/first/run, and batch as one transaction. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './server/src/profiles'; export * as protocol from './src/online/protocol';`, resolveDir: root},
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const P = m.protocol;
const migration = readFileSync(new URL('../server/migrations/0001_profiles.sql', import.meta.url), 'utf8');

const SECRET = 's'.repeat(16) + 'e'.repeat(16) + 'cret', OTHER_SECRET = 'o'.repeat(40);
const DAY = 86_400_000, NOW = 20_000 * DAY + 3_600_000;

/** A fresh in-memory database behind a D1-like adapter. `log` records every statement run;
 * `hooks.beforeRun(sql)` may delay a write (used to force a race). */
function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON'); // D1 enforces foreign keys
  raw.exec(migration);
  const log = [], hooks = {};
  const exec = (sql, values) => { log.push(sql); const r = raw.prepare(sql).run(...values); return {meta: {changes: Number(r.changes)}}; };
  const statement = (sql, values = []) => ({
    sql, values,
    bind: (...v) => statement(sql, v),
    first: async () => { await null; log.push(sql); return raw.prepare(sql).get(...values) ?? null; },
    run: async () => { if (hooks.beforeRun) await hooks.beforeRun(sql); return exec(sql, values); },
  });
  const db = {
    prepare: sql => statement(sql),
    batch: async list => {
      raw.exec('BEGIN');
      try { const out = list.map(s => exec(s.sql, s.values)); raw.exec('COMMIT'); return out; } catch (error) { raw.exec('ROLLBACK'); throw error; }
    },
  };
  const rows = () => ({profiles: raw.prepare('SELECT * FROM profiles').all(), progress: raw.prepare('SELECT * FROM progress').all()});
  return {db, raw, log, hooks, rows};
}
const progressOf = (d, id) => ({...d.raw.prepare('SELECT play_seconds, distance_m, sessions, hosted FROM progress WHERE profile_id = ?').get(id)});
const tokenId = token => token.split('.')[1];

test('create returns a signed token and a formatted recovery code; only an HMAC of the code is stored', async () => {
  const d = database();
  const made = await m.createProfile(d.db, SECRET, NOW);
  assert.match(made.token, P.PROFILE_TOKEN_PATTERN);
  assert.match(made.recovery, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.deepEqual(made.stats, {playSeconds: 0, distanceM: 0, sessions: 0, hosted: 0});
  assert.equal(made.rank, 'New in Town');
  const code = P.normalizeRecoveryCode(made.recovery);
  const dump = JSON.stringify(d.rows());
  assert.ok(!dump.includes(code) && !dump.includes(made.recovery), 'the raw recovery code is not in the database');
  assert.ok(!dump.includes(made.token.split('.')[3]), 'nor is the token signature');
  const {profiles: [row], progress} = d.rows();
  assert.equal(row.recovery, await m.recoveryKey(SECRET, code));
  assert.deepEqual(Object.keys(row).sort(), ['created_day', 'id', 'recovery', 'seen_day', 'tv'], 'no personal columns');
  assert.equal(row.tv, 1); assert.equal(row.created_day, m.dayNumber(NOW)); assert.equal(row.seen_day, m.dayNumber(NOW));
  assert.equal(progress.length, 1);
  assert.deepEqual(await m.verifyToken(SECRET, made.token), {id: row.id, tv: 1});
  const second = await m.createProfile(d.db, SECRET, NOW);
  assert.notEqual(tokenId(second.token), row.id); assert.notEqual(second.recovery, made.recovery);
});

test('verifyToken rejects tampered ids, versions, signatures and other secrets', async () => {
  const token = await m.makeToken(SECRET, 'A'.repeat(22), 3);
  assert.deepEqual(await m.verifyToken(SECRET, token), {id: 'A'.repeat(22), tv: 3});
  const [p1, id, tv, sig] = token.split('.');
  const flip = c => (c === 'A' ? 'B' : 'A');
  const forged = [
    [p1, 'B' + id.slice(1), tv, sig], [p1, id, '4', sig], [p1, id, '30', sig], [p1, id, tv, flip(sig[0]) + sig.slice(1)],
    [p1, id, tv, sig.slice(0, 20) + flip(sig[20]) + sig.slice(21)], ['p2', id, tv, sig],
  ].map(parts => parts.join('.'));
  for (const bad of forged) assert.equal(await m.verifyToken(SECRET, bad), null, bad);
  // The last base64url character has 2 spare bits: a non-canonical spelling is refused too.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const last = alphabet.indexOf(sig.at(-1));
  for (let spare = 1; spare < 4; spare++) {
    const twin = `${p1}.${id}.${tv}.${sig.slice(0, -1)}${alphabet[(last & ~3) | ((last + spare) & 3)]}`;
    assert.equal(await m.verifyToken(SECRET, twin), null, 'non-canonical signature');
  }
  assert.equal(await m.verifyToken(OTHER_SECRET, token), null, 'a token from another secret');
  assert.equal(await m.verifyToken(SECRET, await m.makeToken(OTHER_SECRET, id, 3)), null);
  for (const junk of [undefined, null, 42, '', 'p1..1.', token + 'x', `p1.${id}.0.${sig}`, `p1.${id}.1e3.${sig}`]) assert.equal(await m.verifyToken(SECRET, junk), null, String(junk));
  assert.equal(m.secretOk('x'.repeat(31)), false);
  assert.equal(m.secretOk(SECRET), true);
  assert.equal(m.secretOk(undefined), false);
});

test('restore rotates the code and bumps the token version; the old token is signed out everywhere', async () => {
  const d = database();
  const made = await m.createProfile(d.db, SECRET, NOW);
  const old = await m.verifyToken(SECRET, made.token);
  await m.creditProfile(d.db, {profile: old, seconds: 4000, meters: 1234, sessions: 1, hosted: 1}, NOW);
  const restored = await m.restoreProfile(d.db, SECRET, made.recovery.toLowerCase().replace(/-/g, ' '), NOW + DAY);
  assert.ok(restored, 'typing the code in lower case with spaces works');
  assert.notEqual(restored.recovery, made.recovery, 'a fresh code is issued');
  const fresh = await m.verifyToken(SECRET, restored.token);
  assert.deepEqual(fresh, {id: old.id, tv: 2});
  assert.deepEqual(restored.stats, {playSeconds: 4000, distanceM: 1234, sessions: 1, hosted: 1});
  assert.equal(restored.rank, 'Regular');
  assert.equal(d.rows().profiles[0].seen_day, m.dayNumber(NOW + DAY));
  // Old token: stale for reading, crediting and deleting.
  assert.equal(await m.profileCurrent(d.db, old), false);
  assert.equal(await m.profileCurrent(d.db, fresh), true);
  assert.equal(await m.readProfile(d.db, old, NOW + DAY), null);
  await m.creditProfile(d.db, {profile: old, seconds: 100, meters: 100, sessions: 1, hosted: 1}, NOW + DAY);
  assert.deepEqual(progressOf(d, old.id), {play_seconds: 4000, distance_m: 1234, sessions: 1, hosted: 1}, 'stale credit ignored');
  assert.equal(await m.deleteProfile(d.db, old), false);
  assert.equal(d.rows().profiles.length, 1, 'a stale token cannot delete the restored profile');
  assert.deepEqual((await m.readProfile(d.db, fresh, NOW + DAY)).stats, restored.stats);
  // The used code is gone; the new one works once.
  assert.equal(await m.restoreProfile(d.db, SECRET, made.recovery, NOW + DAY), null, 'a used code cannot be reused');
  assert.ok(await m.restoreProfile(d.db, SECRET, restored.recovery, NOW + DAY));
  assert.equal(await m.restoreProfile(d.db, SECRET, restored.recovery, NOW + DAY), null);
  // Unknown and malformed codes, and the right code under another secret.
  for (const bad of ['', 'BCDF-GHJK-MNPQ-RSTV', 'nonsense', 'x'.repeat(40)]) assert.equal(await m.restoreProfile(d.db, SECRET, bad, NOW), null);
  const other = await m.createProfile(d.db, SECRET, NOW);
  assert.equal(await m.restoreProfile(d.db, OTHER_SECRET, other.recovery, NOW), null);
});

test('two devices racing with the same recovery code: exactly one wins', async () => {
  const d = database();
  const made = await m.createProfile(d.db, SECRET, NOW);
  // Hold every code-rotating UPDATE until both restores have looked the code up.
  let lookups = 0, release;
  const bothLooked = new Promise(r => { release = r; });
  const origFirst = d.db.prepare;
  d.db.prepare = sql => {
    const s = origFirst(sql);
    if (!/WHERE recovery = \?1/.test(sql)) return s;
    const bind = s.bind;
    s.bind = (...v) => { const b = bind(...v); const first = b.first; b.first = async () => { const row = await first(); if (++lookups === 2) release(); return row; }; return b; };
    return s;
  };
  d.hooks.beforeRun = async sql => { if (/^UPDATE profiles SET recovery/.test(sql)) await bothLooked; };
  const results = await Promise.all([m.restoreProfile(d.db, SECRET, made.recovery, NOW), m.restoreProfile(d.db, SECRET, made.recovery, NOW)]);
  assert.equal(lookups, 2, 'both requests found the code before either rotated it');
  const winners = results.filter(Boolean);
  assert.equal(winners.length, 1, 'compare-and-swap lets only one restore through');
  assert.equal(d.rows().profiles[0].tv, 2);
  assert.equal(d.rows().profiles[0].recovery, await m.recoveryKey(SECRET, P.normalizeRecoveryCode(winners[0].recovery)), 'the stored code is the winner\'s');
  assert.deepEqual(await m.verifyToken(SECRET, winners[0].token), {id: tokenId(made.token), tv: 2});
});

test('delete removes every row of the profile and signs it out', async () => {
  const d = database();
  const a = await m.createProfile(d.db, SECRET, NOW), b = await m.createProfile(d.db, SECRET, NOW);
  const who = await m.verifyToken(SECRET, a.token);
  await m.creditProfile(d.db, {profile: who, seconds: 60, meters: 60, sessions: 1, hosted: 0}, NOW);
  assert.equal(await m.deleteProfile(d.db, who), true);
  const {profiles, progress} = d.rows();
  assert.deepEqual(profiles.map(r => r.id), [tokenId(b.token)], 'only the other profile is left');
  assert.deepEqual(progress.map(r => r.profile_id), [tokenId(b.token)]);
  assert.equal(await m.readProfile(d.db, who, NOW), null);
  assert.equal(await m.deleteProfile(d.db, who), false, 'deleting twice is a sign-out, not an error');
  assert.equal(await m.restoreProfile(d.db, SECRET, a.recovery, NOW), null, 'its recovery code is gone too');
  await m.creditProfile(d.db, {profile: who, seconds: 60, meters: 60, sessions: 1, hosted: 0}, NOW);
  assert.equal(d.rows().progress.length, 1, 'credit to a deleted profile writes nothing');
});

test('credit is clamped, adds up, and ignores stale or unknown profiles', async () => {
  const d = database();
  const made = await m.createProfile(d.db, SECRET, NOW);
  const who = await m.verifyToken(SECRET, made.token);
  await m.creditProfile(d.db, {profile: who, seconds: 1e12, meters: 1e12, sessions: 7, hosted: 3}, NOW);
  assert.deepEqual(progressOf(d, who.id), {play_seconds: 86400, distance_m: 5_000_000, sessions: 1, hosted: 1});
  await m.creditProfile(d.db, {profile: who, seconds: -50, meters: -1, sessions: 0, hosted: 0}, NOW);
  await m.creditProfile(d.db, {profile: who, seconds: 10.9, meters: 2.9, sessions: 0, hosted: 0}, NOW);
  assert.deepEqual(progressOf(d, who.id), {play_seconds: 86410, distance_m: 5_000_002, sessions: 1, hosted: 1});
  const writes = d.log.length;
  await m.creditProfile(d.db, {profile: who, seconds: 0, meters: 0, sessions: 0, hosted: 0}, NOW);
  assert.equal(d.log.length, writes, 'an empty credit does not touch the database');
  await m.creditProfile(d.db, {profile: {id: who.id, tv: 9}, seconds: 5, meters: 5, sessions: 1, hosted: 1}, NOW);
  await m.creditProfile(d.db, {profile: {id: 'Z'.repeat(22), tv: 1}, seconds: 5, meters: 5, sessions: 1, hosted: 1}, NOW);
  assert.deepEqual(progressOf(d, who.id), {play_seconds: 86410, distance_m: 5_000_002, sessions: 1, hosted: 1});
  assert.equal(d.rows().progress.length, 1);
  const view = await m.readProfile(d.db, who, NOW);
  assert.equal(view.rank, 'Town Legend');
});

test('seen_day is written at most once per day (reads and credits)', async () => {
  const d = database();
  const made = await m.createProfile(d.db, SECRET, NOW);
  const who = await m.verifyToken(SECRET, made.token);
  const seenWrites = () => d.log.filter(sql => /UPDATE profiles SET seen_day/.test(sql)).length;
  await m.readProfile(d.db, who, NOW); await m.readProfile(d.db, who, NOW + 1000);
  assert.equal(seenWrites(), 0, 'same day as creation: nothing written');
  await m.readProfile(d.db, who, NOW + DAY);
  await m.readProfile(d.db, who, NOW + DAY + 5000);
  await m.readProfile(d.db, who, NOW + DAY + 60_000);
  assert.equal(seenWrites(), 1, 'one write on a new day');
  assert.equal(d.rows().profiles[0].seen_day, m.dayNumber(NOW + DAY));
  // Credits update seen_day in SQL only when it changes.
  const changes = [];
  const batch = d.db.batch;
  d.db.batch = async list => { const out = await batch(list); changes.push(out[1].meta.changes); return out; };
  await m.creditProfile(d.db, {profile: who, seconds: 5, meters: 0, sessions: 0, hosted: 0}, NOW + DAY);
  await m.creditProfile(d.db, {profile: who, seconds: 5, meters: 0, sessions: 0, hosted: 0}, NOW + 2 * DAY);
  await m.creditProfile(d.db, {profile: who, seconds: 5, meters: 0, sessions: 0, hosted: 0}, NOW + 2 * DAY + 1);
  assert.deepEqual(changes, [0, 1, 0]);
  assert.equal(d.rows().profiles[0].seen_day, m.dayNumber(NOW + 2 * DAY));
});

test('cleanup deletes only profiles unused for more than PROFILE_RETENTION_DAYS', async () => {
  const d = database();
  const days = [m.PROFILE_RETENTION_DAYS + 30, m.PROFILE_RETENTION_DAYS + 1, m.PROFILE_RETENTION_DAYS, 200, 0];
  const made = [];
  for (const ago of days) made.push(await m.createProfile(d.db, SECRET, NOW - ago * DAY));
  // The oldest one was used recently, so it stays.
  await m.readProfile(d.db, await m.verifyToken(SECRET, made[0].token), NOW - 10 * DAY);
  await m.cleanupProfiles(d.db, NOW);
  const left = d.rows().profiles.map(r => r.id).sort();
  const expected = [made[0], made[2], made[3], made[4]].map(x => tokenId(x.token)).sort();
  assert.deepEqual(left, expected);
  assert.deepEqual(d.rows().progress.map(r => r.profile_id).sort(), expected, 'progress rows go with their profile');
  await m.cleanupProfiles(d.db, NOW);
  assert.equal(d.rows().profiles.length, 4, 'running twice changes nothing');
});
