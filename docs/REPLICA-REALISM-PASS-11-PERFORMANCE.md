# Pass 11 Auto Low frame times

Main is `77d5497a5bc3d61c2fd6b9a149a0d02da06c1e51`. Both builds use the same verified replica archive and Chromium SwiftShader at 960 × 540 output and 384 × 216 internal resolution. The stationary on-foot benchmark measures the corrected native spawn view. The sidewalk benchmark holds W to travel 14 m along archived segment `12289` and checks endpoint alignment. The separate 70 m Courier route also uses keyboard throttle. P95 is the nearest-rank percentile of each run, and a summary p95 averages those per-run percentiles.

The renderer can combine compatible flat street materials while the original nodes retain their geometry, parking slice IDs, and visibility decisions. The draw selects the original index ranges after viewport culling or parking lease changes. Its render layers switch back to the original meshes outside software Low. The refinement groups identical material finishes and keeps uniform roughness, metalness and emission.

## Final Auto Low result

Runtime revision `a371347` simplifies lighting only for very rough, nonmetallic software Low street batches, using their face normals and the existing daylight and twilight illumination. The native start still submits the same **91,057** triangles and takes **86 draws instead of 99**. The keyboard sidewalk takes **86 instead of 100** at the endpoint, and the drive takes **49 instead of 55**. In the first matched native screenshot, 99.2% of the frame and 97.0% of the street crop were within seven RGB levels per channel of the first integrated candidate. Ground rays now use direct Rapier calls whenever one tile owns all the ground surfaces, even if far models are visible. The filtered query still covers multiple collision-bearing tiles. Differential tests cover identical heights, LOD promotion, eviction, and cache reuse.

Each cell is Main → final in mean / p95 / maximum milliseconds. The summary averages the four run means and p95 values and shows the largest maximum. Native starting poses were identical. Paired sidewalk endpoints differed by at most 0.28 m. The 70 m drive samples began within 0.33 m of one another and ended within 1.65 m, including each run's final animation frame.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first 1 | 56.6 / 100.0 / 133.4 → 61.1 / 100.0 / 149.9 | 57.5 / 83.3 / 233.4 → 55.3 / 83.3 / 100.0 | 52.4 / 116.6 / 150.0 → 59.1 / 116.6 / 133.3 |
| Candidate first 1 | 58.7 / 100.0 / 133.4 → 68.4 / 99.9 / 449.9 | 64.2 / 100.0 / 166.7 → 65.1 / 100.0 / 149.9 | 62.6 / 116.8 / 183.3 → 54.4 / 100.0 / 183.3 |
| Main first 2 | 61.5 / 116.6 / 200.0 → 53.1 / 100.0 / 133.3 | 72.2 / 150.0 / 233.3 → 53.0 / 83.4 / 100.1 | 54.1 / 100.1 / 149.9 → 46.5 / 83.3 / 100.0 |
| Candidate first 2 | 83.7 / 150.1 / 216.6 → 62.1 / 133.4 / 216.7 | 76.1 / 133.3 / 149.9 → 57.5 / 99.9 / 200.0 | 78.0 / 166.6 / 166.7 → 50.2 / 100.0 / 166.6 |
| Summary | 65.1 / 116.7 / 216.6 → 61.2 / 108.3 / 449.9 | 67.5 / 116.7 / 233.4 → 57.7 / 91.7 / 200.0 | 61.8 / 125.0 / 183.3 → 52.5 / 100.0 / 183.3 |

Every native, sidewalk and driving p95 was equal to or below Main in each pair. Every candidate mean was below 92 ms. A 449.9 ms interval remains in the second run. It was the first native stationary interval after the benchmark captured its screenshot. The run had no trace and the measurement cannot identify its cause. The interval is included in the raw data and summary. No final drive reached the prior 416.7 ms interval. The largest final drive interval was 183.3 ms on both builds. [Final paired runs and scene alignment](../gallery/realism-pass-11/perf/final.json)

## Isolated first prototype

This experiment compared Main with the batching change before the art changes and before the uniform-finish refinement. The initial packed shader carried finish and emission per vertex. Four plain comparisons alternated launch order. The screened native view submitted **99 → 76** draws on the identical **91,057** triangles in all four runs. The first stationary screenshots agreed to within seven levels per channel at 99.7% of pixels. The initial prototype improved driving means on three trials and worsened both actual-walk trials, motivating the lower-cost material grouping.

| Trial | Native on foot Main → prototype | Driving Main → prototype | Keyboard sidewalk Main → prototype |
| --- | ---: | ---: | ---: |
| Main first | 58.0 / 100.0 → 53.8 / 83.3 | 48.8 / 83.5 → 44.5 / 83.3 | |
| Prototype first | 55.2 / 66.7 → 54.2 / 83.4 | 66.4 / 133.3 → 43.2 / 83.3 | |
| Prototype first with sidewalk | 56.9 / 133.2 → 52.4 / 99.9 | 46.6 / 66.7 → 46.3 / 83.3 | 52.2 / 100.0 → 56.7 / 100.0 |
| Main first with sidewalk | 53.5 / 66.7 → 54.2 / 83.3 | 46.0 / 83.3 → 49.3 / 116.5 | 52.3 / 66.7 → 60.8 / 100.1 |

