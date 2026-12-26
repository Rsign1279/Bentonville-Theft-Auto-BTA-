# Replica realism pass 32

Pass 32 continues Pass 31 (draft PR #62, `25efba7`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft. Runtime build `index-BtR0mBK6` (assets identical to `public/replica`).

## Capture weather fix (first change of the pass)

Codex found that the four Pass 31 aerials were shot in overcast rain. Cause: the ordinary weather front is `f(weather.elapsed)` (`src/systems/weather.ts`: `front = sin(t/61-1.2)*.73 + sin(t/42-1.8)*.27`, rain and overcast when the smoothed front rises above .46, i.e. from about 105 s), and `game.reset()` does **not** rewind that clock, so a single page that visited twelve cameras drifted into rain. Main is untouched. The fix is harness only (`tools/capture-replica-realism.mjs`), identical for both builds:

- every standard camera and every matched repeat opens a **fresh page** (weather clock near zero: clear sunny front for the first ~105 simulated seconds; measured capture clocks were 3-16 s);
- the sun hour is re-pinned with `setHour` right before the shot;
- the shot is **rejected** (and the camera re-run on a fresh page) unless `debug().rainSegments === 0`;
- each capture records `weather: {clear, rainSegments, sunHour, weatherClockSimSeconds, fresh_page}` in `cameras.json`. All 38 captures (12 standard cameras and 7 repeats, each on Main and on Pass 32) are clear with 0 rain segments: [`evidence/pass32/capture/weather-per-capture.tsv`](evidence/pass32/capture/weather-per-capture.tsv). Every aerial was also inspected by eye: no raindrop streaks or overcast.
- `street-eighth` additionally requires at least two civilians in the view cone while it searches for a clear lane (same rule and same fallback after 45 samples on both builds).
- Main was recaptured under the fixed harness, so before and after are comparable. `game.reset()` before every standard camera, the clear-lane rule and the aerial occupancy rule are unchanged.

## What changed

- **XNA** (`replicaAirfields.ts`, `replicaAerialLandCover.ts`): the apron concrete shader (`replica-xna-finish-v6`) has much calmer per-slab variation (the checkerboard), distance-visible joints, and tire tracks along a taxilane; yellow taxiway centerlines, a hold-short pair and white seven-segment runway threshold numerals ("09"/"27") are added to the existing paint instances (no new draws); barn roofs are red and silos whiter, and field tone range is wider.
- **Brick** (`tools/p32-brick-restore.mjs`, colour data only): per-25 m and 100 m cell gain of baked "Fired masonry" walls and coping walls toward Main, then a 1.15 chroma stretch (global brick mean 78,28,15 on Main against 82,28,13 now).
- **Crystal Bridges** (`replicaCrystalCopper.ts`, `replicaWaterOptics.ts`): brighter bronze and patina copper with standing-seam highlights; higher pond reflectance, sky reflection and sun glint.
- **Plaza paving** (`replicaGroundMaterials.ts`, cache key `replica-ground-v16`): stronger joint scuff and panel tone range on ordinary paving (Ultra/non-software path only).
- **Auto Low tile** (`tools/p31-lowtile-trim.sh`, new `P32_ZMIN`): detail north of z = -1025 is skipped (stationary 72,697 triangles, 91,047 on Main); manifest pin updated.
- A roof-palette experiment for the residential shingle family had no visible effect and was reverted.

## Scores

Two independent sonnet/medium reviewers scored every blind A/B pair (mappings in a private directory, never shown to reviewers; **76 of 76 blind images hash-verified against the gallery files, 0 mismatches**). An intermediate single-reviewer check is in `evidence/pass32/intermediate-reviewer1-raw.tsv` (std 56.5 → 57.7; it flagged aerial-eighth, aerial-square and street-square, which the final panel scored at or above Main; the final panel flagged only aerial-neighborhood).

**Twelve cameras.**

| View | Main (r1 / r2) | Pass 32 (r1 / r2) | Mean Main → Pass 32 | |
| --- | --- | --- | --- | --- |
| aerial-crystal | 49 / 53 | 52 / 50 | 51 → 51 | at or above |
| aerial-eighth | 54 / 52 | 52 / 55 | 53 → 53.5 | at or above |
| aerial-neighborhood | 57 / 57 | 55 / 54 | 57 → 54.5 | **below** |
| aerial-square | 59 / 55 | 57 / 60 | 57 → 58.5 | at or above |
| aerial-xna | 57 / 52 | 56 / 53 | 54.5 → 54.5 | at or above |
| street-crystal | 60 / 59 | 64 / 63 | 59.5 → 63.5 | at or above |
| street-eighth | 64 / 61 | 66 / 63 | 62.5 → 64.5 | at or above |
| street-museum | 65 / 63 | 66 / 67 | 64 → 66.5 | at or above |
| street-neighborhood | 65 / 68 | 69 / 70 | 66.5 → 69.5 | at or above |
| street-residential-driveway | 60 / 61 | 68 / 67 | 60.5 → 67.5 | at or above |
| street-square | 65 / 60 | 66 / 63 | 62.5 → 64.5 | at or above |
| street-storefront-row | 65 / 65 | 66 / 66 | 65 → 66 | at or above |

**Seven fixed-resident repeats.**

| View | Main (r1 / r2) | Pass 32 (r1 / r2) | Mean Main → Pass 32 | |
| --- | --- | --- | --- | --- |
| crystal | 60 / 60 | 64 / 63 | 60 → 63.5 | at or above |
| driveway | 62 / 63 | 68 / 67 | 62.5 → 67.5 | at or above |
| eighth | 63 / 61 | 65 / 62 | 62 → 63.5 | at or above |
| museum | 66 / 66 | 67 / 66 | 66 → 66.5 | at or above |
| neighborhood | 64 / 67 | 65 / 68 | 65.5 → 66.5 | at or above |
| square | 65 / 63 | 67 / 64 | 64 → 65.5 | at or above |
| storefront-row | 65 / 64 | 66 / 65 | 64.5 → 65.5 | at or above |

Overall, twelve cameras: **59.42 → 61.17** (reviewer 1 60.00 → 61.42, reviewer 2 58.83 → 60.92). Seven repeats: **63.50 → 65.50** (reviewer 1 63.57 → 66.00, reviewer 2 63.43 → 65.00). 11 of 12 standard cameras and 7 of 7 repeats are at or above Main. `aerial-neighborhood` is 2.5 below (reviewers: Main has "more varied, vivid roofs" and denser houses; ours reads "dull roof colours"); `aerial-crystal` and `aerial-xna` are exact ties. Differences of three points or less are inside reviewer noise.

## Gate

1. All 12 cameras and 7 repeats at or above Main, overall better: **FAIL** (aerial-neighborhood 57 → 54.5; overall and repeats better).
2. Auto Low mean and p95 no worse than Main in both orders: **FAIL** (see [performance](REPLICA-REALISM-PASS-32-PERFORMANCE.md): 20-pair gate run 2 of 6 cells pass on mean and p95; pooled 40 pairs 4 of 6; the same-build control also misses).
3. Longest-frame tail not worse: **FAIL** (gate run 3 of 6 cells pass; pooled 3 of 6).
4. Theft 3 of 3 clean and content rules hold: **PASS** (three consecutive 35/35 runs).

## Checks

- `tsc --noEmit` and the server typecheck exit 0; `VERCEL=1 npm run build` succeeds (bundle `index-BtR0mBK6`); every file under `public/replica` (1,197) is byte-identical to `dist/replica` and a rebuild from `HEAD` gives the same bundle.
- Unit and integration: 1,336 tests, 1,335 pass, 1 skipped, 0 fail. `npm run test:online`: 156 of 156. Package verifier: pass.
- Vehicle theft (carjacking either side, locked break-ins, parked model and paint, all 13 flyable aircraft, bikes, scooters, shuttle, invite-lobby ownership): three consecutive 35/35 runs (`evidence/pass32/verifier-logs/theft-final-1..3.log`) plus 35/35 in the sweep.
- Sweep (`evidence/pass32/verifier-logs/summary.tsv`): pass for parity A and S, baked-artwork preset switching, spawn camera clearance, Detour opening and solo, default, interiors, parked-input, water, street-input, realism-play, replica-online, lobby UI, ambient, co-op. `parity-b` failed in the sweep (stolen car speed 0 under load); see `summary-reruns.tsv`: candidate reruns 2 fail / 1 pass, Main control reruns 1 fail / 1 pass, same assertion each time.

## Remaining gaps and next ideas

Overall realism is 61.2 (goal 80). `aerial-neighborhood` needs Main's vivid mixed roof hues back (the residential shingle shader family was not the source; trace which baked or runtime layer darkens the near houses). Reviewers keep asking for denser, more varied canopy and richer roofs in the aerials, real stall and curb geometry on commercial lots, and more street life at 8th Street. The Auto Low walk target (every run ≤ 76,000) was missed by up to 2,642 triangles in 5 of 80 runs because the walk-end triangle count depends on the frame-timed end position and on traffic, not only on the tile; trimming needs the end-position geometry, not the northern detail. Perf needs a quieter box or bucket-level confidence.

Gallery: `gallery/realism-pass-32`. Evidence: `docs/evidence/pass32`.
