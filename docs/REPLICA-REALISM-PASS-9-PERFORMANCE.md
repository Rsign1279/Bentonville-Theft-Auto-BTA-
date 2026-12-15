# Pass 9 Auto Low frame times (walk and drive)

Method (same as pass 8): staged replica, Auto Low, Chromium SwiftShader (no GPU), 960x540 viewport, `REPLICA_BENCH_FRAMES=48`, `REPLICA_BENCH_METRES=70`, `tools/bench-replica.mjs`. Baseline is **main bba387a** (preview port 4630); candidate is this branch built with `VERCEL=1 npm run build` and served by `vite preview` (port 4634), i.e. the production-style build. Two pages run in sequence in one browser; "baseline-first" and "candidate-first" alternate the order. "aff" runs were pinned with `taskset -c 0-3`; "plain" runs use the default affinity. Nothing else ran. Times in ms (mean / p95 / max). "walk" = the first 48 frames after the Courier-less spawn settles in the Square (this window still contains tile/atlas streaming); "drive" = 70 m of Courier driving. Raw JSON: `gallery/realism-pass-9/perf/`.

## Investigation of the pass 8 walking regression (27/67 vs 18/33)
* **Round 1** (before the fix, table below): in drive, Main and Pass 9 are equal within noise. In walk, the candidate's *first-page* penalty was larger than Main's: candidate-first affinity walk p95 183 ms vs Main's first-page p95 89 ms (baseline-first), while the *second* page was equal (94 vs 117). Draws (60) and triangles (51,348) were identical, so it was not steady-state rendering.
* **Cause (consistent with the data; not isolated by a one-change A/B):** pass 9's 2x canopy atlas (256 px cells, 2048x1024) is baked on the main thread when the first foliage tile opens: node timing of `replicaTreeAtlas()` + `replicaOpenTreeAtlas()` is **387 + 376 ms vs 132 + 135 ms** for the 128 px atlas, and the upload and mip chain are 4x larger. That lands inside the first walk frames of whichever page loads first. The atlas bake timing was measured in node (`replicaTreeAtlas()` timing script; no browser isolation run). Main shows no page-order effect in these runs (p95 87 vs 83 round 1, 93 vs 93 round 2); the only large order effect was Pass 9's first-page walk in round 1 (163 candidate-first vs 87 baseline-first), which matches an extra startup cost on the first page and was not seen after the fix.
* **Fix:** `replicaTreeAtlas(scale)`: compact Auto Low (`software && !detailed`) and the aerial landscape use the 1x atlas, High/Ultra the 2x atlas (`tools/replica-vegetation.test.mjs` locks both sizes). Facade banding, roof dormers and the extra street fill are High/Ultra only and do not run on Low.
* **Round 2** (after the fix, table below): candidate-first walk p95 94.4 (Pass 9) vs 94.5 (Main), baseline-first 122.3 vs 116.7; means 37.7 vs 44.4 and 43.6 vs 42.0. No consistent difference in either order.

## Pooled means (all runs, both orders)
* Round 2 walk: Main 37.3 / 93.4 / 449.9 · Pass 9 36.2 / 106.7 / 299.9 (n=10 runs each)
* Round 2 drive: Main 45.0 / 118.3 / 366.7 · Pass 9 42.1 / 120.0 / 383.4 (n=10 runs each)
* Round 1 walk: Main 33.4 / 86.7 / 233.4 · Pass 9 37.7 / 125.0 / 433.3 (n=10 runs each)
* Round 1 drive: Main 39.0 / 103.3 / 233.4 · Pass 9 56.1 / 108.3 / 17216.0 (n=10 runs each)

## Round 2 (final head, after the fix)

