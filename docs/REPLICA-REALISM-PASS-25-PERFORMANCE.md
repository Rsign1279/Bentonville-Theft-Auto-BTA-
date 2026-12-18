# Replica realism pass 25 performance

Main is pinned to `76286da`; the candidate is Pass 25 (`de3e6a7` runtime, the Vercel-style `VERCEL=1 vite build`). Chromium ANGLE Vulkan SwiftShader, no hardware GPU, CPU affinity 0–4 (`taskset -c 0-4`) for both builds, Auto resolves to Low. Every pair uses fresh browser processes (`REPLICA_BENCH_BROWSER=fresh`), 70 m keyboard walks along the sidewalk with qualification, 48 frames per sample, and alternates launch order: Main first (`mf`) and candidate first (`cf`). The raw artifacts are `artifacts/p25perf/{fin,ctrl}/<order>-<n>/results.json`; the harness is `/workspace/bta-pass8-work/perf25.sh` (a copy of Pass 24's `perf24.sh`) and the tables are produced by `p24sum.mjs` / `p24doc.mjs`. The shared box was busy throughout (a long-running `python3` process, other sessions): the load average at the start of the 56 runs was 12.1 on average and at most 16.0, recorded per run in `p25perf-<tag>-<order>-<n>.load`.

## Result

Twenty valid pairs per launch order, pooled, mean / nearest-rank p95 / longest frame (ms), Main → Pass 25:

| Order | Scenario | Valid pairs | Main → Pass 25 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- |
| Main first | stationary | 20 | 46.9 / 150.0 / 467 → 41.7 / 116.7 / 467 | pass | pass (equal) |
| Main first | keyboard walk | 20 | 53.8 / 150.1 / 433 → 50.1 / 150.1 / 500 | pass | **MISS** |
| Main first | driving | 20 | 39.6 / 100.1 / 367 → 38.4 / 100.1 / 267 | pass | pass |
| Pass 25 first | stationary | 20 | 44.3 / 133.4 / 417 → 42.6 / 116.7 / 400 | pass | pass |
| Pass 25 first | keyboard walk | 20 | 51.4 / 133.4 / 467 → 50.4 / 133.3 / 600 | pass | **MISS** |
| Pass 25 first | driving | 20 | 39.1 / 100.1 / 283 → 38.3 / 100.0 / 250 | pass | pass |

Gate 2 (mean and p95 no worse in both orders): **all six cells held** as pooled. Gate 3 (longest frame not worse): **missed for the keyboard walk in both orders** (433 → 500 ms and 467 → 600 ms). The pooled longest frame is the single worst of 960 frames and is the least stable statistic. The per-pair medians of the walk's longest frame were 317 → 367 ms (Main first) and 350 → 350 ms (Pass 25 first), and the same-build control below produced 433 → 583 ms with identical builds. The miss is reported as measured; I did not find a mechanism for it.

## Same-build control (Main against Main)

Eight pairs per order, both slots serving the Main build (`76286da`), same harness and affinity. It shows how much the two launch slots differ without any code change.

| Order | Scenario | Main (slot 1) → Main (slot 2) (mean / p95 / longest) |
| --- | --- | --- |
| Main first | stationary | 44.4 / 133.4 / 533 → 42.9 / 100.0 / 567 |
| Main first | keyboard walk | 52.3 / 133.4 / 433 → 52.6 / 166.7 / 583 |
| Main first | driving | 37.9 / 100.0 / 183 → 38.4 / 116.6 / 250 |
| Slot 2 first | stationary | 52.2 / 166.7 / 617 → 46.1 / 133.3 / 483 |
| Slot 2 first | keyboard walk | 53.5 / 166.7 / 550 → 52.5 / 166.6 / 467 |
| Slot 2 first | driving | 39.9 / 116.6 / 350 → 38.3 / 116.6 / 283 |

Identical code moved mean by up to 6.8 ms, p95 by up to 33 ms and the longest frame by up to 150 ms, and it failed the strict comparison in all three Main-first cells (longest frame in each, and mean and p95 as well for the walk and the drive). That is the noise floor the Pass 25 numbers above should be read against.

## Auto Low draws and triangles

Same counts across all 40 candidate pairs (`artifacts/p25perf/fin`):

| Route | Draws Main → Pass 25 | Triangles Main → Pass 25 | Pass 24 reference |
| --- | --- | --- | --- |
| Stationary at the Square spawn | 86 → 86 | 91,047 → 67,899 (constant) | 86 / 67,899 |
| Keyboard walk | 86 → 86 | 80,059–82,037 → 73,596–75,017 | 86 / 73,824 (Pass 24's own 40 runs ranged 73,493–77,576) |
| Driving | 49 → 49 | 58,697–58,883 → 55,038–55,278 | 49 / 55,277 |

The stationary and driving counts are at or below Pass 24. The walk varies run to run with the pedestrians and traffic drawn in the walked tiles; Pass 25's range is inside Pass 24's and about 7,000 below Main's minimum. Pass 25 adds no draw call and no runtime object: its changes are texels baked into existing atlases, new colours in the existing walker palette, and the rebuilt `-1_-1` architecture tile (near 1,472,284 → 1,609,176 bytes, far 377,976 → 415,124 bytes), which is outside the stationary and driving resident set.

## Diagnosis: where the Auto Low frame goes

I profiled the Auto Low Square spawn in a fresh Chromium (stationary, 10 s, CDP profiler, Pass 25 build): 78.7 ms per frame on that busy box; **JavaScript was about 12% of the main thread, native `(program)` 57% and idle 29%**, with garbage collection at 1.1% and no single script function above 0.7%. I then wrapped every `drawElements`/`drawArrays` call with a `gl.finish()` to time the submitted draws: **the 82 draws per frame took 3.1 ms in total** (the most expensive shader group 0.48 ms, 4.8 draws), so fill rate, overdraw, alpha-tested foliage and shader cost are not where the frame goes at the 0.4 resolution scale Auto Low already uses. The remaining time is Chromium's SwiftShader swap and presentation, which is the same conclusion Passes 19–23 reached from renderer traces (the swap occupied hundreds of ms with about 1 ms of thread CPU) and why the same-build control moves p95 by a whole 16.7 ms bucket.

I therefore found no content-side Auto Low saving that is both real and visually free, and I did not ship a speculative one. The measured Pass 25 advantage comes from the triangle reduction that began in earlier passes (about 23,000 fewer triangles at the spawn than Main) and is largest in the stationary case (5.2 ms mean Main first, 1.7 ms candidate first). Scripts: `/workspace/bta-pass8-work/p25/prof.mjs` (CPU profile) and `/workspace/bta-pass8-work/p25/gltime.mjs` (per-program draw timing).

## Per-pair data (tag `fin`)


**Main first** — mean / nearest-rank p95 (ms), Main → Pass 25; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (5.83) | 47.9 / 166.7 → 45.8 / 100.1 | 49.8 / 116.7 → 59.2 / 166.7 | 38.0 / 100.0 → 38.7 / 116.6 | 417→117 / 167→267 / 117→150 |
| 2 (8.52) | 52.1 / 233.3 → 35.1 / 116.6 | 59.9 / 166.7 → 47.5 / 149.9 | 41.7 / 116.6 → 37.6 / 100.1 | 350→117 / 183→500 / 133→150 |
| 3 (10.60) | 41.7 / 150.0 → 37.8 / 83.4 | 48.0 / 166.6 → 50.5 / 166.7 | 39.1 / 100.0 → 43.6 / 100.0 | 183→117 / 383→417 / 167→150 |
| 4 (12.54) | 43.4 / 99.9 → 33.7 / 100.0 | 54.9 / 249.9 → 50.7 / 166.7 | 41.7 / 100.1 → 37.4 / 100.1 | 283→183 / 317→400 / 150→150 |
| 5 (11.58) | 45.5 / 199.9 → 43.4 / 150.0 | 55.6 / 150.1 → 46.8 / 100.0 | 39.6 / 116.6 → 39.8 / 116.7 | 333→233 / 283→383 / 367→233 |
| 6 (12.63) | 55.2 / 166.7 → 46.9 / 183.3 | 59.1 / 166.8 → 50.2 / 133.3 | 38.1 / 133.3 → 36.2 / 116.7 | 350→200 / 383→367 / 200→167 |
| 7 (13.16) | 49.3 / 133.3 → 31.2 / 83.3 | 47.0 / 116.6 → 54.8 / 150.0 | 43.8 / 116.7 → 36.0 / 116.6 | 167→133 / 133→450 / 200→183 |
| 8 (11.49) | 45.5 / 150.0 → 49.6 / 133.4 | 50.0 / 133.3 → 47.9 / 133.3 | 39.8 / 100.0 → 38.8 / 100.0 | 200→400 / 233→317 / 150→150 |
| 9 (11.76) | 33.3 / 83.3 → 53.5 / 216.6 | 51.2 / 116.7 → 48.8 / 133.3 | 39.9 / 100.0 → 36.3 / 99.9 | 167→367 / 433→250 / 150→167 |
| 10 (12.61) | 40.6 / 100.0 → 38.9 / 133.3 | 52.1 / 100.1 → 47.9 / 200.0 | 38.0 / 100.0 → 38.3 / 116.6 | 133→167 / 283→333 / 133→267 |
| 11 (?) | 61.5 / 216.7 → 40.3 / 100.0 | 64.8 / 233.4 → 49.8 / 200.0 | 38.8 / 100.0 → 41.3 / 116.6 | 333→250 / 350→433 / 167→167 |
| 12 (?) | 52.1 / 216.7 → 53.5 / 166.7 | 49.5 / 116.6 → 48.0 / 166.7 | 37.5 / 100.1 → 36.2 / 100.1 | 383→333 / 333→267 / 250→167 |
| 13 (?) | 55.9 / 183.3 → 47.9 / 149.9 | 65.1 / 166.6 → 51.0 / 166.6 | 40.8 / 116.7 → 35.3 / 83.4 | 450→400 / 200→400 / 183→133 |
| 14 (?) | 31.9 / 100.0 → 37.5 / 83.4 | 50.7 / 183.4 → 53.8 / 133.4 | 38.9 / 100.0 → 38.7 / 100.1 | 100→133 / 400→233 / 117→133 |
| 15 (?) | 49.0 / 183.3 → 36.5 / 116.6 | 52.4 / 133.3 → 49.8 / 150.0 | 39.2 / 116.6 → 38.5 / 100.0 | 233→150 / 333→283 / 150→150 |
| 16 (?) | 56.9 / 233.3 → 39.6 / 199.9 | 58.6 / 166.8 → 47.4 / 183.3 | 38.9 / 133.3 → 38.8 / 116.7 | 450→467 / 350→233 / 233→217 |
| 17 (?) | 42.4 / 100.0 → 42.7 / 100.0 | 48.3 / 116.6 → 50.7 / 300.0 | 40.2 / 116.7 → 41.2 / 116.7 | 217→267 / 200→383 / 217→183 |
| 18 (?) | 48.3 / 133.3 → 41.7 / 100.1 | 52.0 / 100.0 → 49.8 / 216.6 | 38.7 / 116.6 → 38.7 / 116.7 | 133→150 / 267→367 / 150→150 |
| 19 (?) | 53.5 / 283.3 → 35.4 / 83.3 | 64.0 / 266.6 → 54.1 / 150.0 | 40.6 / 133.4 → 38.4 / 99.9 | 467→183 / 317→350 / 167→117 |
| 20 (?) | 31.3 / 83.3 → 43.4 / 100.0 | 51.7 / 133.3 → 47.0 / 116.7 | 39.8 / 116.6 → 39.0 / 100.0 | 117→150 / 350→250 / 133→233 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 20/20 | 46.9 / 150.0 → 41.7 / 116.7 | 46.9 / 150.0 → 41.7 / 116.7 | 467 → 467 | -5.21 / -33.4 | mean+p95 pass; longest pass |
| walk | 20/20 | 53.8 / 150.1 → 50.1 / 150.1 | 53.8 / 150.1 → 50.1 / 150.1 | 433 → 500 | -3.45 / 0.1 | mean+p95 pass; longest MISS |
| drive | 20/20 | 39.6 / 100.1 → 38.4 / 100.1 | 39.6 / 100.1 → 38.4 / 100.1 | 367 → 267 | -0.72 / -0.0 | mean+p95 pass; longest pass |

**Pass 25 first** — mean / nearest-rank p95 (ms), Main → Pass 25; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (13.70) | 51.7 / 166.7 → 38.9 / 99.9 | 53.2 / 150.0 → 48.1 / 149.9 | 37.4 / 100.1 → 34.0 / 83.3 | 250→150 / 334→367 / 150→150 |
| 2 (12.59) | 54.5 / 283.4 → 46.5 / 116.7 | 56.4 / 116.7 → 50.0 / 216.6 | 37.1 / 99.9 → 40.6 / 133.3 | 367→117 / 350→467 / 150→183 |
| 3 (11.65) | 50.3 / 133.3 → 34.7 / 83.4 | 50.7 / 166.5 → 57.3 / 116.7 | 41.6 / 116.6 → 41.5 / 116.7 | 417→100 / 250→167 / 167→150 |
| 4 (11.96) | 37.8 / 116.6 → 37.8 / 100.0 | 61.7 / 200.0 → 53.9 / 133.3 | 38.3 / 100.0 → 38.9 / 100.0 | 167→117 / 333→233 / 283→117 |
| 5 (11.31) | 31.6 / 83.4 → 38.9 / 83.4 | 52.1 / 133.3 → 53.5 / 133.3 | 39.7 / 116.7 → 35.2 / 99.9 | 167→133 / 217→350 / 183→200 |
| 6 (11.88) | 32.6 / 100.1 → 53.5 / 199.9 | 49.7 / 116.6 → 47.2 / 116.7 | 37.7 / 100.0 → 36.3 / 116.6 | 183→383 / 133→600 / 133→250 |
| 7 (11.72) | 31.2 / 83.3 → 38.2 / 83.4 | 45.5 / 166.7 → 50.2 / 133.3 | 39.2 / 116.6 → 40.1 / 116.6 | 167→133 / 400→367 / 183→150 |
| 8 (11.67) | 50.7 / 183.4 → 42.0 / 116.8 | 48.6 / 100.1 → 50.7 / 116.7 | 37.1 / 100.1 → 40.3 / 100.0 | 250→317 / 183→400 / 167→183 |
| 9 (13.00) | 43.7 / 183.3 → 42.4 / 133.3 | 49.3 / 116.7 → 49.1 / 183.3 | 39.8 / 100.0 → 40.0 / 100.1 | 217→350 / 367→233 / 200→217 |
| 10 (12.99) | 51.7 / 233.3 → 33.7 / 83.3 | 47.3 / 150.0 → 42.4 / 83.3 | 39.7 / 116.6 → 35.5 / 83.4 | 383→83 / 183→400 / 200→133 |
| 11 (?) | 37.8 / 116.6 → 37.2 / 83.3 | 49.5 / 116.6 → 46.8 / 150.0 | 37.3 / 100.0 → 40.1 / 100.1 | 167→100 / 417→367 / 150→167 |
| 12 (?) | 37.8 / 133.3 → 35.4 / 66.7 | 53.5 / 133.4 → 51.9 / 133.3 | 39.6 / 116.7 → 36.8 / 83.4 | 150→83 / 417→367 / 183→150 |
| 13 (?) | 41.7 / 100.0 → 59.0 / 250.0 | 51.0 / 216.6 → 53.8 / 133.3 | 37.8 / 116.8 → 38.0 / 100.1 | 133→400 / 367→300 / 183→167 |
| 14 (?) | 51.0 / 116.7 → 41.7 / 116.7 | 51.0 / 116.7 → 43.4 / 83.4 | 40.6 / 116.8 → 34.0 / 83.3 | 250→133 / 267→133 / 217→233 |
| 15 (?) | 54.5 / 249.9 → 35.1 / 100.0 | 49.8 / 150.1 → 48.1 / 116.7 | 40.3 / 100.0 → 38.3 / 99.9 | 383→133 / 467→150 / 150→133 |
| 16 (?) | 45.5 / 166.7 → 58.7 / 200.0 | 50.2 / 100.1 → 49.5 / 149.9 | 40.1 / 100.1 → 41.0 / 100.0 | 400→350 / 317→250 / 150→150 |
| 17 (?) | 39.2 / 166.6 → 35.8 / 83.4 | 50.0 / 133.4 → 51.7 / 133.3 | 38.2 / 116.6 → 40.1 / 116.6 | 200→133 / 467→300 / 150→133 |
| 18 (?) | 53.1 / 300.0 → 50.3 / 266.6 | 61.6 / 150.0 → 58.7 / 166.6 | 45.9 / 100.1 → 41.0 / 150.0 | 333→367 / 367→467 / 167→233 |
| 19 (?) | 45.5 / 116.5 → 53.5 / 150.0 | 48.1 / 183.3 → 55.7 / 183.3 | 37.4 / 100.0 → 41.2 / 116.6 | 217→367 / 417→250 / 200→150 |
| 20 (?) | 44.4 / 100.0 → 37.8 / 99.9 | 54.2 / 183.2 → 52.5 / 133.3 | 39.8 / 83.4 → 35.4 / 100.0 | 100→150 / 350→300 / 167→217 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 20/20 | 44.3 / 133.4 → 42.6 / 116.7 | 44.3 / 133.4 → 42.6 / 116.7 | 417 → 400 | -2.60 / -33.4 | mean+p95 pass; longest pass |
| walk | 20/20 | 51.4 / 133.4 → 50.4 / 133.3 | 51.4 / 133.4 → 50.4 / 133.3 | 467 → 600 | -1.62 / -0.1 | mean+p95 pass; longest MISS |
| drive | 20/20 | 39.1 / 100.1 → 38.3 / 100.0 | 39.1 / 100.1 → 38.3 / 100.0 | 283 → 250 | 0.06 / -0.0 | mean+p95 pass; longest pass |


## Control pairs (tag `ctrl`)


**Main first** — mean / nearest-rank p95 (ms), Main → Main (second slot); load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (13.88) | 43.1 / 116.6 → 40.3 / 116.7 | 53.8 / 183.3 → 47.9 / 150.0 | 36.7 / 83.4 → 39.2 / 116.7 | 133→150 / 283→433 / 150→217 |
| 2 (12.36) | 38.2 / 100.1 → 47.2 / 250.0 | 56.8 / 133.4 → 45.6 / 150.0 | 38.8 / 83.4 → 41.2 / 133.2 | 133→417 / 383→583 / 133→167 |
| 3 (13.23) | 51.4 / 216.7 → 38.2 / 66.7 | 46.2 / 99.9 → 53.8 / 183.2 | 36.7 / 99.9 → 35.6 / 99.9 | 350→133 / 433→317 / 183→217 |
| 4 (13.08) | 54.9 / 100.0 → 25.0 / 50.0 | 52.6 / 133.2 → 47.5 / 150.0 | 39.7 / 99.9 → 40.1 / 116.7 | 333→67 / 317→233 / 117→183 |
| 5 (12.03) | 40.6 / 133.4 → 39.2 / 83.3 | 50.0 / 133.4 → 60.5 / 166.7 | 38.2 / 100.0 → 39.1 / 100.1 | 333→117 / 300→467 / 117→250 |
| 6 (12.83) | 37.1 / 100.0 → 41.0 / 100.0 | 53.2 / 133.3 → 53.4 / 166.7 | 39.0 / 100.0 → 36.9 / 83.4 | 200→100 / 283→200 / 183→150 |
| 7 (13.54) | 45.5 / 233.3 → 54.2 / 233.4 | 53.9 / 133.4 → 61.0 / 150.0 | 37.2 / 99.9 → 37.7 / 100.0 | 533→433 / 433→417 / 150→167 |
| 8 (12.91) | 44.1 / 183.3 → 58.3 / 216.7 | 53.2 / 183.3 → 55.1 / 249.9 | 36.7 / 83.4 → 37.7 / 100.0 | 367→567 / 433→550 / 167→183 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 8/8 | 44.4 / 133.4 → 42.9 / 100.0 | 44.4 / 133.4 → 42.9 / 100.0 | 533 → 567 | 1.22 / 0.0 | mean+p95 pass; longest MISS |
| walk | 8/8 | 52.3 / 133.4 → 52.6 / 166.7 | 52.3 / 133.4 → 52.6 / 166.7 | 433 → 583 | 1.06 / 25.1 | mean+p95 MISS; longest MISS |
| drive | 8/8 | 37.9 / 100.0 → 38.4 / 116.6 | 37.9 / 100.0 → 38.4 / 116.6 | 183 → 250 | 0.72 / 8.4 | mean+p95 MISS; longest MISS |

**Control first (Main vs Main)** — mean / nearest-rank p95 (ms), Main → Main (second slot); load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (11.02) | 59.7 / 233.4 → 46.9 / 183.4 | 47.0 / 150.0 → 53.0 / 183.4 | 41.3 / 116.7 → 39.0 / 100.0 | 533→267 / 467→433 / 183→200 |
| 2 (12.22) | 43.7 / 116.7 → 43.1 / 100.0 | 47.3 / 233.3 → 52.8 / 150.0 | 38.8 / 100.0 → 37.4 / 83.4 | 200→117 / 550→417 / 200→167 |
| 3 (11.52) | 51.4 / 216.6 → 55.6 / 216.6 | 51.7 / 116.8 → 50.2 / 133.4 | 36.3 / 100.0 → 39.1 / 116.7 | 383→367 / 350→383 / 200→183 |
| 4 (12.31) | 41.7 / 100.0 → 41.0 / 83.3 | 50.2 / 150.0 → 49.5 / 116.6 | 40.7 / 100.0 → 39.2 / 133.3 | 167→217 / 483→317 / 183→200 |
| 5 (11.09) | 66.0 / 266.7 → 37.1 / 100.0 | 70.1 / 300.1 → 58.7 / 183.4 | 46.3 / 150.0 → 38.0 / 116.7 | 333→133 / 383→350 / 350→183 |
| 6 (12.28) | 40.3 / 100.0 → 60.4 / 199.9 | 56.8 / 200.0 → 55.3 / 150.0 | 40.5 / 100.0 → 36.9 / 100.0 | 150→483 / 417→467 / 167→183 |
| 7 (12.72) | 59.7 / 249.9 → 45.5 / 166.7 | 54.9 / 166.7 → 52.5 / 166.7 | 40.0 / 133.3 → 38.8 / 116.6 | 617→183 / 433→333 / 250→200 |
| 8 (11.50) | 55.2 / 200.0 → 39.2 / 83.4 | 55.6 / 133.3 → 48.2 / 133.4 | 36.6 / 100.1 → 38.0 / 100.0 | 433→183 / 317→267 / 167→283 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 8/8 | 52.2 / 166.7 → 46.1 / 133.3 | 52.2 / 166.7 → 46.1 / 133.3 | 617 → 483 | -6.77 / -33.4 | mean+p95 pass; longest pass |
| walk | 8/8 | 53.5 / 166.7 → 52.5 / 166.6 | 53.5 / 166.7 → 52.5 / 166.6 | 550 → 467 | -1.47 / -16.7 | mean+p95 pass; longest pass |
| drive | 8/8 | 39.9 / 116.6 → 38.3 / 116.6 | 39.9 / 116.6 → 38.3 / 116.6 | 350 → 283 | -1.45 / -8.3 | mean+p95 pass; longest pass |


Per-pair summaries: [qualification](evidence/pass25/perf-fin.json) and [control](evidence/pass25/perf-ctrl.json).
