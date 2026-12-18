# Replica realism pass 39

Pass 39 is based on Pass 37 (draft PR #68, `71bc8a7`), not Pass 38 (draft PR #69, `58bce3c`). Pass 38's roof-normal flattening is not carried over, so Pass 37's roof normals and roof shading are unchanged. Main remains `76286da`. **This pass did not meet Gate 1** (7/12 standard cameras and 4/7 repeats at or above Main), so it is a draft. Runtime build `index-BWSKPWTO` (`public/replica` and `dist/replica` identical, 1197 files; `docs/evidence/pass39/bundle.sha`).

All 38 captures (12 cameras + 7 repeats, Main and Pass 39) are clear with `rainSegments === 0` (`docs/evidence/pass39/capture/weather-per-capture.tsv`). `street-eighth` was captured at 23.32 s (Main) and 23.70 s (Pass 39), and both left-side pedestrians are in frame in both images.

## What changed

One visual change, in `src/world/replicaBakedTown.ts`: a fragment-shader patch on the baked `Daylit glass and room depth` / `Distance glazing` materials, limited to the Square hotel footprint (`x` 634-680, `z` -912 to -835, `y` 42.2-65.5). The baked hotel glazing on that facade is wide horizontal quads (about 3-8 m wide, 1.9 m tall) with roughness 0.195 and metalness 0.39, which read as merged blue horizontal bands. Inside the footprint the shader splits each band along the wall into 2.48 m bays: 42% of each bay is painted as a matte brick pier (stone tone below y 46.5), and the remaining 58% is a dark framed window with a center mullion. Roughness and metalness are raised on the piers and lowered-metal on the panes so the bands stop reflecting the sky as one strip.

Zero new geometry, zero new triangles, zero new draw calls. No baked tile, vertex colour, roof normal or roof shading was changed. `parked-actors.json` is unchanged.

A cropped side-by-side of `aerial-square` (Main, Pass 37, Pass 39) shows the right-side facade's blue horizontal bands replaced by separate dark window columns separated by brick piers. The result is closer to Main's grid of dark panes, but the panes are still narrower and more column-like than Main's square windows, and the middle stretch of that facade has few baked openings, so it stays mostly plain brick.

## Scores

Two independent Claude reviewers (`claude-sonnet-5-5`, effort medium), separately randomized A/B orders, private mappings in `/workspace/bta-p39-private`, SHA-256 verified 4/4 (`docs/evidence/pass39/blind-map-sha256.txt`). Tables: `gallery/realism-pass-39/README.md`, `gallery/realism-pass-39/staged/README.md`, `gallery/realism-pass-39/scores.tsv`; raw sheets in `docs/evidence/pass39/`.

12 standard cameras: Main **59.04**, Pass 39 **59.96** (+0.92); **7/12** at or above Main. Below: aerial-crystal 49.0 -> 48.0, aerial-eighth 52.5 -> 52.0, aerial-square 60.5 -> 57.0, aerial-xna 53.0 -> 52.0, street-square 63.5 -> 62.0.

7 matched repeats: Main **64.29**, Pass 39 **64.79** (+0.50); **4/7** at or above Main. Below: neighborhood 67.5 -> 65.5, square 64.5 -> 63.0, storefront-row 64.0 -> 63.0.

Reviewer absolute levels shift from panel to panel, so only paired deltas within this panel are meaningful. The shader only touches the hotel footprint; the other cameras differ from Pass 37 mostly through capture variance (foliage sway, pedestrians, vehicles).

## Triangles and draws

Three Auto Low bench runs (2 main-first, 1 candidate-first), results in `docs/evidence/pass39/tris/`: stationary **69,961** (draws 86), keyboard walk 71,520-71,672 (draws 86), drive 55,235-55,252 (draws 49). This is a 3-run spot check, not the 40-walk sample, because the full perf qualification was skipped after Gate 1 missed.

## Not run

The 3-scenario both-order perf qualification, Main-vs-Main control, theft suite and verifier sweep were not run, per the brief: Gate 1 did not clear 12/12 + 7/7. `tsc --noEmit` passes.

## Next steps

1. `aerial-square` is still 3.5 below Main. The pier split helps but does not reproduce Main's square panes; the baked openings on that facade are wide bands, and the middle of the facade has few of them. A closer match needs the band extents themselves compared against Main's window grid, still without new geometry.
2. Keep Pass 37 as the base until `aerial-square` clears Main without losing the other cameras.
