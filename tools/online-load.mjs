/** Online load test (phase 2). Runs the real Worker + Durable Objects locally under `wrangler dev`
 * (workerd/Miniflare, nothing deployed) and drives LOBBIES x PLAYERS simulated players that speak
 * the current lobby protocol: hello, 15 Hz `st` deltas (only changed fields),
 * obey `pace` (drop to 2 Hz when nobody is near, back to 15 Hz when someone is), heartbeat every
 * 10 s, and `bye` on the way out.
 *
 *   npm run load:online                                  (defaults: 100 lobbies x 10 players)
 *   LOBBIES=20 PLAYERS=16 DURATION=30 npm run load:online
 *   STAGES=20x16,50x10,100x10,125x10 npm run load:online (step up, stop at the first failing stage)
 *
 * Env: LOBBIES (100), PLAYERS (10), DURATION seconds of steady state (30), RAMP joins/s (100),
 * HZ client send rate (15, `pace` still obeyed), LAYOUT (mixed | cluster | spread), STAGES,
 * MOVE (1; 0 = join, place once, then only heartbeats: measures connection capacity), WARMUP seconds between "all welcomed" and measuring (5), CLIENT_THREADS (2) worker threads that
 * generate clients, ONLINE_PORT (18900), FAIL_JOIN_PCT (1), FAIL_P95_MS (250), FAIL_CLOSE_PCT (1),
 * MAX_SERVER_RSS_MB (4000: ends a stage early if the overloaded server's memory keeps climbing),
 * RETRIES (2: a stage is re-run if server/src or src/online changed mid-run, since wrangler dev
 * hot-reloads and drops every socket).
 *
 * Layout "mixed": in each lobby ~60% of players drive together in a cluster (within ~40 m), ~30%
 * are spread 600 m apart (alone, so the server paces them down to 2 Hz), and one "commuter"
 * swings between 0 and 800 m from the cluster so players cross the 300/360 m interest edge.
 * Everyone drives east at 15 m/s on a shared lobby clock, so every `x` a player sends is unique;
 * receivers match the relayed `x` against the sender's send time (same thread, same clock) to get
 * end-to-end latency through the server.
 *
 * Writes artifacts/load-<timestamp>.json and exits non-zero if any stage fails its thresholds. */
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpus, loadavg} from 'node:os';
import {fileURLToPath} from 'node:url';
import {PROTOCOL_VERSION} from '../src/online/version.ts';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const HIST_STEP_MS = 0.1, FINE = 100000, COARSE_MS = 100, HIST_BUCKETS = FINE + 2900; // 0.1 ms buckets to 10 s, then 100 ms buckets to 300 s
const binOf = ms => (ms < FINE * HIST_STEP_MS ? Math.max(0, Math.floor(ms / HIST_STEP_MS)) : Math.min(HIST_BUCKETS, FINE + Math.floor((ms - FINE * HIST_STEP_MS) / COARSE_MS)));
const msOf = i => (i < FINE ? (i + 0.5) * HIST_STEP_MS : FINE * HIST_STEP_MS + (i - FINE + 0.5) * COARSE_MS);
const SENT_KEEP = 1024; // send times remembered per player (68 s at 15 Hz), so even a long server backlog still matches
const SPEED = 15; // m/s, everyone drives east
const ORIGIN_X = -3000;
const NEAR_ENTER = 300, NEAR_EXIT = 360, SEND_HZ = 15;
const HEARTBEAT = '{"t":"hb"}', HEARTBEAT_MS = 10000;

