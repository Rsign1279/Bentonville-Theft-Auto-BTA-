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

## Public release

The replica remains opt-in and locally staged. Publishing the pinned package still requires written GIS and original project permissions for public browser delivery, including the derived meshes, collision and navigation. This pass uses the existing licensed local sources and original procedural assets. [Unresolved rights and permissions](REPLICA-PUBLIC-RELEASE.md#what-a-parent-or-project-owner-would-need-to-confirm)
