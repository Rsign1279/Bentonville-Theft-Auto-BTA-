# BTA 6ix master handoff for Codex (Bentonville Getaway 6ix)

Compiled Sun Dec 6, 2026, ~10:25 PM CT (America/Chicago) by Claude Orchestrator for Rahul Viswanath.
This is for a fresh Codex agent that has only repo access. **It is self-contained; read all of it before
touching code.** Sources merged here: the original Codex brief (prompt.md), the Codex→Claude handoff,
the approved multiplayer brief, Rahul's Bentonville Detour campaign spec (verbatim in Appendix A), the
captured personal-session state, `docs/HANDOFF.md` and the other docs on `online-backend`, the bodies
of PRs #1–#4, and the git logs of `main`, `landmarks-2`, `online-netcode` and `online-backend`.

Owner: **Rahul Viswanath** (GitHub `Rsign1279`), a high school student in Bentonville, Arkansas,
America/Chicago time, **under 18**. His standing instruction: "Compile EVERYTHING, include EVERY single
feature, make no mistakes." Plan carefully, pressure-test, keep every existing test green.

**If Rahul gives you an instruction directly, it takes priority over this file.**

---

## 0. TL;DR: what to do first

1. Clone `Rsign1279/Bentonville-Theft-Auto-BTA-` and read this file, then `docs/HANDOFF.md`,
   `docs/ONLINE.md`, `docs/HOSTING.md`, `docs/LOAD-TEST.md`, `docs/STORY-BENTONVILLE-DETOUR.md`,
   `FEATURE_CHECKLIST.md`, `CONTENT_AUDIT.md`, `CREDITS.md`, `README.md`.
2. Work out exactly where Claude stopped (section 7) from git and GitHub, not from memory.
3. Continue the next unfinished phase on the right branch (section 8). One branch and one PR per phase.
   **Never merge, never push to `main`, never deploy.**

---

## 1. The game

**Bentonville Getaway 6ix** ("BTA 6ix", originally "Bentonville Theft Auto 6ix"; the visible title was
renamed to avoid echoing another franchise). A kid-friendly (T for Teen max), GTA-style open-world
browser game set in Bentonville and Northwest Arkansas: the downtown square, Crystal Bridges, trails,
lakes, suburbs, I-49. Driving, chases, wanted stars, heists, car claims, gear, switching leads, phone
apps, activities, and (in progress) online multiplayer.

- Live production: https://bentonville-theft-auto-bta.vercel.app (built from `main`, auto-deployed by Vercel).
- Vercel project `bentonville-theft-auto-bta` (projectId `prj_uck65wrO2KszIPsZODAUftKUl5bz`, team
  `rsign1279` / `team_Iczr4ZlGaxpmd0EfDbXGjznj`). Every pushed branch gets a preview at
  `https://bentonville-theft-auto-bta-git-<branch>-rsign1279.vercel.app`.

Single-player leads today: **Rowan Bell** and **Drew Pike** (switch with J). The online campaign
(phase 3) adds Rahul's leads **Raul** and **Samantha** (Appendix A).

## 2. Stack and commands

- TypeScript 5.9, Vite 7, Three.js 0.180, Rapier 3D 0.19 (`@dimforge/rapier3d-compat` 0.19.3).
- Tests: Node test runner (`tools/*.test.mjs`) + Playwright 1.56 headless Chromium (SwiftShader).
- Online server (`server/`): Cloudflare Workers + one Durable Object per lobby (WebSocket Hibernation
  API, SQLite-backed DO storage), a sharded counts-only `Stats` DO, Cloudflare **D1** for anonymous
  profiles; local dev with Wrangler 4 / workerd / Miniflare (no Cloudflare account needed locally).
- Client online code: `src/online/`, loaded only via dynamic `import()` when `VITE_ONLINE_URL` is set.
- Node 22+ (22 and 24 both used), npm 11.

`package.json` scripts (on `online-backend`):

```
dev                 vite --host 0.0.0.0
build               tsc --noEmit && vite build        (Rapier chunk-size warning is expected)
preview             vite preview --host 0.0.0.0
typecheck           tsc --noEmit
verify              node tools/verify.mjs               (browser smoke)
verify:contracts    node tools/playthrough.mjs          (mission contracts)
verify:gpu          node tools/perf.mjs                 (renderer/FPS probe; never block release on it alone)
test:online         node --test tools/online-*.test.mjs
server:install      npm ci --prefix server
server:dev          npm run dev --prefix server         (writes random local PROFILE_SECRET to git-ignored server/.dev.vars, applies local D1 migrations, wrangler dev on :8787)
server:typecheck    npm run typecheck --prefix server
verify:online-server node tools/online-server-harness.mjs (real Worker under wrangler dev, 20 lobbies x 16)
verify:online-limits node tools/online-server-limits.mjs
load:online         node tools/online-load.mjs          (see docs/LOAD-TEST.md)
verify:online       node tools/verify-online.mjs        (two-browser Playwright test; builds dist-online/ and dist-offline/)
```

Setup and full suite (run before every PR; keep a preview on 4173 for the browser checks):

```bash
npm ci
npx playwright install chromium          # or set CHROMIUM_PATH to an existing chromium binary
npm run server:install
npm run typecheck && npm run server:typecheck && npm run build
npm run preview -- --port 4173 --strictPort &
node --test tools/*.test.mjs
npm run test:online
npm run verify:online-server
npm run verify:online-limits
VERIFY_RENDERER=swiftshader npm run verify:online
node tools/ozark-suspension.mjs           # vehicle suspension 17/17
node tools/audio-audit.mjs                # 107/107
export VERIFY_URL=http://127.0.0.1:4173 VERIFY_RENDERER=swiftshader
VIEW_WIDTH=1280 VIEW_HEIGHT=720 npm run verify
PLAY_MISSIONS=heist,delivery,race npm run verify:contracts   # Closing Bell +$920, Market Express +$360, Greenway Sprint +$460
node tools/remaster-save.mjs              # legacy save
node tools/bta-features.mjs
node tools/pressure-matrix.mjs            # 9 scenarios
node tools/verify-landmarks.mjs
node tools/verify-regional-live.mjs
node tools/verify-regional-story.mjs
node tools/verify-regional-fleet.mjs
node tools/verify-regional-recreation.mjs
VIEW_WIDTH=1280 VIEW_HEIGHT=720 npm run verify:gpu
npm run load:online                       # optional heavy; see docs/LOAD-TEST.md for STAGES etc.
```

Local online play: `npm run server:dev`, then `VITE_ONLINE_URL=http://127.0.0.1:8787 npm run dev`,
two browser windows (one private), Play online → Host a lobby, join with the code. If a port is taken,
use the env overrides (e.g. `ONLINE_PORT=18791`); make sure test tools kill only their own
`wrangler dev` process group.

Performance budget (do not regress): single player **49 draw calls quiet / 58 heavy rain**, no network
requests and no online code in the single-player bundle (main bundle ~600 kB, right at Vite's warning
size). Baseline full-game SwiftShader smoke 1280x720: ~470 ms mean / 883 ms p95, ~26k triangles.
Measure draws, triangles and frame time in matched scenes for every visual change.

