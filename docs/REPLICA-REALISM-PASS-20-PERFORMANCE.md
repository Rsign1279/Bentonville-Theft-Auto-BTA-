# Replica realism pass 20 performance

Main is `76286da67eade79cadaac3d9132a7de85345f4f6`. The runner uses the Pass 19 route and harness settings. It starts a fresh Chromium process for each arm, with CPU affinity 0–4 under a four-CPU quota, SwiftShader, a 960 × 540 viewport and a 384 × 216 Auto Low draw buffer. Each arm samples 48 stationary intervals, the surveyed 14 m keyboard sidewalk, and the same 70 m mounted Courier drive. A keyboard run qualifies with more than 30 intervals, matched endpoints and less than 1.5 m cross-track error. Short samples remain visible in each table. Frame times use arithmetic mean and nearest-rank p95.

There is no `/dev/dri` or NVIDIA device exposed in the workspace. The graphics traces in this report use software. The stretch above 70 m sampled in some rows reflects overshooting the trigger distance by one render frame. The route and controls are fixed.

## Identical-build control

Both arms loaded the same verified Main bundle. Four pairs ran per launch order before the candidate was built. Because those runs showed large swings, the comparison added two pairs per order, for 12 Main-versus-Main drives total. The control labels identify timing slots, and each slot ran the same code. Signed changes are the second data column minus the first, independent of physical launch order. A 0.05 ms counting threshold treats differences that round to zero as ties. This threshold describes the spread. Qualification compares the measured per-order means and p95s.

| Launch order and pair | Main mean / p95 / max | Comparison mean / p95 / max | Δ mean / p95 / max |
| --- | ---: | ---: | ---: |
| matched-1-baseline-first | 70.6 / 133.4 / 200.0 | 77.8 / 183.4 / 366.6 | 7.2 / 50.0 / 166.6 |
| matched-2-baseline-first | 113.7 / 233.4 / 299.9 | 68.4 / 116.7 / 166.8 | -45.3 / -116.7 / -133.1 |
| matched-3-baseline-first | 65.7 / 116.7 / 183.4 | 69.7 / 183.3 / 199.9 | 4.0 / 66.6 / 16.5 |
| matched-4-baseline-first | 58.8 / 116.6 / 166.7 | 105.0 / 233.3 / 316.6 | 46.3 / 116.7 / 149.9 |
| matched-5-baseline-first | 62.4 / 100.1 / 200.1 | 77.3 / 133.3 / 416.8 | 14.9 / 33.2 / 216.7 |
| matched-6-baseline-first | 63.6 / 116.6 / 150.0 | 71.3 / 116.7 / 266.7 | 7.7 / 0.1 / 116.7 |
| matched-1-candidate-first | 64.4 / 100.0 / 233.3 | 61.3 / 133.3 / 150.0 | -3.0 / 33.3 / -83.3 |
| matched-2-candidate-first | 72.0 / 133.3 / 150.1 | 64.3 / 150.0 / 216.6 | -7.7 / 16.7 / 66.5 |
| matched-3-candidate-first | 74.9 / 166.6 / 300.0 | 70.7 / 150.0 / 183.4 | -4.2 / -16.6 / -116.6 |
| matched-4-candidate-first | 68.7 / 133.3 / 216.6 | 68.9 / 116.7 / 233.3 | 0.3 / -16.6 / 16.7 |
| matched-5-candidate-first | 72.4 / 133.4 / 166.7 | 77.8 / 133.4 / 366.6 | 5.4 / 0.0 / 199.9 |
| matched-6-candidate-first | 87.7 / 200.0 / 283.3 | 115.4 / 233.4 / 366.6 | 27.7 / 33.4 / 83.3 |

| Launch order | Metric | Signed Δ range | Median Δ | Slower / tied / faster | Outside Main control spread |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline-first | Mean | -45.3 to +46.3 | +7.4 | 5 / 0 / 1 | — |
| baseline-first | p95 | -116.7 to +116.7 | +41.6 | 5 / 0 / 1 | — |
| baseline-first | Longest frame | -133.1 to +216.7 | +133.3 | 5 / 0 / 1 | — |
| candidate-first | Mean | -7.7 to +27.7 | -1.4 | 3 / 0 / 3 | — |
| candidate-first | p95 | -16.6 to +33.4 | +8.4 | 3 / 1 / 2 | — |
| candidate-first | Longest frame | -116.6 to +199.9 | +41.6 | 4 / 0 / 2 | — |

