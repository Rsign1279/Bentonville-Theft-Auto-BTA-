# Pass 13 Auto Low timing

The reference runtime is Main `28e7fcee78d07c2770d442d67a7c99ecf6628cbd`. A fresh local Vercel-mode build from that revision produced byte-identical HTML and generated bundles to the reference preview. Its index SHA-256 is `371465dbc99cb61c2ab2cb32e6890a26c9935510bbeaa2384cb772b09c2a516a`. Its base replica manifest, native tile, collision, navigation and road atlas are byte-identical to the Pass 12 release preview.

The comparison retains the native spawn view, a 14 m walk under keyboard input and a 70 m keyboard driving sample. The plain runs keep the original screenshot-before order and use the same viewport, effective Low preset and software adapter on both sides. Per-run p95 uses the nearest-rank interval. Each reported aggregate gives the paired runs equal weight.

## Release-build result

The final Vercel-style runtime at `77134f2` ran one pair in each launch order against Main. Chromium and the benchmark shared CPUs 0–3 under the four-core cgroup quota. Pass 12’s plain runs used default affinity. SwiftShader selected Auto Low at 384 × 216 internal resolution and 960 × 540 output. All runs started at the same native pose and requested zero rich assets. Sidewalk endpoints differed by at most 0.07 m. The driving starts differed by at most 0.06 m and the endpoints by at most 0.42 m, including the final sampled interval’s overshoot. Native stationary draws held at 86 and submitted triangles went from 91,057 to 91,047. Between 99.0% and 99.7% of pixels in the full native screenshots agreed within seven levels per RGB channel.

Each cell reports Main → Pass 13 as mean / p95 / maximum milliseconds. The summary averages the per-run means and p95 values and keeps the highest maximum on each side.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Pass 13 first | 71.5 / 116.7 / 166.7 → 68.4 / 116.6 / 216.6 | 71.9 / 116.6 / 233.3 → 62.7 / 83.4 / 100.0 | 61.7 / 100.0 / 133.3 → 63.9 / 116.6 / 150.0 |
| Main first | 74.7 / 150.1 / 183.4 → 68.7 / 99.9 / 116.7 | 68.0 / 116.7 / 133.3 → 61.9 / 83.4 / 116.7 | 61.6 / 116.6 / 166.7 → 63.2 / 116.7 / 199.9 |
| Summary | 73.1 / 133.4 / 183.4 → 68.6 / 108.2 / 216.6 | 69.9 / 116.6 / 233.3 → 62.3 / 83.4 / 116.7 | 61.7 / 108.3 / 166.7 → 63.5 / 116.6 / 199.9 |

The final runtime met the mean and p95 targets on foot. Driving missed the target by 1.9 ms mean and 8.3 ms p95 across the exact pairs. [Final release pairs, screenshot comparison and alignment](../gallery/realism-pass-13/perf/final-matched.json)

## Art-build control

An earlier Vercel-style build at `a33a56c` ran the same protocol. The final storefront adjustments apply to the detailed crowd and street dressing paths. Auto Low uses the same rendering features in both builds. Sidewalk endpoints differed by at most 0.28 m on the control, and driving starts and endpoints differed by at most 0.38 m and 1.65 m respectively. Native screenshots agreed within seven levels per RGB channel on 96.7% to 99.4% of pixels.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first | 71.2 / 100.1 / 116.7 → 62.5 / 66.7 / 116.7 | 90.6 / 200.0 / 249.9 → 61.9 / 83.4 / 116.7 | 61.3 / 116.6 / 150.0 → 57.9 / 83.4 / 166.6 |
| Art build first | 75.3 / 133.4 / 183.4 → 78.1 / 133.4 / 166.6 | 64.1 / 116.7 / 133.4 → 67.0 / 133.3 / 149.9 | 72.3 / 116.8 / 166.6 → 62.1 / 100.1 / 166.7 |
| Summary | 73.3 / 116.8 / 183.4 → 70.3 / 100.1 / 166.6 | 77.4 / 158.4 / 249.9 → 64.4 / 108.4 / 149.9 | 66.8 / 116.7 / 166.6 → 60.0 / 91.7 / 166.7 |

When the art build ran first, its native and sidewalk means each rose 2.8 ms, and sidewalk p95 rose 16.6 ms. Across the four control and release pairs, the mean / p95 moved from 73.2 / 125.1 to 69.4 / 104.2 ms natively, 73.6 / 137.5 to 63.4 / 95.9 ms walking, and 64.2 / 112.5 to 61.8 / 104.2 ms driving. The reversal in the driving result across the build groups shows timing variability on the same rendering path in this workspace. The exact final build’s two driving pairs both missed. [Complete control, release and trial samples](../gallery/realism-pass-13/perf/final-matched.json)

A separate diagnostic can record the vertex and index bytes submitted between consecutive animation callbacks. These records measure WebGL API submission and leave the GPU's completion time to Chromium tracing. The measured windows preserve every interval. A `screenshot-after` comparison is a separate control that still retains the screenshot and every frame.

The Pass 11 449.9 ms stationary interval remains untraced. Pass 12 traced large stalls beyond screenshot pixel copying and the release's native p95 gap remained after the first eight intervals. Neither result identifies the cause of the original interval. [Original investigation and retained samples](REPLICA-REALISM-PASS-12-PERFORMANCE.md#investigating-the-stationary-interval)

## Inspecting the Pass 12 Low path