Controls: WASD/arrows, E enter vehicle, J switch leads, U field phone, F venues/regional interactions,
H Five & Dime counter or loft wardrobe, Q quick-chat wheel (online), scuba C/Ctrl down, Space up.
Saves are per browser origin.

## 3. Repo, branches and PRs

Repo: https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA- (private).

| Branch | Head (at compile time) | Status |
| --- | --- | --- |
| `main` | `cbe7f08` | Production. PR #1 and #2 merged. **Never push here.** |
| `codex-handoff-wip` | `72119cb` | PR #1 source (merged). |
| `bentonville-landmarks` | `12dd878` | PR #2 source (merged). |
| `bentonville-landmarks-wip` | `e0821de` | Stale leftover; ignore (Rahul may delete it). |
| `landmarks-2` | `ac9b7c9` | PR #3, OPEN. Do not modify. |
| `online-netcode` | `420e8a1` | PR #4, OPEN (online phase 1). Do not modify. |
| `online-backend` | `4e86c3c` (final Claude push) | Online phase 2. PR not opened. Codex continues here. |
| `recovered-phase2-perf` | `cd16ad5` | Docs only: recovered perf-pass spec (section 7b). |
| `recovered-phase3-detour` | `050ae08` | Docs only: recovered phase 3 architecture plan and specs (section 7b). |
| `codex-handoff-context` | this doc | Holds `docs/CODEX-HANDOFF.md` only (cut from online-backend). Not a work branch. |
| `release/ozark-square-after-hours` | `6f7c9fb` | Old; ignore. |
| later phase branches | n/a | Suggested names: `online-storylines` (3), `online-avatars` (4), `online-customization` (5), `realism-pass` (6). Claude may already have created some (check section 7). |

### PR history

**#1 Regional feature wave: Bentonville Getaway 6ix** (`codex-handoff-wip` → main, MERGED as `2fb17fb`,
deployed). Built: real-world scale, ~990 suburb houses, 62 I-49 roadside lots, lane paint, poles,
gantries (instanced); interiors Hwy 71 Diner, Crystal Bridges Lobby, Bentonville Police, Trailhead
Outfitters, Ozark Coffee, Stride House, Ozark Hotel Game Room, Paper & Ink Loft, Square Patrol Desk;
Cloudline optional 36-minute day, moving storms, wind (lake and air), uneven drying, golden hour,
wind-driven clouds; Walton Link shuttles (4 stops); birds, deer, squirrels, fish; fuel, engine health,
service stops, crew bookings, trunk, buyer requests, wanted-car list, app-to-map waypoints; car claims
by age, Echo Tag gate, owner reports, premium tracker cleared by ditching the car; smoothies/soda/
snacks, gym fitness, billiards, Five & Dime store shifts, swim, scuba, kayak, skydive, glider; neon
blade signs + wet-road neon reflections, crowds walking/chatting/stretching, faces with eyes, brows,
mouths, blinking, idle weight shifts; Rowan/Drew switching mid-mission, Switchyard Shuffle ($400 gate),
Rogers Rink Rerun, Trail Mix-Up, Springdale Encore ($1,500 gate), social-feed and local-news satire,
friendship levels (Acquaintances → Best Friends); Lantern Relay heist (casing, cue board, alarm/camera
branch, timed escape, marked play-cash exchange, simulated partner seat `?coop`); witness evidence with
HUD badges, grace, up to six stars, caution mat, stand-off K9 with bark cue, searchlight helicopter,
dispatch; non-injuring tackle (owner-approved), foam dart blaster, flash beacon, gear reactions,
Trailhead Outfitters shop, mission gear, saved kit, trunk locker; greet/calm/challenge pedestrians;
`src/systems/coop.ts` crew sessions + transport interface; radio: *Drunken Saloon* replaced by CC0
*Chill Lofi Inspired* (isaiah658) for the no-alcohol rule, *Miniature Saloon* kept by owner decision,
12 credited recordings. Tests: source 162/162, smoke 16/16, contracts, pressure matrix 9, suspension
17/17, audio 107/107, 49/58 draw calls. Open from #1: **by-ear listening of all 12 recordings (needs a
person)**, hardware-GPU probe (no GPU in VMs). Rogers/Springdale contract sites are on map-edge roads.

**#2 Community Center, Bentonville High, West High (safe zones)** (`bentonville-landmarks` → main,
MERGED `cbe7f08`, deployed). OSM placement keeping real bearing from the square and I-49 side;
brick/glass schools, gyms, community center with pool hall; Tiger Stadium and Wolverine Stadium;
interiors (Community Center gym/pool/front desk/events board, Tiger Gym, Wolverine Gym); activities
(free throws with timing meter, swim laps +10 health, study +$10/60 s, track laps +$4, events board);
campus **safe zones** (no wanted rise, no witness reports, police stand down and stars clear after 3 s,
no contracts/heists/relay/vehicle claims, gear and tackle and provoke disabled, "Safe zone · <campus>"
HUD); west world edge -1980 → -2200; `tools/landmarks.test.mjs`, `tools/verify-landmarks.mjs`; 169/169.

**#3 Second wave of landmarks** (`landmarks-2` → main, OPEN, `ac9b7c9`). Bentonville Public Library
(read +$6, story time, study +$10), Scott Family Amazeum (water-table puzzle +$8, climbing net +8
health, tinkering lab), Orchards Park (walking-loop laps +$3, playground, splash pad, pavilion),
Memorial Park (batting cage 5-pitch meter +$5, ball fields, courts, pool), Thaden Field (runway,
taxiway, hangars, tower, windsock, flight-sim kiosk +$4, Hangar Cafe plane watching; not a safe zone,
planes are scenery), Lake Bella Vista details on North Lake (trailhead, trail, pavilion, dam with
spillway and plaque). Cooldowns and saves. 171/171. Known: a lamp post partly hides the Amazeum sign.
Preview: https://bentonville-theft-auto-bta-git-landmarks-2-rsign1279.vercel.app

**#4 Online phase 1: netcode and invite-only lobbies** (`online-netcode` → main, OPEN, `420e8a1`).
Worker + one DO per lobby, protocol v1 validated both sides, 15 Hz deltas, ~100 ms interpolation,
reconnect with backoff + jitter, heartbeats, server movement clamps (14 m/s foot, 90 m/s vehicle),
host migration, invite-only 6-char codes (`BCDFGHJKMNPQRSTVWXZ23456789`, blocked-run filter) and
`?join=CODE` links, no public list, 16 players default (2–32), host kick/block/lock, preset quick-chat
only (Q wheel, 9 phrases), generated names ("Teal Heron 42"; 69/88 skipped), anonymous hashed session
ids, report (Workers Logs) + mute, shared time/weather from host, Lantern Relay seat for a real second
player via `WebSocketCoopTransport`. Security fixes in 420e8a1: join limit 30/min/address, mutes stick
on rejoin, clock writes ≤1/min, safer name numbers. Tests: source 200/200, harness 41/41, two-browser
31/31. Online off on the live site until `VITE_ONLINE_URL` is set. Preview:
https://bentonville-theft-auto-bta-git-online-netcode-rsign1279.vercel.app

