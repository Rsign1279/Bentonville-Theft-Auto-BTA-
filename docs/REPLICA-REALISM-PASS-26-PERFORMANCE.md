# Replica realism pass 26 performance

Auto Low (`REPLICA_PRESET=auto`, compact software renderer on Chromium SwiftShader, 960 × 540, no hardware GPU), Main `76286da` against this branch's Vercel-style build (`VERCEL=1 vite build`) served by `vite preview`, both previews run side by side from the same box. Method is unchanged from Passes 24 and 25: `tools/bench-replica.mjs` with a fresh browser for each side of each pair, 48 stationary frames, a 70 m driving route and a 14 m keyboard walk on the surveyed sidewalk (a walk is valid only with more than 30 frames and a sidewalk endpoint check), CPU affinity `taskset -c 0-4` for the whole process, both launch orders, and the box load average recorded before and after every pair (`p26perf-*.load`; load1 averaged 11.8 over the gate run and the rerun, maximum 14.9). Pass 26 changes no code that runs per frame, so the question the benchmark answers is whether re-encoded colour data and a baked colour stretch cost anything. Numbers are mean / p95 / longest frame in ms over all frames pooled across the valid pairs.

## Draws and triangles (Auto Low, from the 40 gate-run pairs)

| Scenario | Main | Pass 26 | Pass 25 limit |
| --- | --- | --- | --- |
| Stationary | 86 draws / 91,047 triangles | 86 / 67,899 | ≤ 86 / 67,899 |
| Keyboard walk | 85–86 / 80,059–83,944 | 86–87 / 73,596–77,588 | ≤ 86 / 75,017 |
| Driving | 49 / 58,412–58,883 | 49 / 55,082–55,278 | ≤ 49 / 55,278 |

Stationary and driving are at or under the Pass 25 limit in every run. In the keyboard walk, 39 of 40 runs are within 86 draws and 75,017 triangles (median 74,624); one run reached 87 draws and 77,588 triangles. The static content did not change (stationary triangles are identical to Pass 25), and walk counts depend on which pedestrians and cars the route meets: Pass 24's own runs spanned 73,493–77,576, and Main's walk counts spanned 80,059–83,944 in the same pairs. I report it as a single run over the Pass 25 limit, not as unchanged.

## Results

### The gate run: first 20 valid pairs per order

| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 26 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 42.9 / 133.3 / 683 | 44.8 / 133.3 / 483 | **MISS** | pass |
| Main first | keyboard walk | 19 | 51.8 / 149.9 / 633 | 49.9 / 133.5 / 500 | pass | pass |
| Main first | driving | 20 | 38.9 / 100.1 / 283 | 38.4 / 100.0 / 267 | pass | pass |
| Candidate first | stationary | 20 | 46.6 / 150.0 / 450 | 45.8 / 133.4 / 483 | pass | **MISS** |
| Candidate first | keyboard walk | 19 | 52.6 / 150.0 / 817 | 51.6 / 150.0 / 567 | pass | pass |
| Candidate first | driving | 20 | 39.9 / 116.6 / 333 | 37.3 / 100.0 / 300 | pass | pass |

### Independent rerun, 20 pairs per order


| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 26 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 20 | 44.9 / 133.2 / 533 | 41.6 / 116.6 / 400 | pass | pass |
| Main first | keyboard walk | 20 | 51.5 / 149.9 / 533 | 51.5 / 150.0 / 600 | **MISS** | **MISS** |
| Main first | driving | 20 | 38.5 / 116.6 / 300 | 37.8 / 100.0 / 333 | pass | **MISS** |
| Candidate first | stationary | 20 | 43.0 / 133.3 / 500 | 41.8 / 116.7 / 400 | pass | pass |
| Candidate first | keyboard walk | 19 | 51.6 / 133.4 / 483 | 52.0 / 150.0 / 517 | **MISS** | **MISS** |
| Candidate first | driving | 20 | 38.7 / 100.0 / 267 | 38.0 / 100.1 / 283 | **MISS** | **MISS** |

### Pooled, both runs (40 pairs per order)


| Order | Scenario | Valid pairs | Main (mean / p95 / longest) | Pass 26 (mean / p95 / longest) | Mean + p95 | Longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 40 | 43.9 / 133.3 / 683 | 43.2 / 116.7 / 483 | pass | pass |
| Main first | keyboard walk | 39 | 51.6 / 149.9 / 633 | 50.7 / 149.9 / 600 | pass | pass |
| Main first | driving | 40 | 38.7 / 100.1 / 300 | 38.1 / 100.0 / 333 | pass | **MISS** |
| Candidate first | stationary | 40 | 44.8 / 133.4 / 500 | 43.8 / 133.2 / 483 | pass | pass |
| Candidate first | keyboard walk | 38 | 52.1 / 150.0 / 817 | 51.8 / 150.0 / 567 | pass | pass |
| Candidate first | driving | 40 | 39.3 / 100.0 / 333 | 37.7 / 100.0 / 300 | pass | pass |

