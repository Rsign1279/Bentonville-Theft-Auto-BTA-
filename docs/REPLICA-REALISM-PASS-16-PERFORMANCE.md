# Replica realism pass 16 frame times

Main is `76286da67eade79cadaac3d9132a7de85345f4f6`. The final runtime is `50039bf86f2f0af5cc93f534735ee7104121811e`. The first six-pair batch measured runtime `737b6c6`, before the detailed-preset 8th Street glazing revision. Each scored pair launches a new Chromium process per build in the declared order. Both builds serve the pinned replica archive. Tests use SwiftShader on guest CPUs 0–4 with a four-CPU quota and sample the same native stationary pose, 14 m keyboard sidewalk route and 70 m keyboard drive. The Auto Low viewport is 960 × 540 with 384 × 216 internal rendering.

Cells are mean / p95 in milliseconds. Pooled p95 uses nearest rank over the recorded intervals. The keyboard-walk pool uses the existing matching rule, including more than 30 intervals on each side, cross-track limits and matching endpoints. A rejected pair remains in the run table and raw evidence. The inclusive walk calculation retains short samples whose geometry and settings matched. Stationary and driving pools include complete samples with matching settings.

Auto Low made zero requests for detailed parcel and architecture GLBs in these measurements. A draw census found 55 archived parked coupe trims submitting 23,100 triangles in the Main and Pass 15 stationary views. After compacting the visible instances, six trims submitted 2,520 triangles while sharing the same archive geometry and the same stationary pose. The exact archive trims outside the view explain the removed triangle cost. The same-build timing control measures the variation that remains outside this draw count. [Draw census](evidence/pass16/draw-census.json)

Run a pair with `REPLICA_BENCH_BROWSER=fresh` and use `REPLICA_BENCH_ORDER` to select the launch order. The same-build control points both URLs at Main. [Matched route harness](../tools/bench-replica.mjs)

## Matched final build

