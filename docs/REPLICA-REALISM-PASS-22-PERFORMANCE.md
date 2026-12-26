# Replica realism pass 22 performance

Main is `76286da`. The exact Pass 21 recheck uses `60255a2`, whose production runtime is `2063ee3`. The initial Pass 22 runtime is `0a2ac5c`. The corrected production runtime is `212a4a0`. Each arm starts a fresh Chromium 156.0.8078.79 process with ANGLE Vulkan SwiftShader, affinity 0–4 and a four-CPU quota. The viewport is 960 × 540 and Auto resolves to Low at a 384 × 216 drawing buffer. The scored harness uses the native stationary pose, 14 m of real keyboard walking on surveyed sidewalk 12289, and 70 m of real keyboard throttle. It takes the screenshot before the 48-interval stationary slice. P95 is nearest rank over all accepted individual intervals. The paired median is calculated from each pair's separately calculated p95 difference.

Pass 22 changes the detailed art and capture tooling. The mounted-only parked-buffer decision, compact traversal, far viewport logic, shallow slope proof, world-space camera and stream water visibility are the Pass 21 code. The bakes are skipped by Auto Low on the scored scenes. The archived base meshes, terrain, physics and collision data are byte-identical. The detailed shaders reuse their existing passes and texture payloads.

## Stationary recheck

The historic Main-first Pass 21 stationary result was 100.0 → 116.7 ms p95 with a paired median of 0.0. The same-harness Main-versus-Main control showed a Main-first paired p95 range of −83.3 to +150.0 ms with a median of +50.05 ms. In reverse order the range was −83.2 to +133.3 ms with a median of −16.60 ms. This was the same workspace, machine allocation, pinned Main bundle and harness, so the original 12 control pairs are retained. [Main A/A intervals](evidence/pass20/main-control.json)

All sixteen fresh pairs qualified for stationary and driving. Main-first stationary mean / p95 went from 80.8 / 149.9 to 74.6 / 133.3 ms. With Pass 21 first it went from 79.6 / 133.4 to 68.1 / 116.7 ms. Median paired changes were +8.3 and 0.0 ms. The two orders had five and two higher per-pair p95 values. The largest positive difference was +66.6 and +33.3 ms respectively, within the positive same-build control range. The published Pass 21 Main-first stationary miss did not repeat. One Main-first branch sidewalk took only 26 render intervals, so that walk was excluded from qualification and retained in the inclusive walk tally. The exact same Pass 21 binary missed the drive mean and p95 gate in both orders of this recheck. That repeat matters when interpreting the variability of the current measurements. [Fresh Pass 21 recheck intervals](evidence/pass22/pass21-recheck.json)

Stationary draw count stays at 86, while submitted triangles on the exact recheck fall from 91,047 to 67,899. The stationary camera normally reuses its cached index buffers. The mounted parked buffer choice is inactive while on foot. Stream-owned water visibility does not enable a Low water optics pass. A prior native stationary capture pair was byte-identical despite the triangle reduction. [Pass 21 qualification and frame diagnostics](REPLICA-REALISM-PASS-21-PERFORMANCE.md)

## Stationary culling isolation

Two local builds restore one old behavior at a time on top of the Pass 21 runtime. `near-only` skips compaction of far terrain. `flat-only` keeps the original flat-roof optimization and retains sloped roofs. Both preserve the mounted parked-buffer path, world-space camera clearance and stream-owned water visibility. They run exactly the initial stationary portion of the harness, in both launch orders, with two pairs in each order. The extra variants are diagnostic builds.

| Variant | Pair and order | Pass 21 mean / p95 / max | Variant mean / p95 / max | Triangles | Image bytes match |
| --- | --- | ---: | ---: | ---: | --- |
| flat-only | 1, baseline first | 68.4 / 116.6 / 150.0 | 77.4 / 149.9 / 250.0 | 67,899 → 68,856 | No |
| flat-only | 1, candidate first | 74.7 / 133.3 / 200.0 | 65.3 / 100.0 / 133.3 | 67,899 → 68,856 | No |
| flat-only | 2, baseline first | 137.8 / 433.3 / 516.7 | 91.3 / 183.4 / 549.9 | 67,899 → 68,856 | No |
| flat-only | 2, candidate first | 71.9 / 116.6 / 299.9 | 81.6 / 133.4 / 150.0 | 67,899 → 68,856 | No |
| near-only | 1, baseline first | 61.8 / 83.3 / 149.9 | 78.5 / 166.7 / 200.0 | 67,899 → 67,899 | No |
| near-only | 1, candidate first | 62.5 / 83.4 / 116.7 | 62.8 / 99.9 / 166.7 | 67,899 → 67,899 | No |
| near-only | 2, baseline first | 67.4 / 116.6 / 133.4 | 64.9 / 83.4 / 116.7 | 67,899 → 67,899 | No |
| near-only | 2, candidate first | 67.4 / 100.0 / 150.0 | 66.3 / 116.7 / 216.6 | 67,899 → 67,899 | No |

