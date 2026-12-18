# Replica realism pass 19 performance

Main is `76286da67eade79cadaac3d9132a7de85345f4f6`. Pass 18 is `0b3ad477c2c40dc23922eb658a7601c872a76fa3`. The qualification follows the Pass 18 protocol with CPU affinity 0–4 under a four-CPU quota, Chromium SwiftShader, a 960 × 540 viewport, and Auto Low drawing at 384 × 216. Each build runs in a fresh browser process. Each pair covers 48 stationary intervals at the native spawn, the same 14 m keyboard sidewalk walk, and the same 70 m Courier drive. Reported frame times use the arithmetic mean and nearest-rank p95. The two launch orders and an interleaved Main versus Main control expose browser and host variance. A keyboard walk qualifies with more than 30 intervals, matched endpoints and less than 1.5 m cross-track error. The tables retain excluded samples and their reasons.

## Pass 15 software renderer diagnostic

The local diagnostic commit `139bd1ba4436eb157dcea0416d8205e0c6fd489f` starts from Pass 18. It restores `replicaNaturalFoliage.ts` and `replicaSoftwareScenery.ts` from `d501dad` and bypasses `ReplicaParkedDraws` in `replicaWorld.ts`. This combines the earlier compact-foliage, scenic index-packing and archive parked-draw paths. Drive tests use the same map, route, controls, physics and Pass 18 assets. The diagnostic uses those render modules for the entire session. Gameplay state and collision remain on Pass 18.

| Fresh launch pair | Pass 18 drive mean / p95 | Pass 15 render path mean / p95 |
| --- | ---: | ---: |
| 1, Pass 18 first | 73.2 / 116.7 | 72.6 / 133.4 |
| 1, Pass 15 renderer first | 81.2 / 266.6 | 74.5 / 150.0 |
| 2, Pass 18 first | 61.6 / 116.7 | 62.5 / 133.4 |
| 2, Pass 15 renderer first | 71.4 / 183.3 | 58.7 / 100.1 |
| **Pooled** | **71.4 / 166.7** | **66.4 / 133.4** |

| Fresh launch pair | Main drive mean / p95 | Pass 15 render path mean / p95 |
| --- | ---: | ---: |
| Main first | 155.9 / 333.3 | 63.9 / 116.6 |
| Pass 15 renderer first | 60.0 / 133.3 | 74.5 / 150.0 |
| **Pooled** | **88.0 / 200.0** | **68.8 / 133.3** |

All four Pass 18 comparison drives and both direct Main comparison drives completed the 70 m odometer threshold along the same surveyed line. Frame-boundary overshoot reached up to 74.9 m. The direct reverse pair produced a 29-interval rollback keyboard walk and retains its valid driving data. The rollback improves the pooled driving results and loses on p95 in the Pass-18-first order and in the reverse pair against Main. Pass 19 keeps the compact parked renderer and foliage decisions. The rollback supplies no order-independent fix to narrow to one mounted feature.

The actual WebGL context reported `alpha:true`, `antialias:false`, `depth:true`, `desynchronized:false`, `premultipliedAlpha:true`, `preserveDrawingBuffer:false`, `stencil:false` and `powerPreference:high-performance` for Main and the rollback. The drawing buffer measured 384 × 216 at entry and exit. Both scenes reported 53 reachable textures and the same 21,550,001-byte uncompressed estimate. `renderer.info` supplied 56 draws and 60,931 triangles at entry. The first pair ended at 49 draws and 58,850 triangles on both builds. The Pass 18 compact build normally ends at about 48–50 draws and 35,300–35,800 triangles. The public rendering defaults and `Loop` still use the same context constructor and one `requestAnimationFrame` per callback.

## Presentation mode control

The same Pass 18 build ran in both slots. The candidate browser requested `desynchronized:true` only when creating the world WebGL2 context. Chromium reported that attribute as enabled. The other tested attributes, 384 × 216 drawing buffer, 960 × 540 CSS rectangle, and reachable texture estimate stayed the same. These are exploratory runs with `REPLICA_BENCH_PRESENTATION=1` and `REPLICA_BENCH_CANDIDATE_DESYNCHRONIZED=1` on the candidate slot. The snapshots run immediately before and after the timed drive. [Benchmark](../tools/bench-replica.mjs)

| Fresh launch pair | Default drive mean / p95 | Desynchronized drive mean / p95 |
| --- | ---: | ---: |
| Default first | 68.2 / 116.7 | 122.6 / 283.3 |
| Desynchronized first | 89.7 / 333.3 | 88.7 / 316.7 |
| **Pooled** | **77.4 / 283.3** | **102.6 / 283.3** |

The desynchronized context raised pooled driving mean by 25.2 ms. The keyboard-walk p95 rose from 116.6 to 183.3 ms. The game continues to use its default context.

[Raw intervals, context snapshots and rejected samples for all three diagnostic comparisons](evidence/pass19/diagnostic-controls.json)

