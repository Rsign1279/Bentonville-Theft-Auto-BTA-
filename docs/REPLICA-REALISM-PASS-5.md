# Bentonville replica realism, pass 5

The reference is `587fc54`, the PR #34 merge into Main. The two builds use the same locally staged Pass 6 archive `bta6-1c53c2cf925054341eb0`. The original XNA airfield is outside the survey footprint. Its airport buildings, airside layout and countryside are illustrative game artwork. [Package and attribution](REPLICA-PACKAGE.md) · [Pass 4 gallery](../gallery/realism-pass-4/README.md)

| Area | Work in this pass |
| --- | --- |
| XNA | Original terminal glazing, canopy, hangars, apron equipment, service routes and fencing, runway numbers, taxi lighting and paint, paved-surface wear, and an illustrated countryside with terrain-scale crop and turf details. Fixed depth bias lets the existing playable fleet render above its apron from a flyover. |
| Aerial ground | The rich terrain shader retains detail from the same verified local USDA NAIP imagery. Terrain grain and edge treatments distinguish lawns, paved lots, bare surfaces and woodland. Mapped roads and water retain priority. |
| Street scale | Batched façade joinery, better glazing and masonry relief, detailed vehicle wheels and materials over more of the driving scene, and a bounded pool of the existing licensed ambient characters. |
| 8th Street | Additional streetscape appointments and representative marked bays use the mapped pedestrian approach and validated parking clearances. |
| Crystal Bridges | Separate reflection captures use the oldest due basin first, with depth-tinted shelves, gravel and quiet edge detail. |

## Reproduce the comparison

Serve production builds of both revisions with the same verified local archive. Stage the optional terrain sidecar before building both revisions. Use the same twelve reference cameras and Ultra graphics with the 1280 × 720 viewport at 896 × 503 internally, on Chromium SwiftShader.

```sh
python3 tools/stage-replica-ortho-detail.py
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4590
export REPLICA_URL=http://127.0.0.1:4593
export OUTPUT_DIR=artifacts/replica-realism-pass-5
GALLERY_PASS=before GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
GALLERY_PASS=after GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
```

[Matched gallery and camera metadata](../gallery/realism-pass-5/README.md)

The candidate gallery build contains the final Ultra scenery. The timed release build adds the targeted Low startup shader selection, which has no effect on those Ultra draws. All twelve pairs have equal resident tile counts as well as matching camera settings.

## Canopy preservation

The four fixed crown crops use the same chroma rule as Pass 4. A pixel counts when `G > 1.07 × R + 1` and `G > 1.16 × B + 1.5`. The quantity is a color coverage proxy, so the reviewer also inspected the silhouettes. Geometry and canopy materials retain their existing paths. [Crop coordinates and Pass 2 references](../gallery/realism-pass-4/canopies.md)

| Camera | Pass 2 | Fresh Main | Pass 5 | Pass 5 / Main |
| --- | ---: | ---: | ---: | ---: |
| Square street | 37,146 | 41,014 | 40,946 | 99.8% |
| 8th Street | 28,689 | 32,162 | 31,977 | 99.4% |
| Crystal Bridges street | 10,443 | 12,039 | 12,010 | 99.8% |
| Neighborhood street | 69,489 | 76,248 | 76,216 | 100.0% |

## Independent visual scores

The reviewer scored each fresh image against a modern realistic open-world game. Geometry and scale, materials, landscape structure, lighting and atmosphere, and occupancy and specificity each count for 20 points. The fresh Main average was **61.7/100** and Pass 5 averaged **65.3/100**. Ten views improved and two held. **Zero of twelve reached 80/100.** [All matched images](../gallery/realism-pass-5/README.md)

| Camera | Main | Pass 5 | Assessment |
| --- | ---: | ---: | --- |
| Square street | 62 | 67 | Projecting frames, sills and reflective panes. The foreground still reads as a large flat space. |
| 8th Street | 56 | 62 | Limestone-edged flowers, lamps, a trail board and parked cars. The broad corridor stays sparsely occupied. |
| Crystal Bridges street | 59 | 62 | Deeper sashes and a quieter pond reflection. Dark gallery glass and the plain bank remain prominent. |
| Walmart Museum street | 68 | 72 | Grounded wheels, better glazing and new sash detail. Some large nearby leaf cards remain visible. |
| Neighborhood street | 62 | 62 | Canopies and varied houses hold. The street and yards remain sparse. |
| Square aerial | 68 | 69 | Clearer parking and fascia lines. Low-detail surfaces and repeated walls remain visible. |
| 8th Street aerial | 57 | 61 | Readable parking aisles and parcel edges. Large lots and some repeating building blocks remain. |
| Crystal Bridges aerial | 65 | 69 | The lower basin reflects the sky and treeline, with shallow edges visible. Surrounding ground remains soft. |
| Neighborhood aerial | 63 | 65 | Clearer distant lots and parcel edges. The foreground yards still look soft. |
| XNA aerial | 50 | 60 | Three grounded aircraft, service vehicles, distinct taxi lanes and apron wear. The airport masses and field patterns stay simple. |
| Downtown storefront row | 61 | 66 | Grounded wheels and projecting trim, with sky visible in parts of the glazing. Shop details and foot traffic are sparse. |
| Residential driveway | 69 | 69 | Distinct house forms and established canopy hold. Near yards have few details. |

