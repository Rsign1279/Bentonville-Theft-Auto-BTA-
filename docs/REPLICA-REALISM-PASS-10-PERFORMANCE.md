# Pass 10 Auto Low frame times

The benchmark uses Chromium SwiftShader, Auto Low, a 960 × 540 viewport, and 384 × 216 internal resolution. Builds use `VERCEL=1` and serve the checked-in archive from the production output. Each pair uses fresh pages in one browser. The “walk” phase is the first 48 measured animation frames in the on-foot view after the Square settles. The drive phase uses real keyboard throttle through the starter Courier's 70 m route. The two windows match the Pass 9 benchmark.

## Investigating the spawn-view cost

Main is `e97f550`. The Pass 10 handoff is `c1aae43`. The control forces both builds to each of two identical world positions and headings. The manifest pose faces the closed side of the Square. The corrected pose looks along the open street from the start a little over two metres away. The native test leaves each game's start as configured.

| Pose | Order | Main walk mean / p95 | Handoff walk mean / p95 | Main drive mean / p95 | Handoff drive mean / p95 | Walk draws Main / handoff |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Same manifest pose | Main first | 49.7 / 100.0 | 46.2 / 83.2 | 50.6 / 100.0 | 56.3 / 100.0 | 60 / 60 |
| Same corrected pose | Handoff first | 61.1 / 116.7 | 67.4 / 166.7 | 50.0 / 83.4 | 56.3 / 116.6 | 99 / 99 |
| Native | Handoff first | 47.6 / 83.4 | 61.8 / 100.0 | 50.9 / 99.9 | 53.1 / 100.0 | 60 / 99 |
| Native, traced | Main first | 46.9 / 66.8 | 55.9 / 83.3 | 48.6 / 83.3 | 62.4 / 116.7 | 60 / 99 |

Times are milliseconds. At an identical manifest pose, both builds submit about 51,000 triangles. Both submit about 91,000 at the identical clear pose. The changed camera accounts for the extra submitted draws and triangles. Timings still fluctuate at the same pose. The traced timed walk had zero shader compiles, texture uploads or resource requests in either build, with the same resident tile and six collision groups. Its longest GPU-process buffer swap waited 109.7 ms wall time while using 0.5 ms of thread CPU on Main, and 82.6 ms wall time with 1.3 ms of thread CPU on the handoff. The traced evidence includes scheduler and swap waits beyond the static workload difference. [Raw intervals and diagnostic counts](../gallery/realism-pass-10/perf/investigation.json)

## Street batching experiment

An isolated prototype batched immutable flat corridor and street furniture meshes without changing normal calculation, textures, visibility reach or protected parked-car source nodes. Both orders rendered three fewer draws and 72 fewer triangles at the same corrected spawn. That reduces only a small share of the 39 extra draws of the deeper native view. Walk means increased slightly and the drive readings traded places between orders, so the production source keeps the original batching. The wider batch would interfere with landmarks and vehicle fixtures in groups whose original face indexes can be edited by parking leases.

| Order | Existing walk mean / p95 | Batch walk mean / p95 | Existing drive mean / p95 | Batch drive mean / p95 |
| --- | ---: | ---: | ---: | ---: |
| Existing build first | 60.1 / 100.0 | 60.4 / 100.0 | 52.7 / 83.4 | 48.6 / 83.3 |
| Batch first | 54.9 / 83.4 | 56.6 / 66.7 | 47.4 / 83.3 | 50.5 / 100.0 |

[All experiment intervals](../gallery/realism-pass-10/perf/batch-experiment.json)

## Final build

The measured Pass 10 runtime was `32cc027`, against Main at `e97f550`. Both used the same checked-in archive and default CPU affinity. Six pairs alternated launch order with other browser sessions and builds stopped. Each cell shows mean, p95 and maximum frame time in milliseconds.

| Spawn camera and order | Main on foot | Pass 10 on foot | Main driving | Pass 10 driving | On-foot draws Main / Pass 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Native, Main first | 41.7 / 66.6 / 116.7 | 51.7 / 83.2 / 100.0 | 42.0 / 83.2 / 100.0 | 48.6 / 83.3 / 416.7 | 61 / 99 |
| Native, Pass 10 first | 46.5 / 66.7 / 100.1 | 52.8 / 66.7 / 116.6 | 58.8 / 116.7 / 183.2 | 46.0 / 83.3 / 150.0 | 60 / 99 |
| Same clear pose, Main first | 70.5 / 166.6 / 183.3 | 58.0 / 100.0 / 200.0 | 44.1 / 66.8 / 150.0 | 46.8 / 83.4 / 166.6 | 99 / 99 |
| Same clear pose, Pass 10 first | 80.2 / 149.9 / 183.3 | 56.9 / 83.3 / 100.0 | 52.7 / 116.7 / 166.7 | 52.3 / 100.0 / 183.3 | 99 / 99 |
| Native, Main first, repeat | 50.7 / 66.7 / 216.7 | 76.4 / 116.7 / 200.0 | 54.6 / 100.0 / 133.5 | 50.4 / 83.4 / 150.0 | 60 / 99 |
| Native, Pass 10 first, repeat | 51.4 / 83.4 / 133.3 | 56.6 / 100.0 / 166.7 | 55.6 / 100.0 / 183.3 | 55.9 / 100.0 / 133.4 | 60 / 99 |

