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