## Compact roof submission

Pass 19 skips exactly horizontal upward faces from static single-sided archive roofs on the compact software path when every eye within the 1.25 m cached movement volume is below those faces. Only the display index buffer changes. Views above the roof, High and Ultra, deformed and mirrored geometry, double-sided materials, and collision retain their existing behavior. The Public Library roof submitted 10,770 triangles instead of 12,377 at eight reconstructed chase poses 10 m apart. The sampled asset came from the real `0_-1` archive tile. The browser qualification tests the full runtime and reports presentation separately. [Scenery tests](../tools/replica-software-scenery.test.mjs)

## Browser trace on the release build

One instrumented Main-first pair ran before the uninstrumented qualification. Driving mean and p95 moved from 64.7 / 100.1 ms to 77.1 / 233.3 ms. The largest Pass 19 RAF interval was 450.0 ms. Across the drive, `renderer.info` averaged 51.8 draws and 59,780 triangles on Main and 51.4 draws and 35,206 triangles on Pass 19. Both used the same 384 × 216 context, with 53 scene-reachable textures estimated at 21,550,001 bytes. The WebGL probe recorded no viewport change, framebuffer storage allocation, shader operation or texture upload in either measured route. Timed `bufferSubData` calls fell from 1,030 to 924. These counts and frame times come from the profiled pair.

The 450.0 ms interval overlapped a 387.3 ms Chromium `SkiaOutputSurfaceImplOnGpu::SwapBuffers` event with 1.26 ms of thread CPU. The overlapping V8 sample recorded 392.8 ms idle. A second 383.3 ms interval overlapped a 380.6 ms swap event with 1.16 ms of thread CPU. Main also recorded a 244.8 ms swap with 1.53 ms of thread CPU. The resident tile sets at the checkpoints matched before and after each measured route. Container-wide throttling moved from 39 of 54 periods on Main to 32 of 59 on Pass 19. These aggregate counters describe the container. The traces locate the worst stalls at presentation, and the renderer rollback and context control leave the underlying dependency unresolved. [Chrome trace and CPU profile summary](evidence/pass19/drive-trace.json)

The last recorded Viz deadline before the 387.3 ms swap was 6.0 ms before it began. The frame presented 387.2 ms after swap start and the next recorded begin-frame timer tick was at 387.4 ms. Viz next recorded one pending swap against a limit of one at 394.1 ms. This places the delay before the next presentation tick. It leaves the reason that the swap completion arrived late unresolved.

## Qualification on `5cd0114`

All six candidate pairs qualified for all three scenes. The pooled metrics held against Main. Driving moved from 65.6 / 133.3 to 65.5 / 133.3 ms, with a mean difference of just 0.015 ms. The paired runs varied by much more. With Main first, median p95 rose 33.3 ms. With Pass 19 first, median mean rose 3.9 ms, and all three means were slower. The longest driving interval rose from 283.3 to 466.6 ms in this uninstrumented batch. The driving gate remains open across launch orders and the PR remains draft.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 19.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 76.0 / 116.6 → 67.0 / 83.4 | 88.0 / 166.7 → 65.1 / 100.0 | 74.6 / 133.4 → 71.4 / 166.7 | -3.2 / +33.3 |
| 1, Pass 19 first | 63.2 / 116.6 → 66.7 / 116.7 | 63.3 / 100.0 → 64.8 / 100.0 | 57.8 / 116.6 → 60.4 / 100.0 | +2.6 / -16.6 |
| 2, Main first | 69.4 / 116.7 → 59.0 / 83.4 | 62.7 / 99.9 → 78.5 / 133.4 | 59.2 / 116.6 → 81.1 / 300.0 | +21.9 / +183.4 |
| 2, Pass 19 first | 62.5 / 83.3 → 59.4 / 83.3 | 71.4 / 116.7 → 63.0 / 83.4 | 60.7 / 116.7 → 64.5 / 100.1 | +3.9 / -16.6 |
| 3, Main first | 69.8 / 100.0 → 61.8 / 100.0 | 69.0 / 133.4 → 64.2 / 100.0 | 101.8 / 199.9 → 55.3 / 83.4 | -46.6 / -116.5 |
| 3, Pass 19 first | 64.9 / 100.1 → 58.0 / 66.7 | 59.5 / 83.3 → 63.0 / 83.3 | 56.8 / 116.7 → 66.2 / 166.6 | +9.4 / +49.9 |
| **All valid pairs pooled** | 67.6 / 100.1 → 62.0 / 99.9 | 67.9 / 116.6 → 66.1 / 116.6 | 65.6 / 133.3 → 65.5 / 133.3 | +3.2 / +8.3 median |
| Main first pooled | 71.8 / 116.6 → 62.6 / 99.9 | 71.7 / 133.3 → 68.7 / 116.7 | 74.7 / 166.6 → 67.6 / 166.7 | -3.2 / +33.3 median |
| Pass 19 first pooled | 63.5 / 100.1 → 61.3 / 99.9 | 64.4 / 100.0 → 63.6 / 99.9 | 58.4 / 116.7 → 63.6 / 116.7 | +3.9 / -16.6 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 3 valid stationary, 3 valid keyboard walk, 3 valid driving pairs.
- Pass 19 first — 3 valid stationary, 3 valid keyboard walk, 3 valid driving pairs.