Because #4 isn't merged, every later phase PR into `main` also shows earlier phase commits. Say
"stacks on #4 (and #N); merge in order" in each PR body.

### Git log highlights
- `main`: … 707b6b4 (witness road incidents, six-star loop) → be596c0 family-content pass → 7fcb043
  encounters/gear/Trailhead → 445f6cd scale and density → fd5b654 rename to Bentonville Getaway 6ix →
  8a488a2 follow-up contracts, waypoints, friendship → f1d6e46 graphics wave → 970295c owner keeps
  tackle → b2730f9 neon signs → c9c43c1 pressure matrix → c61a8d8 checklist → 72119cb CC0 lofi swap →
  2fb17fb merge #1 → 485f320 campuses + safe zones → 12dd878 minimap label → cbe7f08 merge #2.
- `landmarks-2`: cbe7f08 → ac9b7c9 wave 2 landmarks.
- `online-netcode`: cbe7f08 → fef921c phase 1 → 420e8a1 security review fixes.
- `online-backend`: 420e8a1 → d7a8734 school handoff → 6bd4f63 WIP phase 2 (server: D1 profiles,
  stats DO, caps, kill switch, interest management, protocol v2) → ee9123e/e38c4af WIP → d9b8eee client
  protocol v2 (pace, profile token, busy/off), profiles UI, HOSTING.md → 8469645/b89a57e WIP server
  tests + load test → 1fdf803 ONLINE.md v2 → 40d1470/9819160 WIP → c60cb8f load test generator +
  docs/LOAD-TEST.md → a9e7ab4 WIP review fixes → 4e86c3c review fixes (rejoin grace survives
  hibernation, busy retry + cap in lobby, fewer storage writes, creator credit, warp threshold, session
  minimum). Commits are by `Claude <noreply@anthropic.com>` with trailer
  `Claude-Session: https://claude.ai/code/session_01ByEJXAfswooqSHEXpecukh`.

## 4. Master feature checklist (every feature Rahul asked for)

Legend: **DONE** (merged, or built and tested on an open PR branch; branch/PR named), **IN PROGRESS**,
**NOT STARTED**. Status is as of compile time; re-verify with section 7.

