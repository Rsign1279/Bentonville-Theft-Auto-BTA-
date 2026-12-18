# Replica realism pass 23 performance

Main is pinned to `76286da`, Pass 21 to `60255a2`, and Pass 22 to `0056cc2` with the corrected runtime `212a4a0`. Chromium 156.0.8078.79 uses ANGLE Vulkan SwiftShader on CPU affinity 0–4 with a four-CPU quota. Auto resolves to Low. The game renders at 384 × 216 inside the 960 × 540 test viewport. The qualification uses the unchanged native stationary, 14 m keyboard sidewalk and 70 m keyboard throttle routes. Browser processes start fresh. The 48 scored stationary intervals follow the standard screenshot.

## What the Pass 22 tails show

- The reported **666.6 ms** walk was interval 36 of 40 in Main-first pair 6, beginning 2,999.9 ms into the walk. The immediately adjacent intervals were 66.7 and 100.1 ms. The Pass 21 recheck already recorded **650.0 ms** at 3,016.6 ms in the same route, in Main-first pair 7. Another Pass 22 walk recorded **833.3 ms** and finished with only 26 intervals, so it appears in the inclusive and rejected-sample evidence.
- The reverse-order stationary p95 jump of **+300.0 ms** was pair 8. The 416.7 ms p95 was supported by four intervals over 333 ms. The longest was 583.4 ms. Both Pass 21 and Pass 22 submitted the same 86 draws and 67,899 triangles at the native camera. The original intervals do not contain the browser events needed to identify a cause for that specific frame.
- The 366.7 ms reverse-order drive maximum was interval 55 of 57 in pair 2, starting 4,183.2 ms into the measured route. The reverse-order paired medians for driving mean and p95 were −0.27 and 0.00 ms. The largest paired p95 delta of +133.3 ms exceeded the earlier same-build maximum of +33.4 ms. For Main-first keyboard walking the paired mean delta had a median of +5.21 ms and a range of −18.19 to +19.31 ms. The same-build median was +2.99 ms, with a wider range of −37.38 to +37.34 ms.

[Pass 22 raw intervals and exclusions](evidence/pass22/qualification.json) · [Pass 21 recheck](evidence/pass22/pass21-recheck.json) · [Main versus Main control](evidence/pass20/main-control.json)

## Fresh diagnostic traces

Both baseline comparisons run Pass 22 against the exact control in both launch orders. These runs enable Chromium tracing, CPU sampling, per-frame WebGL instrumentation and GPU-process scheduler sampling. They sit outside the qualification because instrumentation changes the workload.

| Control and order | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| Main, Main first | 99.0 / 183.4 / 233.3 → 86.1 / 150.0 / 399.9 | 94.7 / 150.0 / 433.4 → 77.4 / 150.0 / 166.6 | 93.9 / 233.3 / 566.6 → 82.4 / 200.0 / 316.6 |
| Main, Pass 22 first | 79.2 / 100.1 / 133.3 → 74.3 / 133.3 / 183.4 | 98.7 / 166.7 / 516.7 → 84.1 / 133.3 / 400.0 | 67.4 / 100.0 / 166.6 → 76.0 / 150.0 / 216.8 |
| Pass 21, Pass 21 first | 76.4 / 116.7 / 183.3 → 80.2 / 116.7 / 250.0 | 80.2 / 116.7 / 183.3 → 79.8 / 133.3 / 150.0 | 75.3 / 166.6 / 216.7 → 68.8 / 116.7 / 166.7 |
| Pass 21, Pass 22 first | 71.5 / 100.0 / 166.8 → 79.9 / 133.4 / 183.3 | 78.8 / 149.9 / 166.8 → 79.5 / 116.7 / 216.7 | 72.3 / 116.5 / 166.7 → 75.8 / 133.3 / 166.7 |

Values are control → Pass 22, mean / nearest-rank p95 / longest, in milliseconds.