[All qualifying frame intervals and per-order medians](evidence/pass19/qualification.json)

## Interleaved Main versus Main control

Both slots loaded the same Main runtime. Individual driving means changed between −10.7 and +2.5 ms, and individual p95 changes ranged between −66.7 and 0.0 ms at the reported precision. The control measures run-to-run variation from fresh Chromium launches in this environment. One Main walk provided only 24 intervals. Its stationary and driving samples remain in their pools. The row below retains the short walk and the table after it includes the short sample in the walk calculations.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Main control.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 78.1 / 133.4 → 86.1 / 149.9 | 154.2 / 283.3 → 78.4 / 116.6 (excluded) | 77.8 / 166.6 → 76.1 / 116.7 | -1.7 / -49.9 |
| 1, Main control first | 71.2 / 116.7 → 84.0 / 100.1 | 71.1 / 133.3 → 81.4 / 116.7 | 80.1 / 183.4 → 69.4 / 116.7 | -10.7 / -66.7 |
| 2, Main first | 73.6 / 150.0 → 72.2 / 116.8 | 65.4 / 100.1 → 63.6 / 100.0 | 59.5 / 116.7 → 61.0 / 116.7 | +1.5 / +0.0 |
| 2, Main control first | 61.5 / 83.4 → 63.2 / 83.3 | 65.4 / 100.0 → 64.8 / 116.7 | 58.7 / 133.3 → 61.2 / 133.3 | +2.5 / +0.0 |
| **All valid pairs pooled** | 71.1 / 116.7 → 76.4 / 133.4 | 67.2 / 116.6 → 69.1 / 116.7 | 67.5 / 133.3 → 66.4 / 116.7 | -0.1 / -25.0 median |
| Main first pooled | 75.9 / 150.0 → 79.2 / 149.9 | 65.4 / 100.1 → 63.6 / 100.0 | 67.3 / 133.3 → 67.8 / 116.7 | -0.1 / -25.0 median |
| Main control first pooled | 66.3 / 116.6 → 73.6 / 100.1 | 68.1 / 116.7 → 72.2 / 116.7 | 67.8 / 133.3 → 65.0 / 116.7 | -4.1 / -33.4 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 2 valid stationary, 1 valid keyboard walk, 2 valid driving pairs.
- Main control first — 2 valid stationary, 2 valid keyboard walk, 2 valid driving pairs.

Excluded samples and reasons

- 1, Main first. Keyboard walk — Main produced 24 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 78.9 / 166.7 → 71.2 / 116.6 |
| Main first | 93.1 / 250.0 → 70.2 / 100.1 |
| Main control first | 68.1 / 116.7 → 72.2 / 116.7 |

[All same-build frame intervals](evidence/pass19/main-control.json)

## Eighth Street block measurement

The block control uses release `5cd0114` with the Pass 18 `1_0` architecture near and far models, their index, and the preceding `replicaPublicRealm.ts`. The other release changes apply in both arms. The Ultra comparison uses fresh SwiftShader browsers at 1280 × 720 with 896 × 503 internal resolution. Both builds mount a Courier five metres along the same eastbound line through navigation lanes `25004`, `25008`, `25012`, `24768`, and `24772`, at 14:48. The script holds W and measures the next 70 m after the car begins to move. The first two launches timed out during the eight-frame warm-up at the original 30-second browser wait. The repeat increased that wait to 120 seconds.

| Launch order | Prior block mean / p95 | New block mean / p95 | Prior → new draws at arrival | Prior → new triangles at arrival |
| --- | ---: | ---: | ---: | ---: |
| Prior block first | 2,471.2 / 3,216.5 ms | 2,394.3 / 3,333.2 ms | 132 → 128 | 479,423 → 474,160 |
| Replacement block first | 2,391.1 / 2,949.9 ms | 2,314.7 / 2,616.5 ms | 132 → 128 | 479,385 → 474,160 |

The completed arms recorded 17–18 intervals. Endpoints matched within 0.04 m in each pair and cross-track error stayed under 0.36 m. The replacement's mean was about 76 ms lower in both orders and its p95 moved in opposite directions. The long intervals and small frame counts make this an Ultra software stress measurement on the local 8th Street route. The standard Auto Low qualification is separate. [Raw intervals and route checks](evidence/pass19/eighth-street-drive.json) · [Matched approach and arrival views](../gallery/realism-pass-19/driving/)
