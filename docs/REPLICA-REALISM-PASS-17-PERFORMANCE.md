# Replica realism pass 17 frame times

The matched baseline is Main `76286da`. Its served artifact has identical client, server, public assets and build configuration to the pinned revision. The measured viewport is 960 × 540, drawing at 384 × 216 on Chromium SwiftShader Auto Low. The benchmark uses a fresh browser process for each build and repeats both launch orders. The native spawn and camera, 14 m sidewalk, and 70 m Courier drive match the prior pass.

The final qualification pins both builds to the same four guest CPUs, matching the environment's four-CPU quota. Exploratory traces used all five guest CPUs and showed frequent aggregate quota throttling. Each batch keeps its own logs and is labeled separately. The same-build control uses the final batch's process and CPU settings.

The harness uses `BASELINE_MAP=replica`, `REPLICA_PRESET=auto`, `REPLICA_BENCH_BROWSER=fresh`, `REPLICA_BENCH_FRAMES=48`, `REPLICA_BENCH_SIDEWALK=1` and `REPLICA_BENCH_METRES=70`. The primary process affinity is CPU 0–3. Select the launch order with `REPLICA_BENCH_ORDER` and point both URLs at Main for a same-build control. [Benchmark entry point](../tools/bench-replica.mjs)

## Qualification on the final runtime

The final candidate is `1585ebc0581ac95f3faf3b03d2d85ed1213ff025`. The six required driving pairs completed, with three per order. The pooled on-foot stationary mean and p95 improved. The driving mean rose by 1.6 ms and p95 by 83.3 ms. The median paired driving p95 moved by +166.7 ms when Main launched first and −66.7 ms when Pass 17 launched first. All three Main-first p95 comparisons were slower. Two of three Pass-17-first comparisons were faster. This order effect, the failed pooled driving metrics and the short keyboard samples leave the no-regression gate open.

All six paired walks reached the surveyed endpoint and stayed within the route tolerances. Every Main sample had 30 intervals or fewer. The primary pool is empty, so no keyboard gate result can be claimed from these six pairs. The inclusive summary keeps all six and shows how the result changes with launch order.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 17.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 168.0 / 283.3 → 89.9 / 116.7 | 129.0 / 216.7 → 90.3 / 116.7 (excluded) | 92.0 / 150.1 → 118.9 / 333.4 | +26.9 / +183.3 |
| 1, Pass 17 first | 159.7 / 250.0 → 103.8 / 183.3 | 146.4 / 183.2 → 109.3 / 166.7 (excluded) | 165.5 / 250.0 → 110.5 / 183.3 | -55.0 / -66.7 |
| 2, Main first | 141.0 / 233.3 → 100.3 / 150.0 | 179.4 / 316.7 → 89.9 / 150.0 (excluded) | 186.7 / 283.3 → 168.3 / 433.3 | -18.3 / +150.0 |
| 2, Pass 17 first | 145.5 / 233.4 → 125.0 / 216.6 | 168.1 / 250.1 → 228.3 / 433.3 (excluded) | 158.9 / 283.3 → 169.5 / 350.0 | +10.7 / +66.7 |
| 3, Main first | 132.3 / 233.4 → 129.9 / 250.0 | 162.5 / 183.5 → 174.2 / 250.0 (excluded) | 104.9 / 166.6 → 140.9 / 333.3 | +36.1 / +166.7 |
| 3, Pass 17 first | 171.2 / 350.0 → 134.0 / 216.6 | 152.9 / 283.3 → 180.2 / 233.4 (excluded) | 163.9 / 349.9 → 143.5 / 250.0 | -20.3 / -99.9 |
| **All valid pairs pooled** | 152.9 / 266.7 → 113.8 / 216.6 | — → — | 136.8 / 250.0 → 138.4 / 333.3 | -3.8 / +108.3 median |
| Main first pooled | 147.1 / 249.9 → 106.7 / 166.6 | — → — | 116.9 / 233.3 → 139.6 / 333.4 | +26.9 / +166.7 median |
| Pass 17 first pooled | 158.8 / 316.6 → 120.9 / 216.6 | — → — | 162.7 / 300.0 → 137.1 / 250.0 | -20.3 / -66.7 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 3 valid stationary, 0 valid keyboard walk, 3 valid driving pairs.
- Pass 17 first — 3 valid stationary, 0 valid keyboard walk, 3 valid driving pairs.

