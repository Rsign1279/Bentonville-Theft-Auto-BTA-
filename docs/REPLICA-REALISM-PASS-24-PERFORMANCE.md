# Replica realism pass 24 performance

Main is pinned to `76286da` and Pass 23 to `daff270`. The candidate is Pass 24 (`9affabc` runtime, which adds six West Main volumes to Pass 23). Chromium ANGLE Vulkan SwiftShader, no hardware GPU, CPU affinity 0–4, Auto resolves to Low, 384 × 216 internal in a 960 × 540 viewport. Every pair uses fresh browser processes, the unchanged native stationary (48 intervals), 14 m keyboard sidewalk and 70 m keyboard throttle routes (`tools/bench-replica.mjs`, `REPLICA_BENCH_BROWSER=fresh`, driven by `perf24.sh`). The box was shared with unrelated long-running processes, so the one-minute load average is recorded at the start of every pair below. Loads of 11–16 were typical, much busier than the Pass 23 session, so absolute means are lower than Pass 23 but the comparison is paired.

**The strict gate missed, in both the primary qualification and its rerun.** In the primary run (tag `fin`, ten pairs per order) the pooled means were at or below Main in all six cells, driving held mean and p95 in both orders, and Main-first walking held mean and p95. The misses were stationary p95 in both orders (133.4 → 149.9 and 116.7 → 150.0), Pass-24-first walking p95 (150.1 → 183.3) and the longest frame in three cells. The rerun (tag `fin2`) did not reproduce the primary run's direction: Pass-24-first stationary was 41.5 / 116.7 → 48.7 / 166.7 and Main-first driving missed by 0.0–0.5 ms. Pooling both runs (20 pairs per order) gives these pooled misses: stationary p95 and longest in both orders (Main-first mean was 44.9 → 44.5), Main-first driving longest (and its p95, 116.6 → 116.7 ms, a 0.1 ms rounding difference), Pass-24-first walking mean and p95 (50.9 / 150.0 → 51.3 / 166.6). I report all of these as misses. The Main-versus-Main control and the Pass 23 comparison moved by the same amounts in the same session, and a direct Pass 23 versus Pass 24 comparison (tag `direct`, 10 pairs per order, then `swap` with the slots reversed, 6 per order) did not give a consistent direction (stationary mean Pass 24 minus Pass 23 of +4.1, +2.7, +2.6 and −2.7 ms) even though the two builds submit identical draws and triangles on all three routes. I could not isolate a per-frame cost, so there is nothing to remove, but I cannot claim the gate passes. Differences of 0.1 ms in some p95 cells (for example 116.6 vs 116.7) are frame-clock rounding and are still counted as measured.

## Diagnosis: what Auto Low draws

| Route | Draws Main / Pass 23 / Pass 24 | Triangles Main → Pass 23 → Pass 24 |
| --- | --- | --- |
| Stationary at the Square spawn | 86 / 86 / 86 | 91,047 → 67,899 → 67,899 |
| Keyboard walk | 86 / 86 / 86 | 82,027 → 73,824 → 73,824 |
| Driving | 49 / 49 / 49 | 58,838 → 55,277 → 55,277 |

Pass 24 submits the same draws and triangles as Pass 23 and fewer triangles than Main on every route. Prepare and submit time measured by the game's own render timer is also lower than Main (1.05 vs 1.34 ms prepare, 1.83 vs 1.90 ms submit in the probe pair). The six West Main volumes change only the detailed near tile (+64.8 KB, +4.5K triangles) and the far tile (+14.5 KB, +1.5K triangles) of `0_-1`. Neither is part of the Auto Low draw set at the spawn, walk or drive routes: the counts above are identical. Nothing in Passes 17–23 or this pass adds Auto Low draws, per-frame updates or streaming relative to Pass 23, and there is no per-frame cost left to fix or gate. The kept pieces are the mounted-only parked buffers and the restored Low ground shader source.

Pass 23 against Main (8 pairs per order, this session, tag `p23`) and Main against Main (8 per order, tag `ctrl`) in the same session:

| Order | Scenario | Main vs Main, mean / p95 | Pass 23 vs Main, mean / p95 |
| --- | --- | --- | --- |
| Main first | stationary | 45.0 / 133.4 → 44.3 / 133.3 | 43.8 / 116.7 → 43.1 / 116.7 |
| Main first | walk | 51.6 / 166.6 → 52.6 / 150.1 | 48.6 / 133.3 → 48.5 / 133.3 |
| Main first | drive | 39.5 / 116.6 → 38.5 / 116.6 | 40.0 / 116.6 → 38.2 / 116.6 |
| candidate first | stationary | 41.3 / 116.6 → 43.2 / 133.4 | 43.1 / 133.4 → 42.6 / 116.6 |
| candidate first | walk | 53.6 / 150.0 → 52.2 / 166.6 | 59.7 / 166.7 → 51.9 / 166.6 |
| candidate first | drive | 39.8 / 100.1 → 38.1 / 100.0 | 42.7 / 116.7 → 38.0 / 100.1 |

The same-build control moves p95 by a whole 16.7 ms bucket in both directions (for example candidate-first stationary 116.6 → 133.4 and walk 150.0 → 166.6 with identical builds), and mean by up to 2 ms. These are the spreads the misses below should be read against.

## Pass 24 qualification (primary run, tag `fin`)

Ten fresh pairs per order. Frame intervals in ms, mean / nearest-rank p95, Main → Pass 24. Short or off-line walks are excluded from the valid pool and kept in the inclusive pool.

**Main first** — mean / nearest-rank p95 (ms), Main → Pass 24; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (5.83) | 49.0 / 133.4 → 42.7 / 150.0 | 53.1 / 183.4 → 63.6 / 200.0 | 41.1 / 100.0 → 39.9 / 100.0 | 300→350 / 333→333 / 133→200 |
| 2 (8.52) | 45.5 / 100.1 → 37.2 / 83.3 | 57.7 / 166.6 → 50.9 / 200.0 | 40.7 / 133.3 → 43.0 / 116.7 | 117→167 / 383→417 / 167→183 |
| 3 (10.60) | 40.3 / 133.3 → 38.5 / 83.4 | 56.8 / 116.7 → 49.8 / 150.0 | 37.5 / 100.0 → 41.0 / 116.7 | 183→150 / 200→317 / 117→183 |
| 4 (12.54) | 42.7 / 133.4 → 53.5 / 183.3 | 49.0 / 133.4 → 46.6 / 200.1 | 39.4 / 100.0 → 33.8 / 99.9 | 367→200 / 317→467 / 200→183 |
| 5 (11.58) | 36.8 / 83.4 → 39.2 / 100.0 | 52.5 / 166.7 → 53.6 / 133.3 | 38.0 / 83.3 → 38.8 / 100.0 | 183→150 / 433→450 / 150→150 |
| 6 (12.63) | 45.5 / 133.4 → 39.9 / 100.1 | 57.1 / 166.7 → 56.4 / 183.3 | 38.2 / 100.1 → 39.8 / 116.7 | 267→183 / 350→267 / 200→233 |
| 7 (13.16) | 46.5 / 149.9 → 48.6 / 199.9 | 47.7 / 166.6 → 46.1 / 100.1 | 38.3 / 100.1 → 38.7 / 83.4 | 200→250 / 333→250 / 167→200 |
| 8 (11.49) | 50.3 / 149.9 → 44.4 / 266.7 | 55.6 / 150.0 → 54.7 / 166.7 | 39.7 / 116.7 → 41.7 / 100.0 | 150→483 / 450→300 / 200→200 |
| 9 (11.76) | 48.6 / 266.6 → 51.0 / 133.4 | 51.4 / 166.6 → 53.7 / 200.1 | 39.0 / 116.7 → 37.1 / 116.7 | 500→467 / 367→517 / 233→183 |
| 10 (12.61) | 48.6 / 133.3 → 45.1 / 183.4 | 43.1 / 133.3 → 48.5 / 116.6 | 38.4 / 116.7 → 34.8 / 100.0 | 467→217 / 433→117 / 167→150 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 10/10 | 45.4 / 133.4 → 44.0 / 149.9 | 45.4 / 133.4 → 44.0 / 149.9 | 500 → 483 | -2.60 / 16.6 | mean+p95 MISS; longest pass |
| walk | 10/10 | 52.0 / 166.6 → 52.0 / 150.0 | 52.0 / 166.6 → 52.0 / 150.0 | 450 → 517 | -0.80 / 16.7 | mean+p95 pass; longest MISS |
| drive | 10/10 | 39.0 / 116.6 → 38.7 / 116.6 | 39.0 / 116.6 → 38.7 / 116.6 | 233 → 233 | 0.65 / -0.0 | mean+p95 pass; longest pass |