Times are mean / p95 in milliseconds. [Initial raw paired frame samples](../gallery/realism-pass-11/perf/initial.json)

## Pass 10 long-frame investigation

The original 416.7 ms observation was interval 26 of the first uninstrumented candidate drive, starting 1.233 seconds into its sample. That receipt preserves relative frame intervals and the drive endpoints. It has no thread timeline, GL call windows or resource timing for that interval. Pass 10's separately traced candidate max was 150.0 ms, so its trace cannot identify the 416.7 ms event. [Pass 10 timing and traces](REPLICA-REALISM-PASS-10-PERFORMANCE.md#long-frame-diagnostic)

Pass 11 adds a mark before keyboard throttle, a 0.65 m progress marker, and shader, upload, long-task and resource records around each of the three longest sampled frames in a separate traced run. The isolated prototype's longest traced drive interval was 166.7 ms. A Chromium `Graphics.Pipeline` event overlapped it for 165.5 ms and spent 0.8 ms of CPU time on `CrGpuMain`. Renderer animation callbacks bracketing that interval each used around 19.6 ms of CPU time. The largest tracked GL write in that window was 0.1 ms, and the window had no shader compiles, texture uploads, resource requests or reported long tasks. Main also showed a GPU task already in flight at the throttle mark that used 288.8 ms of wall time and 1.4 ms of CPU on `CrGpuMain`. These traces point to pipeline pacing and backpressure in the reproduced hitches. They leave room for SwiftShader worker work outside `CrGpuMain` and do not establish the exact cause of the original 416.7 ms interval. A radio asset fetched later in each traced drive, outside the longest windows. [First-input and long-frame receipts](../gallery/realism-pass-11/perf/initial-trace.json)

## First integrated attempt

The `645414d` snapshot included the art and the uniform-finish batches. It reduced native view submissions from **99 to 86** on the same **91,057** triangles. Native p95 regressed in all four plain runs, and actual sidewalk p95 regressed in three. Driving improved in two runs, with a slowdown across all three scenarios in the first Main-first run. No other browser or build was running, both builds used the same SwiftShader adapter, and no High or Ultra asset requests were observed. The four-CPU sandbox still throttled in 44 of 52 quota periods for Main and 38 of 53 for the candidate during the traced drive. These four trials retain the first slow run.

| Trial | Native on foot Main → candidate | Keyboard sidewalk Main → candidate | Driving Main → candidate |
| --- | ---: | ---: | ---: |
| Main first 1 | 54.2 / 83.4 → 78.1 / 183.3 | 56.2 / 83.4 → 87.5 / 133.4 | 60.2 / 133.4 → 88.3 / 150.0 |
| Candidate first 1 | 56.6 / 83.4 → 54.5 / 100.0 | 55.3 / 83.3 → 63.6 / 116.7 | 47.9 / 99.9 → 46.8 / 83.4 |
| Main first 2 | 55.9 / 83.3 → 56.2 / 100.0 | 51.7 / 66.7 → 58.5 / 116.7 | 60.1 / 133.3 → 48.4 / 83.3 |
| Candidate first 2 | 54.2 / 66.7 → 59.4 / 133.2 | 53.6 / 83.2 → 51.2 / 66.7 | 48.6 / 83.4 → 45.0 / 100.0 |
| Mean across plain runs | 55.2 / 79.2 → 62.1 / 129.1 | 54.2 / 79.2 → 65.2 / 108.4 | 54.2 / 112.5 → 57.1 / 104.2 |
| Tracing enabled | 53.5 / 83.3 → 56.9 / 100.0 | 53.9 / 83.3 → 62.5 / 133.4 | 49.1 / 83.4 → 68.4 / 133.4 |

In the longest traced candidate drive frame (166.6 ms), the animation callbacks used 70.7 and 44.7 ms of renderer CPU, and one graphics pipeline event took 159.3 ms wall versus 0.7 ms CPU on `CrGpuMain`. The largest tracked buffer write took 0.1 ms. There were no observed tile requests, shader compiles or texture uploads in the long window. Another long-frame window attributed 48.4 ms of CPU profile sampling time to `BentonvilleStream.supportsGround`. The route had one collision-bearing near tile and one far model with no collision shapes. The far model prevented the native single-ground-tile fast path and added JavaScript callbacks during ground rays. The final build restores direct collider rays for this case. The readout represents one traced run, and the CPU samples and graphics pipeline timings can overlap. [Four plain paired runs](../gallery/realism-pass-11/perf/integrated.json) · [Integrated first-input and long-frame trace](../gallery/realism-pass-11/perf/integrated-trace.json)

## Reproduce

Build both revisions with `VERCEL=1`, serve the same archive, and close other browser and build jobs before comparing. Run both launch orders. Add `REPLICA_BENCH_SIDEWALK=1` to measure actual keyboard walking, or add `REPLICA_BENCH_DIAGNOSTICS=1 REPLICA_BENCH_CHROMIUM_TRACE=1` for separate attributed traces.

```sh
BASELINE_URL=http://127.0.0.1:4667 REPLICA_URL=http://127.0.0.1:4675 \
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70 \
REPLICA_BENCH_SIDEWALK=1 node tools/bench-replica.mjs
```