// ============================================================================ worker thread
function workerMain() {
  const {base, lobbies, players: P, hz: startHz, layout, ramp, startAt, epoch, threadId, move} = workerData;
  const wsBase = base.replace(/^http/, 'ws');
  const eld = monitorEventLoopDelay({resolution: 5});
  eld.enable();
  const roles = rolesFor(P, layout);
  const sid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

  // Steady-state counters (only while measuring) and whole-run counters.
  let measuring = false, finishing = false;
  const hist = new Uint32Array(HIST_BUCKETS + 1), histFull = new Uint32Array(HIST_BUCKETS + 1);
  const roleHist = {}; // sender role@rate -> 1 ms buckets up to 2 s, deltas only
  const fresh = () => ({sentSt: 0, sentHb: 0, sentBytes: 0, naiveSameRate: 0, recvMsgs: 0, recvBytes: 0, recvByType: {},
    dNear: 0, dBand: 0, dFar: 0, pairNear: 0, pairBand: 0, pairFar: 0, latSamples: 0, fullSamples: 0, dWithX: 0, dDup: 0, dUnmatched: 0, fix: 0, measuredMs: 0, paceSteady: {}});
  let m = fresh();
  let measureStartPerf = 0;
  const run = {attempted: 0, welcomed: 0, failures: {}, firstAttempt: 0, lastWelcome: 0, pace: {}, unexpectedCloses: {}, closesAfterBye: 0, fixTotal: 0, joinMs: []};

  // Shared lobby clock: positions depend only on time, so cluster members stay together no matter when they joined.
  const pos = (role, t) => {
    const x = ORIGIN_X + SPEED * t + role.dx;
    let z;
    if (role.kind === 'cluster') z = role.dz + 8 * Math.sin(t * 0.5 + role.i);
    else if (role.kind === 'spread') z = role.dz + 5 * Math.sin(t * 0.3 + role.i);
    else z = 400 - 400 * Math.cos(2 * Math.PI * t / 60); // commuter: 0..800 m, 60 s period
    return {x, z};
  };
  const lobbyT = now => (now - epoch) / 1000; // Date.now() based, identical in every thread

  const all = [];
  const lobbyObjs = lobbies.map(({code, li}) => ({code, li, members: [], byPid: new Map()}));
  for (const L of lobbyObjs) for (let i = 0; i < P; i++) {
    const p = {L, i, role: roles[i], ws: null, sid: sid(), pid: 0, welcomed: false, failed: false, byeSent: false, closed: false,
      hz: startHz, nextSend: 0, seq: 0, lastSentKey: null, lastR: null, sent: new Map(), lastX: new Map(), lastHb: 0, joinStart: 0};
    L.members.push(p); all.push(p);
  }
  const alive = L => { let n = 0; for (const p of L.members) if (p.welcomed && !p.closed) n++; return n; };

  const fail = (p, code) => {
    if (p.welcomed || p.failed) return;
    p.failed = true;
    run.failures[code] = (run.failures[code] ?? 0) + 1;
    try { p.ws?.close(); } catch { /* ignore */ }
  };

  function connect(p) {
    run.attempted++;
    p.joinStart = Date.now();
    if (!run.firstAttempt) run.firstAttempt = p.joinStart;
    if (!p.L.code) return fail(p, 'lobby-create-failed');
    let ws;
    try { ws = new WebSocket(`${wsBase}/lobbies/${p.L.code}/ws`); } catch { return fail(p, 'socket-construct'); }
    p.ws = ws;
    const timer = setTimeout(() => fail(p, 'timeout'), 20000);
    ws.addEventListener('open', () => { try { ws.send(JSON.stringify({t: 'hello', v: PROTOCOL_VERSION, sid: p.sid})); } catch { fail(p, 'send-hello'); } });
    ws.addEventListener('message', e => onMessage(p, e.data));
    ws.addEventListener('error', () => { clearTimeout(timer); if (!p.welcomed) fail(p, 'socket-error'); });
    ws.addEventListener('close', e => {
      clearTimeout(timer);
      p.closed = true;
      if (!p.welcomed) return fail(p, `close-${e.code}`);
      if (p.byeSent || finishing) run.closesAfterBye++;
      else { const k = `${e.code}${p.lastErr ? `:${p.lastErr}` : ''}`; run.unexpectedCloses[k] = (run.unexpectedCloses[k] ?? 0) + 1; }
    });
  }

  function onMessage(p, data) {
    if (typeof data !== 'string') return;
    const nowPerf = performance.now();
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (measuring) { m.recvMsgs++; m.recvBytes += data.length; m.recvByType[msg.t] = (m.recvByType[msg.t] ?? 0) + 1; }
    switch (msg.t) {
      case 'welcome': {
        p.welcomed = true; p.pid = msg.you;
        p.L.byPid.set(p.pid, p);
        run.welcomed++;
        const now = Date.now();
        run.lastWelcome = now;
        run.joinMs.push(now - p.joinStart);
        // First state places the player (w:1), then deltas at the current send rate, random phase.
        p.nextSend = nowPerf + Math.random() * (1000 / p.hz);
        sendState(p, nowPerf, true);
        p.lastHb = nowPerf;
        return;
      }
      case 'pace': {
        // Not counted during teardown: as players leave, the last one in a lobby is (correctly) paced down.
        if (!finishing) run.pace[msg.hz] = (run.pace[msg.hz] ?? 0) + 1;
        if (measuring) m.paceSteady[msg.hz] = (m.paceSteady[msg.hz] ?? 0) + 1;
        // Same rule as src/online/session.ts.
        p.hz = Math.min(SEND_HZ, Math.max(1, msg.hz));
        return;
      }
      case 'err': p.lastErr = msg.code; if (!p.welcomed) fail(p, msg.code); return;
      case 'fix': run.fixTotal++; if (measuring) m.fix++; p.lastSentKey = null; return;
      case 'd': {
        if (!measuring) return;
        const s = p.L.byPid.get(msg.p);
        if (!s) return;
        // Near / far by ground truth at receive time (band = inside the 300-360 m hysteresis).
        const t = lobbyT(Date.now());
        const a = pos(p.role, t), b = pos(s.role, t);
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d <= NEAR_ENTER) m.dNear++; else if (d > NEAR_EXIT) m.dFar++; else m.dBand++;
        if (msg.x === undefined) return;
        m.dWithX++;
        const key = Math.round(msg.x * 100);
        if (p.lastX.get(msg.p) === key) { m.dDup++; return; } // e.g. a full state on entering range
        p.lastX.set(msg.p, key);
        const t0 = s.sent.get(key);
        if (t0 === undefined) { m.dUnmatched++; return; }
        const ms = nowPerf - t0, bin = binOf(ms);
        // Full states (they carry k) include the snapshot a mover gets of a peer it just came near,
        // which is that peer's last state and can be up to one paced interval old: kept apart.
        if (msg.k !== undefined) { histFull[bin]++; m.fullSamples++; } else { hist[bin]++; m.latSamples++; const rk = `${s.role.kind}@${s.hz}`; (roleHist[rk] ??= new Uint32Array(3001))[ms < 2000 ? Math.floor(ms) : Math.min(3000, 2000 + Math.floor((ms - 2000) / 100))]++; }
        return;
      }
      default: return;
    }
  }

  function sendState(p, nowPerf, place = false) {
    const t = lobbyT(Date.now());
    const {x, z} = pos(p.role, t);
    const qx = Math.round(x * 100) / 100, qz = Math.round(z * 100) / 100, r = Math.round(Math.atan2(-SPEED, 0) * 1000) / 1000;
    const msg = place || !p.lastSentKey ? {t: 'st', s: ++p.seq, x: qx, y: 0, z: qz, r, k: 1, a: 3, l: 0, ...(place ? {w: 1} : {})} : {t: 'st', s: ++p.seq, x: qx, z: qz};
    const key = Math.round(qx * 100);
    p.sent.set(key, nowPerf);
    if (p.sent.size > SENT_KEEP) p.sent.delete(p.sent.keys().next().value);
    p.lastSentKey = key;
    const text = JSON.stringify(msg);
    try { p.ws.send(text); } catch { return; }
    if (measuring) { m.sentSt++; m.sentBytes += text.length; m.naiveSameRate += Math.max(0, alive(p.L) - 1); }
  }

  // One scheduler loop per thread instead of a timer per player.
  const tick = setInterval(() => {
    if (finishing) return;
    const now = performance.now();
    for (const p of all) {
      if (!p.welcomed || p.closed || p.byeSent) continue;
      if (move && now >= p.nextSend) {
        const interval = 1000 / p.hz;
        // Never bank more than one interval (same as the real client).
        p.nextSend = Math.max(p.nextSend + interval, now - interval + 1);
        if (p.nextSend <= now) p.nextSend = now + interval;
        sendState(p, now);
      }
      if (now - p.lastHb >= HEARTBEAT_MS) {
        p.lastHb = now;
        try { p.ws.send(HEARTBEAT); if (measuring) { m.sentHb++; m.sentBytes += HEARTBEAT.length; } } catch { /* closed */ }
      }
    }
  }, 4);

  // Pair-seconds by ground truth, once per second, for per-pair receive rates.
  const pairs = setInterval(() => {
    if (!measuring) return;
    const t = lobbyT(Date.now());
    for (const L of lobbyObjs) {
      const live = L.members.filter(p => p.welcomed && !p.closed);
      const ps = live.map(p => pos(p.role, t));
      for (let i = 0; i < live.length; i++) for (let j = 0; j < live.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z);
        if (d <= NEAR_ENTER) m.pairNear++; else if (d > NEAR_EXIT) m.pairFar++; else m.pairBand++;
      }
    }
  }, 1000);

  const progress = setInterval(() => parentPort.postMessage({ev: 'progress', threadId, attempted: run.attempted, welcomed: run.welcomed, failed: Object.values(run.failures).reduce((a, b) => a + b, 0)}), 1000);

  // Ramp joins (lobby-major order: lobbies fill one after another, like friends joining a host).
  (async () => {
    await sleep(Math.max(0, startAt - Date.now()));
    const t0 = Date.now();
    for (let n = 0; n < all.length; n++) {
      const due = t0 + n * 1000 / ramp;
      if (due > Date.now()) await sleep(due - Date.now());
      connect(all[n]);
    }
    const end = Date.now() + 25000;
    while (Date.now() < end && all.some(p => !p.welcomed && !p.failed)) await sleep(50);
    for (const p of all) if (!p.welcomed && !p.failed) fail(p, 'timeout');
    parentPort.postMessage({ev: 'joined', threadId, run: summarizeRun()});
  })();

  function summarizeRun() {
    const j = [...run.joinMs].sort((a, b) => a - b);
    const q = f => j.length ? j[Math.min(j.length - 1, Math.floor(f * j.length))] : null;
    return {...run, joinMs: undefined, joinP50: q(.5), joinP95: q(.95), joinMax: j.at(-1) ?? null};
  }

  parentPort.on('message', async cmd => {
    if (cmd.cmd === 'measure' && cmd.on) {
      m = fresh(); hist.fill(0); histFull.fill(0); for (const k in roleHist) delete roleHist[k]; eld.reset(); measuring = true; measureStartPerf = performance.now();
    } else if (cmd.cmd === 'measure' && !cmd.on) {
      measuring = false;
      m.measuredMs = performance.now() - measureStartPerf;
      const hzNow = {};
      for (const p of all) if (p.welcomed && !p.closed) hzNow[p.hz] = (hzNow[p.hz] ?? 0) + 1;
      const kinds = {};
      for (const p of all) if (p.welcomed && !p.closed) kinds[`${p.role.kind}@${p.hz}`] = (kinds[`${p.role.kind}@${p.hz}`] ?? 0) + 1;
      parentPort.postMessage({ev: 'measured', threadId, m, hist: Array.from(hist), histFull: Array.from(histFull), roleHist: Object.fromEntries(Object.entries(roleHist).map(([k, v]) => [k, Array.from(v)])), hzNow, kinds,
        eld: {p50: eld.percentile(50) / 1e6, p99: eld.percentile(99) / 1e6, max: eld.max / 1e6, mean: eld.mean / 1e6}});
    } else if (cmd.cmd === 'finish') {
      finishing = true;
      clearInterval(tick); clearInterval(pairs);
      for (const p of all) if (p.welcomed && !p.closed) { p.byeSent = true; try { p.ws.send('{"t":"bye"}'); } catch { /* closed */ } }
      const end = Date.now() + 6000;
      while (Date.now() < end && all.some(p => p.ws && !p.closed && p.welcomed)) await sleep(50);
      const lingering = all.filter(p => p.ws && !p.closed && p.welcomed).length;
      for (const p of all) try { p.ws?.close(); } catch { /* ignore */ }
      clearInterval(progress);
      parentPort.postMessage({ev: 'finished', threadId, run: summarizeRun(), lingering});
    }
  });
}

