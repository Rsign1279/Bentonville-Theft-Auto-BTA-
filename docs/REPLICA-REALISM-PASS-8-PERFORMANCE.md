# Pass 8 Auto Low frame times

Method follows pass 7: 70 m starter Courier drive, keyboard throttle, Auto Low on the staged replica, Chromium SwiftShader (no GPU), `REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48`. Main is `827b401`. Times in ms. Runs were made with nothing else running. Raw JSON: `gallery/realism-pass-8/auto-low-*.json`.

## Results
| Run | Order | Main mean / p95 / max | Pass 8 mean / p95 / max | frames (Main, P8) | metres | draws (Main, P8) | triangles (Main, P8) |
| --- | --- | ---: | ---: | --- | --- | --- | --- |
| fixed-main-first | baseline-first | 49.4 / 133.4 / 233.3 | 43.9 / 116.6 / 200.1 | 91, 101 | 70.2, 70.0 | 53, 53 | 48987, 48434 |
| fixed-cand-first | candidate-first | 40.3 / 100.0 / 166.7 | 47.6 / 133.3 / 150.1 | 110, 96 | 70.2, 70.4 | 53, 53 | 48987, 48433 |
| default-plain | baseline-first | 24.4 / 50.0 / 83.4 | 22.9 / 50.0 / 116.6 | 190, 202 | 70.3, 70.2 | 53, 53 | 48943, 48411 |
| default-traced | baseline-first | 102.4 / 516.7 / 1133.2 | 134.7 / 600.1 / 1983.2 | 69, 60 | 72.6, 71.2 | 53, 53 | 48882, 48401 |

Repeat runs (same method):

| Run | Order | Main mean / p95 / max | Pass 8 mean / p95 / max | frames (Main, P8) | metres | draws (Main, P8) | triangles (Main, P8) |
| --- | --- | ---: | ---: | --- | --- | --- | --- |
| fixed-cand-first-b | candidate-first | 43.6 / 83.4 / 116.7 | 42.7 / 116.7 / 183.3 | 106, 103 | 70.2, 70.6 | 53, 53 | 48943, 48433 |
| fixed-main-first-b | baseline-first | 45.0 / 116.7 / 250.0 | 48.4 / 116.7 / 200.0 | 101, 96 | 70.6, 70.7 | 53, 53 | 48987, 48434 |
| default-plain-cand-first | candidate-first | 32.9 / 83.4 / 250.0 | 32.2 / 116.6 / 216.7 | 146, 145 | 75.2, 71.1 | 55, 53 | 49040, 48411 |

## Reading the numbers (honest)
- Every non-traced run has a mean well under the 92 ms budget (Main and Pass 8 alike, 23–49 ms). The traced diagnostic run (Chromium tracing plus GL timing) is far slower for both builds (Main 102.4, Pass 8 134.7 ms mean), so it cannot be held to the 92 ms budget; tracing overhead dominates. That run was not repeated.
- Pass 8 submits about 1% fewer triangles than Main (48.4k vs 49.0k) with the same draw count (53), so geometry cost did not grow on Low. The pass-8 Low path adds no per-frame work apart from an 8-instance hat draw for ambient walkers on baked rigs and the XNA shader (distant terrain only).
- **p95 is not cleanly "no worse than Main."** Results depend on page order: in the candidate-first runs Pass 8 p95 was higher than Main (133.3 vs 100.0, 116.7 vs 83.4, 116.6 vs 83.4); in the Main-first runs Pass 8 was lower or equal (116.6 vs 133.4, 116.7 vs 116.7, 50.0 vs 50.0). The page that runs second is consistently the faster one regardless of build, which is what the pass 7 controls also showed (up to 50 ms p95 between two pages of the same build on this shared box). A candidate-first penalty on the first page cannot be separated from a real regression with these samples; I found no code cause (see below) but cannot claim the p95 criterion is met.
- Code audit (Node CPU harness, `cpu-bench.mjs`, low-software): identical submitted draws and triangles; per-frame CPU on drive-straight up about 0.1 ms. Characters, wardrobe, parked-artwork variants, street dressing, roof structures and ground shader additions are gated away from Low. `ReplicaSoftwareScenery` submits 9% fewer indices but performs more index uploads over a 70 m drive (55 vs 21); a test now locks the budget. Hysteresis on those uploads is a possible follow-up.
