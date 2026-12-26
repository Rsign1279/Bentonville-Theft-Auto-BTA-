# Replica realism pass 15 frame times

Main is `76286da67eade79cadaac3d9132a7de85345f4f6`. The candidate is runtime `b666e54431c7fc578e3d753b5668d0a5268c6743`. Both locally served builds use the pinned replica archive, Chromium SwiftShader, a 960 × 540 output viewport, and 384 × 216 internal Auto Low rendering. The stationary poses and camera bearings match. The benchmark follows a 14 m keyboard sidewalk walk and a 70 m Courier drive on the same routes. Low requests no detailed artwork.

Each cell reports Main → Pass 15 in mean / p95 milliseconds. Both launch orders were repeated three times per batch. Pooled p95 uses nearest rank across raw intervals. The keyboard-walk pool enforces the existing requirement of more than 30 frame intervals on both sides and matched endpoints. The short samples are shown in their original paired rows and in the inclusive keyboard result. Stationary and driving pools include their complete measurements from those attempts.

## Four-CPU affinity

The first batch pinned both builds to guest CPUs 0–3. Two keyboard pairs reached the route endpoint with too few intervals to pass the benchmark's sample-size check. The first pair includes a 650.1 ms branch keyboard interval. On the reverse pair, both builds fell below the sample minimum. Guest CPU counters sampled during the stalled batch showed about 20–31% steal on the pinned cores. [All frame intervals and validation receipts](evidence/pass15/timing-four-cpus.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first (rejected) | 72.2 / 116.6 → 124.6 / 299.9 | 68.0 / 116.6 → 206.7 / 366.6 | 70.8 / 133.3 → 157.8 / 350.0 |
| 1, branch first (rejected) | 111.1 / 149.9 → 103.5 / 166.7 | 123.0 / 166.7 → 124.4 / 266.7 | 102.3 / 200.1 → 91.3 / 133.4 |
| 2, Main first | 75.3 / 150.0 → 82.6 / 166.7 | 69.0 / 100.1 → 65.4 / 100.0 | 83.0 / 283.3 → 67.4 / 133.3 |
| 2, branch first | 75.3 / 116.7 → 71.9 / 100.0 | 71.1 / 83.4 → 75.4 / 133.3 | 65.9 / 116.6 → 73.1 / 166.7 |
| 3, Main first | 70.5 / 99.9 → 74.3 / 133.2 | 81.3 / 133.3 → 67.3 / 83.4 | 105.7 / 233.3 → 69.7 / 116.7 |
| 3, branch first | 94.8 / 183.4 → 73.6 / 100.1 | 73.4 / 100.1 → 108.9 / 216.6 | 78.5 / 116.7 → 77.4 / 216.6 |
| **Pooled valid samples per scene** | 83.2 / 150.0 → 88.4 / 183.3 | 73.4 / 116.6 → 76.1 / 150.0 | 81.8 / 183.4 → 82.4 / 183.2 |

- matched-1-baseline-first: branch finished with 20 intervals (requires >30).
- matched-1-candidate-first: Main finished with 29 intervals (requires >30), branch finished with 30 intervals (requires >30).

Completed pairs by order: {'baseline-first': 2, 'candidate-first': 2}.
Keyboard walk including geometrically matched short samples: 77.7 / 133.3 → 93.6 / 216.6.
The three-scene performance gate was missed.

## All available guest CPUs

