# Replica realism pass 25

Pass 25 starts from Pass 24 `c48a9b5` (draft PR #55). Main remains `76286da`. The brief asked for a visible jump toward 80 using only baked detail at zero Auto Low runtime cost. What this pass delivers is smaller than that: **a measured gain of about 1.5 points** (63.3 → 64.8 on the twelve standard cameras), not 80. Every change is baked texel or table data; nothing adds a draw call, a runtime object, a shader branch or streaming.

## What changed

**Lot boundaries (`src/world/replicaAerialSurfaces.ts`).** The aerial and ground surface atlas drew an unbroken dark outline around two thirds of the residential parcels. Each side now gets its own treatment chosen from the vertex position: nothing, a soft shaded edge, a clipped hedge or an open rail. The atlas keeps the same ink classes, so the shader decodes it unchanged. Mapped parking lots also get a worn curb-and-gutter band where the asphalt meets turf.

**Pasture and airfield terrain (`src/world/replicaAerialLandCover.ts`).** The baked land-cover map gained irregular patches of long grass, sun-cured grass and bare soil between the fields, and a pale gravel-and-dirt shoulder along the runway and apron edges that frays into darker weedy turf. It is baked once in the existing worker; the map size, format and sampling are unchanged. XNA aerial is the clearest visible effect (shoulders along the runway and apron, yellow cured patches among the pastures).

**Walker palette (`src/characters/appearance.ts`).** The everyday tops, trousers, outer layers and shoes lists grew from 18/10/8/7 to 30/17/15/10 colours (teal, mustard, rust, plum, olive, lavender, forest, navy and similar), still muted toward real fabric by the existing `mute` step and still separated by value. Appearance stays a pure function of the seed. Height variation was left at ±4.5% because a wider spread broke the existing 1.5–1.96 m assertion.

**Northwest houses (`tools/replica-neighborhood-kits.mjs`).** Fourteen ordinary house volumes near the neighborhood cameras that had only the generic residential profile now carry their own siding, brick or stone body, trim, frame and glass tone, shingle colour, eave and bay rhythm. Only tile `-1_-1` was rebuilt (near 1,472,284 → 1,609,176 bytes; far 377,976 → 415,124 bytes); `index.json` carries the new hashes. The kit count assertion in `tools/replica-architecture-bake.test.mjs` is now 128 and a new test checks the fourteen designs differ.

**What I checked and did not change.** I listed every surveyed volume within 130–140 m of the Square, Museum, Storefront Row, 8th Street and Crystal Bridges cameras (`/workspace/bta-pass8-work/p25/list.mjs`). Every commercial building there already has an authored kit from earlier passes; the only unkitted volumes are protected landmarks and a few homes, so a further West Main style block would have nothing left to attach to. Medium-distance tree crowns were not changed: the crowns are baked atlas cells with per-species palettes and I found no tonal or shape change that was visibly better and free, so I left them. Walker poses and silhouettes were not changed either.

## Scores

Two independent reviewers (separate subagents on Sonnet, medium effort, separately randomized A/B order for each, mapping held outside any folder they were told to read) scored the same twelve cameras and seven fixed-resident repeats as Pass 24, same rubric. Cells are the two-reviewer mean (reviewer 1 / reviewer 2).

| View | Main | Pass 25 |
| --- | --- | --- |
| Crystal Bridges aerial | 58 (59 / 57) | 59.5 (60 / 59) |
| 8th Street aerial | 61.5 (60 / 63) | 59 (58 / 60) |
| Neighborhood aerial | 61.5 (61 / 62) | 64.5 (63 / 66) |
| Square aerial | 62 (63 / 61) | 63.5 (60 / 67) |
| XNA aerial | 58 (59 / 57) | 58.5 (58 / 59) |
| Crystal Bridges street | 60 (61 / 59) | 65.5 (68 / 63) |
| 8th Street | 65 (65 / 65) | 65.5 (66 / 65) |
| Museum | 65.5 (66 / 65) | 68 (69 / 67) |
| Neighborhood street | 70.5 (74 / 67) | 70.5 (73 / 68) |
| Residential driveway | 65 (67 / 63) | 69.5 (71 / 68) |
| Square street | 64.5 (66 / 63) | 65.5 (67 / 64) |
| Storefront row | 68 (69 / 67) | 68 (69 / 67) |
| **Overall (12 cameras)** | **63.29** (64.17 / 62.42) | **64.79** (65.17 / 64.42) |

| Fixed-resident repeat | Main | Pass 25 |
| --- | --- | --- |
| Crystal Bridges | 59.5 (61 / 58) | 65 (68 / 62) |
| Residential driveway | 66.5 (68 / 65) | 68 (69 / 67) |
| 8th Street | 64 (65 / 63) | 64.5 (66 / 63) |
| Museum | 68.5 (69 / 68) | 68.5 (69 / 68) |
| Neighborhood street | 70 (73 / 67) | 69.5 (72 / 67) |
| Square street | 66 (67 / 65) | 66 (68 / 64) |
| Storefront row | 66.5 (68 / 65) | 66.5 (68 / 65) |
| **Mean of 7** | **65.86** (67.29 / 64.43) | **66.86** (68.57 / 65.14) |

[Gallery](../gallery/realism-pass-25/README.md) · [seven repeats](../gallery/realism-pass-25/staged/README.md) · [raw reviewer scores](evidence/pass25/reviewer1-raw.tsv) / [reviewer 2](evidence/pass25/reviewer2-raw.tsv)

**Below Main in the two-reviewer mean:** 8th Street aerial 61.5 → 59; Neighborhood street (fixed-resident repeat) 70 → 69.5. Both differences are inside the 2–3 point swing between two reviewers on the same pair, and the XNA aerial, which the brief singled out, is now above Main (58.0 → 58.5), but they are reported as misses of the "every view at or above Main" gate, not explained away. The reviewers' absolute scores run about 2–4 points higher than Pass 24's panel (Main scored 60.0 then and 63.3 now), so only the before/after pairs within this panel are comparable, not the absolute levels across passes.

## Performance

See [the performance document](REPLICA-REALISM-PASS-25-PERFORMANCE.md). Over 20 valid pairs per launch order, pooled mean and p95 are no worse than Main in all six scenario/order cells; the longest frame is worse for the keyboard walk in both orders (433 → 500 ms, 467 → 600 ms), which the same-build Main-against-Main control (433 → 583 ms) shows is within noise but is still a miss against the strict gate. Auto Low draws and triangles stay at or below Pass 24 and below Main. A CPU profile and per-draw timing show the Auto Low frame is dominated by SwiftShader presentation, not by anything this content changes.

## Remaining gaps toward 80

The scene sits near 65, not 80. Still missing: genuine high-frequency ground detail at flight height (the land-cover and parcel maps are low resolution, and a per-pixel detail layer would add shader work that Auto Low cannot pay for), fuller and more varied medium-distance tree crowns (needs new crown geometry or atlas cells, which adds triangles or bake time), additional walker poses and silhouettes, and mid-distance building massing beyond the authored kits (more distinct volumes rather than more kits). What I would try next: a second, higher-resolution land-cover bake limited to the aerial cameras' footprint, per-species crown cell variants in the tree atlas with a measured bake-time budget, and a larger pose set in the baked walker clips, each benchmarked on Auto Low with at least 20 pairs per order.

## Verification

The candidate is the Vercel-style build (`VERCEL=1 vite build`) of `de3e6a7`, served by `vite preview` on SwiftShader. `tsc --noEmit` and `npm run server:typecheck` are clean. 1,330 Node tests ran (1,329 pass, 0 fail, 1 skipped; log `p25-alltests2.log`; the first full run had two failures that were mine, a 1.96 m height assertion broken by a wider height spread which I reverted, plus the dependent planted-foot test), `npm run test:online` passed 156 of 156 and `verify-replica-package` passed (155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries; 123 near and 126 far architecture GLBs, 84 near and 84 far parcel GLBs).

| Browser verification | Result |
| --- | --- |
| Replica parity stages A, B, S | 17, 48 and 8 checks passed (stage B failed once at "stolen car drives" under box load, speed 0.0, and passed unchanged on rerun, as in Pass 24) |
| Vehicle theft and aircraft (carjacking both sides, locked break-ins, parked model and paint, all 13 flyable aircraft incl. apron planes, bikes, scooters, shuttle, contested ownership) | 35 checks passed |
| High → Low → High preset switching (collision, floor support, room access) | 6 checks passed |
| Spawn, respawn, save reload and invite join | 57 checks across 30 cases passed on two of four runs against this build; see below |
| Detour opening, solo, co-op | 15, 17 and 10 checks passed |
| Replica ambient, online, lobby UI | 15, 8 and 6 checks passed |
| Default map, interiors, parked input, water, street input, realism play | all pass |

**Spawn verifier flake.** The "cold lake save recovers with a clear camera" case failed in the first sweep and a first rerun of this build (eye wall 3.0 m, 29% near-wall rays, boom 3.6 m), and in a run pointed at the Main preview (identical numbers), so it is not specific to Pass 25. A run against the Pass 23 preview and two further runs against this build passed all 57 checks (eye wall 2.2 m, 14% near-wall rays, boom 3.4 m). The failing runs placed the camera with a longer boom, which fits an unsettled camera on a box at load 10–20. I could not pin the cause, so the verifier outcome is recorded as intermittent rather than green. Logs: `p25-verify/spawn.log`, `spawn-rerun1.log`, `spawn-main.log`, `spawn-p23.log`, `spawn-rerun2.log`, `spawn-rerun3.log`. The original-map `verify:online` suite was not rerun because nothing it covers changed.

