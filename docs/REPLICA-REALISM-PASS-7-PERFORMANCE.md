# Pass 7 Auto Low frame times

Each trial uses the same 70 m starter Courier course with keyboard throttle on the staged replica. Chromium SwiftShader renders a 960 × 540 viewport at 384 × 216 internally. The baseline is Main at `6e2bf1a`. Times are milliseconds. P95 uses the nearest-rank frame interval. The two Main controls repeat the exact same build in separate browser pages. Diagnostic runs include Chromium tracing and WebGL call timing.

## Locating the stalls

- The default-affinity control repeated the same code and produced p95 values of 166.7 and 216.7 ms. A control with CPU affinity fixed to 0–3 produced 166.6 and 116.6 ms. The largest discrepancy between pages of the same build was 50.0 ms at p95. [Control intervals](../gallery/realism-pass-7/auto-low-perf-patch.json)
- The default-affinity control kept one resident near tile, `0_-1`, with six collision groups and zero pending tile work at both endpoints. Both pages requested the same radio track and recorded zero in-drive shader compile, link or reflection calls. CPU quota was throttled in 32 of 63 periods on the first page and 42 of 58 on the second. [Control CPU and network counters](../gallery/realism-pass-7/auto-low-perf-patch.json)
- Chromium traced the longest default-affinity control waits to the GPU process buffer-swap phase. The first page recorded 297.4 ms wall time with 143.8 ms thread CPU, then 205.9 ms wall with 4.7 ms thread CPU. The second recorded 198.2 ms wall with 0.8 ms thread CPU. These samples locate a wait in the graphics pipeline. The renderer main thread also performed real work. In the first trace, V8 attributed about 1.2 seconds of inclusive samples to simulation across the roughly 4.7-second drive, including 277.6 ms to pedestrian updates and 534.9 ms to the active vehicle step. [Longest swap events](../gallery/realism-pass-7/auto-low-perf-patch.json)

## Changes

- Software Low compacts opaque terrain, markings and streetscape indices against the view frustum with an angular guard band for camera movement between updates. These large surfaces keep their full distance reach. Tiles opened in higher presets skip partitioning until the first switch to Low. A switch from Low restores the original indices and draw range. An endpoint with 67,828 Main triangles submitted 49,183 with the patch in the diagnostic run, a 27.5% reduction. Draw calls went from 55 to 53.
- Traffic keeps the support height already sampled for an accepted swept endpoint and performs a fresh query when a wall or vehicle changes that endpoint. The pedestrian capsule shares the destination support when the same surface is valid under both height ceilings. Overhead decks and ledges keep their separate checks. The streamed world also reuses its downward ray object.

## Performance-only trials

These builds isolate the performance changes on Main. This comparison precedes the Pass 7 artwork integration.

| Trial | Main mean / p95 / maximum | Second build mean / p95 / maximum |
| --- | ---: | ---: |
| Same Main, default affinity, diagnostic | 101.5 / 166.7 / 316.6 | 104.4 / 216.7 / 350.0 |
| Same Main, CPUs 0–3, diagnostic | 77.7 / 166.6 / 283.3 | 59.3 / 116.6 / 133.2 |
| Patch, CPUs 0–3, Main first | 249.3 / 383.4 / 1,166.7 | 121.3 / 283.3 / 666.6 |
| Patch, CPUs 0–3, patch first | 68.7 / 116.6 / 150.0 | 83.0 / 200.0 / 233.3 |
| Patch, default affinity, diagnostic | 111.8 / 183.3 / 466.7 | 81.2 / 149.9 / 166.7 |

The patch improved p95 in two of three trials, including the default-affinity diagnostic. The pinned reversal exceeded its paired Main p95 by 83.4 ms. In the patch diagnostic, the largest reported GPU swap event fell from 300.1 ms wall and 3.4 ms thread CPU on Main to 170.9 ms wall and 0.7 ms thread CPU on the patch. Largest synchronous buffer-subdata calls were 0.9 and 5.4 ms. Both pages recorded zero in-drive shader compile or link calls, zero calls to the instrumented texture upload APIs, and zero terrain or tile requests. [Raw frame intervals and upload receipts](../gallery/realism-pass-7/auto-low-perf-patch.json)

## Integrated Pass 7 trials

The candidate includes the complete artwork and performance changes. Both builds chose Low under Auto at the same internal resolution. The harness begins timing once the car is moving and ends on its first measured animation frame at or past the 70 m odometer target. Frame scheduling accounts for the small difference in the final measured distance between runs.

| Trial | Main mean / p95 / maximum | Pass 7 mean / p95 / maximum |
| --- | ---: | ---: |
| CPUs 0–3, Main first | 95.5 / 233.3 / 266.6 | 61.3 / 100.0 / 166.7 |
| CPUs 0–3, Pass 7 first | 95.0 / 183.3 / 233.3 | 63.5 / 116.6 / 183.4 |
| Default affinity, Main first | 72.1 / 116.7 / 166.7 | 68.1 / 133.3 / 283.4 |
| Default affinity, Main first, traced | 102.6 / 216.7 / 250.0 | 96.5 / 166.7 / 283.4 |

The three plain runs met the 92 ms mean budget. Every Pass 7 mean improved over its paired Main mean, and p95 improved in three of four pairs. The plain default-affinity p95 exceeded its Main by 16.6 ms, roughly one display interval, and its maximum rose from 166.7 to 283.4 ms. The traced default-affinity mean exceeded the absolute mean budget by 4.5 ms. Across all four pairs, the candidate submitted 22–28% fewer triangles at the measured destination with two or three fewer draw calls. [All measured intervals, distances and renderer counts](../gallery/realism-pass-7/auto-low-integrated.json)

In the traced default-affinity pair, CPU quota was throttled in 27 of 69 periods on Main and 37 of 56 on Pass 7. The largest GPU-process swap events were 245.5 ms wall and 0.9 ms thread CPU on Main and 261.5 ms wall and 8.6 ms thread CPU on Pass 7. Both builds kept the same resident tile and recorded zero in-drive shader compiles, texture uploads or tile requests. The radio track was the only resource request in either timed window. Those traces point to software graphics pipeline waits under CPU quota pressure. The untraced peak has no event attribution. [Diagnostic timing and upload evidence](../gallery/realism-pass-7/auto-low-integrated.json)

## Reproduce

```sh
export CHROMIUM_PATH=/usr/bin/chromium BASELINE_MAP=replica REPLICA_PRESET=auto
export REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48
export BASELINE_URL=http://127.0.0.1:4630 REPLICA_URL=http://127.0.0.1:4634
taskset -c 0-3 env OUTPUT_DIR=artifacts/auto-low-main-first node tools/bench-replica.mjs
taskset -c 0-3 env REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/auto-low-candidate-first node tools/bench-replica.mjs
env OUTPUT_DIR=artifacts/auto-low-unpinned node tools/bench-replica.mjs
env REPLICA_BENCH_DIAGNOSTICS=1 REPLICA_BENCH_CHROMIUM_TRACE=1 OUTPUT_DIR=artifacts/auto-low-diagnostic node tools/bench-replica.mjs
```
