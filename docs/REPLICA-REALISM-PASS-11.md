# Replica realism pass 11

Main at `77d5497` is the comparison baseline. The public game uses the verified Bentonville replica by default, and `?map=original` selects the original city. [Archive and credits](REPLICA-DATA-SOURCES.md) · [Replica parity](REPLICA-PARITY.md)

## World detail

- Planar surveyed façades receive fitted, spatially batched architectural skins at rich settings. Recessed bays, jambs, spandrels, coping, and building-specific finishes add depth and distinguish building types. Home fronts also gain masonry relief, deeper sills and fitted downspouts. The original survey and gameplay collision mesh still determine footprints and access.
- Native oaks, maples, dogwoods, cedars and pines use separate crown and branch forms. The mid-distance batches depict fuller, irregular crowns, and the near scene adds low ferns and shrubs at surveyed tree bases.
- Café terraces, produce stalls, cycle shelters, planter groups and garden screens fill surveyed walks and frontages. Parking placement follows mapped aisles. Rich settings display detailed car bodies farther into the street and use view-dependent cabin shading. Additional visitors follow checked dry sidewalk routes in ordinary clothes.
- Lane wear follows actual road geometry. Asphalt has distinct trafficked and weathered bands, sidewalks have joints at slab scale, and existing photographic aggregate, concrete and grass have stronger relief. Flight views gain aerial striping, runway and taxiway marks, terminal glazing and a continuous XNA landscape.
- The second round extends recessed glazing and fitted trim to the pale surveyed Square buildings, dresses shop displays behind the existing glass, and breaks up repetitive museum pond reflections. It keeps the original façade footprints and archive entrances.
- Auto Low packs compatible flat street surfaces while preserving the source geometry referenced by parking edits, per-source visibility, and the open camera framing. [Frame-time report](REPLICA-REALISM-PASS-11-PERFORMANCE.md)

## Capture setup

The 12 standard cameras use Ultra at a 1280 × 720 viewport with an internal resolution of 896 × 503 on Chromium SwiftShader. The baseline fresh captures use a production bundle built from the same runtime, public assets, entry point and build configuration as `77d5497`. The after captures use the frozen art at `645414d`. Later runtime changes preserve the captured Ultra art and tested ground heights. All pairs hold camera position, aim, hour and settled tile coverage constant. [Gallery](../gallery/realism-pass-11/)

```sh
VERCEL=1 npm run build
npm run preview
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  GALLERY_REQUIRE_ORTHO_DETAIL=1 OUTPUT_DIR=gallery/realism-pass-11 \
  REPLICA_URL=http://127.0.0.1:4173 node tools/capture-replica-realism.mjs
```

For the baseline, use the Main build URL with `GALLERY_PASS=before` and `BASELINE_URL`. Use an exclusive Chromium session for frame-time comparisons. [Browser verification setup](BROWSER-VERIFIERS.md)

## Blind review

An independent reviewer assigned up to 20 points each for architectural geometry, materials, landscape, lighting, and street occupancy. Each fixed camera separately randomized the build labels. The benchmark is the look of a modern realistic open-world game.

The first iteration averaged 61.4/100 against 59.6/100 on nine matched pairs. Its regular sky streaks lowered the Square and Crystal Bridges street scores. The XNA fragment shader hit a reserved identifier, which stopped the first capture run before the last three views. The second iteration removed the streaks, fixed the shader, and expanded fitted architecture and water detail before the complete recapture.

| Fixed camera | Main | Pass 11 | Review notes |
| --- | ---: | ---: | --- |
| Square street | 58 | 61 | Layered merchandise, larger framed openings and full trees. Broad pavement and sparse foot traffic remain. |
| 8th Street | 58 | 64 | Articulated flowers and a mid-distance walker. The repeating paving and simple shopfronts remain visible. |
| Crystal Bridges street | 60 | 62 | Fuller crowns and a more continuous façade reflection. Foreground rocks and planting still look simplified. |
| Museum | 61 | 63 | More planted depth and a bench. Nearby leaves still obscure the façade. |
| Neighborhood street | 62 | 65 | Fuller trees, a utility pole and more pedestrian activity. The asphalt grain remains coarse. |
| Square aerial | 62 | 67 | Distinct façade bays, roof features, and dense street trees. Large surveyed blocks remain regular. |
| 8th Street aerial | 54 | 60 | Populated parking and more varied façades and canopies. Large vacant parcels dominate parts of the frame. |
| Crystal Bridges aerial | 64 | 67 | Denser woodland and more distinct trails around the recognizable museum. Outer parcels remain comparatively empty. |
| Neighborhood aerial | 57 | 61 | More convincing tree groupings and neutral pavement. Distant housing and lot detail still repeat. |
| XNA aerial | 61 | 66 | Runway and apron markings, clearer terminal roofs and a less abrupt horizon. Farm and airport boundaries still lack detail. |
| Storefront row | 59 | 62 | Layered displays and a recognizable pedestrian. Glazing and building modules still repeat. |
| Residential driveway | 62 | 64 | The canopy and its shadow give the porch and lawn more depth. Foreground plants still show faceted shapes. |
| **Overall** | **59.8** | **63.5** | **All 12 increased. The goal is 80.** |

The highest views scored 67. The survey shells still dominate the skyline and long streets because fitted detail covers eligible surfaces and selected frontage runs. Broad lawns and parcels still have limited subdivision and activity. Near tree cards can look oversized, and the silhouettes and movement of the existing character and car library still look stylized. The next step is to export complete building volumes per typology, with varied roofs and parcel surfaces baked into each tile's LODs. Native-tree atlases and more authored vehicle and pedestrian silhouettes would address close-up quality. Another expansion of runtime overlays would add geometry without replacing the surveyed forms that still dominate these views. [All matched images](../gallery/realism-pass-11/) · [Scores by category](../gallery/realism-pass-11/scores.tsv)

## Build and verification

| Check | Result |
| --- | --- |
| Production-style build and client/server typechecks | Passed with `VERCEL=1` |
| Node suite | 1,182 passed across the aggregate, isolated scenery timing, and isolated ragdoll timing runs |
| `npm run test:online` | 148 passed |
| Package and static invariants | 155 tiles, 310 models, 632 collision groups, 19,367 entrances, 55 Detour anchors, 233 parked vehicles, and 9 jobs with 22 checkpoints verified |
| Replica spawn and camera sweep | 57 assertions across 30 cases, including station respawn, walking and driving starts, story and activities, saved vehicles, cold outdoor recovery, campaign opening, and real host and invite-guest cameras |
| Replica gameplay browser probes | World default and fallback, parked and street input, both school interiors and the pool, lake swimming and diving, district street play, and takeoff, flight and landing passed |
| Replica parity browser stages | A 17, B 48, S 8 passed |
| Detour opening and campaign | 15 presentation checks at the default replica address and 17 campaign checks using the original map's existing geometry fixtures. Replica-anchored missions are covered by the Node campaign, anchor, spawn and co-op checks. |
| Replica lobby and lobby UI | 8 lobby checks and 6 UI checks passed, covering invites, preset chat, room visibility, host removal, mute and report |
| Replica ambient replication | 15 passed in a real host and guest session |
| Replica co-op Detour | 10 passed, including both players' objectives and matching mission completion |
| `VERCEL=1 npm run verify:online` | 71 passed across offline and configured builds in an exclusive SwiftShader run |
| `npm run verify:online-server` | 53 passed on the local Worker, including the 20-lobby by 16-player fixture |
| `npm run verify:online-limits` | 23 passed. The exact health-response assertion now checks both protocol fields already public on Main, along with the existing status and aggregate counts. |
