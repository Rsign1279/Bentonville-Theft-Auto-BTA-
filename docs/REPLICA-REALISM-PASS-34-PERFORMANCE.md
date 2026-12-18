# Replica realism pass 34 performance

Auto Low (`REPLICA_PRESET=auto`, Chromium SwiftShader, no hardware GPU), Main `76286da` against this branch (`index-C8Mhyf4u`), fresh browsers per run, CPU affinity 0-4, both launch orders, `REPLICA_BENCH_METRES=70`, 48 frames. Per-run load averages are in `evidence/pass34/perf/*.load`. Nothing was discarded and the dist was not rebuilt during perf runs.

**Measurement caveat:** load average was 6-13 for much of the first batch and the control. A Google Chrome process and a speech-recognition job that are not part of this project were competing for CPU on the shared box, in addition to the pinned cores. The Main-vs-Main control misses in the same way as the candidate runs, so these numbers are dominated by noise. They are reported strictly as measured; no gate is claimed.

## Triangles and draws (80 candidate runs, two batches)

| Scenario | Main | Pass 34 | Target |
| --- | --- | --- | --- |
| Stationary | ~91,047 | 69,961 (every run) | ≤ 70,000 (met) |
| Keyboard walk | ~80,000-83,900 | 71,417-75,544 (one run above 73,000: 75,544) | ≤ 73,000 (**one run over**) |
| Driving | 49 draws | 54,805-55,278 | ≤ 55,300 (met) |

Draws were 86 stationary and 49 driving; keyboard-walk draws read 85-87 in a few runs.

### Gate run (`fin`), 20 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 34 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 51.4 / 150.0 / 600 | 53.1 / 183.3 / 833 | **MISS** | **MISS** |
| Main first | keyboard walk | 15 | 61.4 / 200.0 / 733 | 57.6 / 166.7 / 483 | pass | pass |
| Main first | driving | 20 | 48.8 / 133.4 / 483 | 49.1 / 150.0 / 500 | **MISS** | **MISS** |
| Candidate first | stationary | 20 | 52.4 / 150.1 / 950 | 51.7 / 166.7 / 683 | **MISS** | pass |
| Candidate first | keyboard walk | 20 | 59.3 / 183.3 / 1033 | 59.3 / 200.0 / 717 | **MISS** | pass |
| Candidate first | driving | 20 | 45.8 / 133.2 / 383 | 43.8 / 116.7 / 350 | pass | pass |


### Second batch (`fin2`), 20 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 34 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 45.3 / 133.3 / 450 | 46.7 / 133.4 / 500 | **MISS** | **MISS** |
| Main first | keyboard walk | 20 | 55.8 / 166.6 / 617 | 52.4 / 150.0 / 517 | pass | pass |
| Main first | driving | 20 | 42.0 / 116.7 / 333 | 41.0 / 100.1 / 317 | pass | pass |
| Candidate first | stationary | 20 | 46.5 / 133.4 / 783 | 45.5 / 133.3 / 517 | pass | pass |
| Candidate first | keyboard walk | 19 | 55.5 / 166.6 / 383 | 55.0 / 166.7 / 750 | **MISS** | **MISS** |
| Candidate first | driving | 20 | 41.8 / 116.6 / 267 | 42.0 / 116.7 / 367 | **MISS** | **MISS** |


### Pooled, up to 40 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 34 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 40 | 48.4 / 133.4 / 600 | 49.9 / 166.6 / 833 | **MISS** | **MISS** |
| Main first | keyboard walk | 35 | 58.1 / 166.7 / 733 | 54.5 / 166.6 / 517 | pass | pass |
| Main first | driving | 40 | 45.1 / 133.2 / 483 | 44.7 / 116.8 / 500 | pass | **MISS** |
| Candidate first | stationary | 40 | 49.5 / 150.0 / 950 | 48.6 / 150.0 / 683 | pass | pass |
| Candidate first | keyboard walk | 39 | 57.4 / 166.7 / 1033 | 57.1 / 183.4 / 750 | **MISS** | pass |
| Candidate first | driving | 40 | 43.7 / 116.7 / 383 | 42.9 / 116.7 / 367 | **MISS** | pass |


### Main-vs-Main control (8 pairs per order)

Here the right-hand columns are a second Main build.

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 34 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 47.5 / 149.9 / 400 | 50.3 / 166.7 / 650 | **MISS** | **MISS** |
| Main first | keyboard walk | 7 | 65.6 / 216.7 / 650 | 64.1 / 249.9 / 650 | **MISS** | pass |
| Main first | driving | 8 | 48.2 / 149.9 / 433 | 46.1 / 133.3 / 233 | pass | pass |
| Candidate first | stationary | 8 | 45.8 / 150.0 / 567 | 54.5 / 200.0 / 533 | **MISS** | pass |
| Candidate first | keyboard walk | 8 | 59.5 / 200.0 / 517 | 58.9 / 200.0 / 767 | pass | **MISS** |
| Candidate first | driving | 8 | 45.0 / 116.7 / 333 | 46.1 / 133.3 / 333 | **MISS** | **MISS** |

