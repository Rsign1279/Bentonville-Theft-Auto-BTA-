# Online play (phase 1: netcode and lobbies)

Friends can now explore Bentonville together: one player hosts a lobby, shares a
6-character code or link, and up to 16 players (configurable) walk and drive around
the same town, see each other, send preset quick-chat messages and run the Lantern
Relay co-op step with a real second player.

**Online play is off until the owner sets it up** (see "Going live" below). Until then
the menu's *Play online* page says "Online play is not set up yet" and the game is
exactly the single-player game it was: the online code is not even downloaded, no
network requests are made and nothing extra runs per frame.

---

## Architecture

```
 Browser (Vercel static site)                      Cloudflare (free plan)
 ───────────────────────────                       ──────────────────────────────────────
 game.ts ──GameBridge──> src/online/runtime.ts      server/src/index.ts  (Worker)
   (only if VITE_ONLINE_URL is set, loaded with       POST /lobbies          -> new share code
    import() the first time "Play online" is used)    GET  /lobbies/CODE/ws  -> that lobby's Durable Object
         │                                                                    │
         │  WebSocket, compact JSON, protocol v1                              ▼
         └──────────────────────────────────────────>  server/src/lobby.ts (one Durable Object per lobby)
                                                        WebSocket Hibernation API, SQLite-backed storage
                                                        └─ server/src/lobbyCore.ts (rules; no Cloudflare deps)
```

* **One Durable Object per lobby.** The lobby code is the object's name, so every
  lobby is isolated: messages can never cross lobbies.
* **Hibernation API.** Sockets are accepted with `ctx.acceptWebSocket`; heartbeats are
  answered by `setWebSocketAutoResponse` without waking the object. Each player's state
  is kept in its socket attachment, so a lobby survives the object hibernating.
* **SQLite-backed storage** (`new_sqlite_classes` in `server/wrangler.toml`, required on the
  free plan) holds only lobby settings: max players, locked flag, host seat, the block list
  (hashed ids) and the host's time/weather. A lobby is deleted 2 minutes after the last
  player leaves (or 2 minutes after creation if nobody joins).
* **Shared code.** `src/online/protocol.ts` and `src/online/tokenBucket.ts` are imported by
  both the browser and the Worker, so both sides validate with the same rules.

### Client files (`src/online/`)

| File | Purpose |
| --- | --- |
| `config.ts` | Reads `VITE_ONLINE_URL`. The only online file in the single-player bundle. |
| `bridge.ts` | Types for the game ↔ online seam (`GameBridge`, `OnlineRuntime`). |
| `protocol.ts` | Message types, validators, size limits, share codes, names, quick-chat list. |
| `tokenBucket.ts` | Rate limiting (server limits; client chat cooldown). |
| `connection.ts` | WebSocket manager: hello, 10 s heartbeat, silence detection, reconnect with exponential backoff + jitter, no retry on fatal errors (kicked, blocked, full, locked, unknown code, old version). |
| `session.ts` | Lobby state, 15 Hz delta sender, warp flag, chat, mute, report, host actions. |
| `interpolation.ts` | ~100 ms interpolation buffer for remote players (brief extrapolation, snap on teleport). |
| `remoteView.ts` | Draws remote players with the existing instanced pedestrian/vehicle batches and positions DOM nameplates. |
| `coopTransport.ts` | `WebSocketCoopTransport`, a `CoopTransport` next to `LocalLoopbackTransport`. |
| `menu.ts`, `online.css` | Host/join screen, lobby screen, quick-chat wheel, chat feed. |
| `runtime.ts` | Glue, loaded on demand. |

### Netcode model

* **Own player: local authority + server validation.** Your game keeps simulating your
  own physics exactly as in single player (that is the "prediction": nothing waits for the
  network). Every 1/15 s it sends only the fields that changed (position, yaw, vehicle kind,
  animation, lead appearance). Nothing is sent while standing still.
* **Server sanity checks.** For every position the server computes how far the player could
  have moved (14 m/s on foot, 90 m/s in a vehicle/skydiving, with 1.5 s of banked movement to
  absorb network jitter). Impossible jumps are clamped to the furthest legal point, everyone
  else sees the clamped position, and the sender gets a `fix`. Respawns and fast travel send a
  `warp` flag, which is rate-limited (2, then one every 2 s). Positions and heights are clamped
  to the world.
* **Remote players** are drawn ~100 ms in the past between two received samples. They reuse
  the existing actor batches (`Models`), so they add instances, not draw calls. Nameplates are
  small DOM labels.
