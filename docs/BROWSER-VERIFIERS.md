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
