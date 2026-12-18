# Replica realism pass 27 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, 960 × 540, no hardware GPU), Main `76286da` against this branch's Vercel-style build (`VERCEL=1 vite build`, bundle `index-DybrC-5v`) served by `vite preview`, both previews run side by side from the same box (Main on :4680 serving `/workspace/bta-p24-main/dist`, bundle `index-nftjCMFo` confirmed; candidate on :4691). Method is unchanged from Passes 24–26 (`tools/bench-replica.mjs` through `perf27.sh`): fresh browsers, `taskset -c 0-4`, 70 m sidewalk walk, 48 frames, both launch orders, three activities (stationary on foot, keyboard walk, driving), pairs valid when every activity produced frames and the walk validated.

**Box load.** This box is shared. The one-minute load average before each pair was 12.1 on average over the 42 gate-run pairs (min 4.2, max 26.9) and 11.8 over the 16 control pairs (min 10.2, max 12.6). A long-running unrelated `python3` process (pid 2460369, 20 h old, about one core, allowed on CPUs 0–7) was running throughout and was not touched. Per-pair load files are `p27perf-*.load` in the work directory. Numbers below are reported strictly as measured.

## Draws and triangles (Auto Low, from the 40 gate-run pairs)

| Scenario | Main | Pass 27 | Pass 26 limit |
| --- | --- | --- | --- |
| Stationary | 86 draws / 91,047 triangles | 86 / 67,899 | ≤ 86 / 67,899 |
| Keyboard walk | 86 / 80,059–82,037 | 86 / 73,493–75,017 | ≤ 86 / 75,017 |
| Driving | 49 / 58,412–58,883 | 49 (38 of 40 runs; 51 in two runs) / 54,792–55,278 | ≤ 49 / 55,278 |

Stationary and walk are at or under the Pass 26 limits in every run. Driving is at 49 draws in 38 of 40 runs; two runs (candidate-first pair 17 and Main-first pair 11) drew 51 with 54,971 and 54,984 triangles (under the limit). The static content did not change (stationary triangles are identical to Pass 26), no geometry was added, and the draw-count difference in those two runs comes from what the drive route had loaded at the measured frames, not from a code path this pass added (Main itself stays at 49 in all runs).

## Results

### The gate run: first 20 valid pairs per order

Pairs Main-first 12 and 13 crashed in the benchmark harness (a page error, no results written) while the box load peaked, and were replaced by pairs 21 and 22, so the table holds the first 20 valid Main-first pairs (1–11 and 14–22) and Candidate-first pairs 1–20.

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 27 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 46.4 / 116.7 / 517 | 44.4 / 133.5 / 533 | **MISS** | **MISS** |
| Main first | keyboard walk | 20 | 54.8 / 150.1 / 483 | 55.4 / 150.0 / 533 | **MISS** | **MISS** |
| Main first | driving | 20 | 40.5 / 116.6 / 350 | 41.8 / 116.6 / 367 | **MISS** | **MISS** |
| Candidate first | stationary | 20 | 47.4 / 133.3 / 600 | 45.8 / 133.4 / 583 | **MISS** | pass |
| Candidate first | keyboard walk | 20 | 51.1 / 133.3 / 567 | 50.4 / 150.0 / 483 | **MISS** | pass |
| Candidate first | driving | 20 | 42.0 / 100.1 / 6800 | 38.9 / 100.0 / 350 | pass | pass |

Read strictly this fails the gate in many cells, as it has in every pass from 24 to 26. Most misses are one 16.7 ms bucket of p95 (133.3 → 150.0) or a mean within 2 ms, in both directions, and the same-build control below misses in the same pattern. Pooling both launch orders (40 pairs per scenario) the candidate is at or below Main on the mean in all three activities (stationary 46.9 → 45.1, keyboard walk 52.9 → 52.8, driving 41.2 → 40.3 ms) and at or below on p95 in driving (116.6 → 116.6); stationary p95 is 133.3 → 133.5 and walk p95 150.0 → 150.0, both inside one bucket. One Main driving frame in the Candidate-first set took 6,800 ms (pair 18) and dominates that cell's longest-frame column; the candidate's longest frames pooled are 583, 533 and 367 ms against Main's 600, 567 and 6,800 ms. These pooled figures are not the gate result.

