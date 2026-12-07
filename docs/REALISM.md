# Realism and interior pass

Phase 6 builds on `online-customization` and the independent landmark additions that reached
`main` during this work. The art uses the game's procedural 3D style, with more rounded shapes,
more varied materials and more detail at walking distance. The rooms retain their original
interactive layouts, and the street entrances use their established coordinates.

## Places

| Rooms | Changes |
| --- | --- |
| Five & Dime, Paper & Ink Loft, Trailhead Outfitters | Plank floors, fitted shelves and cabinetry, textiles, display hooks, books and working-area lamps. |
| Motor Works, Gallery 02 | Fitted tools, lift runners and a rounded display car. Terrazzo, rail lighting, framed prints and upholstered gallery benches. |
| Ozark Coffee, Hwy 71 Diner, Ozark Hotel Game Room | Mosaic floors, espresso and counter fittings, padded seating, and billiard tables with open stands, rails, pockets and round balls. |
| Stride House | Rubber flooring, console faces and storage for fitness equipment. |
| Square Patrol Desk, Crystal Bridges Lobby, Bentonville Police | Waiting furniture, map racks and fitted counters. Timber, glazing and a floor inlay distinguish the lobby. |
| Bentonville Community Center, Tiger Gym, Wolverine Gym | Higher ceilings, readable swim lanes, court markings, taller scoreboards, bleacher fittings and study furniture. |
| Bentonville Public Library, Scott Family Amazeum, Thaden Field Terminal | Library reading furniture and shelf fittings, exhibit detailing around the water table and tinkering lab, and finished seating and window surrounds in the Hangar Cafe. |

At street level, the existing facade and storefront atlases gain brick courses, glass reflections,
roof seams and visible shop stock. The shop and civic entrances gain framed thresholds. A covered
connector ties the Crystal Bridges Lobby access point to the museum shell. Layered clouds show above
the horizon at dusk, and an asphalt shader adds a shallow-angle sheen to wet roads on the Low tier.
Nearby pedestrians and leads gain rounded jawlines, hair layers, blinks and restrained expressions,
with a smaller geometry allowance on the software tier. Gameplay and story outcomes use their existing rules.

## Matched scenes

Compare local production previews. Use `2482a9a`, the combined Phase 5 and landmarks merge, for the
baseline. Start that preview and the Phase 6 preview before sampling. The default `REALISM_SCOPE=all`
covers all scenes. The `stack` and `landmarks` scopes let reviewers compare either set separately.
Run one browser at a time.

```sh
VERIFY_URL=http://127.0.0.1:4183 VERIFY_RENDERER=swiftshader \
  REALISM_LABEL=before REALISM_REVISION=2482a9a REALISM_FRAMES=36 \
  node tools/verify-realism.mjs

VERIFY_URL=http://127.0.0.1:4182 VERIFY_RENDERER=swiftshader \
  REALISM_LABEL=after REALISM_REVISION=$(git rev-parse --short HEAD) REALISM_FRAMES=36 \
  REALISM_BASELINE=artifacts/realism-before/realism-metrics.json \
  node tools/verify-realism.mjs
```

The harness uses Chromium with SwiftShader, a 1280 × 720 viewport at 1× device scale, fixed 40% internal
resolution (512 × 288), the Performance preset and shadows off. It checks the matched time, camera,
weather, avatar/vehicle positions, render settings and room identity, then captures PNGs and JSON.
The staged chase starts from a fixed pursuit with nearby traffic. The normal movement loop continues
during each sample. Timings are intervals between browser animation callbacks and include CPU work
and software rendering. Use `npm run verify:gpu` for the separate standard stress probe.

All 26 scene comparisons passed. Both builds entered and exited all 18 rooms via **F**, checked the
return coordinates and reported zero browser errors, external requests or WebSocket connections.
Measurements are from the merged `main` baseline `2482a9a` and Phase 6 renderer `9a5152a`, with
36 intervals per scene. The columns show baseline → candidate.

