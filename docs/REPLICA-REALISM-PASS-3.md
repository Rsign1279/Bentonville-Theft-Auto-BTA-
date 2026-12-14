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
export REPLICA_URL=http://127.0.0.1:4574
GALLERY_PASS=before node tools/capture-replica-realism.mjs
GALLERY_PASS=after node tools/capture-replica-realism.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/replica-performance-reversed node tools/bench-replica.mjs
```

The driving benchmark holds `W` in the starter Courier for a 70 m odometer interval. The viewport is 960 × 540 and Auto Low uses 384 × 216 internally. The 92 ms mean ceiling and the matched main p95 are both part of the budget.

| Run order | Main mean | Pass 3 mean | Main p95 | Pass 3 p95 |
| --- | ---: | ---: | ---: | ---: |
| Main first | 91.2 ms | 64.1 ms | 333.2 ms | 116.7 ms |
| Pass 3 first | 59.8 ms | 58.4 ms | 100.0 ms | 100.0 ms |

Both Pass 3 runs met the mean ceiling and stayed at or below their paired Main p95. The Main-first run recorded several long frames on Main. The reversed order had an equal tail and a small mean difference. Both runs and all sampled frame intervals are included. Measurements apply to SwiftShader on this route. [Main-first samples](../gallery/realism-pass-3/performance/main-first.json) · [Pass-3-first samples](../gallery/realism-pass-3/performance/pass-3-first.json)

## Independent visual scores

The reviewer rated both sets against a modern realistic open-world game, with five equally weighted criteria scored out of 20. These cover geometry and scale, materials, landscape structure, lighting and atmosphere, and occupancy and authenticity. Using this rubric, Main scored **55.5** on average and Pass 3 scored **61.1**. Final scores ran from **53 to 71**, with **zero of twelve reaching 80**. The pass 2 report used a different rating anchor.

| Camera | Main | Pass 3 | Assessment |
| --- | ---: | ---: | --- |
| Square street | 60 | 63 | Neutral concrete, readable branches, spaced clouds. The apron reads as a flat slab. |
| 8th Street | 54 | 59 | Planted verge, framed glazing and more open trees. The intersection is sparsely occupied. |
| Crystal Bridges street | 56 | 58 | Clearer sky and foliage. The printed-looking slope and shallow campus geometry still dominate. |
| Walmart Museum street | 67 | 71 | Branches, storefronts, parked vehicles, and twilight lighting read together. Some silhouettes remain stylized. |
| Neighborhood street | 52 | 64 | Eaves, garages, shaded entries and siding break up the street. The yards are sparse. |
| Square aerial | 55 | 59 | Distinct roofing and clearer roads and masonry. Far parcels remain flat. |
| 8th Street aerial | 49 | 53 | Sharper foreground roads and roof detail. Large background lots still look blurred. |
| Crystal Bridges aerial | 59 | 63 | Darker reflective pools and clearer wooded banks. Bright distant trees still repeat. |
| Neighborhood aerial | 49 | 55 | Varied roofs and more legible parcel edges. The far blocks still smear together. |
| XNA aerial | 50 | 58 | Crop rows, planted edges and apron wear. The hangars remain simple and the horizon has pale gaps. |
| Downtown storefront row | 59 | 64 | Neutral paving, visible vehicle detail and a rigged walker. Some pavement still reads as a large panel. |
| Residential driveway | 56 | 66 | Human-scale masonry, eaves, sheltered entry, garage and the fitted drive. Several adjacent houses still have similar massing. |

The first iteration exposed repeating bands in the clouds and soft ground around the 8th Street Market. The later builds broke the clouds into separate formations, refined the named homes and sidewalks, used the documented parking aisles for targeted pavement, and corrected distant tree impostors. The new ground data covers available mapped routes and select lots. Unmodeled background parcels still rely on broad land-cover classification. [Review the matched images](../gallery/realism-pass-3/README.md)

## Verification

| Check | Result |
| --- | --- |
| Client typecheck, production build, Worker typecheck | Passed |
| Full test suite with Chromium closed | 1,009 passed, 0 failed, 0 skipped |
| `npm run test:online` | 122 passed |
| Pinned archive and parking data | 155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries, and 43 reproducible paved aisle centerlines |
| Archived parked vehicles | 233 registrations with quality switching, vehicle takeover, tile eviction, and reset exercised |
| Replica play and water in Chromium | Street pickups and shop, wallet receipts in two districts, two flights with landing, and a lake entry, swim, dive, ascent, and dry exit |
| Two local browsers and Worker | 8 checks covering invite-only joins, movement, preset chat, room transitions, and host removal |
| Matched Ultra gallery | 24 JPEGs across 12 matching camera pairs, with the same resident tile counts and no shader or page exceptions recorded |

An earlier run caught a software ground shader falling outside the fast lighting path. Restoring that path passed the existing shader test. The CPU-only limb timing check exceeded its limit during concurrent Chromium captures and passed in isolation and in the quiet full run. Its code and threshold stayed unchanged.

## Public release

The prior HTTP 403 from full-area open-data downloads is recorded from pass 2. Public redistribution of the mixed replica archive needs permission for the city-derived centerlines, widths, lane estimates, street and trail geometry, surveyed tree placements, Clarendon plats, and Community Center geometry. It also needs applicable Arkansas GIS terms on composite building layer 54 and `DEM_HALF_METER_2026`, and a distribution license for original replica models and rooms. A parent or project owner can seek written grants that cover the transformed assets, browser delivery, navigation, and collision. [Layer-by-layer rights and contacts](REPLICA-PUBLIC-RELEASE.md#what-a-parent-or-project-owner-would-need-to-confirm)