* **Shared world.** The host's time of day and regional-weather setting are sent every 5 s
  and applied by guests. Ambient traffic, pedestrians and police stay local to each player.
  Wanted stars stay per-player and safe zones apply exactly as offline.
* **Co-op (Lantern Relay).** The lobby host runs the heist rules. The existing
  `CoopHeist`/`CrewSession` is given a `WebSocketCoopTransport`: the host shares the cue board
  as a crew snapshot; a guest's relay pad sends `symbol` intents, which the server routes only
  to the host, stamping the sender. Intents are the same seat-agnostic `PlanningIntent`s the
  local simulated partner uses.
* **Host migration.** When the host leaves, the longest-connected player becomes host
  (and gets host controls and the heist seat).
* **Reconnects.** Dropped connections retry after ~0.5, 1, 2, 4, 8, 10… s (±25 % jitter, up
  to 8 tries). A player who reconnects within 60 s keeps the same seat and name, even if the
  lobby was locked meanwhile.

## Protocol (v1)

Every message is a JSON object with a short `t` tag. Clients may send at most 1024 bytes per
message; the server sends at most 16 KiB (a full welcome snapshot). Unknown tags and fields are
dropped; out-of-range numbers fail the message. Version mismatch closes with code 4001.

Client → server

| `t` | Fields | Notes |
| --- | --- | --- |
| `hello` | `v`, `sid` | First message. `sid` = random anonymous hex id (kept in localStorage). |
| `st` | `s` seq, any of `x y z r k a l`, optional `w:1` | Delta of own state; `w` = warp (respawn / fast travel). |
| `chat` | `id` | Index into the preset quick-chat list. There is no text field. |
| `host` | `a`: `kick`/`block`/`lock`/`unlock`, `p` | Host only. |
| `rep` | `p`, `r` | Report player `p` for reason `r` (enum). |
| `world` | `h` hour, `rw` 0/1 | Host only. |
| `coop` | `m` | Relay intent (`symbol`/`advance`) or board snapshot (host). |
| `hb`, `bye` | | Heartbeat (auto-answered), polite leave. |

Server → client: `welcome` (you, code, host, locked, max, all players, world), `join`, `leave`
(`left`/`kicked`/`blocked`/`dropped`), `d` (delta for one player), `host`, `lock`, `chat`, `world`,
`coop`, `fix`, `ack`, `err`, `hb`.

Close codes: 4001 version · 4002 bad message · 4003 kicked · 4004 locked · 4005 full ·
4006 blocked · 4008 rate limited · 4009 replaced by another tab · 4010 timeout · 4404 unknown code.

Rate limits per connection (token buckets): 30 messages/s (burst 60) overall, quick chat
1 per 2 s (burst 3), reports 1 per 20 s (burst 3), host actions 1/s, relay 5/s, warps 1 per 2 s.
After 120 dropped messages the connection is closed. Lobby creation: 20 per address per 10 minutes.
Join attempts: 30 per address per minute (`JOIN_LIMIT`), so share codes cannot be guessed quickly.
These address limits are best-effort (per Worker isolate); for a hard limit add a Cloudflare
rate-limiting rule on `/lobbies/` in the dashboard. The host's clock sync is written to storage at
most once a minute, and repeated lock/unlock clicks write nothing, to stay inside free-plan limits.

## Safety model (kid-friendly by design)

* **No open text or voice.** Chat is a fixed list: "Hi!", "Follow me", "Nice driving!",
  "Meet at the square", "Thanks!", "Let's do a job", "Good game", "Wait for me", "On my way".
  The protocol has no field that can carry typed text; the server drops anything else.
* **No chosen names.** The server makes every name from safe word lists
  ("Teal Heron 42": color + animal + number; 69 and 88 are skipped). Players cannot pick or edit names.
* **No personal info.** No accounts, emails, ages or locations. The only id is a random
  anonymous session id, which the server stores only hashed (with the lobby code) and never
  sends to other players or writes to logs.
* **Invite only.** There is no public lobby list; you need the code. Codes use
  `BCDFGHJKMNPQRSTVWXZ23456789` (no vowels, so no words; no 0/O/1/I/L look-alikes) and a
  block list of rude letter runs.
* **Player tools.** Everyone can **mute** anyone (local, instant, and it sticks if that player
  leaves and rejoins) and **report** them with a
  reason (*Being unkind*, *Spamming quick chat*, *Cheating or glitching*, *Something else*).
  Reporting also mutes. Reports are logged by the Worker (Cloudflare Workers Logs) with the
  lobby code, generated names, reason and time only.
