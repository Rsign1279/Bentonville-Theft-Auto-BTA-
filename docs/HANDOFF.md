# BTA 6ix: handoff to the school Claude Code session

The original handoff below records the earlier work in progress. Phase 2 now includes the
review fixes at `4e86c3c` and the lobby performance pass. See [Online play](ONLINE.md),
[local load measurements](LOAD-TEST.md), and [hosting and costs](HOSTING.md). Start phase 3
from the completed `online-backend` branch and use the owner story and recovery specs identified
in `codex-handoff-context:docs/CODEX-HANDOFF.md`.

Written Sun Dec 6, 2026, ~8:50 PM CT (America/Chicago) by Claude Orchestrator (Rahul's assistant).
Rahul's personal Claude Pro session hit its 5-hour usage limit mid-phase-2, so work moves to his
school Claude account (viswanathr@bentonvillek12.org, Bentonville School District, Enterprise).
**Chat history does not carry between accounts. This file and the repo are the entire context.
Read all of it before doing anything.**

Owner: Rahul Viswanath (GitHub `Rsign1279`), a high school student in Bentonville, Arkansas,
America/Chicago time, **under 18**. He said "make no mistakes": plan carefully, pressure-test with
subagents, and keep every existing test green.

> **Update Sun Dec 6, 2026, ~9:45 PM CT:** work moves from the school-account CLI session on the
> box to a Claude Code **cloud session** (claude.ai/code) on the same school account, so Rahul can
> watch and steer it directly. **Rahul (the owner) may send instructions in that session; his
> instructions take priority over this file.** Phase 2 is partly built and committed as
> "WIP phase 2: backend and scale (handoff to cloud session)" on `online-backend`. Read
> section 11 (Phase 2 progress) and section 12 (Queued next: phase 3) before section 0.
> Paths under `/workspace/...` in this file refer to the old box and may not exist in the cloud
> sandbox; everything needed is in the repo. In the cloud, push with the session's normal git
> remote and open PRs with the GitHub tooling it provides.

---

## 0. Next step (start here)

1. Confirm you are on the school account: `claude auth status` (or `/status`) must show
   `viswanathr@bentonvillek12.org`. Confirm `git branch --show-current` is `online-backend` in
   `/workspace/bta-school/repo`.
2. **Finish phase 2 (backend and scale) on branch `online-backend`** (cut from `online-netcode` at
   `420e8a1`, which already contains the security-review fixes). The personal session's phase 2
   work was never pushed and is lost, so build phase 2 from scratch using the plan in section 7.
   Deliverables: anonymous profiles + Cloudflare D1 progress store, scale work (hibernation,
   interest management, busy/full messages, counts-only health), **load tests** (100+ lobbies /
   1,000+ simulated players locally, report what was reached), and `docs/HOSTING.md` with the
   **full cost model** (10 / 100 / 1,000 / 10,000 concurrent players plus website visitors) and
   the **paid-plan scaling path** (when to go Workers Paid, spending cap, kill switch).
3. Run the full test suite (section 4), commit and push often, then open a PR into `main` with
   `gh` (section 5). Do not merge it.
4. **Continue without stopping** to phase 3, 4, 5, 6 (section 6). One branch and one PR per phase,
   each branch cut from the previous phase's branch (phase 3 from `online-backend`, phase 4 from the
   phase 3 branch, and so on). Every PR targets `main` and says in its body which earlier PRs it
   stacks on.
5. After each PR opens, print a short report: PR link, what was built, test table, and a
   "Needs Rahul" list.

## 1. The game

**Bentonville Getaway 6ix** ("BTA 6ix", Bentonville Theft Auto 6ix): a kid-friendly, GTA-style open
world browser game set in Bentonville / Northwest Arkansas. Two switchable leads (Rowan Bell and Drew
Pike), the downtown square, Crystal Bridges, trails, lakes, suburbs, I-49, enterable interiors
(Hwy 71 Diner, Crystal Bridges Lobby, police station, Trailhead Outfitters, Ozark Coffee, Stride House
gym, Ozark Hotel billiards, Five & Dime), Cloudline weather (36-minute day, moving storms, wind),
Walton Link shuttles, wildlife, fuel/engine/service/trunk, phone apps (Crewline, Town Map, Dialtone,
Cloudline, Motor Desk, Walton Link, Lantern Relay, Hello Local, Trail Club, Trail Lens, Echo Tag),
activities (gym, billiards, store shifts, swimming, scuba, kayak, skydiving, gliding), missions
(Closing Bell pays $920, Market Express $360, Greenway Sprint $460, Switchyard Shuffle), the Lantern
Relay heist, a witness-based wanted system up to six stars (K9 that only pins and barks, searchlight
helicopter), non-injuring gear (tackle, foam dart blaster, flash beacon, gear shop), and a licensed
12-track radio. Landmarks with safe zones: Bentonville Community Center, Bentonville High (Tigers),
Bentonville West High (Wolverines). See `FEATURE_CHECKLIST.md`, `CONTENT_AUDIT.md`, `CREDITS.md`,
`README.md`, `docs/ONLINE.md`.