Five keyboard-walk pairs passed validation, three Main-first and two branch-first. The first branch-first attempt reached the matched endpoint with only 27 Main intervals, so both orders were repeated once more. The final stationary p95 was 0.1 ms higher, the valid keyboard-walk pool was 0.7 ms higher in mean and 0.1 ms higher at p95, and both driving metrics exceeded Main. The pooled three-scene performance gate **did not pass**. [Raw intervals, route positions and renderer settings](evidence/pass16/refined-fresh-browser.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 72.6 / 183.3 → 59.7 / 83.3 | 65.1 / 83.4 → 66.0 / 100.0 | 58.2 / 116.7 → 55.5 / 100.0 |
| 1, branch first (rejected) | 63.9 / 116.7 → 84.7 / 233.3 | 133.9 / 333.3 → 62.1 / 133.3 | 68.7 / 150.0 → 51.7 / 100.1 |
| 2, Main first | 65.3 / 100.0 → 66.3 / 116.7 | 63.9 / 100.0 → 63.9 / 100.0 | 57.8 / 99.9 → 59.4 / 116.7 |
| 2, branch first | 67.4 / 116.6 → 60.4 / 100.0 | 61.9 / 99.9 → 65.1 / 116.6 | 57.5 / 100.1 → 83.1 / 283.3 |
| 3, Main first | 76.0 / 133.4 → 60.4 / 100.0 | 67.0 / 100.0 → 66.3 / 116.7 | 60.9 / 116.7 → 65.5 / 199.9 |
| 3, branch first | 71.9 / 116.6 → 84.7 / 133.3 | 70.1 / 133.3 → 69.7 / 116.6 | 62.6 / 133.4 → 76.7 / 233.4 |
| **Pooled valid samples per scene** | 69.5 / 116.7 → 69.4 / 116.8 | 65.5 / 100.0 → 66.2 / 100.1 | 60.7 / 116.7 → 63.8 / 133.3 |

- matched-1-candidate-first: Main finished with 27 intervals (requires >30).

Keyboard walk including geometrically matched short samples: 71.8 / 133.4 → 65.5 / 116.6.

## Matched build before the 8th Street glazing revision

Completed pairs by launch order were 3 Main-first and 3 branch-first. The pooled three-scene performance gate **did not pass**. Every pair met the route and sample-count checks. [Raw intervals, route positions and renderer settings](evidence/pass16/before-glazing-fresh-browser.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 72.6 / 133.4 → 56.6 / 116.7 | 62.1 / 116.6 → 71.5 / 116.7 | 52.1 / 100.0 → 59.3 / 183.4 |
| 1, branch first | 68.7 / 133.4 → 52.8 / 66.7 | 61.4 / 100.0 → 57.1 / 83.4 | 50.0 / 83.3 → 63.5 / 150.0 |
| 2, Main first | 56.6 / 99.9 → 58.3 / 83.4 | 57.8 / 83.2 → 67.0 / 116.7 | 63.0 / 133.4 → 75.6 / 183.4 |
| 2, branch first | 67.7 / 100.0 → 65.3 / 133.4 | 68.6 / 116.7 → 56.6 / 83.4 | 57.5 / 116.6 → 58.8 / 116.7 |
| 3, Main first | 69.4 / 100.0 → 61.1 / 116.7 | 62.1 / 116.6 → 56.8 / 66.8 | 64.4 / 133.4 → 75.0 / 266.6 |
| 3, branch first | 56.6 / 83.4 → 58.0 / 116.6 | 74.5 / 133.3 → 57.8 / 83.4 | 58.2 / 116.6 → 58.2 / 183.3 |
| **Pooled valid samples per scene** | 65.3 / 100.1 → 58.7 / 116.6 | 64.0 / 116.6 → 60.6 / 100.0 | 57.1 / 116.6 → 64.4 / 166.7 |


Keyboard walk including geometrically matched short samples: 64.0 / 116.6 → 60.6 / 100.0.

## Same-build control

Both slots run the identical Main build. In the last pair, the same build’s stationary p95 was 100.0 ms in one slot and 183.3 ms in the other. The control shows that fresh processes remove browser reuse without eliminating host and renderer variation. [Raw intervals, route positions and renderer settings](evidence/pass16/main-control.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, left slot first | 68.7 / 116.7 → 68.7 / 116.7 | 78.5 / 166.7 → 59.8 / 116.7 | 50.9 / 100.0 → 52.5 / 100.0 |
| 1, right slot first | 63.5 / 133.3 → 85.8 / 150.1 | 56.3 / 83.3 → 58.8 / 99.9 | 49.6 / 100.0 → 50.7 / 83.4 |
| 2, left slot first | 59.0 / 100.0 → 67.0 / 116.7 | 55.4 / 66.7 → 52.3 / 66.7 | 55.0 / 100.0 → 49.5 / 100.0 |
| 2, right slot first | 56.6 / 100.0 → 76.4 / 183.3 | 60.8 / 100.0 → 62.2 / 116.7 | 52.1 / 100.1 → 52.5 / 100.0 |
| **Pooled valid samples per scene** | 62.0 / 100.1 → 74.5 / 133.3 | 61.6 / 100.0 → 58.0 / 83.4 | 51.8 / 100.0 → 51.3 / 100.0 |


Keyboard walk including geometrically matched short samples: 61.6 / 100.0 → 58.0 / 83.4.

## Starting Pass 15 replay

This diagnostic repeats the Pass 15 runtime `b666e54` before the pass 16 rendering change. No detailed artwork was requested in either slot. [Raw intervals, route positions and renderer settings](evidence/pass16/starting-pass-15.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 63.2 / 100.0 → 60.8 / 100.0 | 61.6 / 100.0 → 67.6 / 100.1 | 60.6 / 116.7 → 56.1 / 133.3 |
| 1, branch first | 68.4 / 183.4 → 61.8 / 100.0 | 58.1 / 100.0 → 106.1 / 216.7 | 59.5 / 116.7 → 73.0 / 166.6 |
| **Pooled valid samples per scene** | 65.8 / 166.6 → 61.3 / 100.0 | 59.8 / 100.0 → 82.7 / 166.7 | 60.0 / 116.7 → 63.6 / 150.0 |


Keyboard walk including geometrically matched short samples: 59.8 / 100.0 → 82.7 / 166.7.

## Compact rendering pilot

Completed pairs by launch order were 1 Main-first and 1 branch-first. The pooled three-scene performance gate **did not pass**. Every pair met the route and sample-count checks. [Raw intervals, route positions and renderer settings](evidence/pass16/compact-render-pilot.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 63.2 / 100.1 → 56.9 / 100.1 | 61.5 / 116.7 → 55.3 / 100.1 | 54.9 / 116.7 → 52.2 / 83.4 |
| 1, branch first | 57.6 / 100.0 → 54.5 / 83.2 | 56.3 / 83.4 → 58.1 / 83.4 | 52.7 / 100.0 → 56.3 / 150.0 |
| **Pooled valid samples per scene** | 60.4 / 100.0 → 55.7 / 83.3 | 58.8 / 100.0 → 56.6 / 100.0 | 53.8 / 100.1 → 54.1 / 133.3 |


Keyboard walk including geometrically matched short samples: 58.8 / 100.0 → 56.6 / 100.0.

## Instrumented drive diagnostic

These diagnostic runs capture Chrome tracing, resource timing and individual WebGL uploads. In the Main-first pair Pass 16 recorded a 251 ms graphics swap with about 1 ms of thread CPU, followed by a main-thread callback. The longest traced windows had no shader link events and only 0.1–0.4 ms of measured upload submission. Collision-bearing tile residency held through the route. The graphics trace establishes where that gap appeared. It cannot isolate the cause of the full performance difference. [Trace excerpts](evidence/pass16/drive-trace-summary.json) [Raw intervals, route positions and renderer settings](evidence/pass16/traced-drive.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 68.4 / 133.3 → 59.0 / 83.3 | 60.8 / 83.4 → 63.0 / 100.0 | 53.7 / 83.3 → 64.1 / 183.4 |
| 1, branch first | 61.8 / 100.0 → 61.5 / 116.7 | 61.3 / 116.6 → 62.1 / 100.0 | 61.3 / 116.7 → 61.6 / 133.3 |
| **Pooled valid samples per scene** | 65.1 / 116.6 → 60.2 / 100.1 | 61.1 / 100.0 → 62.6 / 100.0 | 57.3 / 100.0 → 62.8 / 133.3 |


Keyboard walk including geometrically matched short samples: 61.1 / 100.0 → 62.6 / 100.0.

## Muted radio control

Both builds were muted in fresh local profiles for this control only. Neither requested radio clips. Both still had late drive gaps, including 267 ms on Pass 16. The vehicle radio and its source-loading behavior are unchanged in the retained build. These samples are excluded from the unmuted qualification. [Raw intervals, route positions and renderer settings](evidence/pass16/muted-control.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 63.9 / 100.1 → 54.9 / 66.7 | 58.2 / 100.0 → 57.1 / 66.7 | 62.0 / 133.4 → 52.2 / 83.3 |
| 1, branch first | 63.9 / 116.7 → 81.2 / 166.6 | 74.5 / 183.3 → 88.0 / 266.7 | 125.9 / 283.3 → 52.5 / 100.0 |
| **Pooled valid samples per scene** | 63.9 / 116.6 → 68.1 / 133.4 | 65.4 / 133.3 → 69.2 / 133.4 | 82.7 / 183.2 → 52.4 / 100.0 |


Keyboard walk including geometrically matched short samples: 65.4 / 133.3 → 69.2 / 133.4.

## Static parking-cell trial

A local-only alternative put the archived instances in static 24 m cells so camera movement never rewrites the instance matrices. Driving still missed both pooled metrics in the two exploratory pairs. The released candidate uses exact per-instance culling with a single packed draw. The alternative is excluded from the qualification. [Raw intervals, route positions and renderer settings](evidence/pass16/static-parking-variant.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 60.8 / 83.3 → 51.0 / 66.7 | 59.0 / 116.7 → 56.3 / 83.3 | 57.6 / 133.3 → 61.6 / 150.1 |
| 1, branch first | 110.4 / 216.7 → 58.0 / 100.0 | 91.5 / 166.7 → 56.0 / 66.7 | 59.9 / 133.2 → 60.6 / 133.3 |
| **Pooled valid samples per scene** | 85.6 / 216.6 → 54.5 / 83.4 | 71.9 / 150.0 → 56.1 / 66.7 | 58.7 / 133.2 → 61.1 / 133.4 |


Keyboard walk including geometrically matched short samples: 71.9 / 150.0 → 56.1 / 66.7.

Guest CPU counters were sampled around each pair. A pair-wide observation cannot attribute an individual slow frame to a specific cause. [CPU counters](evidence/pass16/guest-cpu-counters.json)
