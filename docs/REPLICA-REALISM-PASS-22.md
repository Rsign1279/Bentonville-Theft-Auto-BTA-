# Replica realism pass 22

Pass 22 starts from Pass 21 `60255a2`. The verification baseline is Main `76286da`.

## Driveway diagnosis

Main's Pass 20 and Pass 21 driveway JPEGs are byte-identical. The two after images use the same eye, target, hour and internal 896 × 503 drawing size. Between those images, the foreground walk and verge changed by 0.255, the right lawn by 0.548, and the brick facade by 0.945 intensity levels per channel on a 0–255 scale. The porch pedestrian crop changed by 28.323. The Pass 20 walker faces the street mid-stride. In Pass 21 the walker turns toward the porch, showing their bag. Main's older capture has the walker closer to the camera on the left.

The upper-right canopy differed by 5.934 between Pass 20 and 21 and by 32.887 between Main and Pass 21. Both after frames already show the same smaller crown edge above the hip roof. Pass 21 left its Ultra foliage code and the driveway's architecture and parcel files alone. In two captures of the **same Main build**, the upper-right canopy differed by 6.915 and the lower driveway and verge by 0.246. The walker also moved to the edge of the frame. Probe progress and mounted artwork differed in the older captures. Main loaded three nearby architecture and parcel pairs, Pass 20 loaded two, and Pass 21 loaded four. The fresh Main capture loads all four. The captured changes reflect inherited art, actor timing, foliage movement and differing capture readiness.

The driveway art now has a wide uninterrupted center picture pane with two smaller side sashes, a framed porch lantern and fuller folded leaves in the existing foundation bed. These additions use the detailed facade batch. The shaded lawn, porch, parking, surveyed floor, doorway and tree footprint are retained. The capture tool can warm the artwork, use the existing verification hooks to hold a native pedestrian at a known position, and check its surveyed floor and exact yaw on both builds. The standard camera stays fixed throughout. [Pixel audit](evidence/pass22/driveway-pixels.tsv) · [Input and residency receipt](evidence/pass22/driveway-inputs.tsv)

The first fully loaded 8th Street capture was rejected because resizing reapplied the review pose to the avatar at the lens. The retake returns the avatar behind the unchanged camera and checks its position before scoring.

## Commercial block and public realm

The replacement envelopes and parcel finishes follow the public survey. The larger commercial strips use varied roof tones, recessed glazing with different bay rhythms, and covered roof equipment. The ground bake creates irregular pavement repair and planted boundaries on broad commercial and low-contrast residential sites. Shop displays remain behind their glass. The glass uses darker gaskets and softer grazing reflection while its original blend and depth behavior keeps the display interiors visible. Larger staggered pours and lower-contrast joints sit in the existing detailed concrete program. No new image sources or textures were introduced.

| Standard aerial | Architectural change | Ground treatment |
| --- | --- | --- |
| Square | Six refitted envelopes behind the arcade and along the northwest service row. Roof finish shifts are most visible on the large gray roof in the lower-left quadrant and across the northwest roof run. | Service courts, asphalt repairs, civic planting and parking boundaries. |
| 8th Street | Four new fits along the background office and food-service row. Four existing market and workshop envelopes gain differentiated roof courts and bay rhythms. | Drainage edges, service aprons and grass types around the southeastern parcels. The broken gravel earthworks remain. |
| Neighborhood | Eight new retail envelopes across the far two commercial clusters, with different glazing widths and roof equipment. | Distinct back lawns, planting bands and a gravel shed apron. The 76 driveway-area triangles in each LOD match Pass 21 exactly in position and color. |

