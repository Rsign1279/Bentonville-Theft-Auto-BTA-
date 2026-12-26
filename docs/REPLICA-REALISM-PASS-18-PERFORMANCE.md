# Replica realism pass 18 performance

Main is `76286da67eade79cadaac3d9132a7de85345f4f6`. The matched comparison follows the Pass 16 protocol. A fresh SwiftShader Chromium 156.0.8078.79 process launches for each build. Guest CPU affinity is 0–4 under a four-CPU quota. Auto selects Low at a 960 × 540 viewport and 384 × 216 internal resolution. Each run records 48 stationary intervals at the native start, walks the same 14 m surveyed sidewalk with W held, and drives the same 70 m in the starter Courier with W held. Frame times are the mean and nearest-rank p95 in milliseconds. Walk pairs need more than 30 intervals in both builds, matched endpoints, and less than 1.5 m cross-track error. The control launches the same Main build in both positions and interleaves those pairs with the final comparison.

## Qualification on `63a08ce`

The final candidate improved both pooled on-foot metrics and both pooled keyboard-walk metrics. Driving rose from **74.6 / 150.0 ms** on Main to **83.3 / 216.8 ms**. The pooled driving mean and p95 rose in both launch orders. The median paired change was **+10.5 / +16.6 ms** with Main first and **+7.4 / +83.4 ms** with Pass 18 first. The performance gate missed on driving and the PR remains draft.

The second Main-first attempt produced 28 Main sidewalk intervals. The fourth attempt in each launch order supplied the additional eligible comparison. The short walk remains in the table and raw results. Its valid stationary and driving data remain in their corresponding pools. Final coverage is four driving and stationary pairs per order and three Main-first plus four Pass-18-first valid keyboard walks. Both builds rendered Auto Low at 384 × 216 and requested zero detailed replica artwork on these routes.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 18.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 81.6 / 166.7 → 75.3 / 116.6 | 85.8 / 166.7 → 67.3 / 100.0 | 73.4 / 133.3 → 68.6 / 116.5 | -4.8 / -16.8 |
| 1, Pass 18 first | 66.7 / 116.6 → 70.8 / 100.0 | 75.0 / 116.8 → 82.5 / 133.4 | 65.9 / 133.3 → 98.7 / 233.3 | +32.8 / +100.0 |
| 2, Main first | 76.4 / 149.9 → 63.5 / 100.0 | 124.4 / 233.3 → 87.2 / 150.0 (excluded) | 100.3 / 250.1 → 136.1 / 366.7 | +35.8 / +116.6 |
| 2, Pass 18 first | 65.6 / 99.9 → 67.4 / 133.3 | 66.0 / 100.0 → 66.0 / 99.9 | 63.0 / 133.3 → 67.1 / 116.7 | +4.1 / -16.6 |
| 3, Main first | 71.9 / 133.2 → 60.1 / 100.1 | 67.0 / 150.0 → 65.4 / 100.1 | 65.0 / 150.1 → 65.1 / 100.0 | +0.1 / -50.1 |
| 3, Pass 18 first | 76.7 / 149.9 → 59.4 / 99.9 | 66.3 / 116.7 → 72.3 / 133.3 | 76.7 / 100.0 → 87.3 / 166.7 | +10.7 / +66.7 |
| 4, Main first | 81.9 / 150.0 → 98.6 / 183.4 | 96.8 / 233.3 → 71.5 / 116.7 | 75.7 / 150.0 → 96.6 / 200.0 | +20.9 / +50.0 |
| 4, Pass 18 first | 67.7 / 116.7 → 78.1 / 150.0 | 71.1 / 116.6 → 66.0 / 83.4 | 89.9 / 200.0 → 83.0 / 300.0 | -6.8 / +100.0 |
| **All valid pairs pooled** | 73.6 / 133.4 → 71.7 / 133.3 | 74.1 / 133.3 → 69.7 / 116.7 | 74.6 / 150.0 → 83.3 / 216.8 | +7.4 / +58.4 median |
| Main first pooled | 77.9 / 150.0 → 74.4 / 116.7 | 81.2 / 166.7 → 68.0 / 116.7 | 76.9 / 166.6 → 84.2 / 216.8 | +10.5 / +16.6 median |
| Pass 18 first pooled | 69.2 / 116.7 → 68.9 / 133.3 | 69.4 / 116.7 → 71.1 / 133.3 | 72.5 / 150.0 → 82.5 / 200.0 | +7.4 / +83.4 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 4 valid stationary, 3 valid keyboard walk, 4 valid driving pairs.
- Pass 18 first — 4 valid stationary, 4 valid keyboard walk, 4 valid driving pairs.

Excluded samples and reasons

- 2, Main first. Keyboard walk — Main produced 28 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 78.0 / 150.1 → 71.5 / 133.3 |
| Main first | 89.0 / 199.9 → 71.9 / 133.3 |
| Pass 18 first | 69.4 / 116.7 → 71.1 / 133.3 |