Excluded samples and reasons

- 1, Main first. Keyboard walk — Main produced 27 intervals (requires >30).
- 1, Pass 17 first. Keyboard walk — Main produced 23 intervals (requires >30).
- 2, Main first. Keyboard walk — Main produced 21 intervals (requires >30).
- 2, Pass 17 first. Keyboard walk — Main produced 23 intervals (requires >30). Keyboard walk — Pass 17 produced 20 intervals (requires >30).
- 3, Main first. Keyboard walk — Main produced 24 intervals (requires >30). Keyboard walk — Pass 17 produced 22 intervals (requires >30).
- 3, Pass 17 first. Keyboard walk — Main produced 23 intervals (requires >30). Keyboard walk — Pass 17 produced 21 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 155.3 / 266.6 → 131.2 / 233.4 |
| Main first | 154.9 / 316.7 → 109.0 / 166.7 |
| Pass 17 first | 155.8 / 266.6 → 159.5 / 433.3 |

- Three valid driving pairs per order — yes
- All six pooled non-regression metrics — fail
- Pooled gate with required driving coverage — fail

[Final paired raw intervals](evidence/pass17/final-matched.json)

## Same-build control

Both slots use Main. No walking pair met the frame-count requirement. One otherwise valid driving pair measured p95 of 516.6 ms in one slot and 250.0 ms in the other. This quantifies the variation across fresh browser processes under the same CPU pinning.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main slot A → Main slot B.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main slot A first | 161.8 / 283.3 → 275.0 / 500.0 | 286.7 / 483.4 → 144.0 / 200.0 (excluded) | 253.0 / 516.6 → 166.0 / 250.0 | -87.0 / -266.6 |
| 1, Main slot B first | 161.5 / 400.0 → 143.4 / 233.3 | 179.0 / 483.2 → 240.7 / 1033.3 (excluded) | 173.6 / 349.9 → 162.3 / 233.4 | -11.2 / -116.5 |
| 2, Main slot A first | 128.1 / 216.6 → 110.8 / 233.3 | 174.2 / 316.7 → 121.7 / 249.9 (excluded) | 144.4 / 216.7 → 120.6 / 250.0 | -23.8 / +33.3 |
| 2, Main slot B first | 142.0 / 216.7 → 68.1 / 99.9 | 156.8 / 216.7 → 156.0 / 216.6 (excluded) | 129.6 / 216.6 → 171.0 / 250.1 | +41.4 / +33.5 |
| **All valid pairs pooled** | 148.3 / 250.1 → 149.3 / 350.0 | — → — | 166.9 / 349.9 → 151.8 / 250.0 | -17.5 / -41.6 median |
| Main slot A first pooled | 145.0 / 266.7 → 192.9 / 416.6 | — → — | 187.9 / 416.7 → 139.5 / 250.0 | -55.4 / -116.6 median |
| Main slot B first pooled | 151.7 / 250.1 → 105.7 / 200.0 | — → — | 149.2 / 283.3 → 166.7 / 233.4 | +15.1 / -41.5 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main slot A first — 2 valid stationary, 0 valid keyboard walk, 2 valid driving pairs.
- Main slot B first — 2 valid stationary, 0 valid keyboard walk, 2 valid driving pairs.

Excluded samples and reasons

- 1, Main slot A first. Keyboard walk — Main slot A produced 15 intervals (requires >30). Keyboard walk — Main slot B produced 25 intervals (requires >30).
- 1, Main slot B first. Keyboard walk — Main slot A produced 23 intervals (requires >30). Keyboard walk — Main slot B produced 18 intervals (requires >30).
- 2, Main slot A first. Keyboard walk — Main slot A produced 22 intervals (requires >30). Keyboard walk — Main slot B produced 30 intervals (requires >30).
- 2, Main slot B first. Keyboard walk — Main slot A produced 22 intervals (requires >30). Keyboard walk — Main slot B produced 22 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 191.5 / 483.2 → 158.1 / 316.6 |
| Main slot A first | 219.8 / 483.4 → 131.8 / 216.8 |
| Main slot B first | 168.1 / 266.6 → 194.2 / 316.6 |