Across both orders, the second physical launch had the slower mean in eight of 12 pairs and the slower p95 and longest frame in seven of 12 each. Main-first identical-code longest frames swung from −133.1 to +216.7 ms. The two launch orders have different observed ranges. These are the results of 12 comparisons, with no confidence or prediction interval implied.

[All control pairs, scene intervals and route checks](evidence/pass20/main-control.json)

### Stationary, keyboard and driving timings

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Main control.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 74.3 / 133.3 → 95.1 / 216.6 | 90.2 / 216.8 → 71.5 / 116.6 | 70.6 / 133.4 → 77.8 / 183.4 | +7.2 / +50.0 |
| 1, Main control first | 65.3 / 116.6 → 74.7 / 116.7 | 66.7 / 100.0 → 70.3 / 99.9 | 64.4 / 100.0 → 61.3 / 133.3 | -3.0 / +33.3 |
| 2, Main first | 69.1 / 83.4 → 65.3 / 83.4 | 104.7 / 233.3 → 67.3 / 100.0 | 113.7 / 233.4 → 68.4 / 116.7 | -45.3 / -116.7 |
| 2, Main control first | 81.2 / 150.0 → 63.2 / 83.4 | 109.4 / 249.9 → 63.6 / 100.0 | 72.0 / 133.3 → 64.3 / 150.0 | -7.7 / +16.7 |
| 3, Main first | 79.2 / 200.0 → 84.0 / 116.7 | 82.5 / 150.0 → 85.4 / 150.1 | 65.7 / 116.7 → 69.7 / 183.3 | +4.0 / +66.6 |
| 3, Main control first | 84.7 / 216.7 → 112.5 / 216.7 | 84.1 / 149.9 → 75.0 / 133.4 | 74.9 / 166.6 → 70.7 / 150.0 | -4.2 / -16.6 |
| 4, Main first | 86.1 / 166.6 → 93.4 / 183.4 | 74.1 / 133.4 → 111.5 / 250.0 | 58.8 / 116.6 → 105.0 / 233.3 | +46.3 / +116.7 |
| 4, Main control first | 75.7 / 133.3 → 69.4 / 100.1 | 84.1 / 133.3 → 100.5 / 233.3 | 68.7 / 133.3 → 68.9 / 116.7 | +0.3 / -16.6 |
| 5, Main first | 66.3 / 116.7 → 90.6 / 233.3 | 67.9 / 116.7 → 71.1 / 99.9 | 62.4 / 100.1 → 77.3 / 133.3 | +14.9 / +33.2 |
| 5, Main control first | 87.5 / 150.0 → 123.3 / 283.3 | 88.9 / 183.2 → 224.6 / 633.2 (excluded) | 72.4 / 133.4 → 77.8 / 133.4 | +5.4 / +0.0 |
| 6, Main first | 65.3 / 83.4 → 140.6 / 233.4 | 67.6 / 100.1 → 99.5 / 316.7 | 63.6 / 116.6 → 71.3 / 116.7 | +7.7 / +0.1 |
| 6, Main control first | 100.3 / 199.9 → 79.5 / 116.7 | 76.3 / 150.0 → 82.9 / 133.4 | 87.7 / 200.0 → 115.4 / 233.4 | +27.7 / +33.4 |
| **All valid pairs pooled** | 77.9 / 150.0 → 91.0 / 200.0 | 80.4 / 150.0 → 79.4 / 150.0 | 70.9 / 149.9 → 74.8 / 166.6 | +4.7 / +24.9 median |
| Main first pooled | 73.4 / 133.3 → 94.8 / 216.6 | 79.1 / 133.4 → 81.7 / 150.1 | 69.1 / 133.4 → 76.6 / 183.3 | +7.4 / +41.6 median |
| Main control first pooled | 82.5 / 166.6 → 87.1 / 200.0 | 82.0 / 150.0 → 76.7 / 149.9 | 72.7 / 150.1 → 73.2 / 150.0 | -1.4 / +8.4 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 6 valid stationary, 6 valid keyboard walk, 6 valid driving pairs.
- Main control first — 6 valid stationary, 5 valid keyboard walk, 6 valid driving pairs.