/** Player roles for one lobby. */
function rolesFor(P, layout) {
  const roles = [];
  if (layout === 'cluster') { for (let i = 0; i < P; i++) roles.push({kind: 'cluster', i, dx: (i % 4) * 12, dz: Math.floor(i / 4) * 12}); return roles; }
  if (layout === 'spread') { for (let i = 0; i < P; i++) roles.push({kind: 'spread', i, dx: i * 7, dz: 600 * i}); return roles; }
  const commuter = P >= 4 ? 1 : 0;
  const spread = P >= 3 ? Math.max(1, Math.round(P * 0.3)) : 0;
  const cluster = P - commuter - spread;
  for (let i = 0; i < cluster; i++) roles.push({kind: 'cluster', i, dx: (i % 4) * 12, dz: Math.floor(i / 4) * 12});
  for (let j = 0; j < spread; j++) roles.push({kind: 'spread', i: j, dx: j * 7, dz: 1000 + 600 * j});
  if (commuter) roles.push({kind: 'commuter', i: 0, dx: 20, dz: 0});
  return roles;
}

// ============================================================================ main thread
async function main() {
  const {startServer} = await import('./online-server.mjs');
  const env = process.env;
  const num = (k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Number(env[k]) : d);
  const stages = env.STAGES
    ? env.STAGES.split(',').map(s => s.trim()).filter(Boolean).map(s => { const [l, p] = s.toLowerCase().split('x').map(Number); return {lobbies: l, players: p}; })
    : [{lobbies: num('LOBBIES', 100), players: num('PLAYERS', 10)}];
  const cfg = {
    duration: num('DURATION', 30), ramp: num('RAMP', 100), hz: num('HZ', 15), layout: env.LAYOUT || 'mixed', warmup: num('WARMUP', 5),
    threads: Math.max(1, num('CLIENT_THREADS', 2)), port: num('ONLINE_PORT', 18900),
    failJoinPct: num('FAIL_JOIN_PCT', 1), failP95: num('FAIL_P95_MS', 250), failClosePct: num('FAIL_CLOSE_PCT', 1), retries: num('RETRIES', 2), move: num('MOVE', 1) !== 0, maxServerRssMB: num('MAX_SERVER_RSS_MB', 4000),
  };
  for (const s of stages) if (!(s.lobbies > 0 && s.players >= 2 && s.players <= 32)) throw new Error(`bad stage ${JSON.stringify(s)} (players 2..32)`);

  const started = new Date();
  const stamp = started.toISOString().replace(/[:.]/g, '-');
  const outDir = fileURLToPath(new URL('../artifacts/', import.meta.url));
  mkdirSync(outDir, {recursive: true});
  const outFile = `${outDir}load-${stamp}.json`;
  const report = {tool: 'tools/online-load.mjs', started: started.toISOString(), host: {cores: cpus().length, model: cpus()[0]?.model, node: process.version, loadavgAtStart: loadavg()}, config: cfg, stages: []};
  const write = () => writeFileSync(outFile, JSON.stringify(report, null, 2));

  let current = null; // {server, workers}
  const cleanup = () => {
    if (!current) return;
    for (const w of current.workers ?? []) try { w.terminate(); } catch { /* ignore */ }
    if (current.server) killGroup(current.server.pid);
    current = null;
  };
  process.on('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanup(); try { write(); } catch { /* ignore */ } process.exit(130); });

  let failed = false;
  for (const [si, stage] of stages.entries()) {
    const label = `${stage.lobbies}x${stage.players}`;
    console.log(`\n=== stage ${label}: ${stage.lobbies * stage.players} players${cfg.move ? '' : ' (idle: MOVE=0)'}, ${cfg.duration} s steady, ramp ${cfg.ramp}/s, layout ${cfg.layout}, ${cfg.threads} client thread(s)`);
    let result;
    for (let attempt = 0; attempt <= cfg.retries; attempt++) {
      const before = sourceFingerprint();
      try {
        result = await runStage(stage, {...cfg, port: cfg.port + ((si + attempt * 7) % 20)}, startServer, c => { current = c; });
      } catch (error) {
        result = {stage: label, error: String(error?.stack ?? error), pass: false, failures: ['stage crashed']};
        console.error(error);
      } finally { cleanup(); }
      const after = sourceFingerprint();
      result.serverSource = after;
      if (before.hash === after.hash) break;
      // Another process edited the server source mid-run: wrangler dev hot-reloads and drops every socket.
      result.sourceChangedDuringRun = true;
      result.pass = false;
      result.failures = [...(result.failures ?? []), 'server source changed during the run (wrangler dev reloaded); result invalid'];
      report.stages.push({...result, discarded: true});
      write();
      printStage(result);
      if (attempt < cfg.retries) { console.log(`server source changed during stage ${label}; retrying (${attempt + 1}/${cfg.retries})`); await sleep(5000); }
    }
    report.stages.push(result);
    write();
    printStage(result);
    if (!result.pass) { failed = true; if (stages.length > 1) console.log(`stage ${label} failed thresholds; stopping the step-up here`); break; }
    if (si < stages.length - 1) await sleep(2000);
  }
  report.finished = new Date().toISOString();
  report.reached = report.stages.filter(s => s.pass && !s.discarded).map(s => s.stage).at(-1) ?? null;
  write();
  console.log(`\nreport: ${outFile}`);
  console.log(failed ? 'RESULT: FAIL (see failures above)' : `RESULT: PASS (highest stage ${report.reached})`);
  process.exitCode = failed ? 1 : 0;
}

async function runStage(stage, cfg, startServer, setCurrent) {
  const {lobbies: LOBBIES, players: PLAYERS} = stage;
  const total = LOBBIES * PLAYERS;
  const vars = {
    CREATE_LIMIT: LOBBIES * 4 + 100, JOIN_LIMIT: total * 4 + 1000,
    MAX_LOBBIES: LOBBIES * 4 + 100, MAX_ONLINE_PLAYERS: total * 4 + 1000,
    ...(PLAYERS > 16 ? {MAX_PLAYERS: PLAYERS} : {}),
  };
  const tStart = Date.now();
  const server = await startServer({port: cfg.port, vars});
  const cur = {server, workers: []};
  setCurrent(cur);
  const serverUp = Date.now() - tStart;
  console.log(`wrangler dev up at ${server.url} in ${(serverUp / 1000).toFixed(1)} s (pgid ${server.pid})`);

  const sampler = procSampler(server.pid);
  sampler.start();

  // --- Create lobbies (limited concurrency, like many hosts pressing "Host").
  const codes = new Array(LOBBIES).fill(null);
  const createErrors = {};
  const tc = Date.now();
  let nextLobby = 0;
  await Promise.all(Array.from({length: Math.min(16, LOBBIES)}, async () => {
    while (nextLobby < LOBBIES) {
      const li = nextLobby++;
      try {
        const r = await fetch(`${server.url}/lobbies`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({max: Math.max(16, PLAYERS)})});
        const body = await r.json().catch(() => ({}));
        if (r.status === 201 && body.code) codes[li] = body.code;
        else { const k = `${r.status}:${body.error ?? '?'}`; createErrors[k] = (createErrors[k] ?? 0) + 1; }
      } catch (e) { const k = `fetch:${e?.cause?.code ?? e?.name}`; createErrors[k] = (createErrors[k] ?? 0) + 1; }
    }
  }));
  const createMs = Date.now() - tc;
  const created = codes.filter(Boolean).length;
  console.log(`lobbies created: ${created}/${LOBBIES} in ${(createMs / 1000).toFixed(1)} s${Object.keys(createErrors).length ? ` errors ${JSON.stringify(createErrors)}` : ''}`);

  // --- Start client threads, each owning whole lobbies (sender and receivers share one clock).
  const T = Math.min(cfg.threads, LOBBIES);
  const startAt = Date.now() + 300, epoch = startAt;
  const workers = [];
  const inbox = new Map();
  const waiters = [];
  const onEv = (w, msg) => {
    if (msg.ev === 'progress') { inbox.set(`p${msg.threadId}`, msg); return; }
    inbox.set(`${msg.ev}${msg.threadId}`, msg);
    for (const fn of waiters.splice(0)) fn();
  };
  const waitAll = async (ev, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (workers.every((_, i) => inbox.has(`${ev}${i}`))) return workers.map((_, i) => inbox.get(`${ev}${i}`));
      await Promise.race([new Promise(r => waiters.push(r)), sleep(250)]);
    }
    throw new Error(`client threads did not report "${ev}" within ${ms} ms`);
  };
  for (let t = 0; t < T; t++) {
    const mine = codes.map((code, li) => ({code, li})).filter(({li}) => li % T === t);
    const w = new Worker(new URL(import.meta.url), {workerData: {base: server.url, lobbies: mine, players: PLAYERS, hz: cfg.hz, layout: cfg.layout, move: cfg.move, ramp: cfg.ramp / T, startAt, epoch, threadId: t}});
    w.on('message', msg => onEv(w, msg));
    w.on('error', e => { console.error(`client thread ${t} crashed`, e); inbox.set(`crash${t}`, String(e)); });
    workers.push(w);
  }
  cur.workers = workers;

  const progress = setInterval(() => {
    const ps = [...inbox.entries()].filter(([k]) => k.startsWith('p')).map(([, v]) => v);
    const a = ps.reduce((n, p) => n + p.attempted, 0), wc = ps.reduce((n, p) => n + p.welcomed, 0), f = ps.reduce((n, p) => n + p.failed, 0);
    if (a) process.stdout.write(`\r  joins ${a}/${total}  welcomed ${wc}  failed ${f}   `);
  }, 1000);
  const joinBudget = (total / cfg.ramp) * 1000 + 40000;
  const joined = await waitAll('joined', joinBudget).finally(() => { clearInterval(progress); process.stdout.write('\n'); });
  const welcomed = joined.reduce((n, j) => n + j.run.welcomed, 0);
  const firstAttempt = Math.min(...joined.map(j => j.run.firstAttempt).filter(Boolean));
  const lastWelcome = Math.max(...joined.map(j => j.run.lastWelcome).filter(Boolean));
  const joinFailures = {};
  for (const j of joined) for (const [k, v] of Object.entries(j.run.failures)) joinFailures[k] = (joinFailures[k] ?? 0) + v;
  console.log(`welcomed ${welcomed}/${total} in ${((lastWelcome - firstAttempt) / 1000).toFixed(1)} s${Object.keys(joinFailures).length ? `  failures ${JSON.stringify(joinFailures)}` : ''}`);

  // --- Warm up (pace settles), then measure steady state.
  await sleep(cfg.warmup * 1000);
  sampler.mark('steadyStart');
  const cpu0 = process.cpuUsage(), wall0 = performance.now();
  const box0 = boxCpu();
  for (const w of workers) w.postMessage({cmd: 'measure', on: true});
  const steadyTick = setInterval(() => process.stdout.write(`\r  steady ${Math.round((performance.now() - wall0) / 1000)}/${cfg.duration} s  server CPU ${sampler.last().cpuPct.toFixed(0)}%  RSS ${sampler.last().rssMB.toFixed(0)} MB   `), 1000);
  let guard = null;
  while (performance.now() - wall0 < cfg.duration * 1000) {
    await sleep(250);
    // The box is shared: a server that cannot keep up queues messages and its memory climbs without bound.
    if (sampler.last().rssMB > cfg.maxServerRssMB) { guard = `server RSS ${sampler.last().rssMB.toFixed(0)} MB > ${cfg.maxServerRssMB} MB after ${((performance.now() - wall0) / 1000).toFixed(1)} s`; break; }
  }
  clearInterval(steadyTick);
  if (guard) console.log(`\nmemory guard: ${guard}; ending the stage early`); process.stdout.write('\n');
  for (const w of workers) w.postMessage({cmd: 'measure', on: false});
  const measured = await waitAll('measured', 20000);
  const cpu1 = process.cpuUsage(cpu0), wallS = (performance.now() - wall0) / 1000;
  const box1 = boxCpu();
  sampler.mark('steadyEnd');

  // --- Leave cleanly.
  for (const w of workers) w.postMessage({cmd: 'finish'});
  const finished = await waitAll('finished', 20000).catch(e => { console.error(String(e)); return []; });
  sampler.stop();
  for (const w of workers) await w.terminate().catch(() => {});
  killGroup(server.pid);
  const logTail = server.log().slice(-3000);
  const exitedCleanly = await waitGroupGone(server.pid, 8000);
  setCurrent(null);

  // --- Aggregate.
  const M = fresh2();
  const hist = new Float64Array(HIST_BUCKETS + 1), histFull = new Float64Array(HIST_BUCKETS + 1);
  const hzNow = {}, kinds = {}, eld = [], roleH = {};
  for (const r of measured) {
    for (const [k, v] of Object.entries(r.m)) {
      if (k === 'paceSteady') for (const [t, n] of Object.entries(v)) M.paceSteady[t] = (M.paceSteady[t] ?? 0) + n;
      else if (k === 'recvByType') for (const [t, n] of Object.entries(v)) M.recvByType[t] = (M.recvByType[t] ?? 0) + n;
      else if (k === 'measuredMs') M.measuredMs = Math.max(M.measuredMs, v);
      else M[k] = (M[k] ?? 0) + v;
    }
    r.hist.forEach((n, i) => { hist[i] += n; });
    r.histFull.forEach((n, i) => { histFull[i] += n; });
    for (const [k, v] of Object.entries(r.roleHist)) { roleH[k] ??= new Float64Array(3001); v.forEach((n, i) => { roleH[k][i] += n; }); }
    for (const [k, v] of Object.entries(r.hzNow)) hzNow[k] = (hzNow[k] ?? 0) + v;
    for (const [k, v] of Object.entries(r.kinds)) kinds[k] = (kinds[k] ?? 0) + v;
    eld.push(r.eld);
  }
  const secs = M.measuredMs / 1000;
  const pct = q => histQuantile(hist, q);
  const live = Object.values(hzNow).reduce((a, b) => a + b, 0);
  const unexpected = {}, pace = {};
  let lingering = 0, closesAfterBye = 0, fixTotal = 0;
  for (const f of finished) {
    for (const [k, v] of Object.entries(f.run.unexpectedCloses)) unexpected[k] = (unexpected[k] ?? 0) + v;
    for (const [k, v] of Object.entries(f.run.pace)) pace[k] = (pace[k] ?? 0) + v;
    lingering += f.lingering; closesAfterBye += f.run.closesAfterBye; fixTotal += f.run.fixTotal;
  }
  const unexpectedCount = Object.values(unexpected).reduce((a, b) => a + b, 0);
  const joinFailCount = total - welcomed;
  const steady = sampler.window('steadyStart', 'steadyEnd');
  const clientCpuPct = (cpu1.user + cpu1.system) / 1e4 / wallS;
  const boxPct = box1 && box0 ? 100 * (1 - (box1.idle - box0.idle) / (box1.total - box0.total)) : null;
  const eldP99 = Math.max(...eld.map(e => e.p99)), eldMax = Math.max(...eld.map(e => e.max));
  const clientSaturated = clientCpuPct > 85 * T || eldP99 > 50;
  // The user worker runs every lobby on one JS thread here; past ~75% busy, queueing makes latency climb fast.
  const serverSaturated = (steady.workerdCpuPctByProcess?.userWorker ?? steady.workerdCpuPct ?? 0) > 75;

  const c2s = (M.sentSt + M.sentHb) / secs, c2sSt = M.sentSt / secs;
  const s2c = M.recvMsgs / secs, s2cBytes = M.recvBytes / secs;
  const naiveAll15 = live * SEND_HZ * (PLAYERS - 1);
  const dRecv = M.recvByType.d ?? 0;

  // Cloudflare billable units. Incoming WebSocket messages bill as 1/20 of a request; outgoing are not billed.
  // A lobby with anyone moving never goes idle long enough to hibernate, so its DO is active the whole hour.
  const perPlayerMsgsPerS = live ? c2sSt / live : 0;
  const perPlayerHbPerS = live ? (M.sentHb / secs) / live : 0;
  const GB = 0.128; // 128 MB per Durable Object, the unit Cloudflare bills duration in (same convention as docs/ONLINE.md)
  const reqPerPlayerHour = perPlayerMsgsPerS * 3600 / 20;
  const reqPerPlayerHourWithHb = (perPlayerMsgsPerS + perPlayerHbPerS) * 3600 / 20;
  const gbsPerLobbyHour = GB * 3600;
  const gbsPerPlayerHour = gbsPerLobbyHour / PLAYERS;
  const billing = {
    note: 'Estimates from measured client->server message counts. Assumed pricing (verify on Cloudflare\'s pricing page): Free = 100,000 DO requests + 13,000 GB-s per day; Paid = $5/month incl. 1M DO requests + 400,000 GB-s per month, then $0.15 per million requests and $12.50 per million GB-s. WebSocket upgrade = 1 request per session (not per hour). Heartbeats are auto-answered; listed separately in case they are billed.',
    incomingMsgsPerPlayerPerS: round(perPlayerMsgsPerS, 3),
    heartbeatsPerPlayerPerS: round(perPlayerHbPerS, 4),
    doRequestsPerPlayerHour: round(reqPerPlayerHour, 1),
    doRequestsPerPlayerHourInclHeartbeats: round(reqPerPlayerHourWithHb, 1),
    doRequestsPerPlayerHourNaive15Hz: SEND_HZ * 3600 / 20,
    doGbSecondsPerLobbyHour: round(gbsPerLobbyHour, 1),
    doGbSecondsPerPlayerHour: round(gbsPerPlayerHour, 2),
    playersPerLobby: PLAYERS,
    freePlanPlayerHoursPerDayByRequests: round(100000 / reqPerPlayerHourWithHb, 1),
    freePlanLobbyHoursPerDayByDuration: round(13000 / gbsPerLobbyHour, 1),
    freePlanPlayerHoursPerDayByDuration: round(13000 / gbsPerPlayerHour, 1),
    paidUsdPer1000PlayerHoursOverIncluded: round(1000 * (reqPerPlayerHourWithHb * 0.15e-6 + gbsPerPlayerHour * 12.5e-6), 3),
  };

  const failures = [];
  const joinFailPct = 100 * joinFailCount / total;
  if (joinFailPct > cfg.failJoinPct) failures.push(`join failures ${joinFailPct.toFixed(2)}% > ${cfg.failJoinPct}%`);
  const p95 = pct(.95);
  if (cfg.move && (p95 === null || p95 > cfg.failP95)) failures.push(`p95 latency ${p95 === null ? 'n/a' : p95.toFixed(1) + ' ms'} > ${cfg.failP95} ms`);
  const closePct = 100 * unexpectedCount / Math.max(1, welcomed);
  if (closePct > cfg.failClosePct) failures.push(`unexpected closes ${closePct.toFixed(2)}% > ${cfg.failClosePct}%`);
  if (guard) failures.push(`memory guard: ${guard}`);
  if (created < LOBBIES) failures.push(`only ${created}/${LOBBIES} lobbies created`);

  return {
    stage: `${LOBBIES}x${PLAYERS}`, date: new Date().toISOString(), lobbies: LOBBIES, playersPerLobby: PLAYERS, players: total,
    pass: !failures.length, failures, memoryGuard: guard, moving: cfg.move,
    serverVars: vars, serverStartS: round(serverUp / 1000, 1),
    lobbiesCreated: created, lobbyCreateErrors: createErrors, lobbyCreateS: round(createMs / 1000, 2),
    welcomed, joinFailures, joinFailPct: round(joinFailPct, 3),
    timeToAllWelcomedS: round((lastWelcome - firstAttempt) / 1000, 2),
    joinLatencyMs: {p50: Math.max(...joined.map(j => j.run.joinP50 ?? 0)), p95: Math.max(...joined.map(j => j.run.joinP95 ?? 0)), max: Math.max(...joined.map(j => j.run.joinMax ?? 0))},
    steadySeconds: round(secs, 2), livePlayers: live, sendRateNow: hzNow, rolesAtRate: kinds,
    clientToServer: {msgsPerS: round(c2s, 1), stPerS: round(c2sSt, 1), bytesPerS: round(M.sentBytes / secs, 0)},
    serverToClient: {msgsPerS: round(s2c, 1), bytesPerS: round(s2cBytes, 0), byType: M.recvByType},
    perClientRecv: {
      allMsgsPerS: round(s2c / Math.max(1, live), 2),
      nearPerPairPerS: M.pairNear ? round(M.dNear / M.pairNear, 2) : null,
      farPerPairPerS: M.pairFar ? round(M.dFar / M.pairFar, 2) : null,
      bandPerPairPerS: M.pairBand ? round(M.dBand / M.pairBand, 2) : null,
      nearDeltasPerClientPerS: round(M.dNear / secs / Math.max(1, live), 2),
      farDeltasPerClientPerS: round(M.dFar / secs / Math.max(1, live), 2),
      avgNearPeers: round(M.pairNear / secs / Math.max(1, live), 2), avgFarPeers: round(M.pairFar / secs / Math.max(1, live), 2),
    },
    interestManagement: {
      deltasReceived: dRecv,
      naiveSameSendRate: M.naiveSameRate,
      savedVsSameSendRatePct: M.naiveSameRate ? round(100 * (1 - dRecv / M.naiveSameRate), 1) : null,
      naiveAll15HzPerS: naiveAll15,
      savedVsNaive15HzPct: naiveAll15 ? round(100 * (1 - dRecv / secs / naiveAll15), 1) : null,
      note: 'savedVsSameSendRate: deltas actually delivered vs every accepted st fanned out to every other lobby member. savedVsNaive15Hz: also counts the pace saving (everyone at 15 Hz, all-to-all).',
    },
    paceMessages: pace, paceMessagesSteady: M.paceSteady,
    fixMessages: fixTotal,
    latencyMs: {samples: M.latSamples, p50: round(pct(.5), 2), p95: round(p95, 2), p99: round(pct(.99), 2), max: round(histMax(hist), 1), bySenderRole: Object.fromEntries(Object.entries(roleH).map(([k, h]) => { const q = f => { let t = 0; for (const n of h) t += n; let a = 0; for (let i = 0; i < h.length; i++) { a += h[i]; if (a >= f * t) return i < 2000 ? i + .5 : 2000 + (i - 2000 + .5) * 100; } return null; }; let t = 0; for (const n of h) t += n; return [k, {samples: t, p50: q(.5), p95: q(.95), p99: q(.99)}]; })), fullStateAgeMs: {samples: M.fullSamples, p50: round(histQuantile(histFull, .5), 1), p95: round(histQuantile(histFull, .95), 1), p99: round(histQuantile(histFull, .99), 1), note: 'full states (far 1/s updates and range-entry snapshots); a range-entry snapshot of a paced peer is up to 500 ms old by design'}, deltasWithX: M.dWithX, duplicates: M.dDup, unmatched: M.dUnmatched},
    closes: {unexpected, unexpectedCount, afterBye: closesAfterBye, lingeringAfterBye: lingering},
    server: {...steady, peak: sampler.peak(), processes: sampler.names(), exitedCleanly},
    client: {threads: T, cpuPct: round(clientCpuPct, 1), cpuPctPerThreadAvg: round(clientCpuPct / T, 1), eventLoopDelayMs: eld.map(e => ({p50: round(e.p50, 1), p99: round(e.p99, 1), max: round(e.max, 1)})), saturated: clientSaturated},
    box: {cpuPct: boxPct === null ? null : round(boxPct, 1), loadavg: loadavg()},
    bottleneck: clientSaturated && serverSaturated ? 'both client generator and workerd saturated' : clientSaturated ? 'client generator (Node) saturated' : serverSaturated ? 'workerd user worker near saturation (>75% of one core; all lobbies share one JS thread locally)' : 'none detected',
    billing,
    ...(unexpectedCount || joinFailCount ? {serverLogTail: logTail} : {}),
  };
}

