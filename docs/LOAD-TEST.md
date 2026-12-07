# Online load test (phase 2)

`tools/online-load.mjs` runs the real Worker and the Lobby / Stats Durable Objects locally under
`wrangler dev --local` (workerd/Miniflare: no Cloudflare account, nothing deployed). It then drives
simulated players that speak protocol v2 like the browser client does:

- `hello` (v2), then a placing `st` with `w:1`
- `st` deltas at 15 Hz carrying only the changed fields (`x`, `z`)
- obeys `pace` with the same rule as `src/online/session.ts`: 2 Hz when nobody is near, 15 Hz when someone is
- heartbeat every 10 s
- `bye` on the way out

The results here are a **floor** for one shared 4-core box. They are not a forecast for Cloudflare's
edge (see Caveats).

## How to run

```sh
npm run server:install                    # once (wrangler/workerd)
npm run load:online                       # default: 100 lobbies x 10 players, 30 s steady state
LOBBIES=20 PLAYERS=16 DURATION=30 npm run load:online
STAGES=10x10,15x10,20x10,30x10 npm run load:online    # step up; stops at the first failing stage
MOVE=0 LOBBIES=200 PLAYERS=10 npm run load:online     # connection capacity: join, place, then heartbeats only
LAYOUT=cluster LOBBIES=1 PLAYERS=32 npm run load:online  # worst case for one lobby (everyone in one spot)
```

Run load stages separately from browser suites and other CPU-intensive jobs. Set `ONLINE_PORT`
to a free port with room for the following stages and retries, which use nearby ports.

| Env | Default | Meaning |
|---|---|---|
| `LOBBIES`, `PLAYERS` | 100, 10 | Stage size (2-32 players per lobby). |
| `STAGES` | none | Comma list like `20x16,50x10,100x10,125x10`. Each stage gets a fresh server. Stepping stops at the first failing stage. |
| `DURATION` | 30 | Seconds of steady-state measurement. |
| `WARMUP` | 5 | Seconds between "all welcomed" and measuring, so `pace` can settle. |
| `RAMP` | 100 | Joins per second, across all client threads. |
| `HZ` | 15 | Starting send rate. `pace` is always obeyed. |
| `LAYOUT` | `mixed` | `mixed`, `cluster` or `spread` (see below). |
| `MOVE` | 1 | `0` = players only join, place once, then heartbeat. |
| `CLIENT_THREADS` | 2 | Node worker threads that generate clients. Each thread owns whole lobbies. |
| `FAIL_JOIN_PCT`, `FAIL_P95_MS`, `FAIL_CLOSE_PCT` | 1, 250, 1 | Pass/fail thresholds. |
| `MAX_SERVER_RSS_MB` | 4000 | Ends a stage early if an overloaded server's memory keeps climbing. The box is shared. |
| `RETRIES` | 2 | Re-runs a stage if `server/src` or `src/online` changed mid-run. `wrangler dev` hot-reloads on a change and drops every socket. |

**Output:** a console summary per stage, plus the full JSON in `artifacts/load-<timestamp>.json`
(git-ignored).

- **Exit code:** non-zero if any stage fails. The report is always written.
- **Cleanup:** the tool stops only its own `wrangler dev` process group (SIGTERM, then SIGKILL), including on Ctrl-C.
- **Server settings:** the tool raises the per-address and soft caps so they do not block the test:
  - `CREATE_LIMIT` = 4 x lobbies + 100
  - `JOIN_LIMIT` = 4 x players + 1000
  - `MAX_LOBBIES` = 4 x lobbies + 100
  - `MAX_ONLINE_PLAYERS` = 4 x players + 1000

  **The production defaults are different** (`server/wrangler.toml`): `CREATE_LIMIT=20` per 10 min,
  `JOIN_LIMIT=30` per min per address, `MAX_LOBBIES=200`, `MAX_ONLINE_PLAYERS=1600`.

### Layouts