**Reading the cells strictly.** In the gate run one mean-and-p95 cell misses (Main first, stationary: mean 42.9 → 44.8 ms; p95 equal at 133.3) and one longest-frame cell misses (Candidate first, stationary: 450 → 483 ms, one 33 ms frame bucket). In the independent rerun the keyboard walk and driving cells miss in several places by a p95 bucket (150.0 against 149.9) or a mean difference of 0.4 ms. Pooled over 40 pairs per order, all six mean and p95 cells are at or below Main and five of six longest-frame cells are at or below Main; the sixth (Main first, driving: 300 → 333 ms) is one frame bucket. By the brief's strict rule (20 valid pairs per order, every cell at or below Main) the gate is **not met**; pooled it is met for mean and p95 and missed by one bucket for one longest frame.

### Same-build control (Main against Main, 8 pairs per order)

| Order | Scenario | Valid pairs | Slot 1 (mean / p95 / longest) | Slot 2 (mean / p95 / longest) | Slot 2 mean + p95 | Slot 2 longest |
| --- | --- | ---: | --- | --- | --- | --- |
| Main first | stationary | 8 | 47.0 / 133.4 / 367 | 43.6 / 133.2 / 400 | pass | **MISS** |
| Main first | keyboard walk | 8 | 51.7 / 133.4 / 450 | 48.7 / 133.4 / 417 | pass | pass |
| Main first | driving | 8 | 39.3 / 116.6 / 267 | 37.3 / 100.0 / 233 | pass | pass |
| Candidate first | stationary | 8 | 44.6 / 133.3 / 317 | 44.9 / 116.8 / 333 | **MISS** | **MISS** |
| Candidate first | keyboard walk | 8 | 51.7 / 150.0 / 417 | 51.1 / 149.9 / 550 | pass | **MISS** |
| Candidate first | driving | 8 | 40.3 / 116.6 / 250 | 39.5 / 116.7 / 250 | **MISS** | pass |


Identical code produces the same kind of misses: slot 2 is 3.4 ms faster in one cell and 0.3 ms slower in another, with longest-frame differences of 33–133 ms in either direction. A 2 ms pooled mean difference on 20 pairs is inside that spread. The p95 values sit on 16.7 ms frame buckets (100.0, 116.7, 133.3, 150.0), so a single bucket is a 12–17% change in the statistic.

## Keyboard-walk longest-frame tail: diagnosis

Pass 25 missed this tail in both orders (433 → 500 ms and 467 → 600 ms). The brief asked what causes the single 500–600 ms walk frames. I instrumented the walk (`REPLICA_BENCH_DIAGNOSTICS=1` with per-frame upload logging, `p26diag.sh`, evidence in `docs/evidence/pass26/walk-diagnosis.json`) and ran three Main/candidate pairs at load 7–11, then one pair under a Chromium trace with V8 GC events.

- **Shader or program compiles:** none. Zero `compileShader`, `linkProgram` or program-info events during the walk, on either build.
- **Texture upload:** none. No `texImage2D`/`texSubImage2D`/compressed uploads in the sampled window.
- **Geometry upload / tile streaming:** six `bufferData` calls and 476 `bufferSubData` calls totalling 1–12 ms across the whole 48-frame walk, on both builds. That is the per-frame instance and actor buffer refresh, not a tile load.
- **GC:** one major collection in the traced run, 6.0 ms (Pass 26) and 7.1 ms (Main). Background marking and sweeping run off the main thread.
- **What the long frames are:** each of the three longest frames on each build coincides with one or two main-thread long tasks of 50–340 ms and a long animation frame of the same length. They are single render-submission tasks inside the SwiftShader-bound frame (Pass 25's profile put the frame at 57% native, 29% idle, 12% JS), stretched when the box's CPU is contended.

In these three diagnostic pairs the candidate's longest walk frame was 150, 100 and 200 ms against Main's 117, 283 and 367 ms. In the gate run the walk tails were 633 → 500 ms (Main first) and 817 → 567 ms (candidate first), and in the rerun 533 → 600 and 483 → 517 ms; the same-build control gave 450 → 417 and 417 → 550 ms. **I found no cause on the content side and changed nothing to address it**, so the improvement in the gate run is not a fix: Main's own tails were longer in that run than in Pass 25's. Reported strictly, the six longest-frame cells of the gate run are: stationary 683 → 483 (pass) and 450 → 483 (miss), walk 633 → 500 (pass) and 817 → 567 (pass), driving 283 → 267 (pass) and 333 → 300 (pass); pooled over 40 pairs, five of six pass and Main-first driving misses (300 → 333).

Files: `docs/evidence/pass26/perf-fin.json`, `perf-fin2.json`, `perf-pool.json`, `perf-ctrl.json`; logs and load files `p26perf-*.log` / `.load` in the work directory.
