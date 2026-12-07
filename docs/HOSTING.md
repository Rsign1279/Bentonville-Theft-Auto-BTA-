# Hosting and costs (for a parent or guardian)

This page covers what it costs to run Bentonville Getaway 6ix online, how to keep the bill at
zero or capped, and how to switch online play off. It is written for the parent or guardian who
would own the accounts.

> **The owner is under 18.** Every account, payment method, plan upgrade, secret and domain on
> this page must be created and owned by a parent or guardian. **Nothing has been deployed and no
> account has been created by this change.** All commands below are for the parent to run.

Prices were checked on **2026-12-07**. Cloudflare and Vercel change their prices, so check the
pages in [Sources](#sources) before you rely on any number. Where a number could not be confirmed
from an official page it is marked **(assumption)**.

---

## 1. Summary

### What runs where

| Part | Service | Plan today | What it costs to run |
|---|---|---|---|
| The website (the game itself, ~1.2 MB compressed download plus radio songs) | Vercel | Hobby (free), auto-deploys from `main` | Data transfer and requests |
| Online server: one small program (the "Worker") that creates lobbies and hands players to them | Cloudflare Workers | Not deployed yet. Starts on Free | Requests (a few per player per hour) |
| One **Durable Object** (a tiny always-available server) per lobby. It relays positions between players and sleeps when nobody moves (Hibernation API) | Cloudflare Durable Objects (SQLite backend) | Free, then Paid | **Incoming WebSocket messages** (billed 20 messages = 1 request) and **duration** (time awake × 128 MB). These two lines are almost the whole bill |
| 8 small "Stats" Durable Objects (counts only, for `/health` and the soft caps) | Cloudflare Durable Objects | Same | Close to nothing |
| Anonymous profiles (random id plus play time and distance, no personal data) | Cloudflare D1 (SQLite database) | Same | Close to nothing |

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
| 1,000 | 180,000 | Paid | **≈ $156** ($5 + $25.65 + $125) | ≈ $81 | ≈ $633 |
| 10,000 | 1,800,000 | Paid, **and the soft caps must be raised** (they stop at 200 lobbies / 1,600 players) | **≈ $1,562** ($5 + $256.50 + $1,300) | ≈ $812 | ≈ $6,223 |

D1 (profiles) and Worker requests stay inside the Paid plan's included amounts in every row.
They add $0. Workers Logs could add cost at large scale; see section 2.8.

The "conservative" column assumes a lobby's Durable Object is awake the whole time anyone in it
is moving. Cloudflare's own Hibernation pricing example bills only the time spent handling
messages, which would be lower. The real number is somewhere between the two. The load-test
section ([section 3](#3-measured-numbers-from-the-load-test)) will narrow it down.

### Monthly cost: website visitors (Vercel)

Measured on 2026-12-07 from a production build of this branch: the code a first-time visitor
downloads is about **3.4 MB, or ~1.2 MB compressed** (Rapier physics, with its WebAssembly
built in, is 830 KB of that compressed). Hashed files under `/assets/` are cached for a year, so
returning visitors download almost nothing. The radio songs (`public/radio`, 19 MB in total,
0.4 to 2.2 MB each) only download when a station is played. We plan with **3 MB per visit on
average** (code for first-time visitors plus a few songs) and **about 15 requests per visit**.

| Visits / month | Data transfer | Requests | Fits Hobby (free)? | Cost |
|---|---|---|---|---|
| 1,000 | 3 GB | 15,000 | Yes | **$0** |
| 10,000 | 30 GB | 150,000 | Yes | **$0** |
| 100,000 | 300 GB | 1.5 million | **No** (100 GB and 1 million requests a month) | Pro: **$20** (1 TB included) |
| 1,000,000 | 3,000 GB | 15 million | No | Pro ≈ **$20 + ~$300 transfer + ~$10 requests ≈ $330** (overage rates are an **assumption**) |

Hobby can hold roughly **33,000 visits a month** at 3 MB each (100 GB ÷ 3 MB), or ~80,000 if
nobody plays the radio. Hobby has no overage billing. Past a limit, Vercel pauses that feature
(in most cases for up to 30 days) until you upgrade. **Hobby is for personal, non-commercial use
only.** Ads, sales, sponsorships or a paid developer make it commercial, and then Vercel Pro
($20 a month per member) is required.

---

## 2. The formulas, step by step

Redo these with your own numbers. All Cloudflare prices are from 2026-12-07 (see Sources).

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
| D1 rows written | 100,000 (assumption from secondary sources) | 50 million included, then $1.00 per million |
| D1 storage | 5 GB total (500 MB per database) | 5 GB included, then $0.20 per GB-month (assumption); 10 GB per database |

Important billing rules from Cloudflare's Durable Objects pricing page:

* **Incoming WebSocket messages are billed 20:1**: 100 incoming messages = 5 requests.
* **Outgoing messages are free.** So when the server forwards your position to 7 other players,
  only your 1 incoming message is billed, not the 7 copies. That is why interest management
  (sending fewer updates to far-away players) barely changes the bill.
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
| Host only: world clock (`WORLD_SYNC_SECONDS` 30 s in protocol.ts; runtime.ts in the working tree still uses 5 s) plus the co-op relay board while a heist is running (1 per second) | ≈ 1,000 per lobby | ≈ 125 per player (÷ 8) |
| Quick-chat, reports, host controls | rare | ≈ 50 |

With 60 % of time moving and half of that near someone:

```
moving  = 0.6 × (0.5 × 54,000 + 0.5 × 7,200) = 0.6 × 30,600 = 18,360
total M = 18,360 + 360 + 125 + 50            ≈ 18,900 incoming messages per player-hour
```

Worst realistic case (always moving, always near someone): 54,000 + 360 ≈ **54,400**.
Hard ceiling per connection (the server's rate limit, `RATE.all`): 30 per second = 108,000.
Messages over the limit are still billed, because Cloudflare counts them on arrival. After 120
dropped messages the server disconnects that player.

### 2.3 Durable Object requests per player-hour

```
messages:          18,900 ÷ 20                         = 945
connections:       1.33 sessions per hour (45-minute sessions) × 1 WebSocket connect   ≈ 1.3
stats reports:     1.33 × 2 (join + leave) + lobby re-reports 4/h ÷ 8 players          ≈ 3.2
alarms:            4 per lobby-hour ÷ 8                                                 = 0.5
lobby creation:    1 init + up to 8 stats reads, once per lobby (8 players, ~1.5 h)    ≈ 0.75
R ≈ 950 Durable Object requests per player-hour
```

So the messages are 99 % of the requests. Worst realistic case: 54,400 ÷ 20 ≈ **2,720** per
player-hour.

Cost per player-hour on Paid: 950 × $0.15 ÷ 1,000,000 = **$0.00014**.

### 2.4 Durable Object duration

A lobby's Durable Object is awake while messages keep arriving. With 8 players and anyone
moving, that is nearly all the time, so the conservative model is:

```
one lobby awake for one hour = 3,600 s × 0.128 GB = 460.8 GB-s
per player-hour (8 per lobby) = 460.8 ÷ 8         = 57.6 GB-s
cost per lobby-hour on Paid   = 460.8 × $12.50 ÷ 1,000,000 = $0.00576
```

Cloudflare's own Hibernation example (example 4 on its pricing page) bills only the time spent
running code, about 10 ms per message. With that model: 8 × 18,900 × 0.010 s × 0.128 GB ≈
**194 GB-s per lobby-hour** (58 % less). The load test should tell which is closer.

Duration does **not** depend on lobby size, so bigger lobbies cost less per player. A lobby
where nobody moves sleeps and costs nothing, because heartbeats are auto-answered.

The 8 Stats shards only wake for a few milliseconds per report or read, which is negligible.

### 2.5 Worker requests

| Call | When | Per player-hour |
|---|---|---|
| `GET /lobbies/CODE/ws` (WebSocket upgrade) | each join or reconnect | ≈ 1.3 |
| `GET /profiles/me` | opening the online menu | ≈ 1.3 |
| `POST /lobbies` | once per lobby | ≈ 0.1 |
| `POST /profiles`, `/profiles/restore`, `DELETE /profiles/me` | rare | ≈ 0.1 |
| `/health` | only you, or a monitor you set up (the game never calls it) | 0 |

**≈ 3 Worker requests per player-hour**, each using a few ms of CPU. Once a WebSocket is open,
messages go straight to the Durable Object and are not Worker requests. At 10,000 concurrent
players (1.8 million player-hours) that is ~5 million requests, still inside the 10 million
included.

Each `/health` call (and each lobby creation) re-reads the 8 Stats shards at most once every
15 s per Worker instance. That is 8 Durable Object requests. **On the Free plan, do not point an
uptime monitor at `/health` every minute**: that alone would use 8 × 1,440 = 11,520 of the
100,000 daily requests. Every 15 minutes is fine.

### 2.6 D1 (profiles) rows

| Action | Rows read | Rows written | How often |
|---|---|---|---|
| Read profile (`GET /profiles/me`) | ~2 | 0, or 2 once a day (last-seen day + its index) | per session |
| Progress credit (play time and distance, 2 updates in one batch) | ~3 | ~1 | when leaving, and every 10 min of active play |
| Create profile | ~1 | ~5 (two rows and their indexes) | once per player |
| Daily clean-up (cron 09:17 UTC) | rows that expire | rows deleted | once a day |

Per player-hour: credits = 0.6 × 3,600 ÷ 600 + 1.33 = 4.9, so **≈ 17 rows read and ≈ 5 rows
written**. At 10,000 concurrent players that is 31 million reads and 9 million writes a month,
far inside the 25 billion and 50 million included. Storage is about 0.5 KB per profile, so one
million profiles is about 0.5 GB.

### 2.7 Durable Object storage rows

Each lobby writes its settings when they change, the shared clock at most once a minute, its
alarm (each `setAlarm` = 1 row written), and a stats report every 15 minutes. That is about **75
rows written per lobby-hour (≈ 9 per player-hour)**. Empty lobbies delete themselves after 2
minutes. At 10,000 concurrent players this is ~17 million rows a month (50 million included).
Stored data stays tiny (a few KB per live lobby).

### 2.8 Workers Logs (observability)

`server/wrangler.toml` turns on `[observability]`. From **1 December 2026** Workers Logs uses
Cloudflare Observability pricing: Free gets **0.5 GB a day** (logging stops at the cap until
00:00 UTC, which costs nothing). Paid includes **50 GB ingested and 10 GB-month stored per
month, then $0.25 per GB ingested and $0.10 per GB-month**, with 7-day retention. Before
1 December it was 200,000 events a day (Free) and 20 million a month then $0.60 per million
(Paid). These figures come from Cloudflare search results and secondary sources; the Workers Logs
docs page itself only says "costs depend on the volume of data ingested and stored".

**Could not verify:** whether each Durable Object WebSocket message produces its own
invocation log. If it does, at ~1 KB per log that would be ~19 MB per player-hour, roughly
**$850 a month at 1,000 concurrent players**. Before going above a few hundred players, check
Workers & Pages → `bta-6ix-online` → Observability for the daily volume. If it is large, set
`head_sampling_rate = 0.01` or `invocation_logs = false` under `[observability.logs]` in
`wrangler.toml` (a small code change, then redeploy). Moderation reports are `console.log`
lines and are rare.

### 2.9 Putting it together

```
P   = peak concurrent × hours-per-day × 30            (player-hours per month)
L   = P ÷ average lobby size                           (lobby-hours per month)
DOr = 950 × P                                          (Durable Object requests)
GBs = 460.8 × L                                        (conservative duration)
Paid bill ≈ $5
          + roundUpMillions(DOr − 1,000,000) × $0.15
          + roundUpMillions(GBs − 400,000)   × $12.50
          + (Worker, D1, storage: $0 at every size in this doc)
```

Worked example, 1,000 concurrent players at 6 hours a day:

```
P   = 1,000 × 6 × 30            = 180,000 player-hours
L   = 180,000 ÷ 8               = 22,500 lobby-hours
DOr = 950.5 × 180,000           = 171.09 million → 170.09 million over → rounded up to 171 million → $25.65
GBs = 460.8 × 22,500            = 10.37 million → 9.97 million over → rounded to 10 million → $125
Total ≈ $5 + $25.65 + $125     ≈ $156 a month
```

---

## 3. Measured numbers (from the load test)

> **PLACEHOLDER: to be filled in from `docs/LOAD-TEST.md`.** This section will hold the
> measured incoming messages per player per second, Durable Object CPU or wall time per message,
> lobbies and players reached, and latency, and will recompute the table in section 1 with the
> measured duration per lobby-hour in place of the 460.8 GB-s (conservative) and 194 GB-s
> (Cloudflare example) estimates.

---

## 4. Free plan: what it supports

| Limit (per day, resets 00:00 UTC) | Typical play (950 requests per player-hour) | Everyone moving near each other non-stop (2,720 per player-hour) |
|---|---|---|
| 100,000 Durable Object requests | **≈ 105 player-hours a day** | ≈ 37 player-hours a day |
| 13,000 GB-s duration (460.8 per lobby-hour) | **≈ 28 lobby-hours a day** (≈ 67 with Cloudflare's example model) | same |
| 100,000 Worker requests (3 per player-hour) | ≈ 33,000 player-hours, never the limit | same |
| 100,000 DO rows written (75 per lobby-hour) | ≈ 1,300 lobby-hours, never the limit | same |
| D1 5 million reads and 100,000 writes | thousands of player-hours, never the limit | same |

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
2. Players get "server busy" while `/health` shows fewer lobbies than `MAX_LOBBIES`. That points
   to the daily free limit, not the soft cap.
3. Peak concurrent players are regularly above **~15**.

**What changes:** daily limits become monthly included amounts (1 million DO requests, 400,000
GB-s, 10 million Worker requests and so on), and anything over them is billed. No code changes,
and no redeploy is needed for the plan change. Right after upgrading, set the spending limits in
section 6.3. At the levels above, Paid costs **$5 to ~$20 a month**.

**Next steps after that:**

* **Raise the soft caps only on purpose** (section 6.1). Raising them raises the worst-case bill.
* **Vercel Pro ($20 a month)** only if the site becomes commercial (ads, sales, sponsorships, a
  paid helper) or goes over Hobby's 100 GB / 1 million requests a month (about 33,000 visits).
* Cheaper alternative to Vercel Pro for bandwidth: move the radio MP3s (most of the bytes) to
  Cloudflare R2, which does not charge for downloads. That needs a small code change and is an
  account step for the parent.

### 5.2 Cost-cutting levers

The effect is on the **conservative** typical-play numbers (950 requests and 57.6 GB-s per
player-hour). Duration is about 80 % of the Paid bill at scale, so levers that cut it matter most.

| Lever | Where | Effect on the bill | Trade-off |
|---|---|---|---|
| **Hibernation** (already on) | `lobby.ts` | Lobbies where nobody moves cost $0 duration; heartbeats are free | None. Keep it |
| **Bigger lobbies** (`MAX_PLAYERS`, default 16, average assumed 8) | `wrangler.toml` / host choice | Duration per player-hour = 460.8 ÷ lobby size: 8 → 57.6, 16 → 28.8 GB-s (**−50 % duration**) | More players near each other means more 15 Hz messages |
| **`SEND_HZ` 15 → 10** | `src/online/protocol.ts` | Messages 18,900 → 13,500 per player-hour (**−28 % requests**). Free plan: ~105 → ~148 player-hours a day | Slightly less smooth remote players |
| **`FAR_HZ` 2 → 1** | `protocol.ts` | −1,080 messages per player-hour (**−6 % requests**) | Minimap dots update once a second |
| **Interest radius** (`NEAR_ENTER` 300 / `NEAR_EXIT` 360 m) | `protocol.ts` | Fewer "near" pairs means more players drop to 2 Hz. Near share 50 % → 30 % gives **−30 % requests** | Must stay above the 220 m draw distance, or visible players stutter |
| **Delta size** (only changed fields are sent) | `session.ts` | **≈ 0 on the bill**: Cloudflare bills messages, not bytes, and outgoing is free. A little less CPU | Already small |
| **World-sync interval** (30 s) | `protocol.ts` / `runtime.ts` | 5 s → 30 s saves ~30 requests per lobby-hour (**< 1 %**). Storage writes are already capped at 1 per minute | Guests' clocks drift slightly between syncs |
| **Soft caps** (`MAX_LOBBIES`, `MAX_ONLINE_PLAYERS`) | `wrangler.toml` | Limits the worst case (section 6.1) | "Server busy" at peak |
| **Logs sampling** (`head_sampling_rate`) | `wrangler.toml` | Avoids a possible large Workers Logs bill (section 2.8) | Fewer logs to search |

---

## 6. Spending cap and kill switch

### 6.1 In-app soft caps

`server/wrangler.toml` has `MAX_LOBBIES = "200"` and `MAX_ONLINE_PLAYERS = "1600"`. When either
total is reached, **new lobbies** get "server busy". The totals come from the 8 Stats shards and
are cached 15 s per Worker instance, so a few extra lobbies can slip through during a burst.

Worst case with these caps: every lobby full and awake **24 hours a day for a 30-day month**
(720 hours):

```
duration:  200 lobbies × 720 h × 460.8 GB-s = 66.4 million GB-s → 66 million over × $12.50 = $825
requests (1,600 players):
   typical play       950 × 1,600 × 720 = 1.09 billion  → $164   → total ≈ $994
   15 Hz non-stop  2,718 × 1,600 × 720 = 3.13 billion  → $470   → total ≈ $1,300
   30 Hz (rate-limit ceiling, abuse)    = 6.22 billion  → $936   → total ≈ $1,766
```

**Gap found while writing this:** `MAX_ONLINE_PLAYERS` is only checked when a lobby is
**created**. Joining an existing lobby only checks that lobby's own size, which a host may set
as high as 32. So the true ceiling is 200 lobbies × 32 = **6,400 players**: ≈ **$2,709 a month**
at 15 Hz, ≈ **$4,575** at the 30 Hz abuse ceiling. Until joins are also capped (a small server
change), treat the soft caps as a guide, and use Cloudflare's spending limits (6.3) as the real
cap.

Quick formula for choosing caps (Paid, worst case 24/7, 15 Hz):

```
monthly ceiling ≈ $5 + MAX_LOBBIES × $4.15 + players × $0.29
(players = MAX_LOBBIES × the largest lobby size allowed, until joins are capped)
```

| `MAX_LOBBIES` | Players at 16 per lobby | Worst case per month |
|---|---|---|
| 5 | 80 | ≈ $49 |
| 20 | 320 | ≈ $181 |
| 200 (today) | 3,200 | ≈ $1,769 |

Real use is far below 24/7. These numbers are the ceiling, not a forecast.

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
* **It is not an exact hard cap.** Cloudflare says "A spending limit is not an exact maximum
  bill": usage reporting is delayed, so spend can go a bit over. It is account-wide (all Workers
  or all Durable Objects together). **D1 and Workers Logs are not covered yet.** For this game
  D1 costs about $0, and Logs is covered in 2.8.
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
4. **Create the tables** in the live database:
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

All fetched or searched on **2026-12-07**. `developers.cloudflare.com`, `blog.cloudflare.com` and
`vercel.com` could not be reached from the session that wrote this, so Cloudflare figures were
read from the source files of Cloudflare's official docs on GitHub (`cloudflare/cloudflare-docs`,
`production` branch, which builds developers.cloudflare.com) and from web-search excerpts of the
official pages. Vercel figures come from web-search excerpts and are less certain.

| Topic | Source | How checked |
|---|---|---|
| Workers pricing (Free/Paid, $5 minimum, requests, CPU) | <https://developers.cloudflare.com/workers/platform/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/workers/platform/pricing.mdx> | GitHub source, 2026-12-07 |
| Durable Objects pricing (requests, duration, 20:1, auto-response, SQLite rows and storage, free daily limits) | <https://developers.cloudflare.com/durable-objects/platform/pricing/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/partials/durable-objects/durable-objects-pricing.mdx> and <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/durable-objects/platform/pricing.mdx> (billing examples) | GitHub source, 2026-12-07 |
| Durable Objects limits (5 GB storage on Free, 32 MiB messages, CPU) | <https://developers.cloudflare.com/durable-objects/platform/limits/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/durable-objects/platform/limits.mdx> | GitHub source, 2026-12-07 |
| D1 pricing and limits | <https://developers.cloudflare.com/d1/platform/pricing/> (search excerpt: Free 5 million rows read a day; Paid 25 billion a month + $0.001 per million), <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/d1/platform/limits.mdx> (10 databases / 500 MB / 5 GB on Free; 10 GB per database on Paid) | Search + GitHub source, 2026-12-07. D1 write and storage numbers match the DO SQLite table, which the DO page says uses D1 rates; the free 100,000 writes a day is from secondary sources |
| Free daily reset (00:00 UTC) and error behaviour | Cloudflare docs via search excerpts; Cloudflare Community threads | Search, 2026-12-07 |
| Workers spending limits | <https://developers.cloudflare.com/workers/platform/spend-management/>, source: <https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/workers/platform/spend-management.mdx> | GitHub source, 2026-12-07 |
| Spend Management launch (Workers + Durable Objects, beta, 2026-11-13) | <https://developers.cloudflare.com/changelog/post/2026-11-13-spend-management/>, <https://blog.cloudflare.com/spend-management/> | Search excerpts, 2026-12-07 |
| Workers Logs / Observability pricing (from 2026-12-01) | <https://developers.cloudflare.com/workers/observability/logs/workers-logs/> (source on GitHub), <https://developers.cloudflare.com/observability/pricing/> | GitHub source + search excerpts, 2026-12-07 |
| Rate-limiting rules (Free: 1 rule) | <https://developers.cloudflare.com/waf/rate-limiting-rules/> | Search excerpts, 2026-12-07 |
| Vercel Hobby limits, non-commercial rule, Pro price | <https://vercel.com/pricing>, <https://vercel.com/docs/limits>, <https://vercel.com/docs/plans/hobby>, <https://vercel.com/docs/limits/fair-use-guidelines> | Search excerpts only, 2026-12-07 (vercel.com unreachable) |

**Assumptions to re-check when a parent first logs in:**

* Vercel Pro overage rates used for 1 million visits (~$0.15 per GB of transfer and ~$2 per
  million requests over 1 TB / 10 million): last known values, not confirmed on 2026-12-07.
  Vercel renamed "Edge Requests" to "CDN Requests" in 2026, and sources disagree on Pro's
  included requests.
* D1 free 100,000 rows written a day and D1 Paid storage price: secondary sources.
* Whether auto-answered heartbeats count toward the 20:1 request total (counted here to be safe:
  about 2 % of requests).
* Whether each Durable Object WebSocket message produces a Workers Logs entry (section 2.8).
* Whether WAF rate-limiting rules can apply to a `workers.dev` address (assumed not).
* Player behaviour: 6 hours a day per peak slot, 8 per lobby, 60 % moving, half of that near
  someone, 45-minute sessions, 3 MB and 15 requests per website visit.