Everyone drives east at 15 m/s on a shared lobby clock (vehicle, `k:1 a:3`), so every `x` a player
sends is unique.

**`mixed`** (per lobby):

- ~60% drive together in a cluster (within ~40 m).
- ~30% are spread 600 m apart: alone, so the server paces them to 2 Hz.
- One "commuter" swings 0-800 m from the cluster on a 60 s cycle, crossing the 300/360 m interest
  edge (and passing the first spread player).

With 10 per lobby that is 6 cluster, 3 spread and 1 commuter. With 16 it is 10, 5 and 1.

**`cluster`:** everyone in one spot.

**`spread`:** everyone alone.

## What is measured

| Metric | How |
|---|---|
| Lobbies created, players welcomed, join failures by code | `POST /lobbies` results. Failures are `err` code before `welcome`, close code, socket error, or 20 s timeout. |
| Time to all welcomed, join latency p50/p95 | From the first join attempt to the last `welcome`. Per socket: from `new WebSocket` to `welcome`. |
| Client->server msgs/s and bytes/s | Counted at the sender during the steady window (`st` + heartbeats). |
| Server->client msgs/s and bytes/s, by type | Counted at the receivers. |
| Per-client receive rate, near vs far | Each relayed delta is classed by the true distance between sender and receiver at receive time: near is under 300 m, far is over 360 m, band is in between. Per-pair rate = deltas / (pairs x seconds); pairs are sampled every second. |
| Interest-management saving | Deltas delivered vs (a) every accepted `st` fanned out to every other member at the same send rates, and (b) naive all-to-all at 15 Hz (which also counts the `pace` saving). **Only meaningful for passing stages.** An overloaded server has not delivered its backlog yet, so the saving looks too large. |
| `pace` messages | Whole run, excluding teardown (the last player left in a lobby is correctly paced down), plus the steady-window count. |
| Delivery latency p50/p95/p99 | The sender stores its send time keyed by the `x` it sent (in centimetres). A receiver in the same thread (same clock) matches the relayed `x`. Only true deltas count. Full states are reported apart as "full-state age": a mover that comes into range of a paced peer receives that peer's last state, which can be up to 500 ms old by design. |
| Dropped / unexpected closes | Closes after `welcome` that the client did not ask for. "Lingering after bye" counts sockets that the server had not closed within 6 s of `bye`. |
| Server CPU% / RSS | Sampled from `/proc` every second for the whole `wrangler dev` process group. workerd is split into the **user worker** (all lobbies; it is the process with the inspector) and the **proxy** that `wrangler dev` puts in front of it. |
| Client CPU and saturation | `process.cpuUsage()` for the generator, plus event-loop delay per client thread. The generator is flagged as saturated when CPU > 85% per thread or event-loop p99 > 50 ms. |
| Billable units | See "Cloudflare billable units" below. |

## Original results (2026-12-07 UTC, shared 4-core / 15 GB box, Node 22.23, wrangler dev local)

Server code under test: `server/src` + `src/online` content hash `8cb2616ea39ce972` (branch
`online-backend`, ~HEAD `40d1470`). The 5x4 smoke ran at hash `f36c9b9a`, before an `index.ts` edit.
Other agents were editing the server while these ran. The tool records the hash per stage, and one
20x16 run was discarded and re-run because of such an edit. Client: 2 threads.

Moving players:

