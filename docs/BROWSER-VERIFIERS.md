# Browser verifier results (pass 8 branch, SwiftShader)

Run on 2026-12-14 against the candidate build with Chromium SwiftShader (no GPU). Nothing was deployed; the online server ran as a local `wrangler dev` with a local D1 and no real secrets (started by `verify-online.mjs` itself).

| Verifier | Command | Result |
| --- | --- | --- |
| Online (two browsers, local server) | `npm run verify:online` (`VERIFY_RENDERER=swiftshader`) | 67 checks pass: profiles, host/join by code, avatars, quick chat, mute, report, relay co-op, kick, lock, profile delete |
| Replica online | `VERIFY_URL=<preview> node tools/verify-replica-online.mjs` | 8 checks pass |
| Detour opening | `VERIFY_URL=<preview> node tools/verify-detour-opening.mjs` | 16 checks pass |
| Detour campaign | `VERIFY_URL=<preview> node tools/verify-detour.mjs` | 18 checks pass |
| Replica detour anchors | `node tools/verify-replica-detour.mjs` | passes (55 grounded anchors, 9 main missions) |

## Fixes the verifiers needed
- The front-page menu rows expose an accessible name with a decorative arrow ("Start new game →"), so the two Detour verifiers' exact button match never found any menu button and timed out. They now match the exact text with an optional arrow.
- `verify-online.mjs` waited 90 s for a profile button on a loaded box and flaked once; `newWalletProfile` now waits 60 s and, on failure, prints the page text and saves a screenshot.
- `verify-detour-opening.mjs` prints the menu text when the first menu button is missing.