- near-only, baseline-first, median paired p95 delta +25.1 ms over 2 pairs.
- near-only, candidate-first, median paired p95 delta +16.6 ms over 2 pairs.
- flat-only, baseline-first, median paired p95 delta -108.3 ms over 2 pairs.
- flat-only, candidate-first, median paired p95 delta -8.2 ms over 2 pairs.

The far-terrain rollback submitted the same triangles at the native spawn in every pair. The shallow-roof rollback submitted 957 additional triangles. The individual shallow-roof p95 changes split between improvement and regression within each launch order. Its large median improvement in the Pass-21-first order is driven by the 433.3 ms control p95 in the second pair. That direction did not repeat in the first pair, and the second rollback sample still recorded a longer single frame. Far-terrain rollback consistently raised the reverse-order p95. The isolated tests provide no reproducible reason to remove the Pass 21 clipping changes. Each Pass 22 timing batch reports its measured launch-order gate below. [Raw variant intervals and camera receipts](evidence/pass22/stationary-variants.json)

## Pass 21 recheck and Main control pairs

The Main reference column of the identical-code control corresponds to the first named arm, including when that arm launched second. The rows show each native stationary p95 and longest driving interval. [All routes and exclusions in the recheck](evidence/pass22/pass21-recheck.json)

Intervals in milliseconds. Main → comparison. Signed changes are comparison minus Main.

## Main vs Main control

| Launch order | Pair | Stationary p95 | Δ stationary p95 | Driving longest | Δ longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main first | 1 | 133.3 → 216.6 | +83.3 | 200.0 → 366.6 | +166.6 |
| Main first | 2 | 83.4 → 83.4 | +0.0 | 299.9 → 166.8 | -133.1 |
| Main first | 3 | 200.0 → 116.7 | -83.3 | 183.4 → 199.9 | +16.5 |
| Main first | 4 | 166.6 → 183.4 | +16.8 | 166.7 → 316.6 | +149.9 |
| Main first | 5 | 116.7 → 233.3 | +116.6 | 200.1 → 416.8 | +216.7 |
| Main first | 6 | 83.4 → 233.4 | +150.0 | 150.0 → 266.7 | +116.7 |
| Comparison first | 1 | 116.6 → 116.7 | +0.1 | 233.3 → 150.0 | -83.3 |
| Comparison first | 2 | 150.0 → 83.4 | -66.6 | 150.1 → 216.6 | +66.5 |
| Comparison first | 3 | 216.7 → 216.7 | +0.0 | 300.0 → 183.4 | -116.6 |
| Comparison first | 4 | 133.3 → 100.1 | -33.2 | 216.6 → 233.3 | +16.7 |
| Comparison first | 5 | 150.0 → 283.3 | +133.3 | 166.7 → 366.6 | +199.9 |
| Comparison first | 6 | 199.9 → 116.7 | -83.2 | 283.3 → 366.6 | +83.3 |

| Launch order | Stationary p95 range of changes | Median paired p95 change | Stationary p95 higher | Driving longest higher |
| --- | ---: | ---: | ---: | ---: |
| Main first | -83.3 to +150.0 | +50.1 | 4/6 | 5/6 |
| Comparison first | -83.2 to +133.3 | -16.6 | 2/6 | 4/6 |

