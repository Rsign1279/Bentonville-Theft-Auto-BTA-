# Replica realism pass 36

Pass 36 continues Pass 35 (draft PR #66, `bb4051f`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft. Runtime build `index-DwssTDba` (`public/replica` and `dist/replica` identical, 1197 files; `docs/evidence/pass36/public-vs-dist.sha`).

All 38 captures (12 cameras + 7 repeats, Main and Pass 36) are clear with `rainSegments === 0` (`docs/evidence/pass36/capture/weather-per-capture.tsv`).

## What changed (commit `57137a9`)

Zero new draws, zero new geometry, zero per-frame JavaScript beyond one comparison already inside `prepareReplicaFrame`.

- **B. Sky fill** (`weather.ts`): the Auto Low hemisphere fill is back to 0.80 at street level. The 0.765 sun/sky contrast boost is applied only through the existing per-frame `aerialLoft` factor (0.80 on the ground, 0.765 at aerial height).
- **A. Groves** (`replicaNaturalFoliage.ts`): compact (Auto Low) crossed cards and far billboards get a per-grove darkening and cooler green shift computed in the vertex shader from the instance position (grove factor 0.62-0.80, yard trees 0.90), so mid/far crown masses lose the chartreuse look. High/Ultra tone variety paths are unchanged.
- **Turf** (`replicaGroundMaterials.ts`): canopy ground-shadow pools (turf darkened under leaf-shade pixels) and stronger parcel mow stripes.

## Not done (open gaps)

- Street-level architecture depth (recessed window glass, mullions, cornice/parapet contrast, curb bevel, sidewalk joints, awning/signage) was NOT attempted: it needs baked-tile edits, and earlier passes showed that tile edits endanger the triangle budget and the parked-car face indices.
- New baked parking-lot stall lines, wheel stops, crosswalk and stop-bar paint were NOT added (Pass 34 lot paint is retained).
- Overall realism stays near 59-61/100 on this panel scale, far from 72-80.

## Scores

Two independent blind reviewers (separate randomized A/B orders, private mappings in `/workspace/bta-p36-private`, SHA-256 in `docs/evidence/pass36/blind-map-sha256.txt`). Tables: `gallery/realism-pass-36/README.md`, `gallery/realism-pass-36/staged/README.md`, `gallery/realism-pass-36/scores.tsv`; raw sheets in `docs/evidence/pass36/`.

12 standard cameras: Main **57.12**, Pass 36 **59.46** (+2.34); **11/12** at or above Main (below: aerial-square 58.0 -> 57.5).
7 matched repeats: Main **59.86**, Pass 36 **60.86** (+1.00); **6/7** at or above Main (below: eighth 59.5 -> 58.5).

| View | Main | Pass 36 |
| --- | --- | --- |
| aerial-crystal | 49.0 | 53.5 |
| aerial-eighth | 54.5 | 56.0 |
| aerial-neighborhood | 54.5 | 58.5 |
| aerial-square | 58.0 | 57.5 (below) |
| aerial-xna | 56.0 | 57.0 |
| street-crystal | 58.5 | 60.5 |
| street-eighth | 62.5 | 63.5 |
| street-museum | 59.0 | 63.5 |
| street-neighborhood | 62.0 | 64.0 |
| street-residential-driveway | 57.0 | 63.5 |
| street-square | 54.0 | 55.0 |
| street-storefront-row | 60.5 | 61.0 |

Repeats (Main / Pass 36): crystal 58.0/59.5, driveway 60.0/63.5, eighth 59.5/58.5 (below), museum 62.5/63.0, neighborhood 61.5/63.0, square 58.5/59.0, storefront-row 59.0/59.5.

The five previously failing views (aerial-crystal, aerial-neighborhood, street-square, repeats museum/neighborhood/square) now all score above Main. Reviewer absolute levels differ (r1 about 56-59, r2 about 58-62), so only paired deltas are meaningful; Pass 35 scores are not comparable in absolute terms because the panel is re-scored each pass.

## Gate

- 12/12 standard >= Main: **missed** (11/12). 7/7 repeats >= Main: **missed** (6/7).
- Perf and tris: see `docs/REPLICA-REALISM-PASS-36-PERFORMANCE.md` (one keyboard-walk run exceeded 73k triangles).
- Verifiers: see the performance document and `docs/evidence/pass36/verifier-logs/`.

## Next steps

1. aerial-square (-0.5) and repeat eighth (-1.0): reviewers noted flatter lots/lawns than Main; try the lot-paint, stall and crosswalk work on the Pass 34 parcel masks.
2. Street-level architecture depth as listed above, with a tile regeneration that preserves `parked-actors.json` face indices.
3. Walk-end triangle outlier (75,544): the whole-prim AABB culling in tile 0_-1 dominates; see Pass 33 notes.