The first 8th Street aerial iteration lifted the ground too far and carried photo color into pavement shadows. Pass 5 retains source contours with neutral contrast over the existing material colors. The airport checks also confirmed that the old apron depth bias could hide the active aircraft from the fixed camera. Fixed depth-buffer units preserve the paint ordering and let the three existing planes render with standard depth testing. At Crystal Bridges, priority goes to the oldest due reflection capture so a slow frame can no longer starve a second visible basin.

## Frame-time investigation

Pass 4's slow drive began with a 33.3 ms interval. Long intervals then recurred throughout the 70 m route. The two rows below each compare independent pages using the identical Pass 4 merge build on Chromium SwiftShader. The second row deliberately ran with other captures active to expose the stalls. These controls are separate from the isolated Main-versus-Pass-5 runs.

| Identical Main control | First page mean / p95 | Second page mean / p95 |
| --- | ---: | ---: |
| Resource and WebGL event collection | 76.6 / 150.0 ms | 137.1 / 233.3 ms |
| Chrome and JavaScript CPU tracing under other render load | 568.5 / 1,349.9 ms | 225.0 / 433.3 ms |

Both control pages retained the same tile and six collision groups with zero tile or navigation downloads during the route. The Chrome trace caught a late `GetShaderiv` request waiting 344.8 ms with 4.2 ms of RendererMain thread CPU, followed by a 93.0 ms `GetProgramiv` wait. The JavaScript profile caught a compact road body being built in that callback. A tagged pilot identified the late program around 60–63 m as a separate Lambert variant. The follow-up source fingerprint matched native instancing and per-instance color on the Juniper Trail Skills practice view. Graphics synchronization contributed to the observed hitch, and CPU quota pressure amplified it. [Raw control and diagnostic samples](../gallery/realism-pass-5/performance/diagnostics/)

| Additional diagnostic drive | Main mean / p95 | Candidate mean / p95 |
| --- | ---: | ---: |
| Early chassis prewarm pilot | 96.6 / 183.3 ms | 87.1 / 149.9 ms |
| Single Main shader-fingerprint drive under other render load | 520.3 / 1,750.0 ms | Only Main ran |

Replica software Low now prepares all five existing compact chassis and the two course meshes, compiles their shader variants with the current scene lighting, and performs Three.js's standard shader checks and uniform setup during startup. One 1.5 s poll deadline bounds the asynchronous wait. It also clips opaque scenery in 24 m subcells inside the original distance bands. The render resolution, original physics, and high-tier scenery paths are preserved.

## Verification

| Check | Result |
| --- | --- |
| Client typecheck, production build, Worker typecheck | Passed. |
| All unit tests | 1,037 unique tests passed. The nine struck-limbs tests ran with browsers closed for their CPU timing check. The final training-layout regression was also checked in its focused suite. |
| `npm run test:online` | 122 unit tests passed, included in the total. |
| Replica package | Verified the pinned archive, its 155 tiles, 632 collision groups and 19,367 entrances. |
| Street gameplay and flight | Picked up the existing blaster, took and saved wallets in two districts and used a shop. Took off, steered and landed the plane and flying car. The flyover loaded 19 visual-only horizon tiles. |
| Swimming | Walked into the lake, swam, dived, surfaced and made a dry shore exit. |
| Invite-only browser session | Eight checks passed, including join, preset chat, player motion, entering a furnished room and host removal. |

## Public release

The replica remains opt-in and locally staged. Publishing the pinned package still requires written GIS and original project permissions for public browser delivery, including the derived meshes, collision and navigation. This pass uses the existing licensed local sources and original procedural assets. [Unresolved rights and permissions](REPLICA-PUBLIC-RELEASE.md#what-a-parent-or-project-owner-would-need-to-confirm)
