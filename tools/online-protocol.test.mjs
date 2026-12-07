import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/online/protocol'; export {planSymbols} from './src/systems/regionalPlanning'; export * from './src/online/tokenBucket';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const sid = 'a'.repeat(32);
const V = m.PROTOCOL_VERSION;

test('client messages are validated, cleaned and size-limited', () => {
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid, extra: 'x'})), {t: 'hello', v: V, sid});
  assert.equal(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid: 'not-hex!'})), null);
  assert.equal(m.parseClientMessage('{"t":"nope"}'), null);
  assert.equal(m.parseClientMessage('not json'), null);
  assert.equal(m.parseClientMessage('[1,2]'), null);
  assert.equal(m.parseClientMessage(42), null);
  // Oversized messages are rejected before parsing.
  const big = JSON.stringify({t: 'st', s: 1, pad: 'x'.repeat(m.MAX_CLIENT_BYTES)});
  assert.equal(m.parseClientMessage(big), null);
  // Multi-byte text counts in bytes, not characters.
  assert.equal(m.utf8Length('é☃😀'), 2 + 3 + 4);
  // State: only known fields, rounded, angles wrapped.
  const st = m.parseClientMessage(JSON.stringify({t: 'st', s: 5, x: 1.23456, r: 7, k: 2, w: 1, hp: 100}));
  assert.deepEqual(Object.keys(st).sort(), ['k', 'r', 's', 't', 'w', 'x']);
  assert.equal(st.x, 1.23);
  assert.ok(Math.abs(st.r - (7 - Math.PI * 2)) < .002);
  // Out-of-range fields fail the whole message.
  for (const bad of [{x: 1e9}, {y: -1e4}, {k: 99}, {a: -1}, {l: 2.5}, {x: 'NaN'}, {x: null}]) assert.equal(m.parseClientMessage(JSON.stringify({t: 'st', s: 1, ...bad})), null, JSON.stringify(bad));
  assert.equal(m.parseClientMessage(JSON.stringify({t: 'st', s: -1})), null);
});

test('chat is quick-chat ids only: no free text can be sent', () => {
  assert.deepEqual(m.parseClientMessage('{"t":"chat","id":0}'), {t: 'chat', id: 0});
  assert.equal(m.parseClientMessage(`{"t":"chat","id":${m.QUICK_CHAT.length}}`), null);
  assert.equal(m.parseClientMessage('{"t":"chat","text":"hello there"}'), null);
  assert.equal(m.parseClientMessage('{"t":"chat","id":"Hi!"}'), null);
  assert.deepEqual(m.parseClientMessage('{"t":"chat","id":1,"text":"my address is"}'), {t: 'chat', id: 1});
  for (const line of m.QUICK_CHAT) assert.ok(line.length <= 24 && /^[A-Za-z!' ]+$/.test(line), line);
  // No protocol message (client or server) has a free-text string field besides validated names/codes.
  assert.equal(m.parseServerMessage('{"t":"chat","p":2,"id":1,"text":"x"}').text, undefined);
});

test('host actions, reports, world and coop messages are validated', () => {
  assert.deepEqual(m.parseClientMessage('{"t":"host","a":"kick","p":3}'), {t: 'host', a: 'kick', p: 3});
  assert.deepEqual(m.parseClientMessage('{"t":"host","a":"lock","p":3}'), {t: 'host', a: 'lock'});
  assert.equal(m.parseClientMessage('{"t":"host","a":"kick"}'), null);
  assert.equal(m.parseClientMessage('{"t":"host","a":"ban","p":3}'), null);
  assert.deepEqual(m.parseClientMessage('{"t":"rep","p":2,"r":1}'), {t: 'rep', p: 2, r: 1});
  assert.equal(m.parseClientMessage('{"t":"rep","p":2,"r":9}'), null);
  assert.equal(m.parseClientMessage('{"t":"rep","p":2,"r":1,"why":"text"}').why, undefined);
  assert.deepEqual(m.parseClientMessage('{"t":"world","h":13.5,"rw":1}'), {t: 'world', h: 13.5, rw: 1});
  assert.equal(m.parseClientMessage('{"t":"world","h":25,"rw":1}'), null);
  const intent = {type: 'intent', from: 'me', seq: 1, intent: {type: 'symbol', symbol: 'leaf'}};
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'coop', m: intent})), {t: 'coop', m: intent});
  assert.equal(m.parseClientMessage(JSON.stringify({t: 'coop', m: {...intent, intent: {type: 'symbol', symbol: 'skull'}}})), null);
  assert.equal(m.parseClientMessage(JSON.stringify({t: 'coop', m: {...intent, from: 'Free Text!'}})), null);
  const snap = {type: 'snapshot', from: 'me', seq: 2, tick: 4, board: {symbols: ['leaf', 'wave'], index: 1, seconds: .65}};
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'coop', m: snap})).m, snap);
  assert.equal(m.parseClientMessage(JSON.stringify({t: 'coop', m: {...snap, board: {...snap.board, symbols: Array(13).fill('sun')}}})), null);
  assert.deepEqual([...m.COOP_SYMBOLS], [...m.planSymbols]);
});