The 399.9 ms Pass 22 stationary interval overlapped a 408.5 ms Chromium swap event on the GPU process. The renderer's V8 profile sampled 395.3 ms idle. In the 400.0 ms Pass 22 keyboard interval, the overlapping swap lasted 374.0 ms, with 362.9 ms V8 idle. The corresponding Main arm also had a 516.7 ms walk interval. Its 312.1 ms overlapping swap included 147.6 ms CPU on the GPU process's main thread and more than 100 ms on one SwiftShader worker during the sampled period. Main also had a 566.6 ms drive interval with a 542.4 ms GPU swap. The new captures identify a presentation and software rasterization bottleneck in the sampled long frames.

Stationary residency remained identical. The longest stationary and sidewalk intervals had no timed shader operations or asset requests. Minor collections were present across both scenes and totaled 3–18 ms per arm for the sidewalk segment. Passes 21 and 22 averaged about 86 draws and 67.6K triangles while standing, 90 draws and 78K triangles while walking, and 52 draws and 56.1K triangles while driving. No timed compile or rich-art request appeared across either build's three routes. Index uploads over the drive were smaller on Pass 22 in both traced pairs. The base route also makes a first-track radio request in some arms. That request was absent in some of the slowest frames. The drive ended with the same 21,550,001-byte estimate of reachable textures in all eight arms. [Per-frame trace summaries and scheduler evidence](evidence/pass23/trace-evidence.json)

The seven affected Low ground programs differed in raw fragment source text. Direct source comparison found exactly one added whitespace-only line from the commercial concrete uniform. Pass 23 emits that line with the detailed uniform declaration and restores the exact Pass 21 source for the seven Low ground materials. The compact code has the same texture samples and lighting math. This restores the source fingerprint and shader cache compatibility without changing the detailed panels. It cannot account for the observed stalls after compilation. [Low shader source SHA-256 values](evidence/pass23/shader-equivalence.json)

## Opaque canvas isolation

The measured WebGL context reports an alpha channel even though the renderer option passes `alpha:false`. The game itself clears to an opaque canvas. To test whether composition through an alpha channel made the tails worse, both slots used the exact Pass 22 build and only the candidate browser requested an opaque context. Browser readback confirmed the attribute changed. The probe leaves antialiasing, drawing size, preset, route and artwork fixed.

| First launch | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| Stock Pass 22 | 85.9 / 183.4 → 100.9 / 200.0 | 74.1 / 116.6 → 73.4 / 133.3 | 82.9 / 216.6 → 95.4 / 216.7 |
| Opaque Pass 22 | 80.4 / 150.0 → 83.2 / 183.4 | 75.3 / 133.3 → 92.9 / 183.5 | 71.6 / 116.7 → 77.2 / 150.0 |
| Pooled | 83.2 / 166.6 → 92.0 / 183.4 | 74.9 / 116.7 → 85.3 / 150.0 | 76.8 / 150.0 → 85.4 / 166.7 |

Values are stock → opaque, mean / p95 in milliseconds. This diagnostic has two stationary and driving pairs per order. One opaque walk in the stock-first order recorded only 19 intervals. It is excluded from qualification of that route and included in the raw and inclusive comparison. The opaque setup deteriorated in both launch orders on driving and adds no supported fix to the game. The shipping branch retains the existing context, mounted parked buffers and collision readiness.

[Four opaque-context timing pairs and context attributes](evidence/pass23/opaque-context.json)

## Pass 23 qualification

Runtime `e1ac5c3` completed eight fresh stationary and driving pairs in each order. All eight Main-first keyboard walking pairs and seven of eight reverse pairs measured more than 30 intervals. The only short walk recorded 29 intervals and is included in the inclusive view.

The strict gate **missed**. Both stationary orders improved mean and held or improved p95. The historic +300.0 ms stationary paired p95 rise did not recur. Main-first driving was 0.5 ms slower on mean and 0.1 ms slower at p95. Pass-23-first driving improved mean and held p95. Its paired median p95 nevertheless rose 25.0 ms, and reverse keyboard walking p95 rose 16.6 ms. The driving paired median mean rose 3.75 ms with Main first and 3.14 ms with Pass 23 first. The paired median driving means fall inside the respective Main-versus-Main per-pair ranges, while individual driving p95 and longest-frame deltas still exceed earlier positive control bounds. The data do not establish that every tail difference is ordinary repeat variation.

