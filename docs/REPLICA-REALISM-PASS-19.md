# Replica realism pass 19

Pass 19 starts at `0b3ad47` and compares with Main `76286da`. The performance work tested the combined Pass 15 renderer rollback, compared the WebGL contexts and tested Chromium's low-latency canvas setting. Both controls split by launch order. The pass instead keeps the compact parking batches and skips upward archive roof faces when they stay back-facing throughout the software camera's small cached movement area. [Matched timing, graphics and CPU evidence](REPLICA-REALISM-PASS-19-PERFORMANCE.md)

## Streets and buildings

- The East 8th Street block replaces four mapped buildings in both detailed baked LODs. Detailed shop glass sits in physical recesses with rear walls, varied framing, warm shelves and goods behind the panes. Metal rain covers, separate brick and siding profiles, roofing seams, clerestories and roof equipment distinguish the buildings. The new front apron joins the existing sidewalk, planting, lighting and parking layout. The near tile adds 4,630 triangles and one blended draw. The far tile adds 582 triangles and one opaque draw. Existing collision and door approaches use the survey.
- The Northwest J parcel lifts clear of the overlapping side yard to reveal the archived lawn, its tree shadows and original planting at the walk. The detailed house gains cedar porch courses, slate steps, stone edging, modeled flowers, brick variation and a brighter recessed picture window. Both parcel LODs retain the darker lawn under the trees and use 736 fewer bytes in total.
- Square storefronts gain stepped timber sills, lower panel relief, textile displays and warm interior light. They reuse the existing storefront draw groups, bay anchor points and doorway clearance.
- Crystal Bridges adds modeled coneflowers, Christmas ferns, sedges and bedding seams in the limestone shore. Gold coreopsis continues through the planted bed. The garden-facing brick and recessed gallery glass pick up weathering, reflected trees and more visible framing.

[Content audit](../CONTENT_AUDIT.md#replica-realism-pass-19) · [Credits](../CREDITS.md#replica-realism-pass-19)

## Blind gallery review

Four independent reviewers scored the 12 randomized Ultra pairs against modern realistic open-world scenes. They scored geometry, materials, landscape, lighting and activity equally. Main averaged **53.2/100** and Pass 19 averaged **57.8/100**. Eleven views improved. The driveway rose from 51 to 58, with a visible planted bed, dappled ground and porch detail. Eighth Street rose from 51 to 55 with more varied paving and physically recessed shop windows. The neighborhood street fell from 61 to 60 in the standard capture. The reviewer gave the new trees more credit and scored activity lower. Main's frame showed a pedestrian at the nearest visible corner, where the new frame had an empty sidewalk. A second reviewer tied those frames. A third scored fresh matched captures 61 to 66 with equivalent activity, citing the deeper porches and better-defined trees. The standard score retains the first capture and scores. [12 matched captures and scores, plus the neighborhood repeat](../gallery/realism-pass-19/)

All views are below 80. The street views still have coarse character silhouettes and stiff poses, repeated window layouts beyond the authored shop blocks, and too little activity along long sidewalks. Large roofs still show repeated material, while parking lots and grass at aerial distance lack finer surface detail. The neighborhood walk has sharp bends around parking bays. A next round would fit a whole connected pedestrian corridor with accurate sidewalk joins, varied building fronts and room for ordinary street activity. Bake it into the existing tile levels, set a submission budget, and time an unchanged chase route with and without the corridor before expanding elsewhere. A separate hardware-GPU trace would help isolate whether the long software swap waits also occur on the production graphics path.

## Build and verification

The tested runtime is `5cd011420edca4b8120bd5fe8c5fd73186539da9`. All 20 browser suites passed. Local browser checks use the `VERCEL=1` production build. Invite checks use the same source and a local Worker.

| Check | Result |
| --- | --- |
| Client and server typechecks, `VERCEL=1 npm run build` | Passed |
| All Node tests | 1,312 passed, including the isolated limb and aerial suites |
| `npm run test:online` | 156 passed |
| Archive, doors and parked vehicles | 155 tiles, 310 models, 632 collision groups, 19,367 collision-checked entrances and 233 parked vehicles verified |
| Static Detour, Side Jobs and phone | 55 grounded story anchors, 9 jobs with 22 checkpoints, and 11 phone checks passed |
| Replica parity stages A, B and S | 17, 48 and 8 passed, including saves, traffic, safe cartoon impacts, interiors, scuba, flight and the earned-currency town shop |
| Spawn clearance | 57 passed across 30 cases, including mission, activity, respawn, reload, and invite-join starts |
| Replica co-op Detour | 10 passed, with the same mission result on host and guest |
| Vehicle theft | 31 passed, including both approach sides, both break-in methods, original parked appearance, and stolen XNA and Thaden aircraft in flight |
| Contested online vehicle theft | 4 passed. Both browsers agreed on one shared claim and one driver. |
| Replica online lobby | 8 passed using a local Worker |
| Lobby UI and ambient | 6 and 14 passed, including invite-only UI and synchronized traffic and pedestrians |
| Graphics preset and interior access | 6 passed. High → Low → High preserved the mapped home's floor and the same entry and exit. |
| Solo Detour opening and campaign | 15 and 17 passed, including offline play, cutscene presentation and both endings |
| Map selection | 4 passed, including replica by default, original map override and offline package fallback |
| Replica interiors | Passed for both high schools and the Community Center pool, including the underwater view |
| Parked input, water and street input | Passed. Real controls verified parked takeover, lake swimming and breath, and wanted response to a street action. |
| Replica street and flight gameplay | Passed. Pickups, shop items and wallet activity persisted across districts. A plane and a flying car both took off, steered and landed. |
| Original-map online | 71 passed, including original-map avatars, earned customization and co-op progression |

The first full suite caught a missing gold coreopsis batch and an out-of-space error copying the archive. The gold flowers were restored as original geometry alongside the new coneflowers. The unchanged, commit-pinned suite passed on re-run with enough space for the full copy.
