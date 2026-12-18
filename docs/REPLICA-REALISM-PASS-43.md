# Replica realism pass 43

Draft. Gate 1 not met, please do not merge.

Base: Pass 42 (6ee274a). Shader, lighting and material changes only, no geometry, no GLB changes, no extra draws.

## Changes

- src/systems/weather.ts: Replica sun colour lerped toward a warm golden-white (#fff1d2, .22 detailed / .18 Auto Low, scaled by daylight, faded under cloud and golden hour); cooler sky fill (replicaSkylight #d3e3f1, also applied on Auto Low at .34); fog colour lerped toward #b9d3ea by up to .16 scaled by flight loft (aerial cameras only).
- src/world/replicaBuildingArt.ts: ground-floor building-base contact band ~.15 strength (was .10), narrower with squared falloff. Program cache key bumped to replica-exterior-p6; the matching pin in tools/replica-building-art.test.mjs updated.
- src/world/replicaGroundMaterials.ts: extra lush vs dry-straw turf mottling at two scales and cooler shaded pools under canopy; street asphalt multi-scale aggregate grain, weathered patchiness and faint wheel-track banding (fades 30-93 m); aerial asphalt neutral weathering tone (no sheen, no blue tint); footprint/canopy contact shading .45/.54 -> .52/.62.
- src/world/replicaNaturalFoliage.ts: compact crowns get warmer sunlit tops and cooler deep-olive undersides; wider per-tree hue spread (.07 -> .10).

Untouched: public/replica (including w967676430 hotel, lawns, parked-actors.json) and src/world/replicaPublicRealm.ts (Eighth St paver sharpening).

## Result

Blind scoring (2 reviewers, effort medium, blind maps 4/4 sha256 verified, 76/76 image hashes verified):

- 12 standard cameras: 59.42 -> 59.33 (-0.08), 6/12 at or above Main. Below: aerial-crystal 52.0 -> 49.5, aerial-eighth 53.5 -> 52.5, aerial-neighborhood 54.0 -> 53.0, aerial-square 57.0 -> 56.5, street-eighth 63.0 -> 62.0, street-neighborhood 69.5 -> 66.0.
- 7 matched repeats: 63.50 -> 63.71 (+0.21), 6/7 at or above Main. Below: staged neighborhood 67.0 -> 65.5.

The citywide shader changes read as a mild contrast/saturation shift rather than a realism leap, and the aerial cameras and neighborhood street scored slightly lower. Pass 42 remains the stronger base.

Capture: 38/38 clear, rainSegments 0. street-eighth 23.9 s Main / 26.7 s Pass 43, both with the two left-side pedestrians in frame.

Auto Low triangles and draws (3 bench runs, 70 m drive route, sidewalk walk): stationary 69,961 / 86 draws; keyboard walk 71,672 / 72,514 / 72,655 (86 draws); drive 55,278 / 55,278 / 55,084 (49 draws).

Checks: tsc --noEmit passes; unit tests 1335 pass, 1 skipped, 0 fail; package verifier PASS; baked-artwork 6/6 PASS; public/replica == dist/replica (1197 files).

Perf, Main-vs-Main control, theft suite and the full verifier sweep were not run because Gate 1 missed.
