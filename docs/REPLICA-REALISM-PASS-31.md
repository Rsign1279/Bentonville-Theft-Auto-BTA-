# Replica realism pass 31

Pass 31 continues Pass 30 (draft PR #61, `91cd02b`, runtime `6603749`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft.

## What changed

- **XNA airfield** (`src/world/replicaAirfields.ts`, `replicaAirfieldDetail.ts`, `replicaAerialLandCover.ts`). Runway edge lights are bright again in daylight (Pass 30 had dimmed them to a faint emissive, so the runway edge read as a thin line): larger lamp bodies, brighter body and emissive, an edge line twice as wide and brighter, a paler and narrower runway shoulder instead of an orange stripe, a darker north apron court and a black stand pad under the parked aircraft. Two extra octaves of ground-albedo noise (3 m and 13 m) break up fields, verges and meadows in the baked land cover. The land cover is baked once in a worker; there is no per-frame work.
- **Roof tone** (`tools/p31-roof-tone.mjs`, colour data only). Seamed-metal and distance roofs with a strong teal or green cast become slate, matching Main's blue-grey; the teal big-box store in aerial-neighborhood and a near-black blue roof beside the far-left pad in aerial-eighth were the cases the Pass 30 review named.
- **Far-left pad in aerial-eighth** (`tools/p31-pad-lift.mjs`, colour data only). The dark olive site surface in parcel tile `1_0` is lifted toward a pale gravel tone with per-vertex mottling.
- **Concrete** (`src/world/replicaGroundMaterials.ts`). Saw cuts are wider and darker on the commercial slab path, and ordinary sidewalks and plazas return to Main's panel treatment, which restores the coursed pavers in street-eighth; the photographed-albedo weight for concrete and curbs is back to .58 (cache key `replica-ground-v15`).
- **Auto Low tile** (`tools/p31-lowtile-trim.sh`, `tools/p29-lowtile-detail.mjs`). Trimmed to 73,867 stationary triangles (80,183 in Pass 30; Main 91,047) at identical draws; see [performance](REPLICA-REALISM-PASS-31-PERFORMANCE.md).
- **Capture metadata** (`tools/capture-replica-realism.mjs`). `busVisible` is re-measured at the instant of the shot (a shuttle within 120 m inside the camera's horizontal field of view) instead of reporting the last search sample. The per-camera simulation restart, clear-lane, civilian and aerial-occupancy rules are unchanged and apply identically to Main and the candidate.
- Test pins updated for the changed shader strings and the new manifest hash (`tools/replica-airfield-detail.test.mjs`, `replica-ground-materials.test.mjs`, `public-build-hosting.test.mjs`, `verify-replica-package.mjs`).

## Scores

Two independent sonnet/medium reviewers scored every blind A/B pair (mappings in a private directory; all 76 blind images were hash-verified against the gallery files: 76 of 76 matched, 0 mismatches). Before and after were captured fresh in this pass in one session, so both builds saw the same weather front (`game.reset()` before each standard camera). An intermediate single-reviewer check before the final panel is in `docs/evidence/pass31/intermediate-reviewer1-raw.tsv`; it led to no art change.

**Twelve cameras.**

| View | Main (r1 / r2) | Pass 31 (r1 / r2) | Mean Main → Pass 31 | |
| --- | --- | --- | --- | --- |
| aerial-crystal | 46 / 50 | 43 / 49 | 48 → 46 | **below** |
| aerial-eighth | 45 / 52 | 50 / 54 | 48.5 → 52 | at or above |
| aerial-neighborhood | 53 / 54 | 48 / 53 | 53.5 → 50.5 | **below** |
| aerial-square | 49 / 56 | 51 / 56 | 52.5 → 53.5 | at or above |
| aerial-xna | 51 / 50 | 46 / 49 | 50.5 → 47.5 | **below** |
| street-crystal | 55 / 56 | 56 / 57 | 55.5 → 56.5 | at or above |
| street-eighth | 65 / 66 | 64 / 65 | 65.5 → 64.5 | **below** |
| street-museum | 61 / 65 | 66 / 68 | 63 → 67 | at or above |
| street-neighborhood | 62 / 59 | 63 / 63 | 60.5 → 63 | at or above |
| street-residential-driveway | 58 / 58 | 62 / 60 | 58 → 61 | at or above |
| street-square | 59 / 62 | 59 / 62 | 60.5 → 60.5 | at or above |
| street-storefront-row | 60 / 59 | 60 / 60 | 59.5 → 60 | at or above |

**Seven fixed-resident repeats.**

| View | Main (r1 / r2) | Pass 31 (r1 / r2) | Mean Main → Pass 31 | |
| --- | --- | --- | --- | --- |
| crystal | 59 / 60 | 61 / 62 | 59.5 → 61.5 | at or above |
| driveway | 64 / 62 | 68 / 64 | 63 → 66 | at or above |
| eighth | 64 / 57 | 64 / 58 | 60.5 → 61 | at or above |
| museum | 65 / 65 | 65 / 65 | 65 → 65 | at or above |
| neighborhood | 66 / 63 | 66 / 63 | 64.5 → 64.5 | at or above |
| square | 62 / 63 | 62 / 63 | 62.5 → 62.5 | at or above |
| storefront-row | 63 / 60 | 63 / 60 | 61.5 → 61.5 | at or above |

Overall, twelve cameras: **56.29 → 56.83** (reviewer 1 55.33 → 55.67, reviewer 2 57.25 → 58.00). Seven repeats: **62.36 → 63.14** (reviewer 1 63.29 → 64.14, reviewer 2 61.43 → 62.14). All seven fixed-resident repeats are at or above Main. Differences of three points or less are inside reviewer noise, but they are reported as measured.

Reviewer notes on the four views below Main: Main's aerials read as "greener, more trees, better roofs" and "more open meadow" (aerial-crystal, aerial-neighborhood, aerial-xna), and Main's 8th Street plaza has more pedestrians in frame (street-eighth). The runway, apron and roof blemishes named in the Pass 30 review are fixed in the images, but aerial-xna still scored below Main.

## Gate

1. All 12 cameras and 7 repeats at or above Main, overall better: **FAIL.** Overall is better (56.29 → 56.83), 7 of 7 repeats pass, but aerial-crystal (48 → 46), aerial-neighborhood (53.5 → 50.5), aerial-xna (50.5 → 47.5) and street-eighth (65.5 → 64.5) are below Main.
2. Auto Low mean and p95 no worse than Main in both orders: **FAIL** in the strict reading: 5 of 6 cells pass in the 20-pair gate run and in the pooled 40-pair run; candidate-first keyboard walk misses by one 16.7 ms bucket in p95 (166.7 ms against 166.6 ms). Stationary is better than Main in both orders.
3. Longest-frame tail not worse: **FAIL** in the gate run (Main-first stationary 467 against 350 ms, Main-first driving 367 against 350 ms) and in the pooled run (three cells). The same-build control misses in 4 of 6 cells.
4. Theft 3 of 3 clean, content rules hold: **PASS** (three consecutive 35/35 runs; content rules unchanged).

## Checks

- `tsc --noEmit` and the server typecheck are clean; `VERCEL=1 npm run build` succeeds (bundle `index-DdZ5d4A7`); every `public/replica/**` file (1,197) is byte-identical to the `dist/replica/**` file the scored and perf-tested build served, and a rebuild from `HEAD` gives the same bundle.
- Unit and integration: 1,336 tests, 1,335 pass, 1 skipped, 0 fail. `npm run test:online`: 156 of 156. Package verifier: pass.
- Vehicle theft (carjacking either side, locked break-ins, parked model and paint, all 13 flyable aircraft including the XNA apron planes, bikes, scooters, shuttle, invite-lobby ownership): **three consecutive 35/35 runs** (`docs/evidence/pass31/verifier-logs/theft-final-1..3.log`), plus a 35/35 in the verifier sweep.
- Sweep passes: parity A, parity S, baked-artwork preset switching, spawn camera clearance, Detour opening and solo, default, interiors, parked-input, water, street-input, replica-online, lobby UI, ambient, co-op.
- `parity-b` failed once in the sweep (stolen car speed 0 under load) and passed on rerun.
- `realism-play` (XNA apron plane taxi speed assertion) is flaky under this box's load of 10–12: the candidate failed in the sweep and in 5 of 11 reruns (6 of 11 passed); the same candidate without the land-cover noise passed 8 of 11; unmodified Main passed 7 of 11. Same assertion in every failure; the run table is `docs/evidence/pass31/verifier-logs/summary-reruns.tsv`.

## Remaining gaps and next ideas

The four aerial and plaza views below Main and the one-bucket perf misses above. The aerials are the main anchor (about 47–53 against a goal of 80): baked ground and roof detail is level with Main, and the review keeps asking for Main's denser, greener canopy and richer roofs. Ideas: bake a denser far-tree layer into the aerial impostor atlas, rebuild the aerial lots with real stall geometry and curb relief, add water reflection and bank detail at the Crystal Bridges pond, give street-eighth the same civilian count as Main, and run the perf harness on a quieter box.

Gallery: `gallery/realism-pass-31`. Evidence: `docs/evidence/pass31`.