Excluded samples and reasons

- 5, Main control first. Keyboard walk — Main control produced 19 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 81.0 / 150.0 → 84.8 / 183.3 |
| Main first | 79.1 / 133.4 → 81.7 / 150.1 |
| Main control first | 83.1 / 150.0 → 88.0 / 216.6 |

## Earlier trace and changes under test

Pass 19’s 450 ms frame overlapped a 387.3 ms Chromium swap with 1.26 ms of thread CPU. Renderer trace checkpoints retained the same resident tile levels and default framebuffer, 53 reachable textures, and no shader, viewport or texture upload in that interval. Main also had a 244.8 ms swap consuming 1.53 ms of thread CPU. The prior Pass 15 renderer and desynchronized-canvas controls split by launch order. [Pass 19 diagnostic record](REPLICA-REALISM-PASS-19-PERFORMANCE.md)

The Pass 20 changes remove repeated frustum tests for wholly contained parked rows and edge-tested foliage, avoid the unused ordinary frustum on the guarded Low pass, and skip reapplying settled daytime lighting. Exact parked selection still uses the original source transforms, order and lease masks. Detailed tiles, people and sidewalk art remain above Auto Low. No route, collision, FX budget, browser flags or drawing-buffer changes enter the qualification.

## Main versus Pass 20 qualification

The exact Pass 20 runtime is `d82652473e1a9ad40edc4b821845ebfd05facc4c`. All 12 drive pairs and 12 stationary pairs qualified. The keyboard walk qualified in four Main-first and five Pass-20-first pairs. All three short walks finished the route, and their intervals stay in the raw receipt and inclusive table.

| Launch order | Scenario | Valid pairs | Main mean / p95 | Pass 20 mean / p95 | Within Main |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 6 | 84.0 / 150.0 | 87.1 / 166.7 | No |
| Main first | Keyboard walk | 4 | 81.8 / 150.1 | 76.0 / 149.9 | Yes |
| Main first | Driving | 6 | 76.1 / 183.4 | 82.2 / 250.0 | No |
| Pass 20 first | Stationary on foot | 6 | 83.4 / 200.0 | 68.3 / 116.7 | Yes |
| Pass 20 first | Keyboard walk | 5 | 72.9 / 133.4 | 74.3 / 150.0 | No |
| Pass 20 first | Driving | 6 | 70.9 / 150.1 | 68.4 / 183.3 | No |
| Both pooled | Stationary on foot | 12 | 83.7 / 166.7 | 77.7 / 166.6 | Yes |
| Both pooled | Keyboard walk | 9 | 76.6 / 149.9 | 75.0 / 149.9 | Yes |
| Both pooled | Driving | 12 | 73.4 / 166.7 | 74.6 / 216.6 | No |

Per-order mean and p95 gate **missed**.

The driving p95 rose from 183.4 to 250.0 ms with Main first and from 150.1 to 183.3 ms with Pass 20 first. Overall driving p95 went from 166.7 to 216.6 ms and the longest frame rose from 366.6 to 666.6 ms. The longest frame was slower in six of six Main-first pairs and five of six Pass-20-first pairs. Five of the six Pass-20-first p95s were slower. In both orders, some p95 and longest-frame changes exceeded the corresponding positive control extremes. The control’s timing variation is real, and the candidate’s upper tail still falls outside it. The PR stays draft.

