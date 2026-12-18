# Replica realism pass 33

Pass 33 continues Pass 32 (draft PR, `1c7f5b4`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft. Runtime build `index-Cpu4YYIt` (assets identical to `public/replica`, see `evidence/pass33/public-vs-dist.sha`).

The Pass 32 clear-weather capture harness is unchanged: all 38 captures (12 cameras + 7 repeats, Main and Pass 33) have `rainSegments === 0` (`evidence/pass33/capture`).

## What changed

- **Residential roofs** (`replicaResidentialFronts.ts`): the `blockStyles` and `roofings` shingle palettes are back to vivid mixed hues (slate blue, brown, sage, tan, charcoal, brick red) on near houses, with ridge/gable shading from the existing runtime roof builder.
- **Brick strip** (`tools/p33-brick-strip.mjs`, colour data only): warm red brick restored on the midground right-center commercial/townhouse rows and apartment rows; the Pass 32 slate big-box roof and dark stalls are kept.
- **Crystal** (`replicaCrystalGrounds.ts`, `replicaWaterOptics.ts`): deeper pond reflection and fresnel, darker banks, crisper gravel shoreline.
- **XNA** (`replicaAirfields.ts`, `replicaAerialLandCover.ts`): runway rubber skid patches (cache key `replica-xna-finish-v7`) and denser, larger hedgerow trees.
- **Ground contact and roofs** (`replicaBuildingArt.ts`, `replicaRoofArt.ts`): ground-contact AO line at building feet; stronger roof weld/seam contrast.
- **Auto Low tile** (`tools/p33-lowtile-wheels.mjs`): the last third of each tyre-rubber component is dropped from `tiles/0_-1.glb` (stationary 72,697 → 69,961 triangles). Parked-car proxies stay addressable because `parked-actors.json` face indices are renumbered (an unrenumbered first attempt made the storefront cars render as blocky proxies and was fixed). Manifest pins updated.

No per-frame JavaScript, no new draws, no Auto Low shader change.

## Scores

Two independent blind reviewers (private mappings, hash-verified images). Full tables: `gallery/realism-pass-33/README.md`, `gallery/realism-pass-33/staged/README.md`, raw sheets in `evidence/pass33/`.

| View | Main | Pass 33 | |
| --- | --- | --- | --- |
| aerial-crystal | 50.5 | 53 | above |
| aerial-eighth | 56.5 | 53.5 | **below (−3)** |
| aerial-neighborhood | 55 | 55 | tie |
| aerial-square | 59 | 57 | **below (−2)** |
| aerial-xna | 53.5 | 54 | above |
| street-crystal | 58.5 | 60 | above |
| street-eighth | 60 | 60 | tie |
| street-museum | 60 | 62 | above |
| street-neighborhood | 63.5 | 63.5 | tie |
| street-residential-driveway | 58.5 | 59 | above |
| street-square | 60 | 61 | above |
| street-storefront-row | 61.5 | 61.5 | tie |

Overall, twelve cameras: **58.04 → 58.29**. Seven repeats: **60.93 → 61.21**; six of seven at or above Main, `museum` 62 → 61.5.
`aerial-neighborhood` (the Priority 1 target) is back to a tie (55 → 55; reviewer 1 54 → 57, reviewer 2 56 → 53). An earlier panel with the pre-renumbering build is kept as `intermediate-panel1-*` and was invalidated by the blocky parked-car bug.

## Gate

1. All 12 cameras and 7 repeats at or above Main: **FAIL** (aerial-eighth −3, aerial-square −2, museum repeat −0.5; overall is marginally better).
2. Auto Low mean and p95 no worse than Main in both orders: **FAIL** as measured (see [performance](REPLICA-REALISM-PASS-33-PERFORMANCE.md); the same-build control also misses in 2 of 6 cells).
3. Longest-frame tail not worse: **FAIL** as measured.
4. Tests and theft: **PASS** (below).

## Checks

- `tsc --noEmit` and the server typecheck exit 0; `VERCEL=1` build succeeds (`index-Cpu4YYIt`); `public/replica` (1,197 files) is byte-identical to `dist/replica`.
- Unit and integration: 1,336 tests, 1,335 pass, 1 skipped, 0 fail. `npm run test:online`: 156 of 156. Package verifier pass.
- Vehicle theft: three consecutive 35/35 runs (`evidence/pass33/verifier-logs/theft-final-1..3.log`). Sweep (`verifier-logs/summary.tsv`): parity A/B/S, baked-artwork preset switching, spawn, Detour opening and solo, default, interiors, parked-input, water, street-input, realism-play, replica-online, lobby UI, ambient, co-op all exit 0.

## Remaining gaps and next ideas

Overall realism is about 58, not 75-80. The aerials are limited by what reviewers repeat in every pass: dense blobby canopy, flat lawns and low roof/facade variety at distance; Pass 33's shader-level touches (reflection, AO, seams, skid marks) were too subtle to move blind scores by more than ±2-3. `aerial-eighth` and `aerial-square` lost points to reviewer noise or to the hedge/AO/seam changes; I would bisect them by reverting individual changes and recapturing those two cameras. Next steps I would try: real stall, curb and lot-stripe geometry on commercial lots in the baked tiles, species-varied canopy with gaps and lawn texture, and facade/roof variety in far tiles. For perf: end-of-walk tail depends on traffic and actors, so trim the actors or end-position geometry, and rerun on a quiet machine.

Gallery: `gallery/realism-pass-33`. Evidence: `docs/evidence/pass33`.
