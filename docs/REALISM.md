# Realism and interior pass

Phase 6 builds on `online-customization` and includes the independent landmark additions that
reached `main` in `bf3157f`. The art uses the game's procedural 3D style, with more rounded shapes,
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

Compare local production previews. Use `8f366ff` as the Phase 5 baseline for the original 23 scenes,
`bf3157f` as the baseline for the three landmark rooms, and the Phase 6 candidate from this branch.
Start the previews before sampling. The default `REALISM_SCOPE=all` runs all 26 candidate scenes in a
standalone pass. These matched commands run one browser at a time.

```sh
VERIFY_URL=http://127.0.0.1:4177 VERIFY_RENDERER=swiftshader \
  REALISM_SCOPE=stack REALISM_LABEL=before REALISM_REVISION=8f366ff REALISM_FRAMES=36 \
  node tools/verify-realism.mjs

VERIFY_URL=http://127.0.0.1:4182 VERIFY_RENDERER=swiftshader \
  REALISM_SCOPE=stack REALISM_LABEL=after REALISM_REVISION=$(git rev-parse --short HEAD) REALISM_FRAMES=36 \
  REALISM_BASELINE=artifacts/realism-before/realism-metrics.json \
  node tools/verify-realism.mjs

VERIFY_URL=http://127.0.0.1:4181 VERIFY_RENDERER=swiftshader \
  REALISM_SCOPE=landmarks REALISM_LABEL=landmark-base REALISM_REVISION=bf3157f REALISM_FRAMES=36 \
  node tools/verify-realism.mjs

VERIFY_URL=http://127.0.0.1:4182 VERIFY_RENDERER=swiftshader \
  REALISM_SCOPE=landmarks REALISM_LABEL=landmark-after REALISM_REVISION=$(git rev-parse --short HEAD) REALISM_FRAMES=36 \
  REALISM_BASELINE=artifacts/realism-landmark-base/realism-metrics.json \
  node tools/verify-realism.mjs
```

The harness uses Chromium with SwiftShader, a 1280 × 720 viewport at 1× device scale, fixed 40% internal
resolution (512 × 288), the Performance preset and shadows off. It checks the matched time, camera,
weather, avatar/vehicle positions, render settings and room identity, then captures PNGs and JSON.
The staged chase starts from a fixed pursuit with nearby traffic. The normal movement loop continues
during each sample. Timings are intervals between browser animation callbacks and include CPU work
and software rendering. Use `npm run verify:gpu` for the separate standard stress probe.

All 23 comparisons passed. The test entered and exited all 15 rooms via **F**, checked the return
coordinates and reported zero browser errors, external requests or WebSocket connections.
Measurements are from the Phase 5 baseline `8f366ff` and Phase 6 renderer `1f56448`, with 36
intervals sampled per scene. The columns show phase 5 → phase 6.

| Scene | Draw calls | Median triangles | Mean ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Quiet Square | 49 → 49 | 26,578 → 26,738 | 42.13 → 41.67 | 50.10 → 66.70 |
| Square shopfronts | 53 → 53 | 27,134 → 27,294 | 49.53 → 41.20 | 100.00 → 66.70 |
| Square at dusk | 56 → 56 | 29,230 → 29,490 | 45.83 → 50.46 | 66.70 → 66.70 |
| Crystal Bridges approach | 24 → 24 | 13,012 → 13,504 | 31.94 → 29.17 | 50.10 → 50.10 |
| Community Center approach | 17 → 18 | 2,974 → 3,384 | 26.85 → 22.69 | 50.00 → 50.00 |
| Five & Dime | 10 → 13 | 3,088 → 7,284 | 19.44 → 26.39 | 33.40 → 50.00 |
| Face close-up inside Five & Dime | 11 → 14 | 3,090 → 7,286 | 25.00 → 25.92 | 50.00 → 50.00 |
| Motor Works | 10 → 13 | 2,236 → 8,424 | 18.06 → 25.93 | 33.30 → 50.00 |
| Gallery 02 | 21 → 24 | 2,678 → 7,942 | 18.98 → 27.31 | 33.40 → 50.00 |
| Ozark Coffee | 10 → 13 | 2,164 → 6,684 | 19.44 → 27.31 | 33.30 → 50.00 |
| Stride House | 10 → 13 | 2,200 → 8,724 | 19.91 → 24.54 | 33.40 → 50.00 |
| Ozark Hotel Game Room | 10 → 14 | 2,056 → 8,868 | 19.44 → 27.31 | 33.40 → 50.00 |
| Paper & Ink Loft | 10 → 13 | 1,960 → 7,908 | 18.52 → 26.85 | 33.30 → 50.10 |
| Square Patrol Desk | 10 → 12 | 1,984 → 7,920 | 18.52 → 27.78 | 33.40 → 50.10 |
| Trailhead Outfitters | 10 → 12 | 1,984 → 6,624 | 18.52 → 25.92 | 33.40 → 49.90 |
| Hwy 71 Diner | 10 → 13 | 2,488 → 7,944 | 22.69 → 23.61 | 33.40 → 50.00 |
| Crystal Bridges Lobby | 10 → 14 | 2,080 → 8,544 | 25.46 → 26.39 | 50.00 → 50.00 |
| Bentonville Police | 10 → 14 | 2,092 → 7,032 | 17.59 → 24.07 | 33.30 → 49.90 |
| Bentonville Community Center | 10 → 14 | 2,572 → 9,060 | 20.37 → 24.54 | 50.00 → 50.00 |
| Tiger Gym | 10 → 13 | 2,764 → 7,380 | 24.54 → 25.93 | 49.90 → 50.00 |
| Wolverine Gym | 10 → 13 | 2,764 → 7,380 | 20.83 → 26.39 | 50.00 → 50.00 |
| Downtown rain | 54 → 54 | 27,104 → 27,264 | 44.90 → 44.44 | 83.40 → 100.00 |
| Staged rainy chase | 58 → 58 first, 55 → 55 median | 32,304 → 31,894 | 52.31 → 46.76 | 83.30 → 66.70 |

Interior render cost rose by two to four draw calls. In this run, interior means rose from
17.59–25.46 ms to 23.61–27.78 ms. The quiet Square and the opening of the staged rain chase
stayed within 49 and 58 calls. The Community Center facade activates one more visible draw in
its own approach view. Moving traffic changes sampled geometry over the chase, so compare its
median separately from the first-frame budget. Software p95 varied across repeated runs. These
measurements represent the fixed SwiftShader configuration, with a hardware run still pending.

## Scorecard

The original regional review used 9/10 for nine categories and left kid-friendly safety pending the
listening check. The ratings here describe the current local build and distinguish what still needs a
person or live hardware. [Regional review](https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA-/pull/1)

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
provisional until their human and hardware checks finish. The original 92-item handoff also lists an
Amazeum lamp-post issue on protected PR #3. It still belongs to that independent review.