| Launch order and pair | Main mean / p95 / max | Comparison mean / p95 / max | Δ mean / p95 / max |
| --- | ---: | ---: | ---: |
| matched-1-baseline-first | 73.8 / 183.4 / 233.4 | 63.2 / 133.4 / 333.4 | -10.5 / -50.0 / 100.0 |
| matched-2-baseline-first | 58.5 / 116.7 / 166.8 | 71.9 / 166.6 / 349.9 | 13.3 / 49.9 / 183.1 |
| matched-3-baseline-first | 101.1 / 233.3 / 266.7 | 150.0 / 483.4 / 516.7 | 48.9 / 250.1 / 250.0 |
| matched-4-baseline-first | 73.6 / 183.3 / 200.0 | 56.0 / 83.4 / 333.3 | -17.6 / -99.9 / 133.3 |
| matched-5-baseline-first | 78.7 / 166.6 / 216.8 | 73.2 / 133.4 / 383.3 | -5.5 / -33.2 / 166.5 |
| matched-6-baseline-first | 82.4 / 200.0 / 283.3 | 159.1 / 366.7 / 516.7 | 76.7 / 166.7 / 233.4 |
| matched-1-candidate-first | 57.8 / 116.7 / 150.1 | 60.0 / 133.3 / 316.6 | 2.2 / 16.6 / 166.5 |
| matched-2-candidate-first | 87.0 / 183.4 / 366.6 | 63.9 / 216.7 / 433.3 | -23.1 / 33.3 / 66.7 |
| matched-3-candidate-first | 77.9 / 166.6 / 333.4 | 61.5 / 133.3 / 300.0 | -16.4 / -33.3 / -33.4 |
| matched-4-candidate-first | 61.6 / 116.7 / 133.4 | 67.7 / 183.3 / 350.0 | 6.0 / 66.6 / 216.6 |
| matched-5-candidate-first | 59.3 / 100.0 / 183.3 | 62.7 / 216.7 / 333.3 | 3.4 / 116.7 / 150.0 |
| matched-6-candidate-first | 99.3 / 233.4 / 333.4 | 112.3 / 333.3 / 666.6 | 13.0 / 99.9 / 333.2 |

| Launch order | Metric | Signed Δ range | Median Δ | Slower / tied / faster | Outside Main control spread |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline-first | Mean | -17.6 to +76.7 | +3.9 | 3 / 0 / 3 | 2 |
| baseline-first | p95 | -99.9 to +250.1 | +8.3 | 3 / 0 / 3 | 2 |
| baseline-first | Longest frame | +100.0 to +250.0 | +174.8 | 6 / 0 / 0 | 2 |
| candidate-first | Mean | -23.1 to +13.0 | +2.8 | 4 / 0 / 2 | 2 |
| candidate-first | p95 | -33.3 to +116.7 | +50.0 | 5 / 0 / 1 | 4 |
| candidate-first | Longest frame | -33.4 to +333.2 | +158.3 | 5 / 0 / 1 | 2 |