### walk
| Run | Order | Main mean / p95 / max | Pass 9 mean / p95 / max | frames (Main, P9) | draws (Main, P9) | triangles (Main, P9) |
| --- | --- | ---: | ---: | --- | --- | --- |
| aff-cf-1 | candidate-first | 47.9 / 100.0 / 150.0 | 28.8 / 83.3 / 116.7 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-cf-2 | candidate-first | 49.3 / 116.7 / 150.0 | 40.6 / 116.7 / 166.7 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-cf-3 | candidate-first | 36.1 / 66.7 / 83.3 | 43.7 / 83.3 / 133.3 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-1 | baseline-first | 36.8 / 99.9 / 100.0 | 47.9 / 166.7 / 200.0 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-2 | baseline-first | 43.4 / 150.1 / 233.4 | 43.4 / 100.1 / 216.7 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-3 | baseline-first | 45.8 / 100.1 / 166.6 | 39.6 / 100.0 / 250.0 | 48, 48 | 60, 60 | 51348, 51348 |
| plain-cf-1 | candidate-first | 29.9 / 83.3 / 149.9 | 36.1 / 150.0 / 299.9 | 48, 48 | 61, 60 | 52192, 51348 |
| plain-cf-2 | candidate-first | 35.8 / 100.1 / 449.9 | 22.6 / 50.0 / 150.0 | 48, 48 | 61, 60 | 52192, 51348 |
| plain-mf-1 | baseline-first | 25.7 / 66.6 / 100.0 | 33.3 / 150.0 / 283.3 | 48, 48 | 60, 61 | 51348, 52192 |
| plain-mf-2 | baseline-first | 21.9 / 50.0 / 100.1 | 26.4 / 66.7 / 216.7 | 48, 48 | 60, 61 | 51348, 52192 |

Means per group (mean of mean / mean of p95)
| Group | runs | Main | Pass 9 |
| --- | --- | ---: | ---: |
| aff-cf | 3 | 44.4 / 94.5 | 37.7 / 94.4 |
| aff-mf | 3 | 42.0 / 116.7 | 43.6 / 122.3 |
| plain-cf | 2 | 32.8 / 91.7 | 29.3 / 100.0 |
| plain-mf | 2 | 23.8 / 58.3 | 29.9 / 108.4 |

### drive
| Run | Order | Main mean / p95 / max | Pass 9 mean / p95 / max | frames (Main, P9) | draws (Main, P9) | triangles (Main, P9) |
| --- | --- | ---: | ---: | --- | --- | --- |
| aff-cf-1 | candidate-first | 57.2 / 166.6 / 366.7 | 65.8 / 250.0 / 383.4 | 83, 73 | 55, 53 | 48304, 48596 |
| aff-cf-2 | candidate-first | 53.3 / 133.4 / 183.3 | 54.6 / 150.0 / 216.7 | 85, 83 | 53, 53 | 48401, 48551 |
| aff-cf-3 | candidate-first | 52.5 / 150.1 / 200.0 | 51.9 / 116.7 / 250.0 | 87, 88 | 56, 53 | 48364, 48125 |
| aff-mf-1 | baseline-first | 60.0 / 166.6 / 350.0 | 52.1 / 133.4 / 199.9 | 80, 88 | 56, 53 | 48364, 48563 |
| aff-mf-2 | baseline-first | 61.3 / 166.7 / 216.6 | 50.9 / 150.0 / 266.6 | 71, 88 | 53, 53 | 48572, 48551 |
| aff-mf-3 | baseline-first | 59.7 / 133.3 / 216.7 | 41.8 / 116.7 / 216.7 | 77, 106 | 53, 53 | 48563, 48596 |
| plain-cf-1 | candidate-first | 23.5 / 50.1 / 183.4 | 23.4 / 50.0 / 116.6 | 198, 201 | 53, 53 | 48553, 48563 |
| plain-cf-2 | candidate-first | 30.7 / 83.3 / 150.0 | 26.8 / 83.3 / 216.6 | 151, 180 | 53, 55 | 48551, 48309 |
| plain-mf-1 | baseline-first | 22.8 / 50.1 / 116.6 | 27.4 / 83.3 / 150.0 | 200, 169 | 53, 53 | 48599, 48553 |
| plain-mf-2 | baseline-first | 28.7 / 83.2 / 166.6 | 26.3 / 66.7 / 150.0 | 160, 176 | 53, 53 | 48596, 48573 |

