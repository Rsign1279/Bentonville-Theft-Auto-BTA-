# Replica realism pass 23

Pass 23 starts from Pass 22 `0056cc2`. Main remains `76286da`.

## 8th Street

The fixed 8th Street view in Pass 22 scored 54 → 50 in the naturally occupied frame and 48 → 52 in the staged repeat. The turquoise bicycle and bench agree in position in both builds. In the natural Pass 22 capture a yellow-clad walker crosses the bicycle and seating in projection. In Main the walker is farther to the right, visibly clear of those objects. A second Pass 22 walker is also closer on the right path. The matched repeat puts resident 6 at (1361.036, 43.818328857421875, −20.034), yaw 3.11, at simulation time zero in both arms, clear of the bike. The bench, planter and parked vehicles remain visible.

This was also a material difference. Main has smaller, sharper concrete stipple and stronger window rails. Pass 22 has larger staggered pours and warmer storefronts with stocks and shelves. Decoded RGB differences in the pavement and storefront crop persist in the fixed-resident repeat. Walker overlap explains a change in scene readability but cannot account for the full ranking difference.

The new detailed paving uses stronger world-space saw cuts, fine broom texture, beveled sandstone joints and distance-filtered aggregate. It reuses the existing samples and geometry. The photographed market row is surveyed volume 5581, `w912506767`, in tile `1_0`. Its detailed near bake now has distinct bay widths, sill heights and transoms, and deeper-looking glazing, rails and shelves. The doorway and the original facade chart stay in their mapped positions.

## Residential driveway

The older staged photos show 47.18% → 10.70% green-dominant coverage above the hip roof. The right lawn's mean display luma rises from 53.77 to 86.31 and the paved drive edge rises from 36.23 to 76.08, on a 0–255 scale. The dominant mapped red maple is at (−797, 33.513, −1223), 6.69 m from the fixed camera. The canopy code assigns it 4.25 m of pedestrian headroom. Its additional modeled fork lift could move foliage another 1.57 m upward. Pass 23 retains the mapped clearance and the lifted interior fork. Outer leaves hang lower and spread on the shaded verge. The same foliage deformation drives visible geometry and shadow depth. Curved terminal sprays soften the middle-distance packets without adding a draw or increasing the vertex count. The compact software trees keep their existing shape.

The new fixed-resident frame scored **58 → 66**. Green coverage over the hip roof is now 64.64%. Lawn luma is 44.47, and the driveway edge is 36.86. The reviewer found a fuller crown with visibly connected shade from lawn to drive. The original fixed camera and the exact resident's position, facing and simulation time match Main. [Driveway crop measurements](evidence/pass23/driveway-pixels.tsv)

## Museum

The staged Museum reviewer preferred Main's side-street masonry and sash definition. The affected row is surveyed `w912478085` west of the Terry Block, on tile `0_-1`. It now uses separate stone sills and lintels, lined-up brick courses, varied daylight glazing and recessed shade panels within the surveyed elevation. The Terry café uses the existing interior bounced-fill attribute for display furnishings. The glass and doorway keep their original depth behavior.

| Detailed near tile | GLB bytes | Triangles | Draw primitives | Embedded images |
| --- | ---: | ---: | ---: | ---: |
| Square and Museum `0_-1` | 2,562,040 → 2,570,136 | 142,352 → 142,980 | 54 → 54 | 14 → 14 |
| 8th Street `1_0` | 1,395,108 → 1,395,648 | 77,460 → 77,484 | 51 → 51 | 14 → 14 |