/** Identifies the server code under test (git HEAD + content hash of server/src and src/online). */
function sourceFingerprint() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const h = createHash('sha256');
  const files = [];
  for (const dir of ['server/src', 'src/online']) {
    let names = [];
    try { names = readdirSync(root + dir).filter(n => n.endsWith('.ts')).sort(); } catch { /* missing */ }
    for (const n of names) { const f = `${root}${dir}/${n}`; try { h.update(f); h.update(readFileSync(f)); files.push(`${dir}/${n}@${statSync(f).mtime.toISOString()}`); } catch { /* raced */ } }
  }
  let head = null, dirty = null;
  try { head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(); dirty = execFileSync('git', ['status', '--porcelain', '--', 'server/src', 'src/online'], {cwd: root, encoding: 'utf8'}).trim().split('\n').filter(Boolean); } catch { /* no git */ }
  return {hash: h.digest('hex').slice(0, 16), gitHead: head, uncommitted: dirty, files: files.length};
}

function fresh2() { return {recvByType: {}, paceSteady: {}, measuredMs: 0}; }
const round = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
function histQuantile(h, q) {
  let total = 0; for (const n of h) total += n;
  if (!total) return null;
  const want = q * total;
  let acc = 0;
  for (let i = 0; i < h.length; i++) { acc += h[i]; if (acc >= want) return msOf(i); }
  return null;
}
function histMax(h) { for (let i = h.length - 1; i >= 0; i--) if (h[i]) return msOf(i); return null; }