| Launch order | Scenario | Valid pairs | Mean / nearest-rank p95 | Longest | Gate |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 6 | 73.4 / 133.3 → 94.8 / 216.6 | 216.7 → 583.3 | Miss (below coverage) |
| Main first | Keyboard walk | 6 | 79.1 / 133.4 → 81.7 / 150.1 | 300.0 → 383.3 | Miss |
| Main first | Driving | 6 | 69.1 / 133.4 → 76.6 / 183.3 | 299.9 → 416.8 | Miss |
| Comparison first | Stationary on foot | 6 | 82.5 / 166.6 → 87.1 / 200.0 | 349.9 → 533.2 | Miss (below coverage) |
| Comparison first | Keyboard walk | 5 | 82.0 / 150.0 → 76.7 / 149.9 | 300.0 → 383.2 | Pass (below coverage) |
| Comparison first | Driving | 6 | 72.7 / 150.1 → 73.2 / 150.0 | 300.0 → 366.6 | Miss |
| Both pooled | Stationary on foot | 12 | 77.9 / 150.0 → 91.0 / 200.0 | 349.9 → 583.3 | Miss |
| Both pooled | Keyboard walk | 11 | 80.4 / 150.0 → 79.4 / 150.0 | 300.0 → 383.3 | Pass |
| Both pooled | Driving | 12 | 70.9 / 149.9 → 74.8 / 166.6 | 300.0 → 416.8 | Miss |

## Main vs Pass 21 recheck

| Launch order | Pair | Stationary p95 | Δ stationary p95 | Driving longest | Δ longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main first | 1 | 116.7 → 133.3 | +16.6 | 166.7 → 266.7 | +100.0 |
| Main first | 2 | 116.7 → 133.3 | +16.6 | 233.4 → 166.7 | -66.7 |
| Main first | 3 | 116.6 → 116.7 | +0.1 | 150.1 → 250.0 | +99.9 |
| Main first | 4 | 150.0 → 100.0 | -50.0 | 200.0 → 233.4 | +33.4 |
| Main first | 5 | 83.4 → 133.4 | +50.0 | 166.7 → 216.6 | +49.9 |
| Main first | 6 | 149.9 → 116.7 | -33.2 | 183.4 → 166.7 | -16.7 |
| Main first | 7 | 100.0 → 166.6 | +66.6 | 400.0 → 200.0 | -200.0 |
| Main first | 8 | 300.0 → 100.0 | -200.0 | 216.7 → 250.0 | +33.3 |
| Comparison first | 1 | 116.7 → 116.7 | +0.0 | 200.0 → 566.6 | +366.6 |
| Comparison first | 2 | 100.0 → 116.8 | +16.8 | 183.3 → 150.0 | -33.3 |
| Comparison first | 3 | 216.6 → 100.0 | -116.6 | 183.4 → 366.7 | +183.3 |
| Comparison first | 4 | 133.3 → 116.6 | -16.7 | 166.6 → 133.4 | -33.2 |
| Comparison first | 5 | 133.3 → 133.3 | +0.0 | 200.0 → 183.3 | -16.7 |
| Comparison first | 6 | 116.7 → 99.9 | -16.8 | 166.6 → 150.1 | -16.5 |
| Comparison first | 7 | 116.7 → 150.0 | +33.3 | 200.0 → 166.6 | -33.4 |
| Comparison first | 8 | 100.1 → 100.1 | +0.0 | 183.3 → 216.7 | +33.4 |

| Launch order | Stationary p95 range of changes | Median paired p95 change | Stationary p95 higher | Driving longest higher |
| --- | ---: | ---: | ---: | ---: |
| Main first | -200.0 to +66.6 | +8.3 | 5/8 | 5/8 |
| Comparison first | -116.6 to +33.3 | +0.0 | 2/8 | 3/8 |

| Launch order | Scenario | Valid pairs | Mean / nearest-rank p95 | Longest | Gate |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 8 | 80.8 / 149.9 → 74.6 / 133.3 | 716.6 → 250.1 | Pass |
| Main first | Keyboard walk | 7 | 76.3 / 133.4 → 81.7 / 150.0 | 416.7 → 650.0 | Miss |
| Main first | Driving | 8 | 71.4 / 150.0 → 77.1 / 166.7 | 400.0 → 266.7 | Miss |
| Comparison first | Stationary on foot | 8 | 79.6 / 133.4 → 68.1 / 116.7 | 800.1 → 500.0 | Pass |
| Comparison first | Keyboard walk | 8 | 74.1 / 133.3 → 72.4 / 133.3 | 516.6 → 200.0 | Pass |
| Comparison first | Driving | 8 | 66.3 / 133.3 → 68.3 / 150.0 | 200.0 → 566.6 | Miss |
| Both pooled | Stationary on foot | 16 | 80.2 / 149.9 → 71.4 / 133.3 | 800.1 → 500.0 | Pass |
| Both pooled | Keyboard walk | 15 | 75.1 / 133.3 → 76.5 / 150.0 | 516.6 → 650.0 | Miss |
| Both pooled | Driving | 16 | 68.8 / 150.0 → 72.3 / 150.0 | 400.0 → 566.6 | Miss |


