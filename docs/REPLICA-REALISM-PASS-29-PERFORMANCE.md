# Replica realism pass 29 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, 960 × 540, no hardware GPU), Main `76286da` (bundle `index-nftjCMFo`, :4680) against this branch's Vercel-style build (bundle `index-BTFdTlV5`, runtime commit `d431bdb`, :4711), both served by `vite preview` side by side. Fresh browser per pair, CPUs 0–4 (`taskset -c 0-4`), 70 m drive, 48-frame stationary and keyboard-walk windows, both launch orders (`tools/bench-replica.mjs`, `perf29.sh`).

**Box load.** The box is shared. The one-minute load average before each pair averaged 11.5 (Main first) and 11.1 (Candidate first) over the 40 gate pairs, and 11.7 / 12.6 over the 16 control pairs. Per-pair `.load` files are in `docs/evidence/pass29`.

## Draws and triangles (Auto Low, 40 gate pairs)

| Scenario | Main | Pass 28 | Pass 29 | Limit |
| --- | --- | --- | --- | --- |
| Stationary | 86 (39 runs) or 85 (1) / 90,203–91,047 | 86 / 67,899 | **86 in 40/40 / 80,183** | ≤ 86 / 82,000 |
| Keyboard walk | 86 / 80,208–82,037 | 86 / ≤ 75,007 | **86 in 40/40 / 75,665–77,221** | ≤ 86 / 78,000 |
| Driving | 49 / 58,412–58,883 | 49 / ≤ 55,278 | **49 in 40/40 / 54,805–55,278** | ≤ 49 / 56,000 |

Stationary spends +12,284 triangles over Pass 28 at zero extra draws and the walk +~2,000; **driving gained nothing** (the facade extras are deliberately outside the drive route, and the roof pieces there are not in view). There is no per-frame JavaScript, streaming or GPU work in the diff: the added geometry is baked into the existing tile GLB's primitives. Source: `results.json` of every pair in `artifacts/p29perf/fin`.

## Results

### The gate run: 20 valid pairs per order (no pair discarded or replaced)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 29 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 46.3 / 133.3 / 450 | 45.0 / 133.3 / 483 | pass | **MISS** |
| Main first | keyboard walk | 20 | 50.9 / 149.9 / 533 | 50.0 / 150.0 / 583 | **MISS** | **MISS** |
| Main first | driving | 20 | 38.3 / 100.1 / 267 | 38.3 / 100.0 / 283 | pass | **MISS** |
| Candidate first | stationary | 20 | 44.9 / 116.7 / 533 | 44.8 / 133.3 / 433 | **MISS** | pass |
| Candidate first | keyboard walk | 20 | 52.3 / 133.4 / 617 | 51.9 / 150.0 / 383 | **MISS** | pass |
| Candidate first | driving | 20 | 39.3 / 100.0 / 250 | 37.7 / 100.0 / 333 | pass | **MISS** |


Read strictly the gate **fails**: the candidate's mean is at or below Main's in all 6 cells, but 3 of 6 cells miss on mean + p95 (Main first keyboard walk, Candidate first stationary and keyboard walk; each miss is one 16.7 ms p95 bucket or a 150.0 against 149.9 rounding difference) and 4 of 6 miss on the longest frame (Main first all three, Candidate first driving). The longest-frame column compares single worst frames across 20 pairs on a loaded shared box.

### Same-build control: Main against Main (8 pairs per order; one Main-first keyboard-walk pair invalid)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Main again (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 47.0 / 150.0 / 483 | 47.0 / 133.3 / 350 | **MISS** | pass |
| Main first | keyboard walk | 7 | 54.5 / 150.0 / 383 | 53.4 / 133.4 / 483 | pass | **MISS** |
| Main first | driving | 8 | 39.1 / 100.1 / 217 | 40.5 / 100.0 / 300 | **MISS** | **MISS** |
| Candidate first | stationary | 8 | 44.7 / 116.7 / 333 | 45.2 / 133.3 / 350 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 8 | 54.8 / 150.0 / 400 | 53.4 / 149.9 / 383 | pass | pass |
| Candidate first | driving | 8 | 39.5 / 116.6 / 200 | 37.9 / 100.0 / 250 | pass | **MISS** |


The same Main build in the second slot also misses in most cells, so the strict single-run criterion cannot be passed reliably on this box; it measures the box, not the code. The gate result above is nonetheless reported as measured: **performance gate items 2 and 3 are not met**.

## Diagnosis

Auto Low draws are identical to Pass 28 (86 / 86 / 49 in all 40 runs) and triangles are at or under the limits in every run and below Main in every scenario. The candidate's mean is at or below Main's in all 6 cells; the remaining p95 and longest-frame differences are one-bucket and single-frame outliers of the kind the control shows. Data: `perf-fin.json`, `perf-ctrl.json` and the `.load` files in `docs/evidence/pass29`.
