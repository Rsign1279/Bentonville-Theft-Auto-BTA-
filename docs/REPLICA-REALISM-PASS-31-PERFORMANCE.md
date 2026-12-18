# Replica realism pass 31 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, no hardware GPU), Main `76286da` (:4680, bundle `index-nftjCMFo`) against this branch's build (`index-DdZ5d4A7`, :4731). Fresh browsers per run, CPU affinity 0–4, both launch orders, `REPLICA_BENCH_METRES=70`, 48 frames, sidewalk route. The box is shared: the one-minute load average before each pair was 4.2–16.0 (mean 11.9) over the gate pairs and 10.9–14.3 (mean 12.4) over the second batch; the control ran at 11.7–13.4. Load is recorded per run in `evidence/pass31/perf/*.load`. All numbers below come from the raw `results.json` files of every pair run; nothing was discarded or replaced.

## What changed for Auto Low

The Pass 30 tile `tiles/0_-1.glb` had 80,183 stationary triangles after Pass 29 baked roof equipment, window trim and facade relief into it, and the Main-first stationary mean was 2.5 ms above Main. Pass 31 regenerates the tile from the Pass 28 base (`tools/p31-lowtile-trim.sh`) without cornice dentils, window sill bands, mid-bay pilasters, mullions and jambs and without detail north of z = −1060 (more than about 140 m from the spawn). Window sills and lintels, plinths, belt courses, cornices, parapet caps, bay pilasters and the rooftop mechanicals near the street remain. No draw, shader or per-frame JavaScript was added: every addition is still appended to an existing primitive.

## Draws and triangles (80 gate pairs, both builds)

| Scenario | Main | Pass 31 | Target |
| --- | --- | --- | --- |
| Stationary | 86 / 91,047 | 86 / 73,867 (every run) | 72,000–74,000 |
| Keyboard walk | 86 / 80,059–83,890 | 86 / 74,569–76,093 (3 of 80 above 76,000, the highest by 93 triangles) | ≤ 76,000 every run |
| Driving | 49 (51 in some runs) / 58,412–58,883 | 49 / 54,792–55,278 | ≤ 55,300 |

Draws were 86 / 86 / 49 in all 80 candidate runs. The walk target of ≤ 76,000 on every run was **missed** in 3 of 80 runs (76,038–76,093; route length varies slightly with frame timing); stationary and driving met their targets.

## Results

### Gate run, first 20 pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 31 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 47.5 / 150.0 / 350 | 44.8 / 116.7 / 467 | pass | **MISS** |
| Main first | keyboard walk | 20 | 51.8 / 133.4 / 567 | 51.6 / 133.3 / 417 | pass | pass |
| Main first | driving | 20 | 39.8 / 100.0 / 350 | 39.0 / 100.0 / 367 | pass | **MISS** |
| Candidate first | stationary | 20 | 50.6 / 166.7 / 467 | 47.5 / 133.3 / 433 | pass | pass |
| Candidate first | keyboard walk | 20 | 56.7 / 166.6 / 450 | 55.0 / 166.6 / 433 | **MISS** | pass |
| Candidate first | driving | 20 | 41.1 / 116.6 / 283 | 39.9 / 100.1 / 267 | pass | pass |



### Pooled 40 pairs per order (the gate run plus a second batch of 20 per order)

The pooled check was run because three of the twelve gate cells missed by one 16.7 ms bucket.

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 31 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 40 | 46.5 / 150.0 / 450 | 45.2 / 133.3 / 467 | pass | **MISS** |
| Main first | keyboard walk | 40 | 52.4 / 150.0 / 600 | 50.7 / 133.3 / 500 | pass | pass |
| Main first | driving | 40 | 39.3 / 100.0 / 350 | 38.4 / 100.0 / 367 | pass | **MISS** |
| Candidate first | stationary | 40 | 50.5 / 150.1 / 467 | 47.0 / 133.3 / 433 | pass | pass |
| Candidate first | keyboard walk | 40 | 57.2 / 166.6 / 533 | 56.8 / 166.7 / 583 | **MISS** | **MISS** |
| Candidate first | driving | 40 | 42.0 / 116.6 / 367 | 41.0 / 116.6 / 300 | pass | pass |



### Same-build control (Main against Main, 8 pairs per order)

The right column is a second, unmodified Main.

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 31 or 2nd Main (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 46.4 / 133.3 / 383 | 49.3 / 150.0 / 400 | **MISS** | **MISS** |
| Main first | keyboard walk | 8 | 59.9 / 166.6 / 617 | 54.7 / 150.0 / 400 | pass | pass |
| Main first | driving | 8 | 40.8 / 100.1 / 200 | 41.3 / 116.6 / 283 | **MISS** | **MISS** |
| Candidate first | stationary | 8 | 49.7 / 150.0 / 383 | 52.0 / 166.7 / 367 | **MISS** | pass |
| Candidate first | keyboard walk | 8 | 55.7 / 150.0 / 367 | 58.4 / 166.7 / 650 | **MISS** | **MISS** |
| Candidate first | driving | 8 | 41.4 / 116.6 / 217 | 43.5 / 116.7 / 317 | **MISS** | **MISS** |



## Diagnosis

- The stationary regression of Pass 30 is gone: on Auto Low stationary the candidate mean is lower than Main in both orders (45.2 against 46.5 Main-first, 47.0 against 50.5 candidate-first, pooled) and p95 is no worse. The tile now draws 17,000 fewer triangles than Main when stationary.
- Remaining misses are one-bucket differences (16.7 ms) in p95 or in the single longest frame out of about 2,000 per cell. The Main-against-Main control misses in 5 of 6 cells on mean and p95 and in 4 of 6 on the longest frame at the same load, so the harness cannot resolve a one-bucket difference on this shared box.
- Candidate-first keyboard walk misses the pooled mean and p95 check by one bucket (p95 166.7 ms against 166.6 ms; the candidate mean is 56.8 ms against 57.2 ms) and the longest frame (583 ms against 533 ms). Walk triangle counts are 74.5–76.1k against Main's 80–84k at identical draws.
- No new per-frame JavaScript, GPU work or streaming was added to Auto Low (the ground-shader edits change constants and one branch inside existing fragment code, and the XNA airfield and land-cover changes are in paths Auto Low does not draw).

Files: `docs/evidence/pass31/perf/` (tables, raw JSON summaries, per-run load, triangle and draw counts).
