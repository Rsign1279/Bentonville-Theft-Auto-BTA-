# Pass 12 Auto Low timing

Pass 12 compares against Main `28e7fcee78d07c2770d442d67a7c99ecf6628cbd`. Its application and public asset sources match Pass 11 runtime `a371347`. Both builds use the same replica archive, browser, adapter, preset, viewport and routes. The native spawn measures the stationary open view. A separate keyboard walk covers 14 m of surveyed sidewalk and the Courier drive covers 70 m under keyboard throttle.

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

## Reproduce

Run the primary sample in both launch orders. Use `REPLICA_BENCH_SCREENSHOT_ORDER=after` for the separate control. For diagnosis, add `REPLICA_BENCH_DIAGNOSTICS=1 REPLICA_BENCH_CHROMIUM_TRACE=1`.

```sh
BASELINE_URL=http://127.0.0.1:4675 REPLICA_URL=http://127.0.0.1:4680 \
BASELINE_MAP=replica REPLICA_PRESET=auto VERIFY_RENDERER=swiftshader \
REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70 REPLICA_BENCH_SIDEWALK=1 \
node tools/bench-replica.mjs
```