## Initial Pass 22 timing batch

Eight pairs per order qualified for stationary and driving. Six Main-first and eight Pass-22-first keyboard walking pairs qualified. Main's two short keyboard walks took 30 and 29 intervals. Their valid stationary and driving measures remain in the scored results, and their walking times remain in the inclusive table and raw receipt. The batch stopped at the planned per-scene coverage. [All initial per-frame intervals](evidence/pass22/qualification-initial.json)

The strict launch-order gate **missed**. Main-first passed all three scenes. Pass-22-first stationary went from 74.0 / 116.7 to 76.3 / 133.4 ms, and driving p95 rose from 150.0 to 150.1 ms while driving mean improved. Keyboard walking met the gate in both orders. The longest driving interval declined from 316.7 to 283.3 ms with Main first and from 533.3 to 249.9 ms with Pass 22 first. Driving paired p95 medians were +8.35 and −0.05 ms respectively. These measures retain both orders even though all six overall pooled comparisons held.

The Main-first stationary paired median improved 25.05 ms and the Pass-22-first median rose 25.05 ms. Both directions fall inside the observed p95 variation on identical Main builds. Exact Pass 21 also produced a different order pattern on retest. The 550.0 ms Pass-22-first stationary frame is still an outlier. Its pair maximum rose 433.3 ms, above the historical same-order control's largest +233.1 ms pair maximum change. This run did not instrument that frame, so its cause remains open. All three generations submit 86 stationary draws. Main submits 91,047 stationary triangles, and both Pass 21 and Pass 22 submit 67,899. Pass 21 and 22 measure 49–51 driving draws and similar geometry at the drive endpoint. No requested path matches detailed geometry, rich vehicle or character assets, or ortho imagery in either arm. The workspace exposes SwiftShader only.

### Initial timing pairs

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 22.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 79.2 / 133.4 → 66.3 / 116.6 | 77.8 / 149.9 → 71.5 / 100.0 | 70.6 / 100.1 → 65.9 / 116.7 | -4.7 / +16.6 |
| 1, Pass 22 first | 67.7 / 133.3 → 77.4 / 166.7 | 97.8 / 199.9 → 71.2 / 133.4 | 83.0 / 150.0 → 74.6 / 133.3 | -8.4 / -16.7 |
| 2, Main first | 72.6 / 133.4 → 76.4 / 116.7 | 68.7 / 100.1 → 71.5 / 116.7 | 66.2 / 133.3 → 67.9 / 133.3 | +1.7 / +0.0 |
| 2, Pass 22 first | 71.5 / 100.0 → 68.7 / 116.7 | 83.3 / 150.0 → 71.1 / 133.3 | 72.2 / 133.3 → 67.9 / 150.0 | -4.3 / +16.7 |
| 3, Main first | 130.2 / 266.6 → 77.8 / 133.3 | 123.9 / 250.0 → 88.0 / 133.3 (excluded) | 78.5 / 166.6 → 77.7 / 183.2 | -0.8 / +16.6 |
| 3, Pass 22 first | 82.3 / 150.0 → 97.9 / 199.9 | 81.7 / 116.8 → 113.4 / 250.0 | 88.6 / 183.4 → 96.8 / 183.3 | +8.2 / -0.1 |
| 4, Main first | 112.2 / 166.6 → 79.9 / 133.3 | 121.3 / 233.4 → 81.3 / 133.2 (excluded) | 93.7 / 216.7 → 84.3 / 183.4 | -9.5 / -33.3 |
| 4, Pass 22 first | 71.5 / 133.3 → 72.9 / 100.0 | 74.3 / 116.6 → 79.5 / 116.7 | 66.4 / 116.7 → 72.7 / 133.4 | +6.3 / +16.7 |
| 5, Main first | 73.6 / 116.6 → 70.8 / 133.4 | 85.0 / 166.6 → 71.9 / 116.7 | 70.3 / 133.3 → 81.5 / 166.6 | +11.3 / +33.3 |
| 5, Pass 22 first | 74.0 / 100.1 → 82.6 / 150.0 | 100.0 / 200.0 → 75.9 / 116.7 | 86.8 / 183.4 → 77.9 / 166.6 | -8.9 / -16.8 |
| 6, Main first | 98.6 / 200.0 → 76.0 / 166.7 | 112.0 / 283.4 → 79.5 / 116.8 | 74.9 / 116.6 → 68.7 / 116.7 | -6.2 / +0.1 |
| 6, Pass 22 first | 76.4 / 116.6 → 72.9 / 183.4 | 70.1 / 100.0 → 80.3 / 150.0 | 65.0 / 116.6 → 68.4 / 183.3 | +3.4 / +66.7 |
| 7, Main first | 86.1 / 166.6 → 100.7 / 200.1 | 97.2 / 166.7 → 82.5 / 133.4 | 108.3 / 233.3 → 63.6 / 133.2 | -44.8 / -100.1 |
| 7, Pass 22 first | 83.3 / 183.4 → 73.6 / 133.3 | 78.4 / 116.8 → 75.0 / 133.4 | 95.5 / 200.1 → 72.7 / 150.0 | -22.7 / -50.1 |
| 8, Main first | 92.7 / 183.3 → 80.6 / 133.3 | 107.3 / 216.7 → 87.6 / 150.0 | 88.0 / 166.6 → 89.9 / 216.6 | +1.9 / +50.0 |
| 8, Pass 22 first | 65.3 / 83.4 → 63.9 / 83.4 | 72.7 / 116.7 → 80.9 / 116.7 | 69.9 / 133.3 → 73.8 / 133.3 | +3.8 / +0.0 |
| **All valid pairs pooled** | 83.6 / 166.6 → 77.4 / 133.4 | 84.3 / 150.0 → 78.3 / 149.9 | 78.1 / 150.0 → 74.3 / 150.0 | -2.6 / +0.1 median |
| Main first pooled | 93.1 / 183.3 → 78.6 / 133.4 | 88.7 / 166.6 → 76.9 / 133.4 | 79.2 / 166.6 → 73.9 / 150.0 | -2.8 / +8.4 median |
| Pass 22 first pooled | 74.0 / 116.7 → 76.3 / 133.4 | 81.2 / 150.0 → 79.4 / 149.9 | 77.1 / 150.0 → 74.8 / 150.1 | -0.5 / +0.0 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 8 valid stationary, 6 valid keyboard walk, 8 valid driving pairs.
- Pass 22 first — 8 valid stationary, 8 valid keyboard walk, 8 valid driving pairs.