| First launch | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| Main | 86.2 / 166.7 → 71.6 / 116.7 | 82.7 / 150.0 → 77.2 / 149.9 | 74.7 / 133.4 → 75.2 / 133.5 |
| Pass 23 | 81.5 / 133.4 → 74.3 / 133.4 | 78.4 / 133.4 → 78.4 / 150.0 | 80.6 / 166.7 → 77.5 / 166.7 |
| Pooled | 83.8 / 166.6 → 73.0 / 133.3 | 80.7 / 149.9 → 77.7 / 149.9 | 77.5 / 150.0 → 76.3 / 150.0 |

The longest Main-first drive rose from 300.0 to 416.7 ms. When Pass 23 launched first, the longest drive fell from 616.6 to 450.1 ms. The largest per-pair increases were +233.4 and +216.7 ms respectively, against the Main control's +216.7 and +199.9 ms. The maximum positive stationary p95 delta in reverse was +133.4 ms, close to the prior Main control's +133.3 ms. [Raw accepted and excluded frame intervals](evidence/pass23/qualification.json) · [Same-build control pairs](evidence/pass20/main-control.json)

### All timing pairs

Frame intervals in milliseconds, mean / nearest-rank p95. Each cell reads Main → Pass 23.

| Pair and launch order | Stationary on foot | Keyboard walk | Driving | Driving Δ mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| 1, Main first | 83.7 / 150.0 → 71.5 / 133.3 | 92.1 / 216.7 → 76.7 / 133.4 | 98.2 / 216.6 → 72.5 / 116.7 | -25.7 / -99.9 |
| 1, Pass 23 first | 78.5 / 116.7 → 71.5 / 133.3 | 77.4 / 116.7 → 78.8 / 116.7 | 73.0 / 133.4 → 67.4 / 150.0 | -5.6 / +16.6 |
| 2, Main first | 104.2 / 200.1 → 65.3 / 100.0 | 81.5 / 133.3 → 88.9 / 166.7 | 68.7 / 133.4 → 82.4 / 133.3 | +13.8 / -0.1 |
| 2, Pass 23 first | 84.0 / 150.0 → 71.5 / 100.1 | 94.6 / 150.0 → 88.5 / 183.3 | 89.5 / 183.3 → 71.5 / 133.3 | -18.0 / -50.0 |
| 3, Main first | 78.8 / 116.7 → 69.1 / 116.6 | 87.2 / 166.6 → 82.9 / 150.0 | 74.3 / 133.3 → 74.7 / 150.0 | +0.4 / +16.7 |
| 3, Pass 23 first | 77.1 / 116.7 → 64.6 / 100.0 | 76.7 / 150.0 → 69.0 / 100.1 | 69.2 / 133.3 → 91.5 / 199.9 | +22.3 / +66.6 |
| 4, Main first | 93.4 / 216.7 → 83.3 / 133.4 | 103.5 / 233.3 → 80.6 / 149.9 | 73.9 / 116.7 → 81.2 / 166.6 | +7.3 / +49.9 |
| 4, Pass 23 first | 95.8 / 250.1 → 71.2 / 116.7 | 81.7 / 166.7 → 119.0 / 233.3 (excluded) | 75.0 / 133.3 → 93.8 / 183.3 | +18.8 / +50.0 |
| 5, Main first | 103.5 / 183.3 → 70.8 / 133.2 | 81.7 / 150.0 → 71.5 / 116.7 | 72.7 / 133.3 → 99.0 / 183.3 | +26.3 / +50.0 |
| 5, Pass 23 first | 72.6 / 116.6 → 110.1 / 250.0 | 75.0 / 116.7 → 86.2 / 133.4 | 65.4 / 133.3 → 77.3 / 200.0 | +11.9 / +66.7 |
| 6, Main first | 72.6 / 116.7 → 74.0 / 183.3 | 75.0 / 116.8 → 81.0 / 150.0 | 70.2 / 150.1 → 77.3 / 133.5 | +7.1 / -16.6 |
| 6, Pass 23 first | 70.8 / 100.1 → 71.5 / 116.7 | 69.8 / 100.0 → 77.6 / 150.0 | 81.3 / 166.7 → 99.3 / 200.1 | +18.0 / +33.4 |
| 7, Main first | 72.2 / 100.0 → 64.6 / 83.4 | 71.2 / 116.6 → 72.2 / 150.0 | 76.9 / 149.9 → 65.0 / 133.4 | -12.0 / -16.5 |
| 7, Pass 23 first | 96.9 / 233.3 → 70.8 / 133.2 | 72.5 / 116.6 → 83.7 / 166.6 | 84.5 / 150.0 → 66.4 / 133.3 | -18.1 / -16.7 |
| 8, Main first | 81.2 / 133.3 → 74.3 / 116.7 | 77.5 / 133.2 → 68.3 / 116.6 | 69.7 / 133.4 → 60.4 / 116.7 | -9.3 / -16.7 |
| 8, Pass 23 first | 76.0 / 133.2 → 63.2 / 83.4 | 87.9 / 183.3 → 69.3 / 100.1 | 137.4 / 233.3 → 66.9 / 166.6 | -70.5 / -66.7 |
| **All valid pairs pooled** | 83.8 / 166.6 → 73.0 / 133.3 | 80.7 / 149.9 → 77.7 / 149.9 | 77.5 / 150.0 → 76.3 / 150.0 | +3.8 / +8.3 median |
| Main first pooled | 86.2 / 166.7 → 71.6 / 116.7 | 82.7 / 150.0 → 77.2 / 149.9 | 74.7 / 133.4 → 75.2 / 133.5 | +3.8 / -8.3 median |
| Pass 23 first pooled | 81.5 / 133.4 → 74.3 / 133.4 | 78.4 / 133.4 → 78.4 / 150.0 | 80.6 / 166.7 → 77.5 / 166.7 | +3.1 / +25.0 median |

