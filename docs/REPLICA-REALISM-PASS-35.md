# Replica realism pass 35

Pass 35 continues Pass 34 (draft PR #65, `ff61acc`). Main remains `76286da` (`index-nftjCMFo`). **This pass did not meet the merge gate** (see Gate) and is a draft. Runtime build `index-CN0cEiwI` (`public/replica` and `dist/replica` identical, 1197 files; `docs/evidence/pass35/public-vs-dist.sha`).

All 38 captures (12 cameras + 7 repeats, Main and Pass 35) are clear with `rainSegments === 0` (`docs/evidence/pass35/capture/weather-per-capture.tsv`).

## What changed (commit `e17b791`)

Zero new draws, zero new geometry, zero per-frame JavaScript: every change is texture bake, shader constant or light constant.

- **A. Canopy** (`replicaTreeAtlas.ts`, `replicaNaturalFoliage.ts`): the compact (Auto Low) tree atlas uses muted forest/olive/deep-emerald palettes (less lime at the sunlit tip), three-lobed bough outlines, natural leaf gaps in broadleaf crowns and darker crown cores/undersides. Per-instance tint and the compact-crown shaders cut yellow and deepen the lower crown. The High/Ultra atlas is unchanged.
- **B. Turf** (`replicaGroundMaterials.ts`): multi-scale grass variation (broad lush/sun-bleached fields plus dry olive patches).
- **C. Light** (`weather.ts`): slightly lower sky fill on Auto Low (0.80 to 0.765) for more sun/sky contrast, and an aerial haze start about 15% nearer.

Not done: mow-stripe/mulch/driveway-apron work, canopy ground-shadow pools, new lot paint/wheel stops/crosswalk paint (Pass 34 lot paint is retained), street-level architecture (window glass, cornice, curb bevel, signage). These remain open.

## Scores

Two independent blind reviewers (separate randomized A/B orders, private mappings, SHA-256 of the mappings in `docs/evidence/pass35/blind-map-sha256.txt`). Tables: `gallery/realism-pass-35/README.md`, `gallery/realism-pass-35/staged/README.md`; raw sheets in `docs/evidence/pass35/`.

12 standard cameras: Main **63.12**, Pass 35 **64.25** (+1.13); 9/12 at or above Main.
7 matched repeats: Main **65.93**, Pass 35 **66.29** (+0.36); 4/7 at or above Main.

| View | Main | Pass 35 |
| --- | --- | --- |
| aerial-crystal | 60.5 | 58.5 (below) |
| aerial-eighth | 61.0 | 62.0 |
| aerial-neighborhood | 61.5 | 60.5 (below) |
| aerial-square | 60.0 | 64.0 |
| aerial-xna | 55.5 | 57.5 |
| street-crystal | 63.5 | 65.5 |
| street-eighth | 66.0 | 66.5 |
| street-museum | 65.0 | 69.5 |
| street-neighborhood | 68.0 | 68.5 |
| street-residential-driveway | 63.5 | 66.0 |
| street-square | 65.5 | 64.5 (below) |
| street-storefront-row | 67.5 | 68.0 |

Repeats below Main: museum (-1.0), neighborhood (-0.5), square (-1.0).

The overall level is about 64/100, far from the 70-80 target. The reviewers' absolute levels differ (reviewer 1 about 62, reviewer 2 about 66), so only the paired deltas are meaningful.

## Gate

- 12/12 standard >= Main: **missed** (9/12). 7/7 repeats >= Main: **missed** (4/7).
- Perf: see `docs/REPLICA-REALISM-PASS-35-PERFORMANCE.md`.
- Verifiers: see the same document and `docs/evidence/pass35/verifier-logs/`.

## Remaining gaps and next steps

1. The canopy change was too subtle in the aerial views the reviewers marked down (crystal, neighborhood): the upper-right crown mass still reads light yellow-green. Next: bake a darker, lower-saturation far-card variant and an explicit per-grove darkening in the vertex data.
2. `street-square` lost 1.0 and repeats at museum/square dipped: likely the global sky-fill cut. Next: scope the contrast change to aerial height only.
3. Street-level material depth (window glass, cornice, curb/sidewalk joints, awnings) and the lot/turf micro-detail listed above were not attempted.