| Stage | Layout | Players | Pass | Welcomed (time) | C->S msg/s | S->C msg/s | Latency p50 / p95 / p99 ms | user worker / proxy CPU | Server RSS peak | Client CPU (2 thr) |
|---|---|---:|---|---|---:|---:|---|---|---:|---:|
| 5x4 smoke | mixed | 20 | PASS | 20 (0.3 s) | 231 | 455 | 1.2 / 4.2 / 7.3 | 21% / 3% | 609 MB | 16% |
| 10x10 | mixed | 100 | PASS | 100 (1.0 s) | 1,074 | 5,825 | 4.4 / 16 / 29 | 67% / 11% | 752 MB | 54% |
| 15x10 | mixed | 150 | PASS | 150 (1.7 s) | 1,617 | 8,668 | 14 / 55 / 87 | 79% / 14% | 796 MB | 71% |
| 20x10 | mixed | 200 | borderline | 200 (2.1 s) | 2,162 | 11,468 | 16 / 211 / 238 | 83% / 13% | 885 MB | 79% |
| **20x16** (harness size) | mixed | 320 | **FAIL** | 320 (5.3 s) | 3,433 | 16,347 | 12,150 / 18,850 / 19,450 (growing backlog) | **99%** / 32% | 2.8 GB | 117% |
| **100x10** (target) | mixed | 1,000 | **FAIL** | 670 (330 timed out) | 7,767 | 11,824 | 24,950 / 30,150 / 31,750 (growing backlog) | saturated (135% for both workerd processes; the split was added later) | 4.5 GB (memory guard stopped it at 20 s) | 109% |
| 1x16 | cluster | 16 | PASS | 16 | 242 | 3,599 | 2.1 / 4.8 / 8.6 | 34% (both workerd processes) | 662 MB | 32% (1 thread) |
| 1x32 | cluster | 32 | PASS | 32 | 483 | 14,895 | 32 / 145 / 166 (upper bound: client thread saturated) | 86% (both workerd processes) | 681 MB | 109% (1 thread) |
| 3x32 | cluster | 96 | FAIL | 96 | 1,450 | 27,248 | 7,312 / 10,750 / 11,150 | saturated (119%) | 1.4 GB | 140% |

20x10 passed at p95 211 ms in the run above. An earlier run of the same stage failed at p95 256 ms.
125x10 with moving players was not attempted, because 100x10 already failed by a wide margin.

Connections only (`MOVE=0`: join, place once, then heartbeats):

| Stage | Players | Ramp | Pass | All welcomed in | Join p50 / p95 | workerd CPU | Server RSS peak |
|---|---:|---:|---|---|---|---:|---:|
| 100x10 | 1,000 | 100/s | PASS | 10.0 s (= ramp) | 9 / 19 ms | 3% | 1.25 GB |
| 200x10 | 2,000 | 100/s | PASS | 20.0 s (= ramp) | 8 / 21 ms | 4% | 1.86 GB |
| 100x10 | 1,000 | 500/s | PASS | 2.8 s (~360 joins/s) | 796 / 1,064 ms | 2% | 1.31 GB |

Interest management and pace, from the passing mixed stages (10 per lobby):

- **Near pairs:** each receiver gets **15.0 deltas/s** from each near peer, the full rate.
- **Far pairs:** **1.0/s**, exactly the designed 1 full update per second.
- **Hysteresis band:** ~11/s; the band is where the hysteresis keeps a pair near.
- **Deltas saved:** ~40% fewer deltas than all-to-all at the same send rates, and ~57% fewer than
  naive all-to-all at 15 Hz. A typical receiver had 3.4 near and 5.5 far peers, and received ~58
  msgs/s, ~2.5 KB/s.
- **Paced players:** spread players sat at 2 Hz. With 10 per lobby, about 20-30% of players were at
  2 Hz at any moment. Senders averaged **10.65 `st`/s** instead of 15.
- **Clamping:** walking or driving at legal speed was never clamped (0 `fix`).
- **Closes:** none were unexpected in any stage.

### What was reached, honestly

- **Moving players:** the local server keeps p95 under 250 ms up to about **150-200 moving players
  in the mixed layout**. That is ~2,000 incoming and ~11,000 outgoing messages per second in total.
  - The limit is the workerd **user-worker process, which runs every lobby on one JS thread locally**.
  - Latency starts to climb at ~80% busy (queueing). At 20x16 the process is at 99% and the backlog
    grows by ~0.6 s every second.