The commercial bake adds 367,328 bytes across ten files. The parcel treatment adds 70,120 bytes across six files. Every updated file preserves the original embedded texture bytes and primitive count. All six parcel files retain one draw per tile LOD. None of these assets are requested during the matched Auto Low scenes. [Art and survey credits](../CREDITS.md#replica-realism-pass-22)

| Tile and LOD | Triangles | Primitives | Bytes | Textures | Blended primitives |
|---|---:|---:|---:|---:|---:|
| 0_-1 near | 142,037 → 142,352 | 54 | 2,556,976 → 2,562,040 | 14 (same image bytes) | 1 |
| 0_-1 far | 61,141 → 61,379 | 6 | 657,284 → 661,580 | 2 (same image bytes) | 0 |
| 1_-1 near | 64,567 → 66,008 | 52 | 1,318,552 → 1,340,404 | 14 (same image bytes) | 0 |
| 1_-1 far | 16,897 → 17,289 | 12 | 252,148 → 256,244 | 2 (same image bytes) | 0 |
| 1_0 near | 72,445 → 77,460 | 51 | 1,323,664 → 1,395,108 | 14 (same image bytes) | 1 |
| 1_0 far | 24,965 → 27,183 | 25 | 330,316 → 354,356 | 2 (same image bytes) | 0 |
| -1_-1 near | 65,975 → 74,647 | 72 | 1,337,020 → 1,472,284 | 14 (same image bytes) | 0 |
| -1_-1 far | 22,319 → 25,871 | 12 | 340,824 → 377,976 | 2 (same image bytes) | 0 |
| -1_-2 near | 62,542 → 65,410 | 56 | 1,234,560 → 1,280,648 | 14 (same image bytes) | 0 |
| -1_-2 far | 22,692 → 24,378 | 20 | 371,032 → 389,064 | 2 (same image bytes) | 0 |

| Detailed parcel | Triangles | Bytes | Primitives |
| --- | ---: | ---: | ---: |
| Northwest J near | 41,758 → 42,823 | 1,024,876 → 1,037,056 | 1 |
| Northwest J far | 19,444 → 19,960 | 419,016 → 423,328 | 1 |
| Square near | 30,109 → 31,091 | 830,676 → 850,460 | 1 |
| Square far | 15,196 → 15,923 | 332,796 → 343,020 | 1 |
| 8th Street near | 58,283 → 59,914 | 1,536,000 → 1,553,464 | 1 |
| 8th Street far | 27,024 → 27,718 | 578,240 → 584,396 | 1 |

## Performance evidence

The prior stationary miss was inside the Main-versus-Main variation. The eight-pair-per-order exact Pass 21 recheck passed stationary mean and p95 in both orders. Neither the far-only rollback nor restoring sloped roof geometry showed a repeatable gain over the shipping culling path. Pass 22 retains that path and the Pass 21 mounted parking change. [Per-pair stationary p95, render probes, longest-frame comparisons, and exact qualification](REPLICA-REALISM-PASS-22-PERFORMANCE.md)

The corrected build held stationary and driving p95 with Main first. With Pass 22 first, stationary p95 and the driving mean and p95 rose. Keyboard walking missed in both orders. The persisted culling and parking paths use the same Low geometry as Pass 21. Both Pass 22 timing batches and the Main control are retained. The strict gate missed, so the PR remains draft. [Qualification and all accepted and excluded runs](REPLICA-REALISM-PASS-22-PERFORMANCE.md#corrected-pass-22-qualification)

## Verification

The corrected runtime is `212a4a0`. The first integrated Node run caught two existing storefront depth requirements. The correction restored the original transparency and depth behavior and kept the separate reflection and gasket adjustments. All existing assertions remained intact. The exact build, full unit suite, and matched performance run were repeated after that correction.

| Check | Corrected runtime result |
| --- | --- |
| Client and server typecheck | Passed |
| `VERCEL=1 npm run build` | Passed. Verified all 1,408 public files against the runtime commit. |
| Node suites | 1,309 general, nine limb timing, and seven aerial timing tests passed. No skips. |
| Online tests | 156 passed. No skips. |
| Replica archive | 155 tiles, 310 base GLBs, 632 collision groups, 19,367 mapped entrances and 61,087 room entries verified. |
| Entrance, parking and story checks | 233 parked vehicles across five models, 55 grounded Detour anchors, nine side jobs and 22 checkpoints verified. |

| Replica parity and spawn | 17 / 48 / 8 parity checks. 57 spawn checks across 30 cases, including real invite join and guest save floor. |
| Graphics preset switches | Six browser checks preserve the same mapped home's collision, floor support and door access across High → Low → High. |
| Theft and flight | 31 offline checks and four contested two-browser checks. Both approaches, break-in choices, paint and model, and XNA and Thaden flights. |
| Detour | 15 opening, 17 isolated solo and 10 co-op checks. The first solo attempt timed out while Ultra captures were running. The unchanged verifier passed in isolation. |
| Replica lobby and ambient | Eight lobby, six lobby UI and 15 ambient checks. |
| Original-map online | All 71 browser checks passed in isolation. |
| Additional replica browser checks | Default and fallback, the two school and community center interiors, vehicle input, lake swimming and dry exit, street interactions, plane and flying-car takeoff and landing. |

[Static test receipt](evidence/pass22/node-verification.tsv) · [Browser verification and retry receipt](evidence/pass22/browser-verification.tsv)

## Blind visual review

The 12 standard views averaged **50.5 → 54.4**. Eleven improved. The residential driveway improved from **55 → 63** after both captures reached full artwork readiness. At street-level 8th Street, realism fell from **54 → 50**. The blind review cited softer paving and storefront definition, coarser visible tree silhouettes, and a walker overlapping the bicycle. The standard score remains in the review alongside the staged comparisons.

The strongest directly visible Pass 22 changes are the Square and 8th Street aerial service courts and roof runs, the neighborhood aerial lot boundaries and tree planting, the softened shop windows and readable display stock, and the wider driveway glazing and planting bed. Crystal Bridges woodland and the XNA hangars reuse earlier passes on this branch. Their gains here are scored against Main `76286da`.

The 80-point target remains out of reach for these captures. Close and medium-distance trees still rely on recognizable card shapes. Walkers have limited silhouette and gait variety. Large roofs and the facade rhythm beyond the modeled strips remain repetitive. Close 8th Street needs a sharper concrete treatment with finer physical grit and irregular pour breaks. The next geometry change worth measuring is a second complete street block with varied eave heights, distinct storefront divisions and lot-specific service surfaces. Benchmark that block separately before increasing coverage. The existing roof and parcel bakes remain outside the matched Auto Low draw path, and the corrected timing misses are tracked independently of the detailed art.

[Standard captures and scores](../gallery/realism-pass-22/README.md) · [Reviewer evidence](../gallery/realism-pass-22/review-notes.tsv)

The published capture metadata records fixed eye and target, lighting hour, resident tile IDs and LODs, internal size, artwork coverage, and per-frame submission counts. Eleven archived Main frames already met the full artwork check. The fresh Main driveway capture and all twelve Pass 22 captures mounted every indexed architecture and parcel entry for the selected tiles. The capture runner buffered the published artwork in memory after verifying its bytes and digests to avoid local server timeouts under SwiftShader. It did not replace shaders, materials or simulation code.

### Matched driveway repeat

Both frames in the repeat place resident 6 at `(-798.4, 33.373565673828125, -1230.38)` on the mapped approach, yaw 1.65, simulation time zero, with all four nearby architecture and parcel pairs mounted. The independent repeat reviewer scored Main **59** and Pass 22 **54**. Main had more foreground canopy, deeper connected shade and a visible bin. Pass 22 had the more articulated neighbor gable, clearer porch and wider center pane. Main's lead remains under a fixed walker pose, so actor displacement alone cannot account for the driveway comparisons. The standard view still scores **55 → 63**. [Matched screenshots](../gallery/realism-pass-22/staged/README.md) · [Exact fixture receipt](evidence/pass22/matched-walkers.tsv)

### Matched 8th Street repeat

The two fixed-resident frames use resident 6 at `(1361.036, 43.818328857421875, -20.034)`, yaw 3.11, simulation time zero, with two near and two far bakes mounted in each layer. The separate reviewer scored Main **48** and Pass 22 **52**. They found more slab-to-slab variation, visible asphalt wear, warmer storefront walls and deeper window displays in Pass 22, with the same occupancy rating. The naturally occupied standard view remains **54 → 50**. [Staged street comparisons](../gallery/realism-pass-22/staged/README.md)

The other fixed-resident repeats were Crystal Bridges **47 → 54**, Museum **55 → 52**, neighborhood **54 → 58**, and storefront row **53 → 57**. The Museum reviewer preferred the Main frame’s side-street openings and brick definition. The standard Museum view still scored **51 → 53**. [Full staged scores](../gallery/realism-pass-22/staged/scores.tsv)
