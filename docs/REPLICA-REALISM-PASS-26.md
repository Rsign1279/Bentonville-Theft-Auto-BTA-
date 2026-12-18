# Replica realism pass 26

Pass 26 continues Pass 25 (`abfb22c`, draft PR #56). Main remains `76286da`. The brief asked first for the two Pass 25 regressions to be fixed (8th Street aerial and the neighborhood views) and then for more honest realism at zero Auto Low runtime cost. Everything below is baked colour data in existing tiles. No draw call, runtime object, shader branch, texture or stream was added, and the Auto Low frame is unchanged.

## What changed

**Root cause of the 8th Street aerial regression.** The pale-tan pads and the pale-green lawn smudge were not produced by the Pass 25 land-cover or lot-edge code. I reverted those files and the pads were still there, and the Pass 24 capture shows them too. A debug build that painted every lawn-coloured parcel vertex magenta and every warm-pale vertex cyan showed that both come from the baked parcel meshes of earlier passes: the "scraped yard" pads of tile `1_0` (a flat `#a0947a` family colour with a smooth interpolated gradient) and the "mown lawn" and "residential lawn" polygons, which cover the photographed terrain with a smooth vertex-colour wash. The ground shader in the capture path never sees them, so shader tuning had no visible effect (I tried it and reverted it).

**Parcel recolour (`tools/p26-parcel-recolor.mjs`).** Rewrites `COLOR_0` only, in all 84 near and 84 far parcel meshes, then re-encodes with the same meshopt filter as the existing pipeline and updates `parcels/index.json`. Warm-pale pad and gravel vertices become a patchy blend of dry olive-straw meadow and dark worn gravel with fine and per-vertex grain and darker wheel lanes. Lawn vertices get a brighter, more saturated base (mean value about 1.0 of the old one, not darker), three scales of value noise, per-vertex grain so the 2–6 m triangles read as blade-scale mottling from the air, sun-cured olive flecks and worn grey-brown soil patches. Geometry, vertex counts and triangle counts are unchanged. The script is not idempotent: run it once on the pristine Pass 25 meshes (`git checkout abfb22c -- public/replica/v1/parcels`).

**Roof recolour (`tools/p26-roof-recolor.mjs`).** The first blind panel flagged "dark flat roofs" and "uniform colour" in the aerials. The script rewrites `COLOR_0` on roof-facing vertices (roof-finish material or upward normals, glazing excluded) in all 123 near and 126 far architecture tiles, lifting the darkest membranes and shingles toward weathered grey and adding block-scale and patch-scale warm/cool variation. Geometry, textures, collision groups, doors and room entries are untouched (the package verifier counts are identical to Pass 25). Also run once on pristine tiles (`git checkout abfb22c -- public/replica/v1/architecture`).

**Aerial field colour (`src/world/replicaAerialLandCover.ts`).** The Pass 25 pasture and soil patches were softened (cured-grass and bare-soil amplitudes roughly halved) and a baked saturation and value stretch about the mean makes crops, pasture and verges read apart at flight height. It is baked once in the existing worker; map size, format and sampling are unchanged.

**What I tried and did not ship.** A wider walker height spread broke the existing 1.5–1.96 m assertion (`tools/characters-runtime.test.mjs`) and was reverted, as in Pass 25. Medium-distance tree crown variety was not attempted: each species has exactly one baked specimen shared by every instance, so a second silhouette needs either another instanced draw per species (Auto Low cost) or new atlas cells, and I could not make that free. Walker poses and silhouettes were not changed. I did not rework the architecture kits for rooftop HVAC variety or parking striping.

## Scores

Final panel: two independent reviewers (separate Sonnet subagents at medium effort, separately randomized A/B order for each, mapping held outside any folder they could read, decoded afterwards) scored the same twelve cameras and seven fixed-resident repeats as Passes 24 and 25 with the same rubric and prompt. See [the gallery](../gallery/realism-pass-26/README.md) and [the repeats](../gallery/realism-pass-26/staged/README.md) for every per-view cell (mean, reviewer 1 / reviewer 2).

| Set | Main | Pass 26 |
| --- | --- | --- |
| 12 cameras, mean of both reviewers | 56.33 | 57.62 |
| reviewer 1 | 56.17 | 56.83 |
| reviewer 2 | 56.50 | 58.42 |
| 7 fixed-resident repeats | 60.29 | 60.64 |

**Not every view is at or above Main.** In the two-reviewer mean the Neighborhood aerial is 56.0 → 53.5 and the Neighborhood street is 64.0 → 63.5. All seven fixed-resident repeats are at or above Main. Both misses are inside the 2–3 point spread between two reviewers on the same pair, but the gate is "at or above Main in every view", so it is reported as failed, not explained away. The reviewers' notes on the Neighborhood aerial are "dark roofs, saturated lawns" and "varied roofs, tidier lots" for Main.

**Panel noise.** I ran three full blind panels on three iterations of the art (`docs/evidence/pass26/intermediate-panel1-scores.tsv`, `intermediate-panel2-scores.tsv`, and the final panel). Absolute levels move 3–5 points between panels (Main's 12-camera mean was 59.6, 58.8 and 56.3), and individual views swung by up to 10 points between iterations whose images differed only slightly (for example the 8th Street aerial: +3.5, −6.5 and +0.5). Part of that is real, because the second panel exposed the grey pads and the dark roofs I then fixed. Part is the traffic: cars are not seeded identically between captures, and the reviewers' own occupancy scores for the 8th Street aerial fell from 8–10 for Main to 6–8 for a capture with fewer visible cars. Only the final panel's numbers are used as the result; the intermediate ones are published so the swing is visible.

## Performance

See [the performance document](REPLICA-REALISM-PASS-26-PERFORMANCE.md).

## Remaining gaps toward 80

The scene sits near 58 on this panel's scale (about 65 on Pass 25's), not 80. Still missing: genuine high-frequency ground detail at flight height (lawn triangles are 2–6 m, so vertex colour cannot carry blade texture, and a per-pixel layer would add shader work Auto Low cannot pay for), tree crown silhouettes (one specimen per species), the dense uniform forest cover that reviewers mark down on the Crystal Bridges aerial, walker poses and silhouettes, and rooftop equipment and parking-lot striping beyond what the architecture kits carry. What I would try next: a second tree specimen per species selected inside the existing instanced draw, a one-off bake of real parcel mow stripes by subdividing only the near front lawns within an Auto Low triangle budget, an architecture kit pass for rooftop mechanical variety, and a seeded traffic capture mode so the occupancy term stops moving between the before and after images.

## Verification

The candidate is the Vercel-style build (`VERCEL=1 vite build`) of the final art, served by `vite preview` on SwiftShader; Main `76286da` was served from its own pre-built `dist`, confirmed by its bundle name (`index-nftjCMFo`). `tsc --noEmit` and `npm run server:typecheck` are clean. 1,330 Node tests ran (1,329 pass, 0 fail, 1 skipped; `p26-alltests2.log`; the first run had one failure that was mine, a widened walker height spread breaking the 1.5–1.96 m assertion, which I reverted). `npm run test:online` passed 156 of 156 and `verify-replica-package` passed (155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries; 123 near and 126 far architecture GLBs, 84 near and 84 far parcel GLBs — the same counts as Pass 25).

| Browser verification | Result |
| --- | --- |
| Replica parity stages A, B, S | 17, 48 and 8 checks passed |
| Vehicle theft and aircraft (carjacking both sides, locked break-ins, parked model and paint, all 13 flyable aircraft incl. apron planes, bikes, scooters, shuttle, contested ownership) | **1 failed sweep, 3 clean runs**: the sweep failed at "The stolen XNA apron plane rolls and climbs with W and Space" after 34 checks; two reruns of this build and one run against Main each passed 35 of 35. Logs `theft.log`, `theft-rerun1.log`, `theft-rerun2.log`, `theft-main.log`. Nothing in this pass touches aircraft, collision or the apron; I treat it as a load-dependent timing flake, but it is intermittent, not green |
| High → Low → High baked-artwork preset switching (collision, floor support, room access) | 6 checks passed |
| Spawn, respawn, save reload and invite join | 57 checks across 30 cases passed in the sweep (see below) |
| Detour opening, solo, co-op | 15, 17 and 10 checks passed |
| Replica ambient, online, lobby UI | 14, 8 and 6 checks passed |
| Default map, interiors, parked input, water, street input, realism play | all pass |

**Spawn camera clearance and the intermittent cold lake save.** Pass 25 saw "cold lake save recovers with a clear camera" fail on this build (eye wall 3.0 m, 29% near-wall rays) and on Main, and pass on Pass 23. This pass it passed in the sweep and in all six extra runs (three against this build, three against Main, box load 8–12), always with eye wall 2.2 m, nearest 3.9 m, median 11 m, 14% near-wall rays, boom 3.4 m (`docs/evidence/pass26/spawn-repeat-runs.tsv`; those six runs stopped later at a port clash with a leftover preview from an earlier pass, after the lake case, so only their lake check counts). Because it also failed on Main in Pass 25 and did not fail at all in seven runs now, I could not reproduce it and could not pin the cause. The failing numbers (a longer boom and a higher wall fraction) fit the camera being placed before the surrounding collision tiles had streamed in, which would make it timing-dependent and independent of the art. It is recorded as unresolved and not specific to this pass. The original-map `verify:online` suite was not rerun because nothing it covers changed.

## Gate

1. All 12 cameras and 7 repeats at or above Main and overall better: **FAIL**. Overall is better (56.33 → 57.62; repeats 60.29 → 60.64) and all seven repeats are at or above Main, but the Neighborhood aerial (56.0 → 53.5) and the Neighborhood street (64.0 → 63.5) are below Main.
2. Mean and p95 no worse than Main in both orders for stationary, walk and drive: **FAIL as strictly measured** (one cell of the first 20 pairs: Main first, stationary mean 42.9 → 44.8 ms); **pass pooled** over 40 pairs per order.
3. Longest-frame tail no worse in both orders: **FAIL** (Candidate first, stationary 450 → 483 ms in the gate run; Main first, driving 300 → 333 ms pooled). The Pass 25 walk-tail misses did not repeat in the gate run, but I found no cause and changed nothing for it.
4. Theft features and content rules: **PASS with one flaky run** (see above); content rules hold (no new images, text or story content, Teen rating unchanged).

Because gates 1–3 are not all met, the pull request is a draft.