**Pass 24 first** — mean / nearest-rank p95 (ms), Main → Pass 24; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (13.70) | 47.6 / 166.8 → 38.9 / 116.6 | 52.5 / 150.0 → 55.6 / 216.6 | 42.1 / 116.7 → 36.4 / 116.7 | 200→167 / 200→500 / 200→167 |
| 2 (12.59) | 47.9 / 150.0 → 49.6 / 216.7 | 52.2 / 133.3 → 47.3 / 166.6 | 42.5 / 100.1 → 38.6 / 133.3 | 283→350 / 317→300 / 167→167 |
| 3 (11.65) | 51.0 / 150.0 → 37.8 / 150.0 | 50.5 / 133.3 → 52.2 / 183.4 | 37.4 / 100.0 → 39.3 / 133.4 | 267→217 / 350→350 / 150→167 |
| 4 (11.96) | 49.7 / 100.0 → 41.3 / 100.0 | 52.0 / 150.1 → 47.3 / 150.0 | 40.6 / 100.0 → 37.5 / 100.0 | 250→167 / 300→283 / 167→133 |
| 5 (11.31) | 51.4 / 133.3 → 35.4 / 83.3 | 48.4 / 150.1 → 45.2 / 166.6 | 40.3 / 100.0 → 39.3 / 100.1 | 217→100 / 183→400 / 150→150 |
| 6 (11.88) | 48.3 / 166.6 → 46.9 / 183.3 | 53.6 / 116.6 → 54.5 / 166.6 | 38.2 / 116.7 → 39.4 / 116.7 | 250→217 / 317→517 / 167→200 |
| 7 (11.72) | 41.0 / 133.3 → 41.7 / 133.3 | 54.3 / 183.3 → 48.6 / 199.9 | 40.5 / 116.7 → 35.9 / 100.0 | 150→167 / 433→467 / 183→167 |
| 8 (11.67) | 44.8 / 83.4 → 26.4 / 66.6 | 50.5 / 183.3 → 52.9 / 183.4 | 40.1 / 116.7 → 38.4 / 100.0 | 200→117 / 350→467 / 200→183 |
| 9 (13.00) | 40.6 / 100.0 → 49.7 / 183.4 | 49.3 / 166.7 → 48.5 / 133.3 | 41.0 / 133.3 → 38.3 / 116.7 | 133→233 / 450→483 / 250→167 |
| 10 (12.99) | 40.3 / 83.4 → 54.2 / 216.7 | 49.8 / 149.9 → 60.3 / 216.6 (excluded: endpoint) | 39.8 / 100.1 → 39.3 / 116.7 | 117→350 / 417→517 / 150→150 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 10/10 | 46.2 / 116.7 → 42.2 / 150.0 | 46.2 / 116.7 → 42.2 / 150.0 | 283 → 350 | -4.86 / 0.0 | mean+p95 MISS; longest MISS |
| walk | 9/10 | 51.4 / 150.1 → 50.1 / 183.3 | 51.2 / 150.0 → 51.0 / 183.4 | 450 → 517 | -0.83 / 16.6 | mean+p95 MISS; longest MISS |
| drive | 10/10 | 40.2 / 116.6 → 38.2 / 116.6 | 40.2 / 116.6 → 38.2 / 116.6 | 250 → 200 | -2.25 / 0.0 | mean+p95 pass; longest pass |

Pair 10, Pass 24 first, kept its walk out of the valid pool because the two endpoints differed by 0.83 m (limit 0.75 m).

## Rerun of the same measurement (tag `fin2`)

A second independent ten pairs per order, after the first set missed stationary p95. Same harness, same affinity, same build.