| Comparison | Main mean / p95 | Pass 10 mean / p95 | Pairs with Pass 10 p95 at or below Main |
| --- | ---: | ---: | ---: |
| Native on foot | 47.6 / 70.9 | 59.4 / 91.7 | 1 / 4 |
| Native driving | 52.7 / 100.0 | 50.2 / 87.5 | 3 / 4 |
| Same clear pose on foot | 75.3 / 158.2 | 57.5 / 91.7 | 2 / 2 |
| Same clear pose driving | 48.4 / 91.8 | 49.5 / 91.7 | 1 / 2 |

The summary averages the means and p95 values of the individual runs. Every Pass 10 mean stayed below 92 ms. At the same open pose, on-foot p95 improved in both runs. The native on-foot p95 still increased in three of four pairs as the corrected start exposed 38–39 additional draws. Native driving improved on average, with a 416.7 ms maximum in one candidate run. The resulting p95 misses the no-regression requirement at the native start. [Final raw intervals](../gallery/realism-pass-10/perf/final.json)

### Walking under keyboard input

The starting-pose trials above measure a stationary camera. A supplemental pair held W for 14 m along archived sidewalk `12289` in tile `0_-1`. Both builds started at `(517.4096, −918.6188)` facing along the sidewalk. They followed the same straight line and finished 0.21 m apart. Main measured 62.7 ms mean, 99.9 ms p95 and 116.7 ms maximum across 54 intervals. Pass 10 measured 56.6 ms mean, 100.0 ms p95 and 116.6 ms maximum across 61 intervals. The initial W-input trial from the corrected spawn failed its route validation. [Validated sidewalk route and frame intervals](../gallery/realism-pass-10/perf/walk-sidewalk.json)

### Long-frame diagnostic

A separate native pair under Chromium tracing measured on-foot mean / p95 at 51.0 / 66.8 ms on Main and 79.2 / 133.2 ms on Pass 10. Driving measured 46.1 / 83.3 ms and 61.8 / 133.4 ms. The diagnostic drive peaked at 166.7 ms on Main and 150.0 ms on Pass 10. The 416.7 ms candidate interval occurred only in uninstrumented testing, so its exact cause remains unconfirmed.

Both traced drives kept tile `0_-1` resident and performed zero timed shader compiles, archive tile requests and texture uploads. The largest `bufferSubData` calls were 20.1 ms on Main and 17.4 ms on Pass 10. During one 150 ms Pass 10 interval, a GPU scheduled task spent 144.7 ms wall time and 2.6 ms thread CPU, while a compositor flush waited 60.2 ms with effectively zero thread CPU. The renderer animation callback also used 73.2 ms thread CPU in the same interval. These overlapping timings show both renderer work and compositor backpressure during that sampled hitch. Both builds started the same radio track later in their routes. [Diagnostic frame intervals and trace excerpts](../gallery/realism-pass-10/perf/final-diagnostic.json)

## Reproduce

Run both Vercel-style builds on the same machine, with other Chromium sessions closed. Use port 4667 for the final build and port 4661 to reproduce the handoff investigation.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4660
export REPLICA_URL=http://127.0.0.1:4667
export BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70
OUTPUT_DIR=artifacts/perf-native node tools/bench-replica.mjs
REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/perf-native-reversed node tools/bench-replica.mjs
REPLICA_BENCH_POSE=manifest OUTPUT_DIR=artifacts/perf-manifest node tools/bench-replica.mjs
REPLICA_BENCH_POSE=555.4188734118434,-904.954514975022,2.8667246657906436 \
  OUTPUT_DIR=artifacts/perf-corrected node tools/bench-replica.mjs
```

The raw receipts include the measured positions, the renderer, all sampled frame intervals and the draw and triangle counts. Diagnostic runs add GL call and residency data along with separate trace markers for the on-foot and driving windows. Use plain runs for the release timing comparison.
