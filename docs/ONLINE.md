# Online play

Friends can now explore Bentonville together: one player hosts a lobby, shares a
6-character code or link, and up to 16 players (configurable) walk and drive around
the same town, see each other’s preset avatars, and send preset quick chat. Two players can
share the Lantern Relay or take different roles in The Bentonville Detour and its two crew side stories.

**Hosted online play needs a parent or guardian to set it up.** The lobby runtime loads when
online play is configured and opened. The solo campaign and regular single-player play run
without a lobby or a profile. [Parent setup](#going-live-for-a-parent-or-guardian)

---

## Architecture

```
 Browser (Vercel static site)                      Cloudflare (free plan)
 ───────────────────────────                       ──────────────────────────────────────
 game.ts ──GameBridge──> src/online/runtime.ts      server/src/index.ts  (Worker)
   (only if VITE_ONLINE_URL is set, loaded with       POST /lobbies          -> new share code
    import() the first time "Play online" is used)    GET  /lobbies/CODE/ws  -> that lobby's Durable Object
         │                                                                    │
         │  WebSocket, compact JSON, protocol v4 or v5                        ▼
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
* **Two map selections.** Legacy lobbies use protocol v4 (v3 before the shared ambient world). Replica lobbies use v5
  and require map revision `bta6-1c53c2cf925054341eb0` at creation, hello and welcome.
  Invite links select that map before joining. A mismatched map is refused before assigning
  a seat. A Worker that only supports v4 must be updated before it can host replica lobbies.

### Client files (`src/online/`)

| File | Purpose |
| --- | --- |
| `config.ts` | Reads `VITE_ONLINE_URL` in the base game and controls access to the lobby runtime. |
| `bridge.ts` | Types for the game ↔ online seam (`GameBridge`, `OnlineRuntime`). |
| `protocol.ts` | Message types, validators, size limits, preset appearance and style IDs, share codes, names, and the quick-chat list. |
| `mapIdentity.ts` | Pinned replica revision, authoritative position limits and room identifiers. |
| `tokenBucket.ts` | Rate limiting (server limits; client chat cooldown). |
| `connection.ts` | WebSocket manager: hello, 10 s heartbeat, silence detection, reconnect with exponential backoff + jitter, no retry on fatal errors (kicked, blocked, full, locked, unknown code, old version). |
| `session.ts` | Lobby state, 15 Hz delta sender, warp flag, chat, mute, report, host actions. |
| `interpolation.ts` | ~100 ms interpolation buffer for remote players (brief extrapolation, snap on teleport). |
| `remoteView.ts` | Resolves preset avatars, draws remote players with the shared actor batches, and positions DOM nameplates. |
| `coopTransport.ts` | `WebSocketCoopTransport`, a `CoopTransport` next to `LocalLoopbackTransport`. |
| `storyLink.ts` | Crew seat assignment, host snapshots, guest actions and host migration through `CrewSession` and `CoopTransport`. |
| `menu.ts`, `online.css` | Host/join screen, lobby screen, avatar editor, Town Shop, quick-chat wheel, chat feed. |
| `avatarSelection.ts` | Validates and stores the selected preset ID in the current browser. |
| `runtime.ts` | Glue, loaded on demand. |

### Netcode model

* **Own player: local authority + server validation.** Your game keeps simulating your
  own physics exactly as in single player (that is the "prediction": nothing waits for the
  network). It sends changed fields up to 15 times per second (position, yaw, vehicle kind,
  animation, lead and avatar preset). About every two seconds, the next changed update includes
  the complete state so it can repair any fields lost to an interrupted checkpoint. Applying an
  avatar can send a state update while stationary.
* **Server sanity checks.** For every position the server computes how far the player could
  have moved (14 m/s on foot, 90 m/s in a vehicle/skydiving, with 1.5 s of banked movement to
  absorb network jitter). Impossible jumps are clamped to the furthest legal point, everyone
  else sees the clamped position, and the sender gets a `fix`. Respawns and fast travel send a
  `warp` flag, which is rate-limited (2, then one every 2 s). Positions and heights are clamped
  to the world.
* **Remote players** are drawn ~100 ms in the past between two received samples. They reuse
  the existing actor batches (`Models`), so they add instances, not draw calls. Nameplates are
  small DOM labels.
* **Replica presence.** The Worker validates outdoor positions against the pinned release
  bounds. Replica plateaus, swimming depth and airspace share a vertical range of −100 to
  421 metres. Aircraft are a replica vehicle preset. The client retains each remote player's
  pose independently of which landscape tiles are loaded. Enterable rooms use a separate
  identifier and local position, so an avatar appears only to players in the same building
  room. Room changes snap the interpolation to that room. Meet Up targets outside players.
* **Shared world.** The host sends the time and regional-weather setting every 30 s, when a
  player joins and when the setting changes. Ambient traffic, pedestrians and police stay local.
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

## Protocol (v4 legacy, v5 replica)

Every message is a JSON object with a short `t` tag. Clients may send at most 1024 bytes per
message (2048 for the host's `amb` snapshot); the server sends at most 16 KiB (a full welcome snapshot). Unknown tags and fields are
dropped; out-of-range numbers fail the message. Version mismatch closes with code 4001. Use
matching web and Worker builds for online play.

Client → server

| `t` | Fields | Notes |
| --- | --- | --- |
| `hello` | `v`, `sid`, optional `pt`, replica `map` | First message. `sid` is a random anonymous hex ID stored in localStorage. `pt` is an optional signed anonymous profile token. A malformed token is dropped. Replica lobbies require the exact map revision. |
| `st` | `s` seq, any of `x y z r k a l av`, optional `w:1`, replica `b` | Delta of own state. `w` marks a respawn, fast travel or room transition. `l` identifies a built-in lead and `av` is a numeric avatar preset. `b` is the replica room ID and is zero outside. |
| `chat` | `id` | Index into the preset quick-chat list. There is no text field. |
| `host` | `a`: `kick`/`block`/`lock`/`unlock`, `p` | Host only. |
| `rep` | `p`, `r` | Report player `p` for reason `r` (enum). |
| `world` | `h` hour, `rw` 0/1 | Host only. |
| `coop` | `m` | Relay intent (`symbol`/`advance`) or board snapshot (host). |
| `story` | `m` | Preset seat/action intent from a guest, or crew snapshot and stop message from the host. |
| `style` | `k` kind, `v` preset | Valid numeric theme, paint or decal. The lobby checks the member’s ownership. Only the host can apply a lobby theme. |
| `amb` | `n` seq, `c` cars, `o` police, `d` pedestrians | Host only (ignored from guests). Shared ambient world, see below. |
| `hb`, `bye` | | Heartbeat (auto-answered), polite leave. |

Server → client: `welcome` (you, code, host, locked, max, all players, world), `join`, `leave`
(`left`/`kicked`/`blocked`/`dropped`), `d` (delta for one player), `host`, `lock`, `chat`, `amb` (host snapshot plus `p`), `world`,
`coop`, `story`, `style`, `fix`, `pace` (send rate: 15 Hz while someone is near you, 2 Hz when nobody is),
`ack`, `err`, `hb`. `welcome` carries `pf:1` when the server recognised your profile and
`map` for replica lobbies. Replica player snapshots and room transitions carry `b`.
Player snapshots and deltas carry the selected avatar ID so players who join later can see it.
The welcome snapshot also carries the applied lobby theme and equipped vehicle styles for late arrivals.

Close codes: 4001 version · 4002 bad message · 4003 kicked · 4004 locked · 4005 full ·
4006 blocked · 4008 rate limited · 4009 replaced by another tab · 4010 timeout · 4011 server busy ·
4012 online turned off · 4013 map mismatch · 4404 unknown code.

Rate limits per connection (token buckets): 30 messages/s (burst 60) overall, quick chat
1 per 2 s (burst 3), reports 1 per 20 s (burst 3), host actions 1/s, relay 5/s, crew story
3/s (burst 8), host ambient snapshots 5/s (burst 6), style changes 1 per 4 s (burst 4), warps 1 per 2 s.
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
* **Preset avatars.** Each visual combination comes from the built-in outfit and character
  catalog. The game shares one numeric avatar ID. The same catalog supplies the rendered colors,
  body, face, and hair on each device.
* **Preset cosmetics.** The Town Shop shares fixed IDs for lobby themes, paint or decals.
  The wallet returns balances and the full inventory only to the profile holder. Lobby peers
  receive equipped preset IDs.
* **No personal info.** The lobby uses a random anonymous session id and keeps only its hash
  salted with the lobby code. The optional profile uses a separate random id and server-measured
  play stats. Other players see a generated display name and a lobby seat in place of either id.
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
* **Gameplay stays T-for-Teen max.** Remote players do not collide. Health and wanted stars are
  local. Story completion pays a preset local reward, and the wire carries no custom balance updates.

Known limits: a blocked player could clear their browser storage to get a new anonymous id
and rejoin if they still have the code; the host can lock the lobby to stop that. Reports are
logs only (there is no moderator dashboard yet).

## Phase 2: anonymous profiles and scale

### Anonymous online profiles (optional)

* **What it is.** A random profile id plus progress the server measures itself: active online
  play time, distance travelled, sessions and lobbies hosted, and a light-hearted town rank
  (New in Town, Regular, Local, Town Legend). Players cannot send these numbers. A session
  counts after 30 seconds of active play. Opening and immediately closing a lobby does not
  credit a session.
* **No personal data.** No email, name, age, location or IP address is stored. Days are stored as
  whole day numbers, not exact times. Profiles unused for a year are deleted by a daily clean-up.
* **Token.** The browser keeps only a signed token (`p1.<id>.<version>.<HMAC>`) in localStorage and
  sends it only to the online server (in `hello` and the `Authorization` header of profile calls).
* **Recovery code.** Made once, shown once ("write this down"), stored on the server only as an HMAC.
  Using it on another device moves the profile there, gives a fresh code and signs the old device out.
* **Delete my online profile.** Two-step button on the Play online screen; removes every row.
* **Server** (`server/src/profiles.ts`, Cloudflare D1, migration `server/migrations/0001_profiles.sql`):
  `POST /profiles`, `POST /profiles/restore`, `GET /profiles/me`, `DELETE /profiles/me`. Profile
  creation is limited per address (`PROFILE_LIMIT`, 5 per hour), restores 10 per 10 minutes.
  Without the `PROFILE_SECRET` secret or the D1 database, profiles are simply off and lobbies still work.

### Scale

* **Interest management.** Each player gets full-rate (15 Hz) updates only of players within 300 m
  (kept until 360 m so the edge does not flicker); everyone further away gets one full position per
  second for the minimap. A player with nobody near is told (`pace`) to send at 2 Hz.
* **Hibernation.** Heartbeats are auto-answered, idle players send nothing and the host's clock sync
  is every 30 s, so a lobby can sleep between syncs when nobody moves. When awake, it caches
  each socket's identity, checkpoints ordinary movement roughly every two seconds and reuses
  one encoded payload for recipients of the same update. Seat and moderation changes persist
  promptly. If an unexpected eviction interrupts a checkpoint, the restored record can be about
  two seconds behind until the client's next full update. Ordinary hibernation flushes first.
* **Counts-only stats.** Each lobby reports its player count to one of 8 small stats Durable Objects
  (chosen by a hash of its code, storing only a one-way hash), so no single object is hot. `/health`
  returns only `{ok, online, lobbies, players}`.
* **Soft caps (in-app spending cap).** `MAX_LOBBIES` (200) and `MAX_ONLINE_PLAYERS` (1600): past
  either cap, hosts get a friendly "server busy" message. At the player cap, new seats
  get the same message and reconnecting players can reclaim their existing seats. Counts
  are cached and approximate, so bursts can exceed the configured caps briefly.
* **Kill switch.** `ONLINE_ENABLED = "false"` refuses new lobbies and joins with "Online play is
  turned off right now. Single player still works." Profile reads and deletes keep working.
* **Logs.** Per-invocation logs are off (`invocation_logs = false`) so each WebSocket message does
  not create a billable log line; reports and moderation lines are still logged.

Costs, the free-plan budget, the paid-plan path and the parent's go-live checklist are in
[`docs/HOSTING.md`](HOSTING.md). Load-test results are in [`docs/LOAD-TEST.md`](LOAD-TEST.md).

## Shared ambient world (first slice)

Item 52 of the handoff (remote players only saw each other; traffic, pedestrians and police were
local to each client). This first slice shares them one way: the lobby host's world is the truth
and guests see it as visual-only puppets.

**Wire (protocol v4 / v5, `amb`).** Host to server, 4 Hz (`AMBIENT_HZ`), at most 2048 bytes (worst
case is about 950):

    {"t":"amb","n":<seq 0..65535>,
     "c":[[id,kind,x,z,yaw], ...],   // cars and bikes, at most 12, kind = VEHICLE_KINDS index 1..5
     "o":[[id,form,x,z,yaw], ...],   // police, at most 8, form = POLICE_FORMS index (Patrol, Sprint, Wagon, foot)
     "d":[[id,x,z,yaw], ...]}        // pedestrians, at most 8

Ids are host slot numbers 0..255, unique per list. x and z are metres to 0.1, yaw radians to
0.01 (wrapped). There is no height: guests put puppets on their own ground. The server relays
`{"t":"amb","p":<host pid>,...}` to everyone except the host. `parseClientMessage` and
`parseServerMessage` fail the whole message on any out-of-range value, bad shape, duplicate id or
over-long list.

**Host.** `collectAmbient` (`src/online/ambient.ts`) asks the game for candidates (active moving
traffic, active police cars and officers on foot, active walkers), keeps those within 120 m
(`AMBIENT_RANGE`) of the host or any remote player in the open world, and takes the nearest per
cap. Nothing is sent from a room, from a menu or when alone.

**Server.** Only the current host's `amb` is accepted (a guest's is ignored). A per-sender token
bucket (`RATE.amb`, 5/s, burst 6) applies; over it the message is dropped and counts as a strike.
The relay drops anything further than 160 m from every placed player in the open world
(`AMBIENT_RANGE` + `AMBIENT_SLACK`). The bucket is made on first use so socket attachments stay small.

**Guest.** `AmbientPuppets` keeps one interpolation buffer per entity (`interpolation.ts`), drawn
0.35 s in the past, ignoring old or repeated sequence numbers (wrap-aware). Entities missing from a
snapshot are dropped at once; with no snapshot for 1.5 s all puppets are dropped. `AmbientView`
draws them from preallocated vehicle and walker pools into the existing batches (same box
reserve and draw budgets as remote players), so per-frame code allocates nothing. While the feed is
fresh the guest's own ambient traffic cars and walkers are switched off (`Traffic.ambientOff`,
`Peds.ambientOff`) so nothing appears twice, and they come back as soon as the feed stops. Solo and
offline play never set the flag.

**Rules kept.** Puppets are not in `traffic.cars`, `peds.list` or `wanted.units` on guests, so no
collision, arrest, takedown, wallet or encounter code can touch them. They are the same Teen-rated
models (no blood or gore, blasters only), the tackle is unchanged (a guest's own pursuit is still
run locally by the guest's game), lobbies stay invite-only, and the message has only numbers: no text
and no personal information.

**Not done yet.**

* Guests do not collide with, hit, ram, tackle or arrest puppets, and puppets never react to
  guests (guest actions do not change the host's world). No shared mission, pursuit or wanted state.
* Guest police chases are still local: a guest's own wanted level spawns the guest's own police.
  Police puppets show only the host's pursuit.
* No height on the wire, so puppets on bridges, ramps and replica decks use the guest's ground query;
  parked and street-job vehicles, aircraft, ambient crowds, scripted pedestrians and the map
  guards are not shared.
* Interior rooms: nothing is sent from or drawn in a replica room.
* Host migration restarts the feed from the new host with the next snapshot (up to 1.5 s of local
  traffic may show in between).
* Walker animation is derived from speed only (no stagger, phone or reaction poses), vehicles show
  no brake lights, and puppets are not drawn in mirrors or reflections.
* No browser verification was run for this slice (no preview or build in this pass): node tests,
  type checks only. It still needs a two-browser check of puppet placement and the off/on switch.
* Not measured: the extra bandwidth (about 1 KB at 4 Hz per guest, up to 4 KB/s each) in
  `load:online`.

## Crew stories

Choose a title in **Crew stories** as host. A guest can pick **Raul** or **Samantha** and the
host takes the other seat. Each lead has their own objectives. Other lobby members stay in
free roam. The main Detour campaign also runs solo and the two side stories are available
from the lobby. [Missions, controls and recovery paths](DETOUR.md)

The host runs mission rules and shares compact snapshots keyed by fixed indices for the run,
story, mission, routes, dialogue, roles, day, flags and ending. The guest sends preset arrive,
talk, choose, ready, seat and release actions. The Worker stamps the sender and sends the
current server-checked position and vehicle kind to the host with the action. The host checks
seat ownership, the current run and step, objective radius, and valid choices. Dialogue and
all displayed quest copy come from the receiving build.

The main campaign advances the original host’s local save. Side stories, guest seats and
recovered host runs use temporary state. If a guest leaves, the host can take both roles. A
promoted host can resume the last shared checkpoint without writing it to their campaign save.
Active crew runs periodically send snapshots even when players stop moving. Movement-only
load measurements and billing examples are in [load test results](LOAD-TEST.md).

## Avatars and outfits

Open **Customize avatar** from **Play online** or the lobby. Choose **Body**, **Face**, **Hair**,
**Skin tone**, and **Outfit**, then select **Apply avatar**. The preview shows the face, hair and
clothing colors before you apply. **Cancel** keeps your current look, and **Use original look**
restores the original regional lead appearance.

There are three bodies, three face shapes, five hair presets, and six skin tones. The five
starter outfits are **Creekside Layers**, **Square Weekend**, **Market Morning**,
**Park Volunteer**, and **Library Day**. The selection is saved in this browser and is sent
again when you reconnect. In a story seat, Raul and Samantha wear their authored outfits.
The lobby restores your preferred look when you return to regular online free roam.

The client and Worker validate the same packed ID against `src/entities/avatars.ts`. The
Worker includes the ID in player state and checkpoints it with the socket attachment. The
online profile still measures play progress. Walking and riding avatars reuse the shared
instanced actor meshes, including when multiple presets are visible together.

## Town Shop and earned currency

Select **Shop** on **Play online** or in a lobby to open **Town Shop**. Join with an optional
anonymous profile to earn **Town Tickets** and **Trail Stamps** from movement verified by the
lobby. Each complete eligible minute earns **5 Town Tickets**. Every five eligible minutes
earn **1 Trail Stamp**. The profile can earn from up to **three hours per UTC day** across its
lobbies, or at most **900 Town Tickets and 36 Trail Stamps** in a day. The lobby saves earning time
in batches. Reopen **Shop** after the next saved batch or after leaving to refresh the display.

| Style | Free default | Earned options |
| --- | --- | --- |
| Lobby theme | Classic | Paper Lantern (10 Town Tickets), Trailside (15 Town Tickets), Blue Porch (2 Trail Stamps) |
| Vehicle paint | Factory | Lake Blue (5 Town Tickets), Maple Gold (10 Town Tickets), Plum (3 Trail Stamps) |
| Vehicle decal | Plain | Creek Stripes (5 Town Tickets), Ridge Mark (1 Trail Stamp), Sun Tile (2 Trail Stamps) |

Unlocks stay with the profile. The shop offers the free defaults to guests and owned styles to
players who joined with their profile. The host sets the shared lobby theme. Paint and decal
choices apply to your vehicle and are shown to other players with the vehicle. The
**Real-money store** button is disabled. [Hosting and wallet costs](HOSTING.md)

### Wallet and ownership

The Worker reads the wallet through `GET /profiles/wallet` and accepts a numeric catalog item
ID through `POST /profiles/purchase`. Both routes require the player’s anonymous profile token.
D1 stores balances and unlocks, and handles ownership and balance changes together. A repeated
buy request for an owned item keeps the existing purchase. Wallet credit uses server-observed
movement in the lobby. Placement, fast travel, corrections, pauses and standing still do not
earn currency by themselves. Deleting the anonymous profile removes the wallet and owned items.

## Run it locally

From the game repository root, run the replica browser smoke after installing the game
and Worker dependencies and staging the replica package.

```sh
node tools/verify-replica-online.mjs
```

The command checks the pinned package, starts Vite and a local Miniflare Worker, and opens
two isolated Chromium contexts. It checks the invite, walking, preset chat, shared and
separate room visibility, and host removal. Set `CHROMIUM_PATH` to use a system Chromium.
The check uses a local in-memory Worker without profiles or production credentials.

```bash
npm ci                      # game
npm run server:install      # server (wrangler + workers types; local only, no account)
npm run server:dev          # Worker + Durable Objects on http://127.0.0.1:8787 (workerd/Miniflare)

# in another terminal: run the game against the local server
VITE_ONLINE_URL=http://127.0.0.1:8787 npm run dev
```

Open the game in two browser windows (use a private window for the second one so it gets its
own session id), choose **Play online → Host a lobby** in one and join with the code in the other.
To play together, use **Crew stories** to choose a shared story and claim the guest seat.

Tests:

```bash
npm run test:online            # unit tests: protocol, codes, names, rate limits, clamp, host migration, kick/block, chat, client netcode
npm run verify:online-server   # wrangler dev + 20 lobbies × 16 simulated clients (join/leave, snapshots, deltas, isolation, moderation, profiles)
npm run verify:online-limits   # kill switch, soft caps, allowed origins, profiles off without a secret
npm run load:online            # load test (see docs/LOAD-TEST.md)
VERIFY_RENDERER=swiftshader npm run verify:online   # two-browser Playwright test
npm run server:typecheck
```

`verify:online` builds `dist-online/` (with the local server URL) and `dist-offline/` (without)
and checks both. Server settings live in `server/wrangler.toml`: `MAX_PLAYERS` (default 16, 2–32),
`ALLOWED_ORIGINS`, `CREATE_LIMIT`.

## Going live for a parent or guardian

The parent or guardian owns the Cloudflare account, creates the D1 database, runs migrations
and sets `PROFILE_SECRET`. Review independent landmarks PR #3 and online netcode PR #4 before
the later online phases. Follow the parent checklist for pricing, rate limits and hosting.
[Hosting and costs](HOSTING.md#7-going-live-checklist-for-the-parent)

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
   `curl https://bta-6ix-online.<your-subdomain>.workers.dev/health` → `{"ok":true,"online":"on","lobbies":0,"players":0}`.
5. **Tell the game where the server is.** In Vercel: Project → Settings → Environment
   Variables → add `VITE_ONLINE_URL` = the Worker URL from step 4 (no trailing slash) for
   *Production* (and *Preview* if wanted). Then **redeploy** (Deployments → ⋯ → Redeploy):
   Vite bakes the value in at build time.
6. Open the live game → **Play online → Host a lobby**, and join from a second device.

To turn online play off again: delete `VITE_ONLINE_URL` in Vercel and redeploy (the game goes
back to single-player only), and optionally `npx wrangler delete` in `server/`.

Reports and moderation logs: Cloudflare dashboard → Workers & Pages → `bta-6ix-online` → Logs.

### Free-plan budget (check Cloudflare's current pricing page; numbers change; full model in docs/HOSTING.md)

On Workers Free, Durable Objects (SQLite backend) allow about 100,000 requests and
13,000 GB-s of duration per day. Incoming WebSocket messages count as 1/20 of a request, and
heartbeats are auto-answered. The request quota supports about **37 player-hours per day** at
15 messages/s, about **49 player-hours per day** in the mixed moving-player test, or about
**105 player-hours per day** in the typical-play model with stops. A moving lobby keeps its
Durable Object awake (128 MB), so the duration quota supports about **28 active lobby-hours per
day**. The first quota reached applies.
If the limit is hit, new lobbies fail until the daily reset; single-player is unaffected.
If online play becomes popular, lowering `SEND_HZ` in `src/online/protocol.ts` or moving to the
Workers Paid plan raises this.