The confirmation allowed CPUs 0–4 with the same four-core quota, for both builds. All six pairs met the existing route and sample-size checks. The stationary mean and p95 and the keyboard mean exceeded Main. The driving mean and p95 improved. Guest counters show the amount of preemption across each entire pair. Attributing an individual slow frame requires a separate trace. [All frame intervals and route receipts](evidence/pass15/timing-all-cpus.json) · [Guest CPU counters](evidence/pass15/guest-cpu-counters.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 69.8 / 149.9 → 107.3 / 183.3 | 65.4 / 116.6 → 67.6 / 100.0 | 146.0 / 283.3 → 87.9 / 200.0 |
| 1, branch first | 64.6 / 100.0 → 63.9 / 83.4 | 64.2 / 100.0 → 62.7 / 83.3 | 68.2 / 133.3 → 63.6 / 116.6 |
| 2, Main first | 62.5 / 83.3 → 71.2 / 133.3 | 63.0 / 99.9 → 62.7 / 83.4 | 84.2 / 150.0 → 58.8 / 83.4 |
| 2, branch first | 75.0 / 183.3 → 62.5 / 83.4 | 70.6 / 116.6 → 68.3 / 100.1 | 57.5 / 100.0 → 59.1 / 116.7 |
| 3, Main first | 66.7 / 116.7 → 112.8 / 183.3 | 78.4 / 166.7 → 71.5 / 116.7 | 74.6 / 133.3 → 63.0 / 116.7 |
| 3, branch first | 72.2 / 116.7 → 83.3 / 150.0 | 63.7 / 83.4 → 77.5 / 150.0 | 63.0 / 116.7 → 72.0 / 149.9 |
| **Pooled valid samples per scene** | 68.5 / 116.7 → 83.5 / 150.0 | 67.2 / 116.6 → 68.1 / 116.5 | 75.2 / 150.0 → 66.0 / 133.3 |


Completed pairs by order: {'baseline-first': 3, 'candidate-first': 3}.
Keyboard walk including geometrically matched short samples: 67.2 / 116.6 → 68.1 / 116.5.
The three-scene performance gate was missed.

## Same-build control

Both slots ran the identical Main build, on CPUs 0–4 in the shared browser, with the same default screenshot before sampling. The two orders have one diagnostic pair each. In the first pair, Main's stationary mean was 60.1 ms in the first slot and 100.0 ms in the second. The control demonstrates that the shared-browser timing can produce a large apparent slowdown with identical code and assets. The two-build comparisons determine the candidate's gating status. [Same-build intervals and routes](evidence/pass15/timing-main-control.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, left slot first | 60.1 / 83.3 → 100.0 / 166.6 | 59.2 / 133.2 → 90.3 / 133.4 | 55.4 / 100.0 → 84.3 / 166.7 |
| 1, right slot first | 94.8 / 133.3 → 93.1 / 133.3 | 93.7 / 149.9 → 58.1 / 83.5 | 104.7 / 233.4 → 53.2 / 100.0 |
| **Pooled valid samples per scene** | 77.4 / 116.7 → 96.5 / 150.1 | 72.6 / 133.2 → 70.6 / 116.6 | 73.0 / 166.7 → 65.3 / 133.3 |

## Fresh-browser control

Each build launched in its own new Chromium process to remove possible carryover across page contexts. Both sides still used the same native starting pose, graphics settings, quota, screenshot order, and keyboard and driving routes. There were two attempts per order. One branch-first walk finished with 28 intervals, so that comparison has only one accepted branch-first keyboard sample. Its measured intervals and the inclusive pool appear below. Elevated frame times affected both builds in this batch. [All fresh-browser intervals and route receipts](evidence/pass15/timing-fresh-browser.json)

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 93.0 / 183.4 → 95.5 / 116.6 | 114.7 / 200.0 → 98.5 / 183.4 | 65.2 / 116.6 → 88.6 / 133.4 |
| 1, branch first (rejected) | 99.0 / 200.0 → 118.7 / 233.4 | 106.6 / 200.0 → 139.9 / 400.0 | 96.9 / 216.6 → 74.6 / 166.6 |
| 2, Main first | 100.3 / 200.0 → 110.4 / 216.7 | 102.8 / 166.7 → 119.3 / 166.7 | 58.3 / 116.7 → 99.3 / 183.3 |
| 2, branch first | 99.0 / 166.7 → 99.6 / 183.4 | 117.7 / 183.3 → 103.5 / 200.0 | 107.1 / 200.0 → 61.5 / 116.7 |
| **Pooled valid samples per scene** | 97.8 / 183.4 → 106.1 / 200.0 | 111.5 / 166.8 → 106.9 / 183.4 | 76.9 / 150.1 → 78.3 / 166.6 |

- matched-1-candidate-first: branch finished with 28 intervals (requires >30).

Completed pairs by order: {'baseline-first': 2, 'candidate-first': 1}.
Keyboard walk including geometrically matched short samples: 110.3 / 199.9 → 114.2 / 200.1.
The three-scene performance gate was missed.

The no-regression gate remains open. In the all-CPU shared-browser batch, driving improved in both pooled measures. The stationary mean and p95 and the keyboard mean exceeded Main. The same-build and fresh-browser controls show substantial variability across runs. The software timings provide a frame-budget result, with code-level attribution still unresolved.
