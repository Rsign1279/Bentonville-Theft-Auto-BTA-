# Browser verifier results (pass 8 branch, SwiftShader)

Run on 2026-12-14 against the candidate build with Chromium SwiftShader (no GPU). Nothing was deployed; the online server ran as a local `wrangler dev` with a local D1 and no real secrets (started by `verify-online.mjs` itself).

| Verifier | Command | Result |
| --- | --- | --- |
| Online (two browsers, local server) | `npm run verify:online` (`VERIFY_RENDERER=swiftshader`) | 70 checks pass (after the ambient-world slice): profiles, host/join by code, avatars, quick chat, mute, report, relay co-op, shared ambient snapshots reach the guest, kick, lock, profile delete |
| Replica online | `VERIFY_URL=<preview> node tools/verify-replica-online.mjs` | 8 checks pass |
| Detour opening | `VERIFY_URL=<preview> node tools/verify-detour-opening.mjs` | 16 checks pass |
| Detour campaign | `VERIFY_URL=<preview> node tools/verify-detour.mjs` | 18 checks pass |
| Replica detour anchors | `node tools/verify-replica-detour.mjs` | passes (55 grounded anchors, 9 main missions) |

## Fixes the verifiers needed
- The front-page menu rows expose an accessible name with a decorative arrow ("Start new game →"), so the two Detour verifiers' exact button match never found any menu button and timed out. They now match the exact text with an optional arrow.
- `verify-online.mjs` waited 90 s for a profile button on a loaded box and flaked once; `newWalletProfile` now waits 60 s and, on failure, prints the page text and saves a screenshot.
- `verify-detour-opening.mjs` prints the menu text when the first menu button is missing.
- Later runs of `verify-online.mjs` failed at the guest's join step. Cause: the guest's earlier solo play could leave a one-star pursuit in its save, and the game then refuses to open a lobby ("Clear the active solo pursuit before entering a lobby"). The test now clears the guest's solo save (from a non-game page, because the game rewrites its save on unload) before joining. `newWalletProfile` also prints the saves when it fails.
- New checks: the guest receives host ambient snapshots; the host never applies its own.
- `npm run verify:online-server` passes (53 checks, 20 lobbies × 16 players). Its default port 8791 was held by an unrelated process on this box, so it ran with `ONLINE_PORT=8795`.

## Replica-as-world pass (2026-12-15, SwiftShader, local `vite preview`, no deploys)
| Verifier | Result |
| --- | --- |
| `tools/verify-replica-default.mjs` | 4 checks: bare URL streams the replica; `?map=original` forces the original; `?map=replica` forces the replica; a missing/invalid manifest falls back to the original |
| `verify-replica-online` | 8 pass |
| `verify-detour` / `verify-detour-opening` | 17 / 15 pass (opening verifier now simulates the public build by serving an empty manifest, so the bare address plays the original map) |
| `verify-replica-street-input`, `-parked-input`, `-water`, `-interiors` | pass (shots in /workspace/bta-pass8-work/replica-world-shots, outside the repo) |
| `npm run verify:online` / `verify:online-server` | 69 / 53 pass |

## Replica two-browser verifiers (ambient world and co-op Detour)
Both scripts open a real two-browser replica lobby through `tools/replica-online-harness.mjs`: a local `wrangler dev` of `server/` only (via `tools/online-server.mjs`: throwaway local state, random local-only `PROFILE_SECRET`, no deploy, no real secrets), a local vite dev server for this checkout with `VITE_ONLINE_URL` pointing at it, and two isolated Chromium contexts using SwiftShader (`tools/browser.mjs`), both loading `/?map=replica&verify`. The host creates an invite-only lobby, the guest joins by share code, both stream the verified replica. Requires `public/replica/v1` staged (the harness exits with a clear error otherwise) and `npm ci --prefix server`. No npm script: run them directly.

| Verifier | Command | Result (2026-12-15) |
| --- | --- | --- |
| Ambient world on the replica | `node tools/verify-replica-ambient.mjs` | 14 checks pass: lobby and release identity, host sends and guest applies (host applies 0), 9 traffic and 8 pedestrian puppets matching the host snapshot ids and counts, guest own ambient suppressed, puppet positions within 12 m of host entities, 2 police puppets from a host 2-star wanted level and removed on clear, puppets follow the host after a far teleport, lobby close clears puppets, no page errors |
| Co-op Detour on the replica | `node tools/verify-replica-coop.mjs` | 10 checks pass: crew menu, Raul and Samantha seats, same replica release, replica-anchored objective, host and guest objectives through the real controls and online transport, Market Morning result recorded and seen by the guest, no page errors |