| Scene | Draw calls | Median triangles | Mean ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Quiet Square | 49 → 49 | 26,578 → 26,738 | 42.59 → 44.91 | 66.70 → 83.30 |
| Square shopfronts | 53 → 53 | 27,134 → 27,294 | 46.30 → 43.52 | 66.70 → 66.70 |
| Square at dusk | 56 → 56 | 29,230 → 29,490 | 46.29 → 46.29 | 66.70 → 66.70 |
| Crystal Bridges approach | 24 → 24 | 13,012 → 13,504 | 28.24 → 29.63 | 50.00 → 50.10 |
| Community Center approach | 17 → 18 | 2,974 → 3,384 | 21.76 → 23.15 | 33.40 → 33.40 |
| Five & Dime | 10 → 13 | 3,088 → 7,284 | 18.52 → 25.46 | 33.30 → 50.10 |
| Face close-up inside Five & Dime | 11 → 14 | 3,090 → 7,286 | 19.91 → 25.46 | 33.40 → 49.90 |
| Motor Works | 10 → 13 | 2,236 → 8,424 | 18.06 → 29.16 | 33.30 → 66.80 |
| Gallery 02 | 21 → 24 | 2,678 → 7,942 | 18.98 → 25.92 | 33.30 → 50.00 |
| Ozark Coffee | 10 → 13 | 2,164 → 6,684 | 19.44 → 23.15 | 33.30 → 33.40 |
| Stride House | 10 → 13 | 2,200 → 8,724 | 18.06 → 23.61 | 33.30 → 50.00 |
| Ozark Hotel Game Room | 10 → 14 | 2,056 → 8,868 | 17.59 → 23.15 | 33.20 → 50.00 |
| Paper & Ink Loft | 10 → 13 | 1,960 → 7,908 | 18.98 → 25.46 | 33.30 → 50.10 |
| Square Patrol Desk | 10 → 12 | 1,984 → 7,920 | 17.59 → 24.54 | 33.30 → 50.00 |
| Trailhead Outfitters | 10 → 12 | 1,984 → 6,624 | 17.59 → 24.53 | 33.30 → 50.00 |
| Hwy 71 Diner | 10 → 13 | 2,488 → 7,944 | 19.91 → 23.15 | 33.40 → 33.40 |
| Crystal Bridges Lobby | 10 → 14 | 2,080 → 8,544 | 20.83 → 25.46 | 33.40 → 49.90 |
| Bentonville Police | 10 → 14 | 2,092 → 7,032 | 18.06 → 25.00 | 33.30 → 50.00 |
| Bentonville Community Center | 10 → 14 | 2,572 → 9,060 | 19.44 → 26.39 | 33.40 → 50.10 |
| Tiger Gym | 10 → 13 | 2,764 → 7,380 | 18.98 → 25.46 | 33.30 → 50.00 |
| Wolverine Gym | 10 → 13 | 2,764 → 7,380 | 20.83 → 24.53 | 33.40 → 50.00 |
| Bentonville Public Library | 10 → 14 | 3,772 → 11,004 | 22.68 → 37.04 | 50.00 → 99.90 |
| Scott Family Amazeum | 10 → 14 | 2,392 → 8,208 | 20.37 → 24.54 | 33.40 → 50.00 |
| Thaden Field Terminal | 10 → 13 | 2,392 → 10,212 | 18.52 → 25.92 | 33.40 → 50.00 |
| Downtown rain | 54 → 54 | 27,104 → 27,224 | 46.29 → 46.76 | 66.80 → 83.40 |
| Staged rainy chase | 58 → 58 first, 56 → 53 median | 32,414 → 31,838 | 48.60 → 47.22 | 66.70 → 83.30 |

Interior render cost rose by two to four draw calls. In this run, interior means moved from
17.59–22.68 ms to 23.15–37.04 ms. The Public Library had the largest measured mean increase,
from 22.68 to 37.04 ms. The quiet Square and the opening of the staged rain chase held at 49 and
58 calls. The Community Center facade activates one additional draw in its own approach view.
Moving traffic affects pursuit geometry, so the chase median is shown separately from the opening
budget. These are fixed-configuration SwiftShader measurements. Hardware frame times remain pending.

The production build's main JS chunk is 607.63 kB minified, up from 599.82 kB on the merged base.
The separate interior art chunk is 26.64 kB. Vite reports a size warning for the main chunk and
the existing Rapier chunk.

## Scorecard

The original regional review used 9/10 for nine categories and left kid-friendly safety pending the
listening check. The ratings here describe the current local build and track the outstanding human
and hardware checks. [Regional review](https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA-/pull/1)

| Category | Rating / 10 | Evidence and limits |
| --- | ---: | --- |
| Kinematics | 9.0 | Fixed-step motion, interpolated poses, suspension and camera follow. Suspension, collision and route fixtures cover the main movement regimes. |
| Walking | 9.0 | Sprint, walking, sneaking, local collision and controls pass gameplay checks. Close-up poses and new furnishings preserve scripted passages and lead transfers. |
| Vehicles | 9.0 | Per-wheel suspension, separate bicycle controls and vehicle recovery. Fleet, racing, suspension and the actual remote cosmetic relay pass locally. |
| Radio | 9.0 provisional | 107 automated checks cover tuning, mute, station changes, metadata and credited media. Rahul or a parent still needs to hear all 12 recordings. |
| Visual beauty and realism | 8.8 | Every room has bespoke details, readable materials, fixtures and sightlines. Exterior and face comparisons capture more depth and shape. Characters and low-tier scenery retain visible low-poly geometry and fall short of the photoreal target. |
| Bentonville fidelity | 9.0 | The Square, museum approach and three campuses retain recognizable features and tested bearings. Regional travel distances and parts of the street plan are adapted for play. |
| Performance | 9.0 provisional | Local draw-call budgets pass, with recorded costs for richer interior geometry and separate measurements for the rain pursuit. Hardware frame time still needs verification. |
| Stability | 9.0 | Local gameplay, save migration, repeated browser scenarios, reconnect, moderation and lobby-capacity tests pass. Live hosting is pending. |
| Feature completeness | 9.0 for phases 2–6 | Backend through visual work are in the review stack. Public-scale verification depends on parent-owned hosting. Shared ambient traffic and collisions, and optional split-screen, remain outside the delivered stack. |
| Kid-friendly safety | 9.0 provisional | Reviewed copy, art, moderated lobbies, campus restrictions and the owner-approved non-injuring tackle. The radio listening check remains open. |

The local review leaves visual realism below 9/10. The radio, safety and performance ratings are
provisional until their human and hardware checks finish. The original 92-item handoff also records
an Amazeum lamp-post issue in the independent landmarks work. This pass covers its entrance and room
fixtures. The lamp remains an item for Rahul’s review.
