# Replica realism pass 35: performance and verification

Auto Low (`REPLICA_PRESET=auto`, SwiftShader, fresh browsers, CPU 0-4, 70 m route, 48 frames, Main `:4680` vs Pass 35 `:4735`). The shared box was busy: load average at the start of each `fin` pair was 9.5 on average (max 11.7). Numbers are reported strictly as measured; no pairs were discarded other than the harness' own validity check (all 40 `fin` and 16 `ctrl` pairs were valid).

## Geometry budget

| | Pass 35 | Budget |
| --- | --- | --- |
| Stationary triangles | 69,961 | <= 70,000 |
| Walk triangles (40 runs) | 71,417 - 72,655; 0 > 73,000; 0 > 76k | <= 73,000 |
| Drive triangles | 54,799 - 55,278 | <= 55,300 |
| Draws stationary / walk / drive | 86 / 86 / 49 | 86 / 86 / 49 |

The Pass 34 75.5k walk outlier did not recur.

## Timing (ms per frame, means over valid pairs)

| Run | Order | Pairs | Walk mean Main / P35 | Walk p95 Main / P35 | Walk max Main / P35 | Drive mean Main / P35 |
| --- | --- | --- | --- | --- | --- | --- |
| fin | mf | 20 | 46.8 / 45.5 | 157.5 / 155.0 | 253.3 / 245.0 | 40.0 / 39.0 |
| fin | cf | 20 | 46.0 / 45.2 | 153.3 / 152.5 | 268.3 / 250.8 | 40.0 / 40.2 |
| ctrl (Main vs Main) | mf | 8 | 49.3 / 46.3 | 172.9 / 141.7 | 260.4 / 241.7 | 39.9 / 39.8 |
| ctrl (Main vs Main) | cf | 8 | 47.5 / 45.1 | 172.9 / 156.3 | 264.6 / 237.5 | 39.4 / 38.4 |

Pass 35 is at or slightly below Main in walk mean, p95 and longest frame in both orders, but the same-build control shows a slot-to-slot gap of 2-3 ms on the same build, which is larger than the `fin` difference. The honest reading is parity within noise on a loaded box, not a measured speed-up. Raw per-pair results: `docs/evidence/pass35/perf/`. The optional third pool (`fin2`) was started and stopped unfinished, to free the box for the verifiers; it is not reported.

## Verification

Initial sweep (`verify35.sh`, `docs/evidence/pass35/verifier-logs/summary.tsv`): 18 of 20 passed first time. Failures: `parity-b` (stolen car drives, speed 0.0) and `spawn` (unstandable lake save recovery camera clearance), both under heavy load. Isolated reruns: `parity-b` **pass**, `spawn` **pass**. (In Pass 34 the same two flaked the same way; Main also fails `parity-b` under load.)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` / server typecheck | clean / clean |
| `node --test tools/*.test.mjs` | 1336 tests, 1335 pass, 0 fail, 1 skipped |
| `npm run test:online` | pass |
| package, parity A / S, baked-artwork, detour opening / solo, default, interiors, parked-input, water, street-input, realism-play, replica-online, lobby-ui, ambient, coop | pass |
| vehicle theft, 3 consecutive runs | 35/35, 35/35, 35/35 |
| `VERCEL=1 npm run build` | `index-CN0cEiwI.js`, sha256 `26289099f8d779e95b98f57a3b1dc59df9c162bc4fa10c281f92b0863d4167b6` |
| `public/replica` vs `dist/replica` | byte-identical (1197 files) |

Note: the first background perf chain silently skipped theft and the verifier sweep because its log directory did not exist; they were rerun afterwards with `chain35b.sh`, and only the rerun results are reported.