A positive driving Δ means slower frame times for the second build column. Each pooled row shows the median of the paired driving deltas for its listed order or group.
- Main first — 8 valid stationary, 8 valid keyboard walk, 8 valid driving pairs.
- Pass 23 first — 8 valid stationary, 7 valid keyboard walk, 8 valid driving pairs.

Excluded samples and reasons

- 4, Pass 23 first. Keyboard walk — Pass 23 produced 29 intervals (requires >30).

Matched keyboard walk including short samples

| Launch order | Mean / p95 (ms) |
| --- | ---: |
| All orders | 80.7 / 150.0 → 79.5 / 150.0 |
| Main first | 82.7 / 150.0 → 77.2 / 149.9 |
| Pass 23 first | 78.8 / 149.9 → 81.8 / 150.1 |

### Stationary p95 and longest frames by pair

Intervals in milliseconds. Main → comparison. Signed changes are comparison minus Main.


| Launch order | Pair | Stationary p95 | Δ stationary p95 | Driving longest | Δ longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main first | 1 | 150.0 → 133.3 | -16.7 | 300.0 → 166.6 | -133.4 |
| Main first | 2 | 200.1 → 100.0 | -100.1 | 166.7 → 183.3 | +16.6 |
| Main first | 3 | 116.7 → 116.6 | -0.1 | 183.3 → 333.4 | +150.1 |
| Main first | 4 | 216.7 → 133.4 | -83.3 | 150.0 → 266.7 | +116.7 |
| Main first | 5 | 183.3 → 133.2 | -50.1 | 183.3 → 416.7 | +233.4 |
| Main first | 6 | 116.7 → 183.3 | +66.6 | 216.6 → 166.6 | -50.0 |
| Main first | 7 | 100.0 → 83.4 | -16.6 | 266.7 → 183.4 | -83.3 |
| Main first | 8 | 133.3 → 116.7 | -16.6 | 183.3 → 133.4 | -49.9 |
| Pass 23 first | 1 | 116.7 → 133.3 | +16.6 | 250.0 → 249.9 | -0.1 |
| Pass 23 first | 2 | 150.0 → 100.1 | -49.9 | 200.1 → 183.3 | -16.8 |
| Pass 23 first | 3 | 116.7 → 100.0 | -16.7 | 133.4 → 216.6 | +83.2 |
| Pass 23 first | 4 | 250.1 → 116.7 | -133.4 | 233.4 → 450.1 | +216.7 |
| Pass 23 first | 5 | 116.6 → 250.0 | +133.4 | 150.0 → 316.6 | +166.6 |
| Pass 23 first | 6 | 100.1 → 116.7 | +16.6 | 233.3 → 250.0 | +16.7 |
| Pass 23 first | 7 | 233.3 → 133.2 | -100.1 | 616.6 → 150.0 | -466.6 |
| Pass 23 first | 8 | 133.2 → 83.4 | -49.8 | 266.8 → 183.4 | -83.4 |