* **Host tools.** Remove (kick), block (for the life of the lobby, by hashed session id) and
  lock the lobby.
* **Gameplay stays T-for-Teen max.** Online adds no combat; nobody can affect another
  player's health, stars or cash. Remote players are ghosts (no collisions) in phase 1.

Known limits: a blocked player could clear their browser storage to get a new anonymous id
and rejoin if they still have the code; the host can lock the lobby to stop that. Reports are
logs only (there is no moderator dashboard yet).

## Run it locally

```bash
npm ci                      # game
npm run server:install      # server (wrangler + workers types; local only, no account)
npm run server:dev          # Worker + Durable Objects on http://127.0.0.1:8787 (workerd/Miniflare)

# in another terminal: run the game against the local server
VITE_ONLINE_URL=http://127.0.0.1:8787 npm run dev
```

Open the game in two browser windows (use a private window for the second one so it gets its
own session id), choose **Play online → Host a lobby** in one and join with the code in the other.

Tests:

```bash
npm run test:online            # unit tests: protocol, codes, names, rate limits, clamp, host migration, kick/block, chat, client netcode
npm run verify:online-server   # wrangler dev + 20 lobbies × 16 simulated clients (join/leave, snapshots, deltas, isolation, moderation)
CHROMIUM_PATH=/opt/pw-browsers/chromium VERIFY_RENDERER=swiftshader npm run verify:online   # two-browser Playwright test
npm run server:typecheck
```

`verify:online` builds `dist-online/` (with the local server URL) and `dist-offline/` (without)
and checks both. Server settings live in `server/wrangler.toml`: `MAX_PLAYERS` (default 16, 2–32),
`ALLOWED_ORIGINS`, `CREATE_LIMIT`.

## Going live (what the owner needs to do)

Nothing is deployed by this change and no account was used. To switch online play on:

> **The owner is under 18.** Cloudflare's terms require account holders to be adults, so a
> **parent or guardian should create and own the Cloudflare account** (and can add the owner
> later). Same for any payment details, though everything below fits the free plan.

1. **Create a Cloudflare account** at <https://dash.cloudflare.com/sign-up> (free plan; no
   credit card needed for Workers Free). Verify the email address.
2. **Log in from this repository** (opens a browser to approve):
   ```bash
   npm run server:install
   cd server
   npx wrangler login
   ```
3. **Set the allowed origin** so only your game can connect. In `server/wrangler.toml` set
   `ALLOWED_ORIGINS = "https://<your-game>.vercel.app"` (comma-separate several, e.g. a custom
   domain too).
4. **Deploy the server:**
   ```bash
   npx wrangler deploy
   ```
   Wrangler prints the URL, e.g. `https://bta-6ix-online.<your-subdomain>.workers.dev`.
   (The first deploy asks you to pick a free `workers.dev` subdomain.) Check it:
   `curl https://bta-6ix-online.<your-subdomain>.workers.dev/health` → `{"ok":true}`.
5. **Tell the game where the server is.** In Vercel: Project → Settings → Environment
   Variables → add `VITE_ONLINE_URL` = the Worker URL from step 4 (no trailing slash) for
   *Production* (and *Preview* if wanted). Then **redeploy** (Deployments → ⋯ → Redeploy):
   Vite bakes the value in at build time.
6. Open the live game → **Play online → Host a lobby**, and join from a second device.

To turn online play off again: delete `VITE_ONLINE_URL` in Vercel and redeploy (the game goes
back to single-player only), and optionally `npx wrangler delete` in `server/`.

Reports and moderation logs: Cloudflare dashboard → Workers & Pages → `bta-6ix-online` → Logs.

### Free-plan budget (check Cloudflare's current pricing page; numbers change)

On Workers Free, Durable Objects (SQLite backend) allow about 100,000 requests and
13,000 GB-s of duration per day. Incoming WebSocket messages count as 1/20 of a request, and
heartbeats are auto-answered. A player moving non-stop sends 15 messages/s (0.75 requests/s),
so the daily request allowance is roughly **37 player-hours of constant movement** (more when
people stand around, since idle players send nothing). A lobby with players moving keeps its
Durable Object awake (128 MB), so the duration allowance is roughly **28 lobby-hours of active
play per day**. Whichever runs out first applies.
If the limit is hit, new lobbies fail until the daily reset; single-player is unaffected.
If online play becomes popular, lowering `SEND_HZ` in `src/online/protocol.ts` or moving to the
Workers Paid plan raises this.
