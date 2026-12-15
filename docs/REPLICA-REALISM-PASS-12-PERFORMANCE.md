# Pass 12 Auto Low timing

Pass 12 compares against Main `28e7fcee78d07c2770d442d67a7c99ecf6628cbd`. Its application and public asset sources match Pass 11 runtime `a371347`. Both builds use the same replica archive, browser, adapter, preset, viewport and routes. The native spawn measures the stationary open view. A separate keyboard walk covers 14 m of surveyed sidewalk and the Courier drive covers 70 m under keyboard throttle.

## Release-build result

The exact production runtime `048cdf1` ran four plain comparisons against Main in alternating launch order. All four original pairs remain in the receipt. On this build, the native stationary p95 rose 24.9 ms and the keyboard sidewalk p95 rose 33.3 ms. Driving held its mean run p95 at 104.2 ms and lowered mean frame time by 0.5 ms. The final build therefore missed the on-foot no-regression target in these measurements.

Each cell reports Main → release in mean / p95 / maximum milliseconds. The summary averages the per-run means and p95 values and reports the longest interval on each side.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first 1 | 53.8 / 66.7 / 66.7 → 59.7 / 116.6 / 166.6 | 52.8 / 66.7 / 100.0 → 57.5 / 100.0 / 166.7 | 54.4 / 100.0 / 150.0 → 50.2 / 83.4 / 116.7 |
| Release first 1 | 54.5 / 66.8 / 133.3 → 55.2 / 100.0 / 100.1 | 59.5 / 100.0 / 133.3 → 55.3 / 83.4 / 100.1 | 55.0 / 100.0 / 166.6 → 50.0 / 100.0 / 133.3 |
| Main first 2 | 69.8 / 166.6 / 183.4 → 61.1 / 100.0 / 200.1 | 52.5 / 83.3 / 100.1 → 77.0 / 150.0 / 200.1 | 67.1 / 150.0 / 249.9 → 66.9 / 133.3 / 233.3 |
| Release first 2 | 55.2 / 66.8 / 100.0 → 70.8 / 149.9 / 150.0 | 51.2 / 66.8 / 100.0 → 59.0 / 116.6 / 116.7 | 45.8 / 66.7 / 150.0 → 53.4 / 99.9 / 283.4 |
| Summary | 58.3 / 91.7 / 183.4 → 61.7 / 116.6 / 200.1 | 54.0 / 79.2 / 133.3 → 62.2 / 112.5 / 200.1 | 55.6 / 104.2 / 249.9 → 55.1 / 104.2 / 283.4 |

The averages of the per-run medians were 54.2 → 56.3 ms on the native view, 50.0 → 54.2 ms on the sidewalk, and 50.0 → 54.1 ms driving. The native poses matched exactly. Sidewalk endpoints were within 0.21 m. Drive starts were within 0.11 m and sampled endpoints within 1.66 m, including the last frame's route overshoot. Low requested no rich assets, and every pair retained 86 native and sidewalk draws and 49 driving draws. Native triangle submissions stayed at 91,057 on Main and 91,047 on the release. The street crop agreed within seven RGB levels per channel at 98.0% to 99.3% of pixels.

The native slowdown persisted late in the sample. A diagnostic calculation on intervals 9–48 gives 79.2 → 104.1 ms mean run p95, almost the same gap as the full comparison. In the last pair, nine of the release's ten intervals over 90 ms occurred after the eighth interval. Startup was faster for the second launch in all four pairs. Screenshot duration changed direction across pairs. The movement samples and unchanged capture-order control below also show stalls outside the first stationary interval. These plain runs cannot attribute the tail to specific uploads or GPU work. [All four release pairs, late-window calculations and alignment](../gallery/realism-pass-12/perf/release-confirmation.json)

## Investigating the stationary interval

Pass 11 recorded a single 449.9 ms interval as the first stationary animation frame interval in its first candidate-first run. The benchmark captured a screenshot immediately before sampling that view. The other seven first intervals across the four pairs ranged from 16.7 to 150.0 ms. The run with the 449.9 ms interval was untraced, so its timing identifies where it occurred but cannot tell whether capture, the renderer or scheduling caused it. [Pass 11 frame receipt](../gallery/realism-pass-11/perf/final.json)