Means per group (mean of mean / mean of p95)
| Group | runs | Main | Pass 9 |
| --- | --- | ---: | ---: |
| aff-cf | 3 | 54.3 / 150.0 | 57.4 / 172.2 |
| aff-mf | 3 | 60.3 / 155.5 | 48.3 / 133.4 |
| plain-cf | 2 | 27.1 / 66.7 | 25.1 / 66.7 |
| plain-mf | 2 | 25.8 / 66.7 | 26.9 / 75.0 |


## Round 1 (before the fix)

### walk
| Run | Order | Main mean / p95 / max | Pass 9 mean / p95 / max | frames (Main, P9) | draws (Main, P9) | triangles (Main, P9) |
| --- | --- | ---: | ---: | --- | --- | --- |
| aff-cf-1 | candidate-first | 44.4 / 116.7 / 233.4 | 50.3 / 233.3 / 399.9 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-cf-2 | candidate-first | 39.6 / 116.7 / 133.4 | 35.1 / 99.9 / 283.4 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-cf-3 | candidate-first | 39.9 / 116.7 / 216.6 | 50.3 / 216.7 / 433.3 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-1 | baseline-first | 46.9 / 116.6 / 183.3 | 43.1 / 99.9 / 116.7 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-2 | baseline-first | 33.0 / 83.3 / 116.7 | 42.7 / 99.9 / 250.1 | 48, 48 | 60, 60 | 51348, 51348 |
| aff-mf-3 | baseline-first | 41.0 / 66.8 / 216.7 | 40.3 / 83.4 / 100.1 | 48, 48 | 60, 60 | 51348, 51348 |
| plain-cf-1 | candidate-first | 19.4 / 33.4 / 50.1 | 22.2 / 50.0 / 83.3 | 48, 48 | 61, 60 | 52192, 51348 |
| plain-cf-2 | candidate-first | 18.1 / 33.3 / 50.0 | 38.5 / 216.6 / 300.1 | 48, 48 | 61, 60 | 52192, 51348 |
| plain-mf-1 | baseline-first | 30.9 / 150.1 / 200.0 | 27.4 / 99.9 / 183.4 | 48, 48 | 60, 61 | 51348, 52192 |
| plain-mf-2 | baseline-first | 21.2 / 33.4 / 116.7 | 26.7 / 50.0 / 216.6 | 48, 48 | 60, 61 | 51348, 52192 |

Means per group (mean of mean / mean of p95)
| Group | runs | Main | Pass 9 |
| --- | --- | ---: | ---: |
| aff-cf | 3 | 41.3 / 116.7 | 45.3 / 183.3 |
| aff-mf | 3 | 40.3 / 88.9 | 42.0 / 94.4 |
| plain-cf | 2 | 18.7 / 33.3 | 30.4 / 133.3 |
| plain-mf | 2 | 26.0 / 91.7 | 27.1 / 75.0 |

### drive
| Run | Order | Main mean / p95 / max | Pass 9 mean / p95 / max | frames (Main, P9) | draws (Main, P9) | triangles (Main, P9) |
| --- | --- | ---: | ---: | --- | --- | --- |
| aff-cf-1 | candidate-first | 50.6 / 116.7 / 166.7 | 53.4 / 133.2 / 233.2 | 90, 88 | 53, 55 | 48595, 48226 |
| aff-cf-2 | candidate-first | 42.6 / 133.3 / 183.3 | 47.3 / 116.6 / 133.4 | 103, 98 | 53, 53 | 48563, 48553 |
| aff-cf-3 | candidate-first | 49.6 / 150.1 / 233.4 | 51.5 / 133.4 / 250.0 | 92, 88 | 53, 53 | 48572, 48573 |
| aff-mf-1 | baseline-first | 49.8 / 116.7 / 166.6 | 44.7 / 116.7 / 266.7 | 92, 100 | 53, 53 | 48563, 48551 |
| aff-mf-2 | baseline-first | 47.9 / 116.6 / 166.7 | 52.9 / 150.0 / 183.3 | 97, 87 | 53, 53 | 48404, 48410 |
| aff-mf-3 | baseline-first | 50.7 / 133.3 / 183.3 | 50.8 / 116.7 / 216.7 | 89, 86 | 53, 53 | 48551, 48596 |
| plain-cf-1 | candidate-first | 25.2 / 66.7 / 116.7 | 188.2 / 150.0 / 17216.0 | 187, 114 | 53, 53 | 48572, 48596 |
| plain-cf-2 | candidate-first | 21.4 / 50.0 / 83.4 | 22.9 / 50.0 / 133.4 | 217, 207 | 53, 53 | 48551, 48402 |
| plain-mf-1 | baseline-first | 27.2 / 83.3 / 116.6 | 27.9 / 66.7 / 133.2 | 169, 167 | 53, 53 | 48551, 48568 |
| plain-mf-2 | baseline-first | 25.1 / 66.6 / 150.1 | 21.4 / 50.1 / 100.0 | 185, 216 | 53, 53 | 48596, 48573 |