test('server messages are validated on the client', () => {
  const welcome = {t: 'welcome', v: V, you: 2, code: 'BCDF23', host: 1, locked: false, max: 16, world: {h: 12, rw: 0},
    players: [{p: 1, n: 'Teal Heron 42', x: 1, y: 0, z: 2, r: 0, k: 0, a: 0, l: 0}]};
  assert.deepEqual(m.parseServerMessage(JSON.stringify(welcome)), welcome);
  assert.equal(m.parseServerMessage(JSON.stringify({...welcome, code: 'AEIOU1'})), null);
  assert.equal(m.parseServerMessage(JSON.stringify({...welcome, players: [{...welcome.players[0], n: 'Free text name'}]})), null);
  assert.deepEqual(m.parseServerMessage('{"t":"d","p":3,"x":4}'), {t: 'd', p: 3, x: 4});
  assert.equal(m.parseServerMessage('{"t":"d","p":0,"x":4}'), null);
  assert.deepEqual(m.parseServerMessage('{"t":"err","code":"kicked"}'), {t: 'err', code: 'kicked'});
  assert.equal(m.parseServerMessage('{"t":"err","code":"whatever"}'), null);
  assert.equal(m.parseServerMessage('{"t":"leave","p":3,"why":"because"}'), null);
  assert.equal(m.errorForClose(m.CLOSE_CODES.kicked), 'kicked');
  assert.equal(m.errorForClose(1006), null);
});