The primary benchmark keeps the screenshot before the sample, the same warm-up, and every observed interval. A separate control moves the screenshot after the stationary sample, keeping both the screenshot and all samples. The order appears in each receipt. Traced runs mark the screenshot call and the stationary sample independently. A continuous animation-frame observer records scheduling before, during and after capture. The first scored interval and the three longest intervals carry page-task, graphics-call, upload and resource timing. Chromium traces supply renderer and compositor timestamps. Report these traced runs separately because recording has its own cost.

### Same-build capture control

An eight-sample trace held the Main runtime, camera, renderer and browser constant. Each sample retained 48 intervals. The order repeated before, after, after, before. Several early samples were substantially slower under tracing. A low-priority asset bake began partway through the trials and adds another source of scheduling variability. The first two trials ran before that bake began.

| Capture order | First scored interval, median / max | Mean run p95 | Longest scored interval |
| --- | ---: | ---: | ---: |
| Before | 75.0 / 500.0 ms | 283.4 ms | 650.0 ms |
| After | 116.7 / 316.6 ms | 275.0 ms | 1,200.1 ms |

The 500.0 ms first interval in one screenshot-before trial began 104.5 ms after the screenshot finished. The compositor's pixel-copy event took 0.5 ms and had finished about 519 ms before that interval. A `Graphics.Pipeline` swap overlapped it for 474.4 ms and used 1.2 ms of CPU time on `CrGpuMain`. The animation callback also used 216.4 ms of renderer CPU. The 1,200.1 ms interval in a screenshot-after trial ended 8.5 seconds before its screenshot began. A graphics pipeline event overlapped it for 919.4 ms with 11.6 ms of `CrGpuMain` CPU, while its bracketing animation callbacks used 19.6 and 11.8 ms of renderer CPU. Chromium recorded no `CopyOutput` event in any first or longest scored interval.

The long intervals reproduced beyond the capture operation and identify graphics pipeline waiting and, in one run, substantial renderer CPU work. The trace cannot determine the cause of Pass 11's untraced interval or how much a preceding capture affects subsequent frames. The primary timing retains the screenshot-before procedure for continuity. [Capture-order trace excerpts and all frame samples](../gallery/realism-pass-12/perf/capture-control.json)

## First matched Auto Low attempt

The full production build at `7286100` ran four plain comparisons against Main in alternating launch order. Chromium used SwiftShader and Auto selected Low at 384 × 216 internal resolution with 960 × 540 output. All eight runs retained every sampled interval and made zero requests for the supplemental town artwork, its decoder, detailed actors, detailed vehicles or orthophotos.

Each cell reports Main → candidate in mean / p95 / maximum milliseconds. The summary averages the four means and four p95 values and shows the highest interval on each side.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first 1 | 70.8 / 150.0 / 200.0 → 110.8 / 216.7 / 233.3 | 95.6 / 250.1 / 416.7 → 73.3 / 116.7 / 350.1 | 63.4 / 133.2 / 216.7 → 63.1 / 116.7 / 133.3 |
| Candidate first 1 | 79.2 / 149.9 / 166.7 → 71.2 / 116.7 / 200.0 | 72.9 / 116.8 / 166.7 → 76.3 / 116.6 / 150.0 | 64.8 / 133.3 / 166.8 → 67.9 / 116.7 / 166.7 |
| Main first 2 | 72.2 / 116.7 / 133.3 → 80.6 / 133.3 / 200.1 | 75.4 / 133.2 / 133.3 → 91.0 / 233.3 / 250.0 | 63.4 / 116.8 / 133.4 → 78.0 / 166.6 / 166.7 |
| Candidate first 2 | 71.2 / 100.1 / 166.6 → 74.6 / 116.7 / 233.3 | 73.4 / 133.3 / 166.6 → 78.4 / 100.1 / 166.7 | 67.7 / 133.3 / 166.6 → 81.0 / 150.1 / 233.3 |
| Summary | 73.3 / 129.2 / 200.0 → 84.3 / 145.8 / 233.3 | 79.3 / 158.3 / 416.7 → 79.7 / 141.7 / 350.1 | 64.8 / 129.1 / 216.7 → 72.5 / 137.5 / 233.3 |

