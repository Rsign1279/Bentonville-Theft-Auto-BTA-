# STATUS

Updated 2026-12-08 by the lead orchestrator.

## Merged

| PR | What shipped |
| --- | --- |
| #27 | Depth ambient occlusion and real specular on vehicles, glass, wet asphalt, foliage and ponds |
| #26 | Facade relief and glazed storefronts, plus the blade-sign indexing fix |
| #25 | Photographic foliage: alpha-card canopies, distance-graded atlas, billboard impostors |
| #22 | Photo PBR surfaces: CC0 scanned asphalt, brick, stone, paving, concrete, plaster and metal |
| #21 | Sky IBL, aerial perspective, display-space anti-aliasing, soft cascaded shadows, grading |
| #20 | Driving-scene refinement and Ultra world detail |
| #19 | Northwest Arkansas street realism and Low/Medium/High/Ultra presets |
| #18 | Pursuit frame time via streamed vehicle colliders |
| #17 | Police pursuit and six-star wanted overhaul |
| #16 | Four landmark rebuilds |
| #15 | Detour story, cutscenes, voices |
| #14 | Street crimes and side jobs |
| #13 | HUD/radar/dashboard |
| #12 | Solid world and water |
| #11 | Interiors |
| #10 | Regional realism baseline |

`main` carries PRs #21 and #22. Typecheck, build and `node --test tools/*.test.mjs` (574 tests) are green,
and the production site loads with no console errors.

## In progress

| Branch | Task | Owner |
| --- | --- | --- |
| `foliage-photographic-pass` | R3: alpha-card canopies, billboard impostors, bark and lawn | ready for review |
| — | R4: SSAO and probe reflections | queued |

## Perf (measured, this MacBook Air / M4, Metal/ANGLE, 1920x1080)

| Preset | Frame mean | GPU, square | GPU, museum | GPU, chase |
| --- | ---: | ---: | ---: | ---: |
| High (default on this hardware) | 16.67 ms, p95 17.4 | 3.96 ms | 1.57 ms | 4.34 ms |
| Ultra | 16.67 ms, p95 17.3 | — | — | — |

Before PR #21 the same scenes measured 1.77 / 0.54 / 2.21 ms of GPU time at High, so the composite costs
about 2 ms and buys anti-aliasing, bloom, contact shadows, aerial perspective and grading.

CPU submission dominates on WebGL2; the GPU has large headroom on this class of hardware. Real
frame-time tables per preset are recorded in each PR body.

## Open risks

- Nothing in the fixed set reaches a real specular highlight (0.00% of pixels above 235): cars, glass
  and wet asphalt still need the reflection pass (R4).
- Buildings are still flat painted boxes. From the square vantage the facades, not the lighting, are
  the largest remaining realism gap (W2).
- The square's tree canopies read as scattered leaf confetti at 20-40 m; the foliage branch addresses it
  but its close-up leaf cards are oversized and need a scale fix before merge.
- Photo PBR rescaled `PROFILES.size`, which also re-tiles the procedural bake used by the software tier;
  the Low preset's asphalt grain is now ~5x finer and needs a check on a real integrated GPU.
- Texture assets are reproducible by asset id, not byte-exact: no checksum manifest yet.

## Needs Rahul or a parent

- Cloudflare/online hosting: `VITE_ONLINE_URL`, Workers paid plan thresholds.
- Any paid asset or service. Everything sourced here is CC0.
- By-ear listen of the 12 licensed radio recordings.
