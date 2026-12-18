# Replica realism pass 27

Pass 27 continues Pass 26 (`eeef8f2`, draft PR #57). Main remains `76286da`. The brief asked for the two Pass 26 regressions (Neighborhood aerial and street) to be fixed, tree crown variety inside the existing instanced draws, rooftop and lot detail, walker variety, a deterministic capture mode and strict Auto Low parity. Everything shipped is baked colour data, instance maths inside existing shaders, JavaScript palette tables and the gallery capture script. No draw call, runtime object, texture, stream or per-frame JavaScript was added to the game.

## What changed

**Tree crown variety (`src/world/replicaNaturalFoliage.ts`).** Every tree already reaches the screen through a small number of shared instanced pools (near, middle cards, distant billboards). Pass 27 derives a few stable pseudo-random numbers from each instance's own position (no new attribute, no extra upload) and uses them in the existing vertex shaders:
- crossed crowns (the middle pool): per-instance crown scale in both axes (0.86–1.14), lopsided lobes (one side up to ±27% wider than the other), a lean that grows with height and a crown-height change of ±14% above the trunk;
- the baked crown picture is mirrored for half of the instances, so two neighbouring trees stop being the same card;
- distant billboards: the same width, height and lopsidedness, plus a lean;
- the instance tint (JavaScript, written only when a pool is re-stamped) gained a hue spread from yellow-green to blue-green at the original brightness range.

I also tried far-forest "glades" (billboards inside low-frequency noise blobs collapsed to degenerate quads so the Crystal Bridges forest opened into meadow) and a lighter, wider brightness range. Both were removed after the blind reviewers called the forest "sparse" and the near crowns "lighter and less rich" than Main (see the panel history below); the shipped build keeps only the silhouette variation and the hue spread.

**Parcel colour (`tools/p27-parcel-recolor.mjs`).** Run once on the pristine Pass 25 parcel meshes (`git checkout abfb22c -- public/replica/v1/parcels`). Keeps the Pass 26 scraped-yard recolour (patchy dry meadow and dark gravel instead of beige pads). Lawn vertices now keep their surveyed colour and structure, polygons paler than the surveyed lawn (the olive "service court" polygon that made the pale-green blotch in the lower-right yard of the Neighborhood aerial) are pulled back toward the lawn mean, and a faint mow-stripe banding (passes about 4.5 m wide, direction changing per 60 m block) plus per-vertex grain is added. Asphalt, drive and kerb vertices get oil-dark wheel lanes, sun-bleached patches and aggregate grain. Geometry, vertex counts and triangle counts are unchanged; the script rewrites `COLOR_0` only and updates `parcels/index.json`.

**Roofs.** The Pass 26 roof recolour was reverted: the architecture tiles are the Pass 25 (`abfb22c`) bytes again. Two blind panels described the recoloured roofs as "flat", "dull" and "washed" next to Main's, and the Square aerial was the clearest loss.

**Walkers (`src/characters/appearance.ts`).** Larger top, trousers and outerwear palettes, a higher chance that a street walker is recoloured, a wider minimum value gap between top and trousers (38 → 52) so the torso/leg split reads, and ±8% stride variation (was ±4%). Heights are untouched and stay inside the 1.5–1.96 m assertion (`tools/characters-runtime.test.mjs` passes).

**Seeded capture mode (`tools/capture-replica-realism.mjs`).** The game's traffic and pedestrian code contains no `Math.random` (only the phone and online modules do), so capture differences came from frame timing, not from an unseeded generator. The script now seeds `Math.random` identically on both builds (init script) and applies one fixed clear-lane rule to every non-staged street camera on both builds: a frame is accepted when no moving ground vehicle (positions sampled 350 ms apart) is within 40 m inside the ±45° view cone or within 9 m of the eye, and at least one active civilian is within 45 m inside the ±50° cone; after 20 samples a clear lane without a civilian is accepted; after 40 samples the last frame is kept and recorded as `laneClear:false`. The decision and attempt count are written to `cameras.json` (`laneAttempts`, `laneClear`, `pedVisible`). Main `76286da` was not modified: the rule only reads the public `?verify` hooks that both builds expose. The staged fixed-resident repeats are unchanged (they pause the clock and stage one walker). The aerial cameras have no rule, so their parked and moving cars are still timing-dependent.

## What was not delivered

- **Rooftop mechanicals, skylights and parking striping.** The Auto Low triangle ceiling is the Pass 26 count (67,899 stationary) and the aerial lot and roof art is baked into shared primitives. Any extra box or stripe is extra triangles, and I found no free budget; vertex colour cannot carry features smaller than the 2–6 m lot triangles. The aerial class mask that already paints stalls and curbs is only used on non-software renderers, so it does not appear in these captures.
- **Mow-stripe subdivision of near front lawns.** Same triangle ceiling; the shipped stripes are vertex colour only and faint from the air.
- **Driveway, curb and hedge detail on near front lawns.** Not changed this pass.
- **Walker pose variety** beyond stride; a taller or shorter spread breaks the 1.5–1.96 m assertion.

## Scores

Final panel: two independent reviewers (separate Sonnet subagents at medium effort, separately randomized A/B order, mapping kept in a private directory outside anything they could read and decoded afterwards; every one of the 76 blind images was SHA-256 hash-checked against the gallery before/after files) scored the same twelve cameras and seven fixed-resident repeats as Passes 24–26 with the same rubric. See [the gallery](../gallery/realism-pass-27/README.md) and [the repeats](../gallery/realism-pass-27/staged/README.md).

| Set | Main | Pass 27 |
| --- | --- | --- |
| 12 cameras, mean of both reviewers | 56.75 | 58.33 |
| reviewer 1 | 57.17 | 58.75 |
| reviewer 2 | 56.33 | 57.92 |
| 7 fixed-resident repeats | 61.14 | 62.07 |

All seven repeats are at or above Main. Ten of the twelve standard cameras are at or above Main. **Two are below Main:** the Crystal Bridges aerial (49.5 → 48.5; reviewer 1 49 → 44, reviewer 2 50 → 53: the first calls the dense forest "uniform, hides terrain", the second prefers it) and the Neighborhood aerial (54.5 → 53.5; reviewer 1 56 → 52, reviewer 2 53 → 55). Both gaps are inside the spread between the two reviewers, but the gate is "at or above Main", so they are reported as failures. The Neighborhood street, the other Pass 26 regression, is now above Main (63.5 → 65.0), and the Square aerial moved from −3.5 in the previous panel to +5.0.

**Panel history (for transparency; only the final panel is the result).** Four panels were run on four states of the art. Absolute levels move 1–2 points between panels and individual views by up to ±5 on near-identical images.

| Panel | Art state | 12 cameras Main → P27 | 7 repeats Main → P27 | Below Main |
| --- | --- | --- | --- | --- |
| 1 (one reviewer) | first full art | 55.25 → 56.75 | 58.71 → 59.86 | 8th aerial 53 → 50, Neighborhood street 63 → 62, repeat Square 57 → 56 |
| 2 | gentler roofs, lawns pulled to one mean, glades, lighter tint | 57.12 → 58.25 | 60.86 → 62.21 | Crystal aerial, Neighborhood aerial 57 → 54.5, Square aerial 59 → 56, Square street, repeats Museum and Square |
| 3 | roofs reverted, original lawns, glades kept, lighter tint | 55.38 → 56.38 | 59.29 → 60.29 | Neighborhood aerial, Square aerial 55 → 51.5, XNA aerial, Neighborhood street 65 → 63.5, Square street, repeats Museum and Neighborhood |
| **4 (final)** | **no glades, original tint range, hue spread only** | **56.75 → 58.33** | **61.14 → 62.07** | **Crystal aerial, Neighborhood aerial** |

Per-view tables for the intermediate panels are in `docs/evidence/pass27/intermediate-panels-summary.tsv`; raw reviewer files are next to it.

## Performance

See [the performance document](REPLICA-REALISM-PASS-27-PERFORMANCE.md).

## Remaining gaps toward 80

The scene sits near 58 on this panel's scale, not 80. The biggest remaining deltas are in the aerials: ground texture at flight height (lawn triangles are 2–6 m and vertex colour cannot carry blade-scale detail; a per-pixel layer would add Auto Low shader work), roof and lot detail (HVAC, skylights, stall markings need triangles the Auto Low budget does not have), the uniform dense forest on the Crystal aerial (the software-scenery density, not this pass's instance variation, is what hides the terrain) and aerial occupancy (parked and moving cars). What I would try next: re-budget the Auto Low triangles (the stationary frame is 67,899 against Main's 91,047) to buy roof mechanicals and lot stripes on near and mid tiles, thin the software forest density at distance per scene rather than per shader, a baked mow-stripe subdivision of near front lawns, and the same clear-lane rule for the aerial cameras (a car-count target).

## Verification

The candidate is the Vercel-style build (`VERCEL=1 vite build`, bundle `index-DybrC-5v`) of the final art, served by `vite preview` on SwiftShader; Main `76286da` is served from its own pre-built `dist` (bundle `index-nftjCMFo`). `tsc --noEmit` and `npm run server:typecheck` are clean. 1,333 Node tests ran (1,332 pass, 0 fail, 1 skipped; `p27-alltests2.log`; 3 of them are the new `tools/replica-pass27.test.mjs`). `npm run test:online` passed 156 of 156 and `verify-replica-package` passed (155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries; 123 near and 126 far architecture GLBs, 84 near and 84 far parcel GLBs — the same counts as Pass 26).

| Browser verification | Result |
| --- | --- |
| Replica parity stages A, B, S | 17, 48 and 8 checks passed |
| Vehicle theft and aircraft (carjacking both sides, locked break-ins, parked model and paint, all 13 flyable aircraft incl. apron planes, bikes, scooters, shuttle, contested ownership) | 35 of 35 passed in the sweep |
| High → Low → High baked-artwork preset switching | 6 checks passed |
| Spawn, respawn, save reload and invite join | 57 checks across 30 cases passed (including the cold lake save camera clearance) |
| Detour opening, solo, co-op | 15, 17 and 10 checks passed |
| Replica ambient, online, lobby UI | 15, 8 and 6 checks passed |
| Default map, interiors, parked input, water, street input | all pass |
| Realism play (`verify-replica-realism-play.mjs`) | **flaky: failed in the sweep, passed on rerun 1 and 3, failed on rerun 2; also failed once against Main `76286da`** |

The realism-play verifier fails in `flightProof` (the stolen Courier must reach speed above 2 m/s, or the plane's taxi speed check) on a timing race in the verifier's own driving and flight steps. It failed on Main in the same function, so it is not caused by this pass, but it is intermittent, not green: 2 of 4 candidate runs passed. Logs: `realism-play.log`, `realism-play-rerun{1,2,3}.log`, `realism-play-main.log` in the work directory.

## Gate

1. All 12 cameras and 7 repeats at or above Main and overall better: **FAIL**. Overall is better (56.75 → 58.33; repeats 61.14 → 62.07) and all seven repeats are at or above Main, but the Crystal Bridges aerial (49.5 → 48.5) and the Neighborhood aerial (54.5 → 53.5) are below Main.
2. Mean and p95 no worse than Main in both orders for stationary, walk and drive: **FAIL as strictly measured** in the gate run (see the performance document; the same-build control misses in half its cells).
3. Longest-frame tail no worse in both orders: **FAIL as strictly measured** (Main first: all three activities miss by one to two buckets; Candidate first: stationary, walk and drive pass).
4. Theft features and content rules: **PASS** (theft 35/35 and every other verifier green except the intermittent realism-play flight proof, which also fails on Main); content rules hold (no new images, text, people or story content, no geometry; Teen rating unchanged).

Because gates 1–3 are not all met, the pull request is a draft.
