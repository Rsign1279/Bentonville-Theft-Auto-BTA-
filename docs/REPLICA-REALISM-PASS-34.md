# Replica realism pass 34

Pass 34 continues Pass 33 (draft PR #64, `b41f3e7`). Main remains `76286da`. **This pass did not meet the merge gate** (see Gate) and is a draft. Runtime build `index-C8Mhyf4u` (`public/replica` and `dist/replica` identical, 1,197 files, `evidence/pass34/public-vs-dist.sha`).

All 38 captures (12 cameras + 7 repeats, Main and Pass 34) have `rainSegments === 0` (`evidence/pass34/capture/weather-per-capture.tsv`).

## What changed (commit `c58d415`)

- **Cyan roof sheen removed.** The Pass 33 glossy cyan flat roofs on `aerial-square` and `aerial-eighth` were the baked architecture material "Seamed metal roof sheets" vertex colours (blue, lit by the sky), not specular. `tools/p34-roof-neutral.mjs` neutralises those colours in the baked tiles (run once on the pristine tiles) and `replicaBakedTown.ts` makes the material matte.
- **8th Street commercial roof** (`replicaRoofArt.ts`): the Pass 32 teal "foldedWorkshop" roof is warm brown with roughness 0.90.
- **Eighth lawn** (`tools/p34-eighth-lawn.mjs`): the mid-left parcel "Site surfaces" colours were about 1.4x brighter than Main and read as a grey blotch; restored to Main.
- **Ground-contact AO** (`replicaBuildingArt.ts`): softened so the sidewalk-to-wall seam no longer reads muddy; **brick** west of the Terry Block restored to warm (`tools/p34-brick-warm.mjs`).
- **Neighborhood roofs**: the brightest near-house blues desaturated to slate blue.
- **Lot paint and asphalt wear** (`tools/p34-lot-paint.mjs`): baked parking-lot striping and weathered asphalt variation in the tile colour data.

No per-frame JavaScript, no new draws. Auto Low tile geometry is unchanged from Pass 33.

## Scores

Two independent blind reviewers (private mappings, hash-verified). Tables: `gallery/realism-pass-34/README.md`, `gallery/realism-pass-34/staged/README.md`, raw sheets in `evidence/pass34/`.

| View | Main | Pass 34 | |
| --- | --- | --- | --- |
| Crystal Bridges aerial | 57 (59 / 55) | 55.5 (60 / 51) | **below (-1.5)** |
| 8th Street aerial | 56 (56 / 56) | 56.5 (61 / 52) | above |
| Neighborhood aerial | 59 (63 / 55) | 58.5 (60 / 57) | **below (-0.5)** |
| Square aerial | 58 (61 / 55) | 62 (65 / 59) | above |
| XNA aerial | 55.5 (59 / 52) | 56.5 (61 / 52) | above |
| Crystal Bridges street | 60 (60 / 60) | 62 (61 / 63) | above |
| 8th Street | 63 (63 / 63) | 62 (64 / 60) | **below (-1)** |
| Museum | 63.5 (65 / 62) | 65.5 (66 / 65) | above |
| Neighborhood street | 66 (67 / 65) | 66 (66 / 66) | tie |
| Residential driveway | 62.5 (63 / 62) | 65 (66 / 64) | above |
| Square street | 61.5 (62 / 61) | 62.5 (62 / 63) | above |
| Storefront row | 63.5 (63 / 64) | 64 (63 / 65) | above |

Overall, twelve cameras: **60.46 → 61.33** (reviewer 1 61.75 → 62.92, reviewer 2 59.17 → 59.75). Seven repeats: **63.29 → 63.86**, all seven at or above Main:

| View | Main | Pass 34 | |
| --- | --- | --- | --- |
| Crystal Bridges | 61 (62 / 60) | 62 (62 / 62) | above |
| Residential driveway | 64 (64 / 64) | 65 (66 / 64) | above |
| 8th Street | 61.5 (61 / 62) | 62.5 (63 / 62) | above |
| Museum | 65.5 (66 / 65) | 65.5 (66 / 65) | tie |
| Neighborhood street | 66 (67 / 65) | 66.5 (68 / 65) | above |
| Square street | 62 (63 / 61) | 62.5 (63 / 62) | above |
| Storefront row | 63 (63 / 63) | 63 (63 / 63) | tie |

`aerial-square` (+4) and `aerial-eighth` (+0.5) are fixed. Three cameras remain below Main, each driven by a single reviewer: `aerial-crystal` (r1 59 → 60, r2 55 → 51), `aerial-neighborhood` (r1 63 → 60, r2 55 → 57) and `street-eighth` (r1 63 → 64, r2 63 → 60). I locked the art rather than chase differences of this size, because any rebuild requires a full recapture and a new panel.

## Gate

1. All 12 cameras and 7 repeats at or above Main: **FAIL** (9/12 standard, 7/7 repeats).
2. Auto Low mean and p95 no worse than Main in both orders: **FAIL** as measured ([performance](REPLICA-REALISM-PASS-34-PERFORMANCE.md)). The Main-vs-Main control also misses, and the box was loaded by non-project processes.
3. Longest-frame tail not worse: **FAIL** as measured.
4. Tests and theft: **PASS** (below).

Triangle budgets: stationary 69,961 (every run), driving 54,805-55,278; keyboard walk 71,417-75,544, with one of 80 runs above the 73,000 target.

## Checks

- `tsc --noEmit` and the server typecheck exit 0; `VERCEL=1` build succeeds (`index-C8Mhyf4u`).
- Unit and integration: 1,336 tests, 1,335 pass, 1 skipped, 0 fail. `npm run test:online`: 156 of 156. Package verifier pass.
- Vehicle theft: three consecutive 35/35 runs (`evidence/pass34/verifier-logs/theft-final-*.log`).
- Verifier sweep (`verifier-logs/summary.tsv`): parity A and S, theft, baked artwork, detour opening and solo, default, interiors, parked input, water, street input, realism-play, replica-online, lobby UI, ambient and co-op exit 0. Two exited 1 in the sweep and are reported as such: `parity-b` (assertion "stolen car drives", the staged stolen car stopped by a traffic impact; Main fails the same assertion in the same harness; the candidate then passed three consecutive reruns, `parity-b-retry1..3.log`) and `spawn` ("unstandable lake save recovery" camera clearance, run under load; passed on an isolated rerun, 57 checks). Both look like load-sensitive flakes, but the original runs failed.

## Remaining gaps and next ideas

Overall realism is about 61, not 75-80. The aerials are still limited by dense blobby canopy, flat lawns and low roof/facade variety at distance, and these passes keep moving blind scores by only a point or two. Next I would try real stall, curb and lot-stripe geometry on commercial lots in the baked tiles, species-varied canopy with gaps and lawn texture, and bisecting the `aerial-crystal` drop. For perf, rerun the qualification on a genuinely idle machine; the walk triangle outlier (75,544) comes from end-of-walk traffic and actors.

Gallery: `gallery/realism-pass-34`. Evidence: `docs/evidence/pass34`.
