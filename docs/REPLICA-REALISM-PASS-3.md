# Bentonville replica realism, pass 3

This pass compares against PR #32's merge into main, `de4f9f2`, using the same locally staged Pass 6 replica `bta6-1c53c2cf925054341eb0`. The replica requires an explicit map selection. [Archive verification](REPLICA-PACKAGE.md) · [Public release permissions](REPLICA-PUBLIC-RELEASE.md)

## Renderer changes

| Priority | Change |
| --- | --- |
| Aerial ground | Detailed presets combine original surface materials with mapped roads and explicitly tagged OSM parking. Far tiles receive projected street edges and parking finishes where the atlas has coverage. XNA uses original crop rows, field boundaries and planted edges. |
| Roofs | Distinct roof finishes follow the mapped building footprints. Color and seams vary by structure. Detailed tiles include parapet edges and rooftop equipment within a capped geometry budget. |
| Houses | Detailed homes use roof profiles, eaves, entries and garage or porch forms where the verified shell accommodates them. Roof collision and registered door poses continue to support the original walking and driving routes. |
| Streets | Neutral concrete and finer paving joints anchor street and sidewalk surfaces. Street furniture, planters and vehicle detail use bounded, clearance-checked placements. |
| Trees | Native species get more visible branching and open leaf coverage with directional views for distant stands. Contact and cast shadows help anchor the crowns. |
| Atmosphere | Rich sky shading uses a depth-integrated original cloud field. The software post pass strengthens contact shading, and Ultra pond reflections cover street and aerial views within their update budget. |
| Pedestrians | Software Ultra uses up to five of the existing CC0 rigged ambient models, with two close-detail slots. Existing reactions, player, police and struck-person rendering use their original paths. |

Auto Low culls offscreen landmark triangles while retaining the mapped geometry. Small camera movements reuse the last conservative visibility result. The low preset keeps the additional crowd assets and shaded art out of its frame workload. [Credits](../CREDITS.md) · [Content review](../CONTENT_AUDIT.md)

## Matched captures

The twelve camera positions, aim points and hours are unchanged. Both sides run Chromium SwiftShader with Ultra selected at 1280 × 720, rendering internally at 896 × 503. Before and after production builds serve the same hash-verified local tiles. [Matched images](../gallery/realism-pass-3/README.md)

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4570
export REPLICA_URL=http://127.0.0.1:4573
GALLERY_PASS=before node tools/capture-replica-realism.mjs
GALLERY_PASS=after node tools/capture-replica-realism.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/replica-performance-reversed node tools/bench-replica.mjs
```

The driving benchmark holds `W` in the starter Courier for a 70 m odometer interval. The viewport is 960 × 540 and Auto Low uses 384 × 216 internally. The 92 ms mean ceiling and the matched main p95 are both part of the budget.

## Public release

The prior HTTP 403 from full-area open-data downloads is recorded from pass 2. Public redistribution of the mixed replica archive needs permission for the city-derived centerlines, widths, lane estimates, street and trail geometry, surveyed tree placements, Clarendon plats, and Community Center geometry. It also needs applicable Arkansas GIS terms on composite building layer 54 and `DEM_HALF_METER_2026`, and a distribution license for original replica models and rooms. A parent or project owner can seek written grants that cover the transformed assets, browser delivery, navigation, and collision. [Layer-by-layer rights and contacts](REPLICA-PUBLIC-RELEASE.md#what-a-parent-or-project-owner-would-need-to-confirm)