// ---------------------------------------------------------------- /proc sampling of the wrangler process group
const CLK = 100, PAGE = 4096;
function readStat(pid) {
  try {
    const s = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const close = s.lastIndexOf(')');
    const comm = s.slice(s.indexOf('(') + 1, close);
    const f = s.slice(close + 2).split(' ');
    return {pid: Number(pid), comm, ppid: Number(f[1]), pgrp: Number(f[2]), ticks: Number(f[11]) + Number(f[12]), rss: Number(f[21]) * PAGE};
  } catch { return null; }
}
function groupProcs(pgid) {
  const all = [];
  for (const d of readdirSync('/proc')) if (/^\d+$/.test(d)) { const s = readStat(d); if (s) all.push(s); }
  const set = new Set([pgid]);
  let grew = true;
  while (grew) { grew = false; for (const p of all) if (!set.has(p.pid) && (set.has(p.ppid) || p.pgrp === pgid)) { set.add(p.pid); grew = true; } }
  return all.filter(p => set.has(p.pid));
}
function procSampler(pgid) {
  const samples = []; const marks = {}; const names = new Set(); const roles = {};
  let timer = null, prev = null;
  const take = () => {
    const now = performance.now();
    const ps = groupProcs(pgid);
    const by = {};
    const per = {};
    for (const p of ps) {
      names.add(p.comm);
      const k = p.comm.startsWith('workerd') ? 'workerd' : 'other';
      by[k] ??= {ticks: 0, rss: 0}; by[k].ticks += p.ticks; by[k].rss += p.rss;
      // wrangler dev runs two workerd processes: the user worker (with the inspector) and a proxy in front of it.
      if (k === 'workerd') { const role = (roles[p.pid] ??= workerdRole(p.pid)); per[role] = (per[role] ?? 0) + p.ticks; }
    }
    const totalTicks = ps.reduce((n, p) => n + p.ticks, 0), rss = ps.reduce((n, p) => n + p.rss, 0);
    const s = {t: now, totalTicks, rss, workerdTicks: by.workerd?.ticks ?? 0, workerdRss: by.workerd?.rss ?? 0, n: ps.length, per};
    if (prev) {
      const dt = (now - prev.t) / 1000;
      s.cpuPct = 100 * (s.totalTicks - prev.totalTicks) / CLK / dt;
      s.workerdCpuPct = 100 * (s.workerdTicks - prev.workerdTicks) / CLK / dt;
    } else { s.cpuPct = 0; s.workerdCpuPct = 0; }
    s.rssMB = rss / 1048576;
    prev = s; samples.push(s);
  };
  return {
    start() { take(); timer = setInterval(take, 1000); },
    stop() { clearInterval(timer); },
    mark(k) { take(); marks[k] = samples.length - 1; },
    last() { return samples.at(-1) ?? {cpuPct: 0, rssMB: 0}; },
    names() { return [...names]; },
    peak() { return {cpuPct: round(Math.max(...samples.map(s => s.cpuPct)), 1), rssMB: round(Math.max(...samples.map(s => s.rssMB)), 1), workerdRssMB: round(Math.max(...samples.map(s => s.workerdRss / 1048576)), 1)}; },
    window(a, b) {
      const s0 = samples[marks[a]], s1 = samples[marks[b]];
      if (!s0 || !s1) return {cpuPct: null, workerdCpuPct: null};
      const dt = (s1.t - s0.t) / 1000;
      const inWin = samples.slice(marks[a], marks[b] + 1);
      return {
        cpuPct: round(100 * (s1.totalTicks - s0.totalTicks) / CLK / dt, 1),
        workerdCpuPct: round(100 * (s1.workerdTicks - s0.workerdTicks) / CLK / dt, 1),
        workerdCpuPctByProcess: Object.fromEntries(Object.keys(s1.per).map(k => [k, round(100 * (s1.per[k] - (s0.per[k] ?? 0)) / CLK / dt, 1)])),
        cpuPctMaxSample: round(Math.max(...inWin.slice(1).map(s => s.cpuPct)), 1),
        rssMBAvg: round(inWin.reduce((n, s) => n + s.rssMB, 0) / inWin.length, 1),
        workerdRssMB: round(s1.workerdRss / 1048576, 1),
        processCount: s1.n,
      };
    },
  };
}
function workerdRole(pid) {
  try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--inspector-addr') ? 'userWorker' : 'proxy'; } catch { return 'unknown'; }
}
function boxCpu() {
  try {
    const f = readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
    return {idle: f[3] + (f[4] || 0), total: f.reduce((a, b) => a + b, 0)};
  } catch { return null; }
}
function killGroup(pgid) {
  try { process.kill(-pgid, 'SIGTERM'); } catch { /* gone */ }
  setTimeout(() => { try { process.kill(-pgid, 'SIGKILL'); } catch { /* gone */ } }, 4000).unref();
}
async function waitGroupGone(pgid, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (!groupProcs(pgid).length) return true; await sleep(200); }
  try { process.kill(-pgid, 'SIGKILL'); } catch { /* gone */ }
  await sleep(300);
  return !groupProcs(pgid).length;
}

