# Replica realism pass 21

Pass 21 starts at Pass 20 `9bb4cbb` and compares against Main `76286da`. The selected runtime is `2063ee3`.

## Changes visible in the gallery

- Four A Street Promenade buildings keep their surveyed outlines, entrances and collision volumes. The detailed tiles give those buildings individual roof courts, roof monitors, glazing depths and colors. Stone paving and planting edges follow the existing mapped promenade. The closer aerial pair holds 370 draws and 20 resident tiles on both builds. [Closer Pass 20 comparison](../gallery/realism-pass-21/#changes-since-pass-20)
- The southern 8th Street cut uses gray aggregate, warm compacted soil, irregular spread cuts and a diagonal service turnout. The northern service access and surveyed ground elevations stay in place.
- Five XNA hangars have distinct silhouettes, recessed sectional doors, glazing rhythms and metal finishes. The same five mesh batches cover the apron buildings. The runway, taxi clearances, aircraft stands and parking ownership stay in place.
- Auto Low omits only far terrain outside the existing guarded viewport and shallow upward roof faces that prove back-facing throughout the cached eye volume. It keeps original index order for flight and higher settings and leaves underwater surface visibility under the stream’s control. Ground support and collision use the surveyed archive.

[Asset credits](../CREDITS.md#replica-realism-pass-21) · [Matched gallery](../gallery/realism-pass-21/) · [Bisection and qualification](REPLICA-REALISM-PASS-21-PERFORMANCE.md)

## Art budgets

| Detailed tile | Prior triangles | New triangles | Prior bytes | New bytes | Primitives and textures |
| --- | ---: | ---: | ---: | ---: | --- |
| Promenade architecture near | 142,757 | 142,037 | 2,565,592 | 2,556,976 | 54 / 14 throughout |
| Promenade architecture far | 61,217 | 61,141 | 657,516 | 657,284 | 6 / 2 throughout |
| Promenade parcels near | 29,608 | 30,109 | 819,956 | 830,676 | 1 / 1 throughout |
| Promenade parcels far | 14,936 | 15,196 | 327,432 | 332,796 | 1 / 0 throughout |
| 8th Street parcels near | 57,822 | 58,283 | 1,530,276 | 1,536,000 | 1 / 1 throughout |
| 8th Street parcels far | 26,846 | 27,024 | 576,332 | 578,240 | 1 / 0 throughout |

The new baked scenery uses the same packed textures and texture dimensions. Auto Low retains zero streamed requests for the detailed tile artwork, rich characters and rich vehicles on the qualified routes.

## Driving performance

The mounted-only path uses the archive parked-car buffers for ground driving and compact parked draws on foot. In the complete matched Auto Low comparison against Main, both launch orders improved driving mean and p95 and held keyboard walking within the gate. Main-first stationary p95 rose from 100.0 to 116.7 ms, so the PR stays draft. The extra High chase probe kept the Square arcade in view and improved driving p95 in both orders, with slightly higher means in those small software-rendered samples. [Five rollback variants, two qualification rounds, buffer probes and all paired timing results](REPLICA-REALISM-PASS-21-PERFORMANCE.md)

## Build and verification

| Check | Result |
| --- | --- |
| Client and server typechecks | Passed |
| `VERCEL=1 npm run build` | Passed on the selected runtime after moving the public copy to RAM-backed storage. The workspace filesystem ran out of space on the first build. |
| Node suite | 1,305 general, 9 limb timing and 7 aerial timing tests passed. |
| `npm run test:online` | 156 passed. |
| Replica archive and mapped doors | 155 tiles, 310 LOD GLBs, 632 collision groups, 19,367 entrances and 61,087 room entries verified. |
| Mapped parking, Detour and side jobs | 233 parked vehicles across five models, 55 Detour anchors, nine side jobs and 22 surveyed checkpoints verified. |
| Replica browser parity A, B and S | 17, 48 and 8 checks passed. |
| Spawn clearance | 57 checks across 30 cases passed, including mission and activity starts, a saved floor, and a real invite join. |
| Theft and ownership | 31 offline and 4 contested-ownership checks passed. Both approach sides and break-in choices kept the vehicle model and paint. XNA and Thaden apron aircraft took off under real controls. |
| Detour and replica online | 15 opening, 17 solo and 10 co-op checks passed. Replica lobby, lobby UI and ambient synchronization passed 8, 6 and 14 checks. |
| Original-map online | 71 checks passed on the unchanged verifier in isolation. The concurrent run missed the timed host walking assertion. |
| Preset switching | 6 High → Low → High checks passed, including input-driven entry, exit, collision and floor support at the same home. |
| Other browser coverage | Default map, interiors, parked-input, water, street-input and realism-play passed. All 20 distinct browser suites passed. |

[Node and static verification receipts](evidence/pass21/node-verification.tsv) · [Browser results, including retry](evidence/pass21/browser-verification.tsv)

## Visual review

Four reviewers independently scored the 12 randomized camera pairs. The mean rose from **50.7 to 53.6 out of 100**. Ten views improved, 8th Street street level tied, and the standard driveway view fell from 60 to 58. The driveway reviewer gave Pass 21 one point less on materials and one point less on occupancy. Both images retain the porch and shaded lawn. Pass 21 keeps the porch, planting bed and pavement appearance from Pass 20; across the lower sidewalk and verge crop, the two Pass 20 and Pass 21 images differ by 0.29 intensity levels per channel on average on the 0–255 scale.

Fresh matched captures add a second read. The Museum repeat scored 51 → 53 and the driveway repeat scored 56 → 58. The driveway reviewer preferred the gabled neighbor and driveway pedestrian in Pass 21. Pedestrian placement still varies in the repeat, so the original 60 → 58 stays visible. Eleven standard views hold, and the standard driveway misses the visual gate. [Per-view scores and matched repeats](../gallery/realism-pass-21/)

The renders remain well below 80. Much of the aerial frame still shows repeated roof finishes, generic rear walls, broad lawns and lightly occupied parcels. At street level, bright glazing edges, repeated pavement panels, coarse foliage silhouettes and stiff pedestrian poses limit the scene. The next art change worth measuring is a complete larger commercial block with individual facade bays and roof materials, backed by baked lot surfaces that stay legible in flight. Close street foliage and pedestrian rigs need changes to their underlying models and movement.
