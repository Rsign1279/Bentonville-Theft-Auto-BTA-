# Replica realism pass 14

Main `76286da` is the comparison base. Both builds use the live Bentonville replica archive `bta6-1c53c2cf925054341eb0`. Main’s local production build matches the merge’s runtime sources and pinned public assets. The [gallery](../gallery/realism-pass-14/) records the same camera position, aim, hour, quality and render size on each side.

## Surveyed blocks

**8th Street.** Nineteen individually fitted designs cover the Market and SE H–J storefronts, workshops, office strips and residential approaches. The visible Market elevations use distinct storefront, studio and service bays. The near and far architecture tiles carry the new facade proportions, materials and window placement. Selected roofs get clerestory courts, new coping or contrasting equipment and roof finishes. The existing survey footprint and entry clearance define each replacement. The parcel tile adds eleven residential approaches, landscaped parking borders at SE J and planting and stone edges around the mapped meadow paths and cycleway.

**Crystal Bridges approaches.** Fourteen fitted designs cover office, visitor, service and residential buildings across the two approach tiles. Parcel layouts follow 34 mapped paths and seven service-court axes and use the survey for the 901 NE J parking courts. The campus views also show smaller coursed stone slabs, timber-slat benches and viewing-angle reflections in the recessed glazing. The aerial renderer retains distant LOD crowns inside near tiles in the detailed presets, filling the visible gap in the surveyed woods around the ravine.