Means per group (mean of mean / mean of p95)
| Group | runs | Main | Pass 9 |
| --- | --- | ---: | ---: |
| aff-cf | 3 | 47.6 / 133.4 | 50.7 / 127.7 |
| aff-mf | 3 | 49.5 / 122.2 | 49.4 / 127.8 |
| plain-cf | 2 | 23.3 / 58.4 | 105.5 / 100.0 |
| plain-mf | 2 | 26.2 / 74.9 | 24.7 / 58.4 |


## Reading the numbers honestly
* The shared SwiftShader box has up to 50 ms p95 spread between two pages of the same build; individual p95 pairs flip sign. The 4 plain and 6 affinity pairs per round, alternating order, are the evidence, not any single row.
* Draw and triangle counts match Main (53 draws / ~48.5k triangles driving; 60 / 51,348 walking); the occasional 55-56 draw row appears for both builds (Main too) and is tile-stream timing.
* Raw frame-time max values include single hitches (round 1 plain-cf-1 candidate drive had one 17 s stall in a 114-frame window that did not repeat in 9 further runs).
* Final branch is no worse than Main within measurement noise on Auto Low walk and drive on means (walk 36.2 vs 37.3 ms, drive 42.1 vs 45.0 ms). Walk p95 pooled is higher for Pass 9 (106.7 vs 93.4 ms, about +14%) with baseline-first the main contributor (116.7 vs 93.3), while candidate-first is near equal (96.7 vs 93.4); single p95 values on this box swing +-50 ms. Not claimed: a clean p95 win. Parked-car bumper/tailgate boxes, the larger compact roof-structure budget and the 1x atlas's slightly changed leaf grain are not gated off Low and were not separately measured; triangle counts stayed equal to Main in every pair.
* A later review found that the tree atlas did not follow runtime detail-tier changes; the foliage now swaps its base atlas (1x compact / 2x detailed) in `setDetailedSoftware`, locked by `tools/replica-vegetation.test.mjs`. That swap was made after the measured runs; it only affects Low to detailed transitions.

## Follow-up: walk p95 gap investigation and confidence intervals (round 3)
The pooled round 2 walk p95 was 106.7 (Pass 9) vs 93.4 ms (Main). One focused attempt to find extra first-walk-frame work on the candidate:
* `tools/probe-walk-startup.mjs` hooks WebGL (compile/link/texImage/texSubImage/bufferData/texStorage) and long tasks through load and the 48-frame walk window, on both builds (2 runs each). Shader compiles (56), links (28), `texImage2D` (7 calls), `texStorage2D` (28), `texSubImage2D` (28) and `bufferData` (342) are **identical** between Main and the candidate; time in those calls is a few ms for both. Long-task counts in the walk window are similar (Main 7-19, candidate 13-16) and vary more between two runs of the same build than between builds.
* The only startup bake that differs is the tree atlas; at the Low scale (1x) its node-timed cost is 146 + 158 ms vs Main 134 + 153 ms (3 runs each, within ~5%). The replica-default world check is identical code in both builds (main bba387a already has it). Facade banding, dormers/ridge caps, extra street fill, hero details and the 2x atlas do not run on Auto Low.
* Conclusion: no extra work was found on the candidate's first walk frames, so no code was changed. The earlier p95 gap is not attributable to any identifiable per-build cost.

