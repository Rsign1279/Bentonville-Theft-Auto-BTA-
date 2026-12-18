**DRAFT: merge gate not met.** Continues Pass 34 (#65, `ff61acc`). Main stays `76286da`. Build `index-CN0cEiwI`.

## Changes
- Canopy: muted forest/olive/emerald compact tree atlas with multi-lobed crowns, natural gaps and darker cores; yellow cut in tree tint/shaders.
- Multi-scale turf variation (lush/bleached fields, dry olive patches); slightly lower Auto Low sky fill and nearer aerial haze.
- No per-frame JS, no new draws or geometry.

## Blind scores (2 reviewers, hash-verified, 38/38 clear-weather captures)
- 12 cameras: **63.12 → 64.25** (+1.13); 9/12 at or above Main. Below: aerial-crystal (-2.0), aerial-neighborhood (-1.0), street-square (-1.0). aerial-square +4.0, street-museum +4.5.
- 7 repeats: **65.93 → 66.29**; 4/7 at or above Main (museum, neighborhood, square below).
- Overall is ~64/100, not 70-80.

## Auto Low perf (loaded box, load avg ~9.5)
Triangles: stationary 69,961, walk 71,417-72,655 (0/40 above 73k), drive 54,799-55,278; draws 86/86/49. 20 pairs per order: walk mean 46.8→45.5 (mf), 46.0→45.2 (cf); p95 and longest frame also slightly lower. Same-build Main-vs-Main control shows a 2-3 ms slot gap, so this is parity within noise, not a speed-up.

## Tests
Unit 1336 (1335 pass, 1 skip), test:online 156/156, tsc and server tsc clean, `VERCEL=1` build ok (public/dist byte-identical), package verifier ok, vehicle theft 3/3 clean 35/35, parity A/S and all remaining verifiers pass. In the sweep `parity-b` and `spawn` failed under load; isolated reruns of both passed.

Not attempted: mow-stripe/mulch/shadow-pool turf work, new lot paint, street-level architecture. Next ideas in `docs/REPLICA-REALISM-PASS-35.md`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