- Three valid pairs per launch order in every scene — yes
- All six pooled non-regression metrics — fail
- Paired driving medians hold in both orders — fail
- Performance gate — fail

## Interleaved Main versus Main control

Each side loaded the same verified Main runtime in a fresh process. The largest paired driving change on the same code was +48.4 ms mean in one order and −50.0 ms p95 in another. These runs measure host and browser variance. The final candidate driving comparison missed both pooled metrics and both launch-order medians despite that variation. One same-build keyboard sample recorded 21 intervals. Its valid stationary and driving samples remain in the applicable pools.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Main control.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 105.2 / 216.7 → 68.7 / 100.0 | 179.4 / 416.6 → 75.9 / 116.7 (excluded) | 82.1 / 150.0 → 62.7 / 100.0 | -19.4 / -50.0 |
| 1, Main control first | 67.7 / 83.4 → 71.5 / 99.9 | 108.3 / 250.0 → 110.9 / 300.0 | 91.5 / 183.4 → 83.3 / 183.3 | -8.2 / -0.1 |
| 2, Main first | 75.7 / 150.0 → 84.7 / 149.9 | 106.8 / 216.6 → 93.9 / 233.2 | 84.6 / 199.9 → 87.7 / 166.7 | +3.1 / -33.2 |
| 2, Main control first | 97.2 / 216.7 → 76.7 / 166.7 | 96.3 / 200.0 → 89.7 / 233.4 | 76.1 / 183.4 → 124.5 / 183.3 | +48.4 / -0.1 |
| **All valid pairs pooled** | 86.5 / 200.0 → 75.4 / 133.3 | 103.5 / 216.6 → 97.4 / 233.2 | 83.3 / 183.4 → 84.4 / 166.7 | -2.6 / -16.6 median |
| Main first pooled | 90.4 / 183.4 → 76.7 / 133.3 | 106.8 / 216.6 → 93.9 / 233.2 | 83.3 / 166.6 → 72.9 / 150.0 | -8.2 / -41.6 median |
| Main control first pooled | 82.5 / 216.6 → 74.1 / 133.4 | 102.0 / 216.7 → 99.3 / 233.4 | 83.2 / 183.4 → 99.8 / 183.3 | +20.1 / -0.1 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 2 valid stationary, 1 valid keyboard walk, 2 valid driving pairs.
- Main control first — 2 valid stationary, 2 valid keyboard walk, 2 valid driving pairs.

Excluded samples and reasons

- 1, Main first. Keyboard walk — Main produced 21 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 116.7 / 216.7 → 91.1 / 183.3 |
| Main first | 135.5 / 233.4 → 84.1 / 150.0 |
| Main control first | 102.0 / 216.7 → 99.3 / 233.4 |


[All final frame intervals and validity checks](evidence/pass18/qualification.json) · [Same-build frame intervals](evidence/pass18/main-control.json)

## Historical bisection

This screening repeated the same route once per order for each historical pass. Main's measured runtime tree matches its pinned commit. The measurements mark the first repeatable change in the driving tail, even where the mean improved.

| Candidate | Main first, Main → pass | Pass first, Main → pass | Pooled, Main → pass |
| --- | ---: | ---: | ---: |
| Pass 14 `b4b1bb0` | 65.5 / 116.7 → 66.2 / 100.0 | 87.1 / 166.7 → 73.6 / 133.3 | 74.5 / 150.1 → 69.6 / 116.7 |
| Pass 15 `d501dad` | 72.1 / 133.3 → 57.0 / 116.6 | 66.0 / 116.7 → 64.3 / 133.3 | 68.9 / 116.7 → 60.4 / 116.6 |
| Pass 16 `7fe3a4a` | 66.9 / 166.6 → 76.9 / 266.7 | 96.5 / 183.3 → 68.8 / 150.0 | 78.8 / 183.3 → 72.6 / 183.4 |
| Pass 17 `3866f89` | 96.7 / 233.3 → 111.5 / 333.3 | 55.0 / 83.4 → 62.3 / 149.9 | 69.9 / 150.0 → 80.6 / 200.0 |

The historical Pass 15 server had a stale optional detailed parcel index. Low requested zero detailed assets in either build and either order. The adjacent tests below used the exact archived index. The Main, Pass 14, Pass 15, Pass 16 and Pass 17 screened runtime source commits were `44fc039`, `2f77932`, `b666e54`, `50039bf` and `1585ebc`. The runtime tree and requested assets match the cited pass heads. The historical screen ran during short early focused tests. The adjacent measurements and final qualification reserved the timing window for Chromium.

| Adjacent pair | Launch order | Pass 15 drive | First Pass 16 drive |
| --- | --- | ---: | ---: |
| 1 | Pass 15 first | 62.9 / 133.4 | 73.7 / 266.7 |
| 1 | Pass 16 first | 62.8 / 133.3 | 65.2 / 149.9 |
| 2 | Pass 15 first | 72.0 / 116.7 | 62.7 / 183.5 |
| 2 | Pass 16 first | 83.0 / 150.0 | 63.8 / 116.7 |
| **Pooled** | Both | **69.3 / 133.4** | **66.1 / 150.0** |