### Full matched scene results

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 20.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 101.4 / 166.7 → 64.6 / 100.0 | 79.9 / 133.4 → 85.0 / 150.0 | 73.8 / 183.4 → 63.2 / 133.4 | -10.5 / -50.0 |
| 1, Pass 20 first | 64.6 / 83.4 → 61.1 / 100.0 | 64.5 / 83.4 → 86.2 / 150.0 | 57.8 / 116.7 → 60.0 / 133.3 | +2.2 / +16.6 |
| 2, Main first | 63.9 / 116.6 → 87.8 / 200.1 | 103.0 / 183.3 → 76.7 / 133.4 | 58.5 / 116.7 → 71.9 / 166.6 | +13.3 / +49.9 |
| 2, Pass 20 first | 77.4 / 200.0 → 63.9 / 116.7 | 103.3 / 250.1 → 63.0 / 83.4 | 87.0 / 183.4 → 63.9 / 216.7 | -23.1 / +33.3 |
| 3, Main first | 72.2 / 116.5 → 94.4 / 183.4 | 126.8 / 216.7 → 105.6 / 233.4 (excluded) | 101.1 / 233.3 → 150.0 / 483.4 | +48.9 / +250.1 |
| 3, Pass 20 first | 153.5 / 283.4 → 70.5 / 150.0 | 218.3 / 466.6 → 66.3 / 100.0 (excluded) | 77.9 / 166.6 → 61.5 / 133.3 | -16.4 / -33.3 |
| 4, Main first | 75.0 / 133.3 → 80.9 / 133.4 | 84.5 / 283.3 → 72.2 / 116.7 | 73.6 / 183.3 → 56.0 / 83.4 | -17.6 / -99.9 |
| 4, Pass 20 first | 64.9 / 100.1 → 77.8 / 166.7 | 68.0 / 100.0 → 87.5 / 183.3 | 61.6 / 116.7 → 67.7 / 183.3 | +6.0 / +66.6 |
| 5, Main first | 87.2 / 166.7 → 63.2 / 116.7 | 67.3 / 116.6 → 71.4 / 116.7 | 78.7 / 166.6 → 73.2 / 133.4 | -5.5 / -33.2 |
| 5, Pass 20 first | 63.5 / 99.9 → 70.8 / 150.0 | 64.5 / 116.6 → 67.6 / 116.7 | 59.3 / 100.0 → 62.7 / 216.7 | +3.4 / +116.7 |
| 6, Main first | 104.2 / 166.6 → 131.9 / 216.7 | 85.3 / 166.6 → 178.2 / 466.6 (excluded) | 82.4 / 200.0 → 159.1 / 366.7 | +76.7 / +166.7 |
| 6, Pass 20 first | 76.7 / 150.0 → 65.6 / 83.4 | 74.8 / 150.1 → 73.4 / 166.7 | 99.3 / 233.4 → 112.3 / 333.3 | +13.0 / +99.9 |
| **All valid pairs pooled** | 83.7 / 166.7 → 77.7 / 166.6 | 76.6 / 149.9 → 75.0 / 149.9 | 73.4 / 166.7 → 74.6 / 216.6 | +2.8 / +41.6 median |
| Main first pooled | 84.0 / 150.0 → 87.1 / 166.7 | 81.8 / 150.1 → 76.0 / 149.9 | 76.1 / 183.4 → 82.2 / 250.0 | +3.9 / +8.3 median |
| Pass 20 first pooled | 83.4 / 200.0 → 68.3 / 116.7 | 72.9 / 133.4 → 74.3 / 150.0 | 70.9 / 150.1 → 68.4 / 183.3 | +2.8 / +50.0 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 6 valid stationary, 4 valid keyboard walk, 6 valid driving pairs.
- Pass 20 first — 6 valid stationary, 5 valid keyboard walk, 6 valid driving pairs.

Excluded samples and reasons

- 3, Main first. Keyboard walk — Main produced 28 intervals (requires >30).
- 3, Pass 20 first. Keyboard walk — Main produced 20 intervals (requires >30).
- 6, Main first. Keyboard walk — Pass 20 produced 23 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 85.8 / 183.2 → 80.6 / 166.6 |
| Main first | 87.6 / 183.3 → 89.9 / 200.0 |
| Pass 20 first | 84.2 / 166.7 → 72.9 / 133.3 |

[All Pass 20 matched frame intervals, initial poses and route checks](evidence/pass20/qualification.json)

## Presentation trace

These two fresh-process pairs used Chromium tracing, a V8 CPU profile, and WebGL probes. They are separate from qualification. The profile run retained a 24-interval Main walk from the Main-first pair, omitted from that run’s qualifying walk pool. Both profiled drives in that pair completed.

| Launch order | Main drive mean / p95 / max | Pass 20 drive mean / p95 / max | Longest Main swap wall / thread CPU | Longest Pass 20 swap wall / thread CPU |
| --- | ---: | ---: | ---: | ---: |
| Main first | 100.0 / 216.7 / 466.7 | 83.0 / 283.3 / 333.3 | 471.31 / 1.41 | 307.97 / 1.38 |
| Pass 20 first | 155.9 / 550.0 / 633.3 | 85.8 / 299.9 / 316.7 | 629.42 / 13.84 | 312.56 / 1.56 |

The worst traced waits sat inside Chromium’s output-surface post-submit swap step. The candidate’s 307.97 ms swap contained a 307.85 ms post-submit step. Viz began the acknowledgment about 0.07 ms after the finish step ended. Main showed the same ordering during the 629.42 ms swap. Candidate intervals of 333.3 ms and 300.0 ms included 276.6 and 291.1 ms of sampled V8 idle time respectively. The driver and browser worker stage behind the output-surface wait remains unresolved. The initial Linux sampler assigned some `/proc` counters to timestamps taken before process discovery had finished. Its thread-time correlations are excluded. The Chromium events come from the trace clock and retain their reported wall and thread CPU times.

