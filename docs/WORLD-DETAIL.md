# Bentonville world detail

The world pass extends the downtown streetscape into neighborhoods, parks, trails, schools, the I-49 corridor,
the lake and the edges of the playable map. The old routes, doors and campus activities remain the anchors for
the new scenery. Preserve a clear view of door prompts, track lanes, road intersections and trail turns when
placing future art.

## Places and techniques

| Location | Visual work |
| --- | --- |
| Districts and suburbs | Houses gain paneled frontages, door and porch details, occasional parked cars and short paths. Original frontage, road alignments and building collision footprints still determine the playable layout. |
| Streets and I-49 | Sidewalk edges, curbs, shoulders, reflector posts, existing gantries and lane markings. Verge furnishings use a bounded set of accepted positions. The broad ground mesh is subdivided so the underlying road and paving surfaces remain visible at grazing angles. |
| Woods, trails and map edges | Existing tree trunks stay on their original footprints. Regional canopy palettes, cedar rails, compact benches, wayposts, a grass-and-clay field and nearby understory give the landscape distinct materials. Low ridges extend the background outside the playable map. |
| Square, Five & Dime and Crystal Bridges | Five & Dime reuses its finish shader with a photo-derived stucco texture. Crystal Bridges uses a custom merged roof and arrival mesh with cropped copper and concrete and framed galleries facing the pond. |
| Library, Amazeum and Community Center | Shaped reading bays, canopy and fin details, glazed entrance masses and finished hall and pool silhouettes. Mapped site cues guide these original models. |
| Bentonville High and West High | Stepped rooflines, classroom and gym glazing, track lines, field hashes, bleacher rails and press-box detail. The campuses use original approximations of the sites. |
| Orchards and Memorial | Refined park paths, pavilion, lawn theater, sports markings and fixtures around existing play areas. |
| Thaden Field and Lake Bella Vista | Marked asphalt runway with proportional displaced thresholds, adjacent grass strip, trail furnishings, shoreline detail and a shaped spillway. The airport uses published runway dimensions. Geographic compression and the lake structure remain part of the game map. |

The regional set uses the existing instanced city fabric, precinct-scale spatial cells, detail and middle-distance
tiers, a shared facade atlas, and a small set of local textures. Selected window panes use the existing atlas
sample for night emission. Only the two published material crops are distributed with the game. Additional
licensed photos were available for the Square and museum complex. Other landmarks use the verified map or
runway data where available and original visual approximations. [Source, author and license register](../CREDITS.md#world-detail-sources)

## Reproduce the comparison

Use `b6289af` from `main` for the before build and the head of `world-detail` for the after build. Start the
production previews at different ports. Run the harness once per preview, one at a time, with no other browser
benchmarks running. The script captures the camera, lighting, settings, raw frame windows and screenshots.

```sh
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  VERIFY_URL=http://127.0.0.1:4186 WORLD_LABEL=before WORLD_REVISION=b6289af \
  node tools/verify-world-detail.mjs

CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  VERIFY_URL=http://127.0.0.1:4187 WORLD_LABEL=after WORLD_REVISION=$(git rev-parse --short HEAD) \
  WORLD_BASELINE=artifacts/world-detail-before/world-detail-metrics.json \
  node tools/verify-world-detail.mjs
```

Software mode uses Chromium SwiftShader at 512 × 288 internal resolution with a 1280 × 720 viewport, Performance
quality, 180 m draw distance, shadows off and fixed resolution. Timing is measured between browser animation
callbacks. Weather and moving traffic can change the geometry submitted in each frame of a route. The script
checks fixture identity, camera, weather, actual driving and the established startup draw budgets in the Square
and pursuit. Draw counts and frame-time changes are reported independently.

## Matched-scene results

The table compares production builds of `b6289af` and `c32b01f` on the same local SwiftShader setup.
Each scene used three warmed rounds with at least 72 frame intervals per round. The reported median
and 95th percentile (p95) are the medians of the per-round measurements. Lower frame times are better.

| Scene | First draws | Median draws | Median triangles | Mean ms | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Square daylight | 49 → 49 | 49 → 49 | 26,738 → 26,768 | 43.67 → 38.81 | 33.40 → 33.40 | 66.70 → 50.10 |
| Square night | 53 → 53 | 53 → 53 | 27,224 → 27,254 | 46.14 → 42.75 | 50.00 → 33.40 | 66.70 → 66.70 |
| Suburban street | 17 → 17 | 17 → 17 | 4,372 → 4,408 | 23.92 → 20.60 | 16.70 → 16.70 | 50.00 → 33.40 |
| I-49 daylight | 19 → 19 | 17 → 17 | 4,968 → 5,064 | 19.67 → 18.90 | 16.70 → 16.70 | 33.40 → 33.30 |
| Coler forest trail | 14 → 14 | 14 → 14 | 5,822 → 5,850 | 18.98 → 17.82 | 16.70 → 16.70 | 33.30 → 33.30 |
| Orchards Park | 20 → 20 | 20 → 20 | 4,326 → 4,622 | 18.21 → 17.51 | 16.70 → 16.70 | 33.30 → 16.80 |
| Lake Bella Vista | 18 → 18 | 18 → 18 | 5,280 → 5,432 | 17.05 → 16.67 | 16.70 → 16.70 | 16.80 → 16.80 |
| Bentonville High | 18 → 18 | 18 → 18 | 3,616 → 3,740 | 24.07 → 24.61 | 16.70 → 16.70 | 50.00 → 50.00 |
| West High | 25 → 25 | 25 → 25 | 5,580 → 5,580 | 23.53 → 21.22 | 16.70 → 16.70 | 50.00 → 33.40 |
| East town edge | 15 → 15 | 15 → 15 | 3,740 → 3,862 | 23.53 → 21.76 | 16.70 → 16.70 | 50.00 → 33.40 |
| Moving I-49, wet night | 22 → 22 | 21 → 21 | 5,232 → 5,314 | 21.68 → 21.22 | 16.70 → 16.70 | 33.40 → 33.40 |
| Moving rainy pursuit | 58 → 58 | 55 → 54 | 32,060 → 32,066 | 51.35 → 43.75 | 50.00 → 49.90 | 83.30 → 66.70 |

Median and p95 frame times were equal or lower in all 12 scenes. The average of the scene means fell
from 27.65 to 25.47 ms, a 7.9% improvement. Bentonville High was the sole scene with a higher mean
(24.07 to 24.61 ms), with its median and p95 unchanged. Square daylight and rainy pursuit opened at
49 and 58 draw calls on both builds. The moving pursuit median fell from 55 to 54 draws.
These measurements describe the local Chromium software renderer.

## Before and after

Main is on the left and the new build is on the right. The images show matched in-game camera views.

### Streets and trail

![Matched views of a suburban street, I-49 at night and the Coler forest trail](world-detail/streets-and-trail.webp)

### Museums and lake

![Matched views of Crystal Bridges, Five & Dime, the Amazeum and the Bella Vista trailhead](world-detail/museums-and-lake.webp)

### Civic buildings and airfield

![Matched views of the public library, West High, Thaden Field and the Community Center](world-detail/civic-and-airfield.webp)
