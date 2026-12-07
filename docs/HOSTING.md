# Hosting and costs for a parent or guardian

This page estimates what it costs to run Bentonville Getaway 6ix online and explains how a
parent or guardian can control usage and switch online play off.

> **The owner is under 18.** A parent or guardian owns the Cloudflare account, billing, secrets
> and any domain, and runs the setup commands below.

Cloudflare and Vercel prices were checked on **December 6, 2026 (Central)**. Confirm current
rates before choosing a plan. [Pricing sources](#sources)

---

## 1. Summary

### What runs where

| Part | Service | Plan today | What it costs to run |
|---|---|---|---|
| The website (the game itself, ~1.2 MB compressed download plus radio songs) | Vercel | Hobby (free), auto-deploys from `main` | Data transfer and requests |
| Online server: one small program (the "Worker") that creates lobbies and hands players to them | Cloudflare Workers | Not deployed yet. Starts on Free | Requests (a few per player per hour) |
| One **Durable Object** (a tiny always-available server) per lobby. It relays positions between players and sleeps when nobody moves (Hibernation API) | Cloudflare Durable Objects (SQLite backend) | Free, then Paid | **Incoming WebSocket messages** (billed 20 messages = 1 request) and **duration** (time awake × 128 MB). These two lines are almost the whole bill |
| 8 small "Stats" Durable Objects (counts only, for `/health` and the soft caps) | Cloudflare Durable Objects | Same | Close to nothing |
| Anonymous profiles, progress, and earned cosmetic wallets | Cloudflare D1 (SQLite database) | Same | Profile reads and writes, wallet receipts, inventory and storage. See section 2.10. |

Single player never touches Cloudflare. If online play is off or broken, the game still works.

### Monthly cost: online players

"Concurrent" means players online **at the same moment at the busiest time of day**. To turn
that into a monthly bill we assume each peak player-slot is used **6 hours a day** on average
(for example a 3-hour evening peak and quieter hours around it). So monthly player-hours are
`concurrent × 6 × 30`. Lobbies average 8 players. Players move 60 % of the time; while moving
they are near someone half the time (15 messages a second) and alone the other half
(2 a second). Section 2 shows every step.

| Peak concurrent players | Player-hours / month | Plan | Workers + Durable Objects + D1 per month (conservative) | If the Durable Object only bills while working (Cloudflare's own hibernation example) | Same players online **24 hours a day** (conservative) |
|---|---|---|---|---|---|
| 10 | 1,800 | **Free** fits (60 player-hours a day, limit ~105) | **$0** | $0 | Free does not fit; Paid ≈ **$18.40** |
| 100 | 18,000 | Paid | **≈ $20** ($5 + $2.55 requests + $12.50 duration) | ≈ $20 | ≈ $65 |
| 1,000 | 180,000 | Paid | **≈ $156** ($5 + $25.50 + $125) | ≈ $81 | ≈ $632 |
| 10,000 | 1,800,000 | Paid, with higher soft caps than the current 200 lobbies / 1,600 players | **≈ $1,561** ($5 + $256.35 + $1,300) | ≈ $811 | ≈ $6,263 |

This table covers lobby traffic and base profile progress. D1 stays inside the included allowance
for that workload. Section 2.10 budgets the optional wallet and shop activity separately. The
10,000-player, 24-hour estimate includes about $5 in Worker requests and CPU and $40 in Durable
Object SQLite writes. Account-wide log use is separate. See section 2.8.

The conservative column budgets a lobby's Durable Object for the full time it has active
players. The hibernation column illustrates a separate 10 ms/message wall-time assumption.
Actual Cloudflare duration depends on how long the object is ineligible for hibernation. The
local test provides traffic counts for the estimates in [section 3](#3-measured-numbers-from-the-load-test).

### Monthly cost: website visitors (Vercel)

The phase 2 production build measured about **3.4 MB of code, or ~1.2 MB compressed**, for a
first-time visitor (Rapier physics, with its WebAssembly
built in, is 830 KB of that compressed). Hashed files under `/assets/` are cached for a year, so
returning visitors download almost nothing. The radio songs (`public/radio`, 19 MB in total,
0.4 to 2.2 MB each) only download when a station is played. We plan with **3 MB per visit on
average** (code for first-time visitors plus a few songs) and **about 15 requests per visit**.

| Visits / month | Data transfer | Requests | Fits Hobby (free)? | Cost |
|---|---|---|---|---|
| 1,000 | 3 GB | 15,000 | Yes | **$0** |
| 10,000 | 30 GB | 150,000 | Yes | **$0** |
| 100,000 | 300 GB | 1.5 million | No | Pro plus 10M Flat Rate CDN **$40** |
| 1,000,000 | 3,000 GB | 15 million | No | Pro plus 50M Flat Rate CDN **$120** |

Hobby covers roughly **33,000 visits a month** at 3 MB each, or up to about 80,000 without radio
at 1.2 MB per visit and fewer requests. The Hobby allowances are 100 GB and 1 million CDN
requests per month. Hobby is for personal, non-commercial use. Usage past a limit can pause
the feature until allowance resets or the account upgrades.
[Vercel pricing](https://vercel.com/pricing) · [Vercel fair-use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)

The Pro estimates budget for sustained traffic, include one paid seat and exclude tax. Vercel
includes 1 million requests and 1 TB with Pro's Flat Rate CDN. The 10M and 50M tiers add $20
and $100 per month, respectively. New Pro teams default to Flat Rate CDN. Vercel may raise
the next billing cycle's tier if sustained usage exceeds current capacity.
[Flat Rate CDN pricing](https://vercel.com/changelog/flat-rate-cdn-is-now-ga-for-pro-teams) · [Vercel service terms](https://vercel.com/legal/service-terms#flat-rate-cdn)

---

## 2. The formulas, step by step

Redo these with your own usage numbers. The Cloudflare prices come from its official
documentation linked below.

### 2.1 Prices used

| Item | Workers Free (per day, resets 00:00 UTC) | Workers Paid ($5 a month minimum, per month) |
|---|---|---|
| Worker requests | 100,000 | 10 million included, then $0.30 per million |
| Worker CPU time | 10 ms per request | 30 million CPU-ms included, then $0.02 per million CPU-ms |
| Durable Object requests (HTTP, RPC, WebSocket connects, alarms, incoming messages ÷ 20) | 100,000 | 1 million included, then $0.15 per million |
| Durable Object duration (GB-s = seconds awake × 0.128 GB) | 13,000 GB-s | 400,000 GB-s included, then $12.50 per million GB-s |
| Durable Object SQLite rows read | 5 million | 25 billion included, then $0.001 per million |
| Durable Object SQLite rows written | 100,000 | 50 million included, then $1.00 per million |
| Durable Object stored data | 5 GB total | 5 GB-month included, then $0.20 per GB-month |
| D1 rows read | 5 million | 25 billion included, then $0.001 per million |
| D1 rows written | 100,000 | 50 million included, then $1.00 per million |
| D1 storage | 5 GB total (500 MB per database) | 5 GB included, then $0.75 per GB-month; 10 GB per database |

Important billing rules from Cloudflare's Durable Objects pricing page:

* **Incoming WebSocket messages are billed 20:1**: 100 incoming messages = 5 requests.
* **Outgoing messages are free.** Forwarding one update to 7 players bills for one incoming
  message. Interest management reduces fan-out work and bandwidth, and the 2 Hz sender pace
  also reduces incoming requests while a player has no nearby peers.
* **Opening a WebSocket counts as 1 request.**
* **Heartbeats answered by `setWebSocketAutoResponse` "will not incur additional wall-clock
  time, and so they will not be charged."** The page does not say clearly whether they still
  count toward the 20:1 request total, so this doc counts them as messages to be safe.
* **Duration is billed at 128 MB** whether the memory is used or not. An idle object that can
  hibernate (all its sockets use the Hibernation API, as here) is not billed for duration.
* Overage is **rounded up** to the next million before the price applies (500,000 extra GB-s
  bills as 1 million).

### 2.2 Incoming messages per player-hour

What the game sends (from `src/online/protocol.ts`, `session.ts`, `connection.ts`, `runtime.ts`):

| Message | Rate | Per hour |
|---|---|---|
| Position update while moving and **someone is within 300 m** (`SEND_HZ`) | 15 per second | 54,000 |
| Position update while moving and **nobody is near** (server sends `pace` → `FAR_HZ`) | 2 per second | 7,200 |
| Standing still | nothing is sent | 0 |
| Heartbeat (auto-answered, never wakes the lobby) | every 10 s | 360 |
| Host world sync (`WORLD_SYNC_SECONDS`) | every 30 s, plus on guest join or a regional weather toggle | ≈ 120 per lobby plus events |
| Co-op relay board updates | at most once a second for unchanged active boards, also on change | ≈ 360 per lobby if active for 10% of the hour, plus changes (assumption) |
| Quick-chat, reports, host controls, hello/bye | rare | ≈ 50 per player (assumption) |

With 60 % of time moving and half of that near someone:

```
moving  = 0.6 × (0.5 × 54,000 + 0.5 × 7,200) = 0.6 × 30,600 = 18,360
total M = 18,360 + 360 + (120 + 360) / 8 + 50 = 18,830 incoming messages per player-hour
```

Continuous movement with nearby players is about **54,400 messages per player-hour**, including
heartbeat allowance. The server's token bucket (`RATE.all`) accepts a sustained 30 messages per
second excluding auto-answered heartbeats. Cloudflare can count excess incoming messages until
the connection closes. The server disconnects a player after 120 dropped messages.

### 2.3 Durable Object requests per player-hour

```
messages:          18,830 ÷ 20                         ≈ 942
connections:       1.33 sessions per hour (45-minute sessions) × 1 WebSocket connect   ≈ 1.3
stats reports:     1.33 × 2 (join + leave) + lobby re-reports 4/h ÷ 8 players          ≈ 3.2
alarms:            4 per lobby-hour ÷ 8                                                 = 0.5
lobby creation:    1 init per lobby (8 players, ~1.5 h)                                ≈ 0.1
stats cap reads:   up to 8 per uncached lobby creation or socket upgrade                varies
R ≈ 950 Durable Object requests per player-hour with shared cached cap reads
```

Movement drives most of the request bill. If every socket upgrade misses the cap cache, shard
reads can add roughly 11 requests per player-hour at the assumed turnover rate. Continuous
movement at full rate costs about **2,720** requests per player-hour before join overhead.

Cost per player-hour on Paid: 950 × $0.15 ÷ 1,000,000 = **$0.00014**.

### 2.4 Durable Object duration

A lobby's Durable Object is awake while messages keep arriving. With 8 players and anyone
moving, that is nearly all the time, so the conservative model is:

```
one lobby awake for one hour = 3,600 s × 0.128 GB = 460.8 GB-s
per player-hour (8 per lobby) = 460.8 ÷ 8         = 57.6 GB-s
cost per lobby-hour on Paid   = 460.8 × $12.50 ÷ 1,000,000 = $0.00576
```

Cloudflare's example 4 assumes 10 ms of wall time for each message spaced far enough apart for
hibernation. For comparison, 8 × 18,830 × 0.010 s × 0.128 GB ≈ **193 GB-s per lobby-hour**
(58 % below the conservative estimate). Lobby timers can make the object ineligible for
hibernation between messages during play. Calibrate with actual Cloudflare duration before
budgeting around the lower case.

The fixed 128 MB charge makes each hour at the same activity level cheaper per player in a
larger lobby. With movement settled, auto-answered heartbeats allow a lobby to sleep between
occasional world syncs and maintenance events.

The 8 Stats shards only wake for a few milliseconds per report or read, which is negligible.

### 2.5 Worker requests

| Call | When | Per player-hour |
|---|---|---|
| `GET /lobbies/CODE/ws` (WebSocket upgrade) | each join or reconnect | ≈ 1.3 |
| `GET /profiles/me` | opening the online menu | ≈ 1.3 |
| `POST /lobbies` | once per lobby | ≈ 0.1 |
| `POST /profiles`, `/profiles/restore`, `DELETE /profiles/me` | rare | ≈ 0.1 |
| `/health` | only you, or a monitor you set up (the game never calls it) | 0 |

Budget **≈ 3 Worker requests per player-hour**, with 5 ms of CPU per request as a planning
assumption. WebSocket messages go straight to the lobby after upgrade. At 10,000 concurrent
players for 6 hours a day, that is 5.4 million requests and 27 million CPU-ms, both included.
At 10,000 for 24 hours a day, budget $3.48 for 11.6 million extra requests and $1.56 for 78
million extra CPU-ms.

Health checks, creations and join attempts share a 15-second Stats cache per Worker instance.
A fresh read can contact all 8 Stats shards. A health monitor that refreshes the cache once
per minute uses up to 11,520 of the 100,000 daily Durable Object requests. A 15-minute interval
uses up to 768.

### 2.6 D1 (profiles) rows

| Action | Rows read | Rows written | How often |
|---|---|---|---|
| Read profile (`GET /profiles/me`) | ~2 | 0, or 2 once a day (last-seen day + its index) | per session |
| Validate an optional profile token at lobby hello | ~1 | 0 | each socket join with a valid signed token |
| Progress credit (play time and distance, 2 updates in one batch) | ~3 | ~1 | when leaving with credit, and every 10 min of active play |
| Create profile | ~1 | ~5 (two rows and their indexes) | once per player |
| Daily clean-up (cron 09:17 UTC) | rows that expire | rows deleted | once a day |

The profile's session counter credits a visit after **30 seconds of active play**. Empty
join-and-leave loops earn no session or time credit.

Per player-hour, the model budgets 0.6 × 3,600 ÷ 600 + 1.33 ≈ 4.9 credits, or about **19 rows
read and 5 rows written** including typical signed joins and profile loads. At 10,000 concurrent
players for 6 hours a day, the estimate is 34 million reads and 9 million writes a month.
Estimated storage of 0.5 KB per profile puts one million profiles at about 0.5 GB.

### 2.7 Durable Object storage rows

Each lobby writes settings on change, regular clock updates at most once a minute, its alarm
when its deadline changes, and stats on joins, leaves and every 15 minutes while occupied.
Movement snapshots use WebSocket attachments. The model budgets about **100 SQLite rows written
per lobby-hour** for settings, reconnect metadata, alarms and Stats. At 10,000 concurrent
players for 6 hours a day that is about 22.5 million writes per month, within the 50 million
included. The 24-hour case reaches 90 million writes, or about $40 beyond the inclusion.
Empty lobbies delete their stored settings after 2 minutes.

### 2.8 Workers Logs (observability)

`server/wrangler.toml` sets `[observability.logs]` to `enabled = true` and
`invocation_logs = false`. Normal WebSocket traffic generates no automatic invocation log.
Explicit reports, moderation events and errors still produce log entries.

Cloudflare's December 1, 2026 pricing gives Free **0.5 GB of ingestion per day**, with seven
days of retention. Paid includes **50 GB ingested and 10 GB-month stored per billing cycle**.
Overages cost **$0.25 per GB ingested** and **$0.10 per GB-month stored**. The allowance is
shared across covered Observability products in the account. Check daily volume under
Workers & Pages → `bta-6ix-online` → Observability, particularly if errors are recurring.

### 2.9 Putting it together

```
P   = peak concurrent × hours-per-day × 30            (player-hours per month)
L   = P ÷ average lobby size                           (lobby-hours per month)
DOr = 950 × P                                          (Durable Object requests)
GBs = 460.8 × L                                        (conservative duration)
Paid bill ≈ $5
          + roundUpMillions(max(0, DOr − 1,000,000)) × $0.15
          + roundUpMillions(max(0, GBs − 400,000))   × $12.50
          + Worker, D1 and storage overages when use exceeds their separate allowances
```

Worked example, 1,000 concurrent players at 6 hours a day:

```
P   = 1,000 × 6 × 30            = 180,000 player-hours
L   = 180,000 ÷ 8               = 22,500 lobby-hours
DOr = 950 × 180,000             = 171 million → 170 million over → $25.50
GBs = 460.8 × 22,500            = 10.37 million → 9.97 million over → rounded to 10 million → $125
Total ≈ $5 + $25.50 + $125     ≈ $156 a month
```

### 2.10 Earnings and Town Shop

The wallet is tied to the signed anonymous profile. Existing movement traffic funds Town Tickets
and Trail Stamps through a D1 credit bundled with normal play progress. A receipt makes the grant
safe to retry. The lobby flushes accumulated credit on the normal progress cadence, on departure,
and when eligible movement crosses a UTC day boundary. This feature uses the existing movement
and heartbeat rates.

The numbers below come from a local Miniflare D1 run using both migrations and `meta.rows_read` /
`meta.rows_written`. They show the statements that touch the wallet and provide a sizing reference.
Production usage depends on the number of owned items, the player’s day boundary, retries and
request patterns. The Cloudflare dashboard is the source for actual billed use.

| Action | Local rows read | Local rows written |
| --- | ---: | ---: |
| Existing progress credit, same seen day | 3 | 1 |
| Credit with an eligible receipt, existing wallet and day | 8 | 5 |
| First eligible receipt for a wallet, same seen day | 8 | 8 |
| Repeated receipt, same seen day | 3 | 0 |
| New receipt after the daily earn cap, same seen day | 7 | 3 |
| Wallet lookup with an existing wallet | 2 plus owned items | 0 |
| Successful purchase and resulting wallet lookup | 4 plus the wallet lookup | 2 |
| Repeat purchase and resulting wallet lookup | 3 plus the wallet lookup in this fixture | 0 |

A paid-style equip reads ownership from D1 over the existing WebSocket path. Default styles
skip the ownership lookup. Opening **Town Shop** reads the wallet over HTTP. A purchase is one
HTTP request that returns the new wallet. A new shared theme can also write lobby metadata, and
vehicle styles use socket attachments. For the estimate, assume each player-hour has 4.9 credit
batches, 1.33 shop opens, 0.1 purchases, 0.25 style equips and about three owned items on average.
Assume one earning profile-day per six player-hours. Use measured movement without a daily cap
reduction for this stress budget.

Each ordinary successful receipt adds **4 writes** above the original progress credit. Allow up
to **2 more writes** when it expires, including index overhead. The local mass-delete fixture
reported one write per expired receipt or day row. Allow another **4 writes per earning profile-day**
for the day record and its age index on insertion and expiry. A new wallet adds a one-time row.
That gives about **30.3 extra D1 writes, 50 extra D1 reads and 1.43 extra Worker HTTP requests per
player-hour** under the assumptions above. The extra reads include receipt pruning, shop lookups
and entitlement checks. Receipts and day records older than seven UTC-date days are pruned by the
daily cleanup. Profile deletion removes the wallet and its related rows.

| Scenario | Added D1 writes in 30 days | Total D1 writes incl. base progress | Added Worker HTTP requests | Estimated additional Worker and D1 usage charges |
| --- | ---: | ---: | ---: | ---: |
| 10 peak slots, 6 h/day | 54,500 | 63,500 | 2,600 | $0 under plan limits |
| 100 peak slots, 6 h/day | 545,000 | 635,000 | 25,700 | $0 under plan limits |
| 1,000 peak slots, 6 h/day | 5.45 million | 6.35 million | 257,000 | $0 under plan limits |
| 1,600 slots, 24 h/day | 34.91 million | 40.67 million | 1.65 million | $0 within the Paid allowances |
| 10,000 peak slots, 6 h/day | 54.54 million | 63.54 million | 2.57 million | About $14, mostly D1 writes |
| 10,000 slots, 24 h/day | 218.16 million | 254.16 million | 10.30 million | About $208, mostly D1 writes |

These are add-ons to the lobby and profile costs in section 1. Workers CPU uses the existing 5 ms
per HTTP request assumption. The two 10,000-player scenarios require higher lobby and player caps.
At 10,000 slots for six hours per day, the receipts model holds about 2.35 million recent rows
across eight UTC-date buckets, or approximately **0.47 GB** at an assumed 200 bytes per receipt
including indexes. Wallet, day and inventory storage are extra. At the current 1,600-player cap
around the clock, the same model holds about 1.5 million recent receipts, or **0.30 GB**. Check the
D1 dashboard for actual stored size and usage after enabling hosted play. On Free, the earlier
lobby request quota still binds before wallet writes under these examples.

---

## 3. Measured numbers (from the load test)

The optimized 10-lobby test kept 100 players moving for 30 seconds at 4.25 ms p95 delivery
latency on loopback. The mixed layout averaged **11.231 position updates per player per
second**, plus 0.100 auto-answered heartbeats. Across the test, clients sent **1,133
messages/s** and received **5,685 messages/s**. Nearby peers received about 15 updates/s per
pair and far peers about one. Fan-out fell **43.9%** compared with delivering every accepted
update to every peer at the same send rates, and **58.0%** compared with all-to-all at 15 Hz.
The 2 Hz pace for isolated players cut incoming movement traffic by about 25% from the
unpaced 15 Hz case.

| Unit | Estimate from the 100-player measured workload |
|---|---:|
| Durable Object requests per player-hour from WebSocket messages | 2,021.5 without heartbeat allowance, 2,039.5 including it |
| Durable Object GB-s per player-hour with 10 people per lobby | 46.08, assuming a full hour of active time for each lobby |
| Free request allowance | About 49 player-hours per day including heartbeat allowance |
| Marginal Paid cost per 1,000 player-hours | About $0.88 after the included allowances, before upgrades, alarms and Stats requests |

The local user-worker process averaged 55.1% of a CPU core in this run, or roughly **0.49
core-ms per incoming message** including handling and fan-out. Cloudflare bills time a lobby is
active or ineligible for hibernation. That wall time is separate from local CPU time and the
test does not observe it. The table budgets duration at 0.128 GB for all 3,600 seconds of an
active lobby-hour. Section 1 uses its separate typical-play assumptions for a monthly budget.

The largest passing moving stage on this local box used **20 lobbies and 200 moving players**
at 13.45 ms p95. It delivered about 11,249 outgoing messages/s and received about 2,277
incoming messages/s. The next stage, 20 lobbies and 320 moving players, measured about
7.5 seconds p95 against a 250 ms pass threshold. Local workerd runs every lobby in one
user-worker process. Production schedules lobbies separately, so a production concurrency
estimate requires Cloudflare telemetry.

The idle stage welcomed **1,000 players across 100 lobbies** in 9.99 seconds, at 18 ms p95 join
latency and 1% user-worker CPU in the steady window. The only steady client traffic was 0.1
auto-answered heartbeat/s per player, or up to 18 requests per player-hour under the
conservative heartbeat allowance. The hibernation model budgets near-zero duration once idle
lobbies settle. Joins, normal client world sync and maintenance each add brief activity.
[Load-test setup, stage results and caveats](LOAD-TEST.md)

---

## 4. Free plan: what it supports

| Limit (per day, resets 00:00 UTC) | Typical play (950 requests per player-hour) | Everyone moving near each other non-stop (2,720 per player-hour) |
|---|---|---|
| 100,000 Durable Object requests | **≈ 105 player-hours a day** | ≈ 37 player-hours a day |
| 13,000 GB-s duration (460.8 per lobby-hour) | **≈ 28 lobby-hours a day** (≈ 67 under the illustrative 10 ms model) | same |
| 100,000 Worker requests (3 per player-hour) | ≈ 33,000 player-hours, never the limit | same |
| 100,000 DO rows written (100 per lobby-hour) | ≈ 1,000 lobby-hours | same |
| D1 5 million reads and 100,000 writes | about 2,800 player-hours per day in the wallet budget in section 2.10 | depends on shop traffic and credit cadence |

With lobbies of 8, the request limit runs out first: about **105 player-hours a day ≈ 13
lobbies of 8 playing for an hour**. With small lobbies of 2, duration runs out first:
28 lobby-hours ≈ 56 player-hours. At 6 hours a day, the Free plan covers about **15 players at
peak**.

**When a daily limit is hit:** Cloudflare refuses further Durable Object operations until
00:00 UTC (6 PM Central in winter). New lobbies and joins fail, and the game shows "server busy".
Players already in a lobby may be disconnected. **Single player is not affected at all**, and
the website keeps working. Community reports say the block sometimes lasts a little after
00:00 UTC while usage numbers catch up. On the Free plan the bill is always **$0**: the limits
are hard stops, never charges.

---

## 5. Moving to Workers Paid, and how to cut costs

### 5.1 When to move to Workers Paid ($5 a month, billed to the parent)

Move when **any** of these happens on several days in one week:

1. Cloudflare dashboard → Durable Objects shows more than **~70,000 requests a day** or more than
   **~9,000 GB-s a day** (70 % of the free amount).
2. Players get "server busy" while both counts on `/health` are below their soft caps and the
   Cloudflare dashboard shows the account reaching a Free limit.
3. Peak concurrent players are regularly above **~15**.

**What changes:** daily limits become monthly included amounts (1 million DO requests, 400,000
GB-s, 10 million Worker requests and so on), and anything over them is billed. No code changes,
and no redeploy is needed for the plan change. Right after upgrading, set the spending limits in
section 6.3. At the levels above, Paid costs **$5 to ~$20 a month**.

**Next steps after that:**

* **Raise the soft caps only on purpose** (section 6.1). Raising them raises the worst-case bill.
* **Vercel Pro ($20 a month)** for commercial use or more than Hobby's 100 GB / 1 million
  requests a month (about 33,000 visits under the assumptions above).
* Cheaper alternative to Vercel Pro for bandwidth: move the radio MP3s (most of the bytes) to
  Cloudflare R2, which does not charge for downloads. That needs a small code change and is an
  account step for the parent.

### 5.2 Cost-cutting levers

The effect is on the **conservative** typical-play numbers (950 requests and 57.6 GB-s per
player-hour). Duration is about 80 % of the Paid bill at scale, so levers that cut it matter most.

| Lever | Where | Effect on the bill | Trade-off |
|---|---|---|---|
| **Hibernation** (already on) | `lobby.ts` | Idle lobbies can sleep between world syncs and maintenance. Heartbeats add no duration | None. Keep it |
| **Bigger lobbies** (`MAX_PLAYERS`, default 16, average assumed 8) | `wrangler.toml` / host choice | Duration per player-hour = 460.8 ÷ lobby size: 8 → 57.6, 16 → 28.8 GB-s (**−50 % duration**) | More players near each other means more 15 Hz messages |
| **`SEND_HZ` 15 → 10** | `src/online/protocol.ts` | Messages 18,830 → 13,430 per player-hour (about **28% fewer requests**). About 147 player-hours a day on Free at typical play | Slightly less smooth remote players |
| **`FAR_HZ` 2 → 1** | `protocol.ts` | −1,080 messages per player-hour (**−6 % requests**) | Minimap dots update once a second |
| **Interest radius** (`NEAR_ENTER` 300 / `NEAR_EXIT` 360 m) | `protocol.ts` | Fewer "near" pairs means more players drop to 2 Hz. Near share 50 % → 30 % gives **−30 % requests** | Must stay above the 220 m draw distance, or visible players stutter |
| **Delta size** (only changed fields are sent) | `session.ts` | **≈ 0 on the bill**: Cloudflare bills messages, not bytes, and outgoing is free. A little less CPU | Already small |
| **World-sync interval** (30 s) | `protocol.ts` / `runtime.ts` | Going from 5 s to 30 s saves about 30 requests per lobby-hour (**< 1 %**). Regular clock writes are also batched independently | Guests' clocks drift slightly between syncs |
| **Soft caps** (`MAX_LOBBIES`, `MAX_ONLINE_PLAYERS`) | `wrangler.toml` | Limits the worst case (section 6.1) | "Server busy" at peak |
| **Invocation logs off** (`invocation_logs = false`) | `wrangler.toml` | Removes the automatic log volume from gameplay traffic. Explicit moderation and error logs remain | Per-request automatic entries are unavailable |

---

## 6. Spending cap and kill switch

### 6.1 In-app soft caps

`server/wrangler.toml` sets `MAX_LOBBIES = "200"` and `MAX_ONLINE_PLAYERS = "1600"`.
The Worker refuses new lobbies at either cap and passes a player-cap flag to existing lobbies
when a socket connects. The lobby rejects new seats at hello when flagged. Players can still
return to their current or recently dropped seat if it is available.

The caps use approximate occupied-lobby and player counts from 8 Stats shards, cached for
15 seconds per Worker instance. Counts can lag bursts. If fresh totals are unavailable, the
Worker can continue admitting connections. These settings limit typical usage and work
alongside the parent-controlled spending settings in section 6.3.

To budget a high-usage month at the current caps, model **200 active lobbies and 1,600 players
for 720 hours**. At 460.8 GB-s per lobby-hour this is 66.36 million GB-s, or **$825** after the
included allowance and billing round-up.

| Traffic per player | Modeled requests per player-hour | Requests per month | Request charge | Workers Paid total with $825 duration |
|---|---:|---:|---:|---:|
| Typical play | 950 | 1.094 billion | $164.10 | **$994.10** |
| Continuous 15 Hz movement | 2,720 | 3.133 billion | $469.95 | **$1,299.95** |
| Sustained 30 Hz at the server's rate limit | 5,420 | 6.244 billion | $936.45 | **$1,766.45** |

The totals include the $5 subscription. Normal Worker, D1 and SQLite usage at those caps
fits the Paid allowances in the baseline model. The optional wallet estimate at the same
cap also fits the Worker and D1 Paid allowances under its assumptions. Repeated excess messages,
reconnects or unrelated account usage can raise the invoice. The 30 Hz row is a stress budget at
the sustained accepted rate, with heartbeat allowance. See section 2.10 for wallet and shop traffic.

The monthly estimates below use 15 Hz movement, with `P = player cap × 720`
and `L = lobby cap × 720` in the section 2.9 formula.

| Lobby cap | Player cap | Monthly estimate |
|---:|---:|---:|
| 5 | 80 | $53.40 |
| 20 | 320 | $186.40 |
| 200 | 1,600 | $1,299.95 |

### 6.2 Kill switch: `ONLINE_ENABLED=false`

With this set, new lobbies, joins, profile creation and restore get a friendly "online play is
turned off" message. Profile reads and deletes keep working, and single player is not affected.
A redeploy restarts the lobby objects, so players in a lobby are normally disconnected, and when
their game tries to reconnect it is told online play is off.

The parent can flip it either way:

* **Dashboard (fastest, no computer setup):** Cloudflare dashboard → Workers & Pages →
  `bta-6ix-online` → Settings → Variables and Secrets → edit `ONLINE_ENABLED` to `false` →
  Save/Deploy. **Also change it in `server/wrangler.toml`**, because the next
  `npx wrangler deploy` replaces dashboard variables with the values in the file.
* **File:** set `ONLINE_ENABLED = "false"` in `server/wrangler.toml`, then in `server/` run
  `npx wrangler deploy`.

Set it back to `"true"` the same way to switch online play on again.

### 6.3 Cloudflare spending limits and alerts

On **2026-11-13** Cloudflare launched **Spend Management (beta)** for pay-as-you-go (Workers
Paid) accounts:

* **Spending limits per product: Workers, and separately Durable Objects.** Dashboard: Billing →
  Spend Management (the changelog calls it Billing → Spend limits). With "Block usage" on,
  Cloudflare blocks new usage of that product once the bill for the current billing period
  passes the limit. For Durable Objects, new requests, SQL reads and writes and new alarms are
  refused with "Exceeded the account's spending cap for Durable Objects". The limit counts
  usage charges above the included amounts, not the $5 subscription. The block lasts until you
  raise or remove the limit, or the next billing period starts.
* **Enforcement has exceptions.** Usage reporting can lag, and already-open Durable Object
  WebSockets can continue to send messages. Stored data can also keep accruing charges.
  Limits apply account-wide by product. D1 and Workers Logs have their own allowances.
* **Email alerts:** the same screen can send email without blocking (turn "Block usage" off), and
  account-level budget alerts email you when total usage spend passes a dollar amount.

Suggested starting settings once on Paid: **Durable Objects limit $20 with Block usage on, Workers
limit $5 with Block usage on, and an account budget alert at $10.** When a block hits, online play
stops (players see "server busy") but the website and single player keep working.

On the **Free plan** there is nothing to set: the daily limits are hard stops, and the bill is $0.

### 6.4 Cloudflare rate-limiting rule

The Worker already limits each address (20 lobbies per 10 minutes, 30 joins a minute, 5
profiles an hour), but per instance only. A Cloudflare WAF rate-limiting rule is a real limit.
The Free plan includes **one rule** (counted per IP, 10-second period; check the current plan
table). WAF rules apply to a domain on Cloudflare, so this needs the Worker on a **custom
domain or route** (for example `online.example.com`), not only `*.workers.dev`
(**assumption**, not confirmed in the docs).

Suggested rule: Security → WAF → Rate limiting rules → create:
`(http.request.uri.path starts with "/lobbies") or (http.request.uri.path starts with "/profiles")`,
counted by IP, **20 requests per 10 seconds**, action **Block** for 10 seconds.

### 6.5 Full off switch (website)

In Vercel: Project → Settings → Environment Variables → **delete `VITE_ONLINE_URL`** → Deployments
→ ⋯ → **Redeploy**. The game then has no online menu target and makes **zero** network calls to
Cloudflare ("Online play is not set up yet"). Optionally also run `npx wrangler delete` in
`server/` to remove the Worker entirely.

### Which switch to use

| Situation | Do this |
|---|---|
| Bill growing faster than expected | Lower `MAX_LOBBIES` (6.1), or set a Spend Management limit (6.3) |
| Abuse or a bug right now | `ONLINE_ENABLED=false` in the dashboard (6.2) |
| Stop online play for good, or for a long time | Delete `VITE_ONLINE_URL` and redeploy the site (6.5) |
| Never get a bill | Stay on Workers Free |

---

## 7. Going-live checklist (for the parent)

**Nothing on this list has been done.** The parent or guardian does each step in their own
accounts. Steps 1 to 9 work on the free plans.

1. **Create a Cloudflare account** (parent-owned) at <https://dash.cloudflare.com/sign-up>.
   The Free plan needs no card.
2. **Log in from the repository** (opens a browser to approve):
   ```bash
   npm run server:install
   cd server
   npx wrangler login
   ```
3. **Create the profiles database** and paste the printed `database_id` into
   `server/wrangler.toml` (replacing `00000000-0000-0000-0000-000000000000`):
   ```bash
   npx wrangler d1 create bta-6ix-profiles
   ```
4. **Create the tables** in the live database. Apply all migrations, including the profile and
   wallet migrations, before enabling the Town Shop:
   ```bash
   npx wrangler d1 migrations apply DB --remote
   ```
5. **Set the signing secret** (paste 32 or more random characters when asked; never put it in a
   file or a chat). To make one: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
   ```bash
   npx wrangler secret put PROFILE_SECRET
   ```
   Without it, profiles stay off and lobbies still work.
6. **Lock the server to the game's address.** In `server/wrangler.toml` set
   `ALLOWED_ORIGINS = "https://bentonville-theft-auto-bta.vercel.app"` (comma-separate any
   custom domain too). Leave `ONLINE_ENABLED = "true"` and the soft caps as they are, or lower
   `MAX_LOBBIES` for a smaller worst case.
7. **Deploy the server:**
   ```bash
   npx wrangler deploy
   ```
   It prints `https://bta-6ix-online.<subdomain>.workers.dev`. Check it:
   `curl https://bta-6ix-online.<subdomain>.workers.dev/health` should show `"ok":true`.
8. **Point the game at it.** Vercel → Project → Settings → Environment Variables → add
   `VITE_ONLINE_URL` = the Worker URL (no trailing slash) for Production, then **Redeploy**.
   Vite builds the value into the site, so a redeploy is required.
9. **Test:** open the live game → Play online → Host a lobby, and join from a second device.
10. **Optional protection:** add a custom domain and the rate-limiting rule (6.4).
11. **After the first week:** check Durable Objects usage and Workers Logs volume in the dashboard
    (sections 2.8 and 5.1).
12. **Only if usage needs it:** upgrade to Workers Paid ($5 a month, the parent's card), then
    straight away set Spend Management limits and a budget alert (6.3).

Moderation reports: Cloudflare dashboard → Workers & Pages → `bta-6ix-online` → Logs.

---

## Sources

Cloudflare billing rates were checked against published documentation source. The Vercel
estimates use the current Flat Rate CDN tiers and the visit assumptions in section 1.

| Topic | Source | How checked |
|---|---|---|
| Workers pricing (Free/Paid, $5 minimum, requests, CPU) | <https://developers.cloudflare.com/workers/platform/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/workers/platform/pricing.mdx> | Official documentation source |
| Durable Objects pricing (requests, duration, 20:1, auto-response, SQLite rows and storage, free daily limits) | <https://developers.cloudflare.com/durable-objects/platform/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/partials/durable-objects/durable-objects-pricing.mdx> and <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/durable-objects/platform/pricing.mdx> (billing examples) | Official documentation source |
| Durable Objects lifecycle and limits | <https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/>, <https://developers.cloudflare.com/durable-objects/platform/limits/> | Official documentation source |
| D1 pricing and limits | <https://developers.cloudflare.com/d1/platform/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/partials/workers/d1-pricing.mdx> and <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/d1/platform/limits.mdx> | Official documentation source |
| Free daily reset (00:00 UTC) and error behaviour | Cloudflare docs via search excerpts; Cloudflare Community threads | Search, 2026-12-07 |
| Workers and Durable Objects spending limits | <https://developers.cloudflare.com/billing/manage/spend-management/>, <https://developers.cloudflare.com/workers/platform/spend-management/>, <https://developers.cloudflare.com/durable-objects/platform/spend-management/> | Official documentation source |
| Spend Management launch (Workers + Durable Objects, beta, 2026-11-13) | <https://developers.cloudflare.com/changelog/post/2026-11-13-spend-management/>, <https://blog.cloudflare.com/spend-management/> | Search excerpts, 2026-12-07 |
| Workers Logs / Observability pricing (from 2026-12-01) | <https://developers.cloudflare.com/workers/observability/logs/workers-logs/>, <https://developers.cloudflare.com/observability/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/observability/pricing/index.mdx> | Official documentation source |
| Rate-limiting rules (Free: 1 rule) | <https://developers.cloudflare.com/waf/rate-limiting-rules/> | Search excerpts, 2026-12-07 |
| Vercel Hobby limits, non-commercial rule, Pro and Flat Rate CDN pricing | <https://vercel.com/pricing>, <https://vercel.com/docs/limits/fair-use-guidelines>, <https://vercel.com/changelog/flat-rate-cdn-is-now-ga-for-pro-teams> | Official pricing page, guidelines and changelog |

**Assumptions to re-check when a parent first logs in:**

* Whether auto-answered heartbeats count toward the 20:1 request total (counted here to be safe:
  about 2 % of requests).
* Whether WAF rate-limiting rules can apply to a `workers.dev` address (assumed not).
* Player behaviour: 6 hours a day per peak slot, 8 per lobby, 60 % moving, half of that near
  someone, 45-minute sessions, 3 MB and 15 requests per website visit.
