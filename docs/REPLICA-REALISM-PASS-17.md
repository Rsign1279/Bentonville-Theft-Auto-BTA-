# Replica realism pass 17

Pass 17 starts from `7fe3a4a` and compares the replica with Main `76286da`. The gallery uses the same 12 camera poses, time of day, SwiftShader Ultra viewport and resident tile checks as Pass 16. The Auto Low comparison uses native stationary on foot, the 14 m sidewalk and the 70 m Courier drive with fresh Chromium processes.

## Streets, rooftops and countryside

- The Square approach tile now has 20 fitted building envelopes in both detailed LODs. Paired windows, stair bays, shop bases and loading bays have separate shapes and materials. Roof work includes pitched skylights and recessed equipment bands. The far bake keeps individual panes and roof contours with 5,514 fewer triangles than the first bake. The bake retains the original survey footprint, collision, roof planes and protected landmark surfaces.
- Flight-height ground finishes distinguish mown lawns, dry verges and mineral lots using the existing USDA NAIP imagery and survey. The XNA apron gains runway shoulders, touchdown wear, drainage strips and less uniform concrete. The wider approach uses distinct farm roof spans and layouts, smaller grain structures, access drives and ponds. The original scenery and terminal batch limits remain in place.
- Near detailed trees use smaller independently folded blades and staggered interior leaf packets. Across five species the 95th-percentile blade span fell 27–32% and projected canopy coverage stayed at or above 97% of Pass 16. The detailed meshes have more vertices and the same triangle and draw counts. Auto Low uses separate geometry.
- Detailed pedestrians place roots, planted feet and contact shadows against the rendered sidewalks and aprons, bounded by the original walking surface. The Crystal Bridges limestone path measured about 5 cm above its collision support across 51 samples. Rendered grounding uses the actual mesh and leaves that collision and pedestrian routing in place. The stride distance and step animation now share one cycle for detailed fallback walkers. Auto Low never builds or queries the pavement index.

[Artwork credits](../CREDITS.md#replica-realism-pass-17) · [Content audit](../CONTENT_AUDIT.md#replica-realism-pass-17)

The rebuilt downtown GLBs match their published index checksums. Their 14 near and two far embedded images match the Pass 16 bytes and load without external resource URIs.

## Blind camera comparison

Four reviewers scored the first 12 randomized image pairs. Eleven views improved, with the clearest geometry gains around the Square roofs and more continuous planting. XNA scored 59 against Main's 64. The reviewer found that the farm buildings and apron panels were harder to distinguish. The second iteration restored individually shaped red barns and light grain bins, strengthened apron panel and hangar roof tones, shaped shallow pond banks and filtered the runway edge paint to reduce daytime sparkle. It retains the night fixtures and flight geometry.

A new reviewer scored three unlabeled XNA captures at 57 for Main, 57 for the initial revision and 61 for the final revision. The final 12-camera average is **54.4 → 58.3**, with all 12 above Main. Eleven Pass 17 images use `d157416`. The refined XNA image uses `1585ebc`, which changes artwork only inside XNA. Every pair matches the camera pose, render dimensions, time of day, terrain coverage and resident tile LODs. [Matched gallery, scores and reviewer notes](../gallery/realism-pass-17/)

The 80-point goal remains open. Reviewers still see repeated house forms, blank or low-contrast parcels in the aerial neighborhood, low-detail distant building walls, and coarse clothing and foliage at pedestrian distance. At XNA the airside volumes still need deeper hangar geometry and sharper ground textures. The next larger change would replace the residential approach as contiguous surveyed blocks, with modeled houses and yard boundaries, then add matched façade and grade detail into the remaining airside and downtown LODs. Those broader asset replacements need their own performance and collision comparison.

## Build and verification

The tested runtime is `1585ebc0581ac95f3faf3b03d2d85ed1213ff025`. Offline browser checks used its `VERCEL=1` production build. The online tests used the same game source and a local Worker.

| Check | Result |
| --- | --- |
| Client and server typechecks and `VERCEL=1 npm run build` | Passed |
| All Node suites | 1,295 passed, including the isolated limb and aerial timing tests |
| Separate `npm run test:online` suite | 156 passed |
| Static package, entrances and parked vehicles | Pinned archive verified, 19,367 entrances and 233 archived parked vehicles checked |
| Static Detour, Side Jobs and phone | 55 grounded Detour anchors, 9 Side Jobs with 22 checkpoints, and 11 phone checks passed |
| Replica browser parity A / B / S | 17 / 48 / 8 passed |
| Spawn clearance | 57 passed across 30 cases, including the supported invite-guest saved floor |
| Replica co-op Detour | 10 passed |
| Vehicle theft | 31 passed, covering both approach sides, both locked-car methods, archived model and paint, and stolen XNA and Thaden aircraft in flight |
| Contested online vehicle ownership | 4 passed, including simultaneous theft of one parked source |
| Replica lobby and lobby UI | 8 and 6 passed, including mute and server-side reporting |
| High → Low → High | 6 passed. Collision, floor support, and home access held during both changes. |
| Detour opening and presentation | 15 passed, including browser speech fallback and both endings |
| Replica ambient sync | 15 passed, including movement, guest position tolerance and local actor restoration |
| Solo Detour fallback-map playthrough | 17 passed, including both endings and both draw budgets |
| Default map, interiors, parked input, lake, street input and flight | Passed. The browser entered both high schools and the Community Center pool, swam and dove in the lake, and landed a plane and a flying car. |
| Original-map online browser | 71 passed |

The verification commit publishes documentation and game captures. The application, server, tools and public assets match the tested runtime.
