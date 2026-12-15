# Pass 13 Auto Low timing

The reference runtime is Main `28e7fcee78d07c2770d442d67a7c99ecf6628cbd`. A fresh local Vercel-mode build from that revision produced byte-identical HTML and generated bundles to the reference preview. Its index SHA-256 is `371465dbc99cb61c2ab2cb32e6890a26c9935510bbeaa2384cb772b09c2a516a`. Its base replica manifest, native tile, collision, navigation and road atlas are byte-identical to the Pass 12 release preview.

The comparison retains the native spawn view, a 14 m walk under keyboard input and a 70 m keyboard driving sample. The plain runs keep the original screenshot-before order and use the same viewport, effective Low preset and software adapter on both sides. Per-run p95 uses the nearest-rank interval. Each reported aggregate gives the paired runs equal weight.

## Release-build result

The compact foliage runtime at `7d1364f` ran one pair in each launch order against Main. A normal `VERCEL=1` build served the same 1,446 files byte for byte as the measured build, including all 37 generated assets. Both index files have SHA-256 `ac991de8f127d61160f04dd61c3f96660e0a5c012c83ee457a028f23c313a863`. Chromium and the benchmark shared CPUs 0–3 under the four-core cgroup quota. Pass 12’s plain runs used default affinity. SwiftShader selected Auto Low at 384 × 216 internal resolution and 960 × 540 output. All runs started at the same native pose and requested zero rich assets. Sidewalk endpoints differed by at most 0.28 m. The driving starts differed by at most 0.53 m and the endpoints by at most 1.25 m, including the final sampled interval’s overshoot. Native stationary draws held at 86 and submitted triangles went from 91,057 to 91,047. Between 97.33% and 99.97% of pixels in the full native screenshots agreed within seven levels per RGB channel.

Each cell reports Main → Pass 13 as mean / p95 / maximum milliseconds. The summary averages the per-run means and p95 values and keeps the highest maximum on each side.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first | 84.4 / 183.3 / 499.9 → 64.6 / 100.0 / 166.7 | 69.7 / 150.0 / 233.3 → 63.6 / 100.0 / 150.0 | 111.7 / 183.3 / 200.1 → 55.4 / 83.3 / 116.6 |
| Pass 13 first | 72.2 / 116.7 / 183.3 → 77.8 / 133.5 / 216.6 | 79.2 / 149.9 / 250.1 → 67.9 / 83.4 / 366.6 | 87.2 / 150.0 / 216.7 → 58.5 / 100.0 / 216.7 |
| Summary | 78.3 / 150.0 / 499.9 → 71.2 / 116.8 / 216.6 | 74.4 / 150.0 / 250.1 → 65.7 / 91.7 / 366.6 | 99.4 / 166.6 / 216.7 → 57.0 / 91.6 / 216.7 |

The release meets the mean and p95 targets across the two orders for all three scenarios. In the Pass 13-first pair, native mean and p95 rose 5.6 and 16.8 ms, and the highest walking interval rose to 366.6 ms. Main’s driving means in both final pairs exceeded its 61.5–72.3 ms range in the earlier plain trials, so the measured size of the driving gain is uncertain. The final driving means of 55.4 and 58.5 ms also fall below each of those earlier Main means. [Final release pairs, screenshot comparison and alignment](../gallery/realism-pass-13/perf/final-matched.json)

The Low foliage loop records when a visible cell intersects the frustum edge. Only those cells refresh individual tree visibility flags. A cell leaving the view clears its near-tree LOD state once. In a focused reentry probe, both builds held the detailed tree as the viewer moved from 20 to 27 m, hid it when the camera turned away, restored the middle LOD on reentry at 27 m and restored the detailed LOD on approach to 20 m. An offline replay reconstructed 72 chase views from the benchmark endpoints, frame intervals and surveyed road heights. It used 4,112 tree transforms from the two resident tiles. It produced identical batch contents, ordering and matrix upload versions at every pose. Visibility writes fell from 296,064 to 2,875 and reads of the previous tree LOD fell from 193,354 to 15,709. The replay measures work eliminated in the foliage loop. Browser timings still include the renderer and presentation pipeline. [Matched pairs and replay counters](../gallery/realism-pass-13/perf/final-matched.json)

## Stock traffic control

The traffic-reverted build `e94d3ff` preceded the compact foliage update. This cohort improved the native and driving aggregate while keyboard walking missed mean and p95. The faster pair changed with launch order. Both orders are retained.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first | 69.8 / 133.3 / 133.4 → 67.4 / 83.4 / 116.7 | 76.9 / 150.0 / 166.7 → 63.9 / 100.0 / 166.6 | 71.7 / 150.0 / 199.9 → 57.7 / 83.4 / 150.0 |
| Pass 13 first | 67.0 / 83.4 / 150.1 → 64.9 / 66.8 / 166.6 | 61.3 / 83.3 / 99.9 → 84.1 / 150.0 / 183.4 | 61.5 / 100.0 / 183.4 → 65.5 / 133.3 / 166.7 |
| Summary | 68.4 / 108.3 / 150.1 → 66.1 / 75.1 / 166.6 | 69.1 / 116.7 / 166.7 → 74.0 / 125.0 / 183.4 | 66.6 / 125.0 / 199.9 → 61.6 / 108.4 / 166.7 |

## Art-build control

An earlier Vercel-style build at `a33a56c` ran the same protocol. The storefront adjustments in `77134f2` apply to the detailed crowd and street dressing paths. These builds and the stock traffic control share the same Low foliage code. Sidewalk endpoints differed by at most 0.28 m in the art build control, and driving starts and endpoints differed by at most 0.38 m and 1.65 m respectively. Native screenshots agreed within seven levels per RGB channel on 96.7% to 99.4% of pixels.

| Trial | Native on foot | Keyboard sidewalk | Driving |
| --- | ---: | ---: | ---: |
| Main first | 71.2 / 100.1 / 116.7 → 62.5 / 66.7 / 116.7 | 90.6 / 200.0 / 249.9 → 61.9 / 83.4 / 116.7 | 61.3 / 116.6 / 150.0 → 57.9 / 83.4 / 166.6 |
| Art build first | 75.3 / 133.4 / 183.4 → 78.1 / 133.4 / 166.6 | 64.1 / 116.7 / 133.4 → 67.0 / 133.3 / 149.9 | 72.3 / 116.8 / 166.6 → 62.1 / 100.1 / 166.7 |
| Summary | 73.3 / 116.8 / 183.4 → 70.3 / 100.1 / 166.6 | 77.4 / 158.4 / 249.9 → 64.4 / 108.4 / 149.9 | 66.8 / 116.7 / 166.6 → 60.0 / 91.7 / 166.7 |

When the art build ran first, its native and sidewalk means each rose 2.8 ms, and sidewalk p95 rose 16.6 ms. Driving improved across both art-build pairs. The storefront build’s two driving pairs raised the driving mean. The reversal shows timing variability even when the Low rendering features are the same. [Complete control, storefront and trial samples](../gallery/realism-pass-13/perf/final-matched.json)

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
BASELINE_URL=http://127.0.0.1:4675 REPLICA_URL=http://127.0.0.1:4732 \
CHROMIUM_PATH=/usr/bin/chromium \
BASELINE_MAP=replica REPLICA_PRESET=auto VERIFY_RENDERER=swiftshader \
REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_METRES=70 REPLICA_BENCH_SIDEWALK=1 \
taskset -c 0-3 node tools/bench-replica.mjs
```