### 4.1 Original feature wave (Codex brief → PR #1, merged)
| # | Feature | Status |
| --- | --- | --- |
| 1 | Denser Bentonville/NWA: square, Crystal Bridges, trails, lakes, suburbs, I-49 | DONE (#1) |
| 2 | Believable road and building scale | DONE (#1) |
| 3 | Many enterable interiors (shops, diner, gym, garage, museum, homes, police station) | DONE (#1: 9 regional rooms + museum/shop/garage) |
| 4 | Long day-night cycle (36-minute optional) | DONE (#1) |
| 5 | Full weather: building/moving storms, uneven drying, wind affecting boats and light aircraft | DONE (#1) |
| 6 | Buses on schedules (Walton Link) | DONE (#1) |
| 7 | Wildlife: birds, deer, squirrels, fish (ambient, never harmable) | DONE (#1) |
| 8 | Vehicle fuel and engine health, service stops | DONE (#1) |
| 9 | Food/drinks that heal (smoothies, soda, snacks only) | DONE (#1) |
| 10 | Fitness changing with gym and activity | DONE (#1) |
| 11 | Graphics: lighting, sunsets/golden hour, neon nights, wet reflective roads | DONE (#1; stylized, not photoreal) |
| 12 | Crowds doing believable things | DONE (#1) |
| 13 | Water with waves, see-through shallows; underwater fish, plants, light rays | DONE (#1) |
| 14 | Dynamic skies and clouds | DONE (#1) |
| 15 | Lifelike faces and animation | DONE (#1: eyes, brows, mouths, blinks, weight shifts). Photoreal faces → phase 6 |
| 16 | Two playable leads with original names, switchable mid-mission | DONE (#1: Rowan Bell, Drew Pike) |
| 17 | Friendship system (texts, calls, hangouts, gym, drives) | DONE (#1) |
| 18 | Mission chain starting with one score going wrong, growing across the region | DONE (#1: Switchyard Shuffle → Rogers Rink Rerun → Trail Mix-Up → Springdale Encore) |
| 19 | Missions that require earning money first | DONE (#1: $400, $1,500 gates) |
| 20 | Social-media and news satire | DONE (#1) |
| 21 | Planned heists: casing, alarms, cameras, escape, marked cash disposal | DONE (#1: Lantern Relay) |
| 22 | Car theft by age (hot-wire old, key-cloner gadget for new, trackers on pricey) | DONE (#1: Echo Tag, tracker) |
| 23 | Phone apps with original names (delivery w/ trunk gear, buyer requests, map, contacts, camera, radio) | DONE (#1) |
| 24 | Side activities: races, pool, gym, kayak, skydive, swim, scuba, store jobs | DONE (#1) |
| 25 | People notice you; witness-based wanted (outfit, car, gear, partner, cameras) with HUD icons, shakeable | DONE (#1) |
| 26 | Up to six wanted stars; police radio ahead, spike strips (caution mat), K9 pins/barks only, helicopter searchlight | DONE (#1) |
| 27 | Car owners report thefts; slack before small mistakes | DONE (#1) |
| 28 | Dynamic cover, close-range takedowns, slow-motion aim, non-lethal outcomes | DONE (#1: tackle, foam blaster, beacon, focus/cover practice) |
| 29 | Gear from shops, missions, pickups, trunk; open carry reactions | DONE (#1) |
| 30 | Talk to people: greet, calm, provoke; contacts/crew dialogue sets up jobs | DONE (#1) |
| 31 | Multiplayer-ready design (co-op seams, simulated partner) | DONE (#1: coop.ts) |
| 32 | Licensed/CC radio with credits; no-alcohol track swap | DONE (#1) |
| 33 | Title rename to Bentonville Getaway 6ix | DONE (#1) |
| 34 | By-ear listening review of the 12 recordings | NOT STARTED (needs a person; flag to Rahul) |
| 35 | Hardware-GPU frame-time probe | NOT STARTED (needs real GPU; do not block release) |

### 4.2 Landmarks
| # | Feature | Status |
| --- | --- | --- |
| 36 | Bentonville Community Center (gym, pool, events, safe zone) | DONE (#2) |
| 37 | Bentonville High School (Tigers) + Tiger Stadium + gym, safe zone | DONE (#2) |
| 38 | Bentonville West High School (Wolverines) + Wolverine Stadium + gym, safe zone | DONE (#2) |
| 39 | Bentonville Public Library | DONE on open PR #3 (`landmarks-2`), awaiting Rahul |
| 40 | Scott Family Amazeum | DONE on #3 |
| 41 | Orchards Park | DONE on #3 |
| 42 | Memorial Park | DONE on #3 |
| 43 | Thaden Field airport | DONE on #3 |
| 44 | Lake Bella Vista details (trailhead, trail, pavilion, dam) | DONE on #3 |
| 45 | Amazeum sign blocked by lamp post (cosmetic fix) | NOT STARTED (fix on `landmarks-2` only if Rahul asks; otherwise note) |

### 4.3 Online phase 1: netcode and lobbies (PR #4)
| # | Feature | Status |
| --- | --- | --- |
| 46 | Host a lobby; 6-char share code and join link; join over the internet | DONE (#4) |
| 47 | Many players per lobby (16 default, up to 32), free roam together | DONE (#4) |
| 48 | Online co-op heist (Lantern Relay seat for a real 2nd player) | DONE (#4) |
| 49 | Safety: invite-only, quick-chat only, report/mute, host kick/block/lock, generated names, no PII | DONE (#4) |
| 50 | Shared time/weather; host migration; reconnect | DONE (#4) |
| 51 | Online co-op missions beyond the Lantern Relay step | NOT STARTED (fold into phase 3) |
| 52 | Remote-player collisions; shared traffic/peds/police | NOT STARTED (phase 1 known limit; consider in phase 3/6 if cheap and safe) |
| 53 | Split-screen local co-op (optional extra) | NOT STARTED (optional, after phase 6) |

### 4.4 Online phase 2: backend and scale (`online-backend`)
| # | Feature | Status |
| --- | --- | --- |
| 54 | Anonymous profiles (D1) with one-time recovery code, delete-my-profile, server-authoritative progress | DONE on branch (server + client UI), PR not open |
| 55 | Scale: hibernation, interest management (near 300/360 m, far 1/s, pace 2 Hz), soft caps (200 lobbies / 1,600 players), busy/off messages, kill switch `ONLINE_ENABLED`, counts-only `/health`, sharded Stats DO | DONE on branch (all 7 review findings fixed at 4e86c3c) |
| 56 | Load tests (`npm run load:online`, docs/LOAD-TEST.md; local floor ~150–200 moving players, 2,000 connections idle) | DONE on branch |
| 57 | docs/HOSTING.md full cost model (10/100/1,000/10,000 players + visitors), paid-plan path, spending cap, kill switch | DONE on branch |
| 58 | Phase 2 perf pass (per-message work), load-test re-run, HOSTING.md numbers and worst-case fix, PR into main | IN PROGRESS (review fixes done at 4e86c3c, tests green; perf pass lost; PR not opened) |
| 59 | "Thousands and thousands" of simultaneous players across many sessions in production | IN PROGRESS: architecture supports it on Workers Paid with raised caps; needs parent-owned Cloudflare + deploy (section 6) |

### 4.5 Online phase 3: storylines = The Bentonville Detour (Appendix A, verbatim)
| # | Feature | Status |
| --- | --- | --- |
| 60 | Leads Raul (tall, tan/brown skin a touch darker than Samantha, black hair) and Samantha (short, somewhat tan/brown skin, long flowing hair), a couple; original characters | NOT STARTED |
| 61 | One-festival-weekend structure: Friday night / Saturday / Sunday, festival road closures change routes | NOT STARTED |
| 62 | M1 Last Pickup (Raul): borrow Maya's van, pickup near Square, reroute to loading bay, filmer, first chase through back streets and closures | NOT STARTED |
| 63 | M2 The Other End of the Call (Samantha): rewind 20 min, check-in desk, rerouted deliveries, talk to volunteers, find dispatcher | NOT STARTED |
| 64 | M3 Meet at the Shop (both): Maya's garage, open the case, edited footage posted; **free-roam switching unlocks** | NOT STARTED |
| 65 | M4 Market Morning (Samantha): three vendors' invoices, Eli Mercer reveal, on-the-record without false promises | NOT STARTED |
| 66 | M5 Wrong Van (Raul): van reported stolen, satellite lot, utility-cart block; choice wait vs service exit changes Maya's trust | NOT STARTED |
| 67 | M6 The Long Way Around (both): greenway, closed exit, switch to Raul to drive around, switch back; free-roam scouting pays off | NOT STARTED |
| 68 | M7 What We Signed (both): schedule reveal, Raul admits approval, timestamped message from Eli | NOT STARTED |
| 69 | M8 Closing Time (both): Eli's offer, handoff at loading bay vs Samantha with records, switch between them | NOT STARTED |
| 70 | M9 After the Lights (Samantha → Raul): board halts payments, correction, manual lights, last drive; keys or repair bill by Maya's trust; "Walking distance." ending | NOT STARTED |
| 71 | Character switching: story-chosen early; after M3 free-roam switch (hold **D-pad Right** → Switch, keyboard equivalent), take over where the other is; in two-person missions when each has something to do | NOT STARTED (reuse Rowan/Drew switching code) |
| 72 | **Meet Up**: other lead as AI companion; ride together, stop for food, talk; split up and each stays put to set two start positions | NOT STARTED |
| 73 | Same situation two ways (Raul: vehicles/service entrances/route workers; Samantha: event staff, volunteer desk permission) | NOT STARTED |
| 74 | Recognition/low-profile system (van recognized; park and walk, Maya verifies loan, longer route around checkpoint) | NOT STARTED |
| 75 | Failure recovery (miss trail pickup → next meeting point; lose van → Maya's smaller car if she trusts you); same Sunday showdown, who shows up depends on choices | NOT STARTED |
| 76 | Relationship/trust tracking (Maya, vendors, organizer) affecting outcomes | NOT STARTED |
| 77 | Online mode: campaign playable solo and as online co-op (each player can take a lead; host runs mission rules via CrewSession/CoopTransport) | NOT STARTED |
| 78 | "Several plots and storylines" for online mode: The Bentonville Detour is the flagship; add at least two more original online crew storylines/mission chains | NOT STARTED |
| 79 | Rahul's framing: what starts in Bentonville grows into a conspiracy across Arkansas (hooks for later chapters, kid-friendly) | NOT STARTED |

### 4.6 Online phase 4: avatars and skins
| # | Feature | Status |
| --- | --- | --- |
| 80 | Online player avatars (pick body/face/hair/skin tone from presets; ordinary non-revealing clothing) | NOT STARTED |
| 81 | Skins/outfits for online players, shown to others via protocol (preset ids only, no free text) | NOT STARTED |
| 82 | Raul and Samantha appearance models matching Rahul's descriptions | NOT STARTED |
| 83 | No per-player draw calls (instanced batches); performance budget kept | NOT STARTED |

### 4.7 Online phase 5: customization and currencies
| # | Feature | Status |
| --- | --- | --- |
| 84 | Lobby skins (themes for the lobby screen/session) | NOT STARTED |
| 85 | In-game currency earned by playing (server-authoritative in D1) | NOT STARTED |
| 86 | Shop currency (earned by play, not bought) and an in-game shop for skins/customizations | NOT STARTED |
| 87 | New custom things for customization (vehicle paints, decals, emotes from presets, etc.) | NOT STARTED |
| 88 | Real-money store: **disabled stub only** ("a parent can set this up later"); no payment SDK, no keys | NOT STARTED |

### 4.8 Online phase 6: realism and interior pass
| # | Feature | Status |
| --- | --- | --- |
| 89 | Every enterable building polished, realistic, beautiful, "pitch perfect", not blocky | NOT STARTED |
| 90 | Lighting, materials, props, detail pass across exteriors; photoreal-leaning faces and lighting | NOT STARTED |
| 91 | Performance budgets kept (49/58 draw calls single player, matched-scene measurements) | NOT STARTED |
| 92 | Final rescore: kinematics, walking, vehicles, radio, visual beauty, Bentonville fidelity, performance, stability, feature completeness, kid-friendly safety, all 9+/10 | NOT STARTED |

**Counts:** 92 items: **51 DONE** (items 1–33, 36–44, 46–50, 54–57), **2 IN PROGRESS** (58, 59),
**39 NOT STARTED** (34, 35, 45, 51–53, 60–92). Of the not-started items, 34, 35, 45, 52 and 53 are
person-only, hardware-only or optional.

## 5. Rules (mandatory for every phase)

**Kid-friendly, T for Teen max.** Audit every asset, string and animation. No adult venues, nudity, or
suggestive/revealing outfits or poses; everyone dressed normally. No drugs, **no alcohol**, no smoking
(bars become cafes, diners, arcades). No blood, gore or gruesome deaths; non-injuring combat only (fall
down, knocked out/dazed, surrender, flee). **The tackle stays exactly as designed and owner-approved**:
only on already-hostile people, they sit dazed, get up and walk off unhurt; disabled in safe zones. No
torture, executions, hostage cruelty or harm to animals. No slurs, swearing, sexual dialogue; romance
stays at friendly dates and texts (Raul and Samantha are a couple: keep it sweet, e.g. the breakfast
ending). Reputation meter is light-hearted. Keep the GTA feel: open world, heists, car theft, chases,
wanted stars, gear, switching leads. Rahul's spec says "PG-13 caper"; implement it within T-for-Teen.

**Online safety.** Invite-only / share-code lobbies, no public lobby list. Preset quick-chat only; no
open text or voice with strangers; no player-chosen names or text anywhere (avatars/skins/lobby skins
are preset ids). Report, block, kick, lock, mute. Anonymous ids only; no email, name, age, location or
other personal info collected or shown. Nobody can harm another player's health, stars or cash.

**Money.** Rahul is under 18. **No real-money purchases**, no payment SDKs, no API keys, no billing.
Currencies are earned by playing. The real-money store is a visibly disabled stub. Any paid hosting,
domain, Cloudflare account or secret is owned by a parent: list it, don't do it.

**Legal / IP.** Original names, logos, characters, stations only. No Rockstar or GTA names, assets,
audio, text or likenesses (Raul and Samantha are original characters, not Jason/Lucia). Licensed or
CC0/Creative Commons audio and assets only, credited in `CREDITS.md`. Keep existing original names
(Rowan Bell, Drew Pike, Ozark Coffee, Stride House, Ozark Hotel, Five & Dime, Cloudline, Crewline, Town
Map, Dialtone, Motor Desk, Walton Link, Lantern Relay, Hello Local, Trail Club, Trail Lens, Echo Tag,
Coler Trail Skills, Switchyard Shuffle). Real local places use OSM data with attribution; festival,
Eli Mercer, Maya and vendors are fictional.

**Process.** One branch + one PR into `main` per phase, each branch cut from the previous phase's
branch. **Never merge a PR, never push to `main`, never deploy** (no `vercel`, no `wrangler deploy`,
no `wrangler login`, no Vercel env changes). Don't modify `landmarks-2` or `online-netcode`. Don't
change GitHub/Vercel/Cloudflare/ChatGPT account or org settings, don't create accounts, never commit
secrets (`server/.dev.vars` and `.env*` are git-ignored; `PROFILE_SECRET` is only ever random at
runtime locally). Keep all tests green; never delete or weaken a test to pass. Commit and push often.
After each PR opens, report: PR link, what was built, test table, scores where relevant, Needs Rahul.
Update `FEATURE_CHECKLIST.md`, `CONTENT_AUDIT.md`, `CREDITS.md` and `docs/` every phase.

## 6. Needs Rahul or a parent (carry into every PR body)

1. A **parent/guardian-owned Cloudflare account** (Cloudflare requires adult account holders). Free plan
   to start (~105 player-hours/day on phase 2 numbers); Workers Paid ($5/mo + usage) billed to the parent
   to scale (see docs/HOSTING.md for 100 / 1,000 / 10,000-player estimates).
2. Deploy per `docs/ONLINE.md` + `docs/HOSTING.md` §7: `npm run server:install`, `npx wrangler login`,
   `npx wrangler d1 create bta-6ix-profiles` and paste the id into `server/wrangler.toml`, apply D1
   migrations remotely, `npx wrangler secret put PROFILE_SECRET` (32+ random chars, never in the repo),
   set `ALLOWED_ORIGINS` to the live site, `npx wrangler deploy`, add a Cloudflare rate-limiting rule on
   `/lobbies/`, set spending alerts, raise soft caps only deliberately.
3. Set **`VITE_ONLINE_URL`** in the Vercel project to the Worker URL and redeploy. (Vercel Hobby is
   non-commercial only.)
4. **Review and merge** PRs in order: #3 (independent), #4, then phase 2, 3, 4, 5, 6 PRs.
5. By-ear listening check of the 12 radio recordings; hardware-GPU probe on a real machine.
6. Optional: delete stale branch `bentonville-landmarks-wip`.

## 7. Where Claude stopped

**Claude stopped on Sun Dec 6, 2026, ~10:15 PM CT.** The school account ran out of usage. The cloud
session showed "Your organization is out of usage credits. Your 5-hour limit resets Dec 7 at 1:40 AM."
Rahul turned auto-continue OFF, so Claude will NOT resume and will not push again. The cloud session was
https://claude.ai/code/session_01ByEJXAfswooqSHEXpecukh (school account).

- **Last Claude commit:** `4e86c3c` on `online-backend`, Dec 7 04:14 UTC (Dec 6 10:14 PM CT): "Phase 2:
  review fixes (rejoin grace survives hibernation, busy retry + cap in lobby, fewer storage writes,
  creator credit, warp threshold, session minimum)".
- **Phase 2 review:** all seven review findings are fixed at `4e86c3c`. Typecheck passes; source tests
  **239/239**; server harness (`verify:online-server`) **52 checks**; limits script
  (`verify:online-limits`) **23 checks**; two-browser test (`verify:online`) **50 checks**, all passing.
  Behaviour change to keep: a visit only counts toward a profile's `sessions` stat after a minimum time
  online, which stops stat inflation. `docs/LOAD-TEST.md` and the load generator landed in `c60cb8f`.
- **Phase 2 unfinished:** a **performance pass** was in progress and **none of it was pushed**. Redo it:
  1. Cut the server's per-message work: don't write a storage record on every update; encode each
     outgoing update once and fan out the same string, instead of once per receiving player; trim
     per-socket data kept in memory and in socket attachments.
  2. Re-run the load test (`npm run load:online`, the stages in docs/LOAD-TEST.md) and update
     docs/LOAD-TEST.md with the new numbers.
  3. Put the measured numbers into `docs/HOSTING.md` and fix its outdated statements, including the
     **worst-case bill**.
  4. Then run the full suite and **open the phase 2 PR** from `online-backend` into `main`. It has
     **not** been opened yet.
- **Phase 3 (The Bentonville Detour):** two Claude build subagents had started it in their own worktree.
  They failed at the limit and **nothing was pushed**, so phase 3 starts from scratch.
- **PRs open:** only #3 and #4. No Claude PR for phases 2 to 6 exists. No later phase branches exist.
- Uncommitted work in the cloud sandbox is lost. GitHub is the only source of truth.

Still verify with git before starting:

**Work it out from git yourself (always do this, the placeholder may be stale):**

```bash
git fetch --all --prune
# every branch, newest first, with author
git for-each-ref --sort=-committerdate refs/remotes/origin \
  --format='%(committerdate:iso8601) %(refname:short) %(objectname:short) %(authorname) %(subject)'
# Claude's commits after the phase 1 base
git log --oneline --format='%h %ci %an %s' origin/online-netcode..origin/online-backend
# any later phase branches (storylines/avatars/customization/realism or similar)
git branch -r | grep -vE 'main|codex-handoff-wip|bentonville-landmarks|landmarks-2|online-netcode|release/'
# PRs Claude opened
gh pr list --state all --json number,title,headRefName,baseRefName,state,updatedAt
```

Decide the phase by what exists: no phase 2 PR → finish phase 2; phase N PR open → start phase N+1
from that PR's branch; a phase branch with commits but no PR → finish it. Commits titled "WIP …
checkpoint" mean work in progress: read the diff and the matching docs before continuing. Read the
latest `docs/HANDOFF.md` on the newest branch; Claude keeps it updated.

## 7b. Recovered work (Dec 6, 2026, ~10:30 PM CT)

Rahul asked to recover whatever the school cloud session had not pushed. I used read-only methods only:
no prompt was sent, no usage was spent and no new session was started.

**How:**
1. `git ls-remote`: no branch from the cloud session or its subagents was ever pushed. The session's
   own branch `claude/bta-6ix-phase-2-ptu27n` and the phase 3 worktree branch `online-storylines` are
   not on GitHub.
2. With the school CLI, `claude --teleport session_01ByEJXAfswooqSHEXpecukh` in a fresh clone
   (`/workspace/bta-recover`). It pulled the session's main conversation log; the branch checkout
   failed because that branch was never pushed. I dismissed the limit prompt without choosing
   "continue automatically", ran the local `/export`, then `/exit`.
3. I parsed the log (`/workspace/bta6ix/recovery/cloud-session.jsonl` on the box). The main thread made
   **no file edits after `4e86c3c`**; all later code was written by subagents. Subagent transcripts and
   worktree files stay inside the cloud sandbox and are not included in a teleport, so no code could
   be replayed.

**Recovered: design and spec documents only, no code.**

| Branch | SHA | Files | Use |
| --- | --- | --- | --- |
| `recovered-phase2-perf` (from `4e86c3c`) | `cd16ad5` | `docs/recovered/phase2-perf-spec.md` (the exact perf-pass task: cache per-socket conn/pid instead of `deserializeAttachment()` per message; lazy position persistence, at most every ~2 s per player and flushed before sleep and on close; encode each delta once for fan-out with a pre-encoded `sendRaw`; optional per-tick coalescing; unit test for lazy persistence across a simulated wake; re-run STAGES 10x10…100x10 plus 100x10 `MOVE=0`; "after optimisation" table in LOAD-TEST.md; fill HOSTING.md §3 with measured units; fix HOSTING.md: invocation logs are now off, `MAX_ONLINE_PLAYERS` is enforced in the lobby so the worst-case bill uses 1,600 players, sessions count after 30 s, world sync 30 s). Also `docs/recovered/phase2-review-findings-spec.md` (reference; already fixed). | Spec to follow for the phase 2 perf pass |
| `recovered-phase3-detour` (from `4e86c3c`) | `050ae08` | `docs/recovered/phase3-architecture-plan.md` (full code-mapped design from Claude's planning agent: module layout `src/systems/detour/*`, step kinds, state, events, switching rules, Meet Up companion, Maya trust and ending formulas, recognition, failure paths, day times, save key `regional.detour`, Raul and Samantha looks, verified coordinates for Maya's Garage, festival grounds, desks and routes, draw-call budget, word-ban list from the pressure matrix), `docs/recovered/phase3-detour-plan-condensed.md`, `docs/recovered/phase3-agent-spec-detour-campaign-core.md`, `docs/recovered/phase3-agent-spec-leads-festival-barriers.md` | Blueprint for phase 3 |

**Missing (lost in the cloud sandbox, must be rebuilt):**
- All perf-pass code and its load-test re-run.
- All phase 3 code. The "campaign core" agent had 21 passing unit tests and was about to run the full
  suite. The "leads, festival, barriers" agent had physics booting in Node and was writing tests.
- Only the main session log can be teleported. The "work so far is saved" note in the logs refers to
  the cloud sandbox, which only the session itself can reach. Resuming the session after the 1:40 AM CT
  reset would use school-account usage and needs Rahul's go-ahead.

**Test status:** the recovered branches add docs only, so their code is identical to `4e86c3c`. On this
box at `4e86c3c`: `npm run typecheck` and `npm run server:typecheck` pass, and source tests pass
**239/239**. I didn't re-run the browser and server harnesses here; Claude reported them passing at
`4e86c3c` (52 / 23 / 50).

**What Codex should build on:** do the code work on **`online-backend`** (phase 2), then
`online-storylines` cut from it (phase 3). Read the `docs/recovered/*` files from the two recovered
branches as specs: `git show origin/recovered-phase3-detour:docs/recovered/phase3-architecture-plan.md`,
or merge those doc-only commits into your branch. Don't open PRs from the `recovered-*` branches.
Also note from the plan: the existing contact "Rae Mercer" (mechanic) shares a surname with villain
"Eli Mercer"; keep both but flag it to Rahul.

## 8. Exact next steps, in order

1. `git fetch`, run section 7, read the newest `docs/HANDOFF.md`. Check out the newest phase branch.
   `npm ci`, `npm run server:install`, `npx playwright install chromium`; run typecheck, build and the
   unit tests to get a baseline before editing.
2. **Phase 2: finish on `online-backend` (from `4e86c3c`).** Do the performance pass in section 7, following
   `docs/recovered/phase2-perf-spec.md` on `recovered-phase2-perf` (section 7b)
   (no per-update storage writes, encode each update once for fan-out, trim per-socket memory). Re-run
   `npm run load:online` and update docs/LOAD-TEST.md. Update docs/HOSTING.md with the measured numbers
   and fix its outdated statements, including the worst-case bill. Keep the session-minimum stat rule.
   Run the whole suite (section 2), including source tests (239+), `verify:online-server` (52+),
   `verify:online-limits` (23+) and `verify:online` (50+). Make sure `docs/ONLINE.md`,
   `FEATURE_CHECKLIST.md` and `CONTENT_AUDIT.md` are current, then push. Open the PR "Online phase 2:
   backend and scale" into `main`. Its body needs a summary, architecture, cost table, load-test
   results, a test table, "stacks on #4" and the Needs Rahul list. Don't merge.
3. **Phase 3 (The Bentonville Detour + more online storylines), from scratch:** branch
   `online-storylines` from `online-backend` after the phase 2 PR is open. Use the recovered architecture
   plan and agent specs on `recovered-phase3-detour` (section 7b) as the blueprint. Implement Appendix A closely: Raul and Samantha, Maya's garage, the festival weekend,
   all nine missions with the listed lead per mission, the M5 and M9 choices and Maya-trust outcomes,
   free-roam switching after M3 (D-pad Right hold → Switch; add a keyboard binding), Meet Up AI
   companion, two-ways interactions, recognition/low-profile, failure recovery paths. Make it playable
   solo and in online co-op (host-authoritative mission rules over CrewSession/CoopTransport). Add at
   least two more original online storylines. Tests: source tests for mission state machines, saves
   and choices; a browser playthrough of M1–M3 and M6; contracts; content audit of every new string.
   PR into `main`.
4. **Phase 4 (avatars and skins):** branch `online-avatars` from phase 3. Preset avatars/skins, Raul and
   Samantha models, protocol fields as preset ids, instanced rendering, tests, PR.
5. **Phase 5 (customization and currencies):** branch `online-customization` from phase 4. Lobby skins,
   earned in-game currency and shop currency (server-authoritative, D1, anti-cheat on the server),
   shop UI, disabled real-money stub, tests, HOSTING.md cost impact, PR.
6. **Phase 6 (realism and interior pass):** branch `realism-pass` from phase 5. Every enterable interior
   and key exteriors polished and non-blocky; matched-scene perf measurements; full rescore of the 10
   categories (target 9+); final content audit; PR.
7. After each PR: report link, results and Needs Rahul. Keep going to the next phase without waiting,
   unless Rahul says otherwise.

---

## Appendix A: Rahul's story spec, verbatim (docs/STORY-BENTONVILLE-DETOUR.md)

# Owner story spec from Rahul (Dec 6, 2026, 9:32 PM CT). Follow it closely.

## Leads (the Bentonville stand-ins for GTA 6's Jason and Lucia; original characters, no Rockstar names or assets)
- **Raul**: tall, tan/brown skin, a touch darker than Samantha, black hair.
- **Samantha**: short, somewhat tan/brown skin, long flowing hair.
- A couple. Pitch: a Bentonville take on *GTA 6*, with Bentonville in Vice City's place. They take a job that's supposed to be quick money. It goes sideways, and what starts in Bentonville turns into a criminal conspiracy that stretches across Arkansas. The only people they can count on are each other.

## Rahul's plotline, verbatim

# The Bentonville Detour

Raul and Samantha take a last-minute delivery job the night before a big downtown festival. The pay is good, the route is short, and the sealed case is supposed to contain a controller for the festival lights. Then the delivery app changes their destination halfway across town, and the event organizer calls to ask why they just picked up the *only backup* of the festival's financial records.

By sunrise, they're being blamed for stealing it.

It's an original Bentonville story built around the parts of *GTA 6* you're asking about: two playable leads in one campaign, a city you can explore between missions, and jobs where the action jumps between characters. The tone is a PG-13 caper with driving, pursuit, humor, and messy relationships. The whole campaign takes place over **one festival weekend**.

## Friday night · The delivery goes wrong

| Mission | Who you play | What happens |
|---|---|---|
| **1. Last Pickup** | Raul | Raul borrows a van from his friend Maya's repair shop and picks up the case near the Square. On the way to the festival grounds, his app reroutes him to a loading bay. The person waiting there has the correct pickup code, but Raul spots a second person filming the handoff. When the event organizer calls and says she never requested a delivery, he leaves with the case. The first chase teaches you how to drive under pressure through back streets and around festival road closures. |
| **2. The Other End of the Call** | Samantha | The game rewinds twenty minutes. Samantha was staffing the festival check-in desk and noticed that somebody had rerouted three deliveries through Raul's account, including two he never made. You walk the grounds, talk to volunteers, and track down the dispatcher who approved the changes. By the time Samantha calls Raul, you understand why she's telling him to keep driving. |
| **3. Meet at the Shop** | Both | The two regroup at Maya's garage. Samantha and the organizer open the case and find an older set of financial records. Several local vendors appear to have been paid, even though the organizer knows they're still waiting. Someone has already posted the loading-bay footage, edited to make Raul look like he took off with festival equipment. Raul wants to get the van back to Maya before her shop gets dragged into it. Samantha wants to find out who's using his name. They agree to work both leads. **Free-roam switching unlocks here.** |

## Saturday · Everybody wants the case

| Mission | Who you play | What happens |
|---|---|---|
| **4. Market Morning** | Samantha | The festival opens. Samantha walks the Square and gets three vendors to show her the invoices they actually submitted. The missing money went to a subcontractor run by **Eli Mercer**, the festival's fictional logistics director. Eli still has a public-facing role at the festival, so Samantha has to get the vendors to speak on the record without making promises she can't keep. |
| **5. Wrong Van** | Raul | Raul finds out Maya's loaner has been reported stolen. He heads to the event's satellite parking lot to get the signed loan slip from Maya, who's working a roadside assistance booth. Before he can leave, a festival employee recognizes the van from the video and blocks the exit with a utility cart. You can wait for Maya to clear things up or take the service exit and risk leaving her to explain why you ran. That choice changes how willing she is to help later. |
| **6. The Long Way Around** | Both | A former dispatcher agrees to meet Samantha on the greenway and brings a printed version of the original delivery schedule. You start as Samantha on foot, then switch to Raul when she realizes the trail exit she chose is closed for the festival. Raul has to reach another pickup point while Samantha guides the dispatcher out. If you scouted the area in free roam, you already know where the trail and road reconnect. |
| **7. What We Signed** | Both | The schedule reveals that Raul approved a batch of routine deliveries weeks earlier without checking every entry. Eli reused that approval to make later changes look legitimate. Samantha pushes Raul to tell the vendors before somebody else makes the decision for him. He admits what he signed. One vendor then hands them something they've been missing: a timestamped message from Eli asking her to confirm a payment she never received. The organizer can now make a case to the festival board, if they can get the records to her before Sunday's closing ceremony. |

## Sunday · Two jobs, one deadline

| Mission | Who you play | What happens |
|---|---|---|
| **8. Closing Time** | Both | Eli offers to clear Raul's name if they bring him the case and stay quiet. Raul agrees to meet him at the original loading bay, giving Samantha time to get the records and vendor statements to the organizer. You switch between Raul at the handoff and Samantha navigating the crowded festival grounds. The handoff goes wrong when Eli learns the organizer is already with the board. Raul has to get across town while Samantha persuades the vendors to stay and tell their side in person. |
| **9. After the Lights** | Samantha → Raul | The board halts the remaining payments to Eli's company and announces a review. The organizer publicly corrects the accusation against Raul. The closing show goes ahead with the festival crew running the lights manually. Then you switch to Raul for one last drive, taking Maya's van back to the garage. If you looked after the van and kept Maya in the loop, she hands you the keys for Monday. If you left her to take the heat, she hands you a repair bill. Samantha is waiting outside either way. She asks if he wants breakfast. Raul asks how far. She says, "Walking distance." |

## What playing it feels like

| Feature | How it works |
|---|---|
| **Switching characters** | During the opening missions, the story decides who you play. After **Meet at the Shop**, hold **Right on the D-pad** and select **Switch** in free roam. You take over wherever the other character is. In a two-person mission, the switch becomes available when each character has something concrete to do. |
| **Exploring Bentonville** | The Square is crowded and walkable. The trail network gets Samantha across town on foot or by bike. Parking lots, connecting roads, and service entrances give Raul different driving routes. Friday night, Saturday's market, and Sunday's road closures change which routes are practical. |
| **Playing the same situation two ways** | Raul knows the vehicles, service entrances, and people who work the delivery routes. Samantha knows the event staff and can get people to share what they saw. If somebody refuses to let Raul through a gate, switching to Samantha might let you meet the same person at the volunteer desk and get in with permission. |
| **Keeping the pair together** | Use **Meet Up** to explore with the other character as an AI companion. You can ride together, stop for food, and talk about what just happened. If you split up, each stays where you left them, so you can set up two starting positions before a job. |
| **Getting out of trouble** | Being recognized in the van changes how festival staff respond to Raul. You can park and go on foot, let Maya verify the loan, or risk a longer drive around a checkpoint. Keeping a low profile preserves easier access to places later in the weekend. |
| **Recovering when a plan fails** | Miss the trail pickup, and Samantha heads to the next meeting point while Raul finds a route there. Lose the van, and Maya can lend you a smaller car if she trusts you. The story reaches the same Sunday showdown, but the people who show up for you depend on how you treated them along the way. |

The mission that captures the whole idea is **The Long Way Around**. You're Samantha on the greenway with the one person who can explain the forged deliveries. You reach a closed exit and can see Raul's van on the other side of the fence. Switch to Raul, drive around the closure, then switch back to Samantha to get the dispatcher to the new pickup. You feel the same problem from both sides, and solving it takes both of them.

---

## Appendix B: approved multiplayer brief (verbatim)

New request from Rahul (owner). Landmarks PR is done, so start the next big build: a real ONLINE MULTIPLAYER mode for Bentonville Getaway 6ix. He said "make no mistakes", so plan carefully, pressure-test with subagents, and keep tests green.

Goals:
1. Online lobbies: a player hosts a lobby and gets a share code (and link); others join over the internet. Many players per lobby, free roam together, online co-op missions and heists. Split-screen is an optional extra later.
2. Scale: built to handle thousands of simultaneous website visitors and players across many separate sessions/lobbies. Choose a realistic architecture (e.g. authoritative realtime servers or a managed realtime service, plus a database for accounts and progress) that runs on free tiers to start and scales up. Document the hosting plan and costs in the PR. Add load tests.
3. Several new plots and storylines just for online mode.
4. Avatars and skins for online players.
5. Customization: lobby skins, an in-game currency earned by playing, and a shop currency. NO real-money purchases: Rahul is under 18, so leave the real-money store as a disabled stub that a parent could set up later.
6. Realism everywhere: every enterable building should look polished, realistic, beautiful, not blocky. Do a visual and interior pass, keeping performance budgets.

Kid-friendly rules still apply (T for Teen max, non-injuring combat). Online safety: invite or share-code lobbies, preset quick-chat instead of open text or voice with strangers, report/block/kick for hosts, no personal info shown.

Process: work in phases, each on its own branch off the latest main with its own PR into main, in this order: netcode and lobbies, then backend and scale, then storylines, then avatars and skins, then customization and currencies, then the realism pass. Run the full test suite and smoke tests for each. Do not merge or deploy to production. Reply with each PR link as it opens, and say clearly if anything needs Rahul (accounts, hosting sign-ups, keys) instead of guessing.

Rahul's own words for it (Dec 6): hosted lobbies with share codes that are "actually a thing"; several
plots and storylines; skins; avatars; new custom things for customization like lobby skins, shop
currencies and in-game currencies; scale to "thousands and thousands and thousands" of website visits
and simultaneous players across several individual sessions; "realism implemented in every single
thing"; every building "absolutely pitch perfect", "not blocky at all", "beautiful". Split-screen
optional. Process later refined: phase 2 branches off `online-netcode`; each later phase branches off
the previous phase's branch; do not merge or deploy PR #3 or #4.

## Appendix C: phase 2 design notes (from the personal and school sessions)

- Profiles: anonymous id, HMAC-signed token `p1.<id>.<tv>.<sig>`, 16-char recovery code from the
  share-code alphabet shown once and stored only as an HMAC, create/read/restore/delete, server-measured
  progress (play seconds, distance, sessions, hosted), daily cleanup of profiles unused for a year
  (cron `17 9 * * *`). Without `PROFILE_SECRET` or D1, profiles are off and lobbies still work.
- Protocol v2: `hello.pt` profile token, `welcome.pf`, `pace` message, error codes `busy`/`off`
  (close 4011/4012). Interest management NEAR_ENTER 300 m / NEAR_EXIT 360 m, far players 1 update/s,
  FAR_HZ 2 when nobody is near, world sync every 30 s.
- Settings in `server/wrangler.toml`: `MAX_PLAYERS 16`, `ALLOWED_ORIGINS ""`, `CREATE_LIMIT 20`/10 min,
  `JOIN_LIMIT 30`/min, `PROFILE_LIMIT 5`/hour, `ONLINE_ENABLED true`, `MAX_LOBBIES 200`,
  `MAX_ONLINE_PLAYERS 1600`, `COUNTS_CACHE_SECONDS 15`, D1 placeholder id.
- Debugging lessons: under CPU contention a 20×16 harness run looked like it lost the last tick;
  reruns converged. Refusal sockets send an `err` (`rate`/`not-found`/`busy`/`off`) before closing.
  Leftover `wrangler dev` processes cause 429s/port clashes: fresh port per run, kill only your own
  process group, never `pkill` a pattern that matches your shell. Locally one workerd thread runs all
  lobbies, so local load numbers are a floor, not a Cloudflare forecast.
