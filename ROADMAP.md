# BTA 6ix realism roadmap

Target: a sunny Bentonville street that reads as a modern open-world game's screenshot, rendered
in a browser tab. Every task below is one branch and one PR off the latest `origin/main`, judged
first on whether the fixed-camera screenshots visibly close the realism gap, and never at the cost
of the default preset's frame time.

Fixed camera set (`window.__game.vantage`): `square` (Bentonville Square, 15:12), `museum`
(Crystal Bridges ponds, 15:12), `chase` (Central Avenue pursuit, 22:06). Every PR carries
before/after captures from all three at High and Ultra.

## Current baseline (main `346b5f8`)

- Three.js r180, WebGL2 only, `antialias:false`, no post AA.
- Lighting: one directional sun + hemisphere, linear fog, custom bloom + contact-shadow post pass,
  ACES tone mapping at a per-hour exposure hint.
- Shadows: three cascades (`CSM`), PCF, static batch refresh.
- Surfaces: procedural 512 px albedo/normal/roughness bakes (`src/core/remasterRendering.ts`,
  `surfaceMaterial(kind,'pbr')`) projected by world-space triplanar UVs. No photo textures, no IBL
  (`scene.environment` is unset), no SSAO, no reflections beyond a planar wet patch and a car cubemap.
- Vegetation: generated limb/leaf geometry (`src/world/remasterFoliage.ts`,
  `src/world/regionalTreeModels.ts`), no alpha cards.
- Draw calls 49 quiet / 58 heavy rain; the same scenes measure 73–75 in contract replay.

## Workstream R — rendering (highest priority)

| # | Task | Acceptance | Status |
| - | --- | --- | --- |
| R1 | Lighting foundation: PMREM sky IBL, height/aerial-perspective fog, soft (PCSS) cascaded shadows, FXAA/SMAA, graded post pass | `scene.environment` drives ambient; shadows show contact hardening; edges clean at 1280×720; default preset frame time ≤ main | **done, #21** (+2 ms GPU at 1080p, 60 fps held) |
| R2 | CC0 PBR texture library: ambientCG/Poly Haven albedo+normal+roughness+AO for asphalt, concrete, brick, stucco, wood, metal, grass, bark; triplanar in `surfaceMaterial` | Street/road/wall close-ups show real aggregate, mortar and grain; payload ≤ 3 MB; CREDITS rows added | **done, #22** (1.77 MB, flat-fill halved at close range) |
| R3 | Foliage realism: alpha-tested leaf cards, bark maps, silhouette + colour variety, wind | Trees read as trees at 5–40 m; no flat cones; Ultra LOD stays in budget | **done, #25** |
| R4 | SSAO/GTAO + SSR/probe reflections on cars, glass, wet asphalt | Contact darkening under cars/curbs; reflections track the sky | **done, #25** (depth AO in the composite; probe sun glints on paint, glazing, wet water; +0.7 ms GPU at High) |
| R5 | TAA with jitter + velocity reprojection, dynamic-resolution aware | Stable edges while driving, no ghost trails | queued |
| R6 | WebGPU path (three/webgpu) with WebGL2 fallback | Same scenes render on WebGPU when available; measured both ways | queued |

## Workstream W — world art

| # | Task | Acceptance | Status |
| - | --- | --- | --- |
| W1 | Street furniture + curb/gutter/sidewalk detail pass (Downtown Square) | Curbs, gutters, hydrants, benches, bins, signage at walking distance | queued |
| W2 | Building shells: real window reveals, awnings, cornices, storefront glazing with parallax interior | Downtown façades stop reading as painted boxes | **done, #26** |
| W3 | Terrain + hills with Ozark elevation and haze, district streaming | Horizon reads as hills, not a plane | queued |
| W4 | Residential district pass (East residential) | Siding, porches, driveways, mailboxes, fences, lawns | queued |

## Workstream C — characters and vehicles

| # | Task | Status |
| - | --- | --- |
| C1 | Vehicle shading: clearcoat paint, real glass refraction tint, wheel/tyre detail, brake lights | queued |
| C2 | Pedestrian: clothing variety, better joint set, idle/walk cycles, faces | queued |
| C3 | Damage deformation (cartoon), working lights, suspension feel | queued |

## Workstream L — life and systems

Traffic/pedestrian density, weather fronts, pursuit tuning, side jobs, story cutscenes, phone,
radio. Existing work is intact; polish only after R and W land.

## Workstream P — performance

Auto-detect presets (done), dynamic resolution (done), streaming by district, LOD/impostors,
KTX2/Basis once R2 proves the payload, workers for loading, occlusion culling extension, and a
matched-scene perf harness that runs every preset on both renderers.

## Workstream Q — QA

Fixed-camera visual regression, perf benchmark per preset, browser playtests, content audit,
a11y (remap, subtitles, colourblind HUD), loading screen, credits, how-to-play.

## Merge gate

Typecheck, build, `node --test tools/*.test.mjs`, contract + smoke browser runs, perf gate on the
default preset, content audit, reviewer approval, Vercel preview READY. Then production smoke.

## Needs Rahul or a parent

- Hosted online (`VITE_ONLINE_URL`, Cloudflare account) — unchanged, out of scope here.
- Any paid asset store purchase or paid CDN. All texture sourcing below is CC0 only.
- By-ear review of the 12 licensed radio recordings.