test('share codes: unambiguous alphabet, 6 characters, no blocked words, uniform', () => {
  for (const c of 'AEIOUY01LO') assert.ok(!m.CODE_ALPHABET.includes(c), c);
  let seed = 7;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const seen = new Set(), counts = new Map();
  for (let i = 0; i < 20000; i++) {
    const code = m.generateShareCode(random);
    assert.ok(m.isShareCode(code) && m.codeIsClean(code), code);
    seen.add(code);
    for (const c of code) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  assert.ok(seen.size > 19900, 'codes rarely repeat');
  const expected = 20000 * 6 / m.CODE_ALPHABET.length;
  for (const c of m.CODE_ALPHABET) assert.ok(Math.abs(counts.get(c) - expected) < expected * .2, `character ${c} is roughly uniform`);
  // A source stuck on a blocked word is rerolled.
  const fixed = [...'FCKBBB'].map(c => m.CODE_ALPHABET.indexOf(c));
  let i = 0, calls = 0;
  const stuck = () => { calls++; return calls <= 6 ? fixed[i++ % 6] : 0; };
  const code = m.generateShareCode(stuck);
  assert.ok(!code.includes('FCK'));
  assert.equal(m.normalizeShareCode(' bcd-f23 '), 'BCDF23');
  assert.equal(m.normalizeShareCode('BCDF2'), null);
  assert.equal(m.normalizeShareCode('BCDF2O'), null);
});

test('display names come from safe word lists', () => {
  for (let s = 0; s < 5000; s += 7) {
    const name = m.displayName(m.hash53(String(s)));
    assert.match(name, m.NAME_PATTERN);
    const [color, animal] = name.split(' ');
    assert.ok(m.NAME_COLORS.includes(color) && m.NAME_ANIMALS.includes(animal), name);
  }
  assert.equal(m.displayName(123456), m.displayName(123456));
});

test('token bucket limits bursts and refills over time', () => {
  const rule = {capacity: 3, perSecond: .5};
  const b = m.bucket(rule, 0);
  assert.deepEqual([1, 2, 3, 4].map(() => m.take(b, rule, 0)), [true, true, true, false]);
  assert.equal(m.take(b, rule, 1000), false);
  assert.equal(m.take(b, rule, 2000), true);
  assert.equal(m.take(b, rule, 2000), false);
  assert.equal(m.take(b, rule, 1e7), true);
  assert.ok(b.tokens <= rule.capacity);
});

// ---------------------------------------------------------------- protocol v2

const goodToken = `p1.${'A'.repeat(22)}.1.${'b'.repeat(43)}`;

test('v3: protocol version and playable leads include the crew story leads', () => {
  assert.equal(m.PROTOCOL_VERSION, 3);
  assert.deepEqual(m.LEADS, ['rowan', 'drew', 'raul', 'samantha']);
  assert.equal(m.parseClientMessage('{"t":"st","s":1,"l":3}').l, 3);
  assert.equal(m.parseClientMessage('{"t":"st","s":1,"l":4}'), null);
});

test('v2: hello profile token is kept when well-formed and dropped otherwise', () => {
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid, pt: goodToken})), {t: 'hello', v: V, sid, pt: goodToken});
  assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid, pt: `p1.${'A'.repeat(22)}.123456789.${'_'.repeat(43)}`})).pt.split('.')[2], '123456789');
  const bad = [
    '', 'p1', goodToken + 'x', goodToken.replace('p1.', 'p2.'), `p1.${'A'.repeat(21)}.1.${'b'.repeat(43)}`, `p1.${'A'.repeat(22)}.0.${'b'.repeat(43)}`,
    `p1.${'A'.repeat(22)}.01.${'b'.repeat(43)}`, `p1.${'A'.repeat(22)}.1234567890.${'b'.repeat(43)}`, `p1.${'A'.repeat(22)}.1.${'b'.repeat(42)}=`,
    `p1.${'A'.repeat(22)}.1.${'+'.repeat(43)}`, `p1.${'A'.repeat(22)}.-1.${'b'.repeat(43)}`, ` ${goodToken}`, `${goodToken}\n`,
  ];
  for (const pt of bad) assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid, pt})), {t: 'hello', v: V, sid}, `dropped: ${JSON.stringify(pt)}`);
  for (const pt of [42, null, {}, ['x'], true]) assert.deepEqual(m.parseClientMessage(JSON.stringify({t: 'hello', v: V, sid, pt})), {t: 'hello', v: V, sid});
  // A bad token never fails the hello itself: the player still joins, just without a profile.
  assert.equal(m.PROFILE_TOKEN_PATTERN.test(goodToken), true);
});

test('v2: welcome profile flag and pace messages are validated', () => {
  const welcome = {t: 'welcome', v: V, you: 1, code: 'BCDF23', host: 1, locked: false, max: 16, world: null, players: []};
  assert.equal(m.parseServerMessage(JSON.stringify({...welcome, pf: 1})).pf, 1);
  for (const pf of [0, 2, true, '1']) assert.equal('pf' in m.parseServerMessage(JSON.stringify({...welcome, pf})), false, `pf ${pf}`);
  assert.equal('pf' in m.parseServerMessage(JSON.stringify(welcome)), false);
  assert.deepEqual(m.parseServerMessage(JSON.stringify({t: 'pace', hz: m.FAR_HZ})), {t: 'pace', hz: m.FAR_HZ});
  assert.deepEqual(m.parseServerMessage(JSON.stringify({t: 'pace', hz: m.SEND_HZ})), {t: 'pace', hz: m.SEND_HZ});
  assert.deepEqual(m.parseServerMessage('{"t":"pace","hz":1}'), {t: 'pace', hz: 1});
  for (const hz of [0, -1, m.SEND_HZ + 1, 2.5, '2', null, 1e9]) assert.equal(m.parseServerMessage(JSON.stringify({t: 'pace', hz})), null, `hz ${hz}`);
  assert.equal(m.parseServerMessage('{"t":"pace"}'), null);
  assert.ok(m.FAR_HZ >= 1 && m.FAR_HZ < m.SEND_HZ);
  assert.ok(m.NEAR_ENTER < m.NEAR_EXIT, 'hysteresis: leaving range needs a larger distance than entering');
});

