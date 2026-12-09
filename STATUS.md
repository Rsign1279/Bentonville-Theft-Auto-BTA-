# STATUS

Updated 2026-12-08 by the lead orchestrator.

## Merged

| PR | What shipped |
| --- | --- |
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

`main` = `346b5f8`. Typecheck, build and `node --test tools/*.test.mjs` are green at this commit.

## In progress

| Branch | Task | Owner |
| --- | --- | --- |
| `lighting-foundation` | R1: IBL, soft shadows, aerial perspective, AA, grading | lead |

## Perf (measured, this MacBook Air, Metal/ANGLE, Ultra)

| Scene | Frame submit | GPU |
| --- | ---: | ---: |
| Square vantage | 23.6 ms | 2.07 ms |
| Museum vantage | — | — |
| Chase vantage | — | — |

CPU submission dominates on WebGL2; the GPU has large headroom on this class of hardware. Real
frame-time tables per preset are recorded in each PR body.

## Open risks

- The art is still procedural: no photo textures, no IBL, no SSAO, no post AA (`antialias:false`).
- `submitMs` near 24 ms on a fast laptop means draw-call/state-change work, not pixel work, is the
  first thing to regress under new materials.
- SwiftShader perf numbers in the docs measure software rendering only; hardware parity for the
  new presets is unverified.

## Needs Rahul or a parent

- Cloudflare/online hosting: `VITE_ONLINE_URL`, Workers paid plan thresholds.
- Any paid asset or service. Everything sourced here is CC0.
- By-ear listen of the 12 licensed radio recordings.
