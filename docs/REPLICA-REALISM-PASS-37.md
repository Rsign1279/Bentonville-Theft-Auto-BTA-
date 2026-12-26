# Replica realism pass 37

Pass 37 continues Pass 36 (draft PR #67, `8839937`). Main remains `76286da`. **This pass did not meet the merge gate** (11/12 standard cameras, 7/7 repeats) and is a draft. Runtime build `index-D2A_dLtP` (`public/replica` and `dist/replica` identical, 1197 files; `docs/evidence/pass37/public-vs-dist.sha`).

All 38 captures (12 cameras + 7 repeats, Main and Pass 37) are clear with `rainSegments === 0` (`docs/evidence/pass37/capture/weather-per-capture.tsv`).

## What changed

Zero new draws, zero new geometry, zero index changes (colour data and shader constants only), zero per-frame JavaScript. `parked-actors.json` and the `tiles/` face indices are untouched.

- **A. Street-level architecture** (`tools/p37-street-arch.mjs`, run once on `public/replica/v1/architecture`): per-pane vertical sky-reflection gradient on window glass (panes found by welding vertices, 240,784 panes), a deeper interior tone at the sill, 1.22x brick-course luminance contrast, lit upward ledges and shadowed undersides on trim (cornice/parapet read), and compressed luminance on flat roof membranes.
- **A. Storefronts** (`replicaDowntownStorefronts.ts`): richer awning palette (teal, brick red, blue, mustard), cream stripes via the existing seam shader, and brighter gilt-bordered shop plaques. Same batches, same draws.
- **B. Lot paint** (`tools/p37-lot-paint.mjs`, on top of `tools/p34-lot-paint.mjs`): stall-line paint pulled further toward traffic white (5,201 paint vertices) and lot asphalt slightly darker for contrast.
- **Shader constants**: wider/darker sidewalk joint cut in `replicaGroundMaterials.ts` and reduced roof mottle in `replicaRoofArt.ts`.

## Not done / did not work (open gaps)

- **Plaza paver joints in `staged-eighth`**: the shader edits (ground shader v18, wider and darker joints in both lite and full paths) produced no visible change in the Auto Low capture. The foreground pavers do not come from that formula and I did not find their source in the time available, so they are still softer than Main's.
- **aerial-square roof diagonal banding**: the faceted diagonal shading on the foreground flat roofs is unchanged after compressing vertex-colour luminance and cutting the roof shader's mottle amplitude, so it is not driven by either. aerial-square is the one view still below Main (54.0 -> 52.5).
- No new wheel stops, stop bars or crosswalk paint: these need new geometry or mask edits, which I did not attempt at zero-triangle cost; only stall paint contrast was raised.
- Overall realism is ~58/100 on this panel scale, far from 70-80.

## Scores

Two independent blind reviewers (separate randomized A/B orders, private mappings in `/workspace/bta-p37-private`, SHA-256 in `docs/evidence/pass37/blind-map-sha256.txt`). Tables: `gallery/realism-pass-37/README.md`, `gallery/realism-pass-37/staged/README.md`, `gallery/realism-pass-37/scores.tsv`; raw sheets in `docs/evidence/pass37/`.

12 standard cameras: Main **55.71**, Pass 37 **57.62** (+1.91); **11/12** at or above Main (below: aerial-square 54.0 -> 52.5).
7 matched repeats: Main **61.00**, Pass 37 **62.14** (+1.14); **7/7** at or above Main.

| View | Main | Pass 37 |
| --- | --- | --- |
| aerial-crystal | 47.5 | 50.5 |
| aerial-eighth | 50.0 | 51.0 |
| aerial-neighborhood | 49.5 | 53.0 |
| aerial-square | 54.0 | 52.5 (below) |
| aerial-xna | 49.0 | 51.0 |
| street-crystal | 56.5 | 58.5 |
| street-eighth | 62.5 | 63.0 |
| street-museum | 61.0 | 62.0 |
| street-neighborhood | 62.5 | 66.0 |
| street-residential-driveway | 57.0 | 62.5 |
| street-square | 58.0 | 60.0 |
| street-storefront-row | 61.0 | 61.5 |

Repeats (Main / Pass 37): crystal 58.0/61.0, driveway 63.0/63.5, eighth 59.0/60.5, museum 63.5/65.0, neighborhood 63.0/63.5, square 60.0/61.0, storefront-row 60.5/60.5 (tie).

Reviewer absolute levels shift each pass (the panel is re-scored), so only paired deltas are meaningful. Pass 36's `staged-eighth` dip is fixed (59.0 -> 60.5) but `aerial-square` dipped again.

## Gate

- 12/12 standard >= Main: **missed** (11/12). 7/7 repeats >= Main: **met**.
- Perf and tris: `docs/REPLICA-REALISM-PASS-37-PERFORMANCE.md` (0/40 walk runs above 73k).
- Verifiers: all pass except `parity-b`, which is load-sensitive on Main too (see performance doc).

## Next steps

1. Find what draws the baked plaza paver blocks (not `replicaGroundMaterials` joints) and sharpen their joints there.
2. Find the source of the aerial roof facets (candidates: `tiles/*.col` colour sidecars, per-roof lighting/shadow) and remove them.
3. Real stall/wheel-stop/stop-bar geometry or mask paint for lots, within the triangle budget.