Excluded samples and reasons

- 3, Main first. Keyboard walk — Main produced 30 intervals (requires >30).
- 4, Main first. Keyboard walk — Main produced 29 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 87.8 / 166.6 → 79.1 / 133.4 |
| Main first | 95.5 / 183.3 → 78.7 / 133.3 |
| Pass 22 first | 81.2 / 150.0 → 79.4 / 149.9 |

### Initial stationary p95 and driving longest interval by pair

| Launch order | Pair | Stationary p95 | Δ stationary p95 | Driving longest | Δ longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main first | 1 | 133.4 → 116.6 | -16.8 | 266.6 → 150.0 | -116.6 |
| Main first | 2 | 133.4 → 116.7 | -16.7 | 183.4 → 283.3 | +99.9 |
| Main first | 3 | 266.6 → 133.3 | -133.3 | 250.0 → 199.9 | -50.1 |
| Main first | 4 | 166.6 → 133.3 | -33.3 | 316.7 → 233.4 | -83.3 |
| Main first | 5 | 116.6 → 133.4 | +16.8 | 183.2 → 199.9 | +16.7 |
| Main first | 6 | 200.0 → 166.7 | -33.3 | 166.7 → 166.7 | -0.0 |
| Main first | 7 | 166.6 → 200.1 | +33.5 | 266.7 → 150.0 | -116.7 |
| Main first | 8 | 183.3 → 133.3 | -50.0 | 166.7 → 216.8 | +50.1 |
| Pass 22 first | 1 | 133.3 → 166.7 | +33.4 | 533.3 → 216.7 | -316.6 |
| Pass 22 first | 2 | 100.0 → 116.7 | +16.7 | 250.0 → 216.6 | -33.4 |
| Pass 22 first | 3 | 150.0 → 199.9 | +49.9 | 533.3 → 216.7 | -316.6 |
| Pass 22 first | 4 | 133.3 → 100.0 | -33.3 | 133.4 → 233.3 | +99.9 |
| Pass 22 first | 5 | 100.1 → 150.0 | +49.9 | 266.7 → 183.3 | -83.4 |
| Pass 22 first | 6 | 116.6 → 183.4 | +66.8 | 133.4 → 249.9 | +116.5 |
| Pass 22 first | 7 | 183.4 → 133.3 | -50.1 | 233.3 → 200.0 | -33.3 |
| Pass 22 first | 8 | 83.4 → 83.4 | +0.0 | 166.7 → 166.7 | +0.0 |