**Main first** — mean / nearest-rank p95 (ms), Main → Pass 24; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (11.48) | 49.7 / 100.0 → 45.1 / 133.2 | 46.3 / 133.4 → 48.3 / 150.1 | 41.3 / 133.3 → 35.2 / 100.0 | 167→300 / 567→400 / 200→200 |
| 2 (11.11) | 38.2 / 116.6 → 45.5 / 133.3 | 49.8 / 150.0 → 52.4 / 133.3 | 38.3 / 83.4 → 33.8 / 100.0 | 150→150 / 683→383 / 300→150 |
| 3 (11.14) | 45.5 / 116.7 → 32.6 / 116.6 | 52.3 / 183.3 → 51.8 / 200.0 | 39.2 / 99.9 → 35.3 / 116.7 | 217→183 / 500→467 / 167→167 |
| 4 (10.90) | 52.8 / 100.0 → 41.3 / 100.0 | 53.1 / 166.7 → 53.2 / 200.1 | 41.8 / 100.0 → 42.0 / 116.6 | 350→167 / 300→350 / 200→167 |
| 5 (9.97) | 33.7 / 100.1 → 39.9 / 83.4 | 54.0 / 150.0 → 50.0 / 116.7 | 39.0 / 100.0 → 39.1 / 116.6 | 317→250 / 333→350 / 133→150 |
| 6 (9.84) | 42.7 / 100.0 → 46.2 / 116.7 | 53.4 / 166.6 → 63.4 / 200.1 (excluded: endpoint) | 40.9 / 133.4 → 49.3 / 166.7 | 117→150 / 233→283 / 267→233 |
| 7 (12.95) | 66.0 / 200.0 → 41.3 / 116.7 | 69.5 / 266.7 → 54.2 / 133.3 | 43.9 / 116.6 → 39.2 / 116.7 | 683→167 / 433→267 / 200→167 |
| 8 (14.71) | 39.9 / 150.0 → 43.4 / 116.7 | 53.8 / 200.0 → 52.7 / 116.6 | 40.9 / 116.7 → 42.3 / 133.3 | 233→150 / 250→333 / 217→183 |
| 9 (12.63) | 26.0 / 66.7 → 39.9 / 133.2 | 51.1 / 183.3 → 66.1 / 266.6 (excluded: endpoint) | 42.3 / 149.9 → 48.5 / 199.9 | 167→250 / 233→417 / 283→217 |
| 10 (13.22) | 49.6 / 166.6 → 73.6 / 266.7 | 49.1 / 166.7 → 45.2 / 133.3 | 40.8 / 133.4 → 44.5 / 133.4 | 317→767 / 517→217 / 183→350 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 10/10 | 44.4 / 116.6 → 44.9 / 133.2 | 44.4 / 116.6 → 44.9 / 133.2 | 683 → 767 | 3.47 / 8.3 | mean+p95 MISS; longest MISS |
| walk | 8/10 | 52.7 / 166.7 → 50.8 / 133.4 | 52.6 / 166.7 → 53.2 / 183.4 | 683 → 467 | -0.76 / -25.0 | mean+p95 pass; longest pass |
| drive | 10/10 | 40.8 / 116.7 → 40.3 / 116.7 | 40.8 / 116.7 → 40.3 / 116.7 | 300 → 350 | 0.12 / 16.6 | mean+p95 MISS; longest MISS |

**Pass 24 first** — mean / nearest-rank p95 (ms), Main → Pass 24; load average at start in parentheses

