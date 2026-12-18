# Replica realism pass 33 performance

Auto Low (`REPLICA_PRESET=auto`, Chromium SwiftShader, no hardware GPU), Main `76286da` against this branch (`index-Cpu4YYIt`), fresh browsers per run, CPU affinity 0-4, both launch orders, `REPLICA_BENCH_METRES=70`, 48 frames. Load averages per run are in `evidence/pass33/perf/*.load`. Nothing was discarded; the dist was not rebuilt during perf runs.

## Triangles and draws (80 candidate runs)

| Scenario | Main | Pass 33 | Target |
| --- | --- | --- | --- |
| Stationary | 86 / 91,047 | 86 / 69,961 (every run) | ≤ 73,000 (met) |
| Keyboard walk | 86 / ~80,000-83,900 | 86 / 71,520-72,907 | ≤ 76,000 every run (**met: 0 of 80 above**) |
| Driving | 49 (51 in some runs) | 49 (51 in 2 of 80 runs) / 54,805-55,278 | ≤ 55,300 (met), draws strictly 49 (**2 runs read 51**, a z-overshoot quirk Main also shows) |

### Gate run, 20 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 33 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 50.8 / 133.3 / 417 | 50.2 / 149.9 / 667 | **MISS** | **MISS** |
| Main first | keyboard walk | 20 | 62.4 / 150.1 / 450 | 60.8 / 166.7 / 733 | **MISS** | **MISS** |
| Main first | driving | 20 | 45.3 / 116.7 / 317 | 44.8 / 116.6 / 317 | pass | **MISS** |
| Candidate first | stationary | 20 | 50.5 / 116.7 / 417 | 50.3 / 133.3 / 433 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 20 | 61.9 / 166.6 / 517 | 59.5 / 150.0 / 550 | pass | **MISS** |
| Candidate first | driving | 20 | 45.0 / 116.6 / 333 | 44.1 / 116.6 / 333 | pass | **MISS** |

### Second batch, 20 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 33 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 51.9 / 133.4 / 433 | 51.7 / 133.2 / 417 | pass | pass |
| Main first | keyboard walk | 20 | 61.7 / 150.0 / 467 | 61.3 / 150.0 / 467 | pass | pass |
| Main first | driving | 20 | 45.9 / 116.7 / 333 | 44.3 / 116.7 / 367 | pass | **MISS** |
| Candidate first | stationary | 20 | 51.6 / 150.0 / 467 | 50.0 / 116.7 / 383 | pass | pass |
| Candidate first | keyboard walk | 20 | 64.0 / 166.7 / 450 | 60.5 / 166.7 / 550 | pass | **MISS** |
| Candidate first | driving | 20 | 44.5 / 116.7 / 250 | 43.6 / 116.7 / 233 | pass | pass |

### Pooled 40 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 33 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 40 | 51.4 / 133.3 / 433 | 51.0 / 133.3 / 667 | pass | **MISS** |
| Main first | keyboard walk | 40 | 62.0 / 150.0 / 467 | 61.0 / 166.6 / 733 | **MISS** | **MISS** |
| Main first | driving | 40 | 45.6 / 116.7 / 333 | 44.5 / 116.7 / 367 | pass | **MISS** |
| Candidate first | stationary | 40 | 51.1 / 149.9 / 467 | 50.1 / 133.3 / 433 | pass | pass |
| Candidate first | keyboard walk | 40 | 62.9 / 166.6 / 517 | 60.0 / 166.6 / 550 | pass | **MISS** |
| Candidate first | driving | 40 | 44.7 / 116.7 / 333 | 43.9 / 116.7 / 333 | pass | **MISS** |

### Same-build control (Main against Main, 8 pairs per order)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 33 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 51.8 / 149.9 / 350 | 48.7 / 116.7 / 267 | pass | pass |
| Main first | keyboard walk | 8 | 63.2 / 183.3 / 467 | 61.8 / 149.9 / 450 | pass | pass |
| Main first | driving | 8 | 45.0 / 116.7 / 267 | 44.4 / 116.7 / 217 | pass | pass |
| Candidate first | stationary | 8 | 53.9 / 133.3 / 450 | 56.5 / 166.6 / 383 | **MISS** | pass |
| Candidate first | keyboard walk | 8 | 63.6 / 166.7 / 383 | 60.9 / 166.7 / 333 | pass | pass |
| Candidate first | driving | 8 | 45.1 / 116.7 / 267 | 45.1 / 116.7 / 217 | **MISS** | pass |


## Diagnosis

Triangle targets are met in every walk run, but frame-time gates are **not** met as measured: several cells miss on mean/p95 and most on the single longest frame, and the Main-against-Main control also misses (2 of 6 cells on mean + p95). The candidate renders fewer triangles at identical draws and adds no per-frame work, so the misses reflect single slow frames on a shared box rather than a measurable build regression, but this is an interpretation, not a passing result.
