# Bentonville replica realism validation

The realism pass adds original procedural art and game-side rendering. It uses the existing locally staged Pass 6 replica as the geographic base. Preexisting assets keep their individual credited sources. This pass adds no external texture, model or reference image extracted from the archive. Archive-derived locations in local captures demonstrate the development build. The archive's public release status remains separate from the art changes. [Credits](../CREDITS.md) · [Replica public release status](REPLICA-PUBLIC-RELEASE.md)

## Repeat the gallery capture

Use one checkout at `c2cc81f` and one at the candidate revision. Stage the same verified replica release in each with the local package instructions, then start Vite on ports `4450` and `4451`. Run the following from the candidate checkout. [Local setup](REPLICA-PACKAGE.md)

```sh
GALLERY_PASS=before BASELINE_URL=http://127.0.0.1:4450 REPLICA_PRESET=ultra \
  node tools/capture-replica-realism.mjs
GALLERY_PASS=after REPLICA_URL=http://127.0.0.1:4451 REPLICA_PRESET=ultra \
  node tools/capture-replica-realism.mjs
```

The script writes to `gallery/realism-before-after/{before,after}/`. Each `cameras.json` records the shared position, aim and time of day and the observed renderer dimensions, draw calls, triangles and resident tile count. The 10 views cover streets around the Square, 8th Street, Crystal Bridges, the Walmart Museum and a neighborhood, plus five aerial views including XNA. Keep the renderer and output dimensions the same for each pair. The default is Chromium SwiftShader at 1280 × 720. `GALLERY_CAMERAS` selects a comma-separated subset for targeted retakes.

## Repeat the performance sample

Run the software benchmark with both builds on the same machine while the gallery and other Chromium jobs are idle. The script plays the Square scene and uses the keyboard to drive the starter Courier. `results.json` records animation frame intervals and renderer counters. Keep the viewport, quality and sample count identical across the two builds. Hold software and native-GPU results separately.

```sh
BASELINE_URL=http://127.0.0.1:4450 REPLICA_URL=http://127.0.0.1:4451 \
  BASELINE_MAP=replica VERIFY_RENDERER=swiftshader REPLICA_PRESET=auto REPLICA_BENCH_FRAMES=72 REPLICA_BENCH_METRES=70 \
  node tools/bench-replica.mjs
```

The command compares the same replica route on both builds. The script also supports `BASELINE_MAP=legacy` to track the earlier driving performance target, with differences in the geometry across maps. Report actual drive distance alongside frame time. Repeat with `REPLICA_PRESET=low`, `medium`, `high` or `ultra` to compare scaling under the same renderer. Record the selected preset and internal dimensions because render scaling can differ from the browser viewport. Set `REPLICA_BENCH_ORDER=candidate-first` to repeat the test in reverse order.

## Measured frame times

Chromium 156.0.8078.79 ran with SwiftShader in a 960 × 540 viewport. All comparisons below use the same replica archive and the same starter Courier route. Driving samples end on the first observed frame after the 70 m odometer threshold. The raw measurements include the actual sampled endpoints.

| Driving preset and run order | Internal dimensions | Main replica mean / p95 | Candidate replica mean / p95 |
| --- | ---: | ---: | ---: |
| Auto Low, main first | 384 × 216 | 73.77 / 133.30 ms | 81.94 / 149.90 ms |
| Auto Low, candidate first | 384 × 216 | 78.73 / 133.40 ms | 68.72 / 150.00 ms |
| Medium | 384 × 216 | 102.27 / 200.00 ms | 77.40 / 150.00 ms |
| High | 528 × 297 | 112.82 / 183.30 ms | 118.42 / 216.60 ms |
| Ultra | 672 × 378 | 139.57 / 250.00 ms | 130.47 / 216.70 ms |

| On foot at the Square | Main replica mean | Candidate replica mean |
| --- | ---: | ---: |
| Auto Low, main first | 69.44 ms | 55.55 ms |
| Auto Low, candidate first | 72.91 ms | 64.58 ms |
| Medium | 85.18 ms | 65.28 ms |
| High | 109.72 ms | 95.36 ms |
| Ultra | 140.27 ms | 122.68 ms |

The final Auto Low drives both averaged below the originally reported 92 ms legacy target. One final same-map run improved and one regressed, and p95 rose in both. The earlier integration build averaged 86.79 ms before and 71.54 ms after on the same route. The log records the run order, draw calls, and sample count for each run. [Raw benchmark results](../gallery/realism-before-after/performance/)

The separate baseline-only 90-frame run compares each map's native starter road. It puts the earlier legacy target in context. This is a cross-map check and the scene geometry and traveled distance differ.