function printStage(r) {
  if (r.error) { console.log(`stage ${r.stage}: CRASHED ${r.error.split('\n')[0]}`); return; }
  const L = r.latencyMs, im = r.interestManagement, pc = r.perClientRecv;
  console.log([
    `--- ${r.stage} (${r.players} players) ${r.pass ? 'PASS' : 'FAIL'}${r.failures.length ? ': ' + r.failures.join('; ') : ''}`,
    `lobbies ${r.lobbiesCreated}/${r.lobbies}, welcomed ${r.welcomed}/${r.players} in ${r.timeToAllWelcomedS} s (join p50 ${r.joinLatencyMs.p50} ms, p95 ${r.joinLatencyMs.p95} ms), failures ${JSON.stringify(r.joinFailures)}`,
    `client->server ${r.clientToServer.msgsPerS} msg/s (${r.clientToServer.bytesPerS} B/s); server->client ${r.serverToClient.msgsPerS} msg/s (${r.serverToClient.bytesPerS} B/s)`,
    `per client ${pc.allMsgsPerS} msg/s; per pair near ${pc.nearPerPairPerS}/s, far ${pc.farPerPairPerS}/s, band ${pc.bandPerPairPerS}/s; send rates ${JSON.stringify(r.sendRateNow)}`,
    `interest mgmt saved ${im.savedVsSameSendRatePct}% vs same-rate all-to-all, ${im.savedVsNaive15HzPct}% vs naive 15 Hz; pace msgs ${JSON.stringify(r.paceMessages)} (steady window ${JSON.stringify(r.paceMessagesSteady)}); fix ${r.fixMessages}`,
    `latency p50 ${L.p50} ms, p95 ${L.p95} ms, p99 ${L.p99} ms, max ${L.max} ms (${L.samples} delta samples, ${L.unmatched} unmatched); full-state age p50 ${L.fullStateAgeMs.p50} / p95 ${L.fullStateAgeMs.p95} ms`,
    `closes: unexpected ${JSON.stringify(r.closes.unexpected)}, lingering after bye ${r.closes.lingeringAfterBye}`,
    `server CPU ${r.server.cpuPct}% (workerd ${r.server.workerdCpuPct}% = ${JSON.stringify(r.server.workerdCpuPctByProcess)}), RSS ${r.server.rssMBAvg} MB (peak ${r.server.peak.rssMB} MB); client CPU ${r.client.cpuPct}% over ${r.client.threads} thread(s), ELD p99 ${r.client.eventLoopDelayMs.map(e => e.p99).join('/')} ms; box ${r.box.cpuPct}%`,
    `bottleneck: ${r.bottleneck}`,
    `billing: ${r.billing.doRequestsPerPlayerHourInclHeartbeats} DO req/player-h (naive ${r.billing.doRequestsPerPlayerHourNaive15Hz}), ${r.billing.doGbSecondsPerPlayerHour} GB-s/player-h (${r.billing.doGbSecondsPerLobbyHour}/lobby-h)`,
  ].join('\n'));
}

// Entry points last, so every module-level constant above is initialised first.
if (isMainThread) await main();
else workerMain();
