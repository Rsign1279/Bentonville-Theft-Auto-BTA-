# Replica realism pass 21 performance

Main is `76286da` and Pass 20 is `9bb4cbb`. The local previews use Chromium 156.0.8078.79 and ANGLE Vulkan SwiftShader on CPUs 0–4 with a four-CPU quota. The host exposes no hardware GPU. For both the investigation and qualification, each arm launches a fresh browser process at 960 × 540 with Auto resolving to Low and a 384 × 216 drawing buffer.

## Rollback comparisons

Each rollback starts at Pass 20 and changes one group. The runtime arm restores the clipping, parked instance, foliage and lighting code changed by `14ef335`. The civilian arm restores the three character source files from `86fd245`. The two baked arms restore their GLBs and matching index rows. The sidewalk arm restores the public paths and the visitor coordinates; the drive lane stays fixed. The arm in the reference column is either full Pass 20 or Main.

The diagnostic pairs keep the stationary warmup and 70 m keyboard-throttle route. They skip the separate sidewalk-walking sample so the drive-only comparison can repeat more quickly. Both arms use identical warmup within each pair. The first runtime/Pass 20 pair began before the other variant builds had finished. The repeat runs after all compilers and bakes stopped. Pair numbers in the linked receipts distinguish the initial and repeat samples. Frame intervals are in milliseconds.

| Rollback | Reference | First launch | Pair | Reference mean / p95 / max | Rollback mean / p95 / max | Δ mean / p95 / max | Frames Ref/Rollback |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Runtime clipping, parked, foliage and lights | Pass 20 | Pass 20 | 1 | 120.8 / 283.4 / 400.0 | 94.2 / 333.3 / 350.1 | -26.6 / +49.9 / -49.9 | 40/52 |
| Runtime clipping, parked, foliage and lights | Pass 20 | Pass 20 | 2 | 62.0 / 183.2 / 400.0 | 52.9 / 83.4 / 283.3 | -9.1 / -99.8 / -116.7 | 78/87 |
| Runtime clipping, parked, foliage and lights | Pass 20 | Rollback | 1 | 65.7 / 166.7 / 466.6 | 66.9 / 200.0 / 300.0 | +1.2 / +33.3 / -166.6 | 71/69 |
| Runtime clipping, parked, foliage and lights | Pass 20 | Rollback | 2 | 88.3 / 249.9 / 1049.9 | 58.5 / 100.0 / 366.6 | -29.7 / -149.9 / -683.3 | 64/82 |
| Runtime clipping, parked, foliage and lights | Main | Main | 1 | 53.7 / 116.7 / 183.4 | 62.3 / 216.7 / 316.7 | +8.7 / +100.0 / +133.3 | 86/77 |
| Runtime clipping, parked, foliage and lights | Main | Main | 2 | 97.5 / 216.7 / 283.3 | 92.3 / 333.4 / 433.3 | -5.3 / +116.7 / +150.0 | 47/56 |
| Runtime clipping, parked, foliage and lights | Main | Rollback | 1 | 54.1 / 100.1 / 116.8 | 61.3 / 150.0 / 349.9 | +7.2 / +49.9 / +233.1 | 85/81 |
| Runtime clipping, parked, foliage and lights | Main | Rollback | 2 | 56.6 / 100.0 / 133.3 | 66.7 / 200.0 / 283.4 | +10.1 / +100.0 / +150.1 | 81/69 |
| Civilian gait and clothes | Pass 20 | Pass 20 | 1 | 69.8 / 233.3 / 383.3 | 62.2 / 183.3 / 366.6 | -7.5 / -50.0 / -16.7 | 70/79 |
| Civilian gait and clothes | Pass 20 | Rollback | 1 | 81.9 / 283.4 / 466.6 | 59.7 / 183.3 / 300.0 | -22.2 / -100.1 / -166.6 | 60/77 |
| Civilian gait and clothes | Main | Main | 1 | 62.4 / 116.7 / 133.4 | 63.5 / 133.4 / 416.6 | +1.1 / +16.7 / +283.2 | 74/79 |
| Civilian gait and clothes | Main | Rollback | 1 | 63.1 / 116.6 / 350.0 | 54.2 / 83.4 / 350.0 | -8.8 / -33.2 / -0.0 | 74/83 |
| Square and Museum bake | Pass 20 | Pass 20 | 1 | 58.1 / 150.0 / 283.3 | 58.5 / 100.0 / 283.3 | +0.4 / -50.0 / +0.0 | 80/80 |
| Square and Museum bake | Pass 20 | Rollback | 1 | 62.4 / 166.7 / 533.2 | 65.7 / 200.0 / 333.2 | +3.3 / +33.3 / -200.0 | 79/71 |
| Square and Museum bake | Main | Main | 1 | 67.2 / 166.6 / 166.7 | 82.7 / 199.9 / 400.1 | +15.6 / +33.3 / +233.4 | 68/57 |
| Square and Museum bake | Main | Rollback | 1 | 63.3 / 149.9 / 233.3 | 66.4 / 250.0 / 333.3 | +3.1 / +100.1 / +100.0 | 74/71 |
| 8th Street parcel bake | Pass 20 | Pass 20 | 1 | 54.7 / 99.9 / 266.7 | 60.2 / 100.1 / 549.9 | +5.5 / +0.2 / +283.2 | 85/82 |
| 8th Street parcel bake | Pass 20 | Rollback | 1 | 55.1 / 83.4 / 316.6 | 58.2 / 133.3 / 316.7 | +3.1 / +49.9 / +0.1 | 82/79 |
| 8th Street parcel bake | Main | Main | 1 | 64.6 / 133.3 / 183.3 | 59.8 / 183.4 / 333.4 | -4.7 / +50.1 / +150.1 | 71/78 |
| 8th Street parcel bake | Main | Rollback | 1 | 65.7 / 150.0 / 216.7 | 77.0 / 150.0 / 333.4 | +11.4 / +0.0 / +116.7 | 69/61 |
| Northwest J sidewalk and visitors | Pass 20 | Pass 20 | 1 | 56.2 / 83.4 / 300.0 | 55.8 / 116.6 / 333.3 | -0.4 / +33.2 / +33.3 | 83/83 |
| Northwest J sidewalk and visitors | Pass 20 | Rollback | 1 | 54.6 / 99.9 / 283.3 | 89.7 / 216.7 / 716.7 | +35.2 / +116.8 / +433.4 | 84/60 |
| Northwest J sidewalk and visitors | Main | Main | 1 | 56.2 / 100.0 / 150.0 | 55.9 / 116.7 / 300.0 | -0.4 / +16.7 / +150.0 | 80/85 |
| Northwest J sidewalk and visitors | Main | Rollback | 1 | 91.0 / 166.7 / 316.6 | 61.3 / 150.0 / 299.9 | -29.7 / -16.7 / -16.7 | 50/74 |