- **The 1,000-player target with moving players was not reached locally.** At 100x10:
  - welcomes queued behind movement traffic, so 33% of joins timed out;
  - latency passed 25 s;
  - server memory climbed ~150 MB/s until the guard stopped the stage.
- **Connections:** 1,000 and 2,000 idle players join and stay connected easily (workerd ~3% CPU).
  Heartbeats are auto-answered without waking the lobby. Joins top out around ~360/s.
- **Client generator:** not the bottleneck in the mixed stages (≤ 80% of 2 threads at the knee,
  event-loop p99 ≤ 10 ms). It was saturated in the 1x32 cluster run, where one thread handles one
  lobby receiving ~15,000 msgs/s. So that run's latency is an upper bound. In the failing
  20x16 / 100x10 runs the client was at ~110-117% of 2 threads with low event-loop delay, so it was
  keeping up; the server was not.

## Phase 2 performance pass (2026-12-06 CT)

The matching baseline and optimized runs use Node 24.22.3, Wrangler 4.171.0 and a four-CPU quota.
Each moving stage uses the mixed layout, 30 seconds of steady movement, five seconds of warm-up,
100 joins per second and two client threads. The performance changes cache socket identities
when connected or restored, checkpoint movement-only state on a two-second timer and reuse
one encoding per fan-out message.

```sh
STAGES=20x10,20x16 npm run load:online                          # baseline at 4e86c3c
STAGES=10x10,20x10,20x16,30x10,50x10,100x10 npm run load:online  # optimized, stops at first failure
MOVE=0 LOBBIES=100 PLAYERS=10 npm run load:online                # optimized, idle connections
```

### Synthetic adapter benchmark

A Node benchmark exercised `Lobby.webSocketMessage` and `LobbyCore` with clustered mock
sockets and JSON cloning to simulate attachment reads and writes. It replayed 1,000 legal
movement ticks per sample after 200 warm-up ticks, advanced the test clock 67 ms per tick and
reported the median of five alternating baseline/optimized samples. Measurements cover message
parsing, movement validation, fan-out and checkpoint scheduling in the mocked adapter.

| Nearby lobby seats | Baseline wall µs/input | Optimized wall µs/input | Deliveries/input, both revisions |
|---:|---:|---:|---:|
| 16 | 10.459 | 2.815 | 15 |
| 32 | 14.534 | 3.587 | 31 |

Steady movement averaged one attachment read and write per input at baseline. The optimized
path averaged zero reads and 0.033 writes per input. The real workerd runs below include socket
delivery, the local proxy and scheduling overhead.

### Moving players

The verification reports identify baseline `4e86c3c` by the server source fingerprint
`ef5de3d5d3a03e74` and optimized `5c15f38` by `dc2c70c8d382626f`.

| Revision | Lobbies × seats | Welcomed | Result | Incoming msg/s | Outgoing msg/s | Relay p95 | User worker / proxy CPU | Peak server RSS |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| Baseline | 20 × 10 | 200/200 | Pass | 2,274.9 | 11,276.8 | 15.25 ms | 81.4% / 15.1% | 854.4 MB |
| Baseline | 20 × 16 | 320/320 | Fail | 3,582.8 | 25,914.6 | 6,438.75 ms | 102.6% / 29.9% | 3,083.5 MB |
| Optimized | 10 × 10 | 100/100 | Pass | 1,133.0 | 5,685.4 | 4.25 ms | 55.1% / 7.8% | 753.3 MB |
| Optimized | 20 × 10 | 200/200 | Pass | 2,276.8 | 11,249.3 | 13.45 ms | 81.4% / 14.4% | 858.7 MB |
| Optimized | 20 × 16 | 320/320 | Fail | 3,558.7 | 25,206.1 | 7,504.45 ms | 102.0% / 30.1% | 3,350.5 MB |

