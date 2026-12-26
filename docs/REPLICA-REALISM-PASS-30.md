# Replica realism pass 30

Pass 30 continues Pass 29 (draft PR #60, `12e832a`, runtime `d431bdb`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft.

## What changed

- **Weather confound found and removed.** The ordinary weather front is a function of the simulation clock, so earlier passes captured the Main and candidate standard cameras at different fronts (for example storefront-row at front .40 against .97, i.e. overcast and rain). The weather function is unchanged versus Main. The capture script now restarts the simulation before every standard camera (`game.reset()`), so both builds see the same front (`captureSimulationSeconds` is in `cameras.json`). Pass 24–29 gallery deltas were partly confounded by this.
- **Grove-scoped woodland crowns** (`src/world/replicaNaturalFoliage.ts`). Trees with at least 30 neighbours inside a 3 × 3 grid of 30 m cells get the wide, dense, shaded crown; sparse yard and street trees keep the crisp, narrow crown. A fractional `.25` on the `plantSpecies` attribute carries the flag. No new draws or per-frame JS.
- **Parcel pads and lawns anchored to Main** (`tools/p30-parcel-anchor.mjs`). Baked vertex colours rasterised from Main's parcels into a 1 m grid; neutral and cool-grey asphalt follows Main's tone with wheel-lane darkening, pale warm pads become darker mottled gravel and grass, lawns keep 40% of the Pass 29 colour and 60% of Main's. Ground Main does not have is darkened once. Painted stall lines are kept.
- **Roof and Square facade restore** (`tools/p30-roof-restore.mjs`, `tools/p30-square-facade.mjs`). Roof coping and seamed metal are shifted toward Main's per-25 m mean; the brick building across the Square that Pass 29 turned dark brown is brightened.
- **Ground shader** (`src/world/replicaGroundMaterials.ts`). Darker olive mineral pad finish; cache key `replica-ground-v12`.
- **Capture rules** (`tools/capture-replica-realism.mjs`). Stopped vehicles within 13 m in view reject the frame, a longer clear-lane search, a Bus in view for street-square when one is available, and the per-camera simulation restart. Both builds use the same rules.
- Reproducible art pipeline: `tools/p30-run-art.sh` (always starts from the `12e832a` parcels and architecture).

Auto Low loads only `tiles/0_-1.glb`, which this pass did not change, so the parcel, architecture and shader edits show in the Ultra gallery only. Auto Low draws and triangles are those of Pass 29.

## Scores

Two independent sonnet/medium reviewers scored every blind A/B pair (mappings in a private directory; all 76 blind images were hash-verified against the gallery files: 76 of 76 matched). This is the fourth blind panel of the pass; panels 1–3 scored earlier iterations and led to the weather fix and the lawn and pad changes (panel 3: standard 56.12 → 57.50). Gallery: [gallery/realism-pass-30](../gallery/realism-pass-30/README.md). Raw scores: [reviewer 1](evidence/pass30/reviewer1-raw.tsv), [reviewer 2](evidence/pass30/reviewer2-raw.tsv).

**Twelve cameras.**

| View | Main (r1 / r2) | Pass 30 (r1 / r2) | Mean Main → Pass 30 | |
| --- | --- | --- | --- | --- |
| aerial-crystal | 53 / 42 | 48 / 47 | 47.5 → 47.5 | at or above |
| aerial-eighth | 50 / 55 | 55 / 51 | 52.5 → 53 | at or above |
| aerial-neighborhood | 50 / 54 | 57 / 52 | 52 → 54.5 | at or above |
| aerial-square | 52 / 51 | 61 / 60 | 51.5 → 60.5 | at or above |
| aerial-xna | 53 / 48 | 48 / 51 | 50.5 → 49.5 | **below** |
| street-crystal | 56 / 53 | 59 / 56 | 54.5 → 57.5 | at or above |
| street-eighth | 66 / 64 | 65 / 64 | 65 → 64.5 | **below** |
| street-museum | 58 / 62 | 63 / 67 | 60 → 65 | at or above |
| street-neighborhood | 63 / 62 | 62 / 67 | 62.5 → 64.5 | at or above |
| street-residential-driveway | 61 / 57 | 61 / 62 | 59 → 61.5 | at or above |
| street-square | 64 / 60 | 69 / 64 | 62 → 66.5 | at or above |
| street-storefront-row | 63 / 67 | 64 / 67 | 65 → 65.5 | at or above |

**Seven fixed-resident repeats.**

| View | Main (r1 / r2) | Pass 30 (r1 / r2) | Mean Main → Pass 30 | |
| --- | --- | --- | --- | --- |
| crystal | 61 / 58 | 64 / 60 | 59.5 → 62 | at or above |
| driveway | 65 / 67 | 69 / 68 | 66 → 68.5 | at or above |
| eighth | 63 / 63 | 62 / 65 | 63 → 63.5 | at or above |
| museum | 63 / 66 | 63 / 66 | 64.5 → 64.5 | at or above |
| neighborhood | 66 / 68 | 65 / 66 | 67 → 65.5 | **below** |
| square | 61 / 64 | 62 / 64 | 62.5 → 63 | at or above |
| storefront-row | 66 / 64 | 66 / 64 | 65 → 65 | at or above |

Overall, twelve cameras: **56.83 → 59.17** (reviewer 1 57.42 → 59.33, reviewer 2 56.25 → 59.00). Seven repeats: **63.93 → 64.57** (reviewer 1 63.57 → 64.43, reviewer 2 64.29 → 64.71). Differences of 1.5 points or less are inside reviewer noise, but they are reported as measured.

Kept: the aerial-crystal woodland is level with Main (47.5 / 47.5, reviewer 2 +5, reviewer 1 −5; Pass 29 had +2.5), aerial-square +9, aerial-neighborhood +2.5, street-museum +5, street-square +4.5.

## Gate

1. All 12 cameras and 7 repeats at or above Main, overall better: **FAIL.** Overall is better, but aerial-xna (50.5 → 49.5), street-eighth (65 → 64.5) and the neighborhood repeat (67 → 65.5) are below Main.
2. Auto Low mean and p95 no worse than Main in both orders: **FAIL** in the measured pooled cells (see [performance](REPLICA-REALISM-PASS-30-PERFORMANCE.md)).
3. Longest-frame tail not worse: **FAIL** in several cells.
4. Theft 3 of 3 clean, content rules hold: **PASS** (three consecutive 35/35 runs; content rules unchanged).

## Vehicle theft

Three consecutive runs of `verify-replica-vehicle-theft.mjs` on the final build (`index-IJttbelz`) each passed 35 of 35 checks, with no retry: `evidence/pass30/verifier-logs/theft-final-{1,2,3}.log`.

## Checks

- `node --test tools/*.test.mjs`: 1336 tests, 1335 pass, 0 fail, 1 skipped (`evidence/pass30/unit-tests-tail.log`). `npm run test:online`: 156 of 156. `tsc --noEmit` and `npm run server:typecheck` clean. `VERCEL=1` build OK (`index-IJttbelz`). The package verifier passes with no manifest pin change.
- Verifier sweep (`evidence/pass30/verifier-logs/summary.tsv`): package, parity A and S, theft, baked artwork, spawn, Detour opening, default, interiors, parked input, water, street input, replica online, lobby UI, ambient and co-op passed. **Three failed in the sweep:** `detour-solo` (a 16-frame p95 budget assertion) and `realism-play` (flight proof) passed on an immediate rerun (`detour-solo-rerun.log`, `realism-play-rerun.log`). **`parity-b` failed (stolen car speed 0 after holding W for 1.6 s) in the sweep and in three reruns, and fails identically against the unmodified Main preview** (`parity-b-main-ctrl.log`, speed 0.0, odometer 1.0), while the box load average was 6–13. It is therefore recorded as an environment failure, not a regression, but it was not seen passing on this box in this pass; it passed in Pass 29.

## Remaining gaps

- Three views remain at or below Main by 0.5–1.5 points; aerial-eighth's pale-grey pad at the far left edge and the aerial-neighborhood teal big-box roof were not traced to their source.
- Auto Low perf misses in some pooled cells (Main-versus-Main control also misses in about half its cells, so some of the spread is noise).
- One of 80 walk runs reached 79,738 triangles against the 78,000 limit (median 75,975; Main's median is 80,326 and every Main run exceeds 78,000).
