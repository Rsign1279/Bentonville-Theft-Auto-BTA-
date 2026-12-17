# Replica realism pass 24

Pass 24 starts from Pass 23 `daff270` (draft PR #54). Main remains `76286da`. The previous author's unpushed pass 24 attempt was not recoverable, so this pass rebuilds its main idea from the pinned survey: one surveyed commercial block with varied storefronts, eaves and roofs, benchmarked on Auto Low before anything else is expanded.

## What changed

**West Main block.** Six surveyed volumes on the west side of Main Street (`2805` `w1002832523`, `2558` `w912478072`, `2880` `r19175162`, `2881` `r19175163`, `2737` `w912573720`, `2656` `w912541365`) previously had only the generic survey wall treatment. `tools/replica-west-main-block.mjs` gives each its own design: bay width 2.78–4.92 m, ground-floor height 2.96–3.92 m, parapet/coping 0.20–0.62 m, glazing share 0.50–0.66, inset 0.22–0.40 m, a distinct body (brick, stone, siding), distinct trim and glass tones, and one of six roof finishes with its own service court (service racks, cooling terrace or workshop monitors). The kits use the existing surveyed walls, door anchors, floor support and collision, the existing 14 texture images and the existing material families, so there is no new texture, draw group or runtime object. Only tile `0_-1` changed:

| Tile file | Bytes Pass 23 → Pass 24 | Triangles Pass 23 → Pass 24 |
| --- | ---: | ---: |
| `0_-1.glb` (detailed near) | 2,570,136 → 2,634,896 | 142,980 → 147,469 |
| `0_-1.far.glb` | 661,580 → 676,124 | 61,379 → 62,905 |

The rebuild is deterministic: rebuilding `0_-1` without the new kits reproduces the committed Pass 23 file byte for byte, and `-1_-1` rebuilds identically. The kit count assertion in `tools/replica-architecture-bake.test.mjs` is 114 (108 + 6) and a new test checks the six designs differ.

**Not done.** Softening hard aerial lawn and lot edges, tree silhouettes and walker variety were not attempted this pass; the performance investigation and the verification took the available budget, and none of them can be justified on Auto Low without new work there.

## Scores

Reviewers scored blind randomized A/B pairs of all 12 standard cameras and the 7 fixed-resident repeats, the same rubric as Pass 23. Two independent reviewers were used because one reviewer's calibration moves 2–5 points between sessions.

| Set | Main | Pass 24 | Reviewer 1 | Reviewer 2 |
| --- | ---: | ---: | --- | --- |
| 12 standard cameras (overall) | 60.0 | 61.6 | 58.8 → 60.3 | 61.2 → 62.9 |
| 7 fixed-resident repeats (mean) | 63.3 | 63.9 | 62.0 → 62.7 | 64.6 → 65.0 |

Per-view and per-repeat numbers: [gallery](../gallery/realism-pass-24/README.md) and [fixed-resident repeats](../gallery/realism-pass-24/staged/README.md). The overall score improved but **not every view is at or above Main**: Square, 8th Street, Museum, Crystal Bridges (street and aerial), neighborhood aerial, 8th Street aerial, Square aerial, storefront row and the driveway are at or above Main in the mean of both reviewers; **XNA aerial (58.5 → 57.5), Neighborhood street (66.0 → 65.5) and the Museum repeat (64.5 → 64.0) are 0.5–1 below Main**. The XNA aerial pixels differ from Pass 23's capture on 0.23% of pixels, and Pass 23's reviewer had it at 57 → 62, so this is reviewer calibration, not a regression I can attribute to a change; the neighborhood street differs mainly by moving residents. They are still reported as below Main. The largest visible change is in the Square aerial (the West Main block roofs and glazing) and the Museum street.

## Performance

See [the performance document](REPLICA-REALISM-PASS-24-PERFORMANCE.md). The performance gate **missed**: Pass 24 submits the same draws and triangles as Pass 23 and fewer than Main on every Auto Low route, and the means are within ±2 ms of Main, but pooled p95 and the longest frame are worse than Main in several cells in both launch orders, in the same size range as the Main-versus-Main control.

## Remaining gaps toward 80

The scene is still about 62, not 80. Repeated middle-distance wall heights and window layouts remain outside the six West Main volumes and the earlier authored blocks, broad aerial lawns and paved parcels keep hard boundaries and sparse detail, tree leaves read as cards in some medium silhouettes, and walkers have limited poses and plain clothing. What I would try next: extend the same survey-kit approach to the remaining unkitted commercial volumes on the Square approaches and 8th Street (each kit costs roughly 13 KB of near plus far tile data per volume and no Auto Low draws), bake soft lawn-edge variation into the aerial parcel tiles' existing vertex colors, and benchmark each on Auto Low with at least 20 pairs per order before merging because the 8–10 pair gate cannot separate a 1–3 ms effect from SwiftShader presentation noise on a shared box.

## Verification

The candidate is the Vercel-style build (`VERCEL=1 vite build`) of `9affabc`, served by `vite preview` on SwiftShader. `tsc --noEmit` and `npm run server:typecheck` are clean. 1,329 Node tests ran (1,328 pass, 0 fail, 1 skipped), `npm run test:online` passed 156 of 156, and `verify-replica-package` passed (155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries; 123 near and 126 far architecture GLBs, 84 near and 84 far parcel GLBs).

| Browser verification | Result |
| --- | --- |
| Replica parity stages A, B, S | 17, 48 and 8 checks passed (stage B failed once under load, see below) |
| Vehicle theft and aircraft (including two-browser contested ownership) | 35 checks: carjacking from both sides, locked-car break-ins, parked model and paint kept, XNA and Thaden apron flights, one authoritative claim for a contested car |
| High → Low → High preset switching | 6 checks: collision, floor support and door access held |
| Spawn, respawn, save reload and invite join | 57 checks across 30 cases |
| Detour opening, solo, co-op | 16, 17 and 10 checks |
| Replica ambient, online, lobby UI | 15, 8 and 6 checks |
| Default map, interiors, parked input, water, street input | all pass |
| Realism play (shop, blasters, plane and flying car) | pass on the second attempt |

Two verifiers failed once on the shared box and passed on an unchanged rerun: parity stage B ("stolen car drives", average frame 281 ms under load; rerun 48 of 48) and realism play (the flying-car landing assertion; reruns 2 and 3 passed). The original-map `verify:online` suite was not rerun this pass because nothing it covers changed. [Attempt log](evidence/pass24/browser-verification.tsv)