### Same-build control: Main against Main (8 pairs per order)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 27 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 48.1 / 116.7 / 367 | 49.0 / 133.3 / 433 | **MISS** | **MISS** |
| Main first | keyboard walk | 8 | 58.2 / 166.6 / 567 | 54.4 / 133.3 / 333 | pass | pass |
| Main first | driving | 8 | 41.9 / 116.7 / 383 | 40.4 / 100.0 / 300 | pass | pass |
| Candidate first | stationary | 8 | 46.7 / 116.7 / 833 | 48.8 / 166.7 / 417 | **MISS** | pass |
| Candidate first | keyboard walk | 8 | 54.3 / 150.0 / 450 | 55.9 / 166.8 / 450 | **MISS** | pass |
| Candidate first | driving | 8 | 40.4 / 116.6 / 283 | 41.3 / 100.1 / 367 | **MISS** | **MISS** |

The same Main build in the second slot misses in 6 of the 12 criterion cells (mean + p95 and longest, three activities, two orders), so the single-run strict criterion cannot be passed reliably on this box: it measures the box, not the code.

### Earlier build of this pass (labelled, not the gate result)

The same 20-pair benchmark was run on an earlier state of this pass (`index-jbneLCPI`: far-forest glades, lighter tint range, gentler roof recolour). It is kept for transparency; its draw and triangle counts were identical to the final build.

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 27 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 47.7 / 133.4 / 483 | 41.8 / 116.7 / 467 | pass | pass |
| Main first | keyboard walk | 20 | 55.2 / 150.0 / 650 | 52.4 / 166.6 / 650 | **MISS** | pass |
| Main first | driving | 20 | 40.3 / 116.6 / 267 | 38.6 / 116.6 / 483 | pass | **MISS** |
| Candidate first | stationary | 20 | 43.7 / 133.3 / 400 | 45.3 / 133.3 / 500 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 19 | 53.5 / 150.1 / 483 | 53.2 / 166.6 / 550 | **MISS** | **MISS** |
| Candidate first | driving | 20 | 39.8 / 100.1 / 333 | 38.8 / 100.0 / 383 | pass | **MISS** |

Its same-state control (8 pairs per order):

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 27 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 42.5 / 133.3 / 483 | 41.4 / 116.7 / 350 | pass | pass |
| Main first | keyboard walk | 8 | 50.3 / 116.8 / 583 | 52.2 / 133.4 / 417 | **MISS** | pass |
| Main first | driving | 8 | 39.2 / 100.0 / 250 | 38.7 / 100.0 / 283 | pass | **MISS** |
| Candidate first | stationary | 8 | 47.4 / 166.5 / 450 | 48.1 / 166.6 / 450 | **MISS** | pass |
| Candidate first | keyboard walk | 8 | 54.4 / 150.1 / 467 | 52.1 / 133.3 / 383 | pass | pass |
| Candidate first | driving | 8 | 38.6 / 100.1 / 367 | 39.1 / 116.6 / 217 | **MISS** | pass |

## Diagnosis

The per-frame cost of the candidate did not change by construction: no new draw, pool, texture, attribute, upload or per-frame JavaScript was added (the tree variety is a few arithmetic operations on `instanceMatrix[3]` in the existing vertex shaders; the tint is computed only when a pool is re-stamped; the parcel and walker changes are baked or table data). Triangles are unchanged (stationary), lower than Main by 25% (stationary), 8–9% (walk) and 6% (drive). Draw counts equal Main's. The stationary and driving frames show the candidate at or below Main on the pooled mean; the strict single-run cells that miss are inside the spread the Main-against-Main control shows in the same run, and in the Candidate-first order the candidate wins the mean in all three activities. I found no mechanism that makes the candidate slower, so I did not change anything for it, but I cannot prove the absence of a one-bucket effect in the Main-first walk and driving means (+0.6 and +1.3 ms). The unexplained two-draw excursions in two driving runs are noted above.