[Main-vs-Main paired raw intervals](evidence/pass17/main-control.json)

## Supplemental all-CPU comparison

The six primary pairs produced no qualified keyboard walk, so the 70 m drive and the same 14 m keyboard walk were repeated with fresh processes and the original affinity of all five guest CPUs. Both walks qualified. Their pooled mean improved by 4.9 ms and p95 rose from 100.0 to 100.1 ms. Driving was 55.0 / 100.0 → 60.8 / 150.0 ms pooled, with positive mean deltas in both orders. This remains a separate batch.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 17.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 144.1 / 233.4 → 69.1 / 116.6 | 69.7 / 100.1 → 57.4 / 83.3 | 57.7 / 100.1 → 58.3 / 100.1 | +0.6 / +0.0 |
| 1, Pass 17 first | 60.8 / 99.9 → 59.4 / 83.4 | 65.4 / 100.0 → 69.0 / 116.7 | 52.5 / 100.0 → 63.5 / 183.4 | +11.0 / +83.4 |
| **All valid pairs pooled** | 102.4 / 216.6 → 64.2 / 100.0 | 67.5 / 100.0 → 62.6 / 100.1 | 55.0 / 100.0 → 60.8 / 150.0 | +5.8 / +41.7 median |
| Main first pooled | 144.1 / 233.4 → 69.1 / 116.6 | 69.7 / 100.1 → 57.4 / 83.3 | 57.7 / 100.1 → 58.3 / 100.1 | +0.6 / +0.0 median |
| Pass 17 first pooled | 60.8 / 99.9 → 59.4 / 83.4 | 65.4 / 100.0 → 69.0 / 116.7 | 52.5 / 100.0 → 63.5 / 183.4 | +11.0 / +83.4 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.
- Pass 17 first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 67.5 / 100.0 → 62.6 / 100.1 |
| Main first | 69.7 / 100.1 → 57.4 / 83.3 |
| Pass 17 first | 65.4 / 100.0 → 69.0 / 116.7 |

[Supplemental paired raw intervals](evidence/pass17/affinity-control.json)

The four-CPU pairs spent roughly a quarter to a third of aggregate observed guest CPU time in steal, the time virtual CPUs were waiting to be scheduled. Both build slots shared the environment. These pair-wide counters cannot identify the cause of an individual frame. [Guest CPU and cgroup counters](evidence/pass17/guest-cpu-counters.json)

## What the drive trace can explain

The Pass 16 slowdown reproduced in both traced orders. Its six longest frame intervals had no shader operations or tile requests. Five intervals spent at most 0.7 ms in recorded WebGL upload calls. The sixth spent 4.9 ms of a 283.3 ms frame interval there. The largest wait sat in the Chromium GPU compositor's `SwapBuffers`, with 348.46 ms wall time and 2.17 ms on that thread. Renderer garbage collection totaled at most 10.4 ms over an entire measured Pass 16 drive. Both builds kept the same near and far stream tiles, requested no rich baked assets, and fetched the existing radio clip once. The clip request overlapped only one of the six long intervals. The compositor timestamps show where the wait happened. They leave the cost of queued graphics work and system scheduling unresolved. [Trace summary](evidence/pass17/starting-trace-summary.json)

The low ground shader and renderer still use the same texture and detail paths. The detailed pedestrian rigs, rendered-sidewalk grounding, and the new near tree meshes run on the detailed presets. The low foliage draw still tests view bounds and uploads changes to its compact visible arrays. The Pass 17 foliage changes reduce child-plane checks and temporary work during camera motion.

The compact parked renderer reuses an identical frustum, tries the previous rejecting plane first, shares parent transform updates, and skips GPU writes when an offscreen source changes. The resulting visible order and ownership match the prior renderer. In a repeated 91-pose differential the visible matrices match exact frustum tests through a take, a return and parent movement. A separate synthetic run reduced subsystem driving p95 from 0.0361 to 0.0244 ms with the same matrix upload bytes. [Parked trim subsystem measurements](evidence/pass17/parked-subsystem.json)