Both revisions passed at 200 moving players on this machine with similar CPU use and throughput.
The optimized revision had slightly lower p95 at 200 and higher p95 under saturation at 320.
Both runs hit the local user worker's CPU ceiling at 320, and all 320 sockets were still open at
the end of the six-second teardown window. The optimized stage exceeded the 250 ms p95 limit,
so the tool stopped before the remaining moving stages. Sustained moving capacity reached 200
players in this matrix.

At 100 players, each receiver got 15.09 updates/s per near peer and 1.01 per far peer. Interest
management reduced delivered deltas by 43.9% from same-rate fan-out and 58.0% from a 15 Hz
all-to-all baseline. The mean sender rate was 11.231 movement messages/s/player plus 0.0999
heartbeats. On the Cloudflare model that yields 2,021.5 Durable Object requests per player-hour
for movement or 2,039.5 including possible heartbeat billing. The conservative active duration
is 46.08 GB-s per player-hour for ten seats, or 460.8 GB-s per lobby-hour. The load run measured
messages and local CPU. Duration uses the Cloudflare billing model in [HOSTING.md](HOSTING.md).

### Idle connections

| Lobbies × seats | Welcomed | Result | Time to all welcomed | Join p50 / p95 | User worker / proxy CPU | Peak server RSS | Unexpected / lingering closes |
|---:|---:|---|---:|---:|---:|---:|---:|
| 100 × 10 | 1,000/1,000 | Pass | 9.99 s | 8 / 18 ms | 1.0% / 0.7% | 1,242.7 MB | 0 / 0 |

The 30-second idle window sent 0.1 heartbeats/s per player, equivalent to at most 18 requests
per player-hour if Cloudflare bills auto-responses. The report's duration field applies the
active-lobby formula even on `MOVE=0`. Hibernating objects incur no duration while asleep. Live
quiet lobbies also receive the host's 30-second world sync, which can briefly wake them.

## Cloudflare billable units (estimates from the original measured message counts)

Basis:

- **Requests:** incoming WebSocket messages bill as 1/20 of a Durable Object request. Outgoing
  messages are not billed. A WebSocket upgrade is 1 request per session.
- **Duration:** a lobby where anyone is moving, even a paced player at 2 Hz, never sits idle long
  enough to hibernate. So its DO is billed for the full wall-clock time at 128 MB: 0.128 GB x 3600 s
  = **460.8 GB-s per active lobby-hour**. This is the same convention as `docs/ONLINE.md`.
- **Idle lobbies:** a lobby where nobody moves sends only auto-answered heartbeats and can hibernate,
  costing about zero duration.
- **Heartbeats:** listed separately (0.1 msg/s per player), in case auto-answered messages are billed.

| Scenario (measured) | Incoming msgs / player / s | DO requests / player-hour | GB-s / player-hour |
|---|---:|---:|---:|
| Mixed, 10 per lobby (pace active) | 10.65 + 0.1 heartbeat | **1,917** (1,935 incl. heartbeats) | **46.1** |
| Everyone near (cluster), 16 per lobby | 15.0 + 0.1 | 2,700 (2,717) | 28.8 |
| Everyone near, 32 per lobby | 15.0 + 0.1 | 2,700 (2,717) | 14.4 |
| Naive (no pace), any lobby size | 15.0 | 2,700 | 460.8 / players per lobby |
| Idle (connected, not moving) | 0 + 0.1 | 0 (18 if heartbeats are billed) | ~0 (hibernates) |

These map to plan limits as follows. The pricing below is **assumed: verify on Cloudflare's pricing
page before using it in `docs/HOSTING.md`.** Free is 100,000 DO requests and 13,000 GB-s per day.
Paid is $5/month including 1M requests and 400,000 GB-s per month, then $0.15 per million requests
and $12.50 per million GB-s.

- **Free plan, request limit:** 100,000 / 1,935 ≈ **52 player-hours/day** in the mixed layout, and
  ≈ 37 if everyone is always near someone. `docs/ONLINE.md`'s 37 assumed 15 Hz non-stop.