### Where the driving delay starts

The adjacent build comparison isolates the change between the end of Pass 15 (`d501dad`, runtime `b666e54`) and the first Pass 16 commit (`56cba0a`). That commit introduced parked-trim compaction and cached some compact foliage decisions. Four uninstrumented pairs gave three higher p95s on the new commit. The pooled mean improved from 69.3 to 66.1 ms while p95 rose from 133.4 to 150.0 ms. Both separately instrumented orders reproduced the p95 increase. Those instrumented runs locate stalls and are separate from the qualification batch.

| SwiftShader, Auto Low, 70 m drive | Pass 15 mean / p95 | First Pass 16 mean / p95 | Longest Pass 16 interval | Overlapping swap duration / GPU-main thread CPU |
| --- | ---: | ---: | ---: | ---: |
| Pass 15 first | 63.2 / 116.7 ms | 64.2 / 133.2 ms | 333.4 ms at 68.1 m | 332.8 / 1.46 ms |
| Pass 16 first | 62.5 / 116.7 ms | 74.1 / 216.7 ms | 450.0 ms at 8.1 m | 436.2 / 0.89 ms |

In the 450.0 ms interval, the longest presentation event occupied 436.1 ms in Chrome’s post-submit swap stage. Viz reported one pending swap, its limit, about 2 ms into the event. It acknowledged the swap about 436.2 ms after the event began. The main-thread V8 sample recorded 358.6 ms idle in the overlapping callback observation window. Other large Pass 16 waits occurred at 15 and 66 m. One preceding 248.4 ms swap used 51.5 ms on its GPU thread, so the amount of thread work varied. The longest waits occur after graphics submission. The underlying driver, SwiftShader worker or scheduling dependency remains unresolved.

Both builds held the same resident tiles throughout each drive. The timed routes logged no shader compile or link, texture upload, render-target or viewport resize, or world-asset fetch. The archive’s 55-instance, 23,100-triangle Coupe trim draw was present each Pass 15 frame and absent on Pass 16. Its 3,520-byte matrix buffer had zero recorded allocations or writes during either timed route. Program switches fell by approximately one per frame. First-order index bytes were 280,156 → 281,302 with one additional sampled interval. Reverse-order index bytes fell 294,406 → 273,502. The principal foliage matrix buffer, identified by its 163,200-byte capacity, received 23 → 23 updates and 58,880 → 57,344 bytes in the first order, and 22 → 25 updates and 56,768 → 62,592 bytes in the reverse order. The counts describe actual WebGL submissions. The first-generation generic matrix flag missed Three’s divisor-before-pointer setup, so this comparison uses the archive’s known buffer capacities.

The sampled inclusive parked CPU time was below sample resolution in the first order and 2.2 ms total in the reverse order. Compact foliage increased 1.6 → 14.9 ms and 8.2 → 18.3 ms across the full drives. Software scenery moved 48.3 → 77.8 ms and 103.4 → 78.0 ms. Rapier advance moved 292.3 → 306.3 ms and 256.0 → 334.5 ms with unchanged source. Long callback gaps can increase fixed-step catch-up. At the same time, container quota-throttled periods fell from 38 of 53 to 37 of 56, and from 38 of 54 to 37 of 60. These aggregate counters cover the whole container in each run. `56cba0a` is the first measured adjacent commit to reproduce the driving tail in both instrumented orders. The measurements rule out extra parked uploads, extra shader compilation, and tile refresh as explanations for the captured route. The reason for the presentation wait remains unresolved.

### Separate parked and foliage controls

Restoring the stock parked render batch while mounted put approximately 23,100 extra invisible trim triangles back into the drive. The results split by launch order. Restoring only the Pass 15 foliage code in first Pass 16 also split by order. Both controls used one fresh pair per order. Pass 18 keeps compact foliage and the compact parked render batch. It rejects an entire off-screen parking row before testing individual cars and refreshes any archived transform that changed while culled. The new test rotates away, changes the archive transform, and rotates back to check that the correct matrix is displayed. This is a bounded CPU optimization. The controls leave the long presentation wait unexplained.

| Control | Stock first, stock → control | Control first, stock → control | Pooled, stock → control |
| --- | ---: | ---: | ---: |
| Pass 17, stock parked batch while mounted | 72.1 / 183.4 → 67.4 / 150.1 | 64.7 / 133.3 → 83.3 / 183.3 | 68.2 / 150.0 → 74.5 / 166.7 |
| First Pass 16, Pass 15 foliage only | 74.9 / 133.4 → 63.8 / 150.0 | 69.0 / 183.3 → 70.3 / 150.0 | 71.8 / 183.3 → 66.9 / 150.0 |

[Historical frame intervals, all scenarios and attempt validity](evidence/pass18/bisection-and-ablation.json) · [Chromium and WebGL measurements](evidence/pass18/drive-trace.json)