A fresh WebGL diagnostic compared unchanged Main and release `048cdf1`. Both native samples submitted exactly 3,564 index bytes in one of 48 intervals. Main submitted 626,616 vertex bytes and the release submitted 627,868. Neither sample recorded a texture upload. No index upload occurred in the release's longest native interval or either build's longest keyboard-walk interval. Other nearby intervals did include writes. This separates the observed stalls from a recurring new upload in this pair. It leaves open delays after WebGL submission and causes in runs other than this one. The low-priority art bake finished during Main's half, and the diagnostic wrappers add overhead. These numbers support attribution only. [Complete per-frame upload diagnostic](../gallery/realism-pass-13/perf/unchanged-uploads.json)

## Traced graphics stalls

A separate Chromium-traced pair compared the same two builds. The first Pass 12 native interval was 83.3 ms. Its longest was interval 13, spanning 10,044.2 to 10,310.9 ms after navigation. On `CrGpuMain`, `SkiaOutputSurfaceImplOnGpu::SwapBuffers` started 1.1 ms before that window and ran for 269.4 ms with 1.0 ms of thread CPU time. The nested `Graphics.Pipeline` spanned 269.4 ms. `CrRendererMain` spent 18.7 ms in the first `FireAnimationFrame` during the window. Resident tile counts stayed level across the native sample, and the longest interval recorded 13,300 bytes of vertex writes. It had no index or texture writes, resource transfers, or observed screenshot readback.

Main also recorded a 450.0 ms keyboard-walk interval, from 19,027.8 to 19,477.8 ms after navigation. A `CrGpuMain` task used 30.0 ms of thread CPU time during an initial 141.2 ms span. A later `SwapBuffers` event overlapped 287.3 ms of the interval with 0.8 ms of thread CPU time. This interval included 127,194 bytes of index writes, submitted in about 0.1 ms, and the renderer's first `FireAnimationFrame` lasted 25.1 ms. These traces place the largest fresh stalls in the presentation pipeline and isolate one with no concurrent index writes. The original 449.9 ms interval has no trace for direct attribution. [Measured intervals, upload records, trace excerpts and raw trace hashes](../gallery/realism-pass-13/perf/release-timeline.json)

## Rejected matte pavement shader

A trial routed flat pavement through the existing compact diffuse-light evaluation while retaining its projected texture. The trial used the same runtime and public files as the Pass 12 release except for the shader change. On the same native pose, asphalt darkened by an average of about 14 red, 11 green and 10 blue levels in both comparisons. Only 65.0% to 65.9% of the street crop fell within seven levels per channel. The series lowered native p95 but raised walking means and driving p95. The release keeps the previous lighting.

| Trial order | Native mean and p95 | Sidewalk mean and p95 | Driving mean and p95 |
| --- | ---: | ---: | ---: |
| Release first | 60.8 / 100.0 → 58.7 / 66.8 | 55.9 / 100.0 → 72.6 / 100.1 | 49.5 / 83.4 → 52.9 / 100.0 |
| Trial first | 77.1 / 133.3 → 57.3 / 99.9 | 60.8 / 150.1 → 82.5 / 149.9 | 51.5 / 99.9 → 104.0 / 200.0 |

Times are milliseconds, ordered release → trial. [Both paired runs and pixel comparison](../gallery/realism-pass-13/perf/flat-pavement-rejected.json)

## Rejected pavement batching

A second trial merged only flat, co-located archive pavement meshes that shared the same material and vertex layout. It had 86 native draws, 86 keyboard-walk draws and 49 driving draws, matching Main in the complete pair. The native triangle count also matched at 91,047. The first order had higher walk and drive means. The reverse order collected 25 sidewalk intervals and was rejected by the existing minimum-sample check. The experiment did not produce a visible draw reduction on the measured route, so it was dropped. [Both attempts and the rejected sidewalk receipt](../gallery/realism-pass-13/perf/exact-paving-rejected.json)

## Rejected tighter Low frustum

An isolated Pass 13 variant tightened the cached Low frustum around the existing camera movement and field-of-view allowances. Its scenery tests retained viewport corners during a simultaneous pan, turn and lens change at portrait, standard and wide aspects. It submitted 90,469 native triangles while drawing the same 86 calls. Native p95 rose in both launch orders, from 200.0 to 249.9 ms and from 100.0 to 133.4 ms. The average per-run p95 rose in all three scenarios, so the tightening stayed out of the release. [Both isolated frustum pairs](../gallery/realism-pass-13/perf/final-matched.json)

## Reproduce the matched route

Serve the production builds with the same archive and close other browsers, builds and asset bakes before sampling. Use the same available CPU affinity for both variants. Set `REPLICA_BENCH_ORDER=candidate-first` for the reversed pair. For a separate diagnostic, add `REPLICA_BENCH_DIAGNOSTICS=1 REPLICA_BENCH_FRAME_UPLOADS=1`. Chromium tracing uses `REPLICA_BENCH_CHROMIUM_TRACE=1` and adds measurement overhead.

```sh
BASELINE_URL=http://127.0.0.1:4675 REPLICA_URL=http://127.0.0.1:4717 \
CHROMIUM_PATH=/usr/bin/chromium \
BASELINE_MAP=replica REPLICA_PRESET=auto VERIFY_RENDERER=swiftshader \
REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70 REPLICA_BENCH_SIDEWALK=1 \
taskset -c 0-3 node tools/bench-replica.mjs
```