The static scenery index update now keeps an unchanged suffix at the same buffer offsets when an equal-size visibility swap replaces earlier chunks. Its finer bounds test only the frustum planes intersecting their parent. A regression test checks the exact index bytes and upload range across a camera turn. The HUD also reads phone and practice flags directly instead of constructing full views.

## Parked-buffer controls

Disabling only parked-trim compaction in the pilot improved measured driving in both orders, while submitting about 23,100 additional triangles per measured route frame. Stationary and keyboard results diverged by launch order, and both pooled values worsened for each scene. These two pairs show a tradeoff in this setup. They do not establish whether the presentation wait came from matrix uploads, GPU scheduling, or another interaction. In the longest compact-drive intervals, synchronous uploads took only a fraction of the elapsed time.

A second control gave each compact view three rotating GPU buffer owners and retained exact visible order. Driving improved in the rotating-buffer-first pair and worsened substantially in the reverse pair. Both orders had short keyboard samples. The retained renderer uses one compact buffer. The alternate stable-slot simulation reduced transfer bytes by 57% while increasing p95 in that small CPU fixture and changing instance order. [Stable-slot experiment](evidence/pass17/parked-stable-slot.json)


### Instrumented Pass 16 replay

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 16.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 79.2 / 150.0 → 61.5 / 83.4 | 77.6 / 133.3 → 86.4 / 133.2 | 60.8 / 100.1 → 67.8 / 200.0 | +7.0 / +99.9 |
| 1, Pass 16 first | 61.5 / 83.2 → 60.8 / 100.0 | 63.9 / 116.6 → 93.0 / 149.9 | 62.3 / 116.7 → 65.0 / 200.0 | +2.7 / +83.3 |
| **All valid pairs pooled** | 70.3 / 133.4 → 61.1 / 99.9 | 70.1 / 133.3 → 89.5 / 133.3 | 61.6 / 116.7 → 66.4 / 200.0 | +4.8 / +91.6 median |
| Main first pooled | 79.2 / 150.0 → 61.5 / 83.4 | 77.6 / 133.3 → 86.4 / 133.2 | 60.8 / 100.1 → 67.8 / 200.0 | +7.0 / +99.9 median |
| Pass 16 first pooled | 61.5 / 83.2 → 60.8 / 100.0 | 63.9 / 116.6 → 93.0 / 149.9 | 62.3 / 116.7 → 65.0 / 200.0 | +2.7 / +83.3 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.
- Pass 16 first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 70.1 / 133.3 → 89.5 / 133.3 |
| Main first | 77.6 / 133.3 → 86.4 / 133.2 |
| Pass 16 first | 63.9 / 116.6 → 93.0 / 149.9 |

[Paired raw intervals](evidence/pass17/p16-trace.json)

### First Pass 17 optimization pilot

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 17 pilot.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 61.1 / 100.0 → 54.5 / 66.7 | 58.8 / 100.0 → 60.1 / 100.0 | 53.5 / 83.4 → 60.0 / 116.7 | +6.6 / +33.3 |
| 1, Pass 17 pilot first | 62.8 / 116.7 → 56.6 / 100.0 | 57.2 / 100.0 → 60.8 / 99.9 | 54.3 / 100.0 → 57.9 / 116.6 | +3.6 / +16.6 |
| **All valid pairs pooled** | 62.0 / 100.1 → 55.6 / 100.0 | 58.0 / 100.0 → 60.4 / 100.0 | 53.9 / 100.0 → 58.9 / 116.6 | +5.1 / +24.9 median |
| Main first pooled | 61.1 / 100.0 → 54.5 / 66.7 | 58.8 / 100.0 → 60.1 / 100.0 | 53.5 / 83.4 → 60.0 / 116.7 | +6.6 / +33.3 median |
| Pass 17 pilot first pooled | 62.8 / 116.7 → 56.6 / 100.0 | 57.2 / 100.0 → 60.8 / 99.9 | 54.3 / 100.0 → 57.9 / 116.6 | +3.6 / +16.6 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.
- Pass 17 pilot first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 58.0 / 100.0 → 60.4 / 100.0 |
| Main first | 58.8 / 100.0 → 60.1 / 100.0 |
| Pass 17 pilot first | 57.2 / 100.0 → 60.8 / 99.9 |