| Launch order | Stationary p95 range of changes | Median paired p95 change | Stationary p95 higher | Driving longest higher |
| --- | ---: | ---: | ---: | ---: |
| Main first | -133.3 to +33.5 | -25.0 | 2/8 | 3/8 |
| Pass 22 first | -50.1 to +66.8 | +25.1 | 5/8 | 2/8 |

| Launch order | Scenario | Valid pairs | Mean / nearest-rank p95 | Longest | Gate |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 8 | 93.1 / 183.3 → 78.6 / 133.4 | 716.8 → 250.0 | Pass |
| Main first | Keyboard walk | 6 | 88.7 / 166.6 → 76.9 / 133.4 | 433.3 → 233.4 | Pass |
| Main first | Driving | 8 | 79.2 / 166.6 → 73.9 / 150.0 | 316.7 → 283.3 | Pass |
| Pass 22 first | Stationary on foot | 8 | 74.0 / 116.7 → 76.3 / 133.4 | 233.3 → 550.0 | Miss |
| Pass 22 first | Keyboard walk | 8 | 81.2 / 150.0 → 79.4 / 149.9 | 533.3 → 333.3 | Pass |
| Pass 22 first | Driving | 8 | 77.1 / 150.0 → 74.8 / 150.1 | 533.3 → 249.9 | Miss |
| Both pooled | Stationary on foot | 16 | 83.6 / 166.6 → 77.4 / 133.4 | 716.8 → 550.0 | Pass |
| Both pooled | Keyboard walk | 14 | 84.3 / 150.0 → 78.3 / 149.9 | 533.3 → 333.3 | Pass |
| Both pooled | Driving | 16 | 78.1 / 150.0 → 74.3 / 150.0 | 533.3 → 283.3 | Pass |


## Corrected Pass 22 qualification

The full round was repeated on `212a4a0` after restoring the original detailed storefront depth behavior. All 16 stationary and drive comparisons qualified, with eight pairs per order. Six keyboard pairs qualified in each order. Four keyboard pairs finished the same course with at least one arm recording 30 or fewer render intervals. They remain in the report and raw data. [Corrected per-frame intervals and exclusions](evidence/pass22/qualification.json)

**The corrected build misses the strict gate.** Main-first stationary and driving held p95 and reduced mean. With Pass 22 first, stationary p95 rose 16.6 ms, and driving went from 71.4 / 133.4 to 74.5 / 166.5 ms. The longest drive fell from 366.7 to 350.1 ms with Main first and rose from 216.7 to 366.7 ms with Pass 22 first. Driving median paired p95 change was +0.05 ms with Main first and 0.00 ms with Pass 22 first. Keyboard walking missed in both orders. The corrected build's Main-first walking maximum was 666.6 ms, in a pair with 133.4 ms as Main's maximum.

For stationary p95 the paired median was effectively zero with Main first and −0.15 ms with Pass 22 first. The same-order low submission at native spawn remained 86 draws and 67,899 triangles. Pass-22-first pair eight recorded 116.7 → 416.7 ms stationary p95, a +300.0 ms change outside the historical Main-versus-Main paired p95 spread. Its longest interval was 583.4 ms. The first and corrected Pass 22 builds differ only in detailed glazing and its tests, and both requested zero detailed assets on the timed Low routes. The changing order effects and the isolated culling trials establish sampler variability. They leave the cause of the large individual stalls open. The original Main-first station regression did not recur, and the corrected result still fails the per-order requirements.