Ports default to 8795 (server, set `ONLINE_PORT`) and 4661 (vite, set `ONLINE_WEB_PORT`; the server default 8791 is often taken). Expect 3 to 8 minutes each under SwiftShader; timeouts are generous. Each run starts and stops only its own processes. Only the dev-only `?verify` hooks (`__online`, `__game`, `__detour`) are used; the one source change was exposing the host's last sent snapshot and the guest puppet positions in `__online.state().ambient`.

## Production-style build (VERCEL=1 dist)
Run 2026-12-15 against a `VERCEL=1` build (verified replica staged, so a bare URL plays the replica) served by `vite preview`, `VERIFY_URL=http://127.0.0.1:4634 VERIFY_RENDERER=swiftshader`, one verifier at a time. Nothing deployed; the online server is always a local `wrangler dev`. Scripts that end in a single combined assertion (no per-check lines) are listed as "1 script, exit 0".

| Verifier | Command | Checks | Result |
| --- | --- | --- | --- |
| Default world | `node tools/verify-replica-default.mjs` | 4 | pass: bare URL = replica, `?map=original` = original, `?map=replica` = replica, broken manifest (404) falls back to the original |
| Replica online | `node tools/verify-replica-online.mjs` | 8 | pass |
| Replica Detour anchors | `node tools/verify-replica-detour.mjs` | 1 script (55 anchors, 9 missions, 4 closure edges) | pass |
| Parked vehicles | `node tools/verify-replica-parked.mjs` | 1 (233 vehicles) | pass |
| Parked input | `node tools/verify-replica-parked-input.mjs` | 1 script | pass |
| Street input | `node tools/verify-replica-street-input.mjs` | 1 script | pass |
| Street jobs | `node tools/verify-replica-street-jobs.mjs` | 1 (9 jobs, 22 checkpoints) | pass |
| Portals | `node tools/verify-replica-portals.mjs` | 1 script (19,367 entrances) | pass |
| Interiors | `node tools/verify-replica-interiors.mjs` | 1 script (2 high schools + pool) | pass |
| Water | `node tools/verify-replica-water.mjs` | 1 script | pass |
| Realism play | `node tools/verify-replica-realism-play.mjs` | 1 script (street + flight) | pass |
| Detour opening | `node tools/verify-detour-opening.mjs` | 15 | pass |
| Detour campaign | `node tools/verify-detour.mjs` | 17 | pass |
| Mission starts | `node --test tools/replica-mission-starts.test.mjs` | 10 tests | pass |
| Package | `node tools/verify-replica-package.mjs` | 1 (155 tiles, 19,367 doors) | pass |
| Ambient (two browsers) | `ONLINE_WEB_URL=http://127.0.0.1:4661 ONLINE_PORT=8795 node tools/verify-replica-ambient.mjs` | 14 | pass |
| Co-op Detour (two browsers) | same env, `node tools/verify-replica-coop.mjs` | 10 | pass |
| Online | `VERCEL=1 ONLINE_PORT=8795 npm run verify:online` | 69 | pass |
| Online server | `ONLINE_PORT=8795 npm run verify:online-server` | 53 | pass |

### Using an existing preview for the two-browser replica verifiers
`tools/replica-online-harness.mjs` honours `ONLINE_WEB_URL`: it then skips its own vite dev server and opens that origin. The online address is compiled in, so that build must have been made with `VITE_ONLINE_URL=http://127.0.0.1:<ONLINE_PORT>` (the shared `dist/` has none, so Play online reads "not set up"). Used here: `VERCEL=1 VITE_ONLINE_URL=http://127.0.0.1:8795 vite build --outDir <elsewhere>/dist`, then `vite preview --outDir <elsewhere>/dist --port 4661`. `?verify` hooks work in production builds.

### Expectation changes for the replica-by-default build
- `verify-detour-opening.mjs` no longer serves an empty manifest: the bare address plays the replica. Its journal reader finds the replica save key (`ozark-after-hours.slot.1.replica.<release>`), and the unskipped-intro case that restores a legacy shop-exit save now loads `/?map=original`.
- `verify-online.mjs` uses `?map=original&verify` (host and guest), because its crew, avatar and Lantern Relay steps are original-map flows; on the replica the crew-menu step timed out. The replica lobby is covered by `verify-replica-online`, `-ambient` and `-coop`.
- `verify-replica-default.mjs` already expected these behaviours and needed no change.