## 2. Stack

- TypeScript 5.9, Vite 7 (browser game), Three.js 0.180, Rapier 3D 0.19 (`@dimforge/rapier3d-compat`).
- Tests: Node test runner (`tools/*.test.mjs`) and Playwright 1.56 with headless Chromium (SwiftShader).
- Hosting: Vercel, auto-deploys production from `main`. Live: https://bentonville-theft-auto-bta.vercel.app
  (Vercel project `bentonville-theft-auto-bta`, team `rsign1279`). Every branch gets a preview URL like
  `https://bentonville-theft-auto-bta-git-<branch>-rsign1279.vercel.app`.
- Online server (phase 1, `server/`): Cloudflare Workers + one Durable Object per lobby (WebSocket
  Hibernation API, SQLite-backed DO storage), local dev via Wrangler/Miniflare. Client in `src/online/`,
  loaded only when `VITE_ONLINE_URL` is set; without it the menu says "Online play is not set up yet"
  and single player makes zero network requests (49 draw calls quiet / 58 heavy rain, unchanged).
- This box: Linux, Node 24.22.1, npm 11.21.1, 8 cores, ~15 GB RAM (shared with other agents; don't run
  huge parallel browser suites at once). `npm ci` and `npm run build` already pass in this checkout.
  Playwright Chromium was installed with `npx playwright install chromium` (to `~/.cache/ms-playwright`),
  so you normally do NOT need `CHROMIUM_PATH` here (the `/opt/pw-browsers/chromium` path in old docs was
  the cloud sandbox). If a script insists, point `CHROMIUM_PATH` at the installed chromium binary.

## 3. Repo and branch map

Repo: https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA- (private). Local checkout:
`/workspace/bta-school/repo`.