| Launch order | Stationary p95 range of changes | Median paired p95 change | Stationary p95 higher | Driving longest higher |
| --- | ---: | ---: | ---: | ---: |
| Main first | -100.1 to +66.6 | -16.6 | 1/8 | 4/8 |
| Pass 23 first | -133.4 to +133.4 | -33.3 | 3/8 | 4/8 |

| Launch order | Scenario | Valid pairs | Mean / nearest-rank p95 | Longest | Gate |
| --- | --- | ---: | ---: | ---: | --- |
| Main first | Stationary on foot | 8 | 86.2 / 166.7 → 71.6 / 116.7 | 383.4 → 416.6 | Pass |
| Main first | Keyboard walk | 8 | 82.7 / 150.0 → 77.2 / 149.9 | 450.0 → 250.0 | Pass |
| Main first | Driving | 8 | 74.7 / 133.4 → 75.2 / 133.5 | 300.0 → 416.7 | Miss |
| Pass 23 first | Stationary on foot | 8 | 81.5 / 133.4 → 74.3 / 133.4 | 633.2 → 383.3 | Pass |
| Pass 23 first | Keyboard walk | 7 | 78.4 / 133.4 → 78.4 / 150.0 | 250.0 → 233.3 | Miss |
| Pass 23 first | Driving | 8 | 80.6 / 166.7 → 77.5 / 166.7 | 616.6 → 450.1 | Pass |
| Both pooled | Stationary on foot | 16 | 83.8 / 166.6 → 73.0 / 133.3 | 633.2 → 416.6 | Pass |
| Both pooled | Keyboard walk | 15 | 80.7 / 149.9 → 77.7 / 149.9 | 450.0 → 250.0 | Pass |
| Both pooled | Driving | 16 | 77.5 / 150.0 → 76.3 / 150.0 | 616.6 → 450.1 | Pass |

## Final package check

The selected 8th Street shade bake is packaged at `4bf9b6c`. The 38 emitted HTML, CSS and JavaScript digests match the qualified `e1ac5c3` build byte for byte. The only changed public paths are the detailed near model `architecture/1_0.glb` and its index. The timed harness verified zero rich-asset requests in all 32 qualification browser processes. The geometry generator and its new test do not enter the application bundle.

A supplemental pair in each order checked the selected package with fresh processes. Both pairs also verified zero rich requests. The initial 16-pair qualification remains the reported gate because the delivered Auto Low content is identical. The short final-package check is retained separately.

| First launch | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| Main | 73.6 / 116.7 → 113.2 / 216.7 | 87.9 / 133.3 → 97.8 / 283.4 | 95.7 / 166.7 → 89.5 / 183.3 |
| Final Pass 23 | 185.8 / 333.4 → 87.2 / 183.3 | 198.1 / 366.6 → 86.2 / 166.7 (short) | 161.3 / 316.7 → 89.7 / 199.9 |

Main recorded 18 walking intervals in the reverse package pair. The raw and inclusive data retain that sample. The large launch-order shifts in this two-pair check reinforce the need for the full qualification and same-build control. [Final packaging pairs](evidence/pass23/packaging-smoke.json) · [Identical built payload digests](evidence/pass23/qualified-low-bundle.json)