The two baked controls served the same entry document and executable bundles as full Pass 20. Auto Low requested zero architecture, parcel, ortho-detail, rich character or rich vehicle assets in every completed arm. Those two controls still moved driving p95 by up to 50.0 ms in either direction against Pass 20. The parcel rollback lengthened the longest frame by 283.2 ms in the Pass-20-first pair. The sidewalk and civilian edits run only in detailed actor and streetscape paths on this route. The isolated sidewalk rollback produced a 716.7 ms maximum against Pass 20's 283.3 ms in one reverse-order pair.

The active runtime rollback shortened the longest frame in all four paired comparisons against Pass 20. It raised p95 in the two initial comparisons. Both clean repeats lowered p95, from 183.2 to 83.4 ms with Pass 20 first and from 249.9 to 100.0 ms with the rollback first. Against Main, all four rollback pairs had a higher p95 and a longer maximum. The clean Main-first p95 was 216.7 versus 333.4 ms, and the clean rollback-first p95 was 100.0 versus 200.0 ms. This makes the runtime group worth isolating further. The specific source of the heavier tail remains unresolved. Restoring that group alone failed the drive comparison against Main.

The Pass 20 control used six Main-versus-Main pairs per order on the same machine and harness. In Main-first order the signed differences ranged from −45.3 to +46.3 ms on mean, −116.7 to +116.7 ms on p95 and −133.1 to +216.7 ms on the longest frame. In the reverse order the ranges were −7.7 to +27.7, −16.6 to +33.4 and −116.6 to +199.9 ms. The unused-art rollbacks exceeded some of those observed ranges. The control describes sample variability and provides context for the qualification.

The corridor's Pass 20 near GLB added 3,106 triangles, one blended glass primitive and 70 glass triangles over Pass 19. Its 14 embedded images retained identical bytes. The Pass 20 parcel tile added 513 opaque triangles without changing its image bytes or draw count. The revised Pass 21 detailed GLBs preserve every embedded texture byte and material transparency count against Pass 20. This rules out fetched baked texture memory on the Low route. Glass can still add fragment work on the higher-preset corridor route.