| Branch | State |
| --- | --- |
| `main` | `cbe7f08` (PR #1 and #2 merged). LIVE in production. Never push here. |
| `codex-handoff-wip` | PR #1 source (merged). |
| `bentonville-landmarks` | PR #2 source (merged). `bentonville-landmarks-wip` is a stale leftover (GitHub refused delete; leave it). |
| `landmarks-2` | PR #3, OPEN, head `ac9b7c9`, base main. Second landmark wave. Not merged; leave it alone. |
| `online-netcode` | PR #4, OPEN, head `420e8a1`, base main. Online phase 1. Not merged; leave it alone. |
| `online-backend` | **Your branch.** Phase 2. Cut from `online-netcode@420e8a1`. Only this handoff commit so far. |
| `release/ozark-square-after-hours` | old, ignore. |

### PR history
- **#1 Regional feature wave: Bentonville Getaway 6ix** (merged, `2fb17fb`): the whole regional wave
  above (world, weather, transit, wildlife, vehicles, activities, graphics, story switching, Lantern
  Relay heist, six-star wanted, non-injuring gear, radio with saloon song swapped for CC0 lofi, fixes).
- **#2 Community Center, Bentonville High, West High** (merged, `cbe7f08`): OSM-based placement keeping
  real bearing from the square and I-49 side, stadiums, gyms, activities (free throws, swim laps, study,
  track laps), campus safe zones (police stand down, stars clear, no contracts/heists/gear/tackle),
  west world edge widened -1980 -> -2200, `tools/verify-landmarks.mjs`, 169/169 source tests.
- **#3 Second wave of landmarks** (open): Public Library, Scott Family Amazeum, Orchards Park, Memorial
  Park, Thaden Field, Lake Bella Vista trailhead/dam on North Lake. 171/171 tests. Known cosmetic: a lamp
  post partly hides the Amazeum sign. Preview: https://bentonville-theft-auto-bta-git-landmarks-2-rsign1279.vercel.app
- **#4 Online phase 1: netcode and invite-only lobbies** (open, `420e8a1`): see section 7 and
  `docs/ONLINE.md`. Tests at 420e8a1: source 200/200, server harness 41/41, two-browser online test
  31/31, smoke pass, contracts pass, 20 lobbies x 16 players = 320 sockets. Security-review fixes in
  420e8a1: join-attempt limit 30/min/address, mutes persist on rejoin, game clock written at most once a
  minute, generated names skip 69/88. Preview: https://bentonville-theft-auto-bta-git-online-netcode-rsign1279.vercel.app

Because PR #4 is not merged, your phase 2 PR into `main` will also show the phase 1 commits. Say so in
the PR body ("stacks on #4; merge #4 first").

## 4. Commands

```bash
cd /workspace/bta-school/repo
npm ci                         # game deps (done)
npm run server:install         # server deps (wrangler, workers types; local only, no account)
npm run typecheck              # tsc --noEmit
npm run build                  # tsc --noEmit && vite build (Rapier chunk-size warning is expected)
npm run dev                    # vite --host 0.0.0.0
npm run preview -- --port 4173 --strictPort
npm run server:dev             # Worker + Durable Objects at http://127.0.0.1:8787
npm run server:typecheck
VITE_ONLINE_URL=http://127.0.0.1:8787 npm run dev   # game against local server
```

Full suite (run before every PR; preview running on 4173 in another shell for the browser checks):

```bash
node --test tools/*.test.mjs
npm run test:online
npm run verify:online-server   # wrangler dev + 20 lobbies x 16 simulated clients
VERIFY_RENDERER=swiftshader npm run verify:online   # two-browser test (builds dist-online/ and dist-offline/)
node tools/ozark-suspension.mjs
node tools/audio-audit.mjs
export VERIFY_URL=http://127.0.0.1:4173 VERIFY_RENDERER=swiftshader
VIEW_WIDTH=1280 VIEW_HEIGHT=720 npm run verify
PLAY_MISSIONS=heist,delivery,race npm run verify:contracts   # Closing Bell +$920, Market Express +$360, Greenway Sprint +$460
node tools/remaster-save.mjs
node tools/bta-features.mjs
node tools/pressure-matrix.mjs
node tools/verify-landmarks.mjs
node tools/verify-regional-recreation.mjs
node tools/verify-regional-fleet.mjs
node tools/verify-regional-live.mjs
node tools/verify-regional-story.mjs
VIEW_WIDTH=1280 VIEW_HEIGHT=720 npm run verify:gpu   # software-render FPS probe; never block a release on it alone
```

Performance budget: single player must stay at 49 draw calls quiet / 58 heavy rain, with no extra
network requests and no online code in the single-player bundle (main bundle is ~600 kB, right at
Vite's warning size; keep online code behind dynamic `import()`).

Controls: J switch leads, U field phone, F venues/regional interactions, H Five & Dime counter or loft
wardrobe, Q quick-chat wheel online.

## 5. Git and GitHub from this box

`git` and `gh` are already authenticated as `Rsign1279` (HTTPS). Do not change auth.

```bash
git add -A && git commit -m "Phase 2: ..." && git push -u origin online-backend
gh pr create --base main --head online-backend --title "Online phase 2: backend and scale" --body-file /tmp/pr2.md
gh pr view <n> --web=false
# next phase
git checkout -b online-storylines online-backend && git push -u origin online-storylines
```

Suggested branch names: `online-backend` (2), `online-storylines` (3), `online-avatars` (4),
`online-customization` (5), `realism-pass` (6). Commit and push at least every meaningful milestone so
nothing is ever stuck in a local sandbox again (that is how phase 2's first attempt was lost).
**Never** `git push` to `main`, never `gh pr merge`, never force-push someone else's branch, never run
`vercel` / `vercel deploy` / `wrangler deploy` / `wrangler login`, never delete branches or PRs.

## 6. Multiplayer brief Rahul approved (verbatim intent)

Build a real ONLINE MULTIPLAYER mode for Bentonville Getaway 6ix:
1. **Online lobbies:** a player hosts a lobby and gets a share code (and link); others join over the
   internet. Many players per lobby, free roam together, online co-op missions and heists. Split-screen
   is an optional extra later.
2. **Scale:** built to handle thousands of simultaneous website visitors and players across many
   separate sessions/lobbies. Realistic architecture (authoritative realtime servers or managed realtime
   service, plus a database for accounts and progress) that runs on free tiers to start and scales up.
   Document the hosting plan and costs in the PR. Add load tests.
3. **Several new plots and storylines** just for online mode.
4. **Avatars and skins** for online players.
5. **Customization:** lobby skins, an in-game currency earned by playing, and a shop currency.
   **No real-money purchases**: Rahul is under 18, so the real-money store is only a disabled stub a
   parent could set up later.
6. **Realism everywhere:** every enterable building polished, realistic, beautiful, not blocky. A visual
   and interior pass that keeps the performance budgets.

Rahul's own words (Dec 6): he wants hosted lobbies with share codes "actually a thing", several plots
and storylines, skins, avatars, lobby skins, shop and in-game currencies, scale to "thousands and
thousands" of visits and simultaneous players across many sessions, realism in everything, every
building "pitch perfect", "not blocky at all", "beautiful". "Make no mistakes."

Phases, one branch + PR each, in order:

| # | Phase | Status |
| --- | --- | --- |
| 1 | Netcode and lobbies | DONE, PR #4 (`online-netcode`, 420e8a1), open, not merged |
| 2 | Backend and scale | **IN PROGRESS, restart here** on `online-backend` |
| 3 | Online storylines (several original plots/mission chains for online crews, co-op heists using the CrewSession/CoopTransport seams; host runs mission rules) | not started |
| 4 | Avatars and skins (online player looks; ordinary, non-revealing clothing; no chosen text; reuse instanced batches so no per-player draw calls) | not started |
| 5 | Customization and currencies (lobby skins, earned in-game currency, shop currency earned by play; server-authoritative balances in D1; real-money store = disabled stub with "a parent can set this up later"; no payment SDKs, no keys) | not started |
| 6 | Realism / interior visual pass (every enterable building polished and non-blocky; lighting, materials, props; measure draw calls/triangles/frame time against baseline in matched scenes) | not started |

Run the full suite and smoke tests for each phase. Rescore after the big waves if useful (the original 8
categories plus Feature completeness and Kid-friendly safety, target 9+/10).

## 7. Phase 1 design (in this branch) and the phase 2 plan

Phase 1 (read `docs/ONLINE.md` for the full spec): Worker `server/src/index.ts` (`POST /lobbies` new
code, `GET /lobbies/CODE/ws`), Durable Object `server/src/lobby.ts`, rules in `server/src/lobbyCore.ts`
(no Cloudflare deps), shared `src/online/protocol.ts` + `tokenBucket.ts`. Protocol v1, 15 Hz deltas,
~100 ms interpolation, reconnect with backoff, server movement clamps (14 m/s foot, 90 m/s vehicle),
host migration, invite-only 6-char codes from `BCDFGHJKMNPQRSTVWXZ23456789` with a blocked-run list,
16 players default (2-32), host kick/block/lock, quick-chat only (9 presets), generated names like
"Teal Heron 42", anonymous hashed session ids, report (logged to Workers Logs) and mute. Shared time and
weather from host; traffic/peds/police local; ghosts (no collisions). Free plan estimate ~37
player-hours/day of constant movement.

Phase 2 plan (designed in the personal session, not delivered; implement it):
- **Profiles:** anonymous online profiles with a one-time recovery code (no email, name, age or
  location), and a "delete my online profile" button. The server decides all currency/progress.
  Store profiles/progress in **Cloudflare D1** (SQLite). Local dev with Miniflare D1; migrations in repo.
  Any signing secret is set later by the owner with one `wrangler secret put` command; never commit it.
- **Scale:** idle lobbies hibernate; interest management (send each player only nearby players'
  updates); keep rate limits; clear "server busy" / "lobby full" messages; a counts-only health
  endpoint (no ids or personal data). Consider a lobby directory/sharding approach that does not
  create a single hot Durable Object.
- **Load tests:** a generator aiming for 100+ lobbies / 1,000+ simulated players locally under
  `wrangler dev`; report what was actually reached on this box (it is shared, so be reasonable), plus
  message rates and latency. Keep the existing 20x16 harness green.
- **docs/HOSTING.md:** cost model for 10 / 100 / 1,000 / 10,000 concurrent players plus website
  visitors (Vercel static hosting + Cloudflare Workers requests, Durable Object duration/requests,
  WebSocket messages, D1 reads/writes/storage); when to move to Workers Paid; cost-cutting levers
  (hibernation, delta size, tick rate, interest radius); a spending cap and a kill switch. Cite current
  Cloudflare and Vercel pricing pages if reachable (date them), otherwise label numbers as assumptions.
  Note Vercel Hobby is non-commercial only.
- Update `docs/ONLINE.md`, `FEATURE_CHECKLIST.md`, `CONTENT_AUDIT.md`.

## 8. Rules (mandatory, every phase)

**Kid-friendly (T for Teen max):** audit every asset, string and animation. No adult venues, nudity, or
suggestive/revealing outfits or poses. No drugs, **no alcohol**, no smoking (bars become cafes, diners,
arcades). No blood, gore, or gruesome deaths; non-injuring combat (knock down, dazed, surrender, flee).
The **tackle stays exactly as designed** (owner-approved: target is knocked down, sits dazed, gets up
and walks off unhurt). No torture, executions, hostage cruelty, harm to animals. No slurs, swearing or
sexual dialogue. Reputation meter is light-hearted. Keep the GTA feel (open world, heists, car theft,
chases, wanted stars, gear, switching leads).

**Online safety:** invite-only / share-code lobbies, no public lobby list; preset quick-chat only, no
open text or voice with strangers; report, block, kick, mute; generated names only; no personal info
collected or shown; nobody can affect another player's health, stars or cash unless a co-op design is
clearly safe and kid-friendly.

**Legal:** original names, logos, characters, stations only. No Rockstar/GTA names, assets, audio or
text. Licensed or CC0/Creative Commons audio only, with credits in `CREDITS.md`. Keep existing original
names.

**Money:** Rahul is under 18. No real-money purchases, no payment SDKs, no keys. Real-money store is a
disabled stub only. Any paid hosting, Cloudflare account, billing, domain or secret must be owned and
set up by a parent or guardian: list it under "Needs Rahul", don't guess, don't sign up for anything.

**Process:** never merge PRs, never push to `main`, never deploy production (no `vercel`, no
`wrangler deploy`). Don't touch PR #3/#4 branches except reading them. Don't change GitHub, Vercel,
Cloudflare or Claude account/org settings. Do not create accounts. Don't paste secrets anywhere. Keep
all tests green; don't delete tests to make them pass. Use subagents to build, review and pressure-test.

## 9. Needs Rahul / a parent (carry forward into each PR)

1. A parent/guardian-owned Cloudflare account (free plan is enough to start); any paid plan billed to
   the parent.
2. Deploy the server per `docs/ONLINE.md` (`npm run server:install`, `npx wrangler login`, set
   `ALLOWED_ORIGINS` to the live site, `npx wrangler deploy`), add a Cloudflare rate-limiting rule on
   `/lobbies/`, set the signing secret with one Wrangler command after deploy, create the D1 database.
3. Set `VITE_ONLINE_URL` in the Vercel project and redeploy.
4. Review/merge PR #3, #4 and each new phase PR.
5. Optional: delete stale branch `bentonville-landmarks-wip`.

## 10. Where things live on this box

- This handoff: `docs/HANDOFF.md` on `online-backend`, copy at `/workspace/claude-test/HANDOFF.md`.
- Brief: `/workspace/bta6ix/multiplayer-brief.md`. Original Codex handoff brief:
  `/workspace/bta6ix/prompt.md` and `/workspace/bta-handoffs/bta-6ix-claude-handoff.md`.
- Captured state of the personal session: `/workspace/bta6ix/personal-session-state.md`
  (personal session https://claude.ai/code/session_0132pHTEW2ASMaFznUexFdu5, usage resets
  Mon Dec 7 12:10 AM CT; it is set to auto-continue then, so do not rely on it, and keep your work
  pushed so the two sessions never fight over a branch: if you see new commits on `online-backend`
  from elsewhere, `git pull --rebase` before pushing).
- Do not touch Rahul's Mac or anything outside this box.

## 11. Phase 2 progress (as of the WIP commit, Dec 6 ~9:40 PM CT)

The school CLI session (Opus 5.5, high effort) worked ~50 minutes and was stopped cleanly for the
move to the cloud. Everything it wrote is in the WIP commit. At stop time: `npm run typecheck` and
`npm run server:typecheck` pass, `node --test tools/online-*.test.mjs` 31/31 pass, and its last run of
the phase 1 server harness (`npm run verify:online-server`) was **41/41 in 10.0 s** with the new code.
Its baseline before changes was source tests 200/200 and harness 41/41.

**Done (server side, needs review + tests):**
- **Cloudflare D1 profiles:** `server/migrations/0001_profiles.sql`, `server/src/profiles.ts`
  (anonymous profile id, HMAC-signed token `p1.<id>.<tv>.<sig>`, 16-char one-time recovery code
  stored only as an HMAC, create / read / restore / delete, server-measured progress credit, daily
  cleanup of profiles unused for a year via cron `17 9 * * *`). `wrangler.toml` has the `DB` binding
  with a placeholder `database_id` (owner runs `wrangler d1 create bta-6ix-profiles` later).
  `PROFILE_SECRET` is a secret: never in the repo; `server/scripts/dev-vars.mjs` writes a random one
  into git-ignored `server/.dev.vars` for local dev, and `tools/online-server.mjs` generates a random
  one per harness run. Without the secret or DB, profiles are off and lobbies still work.
- **Sharded counts-only stats Durable Object** (`server/src/stats.ts`, `STATS` binding, migration
  tag v2) feeding `/health` and soft caps.
- **Worker (`server/src/index.ts`):** counts-only health, soft caps `MAX_LOBBIES=200` /
  `MAX_ONLINE_PLAYERS=1600` ("server busy"), kill switch `ONLINE_ENABLED`, `PROFILE_LIMIT` per
  address per hour, profile routes, friendly refusal sockets that send an `err` message
  (`rate`, `not-found`, `busy`, `off`) before closing, shared rate-limiter class.
- **Lobby (`server/src/lobby.ts`, `lobbyCore.ts`):** interest management (symmetric near lists with
  hysteresis NEAR_ENTER 300 m / NEAR_EXIT 360 m; far players get 1 update/s; `pace` message tells a
  client to drop to FAR_HZ=2 when nobody is near), profile verification on hello, D1 progress credit,
  coalesced shard reports, one alarm scheduler for hello timeouts / cleanup / refresh, kill switch,
  change tracking so hibernation keeps every touched player record.
- **Protocol bumped to v2** (`src/online/protocol.ts`): `hello.pt` profile token, `welcome.pf`,
  `pace`, error codes `busy`/`off` (close 4011/4012), recovery-code helpers, `ProfileStats`.

**Half-done / not started:**
- **Client side of v2:** `src/online/session.ts` / `connection.ts` / `menu.ts` do not yet handle
  `pace` (send-rate drop), send a profile token, or show the profile panel (create, show recovery
  code once, restore, "delete my online profile"), or the busy/off messages. Unit tests in
  `tools/online-protocol.test.mjs` and `online-client.test.mjs` still use `v: 1` literals; update
  them and add tests for v2, profiles, interest management, caps and kill switch.
- **Load tests:** the 100+ lobbies / 1,000+ simulated players generator is not written yet.
- **docs/HOSTING.md** (full cost model 10/100/1,000/10,000 concurrent players + visitors, Workers Paid
  path, spending cap, kill switch): not written. A fetch of
  https://developers.cloudflare.com/workers/platform/pricing/ was started; redo it and date the prices.
- Update `docs/ONLINE.md`, `FEATURE_CHECKLIST.md`, `CONTENT_AUDIT.md`; run the full suite
  (section 4) including the two-browser `verify:online`; then open the phase 2 PR into `main`
  (stacks on #4, do not merge).

**Last debugging findings:**
- At 20 lobbies x 16 players the harness first **hung after convergence**. Under load, every client
  seemed to miss exactly the last update from every peer; the lobby DO processed ticks s28/s29 for all
  320 players but never saw s30, while small runs (10 lobbies) passed. Fan-out tick delivery was
  confirmed working; the miss was most likely **CPU contention** on the shared box (other agents'
  processes were running; ports 8791/4173 were taken). A rerun converged in 3.3 s.
- The remaining hang was in the rewritten **join rate-limit check** in the harness: refusal sockets
  now send an `err` message (`rate` / `not-found`) instead of only a close code, and the harness was
  updated to read `result.err`. After that the harness passed 41/41.
- An earlier 429 came from a leftover wrangler dev from a previous run holding the port. Use a fresh
  port per run (env overrides, e.g. `ONLINE_PORT=18791`) and make sure the harness kills its server.
  Do not `pkill` with a pattern that matches your own shell.

## 12. Queued next: phase 3 = The Bentonville Detour

Rahul wrote his own campaign for phase 3 (online storylines): **docs/STORY-BENTONVILLE-DETOUR.md**
(verbatim copy of his spec, Dec 6 9:32 PM CT). Follow it closely: leads **Raul and Samantha**
(original characters, a couple), one festival weekend in Bentonville, the missions as he listed them,
lead switching, PG-13-at-most caper tone within the section 8 rules (T for Teen, non-injuring, no
alcohol, original names, no Rockstar/GTA names or assets). Build it on its own branch cut from
`online-backend` after the phase 2 PR is open, with its own PR into `main`. Then phases 4, 5, 6.