| Baseline-only Auto Low | Legacy on `c2cc81f` mean / p95 | Replica on `c2cc81f` mean / p95 |
| --- | ---: | ---: |
| Square on foot | 135.00 / 450.0 ms | 154.07 / 300.0 ms |
| Native starter drive | 97.77 / 250.0 ms | 104.44 / 266.7 ms |

The baseline throttle run traveled 279.96 m in the legacy city and 148.54 m in the replica. End-of-sample driving counts were 18 draws and 4,300 triangles in the legacy city and 64 draws and 48,998 triangles in the replica.

The final cross-map 70 m rerun measured **116.66 / 250.00 ms** on the main legacy starter road and **84.87 / 183.30 ms** on the candidate replica starter road (mean / p95). Each route covered about 71 m, in different cities. [Cross-map run](../gallery/realism-before-after/performance/auto-final-legacy-target.json)

This machine has no native GPU available.

## Gameplay checks

The staged Pass 6 browser check uses real keyboard input to collect a new pickup west of the Square, take a $3 item from the fictional cart near Coler, and collect $12 and $20 from ambient walkers in two districts. Both generated fixture receipts and both regional wallet receipts were present in the resulting save. Source positions for generated activities come from eligible walkable roadside segments. Schools, protected sites, interiors, and online lobby sessions retain the existing activity restrictions.

At XNA, the plane reached 7.65 m/s after 0.5 simulated seconds on W. D turned it by 0.570 radians over 0.48 seconds. A reversed the turn by 0.433 radians while braking. The flying Courier turned 0.624 radians in 0.4 seconds. Both landed. The XNA flight retained 19 collision-free far tiles. The fixed-step comparison measures the physics response, and the browser frame measurements below describe the display cost separately.

```sh
VERIFY_URL=http://127.0.0.1:4451 VERIFY_RENDERER=swiftshader \
  node tools/verify-replica-realism-play.mjs
```

## Art coverage

Surveyed positions and collisions remain the base. Original native-tree artwork now renders them with three LODs. Added shrubs and grass concentrate near native stands. The near exterior pass upgrades materials and adds a bounded rooftop detail batch. Recessed windows use authored normals and parallax on higher presets with physical sills at selected windows. The archived parked mesh geometry keeps its source shape and gets finish changes. The nine surviving OSM fixtures within the tracked downtown snapshot have matching native positions and collision. The snapshot provides no surveyed hydrants or power poles. [Mapped furniture verification](REPLICA-MAPPED-FURNITURE.md)

Bentonville uses its existing native-GPU lighting and post-processing where the selected preset enables them. SwiftShader selected for this report uses software profiles and lacks hardware shadows. The XNA foreground is an original, visual-only transition to the surveyed tile ring. The actual airport lies outside the archive coverage. The gallery scores describe the software-rendered views. Native-GPU frame times remain unmeasured.

## Visual scores by camera

Each score weights building form, ground materials, vegetation, lighting, and site composition equally. The average rose from 42.6 to 55.2 out of 100. The images use the same fixed cameras, simulated hour, internal dimensions, and SwiftShader renderer. By this rubric, the current pass falls short of the 80 target in all ten views. [Matched gallery](../gallery/realism-before-after/README.md)

| View | Before | After | What changed and what limits the score |
| --- | ---: | ---: | --- |
| Square, street | 42 | 53 | Leafier trees and detailed pavement improve the foreground. Storefront relief and the parked fleet still look angular. |
| SE 8th Street, street | 36 | 50 | Verge plants, varied trees and road wear give the corridor scale. Broad verges and repeating shells stay sparse. |
| Crystal Bridges, street | 50 | 54 | The bridge-pavilion geometry and planted slope read clearly. The broad wing, opaque pond and simple glazing limit realism. |
| Walmart Museum, street | 61 | 65 | The original façade reads clearly across textured paving. Dark glazing and angular parked silhouettes remain visible. |
| Northwest J Street, street | 42 | 53 | The road and trees show more fine detail. Repeating low houses and sparse yards dominate the neighborhood. |
| Square, aerial | 42 | 55 | Roof detail and additional city coverage improve the view. Generic building volumes and empty ground remain apparent. |
| SE 8th Street, aerial | 40 | 53 | Road layout and varied trees extend across the frame. Several lots are washed out and distant roof outlines remain simple. |
| Crystal Bridges, aerial | 51 | 62 | Refined pavilions and continuous woods show the shape of the ravine. Flat pond shading and blurred terrain remain apparent. |
| Neighborhood, aerial | 43 | 55 | Canopy color and roof surfaces vary. Distant foliage thins and lot boundaries remain indistinct. |
| XNA, aerial | 19 | 52 | The runway sits among hills, fields, roads, and an actual streamed horizon. The fictional apron and field textures remain sparse. |
