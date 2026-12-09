# Ultra model refinement

Ultra adds curved body panels, fitted windows and tires that sit inside the wheel arches of the Courier, Wagon, Sprint, GT and Patrol. The Patrol light bar sits on mounting feet. Cockpit views, open doors and applied decals use their dedicated models. The curved body shells have a small nearby budget with a reserved spot for the player’s car.

Nearby pedestrians and the on-foot playable leads gain sculpted faces, rounded shoulders, fitted clothing and tapered limbs. Animated feet meet the sampled pavement. The lead has reserved head and torso slots. The remote view and Detour dressing budget their round parts so they leave room for the lead. Named characters keep their original looks and outfits.

Regional oaks, maples, shortleaf pines and dogwoods use tapered forks and layered leaf sprays. The leaf atlas and matching shadow cutouts share wind motion. The nearest 28 visible trees can use the new forms, and a distance buffer prevents repeated switching while the camera travels along a road.

Nearby non-Square homes use textured gables, overhangs, deeper windows, distinct siding patterns and porch joinery. Eligible commercial upper floors gain sills and recessed glazing. At Crystal Bridges, continuous standing seams follow the copper roofs, slim fascias define the eaves, and glazing reflects more blue from oblique angles. The museum continues to use the credited local material atlas. [Asset credits](../CREDITS.md)

The new geometry activates on the named Ultra preset with the full-effects renderer. Instances, separate architecture chunks and mesh distance limits bound the work. Each sun cascade batches its own opaque static casters. Materials with custom depth, alpha cutouts or special shadow state use Three.js’s individual caster path. Software rendering reuses the selected box faces while the camera and instance buffers stay fixed.

## Match main and the branch

The timing harness uses the same parked vehicle and fixed chase camera in the Square, East residential, and I-49 after dark. It records raw animation frame intervals and checks the matching render settings. Draw calls and triangles count the color and composite passes. Set `VERIFY_RENDERER=hardware` to measure native rendering where a GPU is available. On SwiftShader the default run uses the normal Low fallback, and the benchmark explicitly selects the full effects path for the Ultra run. That override changes feature selection in the test browser. SwiftShader still renders every frame.

```sh
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  REFINEMENT_BASELINE=http://127.0.0.1:4398 VERIFY_URL=http://127.0.0.1:4401 \
  REFINEMENT_PROFILES=default REFINEMENT_ROUNDS=4 REFINEMENT_FRAMES=24 REFINEMENT_CAPTURES=0 \
  node tools/verify-visual-refinement.mjs
```

Use `REFINEMENT_PROFILES=ultra`, `REFINEMENT_VIEWPORT=640x360` and `REFINEMENT_ROUNDS=3` for the full-effects software comparison.

### Automatic preset on SwiftShader

Both builds selected Low automatically with a 512 × 288 drawing buffer. The table pools 96 frame intervals per view and build from four alternating rounds. Main is `fa69154`. The branch renderer is `183b896`.

| View | Mean frame time, ms | p95 frame time, ms | Median draw calls | Median triangles |
| --- | ---: | ---: | ---: | ---: |
| Bentonville Square | 85.9 → 87.8 | 133.4 → 150.0 | 54 → 54 | 25,052 → 24,398 |
| East residential | 50.0 → 41.3 | 116.7 → 66.7 | 19 → 19 | 4,190 → 4,190 |
| I-49 after dark | 44.1 → 42.2 | 83.3 → 66.7 | 21 → 21 | 5,214 → 5,202 |

The three-view mean moved from 60.01 to 57.12 ms, a 4.8% improvement. The Square mean rose by 1.9 ms and its pooled p95 rose by 16.6 ms. An earlier four-round run at `9e7c808` moved from 57.87 to 57.64 ms overall, with a lower Square mean and a higher I-49 mean. Small per-view differences varied across runs on the shared software renderer.

### Full Ultra effects on SwiftShader

Both builds used the 640 × 360 drawing buffer and all Ultra effects, including three shadow cascades. The table pools 72 frame intervals per view and build from three paired rounds. Main is `fa69154`. The branch renderer is `183b896`.

| View | Mean frame time, ms | p95 frame time, ms | Median draw calls | Median triangles |
| --- | ---: | ---: | ---: | ---: |
| Bentonville Square | 1,032.8 → 1,016.6 | 1,649.9 → 1,466.7 | 73 → 75 | 68,307 → 74,509 |
| East residential | 265.0 → 351.6 | 416.7 → 766.6 | 34 → 39 | 21,075 → 26,265 |
| I-49 after dark | 281.5 → 245.6 | 533.2 → 400.0 | 29 → 30 | 11,897 → 13,369 |

The three-view mean moved from 526.44 to 537.94 ms, a 2.2% slowdown. East residential was 32.7% slower in the pooled mean and drove the increase. Its paired differences were +220.1, −18.8 and +58.3 ms. I-49 improved by 12.7% in the pooled mean after the shadow batching change. Native GPU timing remains unverified.

The final pedestrian close-up pass at `c33e5b6` adjusts face and limb transforms. Its regression tests check the same mesh part counts and foot contact. Automatic Low uses its existing pedestrian models. The tables above are from `183b896`.

## Matched screenshots

For the street gallery, set `REFINEMENT_PROFILES=ultra`, `REFINEMENT_ROUNDS=1`, `REFINEMENT_FRAMES=0` and enable captures. The separate detail harness stages the same ordinary pedestrian and a dusk camera at Crystal Bridges on both builds.

```sh
CHROMIUM_PATH=/usr/bin/chromium REFINEMENT_BASELINE=http://127.0.0.1:4398 \
  VERIFY_URL=http://127.0.0.1:4401 node tools/capture-refinement-details.mjs
```

Each comparison pairs 1280 × 720 game captures using full Ultra effects on SwiftShader. The street captures match camera placement and game hour. The two close views hold the simulation at time zero. The art still uses stylized proportions in parts of the town.

| View | Details visible |
| --- | --- |
| [Bentonville Square](visual-refinement/bentonville-square.webp) | Courier roof, rear glass, wheel arches and corner façades |
| [East residential](visual-refinement/east-residential.webp) | Tree foliage, roadside shading, siding, windows and porches |
| [I-49 after dark](visual-refinement/interstate-after-dark.webp) | Night lighting, vehicle glass and roadside plant silhouettes |
| [Square pedestrian](visual-refinement/square-pedestrian.webp) | Hair, facial shapes, fitted clothing, limbs and shoes |
| [Crystal Bridges at dusk](visual-refinement/crystal-bridges-dusk.webp) | Copper seams, eaves and warm glazing across the ponds |

## Verification

| Check | Result |
| --- | --- |
| Client production build and client and server typechecks | Passed |
| Source tests | 571 passed |
| Suspension gates | 17 passed |
| Software gameplay, solid-world and swimming, cockpit HUD, and pursuit | 16, 16, 14 and 8 browser checks passed |
| Matched Ultra screenshots | Three street scenes and two close-ups |