Both far-file digests are identical to Pass 22. The detailed near files retain all embedded image payload sizes. The base archive, entrances and collision remain pinned. [Asset credits](../CREDITS.md#replica-realism-pass-23)

## Second 8th Street art round

The first blind 8th Street reviews still preferred Main. The regular pose was **62 → 60**, and the fixed-resident pose was **48 → 47**. Reviewers recognized the new concrete variation and deeper color through the storefront windows. Main's cream surrounds gave its opposite storefronts clearer scale and separation. The natural Main frame also had more visible pedestrian activity.

The second near bake gives the four west-facing bays of the existing commons four different cantilevered metal shades. Their projections are 0.72–0.95 m, with different fascia depths and subdued tenant colors. They sit above 2.55 m of surveyed clearance and avoid the door span. The detached bake adds 24 triangles and 504 bytes in the near GLB. Its 51 primitives, embedded texture hashes and far-file hash match the initial Pass 23 bake.

The final blind pair scored **49 → 53** at street level, **48 → 51** in the fixed-resident view and **51 → 52** from the air. That reviewer found the mottled pavement, fuller crown and varied displays more plausible, while Main retained stronger cream lintels. An airborne retake used the same preceding camera to match resident tile IDs and LODs before it was scored. The other ten standard views and six repeats use the original Pass 23 captures. Their resident tile lists exclude the changed model for near `1_0`. The comparisons are blind paired judgments. Reviewers calibrate the absolute scale independently, so the first and second round totals have different baselines. [Final visual comparisons](../gallery/realism-pass-23/README.md) · [Fixed-resident captures](../gallery/realism-pass-23/staged/README.md)

## Realism and remaining work

The final standard average is **54.8 → 59.8**. Every standard view and all seven fixed-resident repeats score above their paired Main images. The largest gains come from the Museum glazing and masonry, the restored driveway canopy and shade, the Crystal Bridges landscape and the neighborhood's street and lot definition.

The scene still falls short of 80. Repeated wall height and window layouts dominate the middle distance. Broad aerial lawns and paved parcels retain hard boundaries and sparse detail. Tree leaves still read as cards in some medium silhouettes, and walkers have limited poses and plain clothing geometry. The next visual approach worth testing is one complete surveyed commercial block with varied eaves and storefront positions, distinct lot-specific materials, and a controlled bake budget. A hardware presentation trace would also help distinguish the software rasterizer's contribution to the remaining frame tails.

## Verification

The final packaged build and full verification use `4bf9b6c`. Both typechecks and the Vercel-style build passed. The offline and online builds each verified 1,408 public files. The archive verify checks all 155 tiles, 632 collision groups, 19,367 mapped entrances and 61,087 room entries. The static gameplay suite also checked 233 parked vehicles, 55 grounded Detour anchors, nine side jobs and 22 checkpoints.

All 1,328 Node checks and 156 online unit checks passed on the selected build. The initial build’s general run had one archive-hosting failure because the temporary output exceeded the available workspace disk. The same three-check hosting suite passed unchanged with a RAM-backed temporary directory. [Final static receipts](evidence/pass23/unit-verification-final.tsv) · [Initial run and retry](evidence/pass23/unit-verification.tsv)

| Browser verification | Result |
| --- | --- |
| Replica parity stages A, B and S | 17, 48 and eight checks passed |
| Spawn, respawn, save reload and invite join | 57 checks passed across 30 cases |
| High → Low → High | Six checks passed, including home entry and exit, collision and floor support |
| Vehicle theft and aircraft | 31 checks passed, including both approach sides, locked choices, model and paint, and takeoff from XNA and Thaden |
| Contested ownership | Four two-browser checks passed |
| Detour opening and co-op | 15 and 10 checks passed |
| Detour solo | 17 checks passed on the third unchanged run |
| Replica ambient, invite lobby and lobby UI | 14, eight and six checks passed |
| Default map, interiors, parked vehicle input, swimming, street activity and flight | All six suites passed |
| Original-map online | 71 checks passed |

All 20 browser suites passed. The solo Detour campaign and both endings passed on each attempt. Its rain draw assertion missed on the first two runs, with 47 festival draws against baselines of 46 and 45. The fresh Pass 22 control recorded 44 festival draws against 47, and the third Pass 23 run matched its 47-draw baseline. The verifier and its draw budget stayed the same. The live chase varies between runs, so the successful rerun leaves the reproducibility of the draw assertion open. [Browser attempts](evidence/pass23/browser-verification.tsv) · [Rain fixture comparison](evidence/pass23/detour-rain-draws.tsv)