Actual keyboard walking improved mean run p95 by 16.7 ms. The native p95 rose by 16.7 ms and driving p95 by 8.4 ms, so this build missed the overall no-regression target. The native pose, 86 draws and 91,057 submitted triangles matched exactly in all comparisons. The sidewalk ended within 0.28 m between builds with 86 endpoint draws throughout, while traffic and movement still varied. The 70 m drive starts were within 0.34 m between builds. Three pairs ended within 0.82 m with 49 endpoint draws. The fourth candidate reached 73.14 m on its final sampled frame, ending 2.90 m beyond Main with 51 endpoint draws. That pair remains in the result. [Raw paired samples and alignment](../gallery/realism-pass-12/perf/first-attempt.json)

## Compact foliage follow-up

Runtime `3bef800` skips whole off-camera trees within compact foliage cells, including the conservative bounds needed for billboard tilt and sway. The original detail-ranking logic and rich tree pools remain in use. In the first attempt at the third pair, the candidate crossed the 14 m sidewalk route within 0.01 m of the line but produced only 27 sampled frames. The benchmark requires more than 30 and rejected the pair before writing its samples. The retry uses the same benchmark and launch order. Future failures preserve the rejected sidewalk intervals and any completed half of the comparison while retaining the existing failure condition.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first 1 | 57.6 / 116.6 / 116.8 → 59.4 / 100.1 / 116.7 | 54.2 / 83.3 / 83.4 → 53.3 / 66.7 / 100.0 | 46.9 / 83.4 / 116.6 → 53.6 / 100.0 / 200.0 |
| Candidate first 1 | 57.6 / 100.0 / 133.4 → 57.6 / 99.9 / 100.0 | 62.5 / 116.6 / 116.7 → 64.5 / 133.3 / 266.7 | 61.5 / 150.0 / 183.3 → 47.4 / 83.3 / 100.0 |
| Main first 2, retry | 70.1 / 100.0 / 133.3 → 55.9 / 83.4 / 100.0 | 73.8 / 133.4 / 183.3 → 55.6 / 99.9 / 133.3 | 53.5 / 116.7 / 133.3 → 48.6 / 83.3 / 99.9 |
| Candidate first 2 | 62.5 / 116.8 / 283.3 → 57.6 / 100.0 / 100.0 | 55.2 / 99.9 / 100.1 → 59.2 / 100.0 / 133.3 | 47.1 / 83.4 / 133.3 → 50.5 / 83.4 / 233.3 |
| Completed-pair summary | 62.0 / 108.3 / 283.3 → 57.6 / 95.9 / 116.7 | 61.4 / 108.3 / 183.3 → 58.1 / 100.0 / 266.7 | 52.3 / 108.4 / 183.3 → 50.0 / 87.5 / 233.3 |

Mean and p95 improved across the four completed pairs for each scenario. Native p95 improved in all four. The moving samples varied more, with a higher keyboard-walk maximum and drive maximum on the candidate. The same native pose drew 86 calls and went from 91,057 to 91,047 submitted triangles. Each pair retained 86 endpoint draws on the sidewalk and 49 on the drive. Sidewalk endpoints were within 0.35 m. The drive starts were within 0.16 m and sampled endpoints were within 2.49 m, including the last rendered frame's route overshoot. Across the four native screenshots, 97.5% to 99.5% of a matching street crop was within seven RGB levels per channel. No completed run requested the supplemental rich assets. [Compact foliage timing and rejected-attempt record](../gallery/realism-pass-12/perf/final.json)

## Reproduce

Serve the two production builds locally with the same base archive. Close other browsers, builds and asset bakes before timing. The command uses ports 4675 and 4701 for Main and release runtime `048cdf1`. The four-pair culling series used port 4693 for `3bef800`. Auto Low skips the new artwork requests on both candidates, and the benchmark never changes the visual preset during a run. Set `REPLICA_BENCH_ORDER=candidate-first` to reverse launch order, and use `REPLICA_BENCH_SCREENSHOT_ORDER=after` for the separate capture control. To record a diagnostic trace, add `REPLICA_BENCH_DIAGNOSTICS=1 REPLICA_BENCH_CHROMIUM_TRACE=1`.

```sh
BASELINE_URL=http://127.0.0.1:4675 REPLICA_URL=http://127.0.0.1:4701 \
CHROMIUM_PATH=/usr/bin/chromium \
BASELINE_MAP=replica REPLICA_PRESET=auto VERIFY_RENDERER=swiftshader \
REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70 REPLICA_BENCH_SIDEWALK=1 \
node tools/bench-replica.mjs
```
