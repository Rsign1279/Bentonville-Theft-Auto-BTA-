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

## Reproduce

Run both Vercel-style builds on the same machine, with other Chromium sessions closed. Use the two local preview URLs for the measured revisions.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4660
export REPLICA_URL=http://127.0.0.1:4661
export BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70
OUTPUT_DIR=artifacts/perf-native node tools/bench-replica.mjs
REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/perf-native-reversed node tools/bench-replica.mjs
REPLICA_BENCH_POSE=manifest OUTPUT_DIR=artifacts/perf-manifest node tools/bench-replica.mjs
REPLICA_BENCH_POSE=555.4188734118434,-904.954514975022,2.8667246657906436 \
  OUTPUT_DIR=artifacts/perf-corrected node tools/bench-replica.mjs
```

The raw receipts include the measured positions, the renderer, all sampled frame intervals and the draw and triangle counts. Diagnostic runs add GL call and residency data along with separate trace markers for the on-foot and driving windows. Use plain runs for the release timing comparison.
