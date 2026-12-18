# Replica realism pass 28

Pass 28 continues Pass 27 (draft PR #58, `9cea5c2`). Main remains `76286da`. The brief asked for the two aerials below Main (Crystal Bridges and Neighborhood) to be fixed, about 10–15k triangles of baked detail, an explanation of the 51-draw driving quirk, strict Auto Low parity and a fair aerial occupancy rule. Everything shipped is instance maths inside existing shaders, baked GLB colour and material data, and capture tooling. No draw call, runtime object, texture, stream or per-frame JavaScript was added to the game.

## What changed

**Rounder, broader woodland (`src/world/replicaNaturalFoliage.ts`).** The Crystal Bridges aerial read as a carpet of tall, narrow, spiky trees because the middle (crossed cards) and distant (billboard) pools are drawn from the same square billboard for every tree. In the shaders of those two pools (`compactCrown = kind !== 'detail'`) each crown is now widened toward a rounded Ozark deciduous silhouette (width grows to about 0.42–0.56 of the height, height about 8% lower), and a low-frequency noise from the instance position (`groveKeep`) thins trees inside irregular groves beyond 90–190 m from the camera so the forest forms clusters with clearings instead of an even carpet. A per-crown shade (darker low, lighter high, slightly cool) gives the clumps depth; the shade floor was raised from 0.60 to 0.76 after the first blind panel called the crowns too dark. All of this is derived from instance positions inside the existing vertex and fragment shaders; no attribute, upload or draw was added.

**Parcel lot paint (`tools/p28-parcel-recolor.mjs`).** The Pass 26/27 recolour darkened the bright stall lines in commercial lots (a `warmPale` branch treated them as pads), which is why the dark lot with crisp paint and parked-car density from Main was lost in the Neighborhood aerial. The new tool starts again from the Pass 25 parcel bytes (`git checkout abfb22c -- public/replica/v1/parcels`), finds connected bright triangles by merged position, keeps components smaller than 12 × 12 m as paint, and darkens only the asphalt around them. Lawn, mow-stripe and scraped-yard colour from Pass 27 is kept, so the lower-right yard stays clean.

**Brick restore (`tools/p28-brick-restore.mjs`).** Fourteen architecture tiles carry building groups that were brick in Main but became cream stone. For groups whose footprint sits inside a Main brick group (under 110 m), Milled stone and Weathered siding triangles are moved to a sibling primitive using the tile's existing Fired masonry material and retinted toward the Main mean. The tile already owned that material, so there is no new draw. The result is partial: large box stores and long apartment strips remain beige or grey in the Neighborhood aerial.

**Rooftop mechanicals (`tools/p28-roof-mechanicals.mjs`).** Small boxes (units, vents) were baked onto large flat roofs in the architecture tiles, capped per tile (160 default, 40 in tile 0_-1). They add triangles to the Ultra captures (for example the Square street camera renders 648,266 triangles on Main and 702,243 on Pass 28, which also includes the tree changes) but **no** Auto Low triangles: Auto Low stationary is 67,899 in all 40 gate runs, identical to Pass 27. They are barely visible from the aerial cameras, and I did not isolate how many of the added triangles are mechanicals versus other changes.

**Aerial occupancy rule (`tools/capture-replica-realism.mjs`).** Every aerial camera except `aerial-xna` (airport) waits until at least four non-aircraft vehicles are within 320 m of the aim point (40 samples, 700 ms apart) before capturing, identically on both builds. `cameras.json` records `aerialAttempts` and `aerialCars`. The Crystal Bridges aerial has no road traffic within 320 m of its aim: both builds ran all 40 attempts with 0 vehicles and captured anyway (the rule was applied identically; the camera simply has no cars to show). Street cameras keep the Pass 27 seeded clear-lane rule.

## The 51-draw driving quirk

Passes 26 and 27 saw 51 instead of 49 draws in two of 40 driving runs. With per-frame draw logging (`REPLICA_BENCH_DRAWLOG=1` in `tools/bench-replica.mjs`: draws, triangles, nearby vehicles, resident tiles and per-program draws) I found the draw count at the end of the 70 m route depends on the z position the car has reached (frustum culling of a few ground-batch entries); the same position dependence appears in Main. It is not tied to the candidate's content. In this pass's 40 gate pairs the candidate drew 49 in 40 of 40 driving runs, and Main drew 49 in 39 and 51 in one. I did not add a mitigation: the cause is shared with Main, and any change in the culling would be per-frame work. Logs are in `docs/evidence/pass28` and the work area's `artifacts/p28draw`.

## What was not delivered

- Lot wheel stops, lot-edge islands and hedges, and mow-stripe subdivision: not done.
- Brick contrast in the Neighborhood aerial is only partly restored (see above); the reviewers scored that view below Main.
- No change was made for the 51-draw quirk beyond the diagnosis.

## Scores

Two independent sonnet/medium subagent reviewers scored every blind A/B pair; mappings were hidden and the blind images were hash-verified against the gallery files afterwards (76 of 76 matched). A first panel (round 1, before the shade floor was raised) and this final panel use the same Main images; only the Pass 28 aerial images changed. Round 1 is kept in `docs/evidence/pass28/round1-*`: 5 of 12 views and 1 of 7 repeats were below Main there; overall 58.79 → 59.88 and repeats 61.5 → 62.57.

**Twelve cameras (final panel).**

| View | Main (r1 / r2) | Pass 28 (r1 / r2) | Mean Main → Pass 28 | |
| --- | --- | --- | --- | --- |
| aerial-crystal | 56 / 53 | 61 / 56 | 54.5 → 58.5 | at or above |
| aerial-eighth | 61 / 59 | 55 / 61 | 60 → 58 | **below** |
| aerial-neighborhood | 61 / 61 | 57 / 60 | 61 → 58.5 | **below** |
| aerial-square | 59 / 58 | 65 / 63 | 58.5 → 64 | at or above |
| aerial-xna | 57 / 58 | 63 / 59 | 57.5 → 61 | at or above |
| street-crystal | 63 / 59 | 65 / 62 | 61 → 63.5 | at or above |
| street-eighth | 60 / 62 | 62 / 64 | 61 → 63 | at or above |
| street-museum | 66 / 65 | 70 / 68 | 65.5 → 69 | at or above |
| street-neighborhood | 69 / 69 | 67 / 69 | 69 → 68 | **below** |
| street-residential-driveway | 65 / 65 | 69 / 67 | 65 → 68 | at or above |
| street-square | 64 / 67 | 65 / 69 | 65.5 → 67 | at or above |
| street-storefront-row | 67 / 69 | 66 / 68 | 68 → 67 | **below** |

Overall: **62.21 → 63.79** (reviewer 1 62.33 → 63.75, reviewer 2 62.08 → 63.83).

**Seven fixed-resident repeats.**

| View | Main (r1 / r2) | Pass 28 (r1 / r2) | Mean Main → Pass 28 | |
| --- | --- | --- | --- | --- |
| crystal | 62 / 59 | 64 / 62 | 60.5 → 63 | at or above |
| driveway | 66 / 65 | 69 / 67 | 65.5 → 68 | at or above |
| eighth | 61 / 62 | 63 / 64 | 61.5 → 63.5 | at or above |
| museum | 70 / 66 | 70 / 67 | 68 → 68.5 | at or above |
| neighborhood | 69 / 70 | 67 / 69 | 69.5 → 68 | **below** |
| square | 66 / 68 | 66 / 67 | 67 → 66.5 | **below** |
| storefront-row | 67 / 67 | 67 / 68 | 67 → 67.5 | at or above |

Overall: **65.57 → 66.43** (reviewer 1 65.86 → 66.57, reviewer 2 65.29 → 66.29).

The reviewers' absolute scores drift by several points between panels on identical Main images (Main overall was 58.8 in round 1 and 62.2 in the final panel), so differences of 1–3 points on one view are inside reviewer noise. Gallery: [gallery/realism-pass-28](../gallery/realism-pass-28/README.md).

## Performance

See [the performance document](REPLICA-REALISM-PASS-28-PERFORMANCE.md).

## Remaining gaps toward 80

The scene sits in the low 60s on this panel's scale, not 80. The Neighborhood aerial still loses brick contrast and box-store colour to Main; restoring it needs a per-building material pass over the tiles (not a single tool). Ground texture at flight height, lot-level props (wheel stops, islands, hedges), building facade detail and per-pixel shading remain the biggest deltas, and most need either Auto Low shader work or new geometry budget that the strict parity rule forbids.

## Verification

Candidate: runtime commit `b4c3cfc`, Vercel-style build (`VERCEL=1 vite build`, bundle `index-CzrVM60W`), served by `vite preview` on SwiftShader. Main `76286da` from its own `dist` (bundle `index-nftjCMFo`). `tsc --noEmit` and `npm run server:typecheck` are clean. `node --test tools/*.test.mjs`: 1,332 pass, 0 fail, 1 skipped (before adding `tools/replica-pass28.test.mjs`, 3 tests, all passing).

| Browser verification | Result |
| --- | --- |
| `npm run test:online`, package verifier | pass |
| Replica parity stages A, B, S | 17, 48 and 8 checks passed |
| Vehicle theft and aircraft | 35 of 35 in 5 of 7 runs on the candidate; the other 2 runs failed a frame-capture assertion (`No real opening or ejection frame was captured` in the sweep, `No real window-break frame was captured` in rerun 1) on timing; Main passed 3 of 3 runs. These are rate-dependent capture asserts, so a candidate-only effect on frame time cannot be ruled out. |
| High → Low → High baked-artwork preset switching | 6 checks passed |
| Spawn, respawn, save reload and invite join | 57 checks, 30 cases passed |
| Detour opening, solo, co-op | 15, 17 and 10 checks passed |
| Replica ambient, online, lobby UI | 15, 8 and 6 checks passed |
| Default map, interiors, parked input, water, street input, realism play | all pass |

## Gate

1. All 12 cameras and 7 repeats at or above Main and overall better: **FAIL**. Overall is better (std 62.21 → 63.79, repeats 65.57 → 66.43) but 4 cameras (8th Street aerial, Neighborhood aerial, Neighborhood street, Storefront row) and 2 repeats (Neighborhood, Square) are below Main.
2. Mean and p95 no worse than Main in both orders for stationary, walk and drive: **FAIL as strictly measured** (see the performance document; the same-build control misses too).
3. Longest-frame tail no worse in both orders: **FAIL as strictly measured**.
4. Theft features and content rules: **PASS with a caveat** (theft passed 5 of 7 candidate runs, every other verifier green; no new images, text, people or story content; Teen rating unchanged).

Because gates 1–3 are not all met, the pull request is a draft.