[Paired raw intervals](evidence/pass17/perf-pilot.json)

### Compact and full parked-draw control

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Compact single buffer → Full parked draws.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Compact single buffer first | 78.5 / 150.0 → 109.7 / 200.0 | 64.2 / 116.7 → 90.0 / 166.7 | 63.8 / 166.6 → 61.3 / 116.6 | -2.4 / -50.0 |
| 1, Full parked draws first | 69.8 / 116.7 → 61.1 / 100.0 | 68.3 / 116.6 → 61.6 / 99.9 | 98.0 / 283.3 → 66.7 / 116.7 | -31.3 / -166.6 |
| **All valid pairs pooled** | 74.1 / 150.0 → 85.4 / 199.9 | 66.2 / 116.6 → 73.4 / 133.4 | 77.3 / 250.0 → 63.9 / 116.6 | -16.9 / -108.3 median |
| Compact single buffer first pooled | 78.5 / 150.0 → 109.7 / 200.0 | 64.2 / 116.7 → 90.0 / 166.7 | 63.8 / 166.6 → 61.3 / 116.6 | -2.4 / -50.0 median |
| Full parked draws first pooled | 69.8 / 116.7 → 61.1 / 100.0 | 68.3 / 116.6 → 61.6 / 99.9 | 98.0 / 283.3 → 66.7 / 116.7 | -31.3 / -166.6 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Compact single buffer first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.
- Full parked draws first — 1 valid stationary, 1 valid keyboard walk, 1 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 66.2 / 116.6 → 73.4 / 133.4 |
| Compact single buffer first | 64.2 / 116.7 → 90.0 / 166.7 |
| Full parked draws first | 68.3 / 116.6 → 61.6 / 99.9 |

[Paired raw intervals](evidence/pass17/parked-full-control.json)

### Single and rotating parked buffers

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Compact single buffer → Rotating parked buffers.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Compact single buffer first | 106.9 / 200.0 → 142.7 / 266.7 | 143.6 / 250.1 → 194.4 / 250.0 (excluded) | 103.3 / 283.2 → 224.7 / 850.0 | +121.4 / +566.8 |
| 1, Rotating parked buffers first | 159.7 / 250.0 → 292.4 / 433.4 | 192.1 / 433.3 → 201.8 / 316.7 (excluded) | 141.2 / 383.3 → 132.0 / 366.6 | -9.2 / -16.7 |
| **All valid pairs pooled** | 133.3 / 233.2 → 217.5 / 366.5 | — → — | 119.2 / 350.0 → 172.7 / 483.4 | +56.1 / +275.0 median |
| Compact single buffer first pooled | 106.9 / 200.0 → 142.7 / 266.7 | — → — | 103.3 / 283.2 → 224.7 / 850.0 | +121.4 / +566.8 median |
| Rotating parked buffers first pooled | 159.7 / 250.0 → 292.4 / 433.4 | — → — | 141.2 / 383.3 → 132.0 / 366.6 | -9.2 / -16.7 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Compact single buffer first — 1 valid stationary, 0 valid keyboard walk, 1 valid driving pairs.
- Rotating parked buffers first — 1 valid stationary, 0 valid keyboard walk, 1 valid driving pairs.

Excluded samples and reasons

- 1, Compact single buffer first. Keyboard walk — Compact single buffer produced 26 intervals (requires >30). Keyboard walk — Rotating parked buffers produced 21 intervals (requires >30).
- 1, Rotating parked buffers first. Keyboard walk — Compact single buffer produced 21 intervals (requires >30). Keyboard walk — Rotating parked buffers produced 18 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 165.2 / 433.3 → 197.9 / 316.7 |
| Compact single buffer first | 143.6 / 250.1 → 194.4 / 250.0 |
| Rotating parked buffers first | 192.1 / 433.3 → 201.8 / 316.7 |

[Paired raw intervals](evidence/pass17/parked-ring-control.json)