Re-measurement: 7 baseline-first and 7 candidate-first runs (affinity-pinned `taskset -c 0-3`, same method, 48 frames, 70 m), 14 runs per build. Differences are Pass 9 minus Main on per-run values; Welch t (95%) and a seeded bootstrap of the mean difference (20,000 resamples). Raw JSON: `gallery/realism-pass-9/perf/p9perf3-*.json`.

| phase | subset | metric | n runs | Main mean (sd) | Pass 9 mean (sd) | diff (P9 - Main) | Welch 95% CI | bootstrap 95% CI |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| walk | all runs | p95 | 14 | 121.4 (sd 42.5) | 120.2 (sd 35.9) | -1.2 | [-31.8, 29.4] | [-31.0, 25.0] |
| walk | all runs | mean | 14 | 46.7 (sd 12.1) | 42.6 (sd 8.7) | -4.2 | [-12.4, 4.0] | [-12.2, 2.7] |
| walk | all runs | p95 paired (same run) | 14 | - | - | -1.2 | [-28.1, 25.6] | - |
| walk | baseline-first | p95 | 7 | 109.5 (sd 21.2) | 114.3 (sd 41.3) | +4.7 | [-35.7, 45.2] | [-26.2, 38.0] |
| walk | baseline-first | mean | 7 | 43.4 (sd 5.0) | 41.4 (sd 10.4) | -2.0 | [-12.1, 8.0] | [-9.9, 5.9] |
| walk | baseline-first | p95 paired (same run) | 7 | - | - | +4.7 | [-24.4, 33.9] | - |
| walk | candidate-first | p95 | 7 | 133.3 (sd 56.1) | 126.2 (sd 31.7) | -7.1 | [-61.4, 47.1] | [-54.8, 33.3] |
| walk | candidate-first | mean | 7 | 50.0 (sd 16.3) | 43.7 (sd 7.3) | -6.3 | [-21.9, 9.3] | [-19.7, 4.5] |
| walk | candidate-first | p95 paired (same run) | 7 | - | - | -7.1 | [-63.3, 49.0] | - |
| drive | all runs | p95 | 14 | 127.4 (sd 18.0) | 127.4 (sd 25.0) | +0.0 | [-17.0, 17.0] | [-15.4, 15.5] |
| drive | all runs | mean | 14 | 48.1 (sd 5.2) | 51.5 (sd 7.1) | +3.5 | [-1.4, 8.3] | [-0.9, 7.9] |
| drive | all runs | p95 paired (same run) | 14 | - | - | +0.0 | [-18.7, 18.8] | - |
| drive | baseline-first | p95 | 7 | 123.8 (sd 16.3) | 114.3 (sd 15.0) | -9.5 | [-27.7, 8.7] | [-23.8, 4.8] |
| drive | baseline-first | mean | 7 | 46.3 (sd 2.7) | 48.2 (sd 5.4) | +1.9 | [-3.4, 7.2] | [-2.1, 6.3] |
| drive | baseline-first | p95 paired (same run) | 7 | - | - | -9.5 | [-31.0, 12.0] | - |
| drive | candidate-first | p95 | 7 | 131.0 (sd 20.3) | 140.5 (sd 27.0) | +9.5 | [-18.2, 37.3] | [-12.0, 33.3] |
| drive | candidate-first | mean | 7 | 49.8 (sd 6.7) | 54.8 (sd 7.4) | +5.0 | [-3.2, 13.3] | [-1.7, 11.9] |
| drive | candidate-first | p95 paired (same run) | 7 | - | - | +9.5 | [-27.0, 46.1] | - |


Reading: every 95% interval includes 0. Walk p95 difference is -1.2 ms (CI -31.8 to +29.4 Welch, -31.0 to +25.0 bootstrap); walk mean is -4.2 ms (CI -12.4 to +4.0). Drive mean is +3.5 ms (CI -1.4 to +8.3) and drive p95 is 0.0 (CI -17.0 to +17.0). The per-run p95 standard deviation is 36-42 ms on this box, so a 13 ms effect cannot be resolved with 14 runs; the data are consistent with no difference, and also with differences of up to about +/-30 ms p95. The round 2 +13 ms walk p95 gap is therefore not reproduced (here -1.2 ms) and is not distinguishable from noise.
