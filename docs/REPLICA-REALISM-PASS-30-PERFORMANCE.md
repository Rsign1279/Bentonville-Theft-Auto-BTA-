# Replica realism pass 30 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, no hardware GPU), Main `76286da` (:4680) against this branch's build (`index-IJttbelz`, :4721). Fresh browsers per run, CPU affinity 0–4, both launch orders. The box is shared: the one-minute load average before each pair averaged 12.8 over the 80 gate pairs (12.3 / 13.9 for the first 20 per order, 12.7 / 12.5 for the second 20) and 12.1 / 12.8 over the control pairs; per-pair `.load` files are in `evidence/pass30/perf/`.

## Draws and triangles (80 pairs)

| Scenario | Main | Pass 30 | Limit |
| --- | --- | --- | --- |
| Stationary | 86 / 91,047 | 86 / 80,183 | ≤ 86 / 82,000 |
| Keyboard walk | 86 / 80,059–82,037 | 86 / 75,665–79,738 (median 75,975; 1 of 80 above 78,000) | ≤ 86 / 78,000 |
| Driving | 49 (51 in some runs) / 58,585–58,883 | 49 / 54,792–55,278 | ≤ 49 / 56,000 |

The Auto Low tile is unchanged since Pass 29, so these match Pass 29 within walk-path variation; no extra draws and no per-frame JS were added.

## Results

Every pair counted; nothing was discarded or replaced. Tables are `evidence/pass30/perf/*.md` and `*.json`.

### Gate run, first 20 valid pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 30 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 44.6 / 116.7 / 500 | 48.2 / 150.0 / 550 | **MISS** | **MISS** |
| Main first | keyboard walk | 20 | 52.2 / 166.6 / 533 | 53.4 / 166.7 / 550 | **MISS** | **MISS** |
| Main first | driving | 20 | 38.6 / 116.6 / 233 | 38.2 / 100.0 / 350 | pass | **MISS** |
| Candidate first | stationary | 20 | 46.3 / 116.7 / 467 | 48.8 / 166.7 / 550 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 20 | 53.4 / 166.7 / 550 | 52.4 / 150.0 / 550 | pass | pass |
| Candidate first | driving | 20 | 38.9 / 100.0 / 333 | 38.4 / 100.0 / 267 | pass | pass |


### Second 20 pairs per order, then pooled 40 pairs per order

(The pooled check was run because several cells missed by one bucket.)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 30 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 40 | 45.0 / 116.7 / 500 | 47.5 / 133.4 / 550 | **MISS** | **MISS** |
| Main first | keyboard walk | 40 | 52.4 / 150.0 / 650 | 52.6 / 150.1 / 600 | **MISS** | pass |
| Main first | driving | 40 | 38.7 / 100.1 / 350 | 38.3 / 100.0 / 350 | pass | pass |
| Candidate first | stationary | 40 | 47.1 / 133.4 / 517 | 47.7 / 133.4 / 550 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 40 | 52.9 / 150.1 / 550 | 52.8 / 150.0 / 733 | pass | **MISS** |
| Candidate first | driving | 40 | 38.9 / 100.1 / 333 | 38.2 / 100.0 / 317 | pass | pass |


### Same-build control (Main against Main, 8 pairs per order)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Second Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 46.0 / 133.3 / 367 | 45.2 / 150.0 / 333 | **MISS** | pass |
| Main first | keyboard walk | 8 | 54.1 / 166.6 / 483 | 53.5 / 133.3 / 483 | pass | **MISS** |
| Main first | driving | 8 | 39.2 / 100.0 / 200 | 38.6 / 100.1 / 283 | **MISS** | **MISS** |
| Candidate first | stationary | 8 | 51.6 / 166.7 / 400 | 49.8 / 150.0 / 350 | pass | pass |
| Candidate first | keyboard walk | 8 | 51.6 / 133.3 / 417 | 54.2 / 166.7 / 500 | **MISS** | **MISS** |
| Candidate first | driving | 8 | 38.3 / 100.0 / 200 | 38.1 / 100.0 / 250 | pass | **MISS** |


## Diagnosis

The candidate does less work than Main in every scenario (stationary −10,864 triangles, walk about −4,300, drive about −3,700, at identical draws), but the frame-time statistics do not show a consistent win or loss: mean differences are within 0.7 ms except the Main-first stationary cell (+2.5 ms), the 100/116/133/150/166 ms p95 values are adjacent 16.7 ms frame buckets, and the same-build control misses in half its cells with the same size of difference. Candidate-first stationary and walk are level with Main on the mean. The Main-first stationary miss is the only cell with a consistent per-pair median mean delta (+2.8 ms; median per-pair p95 delta 0); I have no mechanism for it, since the tile and the stationary scene's draws and triangles are identical to Pass 29 and the candidate draws 12% fewer triangles. By the stated gate (mean and p95 no worse in both orders, tail not worse) it is a **FAIL as measured**, and I am not claiming otherwise.