test('v2: busy and off errors have their own close codes and are fatal', () => {
  assert.equal(m.CLOSE_CODES.busy, 4011);
  assert.equal(m.CLOSE_CODES.off, 4012);
  assert.equal(m.errorForClose(4011), 'busy');
  assert.equal(m.errorForClose(4012), 'off');
  assert.deepEqual(m.parseServerMessage('{"t":"err","code":"busy"}'), {t: 'err', code: 'busy'});
  assert.deepEqual(m.parseServerMessage('{"t":"err","code":"off"}'), {t: 'err', code: 'off'});
  assert.ok(m.FATAL_ERRORS.includes('busy') && m.FATAL_ERRORS.includes('off'));
  assert.ok(!m.FATAL_ERRORS.includes('rate') && !m.FATAL_ERRORS.includes('timeout'), 'rate and timeout may retry');
  const codes = Object.values(m.CLOSE_CODES);
  assert.equal(new Set(codes).size, codes.length, 'close codes are unique');
  assert.ok(codes.every(c => c >= 4000 && c <= 4999), 'application close code range');
});

test('v2: recovery codes are generated, formatted and normalized', () => {
  let seed = 11;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const code = m.generateRecoveryCode(random);
    assert.equal(code.length, m.RECOVERY_LENGTH);
    assert.ok([...code].every(c => m.CODE_ALPHABET.includes(c)) && m.codeIsClean(code), code);
    const shown = m.formatRecoveryCode(code);
    assert.match(shown, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.equal(m.normalizeRecoveryCode(shown), code);
    assert.equal(m.normalizeRecoveryCode(shown.toLowerCase().replace(/-/g, ' ')), code);
    seen.add(code);
  }
  assert.equal(seen.size, 2000);
  // A source stuck on a blocked word is rerolled.
  const fixed = [...'FCKBBBBBBBBBBBBB'].map(c => m.CODE_ALPHABET.indexOf(c));
  let calls = 0;
  const stuck = () => (calls++ < 16 ? fixed[calls - 1] : 0);
  assert.ok(!m.generateRecoveryCode(stuck).includes('FCK'));
  for (const bad of ['', 'BCDF-GHJK-MNPQ-RST', 'BCDF-GHJK-MNPQ-RSTVW', 'BCDF-GHJK-MNPQ-RSTO', 'BCDF-GHJK-MNPQ-RST1', 'AEIO-UBCD-FGHJ-KMNP', 'x'.repeat(100)]) {
    assert.equal(m.normalizeRecoveryCode(bad), null, bad);
  }
  assert.equal(m.normalizeRecoveryCode(' bcdf ghjk-mnpq\trstv '), 'BCDFGHJKMNPQRSTV');
});

test('v2: town rank follows active play time', () => {
  assert.equal(m.townRank(0), 'New in Town');
  assert.equal(m.townRank(3599), 'New in Town');
  assert.equal(m.townRank(3600), 'Regular');
  assert.equal(m.townRank(5 * 3600 - 1), 'Regular');
  assert.equal(m.townRank(5 * 3600), 'Local');
  assert.equal(m.townRank(20 * 3600), 'Town Legend');
  assert.equal(m.townRank(1e9), 'Town Legend');
  assert.equal(m.townRank(-5), 'New in Town');
  for (const r of m.TOWN_RANKS) assert.match(r.name, /^[A-Za-z ]+$/);
});