- **Free plan, duration limit:** 13,000 / 460.8 ≈ **28 active lobby-hours/day**. That is ~280
  player-hours with 10 per lobby, so on Free the **request limit binds first** unless lobbies hold
  only 1-2 players.
- **Paid plan, beyond the included amounts:**

  | Lobby size | Requests | Duration | Total per 1,000 player-hours |
  |---|---|---|---:|
  | 10 per lobby (mixed) | 1.94 M = $0.29 | 46,080 GB-s = $0.58 | **≈ $0.87** |
  | 16 per lobby (everyone near) | 2.72 M = $0.41 | 28,800 GB-s = $0.36 | ≈ $0.77 |

  Duration dominates for small lobbies.
- **Not included above:** Worker requests (one per lobby creation and one per join), Stats DO
  writes (coalesced, one per join/leave burst plus a refresh every 15 min) and D1. They are small
  next to movement.

Each run's JSON has these numbers under `stages[].billing`.

## Caveats

- **Local is not the edge.** Locally, `wrangler dev` runs **every lobby in one workerd process on a
  single JS thread**, behind an extra proxy workerd process (~10-30% CPU here) with the inspector
  enabled. On Cloudflare, **each lobby is its own Durable Object**, so total capacity scales out
  lobby by lobby. Local totals (~200 moving players) say nothing about how many lobbies production
  can hold.
- **The per-lobby (per-DO) numbers are the useful ones.** A DO is single-threaded in production too.
  - A 16-player lobby with everyone near used ~34% of one local core.
  - A 32-player lobby with everyone in one spot used ~86% of one local core and produced ~15,000
    outgoing msgs/s. Production hardware without the dev proxy should do better, but a full
    32-player lobby all in one place is the case to watch.
- **The box is shared** with other agents (box CPU was 40-65% during the larger runs) and has 4 cores.
  workerd and the client generator compete for them. Expect run-to-run noise: 20x10 passed once and
  failed once.
- **Hot reload:** `wrangler dev` hot-reloads when server source changes and drops every socket. The
  tool detects this through a content hash, discards the stage and re-runs it.
- **Loopback only:** latency is measured on loopback, with no internet RTT. It is the server's
  queueing and processing time plus local socket overhead.
- **Simple movement:** the synthetic driving is simple (constant speed, sinusoidal weave), so the
  delta size (`{t,s,x,z}` ≈ 40 bytes) is close to the real client's while driving. On foot, more
  fields change (`r`, `a`).

## Server observations

1. **No backpressure under overload** (`server/src/lobby.ts`). When the lobby isolate cannot keep up:
   - incoming messages queue without bound (server RSS grew to 2.8-4.5 GB);
   - `welcome`s are delayed past 20 s (joins time out);
   - `bye`s were still unprocessed 6 s later.

   The soft caps (`MAX_LOBBIES`, `MAX_ONLINE_PLAYERS`) count lobbies and players, not message load.
   In production this only bites if a single lobby overloads its own DO; see the per-DO numbers above.
2. **Hot-path checkpointing.** The socket cache is populated on upgrade and rebuilt on wake.
   Position, budget and uncredited progress share an in-memory checkpoint timer that flushes
   before normal hibernation. Placement, accepted warps, interest-list changes and credit
   handoffs checkpoint immediately. A closing seat credits its latest in-memory progress as
   the adapter retires its attachment. Forced eviction can restore a checkpoint up to roughly
   two seconds behind under normal scheduling. The first movement then gets a one-time, bounded
   allowance for elapsed movement time outside the usual burst window.
3. **Range-entry snapshots can be stale by design.** A mover that comes into range of a paced
   (2 Hz) player receives that player's last state, which can be up to 500 ms old. The interpolation
   buffer hides this. It shows up in the "full-state age" metric, not in delivery latency.
4. **Pace behaves as designed.** A lonely player gets `pace 2`, and the next joiner or approaching
   player sends it back to 15. The last player left in a lobby is paced down on teardown, which is
   expected.