[Raw rollback intervals and route checks](evidence/pass21/bisection.json) · [Same-build Main control](evidence/pass20/main-control.json) · [Pass 20 presentation trace and worker timings](REPLICA-REALISM-PASS-20-PERFORMANCE.md#presentation-trace)

## Render submission probes

On the complete route, both builds retained the same `0_-1` near and `-1_-1` far tiles at the sampled endpoints. Both reported 53 reachable textures estimated at 21,550,001 bytes, the same 384 × 216 drawing buffer, and only default-framebuffer submissions. Neither order recorded timed texture uploads or a viewport resize. Both builds allocated 18 buffers totaling 25,780 bytes in each measured drive.

| Launch order | Pass 20 → Pass 21 far terrain triangles per interval | All triangles per interval | Draws per interval | Mean / p95 / longest frame |
| --- | ---: | ---: | ---: | ---: |
| Pass 20 first | 2,048 → 61 | 35,002 → 32,884 | 50.73 → 50.49 | 69.4 / 133.2 / 333.3 → 75.1 / 200.0 / 300.0 |
| Pass 21 first | 2,048 → 62 | 35,102 → 33,110 | 50.98 → 50.91 | 84.7 / 283.2 / 466.6 → 58.5 / 116.6 / 316.7 |

The far terrain cull saves about 2,000 submitted triangles per interval while retaining the visible corner. The `roof_white` program stays around 11,300 triangles per interval on this specific route. The conservative slope proof applies only when the cached eye remains below the roof. Total dynamic upload bytes per interval went from 12,404 to 12,767 in the Pass-20-first comparison and from 13,301 to 11,616 in the reverse. The probe measures submitted geometry and uploads. Per-fragment coverage and native SwiftShader worker stacks require separate profiling.

The separate short diagnostic omits the sidewalk seed and keeps only the near resident tile. With that setup, both builds submit roughly 24,600–24,800 triangles per interval and do not exercise the far-terrain change. It is retained as a separate receipt.

[Complete-route WebGL submission and texture measurements](evidence/pass21/render-submission.json) · [Short route diagnostics](evidence/pass21/render-submission-short.json)

## Parked draws and viewport reuse

Two additional builds use the same full harness and content as the first Pass 21 build. One leaves original archived parked-car instance buffers active in all compact scenes, bypassing the camera-dependent parked-matrix updates. The other increases the conservative horizontal viewport cache from 1.25 m to 2.75 m, keeping the previous vertical limit and preserving viewport coverage. Each probe runs once per order against the first Pass 21 build and against Main. These small paired samples guide the follow-up change.

| Probe | Reference | Launch order | Stationary mean / p95 | Walk mean / p95 | Drive mean / p95 / max | Drive Δ mean / p95 / max |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Archive parked draws | Pass 21 | Reference first | 87.1 / 216.6 → 64.6 / 83.4 | 97.0 / 283.4 → 68.7 / 133.4 | 99.3 / 300.0 / 433.3 → 71.8 / 149.9 / 216.7 | -27.5 / -150.1 / -216.6 |
| Archive parked draws | Pass 21 | Variant first | 60.8 / 83.4 → 65.6 / 100.1 | 62.4 / 83.3 → 65.4 / 116.7 | 66.7 / 183.3 / 533.3 → 61.6 / 133.2 / 266.6 | -5.0 / -50.1 / -266.7 |
| Archive parked draws | Main | Reference first | 66.3 / 100.0 → 61.5 / 100.1 | 61.3 / 83.4 → 66.7 / 100.1 | 74.6 / 166.8 / 216.7 → 56.2 / 100.0 / 150.0 | -18.4 / -66.8 / -66.7 |
| Archive parked draws | Main | Variant first | 68.7 / 116.7 → 86.1 / 183.3 | 66.3 / 100.0 → 103.4 / 283.3 | 66.9 / 133.4 / 183.3 → 66.7 / 149.9 / 183.4 | -0.2 / +16.5 / +0.1 |
| Wider viewport reuse | Pass 21 | Reference first | 63.2 / 100.1 → 100.7 / 200.0 | 62.4 / 83.4 → 67.6 / 100.0 | 62.3 / 166.6 / 333.3 → 64.5 / 133.3 / 266.7 | +2.2 / -33.3 / -66.6 |
| Wider viewport reuse | Pass 21 | Variant first | 59.4 / 100.0 → 64.9 / 116.6 | 63.9 / 100.0 → 74.1 / 166.7 | 62.1 / 150.0 / 316.6 → 68.5 / 150.1 / 499.9 | +6.4 / +0.1 / +183.3 |
| Wider viewport reuse | Main | Reference first | 66.3 / 100.0 → 63.9 / 116.6 | 64.8 / 83.4 → 65.7 / 116.7 | 65.9 / 133.4 / 183.4 → 60.3 / 100.0 / 400.0 | -5.6 / -33.4 / +216.6 |
| Wider viewport reuse | Main | Variant first | 67.4 / 100.1 → 80.2 / 166.7 | 71.6 / 116.6 → 63.6 / 100.0 | 59.4 / 116.6 / 133.2 → 59.7 / 150.0 / 283.3 | +0.3 / +33.4 / +150.1 |

The archive-draw variant reduced driving p95 and longest frame in both orders against the first Pass 21 build, even though its endpoint geometry rose from about 32,000 to 55,000 triangles. The variant beat Main on driving mean and p95 when Main launched first. Its p95 missed by 16.5 ms in the other order, and its on-foot samples varied substantially. This isolates a lead in the dynamic parked rendering path. Driver buffer synchronization and worker scheduling remain plausible contributors to the presentation wait.

The wider viewport cache could retain more offscreen geometry. It produced a longer maximum in three of its four comparisons and raised driving mean in both comparisons against Pass 21. The original viewport cache remains.

The selected follow-up keeps compact parked rendering on foot and submits the archive buffers while mounted in a ground vehicle. This preserves the per-vehicle identity, paint and lease slots. Mounting restores the archive layer and hides the compact copy before the frame draws. Exiting re-enables compact rendering against the current archive state.

[All eight targeted probe pairs](evidence/pass21/parked-and-viewport-probes.json)

## First matched Auto Low qualification

The full harness runs the stationary native spawn, a 14 m keyboard walk on surveyed sidewalk 12289, and a 70 m drive with real throttle input. Fresh processes run Main first in six pairs and Pass 21 first in six pairs. The pose, keyboard route, native graphics settings and odometer rule match the Pass 20 control. Frame p95 uses nearest rank. All 12 pairs qualify for all three scenes. Keyboard sample counts range from 39 to 55 intervals, so this batch has no short walks to exclude. The raw results preserve both arms' recorded end poses and the odometer crossing. The largest difference between paired drive endpoints is 3.73 m.

The launch-order gate missed. In both orders stationary mean and p95 improved. With Main first, keyboard walking mean rose about 0.2 ms and driving rose on mean and p95. With Pass 21 first, driving mean improved and p95 rose. The driving median paired p95 change was +50.0 ms in both orders. The longest frame grew in all six Main-first pairs and five of the six Pass-21-first pairs. The pooled maximum is lower because Main recorded a 516.7 ms outlier when launched second. The per-pair upper tail and both p95 pools determine draft status.

| Launch order | Scenario | Valid pairs | Main mean / p95 | Pass 21 mean / p95 | Within Main |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 6 | 76.5 / 116.7 | 67.5 / 100.0 | Yes |
| Main first | Keyboard walk | 6 | 70.8 / 116.7 | 71.0 / 116.7 | No |
| Main first | Driving | 6 | 66.3 / 133.3 | 72.9 / 200.0 | No |
| Pass 21 first | Stationary on foot | 6 | 79.8 / 166.7 | 65.0 / 100.0 | Yes |
| Pass 21 first | Keyboard walk | 6 | 75.4 / 133.3 | 67.0 / 116.6 | Yes |
| Pass 21 first | Driving | 6 | 74.6 / 150.0 | 67.5 / 183.3 | No |
| Both pooled | Stationary on foot | 12 | 78.2 / 133.4 | 66.3 / 100.0 | Yes |
| Both pooled | Keyboard walk | 12 | 73.0 / 116.8 | 69.0 / 116.6 | Yes |
| Both pooled | Driving | 12 | 70.3 / 133.4 | 70.1 / 183.3 | No |

Per-order mean and p95 gate **missed**.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 21.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 75.0 / 116.6 → 74.3 / 133.3 | 74.3 / 150.0 → 87.6 / 150.0 | 62.0 / 100.1 → 81.1 / 216.6 | +19.1 / +116.5 |
| 1, Pass 21 first | 74.3 / 133.4 → 63.5 / 116.6 | 65.7 / 100.1 → 65.4 / 100.0 | 60.3 / 100.1 → 68.3 / 200.0 | +8.0 / +99.9 |
| 2, Main first | 85.4 / 183.4 → 67.7 / 99.9 | 65.1 / 100.0 → 74.1 / 116.7 | 57.7 / 83.4 → 106.5 / 300.0 | +48.8 / +216.6 |
| 2, Pass 21 first | 69.4 / 116.7 → 66.7 / 116.6 | 79.9 / 116.6 → 71.8 / 116.7 | 79.3 / 166.7 → 67.1 / 100.0 | -12.2 / -66.7 |
| 3, Main first | 69.1 / 116.7 → 61.5 / 99.9 | 68.3 / 116.6 → 72.9 / 116.7 | 65.5 / 133.3 → 68.4 / 133.3 | +2.9 / +0.0 |
| 3, Pass 21 first | 69.1 / 116.6 → 68.1 / 100.1 | 69.7 / 116.7 → 67.3 / 116.6 | 78.0 / 150.0 → 86.2 / 283.3 | +8.2 / +133.3 |
| 4, Main first | 78.5 / 116.7 → 79.2 / 116.7 | 75.6 / 133.3 → 66.3 / 100.0 | 79.0 / 183.3 → 68.3 / 133.4 | -10.7 / -49.9 |
| 4, Pass 21 first | 70.1 / 116.6 → 65.6 / 83.4 | 88.0 / 200.0 → 69.0 / 116.7 | 69.6 / 133.4 → 63.5 / 133.4 | -6.1 / +0.0 |
| 5, Main first | 74.0 / 100.0 → 61.1 / 83.4 | 75.7 / 116.7 → 64.5 / 83.4 | 68.7 / 133.4 → 59.7 / 166.6 | -8.9 / +33.2 |
| 5, Pass 21 first | 67.0 / 116.6 → 63.2 / 83.4 | 67.6 / 116.6 → 62.7 / 99.9 | 61.5 / 116.6 → 64.8 / 216.7 | +3.3 / +100.1 |
| 6, Main first | 77.1 / 116.7 → 61.5 / 83.3 | 67.3 / 116.7 → 65.7 / 83.4 | 68.7 / 133.3 → 67.6 / 200.0 | -1.1 / +66.7 |
| 6, Pass 21 first | 128.8 / 266.7 → 62.8 / 99.9 | 87.3 / 183.3 → 66.3 / 100.0 | 121.9 / 316.7 → 59.7 / 100.0 | -62.2 / -216.7 |
| **All valid pairs pooled** | 78.2 / 133.4 → 66.3 / 100.0 | 73.0 / 116.8 → 69.0 / 116.6 | 70.3 / 133.4 → 70.1 / 183.3 | +0.9 / +50.0 median |
| Main first pooled | 76.5 / 116.7 → 67.5 / 100.0 | 70.8 / 116.7 → 71.0 / 116.7 | 66.3 / 133.3 → 72.9 / 200.0 | +0.9 / +50.0 median |
| Pass 21 first pooled | 79.8 / 166.7 → 65.0 / 100.0 | 75.4 / 133.3 → 67.0 / 116.6 | 74.6 / 150.0 → 67.5 / 183.3 | -1.4 / +50.0 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 6 valid stationary, 6 valid keyboard walk, 6 valid driving pairs.
- Pass 21 first — 6 valid stationary, 6 valid keyboard walk, 6 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 73.0 / 116.8 → 69.0 / 116.6 |
| Main first | 70.8 / 116.7 → 71.0 / 116.7 |
| Pass 21 first | 75.4 / 133.3 → 67.0 / 116.6 |

### Driving longest-frame and paired changes

| Launch order and pair | Main mean / p95 / max | Comparison mean / p95 / max | Δ mean / p95 / max |
| --- | ---: | ---: | ---: |
| matched-1-baseline-first | 62.0 / 100.1 / 133.3 | 81.1 / 216.6 / 349.9 | 19.1 / 116.5 / 216.6 |
| matched-2-baseline-first | 57.7 / 83.4 / 116.7 | 106.5 / 300.0 / 483.3 | 48.8 / 216.6 / 366.6 |
| matched-3-baseline-first | 65.5 / 133.3 / 166.6 | 68.4 / 133.3 / 350.0 | 2.9 / 0.0 / 183.4 |
| matched-4-baseline-first | 79.0 / 183.3 / 266.6 | 68.3 / 133.4 / 333.3 | -10.7 / -49.9 / 66.7 |
| matched-5-baseline-first | 68.7 / 133.4 / 166.6 | 59.7 / 166.6 / 249.9 | -8.9 / 33.2 / 83.3 |
| matched-6-baseline-first | 68.7 / 133.3 / 183.3 | 67.6 / 200.0 / 383.4 | -1.1 / 66.7 / 200.1 |
| matched-1-candidate-first | 60.3 / 100.1 / 150.0 | 68.3 / 200.0 / 316.7 | 8.0 / 99.9 / 166.7 |
| matched-2-candidate-first | 79.3 / 166.7 / 300.0 | 67.1 / 100.0 / 416.8 | -12.2 / -66.7 / 116.8 |
| matched-3-candidate-first | 78.0 / 150.0 / 216.8 | 86.2 / 283.3 / 433.3 | 8.2 / 133.3 / 216.5 |
| matched-4-candidate-first | 69.6 / 133.4 / 316.7 | 63.5 / 133.4 / 333.3 | -6.1 / 0.0 / 16.6 |
| matched-5-candidate-first | 61.5 / 116.6 / 250.0 | 64.8 / 216.7 / 300.0 | 3.3 / 100.1 / 50.0 |
| matched-6-candidate-first | 121.9 / 316.7 / 516.7 | 59.7 / 100.0 / 399.9 | -62.2 / -216.7 / -116.8 |

| Launch order | Metric | Signed Δ range | Median Δ | Slower / tied / faster | Outside Main control spread |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline-first | Mean | -10.7 to +48.8 | +0.9 | 3 / 0 / 3 | 1 |
| baseline-first | p95 | -49.9 to +216.6 | +50.0 | 4 / 1 / 1 | 1 |
| baseline-first | Longest frame | +66.7 to +366.6 | +191.8 | 6 / 0 / 0 | 1 |
| candidate-first | Mean | -62.2 to +8.2 | -1.4 | 3 / 0 / 3 | 2 |
| candidate-first | p95 | -216.7 to +133.3 | +50.0 | 3 / 1 / 2 | 5 |
| candidate-first | Longest frame | -116.8 to +216.5 | +83.4 | 5 / 0 / 1 | 2 |


[All qualifying frame intervals and positions](evidence/pass21/qualification-round1.json) · [Full identical-code control](evidence/pass20/main-control.json)

## Mounted-only qualification

The selected runtime `2063ee3` passed six valid pairs per launch order in every scenario. All walks qualify with 33–58 intervals. The measured drive endpoints were within 1.66 m in every pair, including the one-frame odometer finish tolerance. The harness, launch settings and same-build control are the same as the first round.

The mounted-only change brought driving and keyboard walking within Main on mean and p95 in both orders. Driving p95 improved from 116.7 to 100.1 ms with Main first and from 133.4 to 116.7 ms in reverse. Paired driving median p95 fell 8.4 and 16.5 ms respectively. The largest driving frame fell from 233.3 to 200.0 ms with Main first and from 283.3 to 250.0 ms with Pass 21 first. Seven of the 12 individual maximum frames improved.

Main-first stationary p95 rose from 100.0 to 116.7 ms. The stationary paired median p95 change was 0.0 ms in both orders. The corresponding Main-first identical-code stationary p95 changes ranged from −83.3 to +150.0 ms. The largest stationary frame in the selected comparison fell in both orders. These controls give context for the p95 difference. The per-order gate still missed, so the PR is draft.

| Launch order | Scenario | Valid pairs | Main mean / p95 | Pass 21 mean / p95 | Within Main |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 6 | 67.9 / 100.0 | 66.0 / 116.7 | No |
| Main first | Keyboard walk | 6 | 70.1 / 116.7 | 68.5 / 116.7 | Yes |
| Main first | Driving | 6 | 61.2 / 116.7 | 59.9 / 100.1 | Yes |
| Pass 21 first | Stationary on foot | 6 | 72.0 / 133.3 | 65.9 / 116.6 | Yes |
| Pass 21 first | Keyboard walk | 6 | 71.5 / 133.4 | 63.1 / 100.0 | Yes |
| Pass 21 first | Driving | 6 | 64.4 / 133.4 | 60.9 / 116.7 | Yes |
| Both pooled | Stationary on foot | 12 | 69.9 / 116.7 | 65.9 / 116.7 | Yes |
| Both pooled | Keyboard walk | 12 | 70.8 / 133.3 | 65.7 / 116.6 | Yes |
| Both pooled | Driving | 12 | 62.7 / 133.2 | 60.4 / 116.7 | Yes |

Per-order mean and p95 gate **missed**.

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 21.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 79.5 / 133.3 → 64.9 / 116.7 | 68.0 / 116.6 → 67.0 / 116.6 | 65.5 / 133.4 → 61.2 / 116.6 | -4.3 / -16.8 |
| 1, Pass 21 first | 67.7 / 133.3 → 59.0 / 83.3 | 62.7 / 116.6 → 62.9 / 83.3 | 61.6 / 133.2 → 58.3 / 116.7 | -3.2 / -16.5 |
| 2, Main first | 63.2 / 83.3 → 59.0 / 83.3 | 63.1 / 100.0 → 59.8 / 100.0 | 60.9 / 116.6 → 58.6 / 100.0 | -2.2 / -16.6 |
| 2, Pass 21 first | 64.2 / 83.4 → 60.1 / 100.1 | 63.9 / 100.0 → 62.4 / 116.7 | 58.4 / 116.6 → 59.1 / 116.7 | +0.6 / +0.1 |
| 3, Main first | 66.3 / 116.7 → 82.3 / 183.3 | 72.6 / 116.7 → 96.3 / 200.1 | 64.3 / 116.7 → 62.8 / 116.6 | -1.6 / -0.1 |
| 3, Pass 21 first | 75.0 / 116.7 → 61.1 / 100.1 | 105.6 / 266.6 → 63.0 / 100.0 | 56.4 / 99.9 → 56.1 / 83.3 | -0.3 / -16.6 |
| 4, Main first | 66.3 / 83.4 → 60.4 / 83.4 | 82.1 / 183.3 → 71.2 / 116.7 | 59.3 / 116.7 → 57.5 / 100.0 | -1.8 / -16.7 |
| 4, Pass 21 first | 84.0 / 166.7 → 64.6 / 99.9 | 73.4 / 133.3 → 63.9 / 100.0 | 100.0 / 233.4 → 81.8 / 166.7 | -18.2 / -66.7 |
| 5, Main first | 67.4 / 100.0 → 64.9 / 100.0 | 73.0 / 133.3 → 65.7 / 116.7 | 60.4 / 116.7 → 61.5 / 116.7 | +1.0 / +0.0 |
| 5, Pass 21 first | 69.4 / 116.6 → 70.5 / 150.0 | 65.4 / 100.0 → 62.7 / 100.0 | 62.0 / 133.4 → 56.7 / 83.4 | -5.3 / -50.0 |
| 6, Main first | 64.6 / 99.9 → 64.6 / 116.7 | 65.1 / 100.0 → 61.6 / 83.4 | 57.4 / 100.1 → 58.1 / 100.0 | +0.7 / -0.1 |
| 6, Pass 21 first | 71.5 / 116.6 → 79.9 / 133.3 | 71.5 / 150.0 → 63.9 / 116.7 | 62.4 / 116.8 → 59.9 / 116.7 | -2.5 / -0.1 |
| **All valid pairs pooled** | 69.9 / 116.7 → 65.9 / 116.7 | 70.8 / 133.3 → 65.7 / 116.6 | 62.7 / 133.2 → 60.4 / 116.7 | -2.0 / -16.5 median |
| Main first pooled | 67.9 / 100.0 → 66.0 / 116.7 | 70.1 / 116.7 → 68.5 / 116.7 | 61.2 / 116.7 → 59.9 / 100.1 | -1.7 / -8.4 median |
| Pass 21 first pooled | 72.0 / 133.3 → 65.9 / 116.6 | 71.5 / 133.4 → 63.1 / 100.0 | 64.4 / 133.4 → 60.9 / 116.7 | -2.9 / -16.5 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 6 valid stationary, 6 valid keyboard walk, 6 valid driving pairs.
- Pass 21 first — 6 valid stationary, 6 valid keyboard walk, 6 valid driving pairs.

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 70.8 / 133.3 → 65.7 / 116.6 |
| Main first | 70.1 / 116.7 → 68.5 / 116.7 |
| Pass 21 first | 71.5 / 133.4 → 63.1 / 100.0 |

### Mounted-only driving longest-frame and paired changes

| Launch order and pair | Main mean / p95 / max | Comparison mean / p95 / max | Δ mean / p95 / max |
| --- | ---: | ---: | ---: |
| matched-1-baseline-first | 65.5 / 133.4 / 200.0 | 61.2 / 116.6 / 166.7 | -4.3 / -16.8 / -33.3 |
| matched-2-baseline-first | 60.9 / 116.6 / 216.7 | 58.6 / 100.0 / 200.0 | -2.2 / -16.6 / -16.7 |
| matched-3-baseline-first | 64.3 / 116.7 / 150.0 | 62.8 / 116.6 / 200.0 | -1.6 / -0.1 / 50.0 |
| matched-4-baseline-first | 59.3 / 116.7 / 166.6 | 57.5 / 100.0 / 133.4 | -1.8 / -16.7 / -33.2 |
| matched-5-baseline-first | 60.4 / 116.7 / 233.3 | 61.5 / 116.7 / 133.4 | 1.0 / 0.0 / -99.9 |
| matched-6-baseline-first | 57.4 / 100.1 / 133.4 | 58.1 / 100.0 / 166.6 | 0.7 / -0.1 / 33.2 |
| matched-1-candidate-first | 61.6 / 133.2 / 166.6 | 58.3 / 116.7 / 183.4 | -3.2 / -16.5 / 16.8 |
| matched-2-candidate-first | 58.4 / 116.6 / 150.0 | 59.1 / 116.7 / 233.3 | 0.6 / 0.1 / 83.3 |
| matched-3-candidate-first | 56.4 / 99.9 / 133.4 | 56.1 / 83.3 / 149.9 | -0.3 / -16.6 / 16.5 |
| matched-4-candidate-first | 100.0 / 233.4 / 283.3 | 81.8 / 166.7 / 250.0 | -18.2 / -66.7 / -33.3 |
| matched-5-candidate-first | 62.0 / 133.4 / 183.3 | 56.7 / 83.4 / 150.0 | -5.3 / -50.0 / -33.3 |
| matched-6-candidate-first | 62.4 / 116.8 / 166.6 | 59.9 / 116.7 / 133.3 | -2.5 / -0.1 / -33.3 |

| Launch order | Metric | Signed Δ range | Median Δ | Slower / tied / faster | Outside Main control spread |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline-first | Mean | -4.3 to +1.0 | -1.7 | 2 / 0 / 4 | 0 |
| baseline-first | p95 | -16.8 to +0.0 | -8.4 | 0 / 1 / 5 | 0 |
| baseline-first | Longest frame | -99.9 to +50.0 | -25.0 | 2 / 0 / 4 | 0 |
| candidate-first | Mean | -18.2 to +0.6 | -2.9 | 1 / 0 / 5 | 1 |
| candidate-first | p95 | -66.7 to +0.1 | -16.5 | 1 / 0 / 5 | 2 |
| candidate-first | Longest frame | -33.3 to +83.3 | -8.4 | 3 / 0 / 3 | 0 |


[All selected-runtime frame intervals and route checks](evidence/pass21/qualification.json) · [Complete same-build Main comparison](evidence/pass20/main-control.json)

## High chase test beside the Square arcade

Both fresh-process pairs drove 44 m on surveyed lanes 29440, 29438, 29436, 25882, 25884 and 25886 at 15:51. The viewport was 960 × 540 and SwiftShader rendered 528 × 297 on High. The reference is Pass 20. This test used the first Pass 21 runtime with the same detailed artwork as the selected runtime. The mounted change runs only on the compact software path. The routes finished within 0.36 m of one another in both orders.

| Launch order | Pass 20 mean / p95 | Pass 21 mean / p95 | Intervals |
| --- | ---: | ---: | ---: |
| Pass 20 first | 1,014.4 / 1,350.0 ms | 1,036.9 / 1,199.9 ms | 15 / 14 |
| Pass 21 first | 966.6 / 1,249.9 ms | 995.2 / 1,216.7 ms | 15 / 14 |

The High comparison retains the arcade art, parked cars, street paving and glass in the matched approach frames. The mean rose and p95 fell in both small samples. The High scenario is separate from the Auto Low gate.

[Pass 20 first intervals](evidence/pass21/square-high-pass20-first.json) · [Pass 21 first intervals](evidence/pass21/square-high-pass21-first.json) · [Chase captures](../gallery/realism-pass-21/driving/)

## Mounted buffer probe

Instrumentation compared the first Pass 21 runtime with the selected mounted-only runtime. Each arm retained the same 53 reachable textures at an estimated 21,550,001 bytes. Measured draw counts rose by about one call per interval and geometry rose by roughly 23,000 triangles when the original archived parked buffers were restored. Aggregate instance-matrix bytes per interval stayed close. This supports isolating the parked-render path, with driver synchronization or submission behavior still unresolved at the native worker level.

| Launch order | Original → mounted-only mean / p95 / longest frame | Triangles per interval | Instance-matrix bytes per interval |
| --- | ---: | ---: | ---: |
| First runtime first | 67.2 / 133.3 / 300.0 → 65.0 / 116.5 / 200.0 | 33,076 → 56,154 | 2,041 → 2,019 |
| Mounted-only first | 66.7 / 133.4 / 516.6 → 58.9 / 116.7 / 133.4 | 33,038 → 56,166 | 1,975 → 1,975 |

[Mounted buffer measurements](evidence/pass21/render-submission-mounted.json)
