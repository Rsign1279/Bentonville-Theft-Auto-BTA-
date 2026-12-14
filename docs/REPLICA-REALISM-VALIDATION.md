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
  BASELINE_MAP=replica VERIFY_RENDERER=swiftshader REPLICA_PRESET=auto REPLICA_BENCH_FRAMES=90 \
  node tools/bench-replica.mjs
```

The command compares the same replica route on both builds. The script also supports `BASELINE_MAP=legacy` to track the earlier driving performance target, with differences in the geometry across maps. Report actual drive distance alongside frame time. Repeat with `REPLICA_PRESET=low`, `medium`, `high` or `ultra` to compare scaling under the same renderer. Record the selected preset and internal dimensions because render scaling can differ from the browser viewport.

## Measured frame times

Baseline run of `c2cc81f` in Chromium 156.0.8078.79 with SwiftShader. Auto chose Low at 384 × 216 internal resolution in a 960 × 540 viewport. Each result uses 90 animation frames.

| Scene | Legacy on baseline mean / p95 | Replica on baseline mean / p95 | Replica on candidate mean / p95 |
| --- | ---: | ---: | ---: |
| Square on foot | 135.00 / 450.0 ms | 154.07 / 300.0 ms | Pending |
| Square driving | 97.77 / 250.0 ms | 104.44 / 266.7 ms | Pending |

The baseline throttle run traveled 279.96 m in the legacy city and 148.54 m in the replica. End-of-sample driving counts were 18 draws and 4,300 triangles in the legacy city and 64 draws and 48,998 triangles in the replica.

## Visual scores by camera

Pending review of the before-and-after captures.