The new district facade allowance is separate from the allowance for the earlier fitted buildings. Added monitor roofs stay inside the original roof volume. The three changed parcel tiles still use one draw per LOD and clip against the existing survey, door, route and gameplay anchors. Building replacements and parcel GLBs load only through the existing detailed artwork path. [Asset terms and original art](../CREDITS.md#replica-realism-pass-14)

## Street surfaces and people

The plaza uses staggered sandstone with less visible repetition. Asphalt adds aggregate at street scale, patches and occasional utility lids. New pane optics vary reflection and room depth with position and viewing angle. Near trees have bent leaf packets, branch-directed lighting, species-specific leaf shapes and bark detail. Refined pedestrians gain clearer clothing, shoe and hair silhouettes. Existing skinned meshes now interpret their packed coordinates in metres for cloth and shoe detail. [Character licences](../public/characters/LICENSES.md)

## Compact renderer and doors

A door index keeps the survey order, strict reach, facade facing and floor checks. It narrows the 516-door tile at the starting sidewalk to the cells around the player. The loaded tile lookup reuses the same key for nearby queries. Compact foliage preserves unchanged instance slots and accumulates only dirty matrix, tint and species ranges until the renderer consumes them. New rich artwork remains out of Auto Low requests.

## Blind gallery

The first visual round rebuilt the corridor envelopes, parcels and close materials. Browser capture exposed a reserved GLSL identifier in the new sidewalk shader. Renaming it restored the shader and all scored captures use the corrected program. The second round gave the 8th Street panes angle-dependent reflection and room depth within the same two frontage draws. The third round reduced the near-grazing haze on downtown display panes so interior stock stays visible. The final storefront row was recaptured from a fresh session after the first replacement capture retained two extra tiles. All twelve final pairs match their resident tile LODs and ground detail coverage.

Two reviewers scored the randomized pairs against a modern realistic open-world game. Each reviewer saw both sides of their assigned views without build labels. The five criteria cover geometry, materials, landscape, lighting and believable activity. Street views use the software Ultra preset with 896 × 503 internal rendering and 1280 × 720 output, as do the aerials.

| Square street | 59 | 57 |
| 8th Street | 67 | 65 |
| Crystal Bridges street | 58 | 58 |
| Museum | 61 | 59 |
| Neighborhood street | 64 | 63 |
| Square aerial | 56 | 59 |
| 8th Street aerial | 59 | 62 |
| Crystal Bridges aerial | 61 | 64 |
| Neighborhood aerial | 59 | 60 |
| XNA aerial | 64 | 64 |
| Storefront row | 56 | 56 |
| Residential driveway | 63 | 63 |
| **Overall** | **60.6** | **60.8** |

The clearest gains are the wooded ravine in the Crystal Bridges aerial, the more defined 8th Street roofs and parcel boundaries, and the extra middle-distance canopy around the Square. The reviewers scored four street views lower. They cited softer pavement scoring and shop fronts at the Square and 8th Street, softer foreground material detail and fewer close figures at the Museum, and clumped foliage in the neighborhood. Traffic and pedestrian pose vary between independent runs and contribute to the occupation score.

The overall result is 60.8/100 against 60.6 for Main. The 80 goal remains open. The remaining differences from modern realism are broad soft parcel surfaces, repetitive survey volumes beyond the fitted blocks, a limited near-tree silhouette library, and simplified people and display contents. Further tweaks to individual glass and finish shaders gave small competing changes in this pass. The next approach is to author the large gray parcels beside SE J as distinct mapped surfaces, fit complete roof and facade volumes to more of the blocks visible from the Square and Museum, and replace more of the close foliage and pedestrian silhouettes with fully modeled shapes. [Matched game captures](../gallery/realism-pass-14/) · [Per-view review notes](../gallery/realism-pass-14/review-notes.tsv)

## Matched Auto Low timing

The comparison uses Chromium SwiftShader, a 960 × 540 viewport with 384 × 216 internal Auto Low rendering, and CPU affinity 0–3. Both builds start at the native clear spawn. Each pair records 48 stationary intervals, the same 14 m keyboard sidewalk segment, and a 70 m driving window from the starter Courier. Main-first and branch-first each run three times. The pool combines raw frame intervals and computes nearest-rank p95. The harness retains both sides and writes any rejection reason before applying the existing minimum of more than 30 sidewalk intervals and the same route tolerances.

### First six pairs

Results are milliseconds, with mean / p95 and Main → Pass 14. The first round used runtime `2f77932`. All six pairs completed and every sidewalk sample exceeded 30 intervals.

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 74.3 / 150.1 → 69.4 / 83.4 | 71.5 / 133.3 → 63.0 / 100.1 | 69.7 / 133.3 → 63.2 / 133.4 |
| 1, branch first | 70.5 / 116.7 → 67.7 / 100.0 | 62.7 / 99.9 → 63.6 / 116.7 | 59.3 / 100.1 → 65.5 / 116.7 |
| 2, Main first | 81.9 / 133.3 → 74.3 / 150.0 | 66.3 / 116.6 → 70.4 / 116.7 | 65.9 / 116.7 → 58.3 / 100.1 |
| 2, branch first | 64.9 / 116.6 → 63.5 / 116.7 | 61.3 / 83.4 → 60.1 / 83.4 | 57.6 / 100.0 → 57.8 / 100.0 |
| 3, Main first | 64.2 / 66.8 → 70.5 / 83.3 | 66.7 / 116.6 → 63.9 / 83.3 | 62.8 / 100.1 → 67.6 / 150.0 |
| 3, branch first | 69.1 / 116.6 → 66.0 / 100.0 | 67.3 / 133.3 → 64.8 / 99.9 | 61.5 / 100.0 → 66.9 / 133.4 |
| **Pooled valid samples per scene** | 70.8 / 116.6 → 68.6 / 116.6 | 65.8 / 100.0 → 64.1 / 100.0 | 62.6 / 116.6 → 63.0 / 116.7 |


Stationary and keyboard-walk means fell, with pooled p95 effectively tied at the displayed precision. Driving missed the strict comparison by 0.4 ms in mean and 0.1 ms in p95. Draw counts matched Main in all six pairs. CPU render preparation or submission was lower in several driving runs, and software presentation intervals varied considerably between pairs. [Every measured interval and route receipt](evidence/pass14/timing-first.json)

### Street-cell trial

The archive terrain at the benchmark site uses a 32 m grid. The trial instead split dense viewport batches for road markings and street details into 8 m children inside the existing 48 m parents, preserving each triangle, its padded bounds and higher-preset index order. The six paired runs on `53d05e6` fell short in all three pooled comparisons. The trial was reverted, restoring `2f77932` runtime files byte for byte.

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 1, Main first | 77.8 / 166.6 → 107.3 / 266.6 | 63.3 / 83.4 → 110.7 / 200.0 | 61.5 / 116.6 → 60.4 / 100.0 |
| 1, branch first | 69.4 / 133.3 → 65.3 / 116.6 | 61.6 / 83.3 → 59.5 / 83.4 | 55.9 / 66.8 → 68.7 / 133.4 |
| 2, Main first | 64.2 / 66.8 → 62.8 / 100.0 | 67.0 / 116.7 → 60.2 / 100.0 | 60.5 / 116.6 → 59.2 / 116.6 |
| 2, branch first | 69.1 / 116.6 → 63.9 / 83.4 | 58.1 / 66.7 → 60.8 / 116.6 | 58.0 / 133.2 → 58.5 / 116.6 |
| 3, Main first | 64.2 / 100.0 → 69.4 / 133.3 | 58.5 / 83.4 → 61.6 / 99.9 | 61.9 / 100.0 → 58.5 / 133.3 |
| 3, branch first | 62.5 / 83.4 → 60.4 / 100.0 | 62.5 / 99.9 → 59.8 / 83.3 | 55.3 / 66.8 → 59.3 / 116.6 |
| **Pooled valid samples per scene** | 67.9 / 116.7 → 71.5 / 133.4 | 61.7 / 83.4 → 65.3 / 116.6 | 58.7 / 100.0 → 60.6 / 116.7 |


All six trial pairs completed. The lowest sidewalk sample had 31 intervals and stayed in the table. [Street-cell trial intervals and route receipts](evidence/pass14/timing-street-cells.json)

### Confirmation of the retained build

Four additional pairs used the same retained runtime and protocol as the first six. Both launch orders were repeated twice. This pool combines all retained-build runs, including the original six. The separate street-cell trial has its own pool because its code differs.

| Auto Low paired run | Stationary on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| 4, Main first | 70.1 / 100.1 → 78.8 / 150.0 | 73.8 / 100.0 → 63.9 / 100.0 | 80.8 / 166.7 → 62.2 / 133.4 |
| 4, branch first | 67.4 / 116.7 → 69.1 / 133.3 | 64.5 / 116.6 → 75.0 / 149.9 | 62.4 / 116.7 → 57.3 / 83.4 |
| 5, Main first | 70.1 / 116.7 → 66.7 / 116.6 | 60.5 / 100.0 → 76.1 / 133.4 | 59.3 / 83.4 → 56.2 / 83.3 |
| 5, branch first | 66.7 / 100.1 → 61.5 / 66.8 | 60.1 / 83.4 → 59.8 / 66.7 | 59.7 / 116.5 → 60.5 / 100.1 |
| **Pooled valid samples per scene** | 69.9 / 116.6 → 68.7 / 116.6 | 65.2 / 100.0 → 65.6 / 100.0 | 63.4 / 116.7 → 61.3 / 116.6 |

All ten retained-build pairs completed. Every measured sidewalk sample exceeded 30 intervals.

The final pooled Auto Low comparison still missed the target. Keyboard walk mean rose from 65.2 to 65.6 ms. [Confirmation intervals and the complete retained-build pool](evidence/pass14/timing-confirmation.json)

## Build and verification

The retained source matches `2f77932` on the runtime, package configuration and public assets. Its full `VERCEL=1` production build and the local Worker build both loaded the pinned replica archive. The browser checks used Chromium SwiftShader. The archive manifest, source tiles, navigation and server match Main. The campaign, vehicle ownership and online protocol use the Main implementation.

| Check | Result |
| --- | --- |
| Client and server typechecks, `VERCEL=1` build | Passed |
| Node suite, including isolated limb and aerial checks | 1,264 passed |
| `npm run test:online` | 156 passed |
| Phone, package, parked assets, Detour anchors, portals and Side Jobs | Passed. Includes 19,367 entrance records, 233 surveyed parked vehicles and 55 grounded Detour anchors. |
| Replica parity stages A, B and S | 17, 48 and 8 passed |
| Spawn clearance | 57 passed across 30 cases, including respawn, mission and activity starts, save loading and an invite guest’s saved floor |
| Detour opening and solo campaign | 15 and 17 passed |
| Replica ambient, co-op Detour and contested theft | 14, 10 and 4 passed |
| Vehicle theft | 31 passed, including approach from both sides, both break-in choices, model and paint, and stolen XNA and Thaden apron aircraft in flight |
| High → Low → High | 6 passed, including floor support and room access on both presets |

The airfield and mobility tests cover the aircraft catalog and real support at the configured stands, bikes, scooters and the shuttle. The two browser-flown aircraft are the XNA twin and occupied Thaden Field plane. The standalone invite race proved one authoritative claim for a contested car and one boarded vehicle across the two peers.

The first concurrent Detour run passed its gameplay checks and failed the rainy draw-count comparison at 47 festival draws against 45 baseline draws. The isolated run passed with 44 festival draws against 47 baseline draws and also passed the quiet scene. A timing-sensitive limb test also passed on its isolated rerun. The isolated rerun used the original assertions and budgets.
