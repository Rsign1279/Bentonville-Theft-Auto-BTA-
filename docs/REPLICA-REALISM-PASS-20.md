# Replica realism pass 20

Pass 20 starts from `fedf671` and compares with Main `76286da`. Four fresh Main-versus-Main pairs per launch order established the initial SwiftShader variation. Both comparisons expanded to six pairs per order. This Cloud machine exposes SwiftShader only. [Timing and presentation evidence](REPLICA-REALISM-PASS-20-PERFORMANCE.md)

## Streets and aerial detail

- The Square and Museum corridor replaces portions of mapped walls on four downtown buildings in both detailed tile levels. Coated arched glass, recessed shelf displays, stone arcade surrounds, a more varied rhythm of upper windows and standing-seam roofing with daylight monitors form a continuous frontage. The tile keeps mapped entrances, the existing Main Street displays and archive collision. The near model adds 3,106 triangles and one blended draw. The far model adds 1,036 triangles and keeps the same draw count.
- Northwest J sidewalks take a longer eased curve behind parking bays. The existing slab width, marked bay dimensions, lowered driveway crossings, parked vehicles and collision stay in place. Three visitors follow continuous paved spans, and the driveway retains its shaded grass, planted bed and porch approach.
- The 8th Street aerial parcel marks distinct aggregate margins, compacted access strips and vehicle treads across three existing work yards. Tile `1_0` adds 513 triangles per level and keeps one parcel draw per level. The bake clips detail to the existing terrain, entrance and public route boundaries.
- Detailed civilian rigs layer cut-specific jacket plackets, cuffs, hem binding and sleeve shapes onto the credited meshes. A supporting-hip and shoulder movement is applied before planted feet are solved. The existing rigs, footwear and actor identities remain in use.

## Auto Low rendering

Parked batches classify their whole row against the frustum and test individual cars only against planes crossing it. Fully visible, unchanged rows reuse the same ordered instances. Foliage reuses its sphere distances to find child tests and the guarded scenery pass skips an unused projection. Archive fixtures hold their last emissive value until dusk changes it. These changes preserve the drawn instances, visibility rules, source vehicle slots, artwork selection and gameplay. Low still skips the architecture and parcel art files used in the detailed presets.

Pooled Auto Low driving was 73.4 / 166.7 ms on Main and 74.6 / 216.6 ms on Pass 20. Driving p95 also rose in each launch order. Some paired p95 and longest-frame changes exceed the identical-code control ranges. The PR remains draft. [Full per-order gate and trace](REPLICA-REALISM-PASS-20-PERFORMANCE.md#main-versus-pass-20-qualification)

## Blind gallery review

Four independent reviewers scored randomized pairs across geometry, materials, landscape, lighting and believable occupancy. The 12-view mean rose from **55.2 to 60.2**. Eleven views improved and XNA tied at 57. The largest gain was the 8th Street aerial at 54 → 65, where the reviewer identified distinct earthwork, access routes and clearer roof equipment. The neighborhood street rose 51 → 58, with an easier sidewalk curve and a walker on the paved section. The Square street rose 54 → 57 and its aerial 52 → 58. The driveway held its porch, planting bed and shade and rose 60 → 63. The Main frames use the same fixed viewpoints and are byte-identical to the verified Main images in Pass 19. Both arms render Ultra at 896 × 503 internally and 1280 × 720 for the gallery, with matching resident LODs and ground detail coverage. [All images and per-view scores](../gallery/realism-pass-20/)

The Museum standard pair scored 54 → 59. Its fresh matched repeat scored 59 → 61. Main’s visible pedestrians are farther down the block in both comparisons. The repeat reviewer gave Main’s left-hand facade higher geometry and material scores, and Pass 20’s scene higher marks for visible activity. The official 12-view table retains the standard first pair. [Museum repeat](../gallery/realism-pass-20/#museum-repeat)

The best views scored 65. In the aerials, the remaining large lawns, uniform roof materials, repeated canopy shapes and boxy XNA hangars keep the scene visibly simplified. At street height, long walls still repeat openings, shop glass has bright edge halos, and walkers remain stiff at close distance. The next art candidate would replace one full roof-and-parcel block beyond the authored corridors, with varied roof materials, varied glazing depth and large ground boundaries that read from the air. It would use existing survey data, preserve the lane and entrance masks and keep Low unmodified while profiling it as a separate control. Crossing the driving gate first requires a stable way to reproduce and attribute the Chromium presentation waits outside the current SwiftShader control.

## Build and verification

The runtime under test is `d82652473e1a9ad40edc4b821845ebfd05facc4c`. All 20 browser suites passed on the `VERCEL=1` build and the same runtime with a local Worker for invites.

| Check | Result |
| --- | --- |
| Client and server typechecks, production-style Vercel build | Passed |
| Node tests | 1,315 passed, including isolated limb and aerial timing suites |
| `npm run test:online` | 156 passed |
| Static archive, entrances, mapped parked vehicles and Detour | Passed. 155 base tiles, 19,367 collision-checked entrances, 233 mapped parked vehicles and 55 story anchors. |
| Replica parity A, B and S | 17, 48 and eight checks passed |
| Spawn, respawn and invite clearance | 57 checks in 30 cases passed, including the guest’s saved floor |
| Vehicle theft | 31 browser checks passed. Both approach sides and break-in methods, preserved model and paint, and flights in stolen XNA and Thaden aircraft. |
| Contested vehicle ownership | Four checks passed. Both clients agreed on one claim and driver. |
| Original floor, collisions and door access across High → Low → High | Six checks passed |
| Detour opening, solo and co-op | 15, 17 and 10 checks passed, including both solo endings and host and guest progression |
| Replica ambient, invite lobby and lobby UI | 15, eight and six checks passed |
| Map selection, interiors, parked input, water and street input | Passed, including both high schools, Community Center pool, lake diving, and wanted response |
| Replica street and flight gameplay | Passed across mapped districts. A plane and flying car both took off, steered and landed. |
| Original-map online | 71 checks passed, including co-op, avatars and earned customization |

The initial suite's foliage probe counted the superseded Three.js sphere helper. Test-only commit `8709fc0` counts the actual plane-dot work and retains the same cache and visibility assertions. The corrected full suite passed 1,299 tests. The seven aerial tests passed in an isolated run. The unchanged limb cost assertion reached 0.01158 ms per step in one isolated attempt and passed on the next attempt, along with the other eight limb tests. The application source, assets and browser verifier code remain identical to the tested runtime.