### Corrected timing pairs

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Corrected Pass 22.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 94.1 / 150.0 → 66.0 / 116.7 | 85.8 / 150.0 → 67.6 / 133.3 | 75.0 / 149.9 → 66.7 / 116.7 | -8.3 / -33.2 |
| 1, Corrected Pass 22 first | 71.9 / 116.8 → 67.4 / 116.6 | 69.0 / 100.0 → 68.3 / 83.4 | 64.2 / 150.1 → 68.9 / 116.7 | +4.8 / -33.4 |
| 2, Main first | 77.8 / 133.3 → 76.0 / 116.7 | 76.3 / 116.7 → 94.1 / 200.1 | 69.8 / 116.6 → 63.3 / 116.7 | -6.5 / +0.1 |
| 2, Corrected Pass 22 first | 84.0 / 133.3 → 68.7 / 100.1 | 140.1 / 250.0 → 98.6 / 216.7 (excluded) | 70.9 / 150.0 → 82.5 / 183.3 | +11.6 / +33.3 |
| 3, Main first | 74.3 / 133.3 → 77.1 / 116.7 | 74.6 / 116.6 → 76.3 / 116.7 | 124.6 / 266.7 → 67.9 / 116.5 | -56.6 / -150.2 |
| 3, Corrected Pass 22 first | 87.5 / 133.4 → 83.7 / 150.0 | 81.3 / 116.7 → 83.3 / 133.3 | 83.3 / 200.0 → 68.7 / 149.9 | -14.6 / -50.1 |
| 4, Main first | 121.9 / 200.1 → 88.2 / 150.0 | 89.7 / 150.0 → 149.3 / 266.7 (excluded) | 88.1 / 183.4 → 79.1 / 183.4 | -9.0 / +0.0 |
| 4, Corrected Pass 22 first | 75.7 / 116.7 → 67.0 / 116.6 | 67.6 / 116.7 → 75.0 / 116.7 | 70.6 / 150.0 → 66.4 / 149.9 | -4.1 / -0.1 |
| 5, Main first | 71.9 / 100.1 → 76.0 / 150.1 | 76.7 / 149.9 → 73.4 / 133.3 | 76.9 / 150.1 → 74.5 / 200.0 | -2.4 / +49.9 |
| 5, Corrected Pass 22 first | 72.9 / 99.9 → 66.3 / 100.0 | 93.2 / 233.3 → 80.6 / 150.0 | 78.2 / 166.6 → 75.7 / 133.4 | -2.5 / -33.2 |
| 6, Main first | 76.7 / 100.1 → 80.6 / 150.0 | 77.8 / 133.3 → 97.1 / 166.7 | 81.2 / 150.0 → 75.0 / 150.0 | -6.2 / +0.0 |
| 6, Corrected Pass 22 first | 94.1 / 166.7 → 63.5 / 100.0 | 72.1 / 100.1 → 123.2 / 216.7 (excluded) | 72.4 / 116.7 → 66.9 / 133.4 | -5.5 / +16.7 |
| 7, Main first | 70.5 / 116.8 → 77.8 / 133.4 | 75.0 / 133.3 → 83.7 / 133.3 | 72.0 / 100.0 → 75.3 / 133.4 | +3.2 / +33.4 |
| 7, Corrected Pass 22 first | 94.4 / 166.6 → 78.5 / 150.0 | 85.0 / 149.9 → 88.5 / 183.3 | 68.7 / 116.6 → 70.6 / 116.7 | +1.9 / +0.1 |
| 8, Main first | 98.6 / 166.7 → 116.3 / 200.1 | 129.6 / 250.0 → 157.0 / 216.6 (excluded) | 82.1 / 166.6 → 113.3 / 266.7 | +31.2 / +100.1 |
| 8, Corrected Pass 22 first | 78.8 / 116.7 → 126.0 / 416.7 | 92.8 / 200.0 → 87.2 / 166.6 | 67.1 / 116.7 → 110.8 / 250.0 | +43.7 / +133.3 |
| **All valid pairs pooled** | 84.1 / 150.0 → 79.9 / 150.0 | 78.8 / 133.4 → 80.4 / 150.0 | 76.1 / 150.0 → 74.6 / 166.6 | -3.3 / +0.1 median |
| Main first pooled | 85.7 / 150.0 → 82.2 / 150.0 | 77.5 / 133.3 → 81.0 / 133.4 | 81.5 / 166.6 → 74.7 / 166.6 | -6.4 / +0.1 median |
| Corrected Pass 22 first pooled | 82.4 / 133.4 → 77.6 / 150.0 | 80.2 / 149.9 → 79.8 / 150.0 | 71.4 / 133.4 → 74.5 / 166.5 | -0.3 / +0.0 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 8 valid stationary, 6 valid keyboard walk, 8 valid driving pairs.
- Corrected Pass 22 first — 8 valid stationary, 6 valid keyboard walk, 8 valid driving pairs.

Excluded samples and reasons

