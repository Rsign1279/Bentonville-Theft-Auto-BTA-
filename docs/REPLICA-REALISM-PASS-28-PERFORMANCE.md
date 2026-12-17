# Replica realism pass 28 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, 960 × 540, no hardware GPU), Main `76286da` against this branch's Vercel-style build (bundle `index-CzrVM60W`, runtime commit `b4c3cfc`), both served by `vite preview` side by side (Main on :4680, candidate on :4701). Fresh browser per pair, CPUs 0–4 (`taskset -c 0-4`), 70 m drive, 48-frame stationary and keyboard-walk windows, both launch orders.

**Box load.** This box is shared. The one-minute load average before each of the 40 gate pairs was 11.0 on average (min 5.1, max 12.6) and 11.5 on average over the 16 control pairs. Per-pair files are `p28perf-*.load` in `docs/evidence/pass28`.

## Draws and triangles (Auto Low, from the 40 gate-run pairs)

| Scenario | Main | Pass 28 | Pass 27 limit |
| --- | --- | --- | --- |
| Stationary | 86 draws / 91,047 triangles | 86 / 67,899 | ≤ 86 / 67,899 |
| Keyboard walk | 85–86 / 80,059–83,944 | 86 / 73,493–75,007 | ≤ 86 / 75,017 |
| Driving | 49 (39 runs) or 51 (1 run) / 58,311–58,883 | 49 in 40 of 40 runs / 54,805–55,278 | ≤ 49 / 55,278 |

Pass 28 adds no Auto Low triangles or draws over Pass 27. There is no per-frame JavaScript, streaming or GPU work in the diff: the tree shaping is arithmetic inside the existing instanced pools' shaders and the rest is baked tile data.

## Results

### The gate run: 20 valid pairs per order (no pair discarded or replaced)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 28 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 47.7 / 116.7 / 450 | 47.6 / 133.3 / 633 | **MISS** | **MISS** |
| Main first | keyboard walk | 20 | 56.5 / 150.0 / 417 | 53.1 / 133.4 / 567 | pass | **MISS** |
| Main first | driving | 20 | 42.4 / 116.7 / 350 | 40.2 / 100.1 / 283 | pass | pass |
| Candidate first | stationary | 20 | 44.4 / 133.3 / 417 | 43.5 / 133.3 / 550 | pass | **MISS** |
| Candidate first | keyboard walk | 20 | 51.8 / 133.4 / 467 | 52.1 / 133.4 / 533 | **MISS** | **MISS** |
| Candidate first | driving | 20 | 40.1 / 100.1 / 367 | 40.4 / 116.6 / 350 | **MISS** | pass |

Read strictly the gate fails: 3 of 6 cells miss on mean + p95 and 4 of 6 miss on the longest frame. The mean misses are within 0.3 ms; the p95 misses are one 16.7 ms bucket. Pooling both orders (40 pairs per scenario, not the gate result) the candidate is at or below Main on the mean in all three activities (stationary 46.0 → 45.5, walk 54.1 → 52.6, driving 41.2 → 40.3 ms) and on p95 in walk and driving (150.0 → 133.4, 116.6 → 100.1; stationary 133.3 → 133.3). The pooled longest frame is worse for stationary (450 → 633 ms) and walk (467 → 567 ms) and better for driving (367 → 350 ms); these are single frames from a loaded shared box.

### Same-build control: Main against Main (8 pairs per order, one Candidate-first keyboard-walk pair invalid)

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Main again (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 48.1 / 133.3 / 400 | 45.4 / 133.4 / 400 | **MISS** | pass |
| Main first | keyboard walk | 8 | 52.0 / 133.3 / 417 | 53.8 / 150.0 / 483 | **MISS** | **MISS** |
| Main first | driving | 8 | 40.2 / 100.1 / 300 | 39.4 / 100.1 / 283 | **MISS** | pass |
| Candidate first | stationary | 8 | 49.1 / 116.7 / 417 | 44.6 / 116.6 / 233 | pass | pass |
| Candidate first | keyboard walk | 7 | 58.5 / 133.4 / 383 | 59.4 / 133.4 / 417 | **MISS** | **MISS** |
| Candidate first | driving | 8 | 43.0 / 116.7 / 400 | 42.7 / 116.7 / 250 | pass | pass |

The same Main build in the second slot misses in 6 of 12 cells, so the strict single-run criterion cannot be passed reliably on this box; it measures the box, not the code. The gate result above is nonetheless reported as measured: **the performance gate items are not met**.

## Diagnosis

Auto Low draws and triangles are at or under the Pass 27 limits in every run, the candidate's driving draw count was 49 in all 40 runs, and Pass 28 added nothing per frame. The remaining differences are one-bucket p95 and long-frame outliers of the kind the Main-vs-Main control shows on this shared machine (load around 11 on a box with five allowed cores). See [REPLICA-REALISM-PASS-28.md](REPLICA-REALISM-PASS-28.md) for the 51-draw diagnosis. Data: `perf-fin.json`, `perf-ctrl.json` and the `.load` files in `docs/evidence/pass28`.
