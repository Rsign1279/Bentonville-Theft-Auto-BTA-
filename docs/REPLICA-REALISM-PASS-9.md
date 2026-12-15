# Replica realism pass 9 (and the replica as the live world)

Same 12 cameras as pass 8 (`gallery/realism-pass-9/{before,after}/cameras.json`), Ultra preset, Chromium SwiftShader 896x503 internal. **Before** = main `bba387a` (pass 8 merged, replica staged locally). **After** = this branch built with `VERCEL=1 npm run build` and served with `vite preview` (production-style, replica served from `dist/replica/v1`).

## Blind scores (fresh Sonnet 5.5 reviewer, shuffled and unlabeled, per-view 0-100)
Two blind rounds. Round 1 caught a regression (white masonry trim read cartoonish on houses; see the street-residential-driveway row) which was fixed, then the 12 cameras were recaptured and re-scored by another fresh reviewer.

| Camera | Before | After (round 2, final) | Delta | Round 1 delta (before fix) |
| --- | ---: | ---: | ---: | ---: |
| aerial-crystal | 56 | 56 | 0 | 0 |
| aerial-eighth | 55 | 57 | +2 | -2 |
| aerial-neighborhood | 56 | 58 | +2 | 0 |
| aerial-square | 57 | 59 | +2 | +2 |
| aerial-xna | 58 | 58 | 0 | 0 |
| street-crystal | 60 | 61 | +1 | 0 |
| street-eighth | 61 | 60 | -1 | +1 |
| street-museum | 60 | 59 | -1 | -3 |
| street-neighborhood | 62 | 60 | -2 | 0 |
| street-residential-driveway | 59 | 60 | +1 | -4 |
| street-square | 60 | 60 | 0 | -1 |
| street-storefront-row | 63 | 61 | -2 | -2 |
| **Mean** | **58.9** | **59.1** | **+0.2** | -0.75 |

(Scores are not comparable across rounds: each reviewer calibrates independently, and round 1 before-mean was 61.7. Within a round the same reviewer saw both builds. Reviewer noise is about +-2 per view.) **No camera reached 80; pass 9's art changes were roughly neutral to this reviewer.** Honest reading: aerials gained about +1 on average (roof hue families, more equipment, dormers, ridge caps, lawn mowing bands, paint-varied parked cars), street views are flat-to-slightly-down (the blind reviewer preferred fewer, calmer facade additions and noted the foreground car body).

## What changed
* **Roofs / aerial ground** (`replicaRoofArt`, `replicaRoofStructures`, `replicaResidentialRoofs`, `replicaGroundMaterials`): hue-family commercial roof finishes, denser rooftop equipment and vents (merged, no new draws), gabled dormers and pale ridge caps on houses, 9 shingle tones with stronger slope contrast, per-lot mowing bands and lush/dry tint on lawns (aerial only).
* **Facades / street fill** (`replicaFacadeBanding` new, `replicaFacadeJoinery`, `replicaStreetDressing`): instanced coping, plinth, belt courses and piers on tall commercial masonry walls (one draw per tile, High/Ultra only; restricted to walls >= 8 m, no siding, after the round-1 finding); denser Ultra street fill (lamps, planters, benches, bins). A latent infinite loop in banding on flipped v-charts hung page load; found by bisecting a hung candidate build and fixed with a regression test.
* **Cars / people** (`replicaParkedArtwork`, `entities/vehicle.ts`, `entities/playerGait.ts`): weighted 18-colour parked paint palette, contrast roofs/cladding, bumpers, third brake light, spoilers, pickup tailgate details, height jitter; 7 fleet paint colours for traffic; hero hood roll, jacket yoke, shoulder caps and trouser cuffs. Not done: new vehicle shell silhouettes, pedestrian shoulder/hands/hair (round-budget tests blocked a quick cap).
* **Canopies** (`replicaTreeAtlas`): root cause of pixelated canopies was the 128 px atlas cells; High/Ultra now bake 256 px cells (2048x1024) with antialiased leaf edges and anisotropy 4. Auto Low and the aerial landscape keep 128 px (the 2x bake cost 387 ms vs 132 ms and 4x upload on the first walk frames).
* **Perf**: [REPLICA-REALISM-PASS-9-PERFORMANCE.md](REPLICA-REALISM-PASS-9-PERFORMANCE.md): alternating-order walk and drive runs vs main; cause of the pass 8 walking regression explained and fixed.
* **Live world**: archive committed and served by the Vercel build ([REPLICA-HOSTING.md](REPLICA-HOSTING.md)), data credits ([REPLICA-DATA-SOURCES.md](REPLICA-DATA-SOURCES.md), credits screen, CREDITS.md), parity rerun on the production-style build ([REPLICA-PARITY.md](REPLICA-PARITY.md): 166 rows, 0 blocked, 72-check `verify-replica-parity-browser.mjs`, two-browser `verify-replica-ambient.mjs` and `verify-replica-coop.mjs`).

## What is left toward 80
* Street views are limited by low-poly vehicles (shells unchanged), pedestrians (no hands/neck/hair detail), canopy card silhouettes and flat ground materials; the blind reviewer repeatedly named sparse street life and toy-like cars.
* Aerials need real per-building roof geometry (mansard/shed forms were not built) and richer ground texture at 120 m; the xna and crystal aerials did not move.
* Hosting: the 287 MB archive is in git history permanently; Hobby transfer limits apply under heavy traffic.
* Police cars spawned by the `wanted(2)` debug hook hold position at 20-35 m until the player moves (same on the original map; not changed).