All four profiled drives kept 384 × 216 buffers, identical WebGL attributes and 53 reachable textures estimated at 21,550,001 bytes. Only the default framebuffer received draws and each drive retained the same near and far tiles at the measured endpoints. The probes recorded no texture uploads, shader operations or viewport changes inside the measured drives. All four drives allocated the same 18 small buffers and 25,780 bytes. Pass 20 uploaded fewer matrix bytes per measured frame, about 3,282 → 2,302 in the Main-first profile and 3,994 → 2,339 in the reverse. Candidate slow intervals occurred near the start and near the end of the route. Neither sampled tile changes nor a repeated route location accounts for both. The instrumented result shows long waits on either build, while the uninstrumented qualification still shows the candidate’s worse upper tail.

[Frame trace and CPU profile summary](evidence/pass20/drive-trace.json) · [Output-surface and Viz event timings](evidence/pass20/presentation-stages.json) · [WebGL context, render counts and residency](evidence/pass20/presentation-context.json)

### GPU-process scheduler repeat

A separate fresh Main-first pair registered the GPU-process ID through Chromium before tracing and sampled Linux thread counters about every 50 ms. Read timestamps bracket the actual counter reads. It recorded 84.6 / 150.1 / 266.6 ms on Main and 75.4 / 200.0 / 333.3 ms on Pass 20, in mean / p95 / maximum order. The candidate’s longest swap covered 311.84 ms, with 0.67 ms on the Chrome GPU main thread. Inside that swap, the scheduler samples span 257.61 ms with read brackets at most 3.08 ms wide. One unnamed GPU-process worker used 234.07 ms of CPU and accrued 19.22 ms of runnable queue wait inside the bracket. On Main, four samples across 164.35 ms of its 237.11 ms swap showed GPU-process work shared among several workers. These are per-thread counters, and the workers can run concurrently.

The GPU main thread can wait while software graphics work continues in other threads. This repeat narrowed an observed candidate stall to active GPU-process worker execution during post-submit. It did not identify the native function or frame submission responsible for the heavier qualification tail. The repeat kept the same 18 buffer allocations and all the same traced resident tiles. A symbolized SwiftShader worker trace or a matched hardware GPU run would help connect the wait to a pipeline stage below Chromium’s public trace. [Scheduler repeat and event timings](evidence/pass20/scheduler-repeat.json)

## Chase views and local Ultra attempt

The first valid Auto Low pair’s chase endpoints matched within 0.007 m. The nearby street envelope, roof edges, trees and intersection furniture are visible in both frames. Main submitted 49 draws and 58,855 triangles in the captured scene. Pass 20 submitted 48 draws and 34,176 triangles. [Auto Low chase views](../gallery/realism-pass-20/driving/)

An exploratory 70 m Ultra drive beside the Square arcade on the prior Pass 19 build reached the distance but deviated 2.57 m from the matched lane. The 1.5 m cross-track limit rejected the sample before a candidate arm. Its frames are retained separately and make no timing comparison. [Rejected Ultra route](evidence/pass20/square-ultra-rejected.json)

The retry used a 44 m westbound segment beside the arcade on High, from the same surveyed lanes in both builds (`29440,29438,29436,25882,25884,25886`). Both arms used 528 × 297 SwiftShader at 15:51 in a 960 × 540 viewport. Each order matched its endpoints within the route limit and stayed inside the lane. Each arm sampled 14 intervals. The High run compares the full Pass 19 and Pass 20 runtimes, including their detailed art, on this local route. It supplies a small stress sample, separate from Auto Low qualification.

| Launch order | Pass 19 mean / p95 | Pass 20 mean / p95 |
| --- | ---: | ---: |
| Pass 19 first | 1,732.1 / 1,899.9 ms | 1,776.1 / 2,299.9 ms |
| Pass 20 first | 1,004.7 / 1,199.9 ms | 1,365.4 / 1,900.0 ms |

The recreated arcade’s shelves and coated panes are visible on the right in the matched chase shots. Both High pairs ran slower on Pass 20 in this software capture. The gallery keeps the matched artwork and the PR remains draft. [High chase captures](../gallery/realism-pass-20/driving/) · [Pass 19 first data](evidence/pass20/square-high-pass19-first.json) · [Pass 20 first data](evidence/pass20/square-high-pass20-first.json)
