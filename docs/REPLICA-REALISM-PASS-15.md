# Replica realism pass 15

Pass 15 starts from Pass 14 `b4b1bb0` and compares against Main `76286da`. The comparison keeps the live replica archive `bta6-1c53c2cf925054341eb0`, fixed camera poses, times, and graphics settings. The source archive still owns the surveyed entrances, traffic routes, terrain and building collision. [Matched gallery](../gallery/realism-pass-15/)

## What changed at street level

| View | Main versus Pass 14 | Pass 15 treatment |
| --- | --- | --- |
| Square street | Pass 14 lost the transverse joints in the pale shop-side walk and muted the blue-gray panes across the street. | Metre-scale saw cuts return to the surveyed concrete strip. Cooler sky reflections and distinct gaskets return to the distant shop windows. |
| 8th Street | The plaza had less grain and relief. The cool commercial glazing looked more uniform. | Jointed sandstone has varied, warmer sunlit faces and clearer aggregate. Inset headers, transoms and shops mark individual addresses across the street. |
| Crystal Bridges street | Large repeated panel cuts flattened the path. The recessed glass tended toward a uniform warm tint. | Narrower relief and varied limestone bring back surface variation. Garden glass now gives a cooler reflection against the warm recess. |
| Museum | Light foreground seams and asphalt relief faded, and glazing looked more neutral. | The foreground has restored joints and wear. A nearby surveyed building gets a fitted, recessed elevation and the glass has separate reflection and interior detail. |
| Neighborhood street | Walk seams and a utility lid disappeared. Nearby canopies looked lumpier. | Visible cut joints, utility details and more modeled crown structure return close to the camera. |
| Storefront row | The sidewalk cuts faded and tinted panes obscured some stock. | The paving gains scored joints, and display glazing gives clearer separation between sky reflections and modeled interior objects. |

The downtown bake fits 13 existing surveyed building envelopes in both LODs with distinct window spacing, sill and cornice depth, roof finishes and fitted roof courts. The Museum landmark and the cream Square façade retain their existing authored geometry. The selected building shapes use the survey registry, with game collision and access still driven by the existing archive.

The SE H–J parcel bake uses survey footprints and mapped lanes to separate loading aprons, gravel yards, parking, verges and sidewalks in tile `1_0`. It also details the western deck approach and east sidepath from the same existing source data. Both LODs still use a single batch for the parcel layer. [Baked parcel source](../tools/replica_j_street_parcels.py) · [Downtown kit source](../tools/replica-downtown-kits.mjs)