- 2, Corrected Pass 22 first. Keyboard walk — Main produced 27 intervals (requires >30).
- 4, Main first. Keyboard walk — Corrected Pass 22 produced 24 intervals (requires >30).
- 6, Corrected Pass 22 first. Keyboard walk — Corrected Pass 22 produced 28 intervals (requires >30).
- 8, Main first. Keyboard walk — Main produced 27 intervals (requires >30). Keyboard walk — Corrected Pass 22 produced 26 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 83.6 / 150.0 → 89.1 / 166.6 |
| Main first | 83.3 / 149.9 → 92.6 / 166.7 |
| Corrected Pass 22 first | 83.8 / 150.0 → 85.6 / 166.6 |

### Corrected stationary p95 and driving longest interval by pair

| Launch order | Pair | Stationary p95 | Δ stationary p95 | Driving longest | Δ longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main first | 1 | 150.0 → 116.7 | -33.3 | 300.0 → 216.7 | -83.3 |
| Main first | 2 | 133.3 → 116.7 | -16.6 | 216.6 → 133.4 | -83.2 |
| Main first | 3 | 133.3 → 116.7 | -16.6 | 366.7 → 250.0 | -116.7 |
| Main first | 4 | 200.1 → 150.0 | -50.1 | 266.7 → 216.6 | -50.1 |
| Main first | 5 | 100.1 → 150.1 | +50.0 | 366.7 → 316.7 | -50.0 |
| Main first | 6 | 100.1 → 150.0 | +49.9 | 233.3 → 283.4 | +50.1 |
| Main first | 7 | 116.8 → 133.4 | +16.6 | 333.4 → 350.1 | +16.7 |
| Main first | 8 | 166.7 → 200.1 | +33.4 | 166.7 → 283.4 | +116.7 |
| Pass 22 first | 1 | 116.8 → 116.6 | -0.2 | 200.0 → 200.0 | +0.0 |
| Pass 22 first | 2 | 133.3 → 100.1 | -33.2 | 200.1 → 366.7 | +166.6 |
| Pass 22 first | 3 | 133.4 → 150.0 | +16.6 | 216.7 → 183.3 | -33.4 |
| Pass 22 first | 4 | 116.7 → 116.6 | -0.1 | 183.4 → 250.1 | +66.7 |
| Pass 22 first | 5 | 99.9 → 100.0 | +0.1 | 216.6 → 183.4 | -33.2 |
| Pass 22 first | 6 | 166.7 → 100.0 | -66.7 | 216.7 → 150.0 | -66.7 |
| Pass 22 first | 7 | 166.6 → 150.0 | -16.6 | 166.6 → 266.7 | +100.1 |
| Pass 22 first | 8 | 116.7 → 416.7 | +300.0 | 216.7 → 333.2 | +116.5 |

| Launch order | Stationary p95 range of changes | Median paired p95 change | Stationary p95 higher | Driving longest higher |
| --- | ---: | ---: | ---: | ---: |
| Main first | -50.1 to +50.0 | -0.0 | 4/8 | 3/8 |
| Pass 22 first | -66.7 to +300.0 | -0.1 | 3/8 | 4/8 |

| Launch order | Scenario | Valid pairs | Mean / nearest-rank p95 | Longest | Gate |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 8 | 85.7 / 150.0 → 82.2 / 150.0 | 483.4 → 383.4 | Pass |
| Main first | Keyboard walk | 6 | 77.5 / 133.3 → 81.0 / 133.4 | 233.4 → 666.6 | Miss |
| Main first | Driving | 8 | 81.5 / 166.6 → 74.7 / 166.6 | 366.7 → 350.1 | Pass |
| Pass 22 first | Stationary on foot | 8 | 82.4 / 133.4 → 77.6 / 150.0 | 483.4 → 583.4 | Miss |
| Pass 22 first | Keyboard walk | 6 | 80.2 / 149.9 → 79.8 / 150.0 | 250.0 → 333.4 | Miss |
| Pass 22 first | Driving | 8 | 71.4 / 133.4 → 74.5 / 166.5 | 216.7 → 366.7 | Miss |
| Both pooled | Stationary on foot | 16 | 84.1 / 150.0 → 79.9 / 150.0 | 483.4 → 583.4 | Pass |
| Both pooled | Keyboard walk | 12 | 78.8 / 133.4 → 80.4 / 150.0 | 250.0 → 666.6 | Miss |
| Both pooled | Driving | 16 | 76.1 / 150.0 → 74.6 / 166.6 | 366.7 → 366.7 | Miss |