| Pair | Stationary | Keyboard walk | Driving | Longest S / W / D |
| --- | --- | --- | --- | --- |
| 1 (6.33) | 37.8 / 100.0 → 52.1 / 250.0 | 54.9 / 150.0 → 47.1 / 116.7 | 40.2 / 99.9 → 36.7 / 100.0 | 167→300 / 333→167 / 150→183 |
| 2 (9.82) | 58.0 / 183.3 → 42.4 / 83.3 | 51.7 / 150.0 → 55.6 / 133.3 | 38.9 / 100.1 → 38.3 / 100.0 | 450→233 / 333→233 / 217→200 |
| 3 (11.36) | 33.0 / 83.4 → 45.5 / 116.7 | 48.2 / 183.3 → 51.0 / 150.0 | 38.4 / 100.0 → 38.0 / 99.9 | 117→150 / 383→367 / 117→133 |
| 4 (10.29) | 29.9 / 66.8 → 53.5 / 216.7 | 48.1 / 116.7 → 52.4 / 116.7 | 36.5 / 100.1 → 40.0 / 116.7 | 133→417 / 267→183 / 133→233 |
| 5 (11.66) | 48.6 / 133.3 → 47.9 / 183.3 | 52.9 / 150.0 → 50.5 / 149.9 | 39.2 / 83.4 → 37.6 / 83.3 | 283→383 / 333→333 / 183→150 |
| 6 (12.20) | 49.7 / 149.9 → 50.0 / 166.7 | 53.3 / 166.7 → 60.6 / 166.7 | 39.3 / 133.4 → 39.5 / 100.0 | 183→183 / 483→367 / 267→133 |
| 7 (12.43) | 46.2 / 116.6 → 48.3 / 133.3 | 54.0 / 249.9 → 51.2 / 116.7 | 39.4 / 100.0 → 38.8 / 116.6 | 200→283 / 417→267 / 167→150 |
| 8 (10.83) | 44.8 / 133.3 → 59.4 / 250.0 | 41.6 / 83.4 → 54.8 / 116.7 | 40.4 / 133.3 → 40.2 / 100.0 | 167→533 / 167→317 / 183→133 |
| 9 (11.05) | 41.7 / 150.0 → 46.5 / 183.4 | 51.6 / 150.0 → 52.6 / 166.7 | 35.4 / 100.0 → 38.4 / 100.0 | 267→300 / 717→417 / 150→167 |
| 10 (11.39) | 25.7 / 66.7 → 41.3 / 116.7 | 50.0 / 150.0 → 50.7 / 183.3 | 37.0 / 100.0 → 39.7 / 99.9 | 167→133 / 500→350 / 167→267 |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 10/10 | 41.5 / 116.7 → 48.7 / 166.7 | 41.5 / 116.7 → 48.7 / 166.7 | 450 → 533 | 8.68 / 41.7 | mean+p95 MISS; longest MISS |
| walk | 10/10 | 50.4 / 150.0 → 52.4 / 150.0 | 50.4 / 150.0 → 52.4 / 150.0 | 717 → 417 | 1.86 / -0.1 | mean+p95 MISS; longest pass |
| drive | 10/10 | 38.4 / 100.1 → 38.7 / 100.0 | 38.4 / 100.1 → 38.7 / 100.0 | 267 → 267 | -0.29 / -0.1 | mean+p95 MISS; longest pass |

## Both sets pooled (tag `finall`, 20 pairs per order)
| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 20/20 | 44.9 / 133.3 → 44.5 / 133.4 | 44.9 / 133.3 → 44.5 / 133.4 | 683 → 767 | 0.17 / 16.6 | mean+p95 MISS; longest MISS |
| walk | 18/20 | 52.3 / 166.7 → 51.5 / 150.0 | 52.3 / 166.7 → 52.6 / 150.1 | 683 → 517 | -0.80 / 16.6 | mean+p95 pass; longest pass |
| drive | 20/20 | 39.9 / 116.6 → 39.5 / 116.7 | 39.9 / 116.6 → 39.5 / 116.7 | 300 → 350 | 0.31 / 8.3 | mean+p95 MISS; longest MISS |

| Scenario | Valid pairs | Pooled valid | Pooled inclusive | Longest Main → cand | Median paired Δ mean / p95 | Gate |
| --- | ---: | --- | --- | --- | --- | --- |
| stationary | 20/20 | 43.9 / 116.7 → 45.4 / 166.6 | 43.9 / 116.7 → 45.4 / 166.6 | 450 → 533 | 1.21 / 25.1 | mean+p95 MISS; longest MISS |
| walk | 19/20 | 50.9 / 150.0 → 51.3 / 166.6 | 50.8 / 150.0 → 51.7 / 166.6 | 717 → 517 | 0.95 / 0.1 | mean+p95 MISS; longest pass |
| drive | 20/20 | 39.3 / 100.1 → 38.5 / 100.0 | 39.3 / 100.1 → 38.5 / 100.0 | 267 → 267 | -0.61 / -0.0 | mean+p95 pass; longest pass |

## Direct Pass 23 versus Pass 24 and slot-swap control

To test whether the six West Main volumes added any cost, Pass 23 (`daff270`, port 4662) and Pass 24 ran against each other with all other conditions unchanged: `direct` (Pass 23 in the baseline slot, ten pairs per order) and `swap` (Pass 24 in the baseline slot, six per order). Stationary mean, Pass 24 minus Pass 23: +4.1 (Pass 23 first, direct), +2.7 (Pass 24 first, direct), +2.6 (Pass 24 first, swap), −2.7 (Pass 23 first, swap). Walking and driving means differed by −2.4 to +0.6 ms. Draw and triangle counts were identical on the stationary route (86 draws, 67,899 triangles) and the drive route (49 draws). The data are in `evidence/pass24/qualification.json` under `direct` and `swap`.

## Raw data

[Every interval, draw and triangle count, load average and sidewalk validation for all tags](evidence/pass24/qualification.json)