Nearby detailed trees use modeled bark, tapered branches, and individually bent leaves or needles. The closest large crown per tile breaks the leaves into smaller curved shapes and tighter sprays. Existing masks and mid-distance geometry handle the larger woodland. The close pedestrian variant sculpts fabric at the existing skin weights, and the fallback and accessory meshes give clearer silhouettes for faces, caps and bags. Two visitors pause at the Terry Block corner on surveyed sidewalk 12353. New geometry and baked art are gated to the detailed presets. [Credits](../CREDITS.md#replica-realism-pass-15)

## Visual iterations

The first street captures recovered the sidewalk joints and more distinct commercial glazing. A later downtown bake covered the foreground display windows and awnings at the Square. The corrected bake retains all 884 source-chart faces in that tile, with new facade geometry on the unprotected sides and new roof forms. The fixed Square camera confirms that the displays and awnings are visible again.

The first blind Museum pair exposed prominent leaf polygons near the lens. The next crown revision multiplies the number of smaller curled blades around its twig structure and limits that version to the most prominent close crown in each tile. The finer silhouette and the two sidewalk visitors are visible in the final Museum retake. The canopy tests check the retained projected leaf coverage and the detailed tier's one-crown budget.

## Matched gallery and scores

The gallery uses the twelve standard fixed cameras at the same hour, Ultra preset and 1280 × 720 viewport. Chromium SwiftShader rendered at 896 × 503 internally. The Main files are the original Pass 14 Main captures of `76286da`. The aerials use `dc11205`, whose aerial rendering is equivalent to the final runtime. The last update changes only close street crowns and two ground-level visitors. All seven street captures use the refined runtime `b666e54`. The storefront row was retaken from a fresh session because the first retake still held one extra tile. Camera metadata verifies every pair's pose, settings, resident tile LODs and ground detail coverage.

The reviewers scored the images without build labels. The five criteria are geometry, materials, landscape, lighting, and believable occupation, each scored out of 20 against a modern realistic open-world scene. [All 12 pairs, scores and notes](../gallery/realism-pass-15/)

| Camera | Main | Pass 15 |
| --- | ---: | ---: |
| Square street | 55 | 57 |
| 8th Street | 58 | 61 |
| Crystal Bridges street | 64 | 66 |
| Museum | 58 | 62 |
| Neighborhood street | 60 | 60 |
| Square aerial | 60 | 63 |
| 8th Street aerial | 58 | 61 |
| Crystal Bridges aerial | 58 | 65 |
| Neighborhood aerial | 57 | 59 |
| XNA aerial | 65 | 65 |
| Storefront row | 54 | 56 |
| Residential driveway | 63 | 64 |
| **Overall** | **59.2** | **61.6** |

Ten views improved and two tied Main. The highest score was 66. The photos still show repetitive roof and facade forms outside the fitted blocks, broad lots with soft underlying ground, flat-looking display interiors, stylized character poses, and visible foliage planes beyond the closest crowns. Crystal Bridges also has a pre-existing mismatch between the visible path and its support height that can obscure a visitor's shoes. The next substantial improvements would be to replace complete visible blocks with individually fitted roof and facade volumes, give wide lots distinct materials and edges from the aerial views, and validate exact visual ground support and more natural movement for the close pedestrians.

## Auto Low

The ground-height cache keeps exact x, z and ceiling keys. When one streamed terrain and road pair is active, the road mesh has a conservative grid of triangle bounds. A clear cell can avoid the road ray. Occupied cells and overlapping terrain tiles still use the published Rapier colliders. Tests compare the optimized heights against native filtered rays at road edges and through LOD swaps. Player and camera sweeps still use the published collision shapes. The renderer also reuses the local matrices of fixed archive meshes as parent transforms update.

The inherited keyboard-walk trace spent time in Rapier capsule and ground queries. Some of its longest intervals also overlapped Chromium's software presentation pipeline, where the GPU thread itself had little CPU time. The trace adds overhead and serves as a diagnostic. The matched timing runs use the unchanged benchmark routes, sample requirements and presentation intervals with tracing disabled.

[Every Auto Low pair, rejection, and pooled result](REPLICA-REALISM-PASS-15-PERFORMANCE.md)

## Build and verification

The refined Vercel-style production build and local-Worker browser build use runtime `b666e54`. Both use the pinned replica archive. The browser verifiers exercised the shipped artwork and the existing physics and online paths.

| Check | Result |
| --- | --- |
| Client and server typechecks and full `VERCEL=1` build | Passed |
| Node suite and isolated limb and aerial checks | 1,275 passed |
| `npm run test:online` | 156 passed |
| Phone, archive, Detour anchors, parked assets, portals and Side Jobs | Passed, including 19,367 entrance records, 233 mapped parked vehicles and 55 grounded Detour anchors |
| Replica parity stages A, B and S | 17, 48 and 8 passed |
| Spawn, respawn, mission, activity, saved floor, and invite join | 57 passed across 30 cases |
| Vehicle theft and two-browser ownership race | 31 and 4 passed, including both approaches, locks, retained model and paint, and XNA and Thaden apron flights |
| Replica Detour opening and co-op | 15 and 10 passed |
| Original-map solo Detour | 17 passed in the final isolated run, including the Last Pickup award, both endings, and both draw-call budgets |
| Replica ambient | 15 passed in isolation after one concurrent run exceeded the 12 m puppet-position tolerance |
| High → Low → High | 6 passed, including floor support and entry and exit at the same home |

Earlier solo verifier attempts timed out or failed the cash or rainy draw-call assertion. The diagnostic run completed all 16 story and request checks, including the full Last Pickup payment, then observed 47 festival draws against 46 free-roam draws in the same build. The final unmodified verifier passed with 47 draws in both rainy scenes. The initial cash-shortfall run did not capture enough detail to attribute the deduction.
