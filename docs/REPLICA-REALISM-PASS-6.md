# Bentonville replica realism, pass 6

Main at `2afd035` is the reference for this rendering pass. Both builds use the same local Bentonville archive and terrain detail. [Archive and attribution](REPLICA-PACKAGE.md) · [Pass 5 comparison](REPLICA-REALISM-PASS-5.md)

| Renderer change | Where it appears |
| --- | --- |
| A shared linear HDR atmosphere integrates molecular and aerosol scattering for the sky, distant haze and the environment reflection map. Roughness-filtered sky radiance reaches paint and glass. | Replica High and Ultra |
| Volumetric clouds receive direction-dependent sun, self-shadowing and sky fill. Leaf cards transmit filtered light without changing their geometry or canopy coverage. | Replica High and Ultra |
| Short rays through scene depth reinforce direct sun shadows around wheels, kerbs and wall joints. The final composite preserves distant road and roof detail. | Replica High and Ultra |
| The nearby street supplies a box-projected probe for glass and paint in addition to the atmospheric reflection. The 64-pixel software cube renders at most one face per frame, and swaps only after all six faces are ready. | Hardware High and Ultra, plus software Ultra |
| The existing half-resolution, depth-based ground-truth ambient occlusion pass runs on software Ultra with eight samples. Software High uses the contact filter in the composite. | Replica High and Ultra |

Auto Low keeps the compact outdoor renderer. The replica remains an explicit map selection and requires local staging while public GIS redistribution permission is outstanding. [Public release status](REPLICA-PUBLIC-RELEASE.md)

## Reproduce the comparison

Serve both production builds with the same verified local archive and optional terrain sidecar. The gallery uses the fixed camera positions, clock settings and Ultra preset from Pass 5, on Chromium SwiftShader at a 1280 × 720 viewport and 896 × 503 internal resolution.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4620
export REPLICA_URL=http://127.0.0.1:4624
export OUTPUT_DIR=artifacts/replica-realism-pass-6
GALLERY_PASS=before GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
GALLERY_PASS=after GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
```

## Canopy coverage

The four fixed crops use the Pass 4 green-pixel rule. The measure is sensitive to light and color, so the matched images also show the crown silhouettes. The tree meshes and placement use their existing geometry. [Crop coordinates and Pass 2 reference views](../gallery/realism-pass-4/canopies.md)

| Camera | Pass 2 | Main | Pass 6 | Pass 6 / Main |
| --- | ---: | ---: | ---: | ---: |
| Square street | 37,146 | 40,966 | 41,065 | 100.2% |
| 8th Street | 28,689 | 31,793 | 32,158 | 101.1% |
| Crystal Bridges street | 10,443 | 12,089 | 12,137 | 100.4% |
| Neighborhood street | 69,489 | 77,011 | 76,934 | 99.9% |

## Visual review

I scored both builds against the same modern open-world reference standard. Geometry and scale, materials, landscape, lighting and atmosphere, and street or site occupancy each contribute 20 points. The average moved from **64.5 to 66.2 out of 100**. **Zero of 12 cameras reached 80.** The strongest gain is the response of paint, glass and shaded façades at street level. The airport, underdetailed lots and simplified buildings still limit the aerial views. [All twelve matched pairs](../gallery/realism-pass-6/README.md)

| Camera | Main | Pass 6 | Assessment |
| --- | ---: | ---: | --- |
| Square street | 66 | 68 | Shade under the storefront and across the pavement reads more distinctly. The foreground glass still lacks interior depth. |
| 8th Street | 61 | 62 | The tree crowns hold their shape and the shadows pick up a cooler skylight. The wide verges remain sparse. |
| Crystal Bridges street | 62 | 64 | Diffuse skylight separates the dark gallery glazing from the stone. The lawn and path remain stylized. |
| Walmart Museum | 71 | 74 | The car paint and glass show stronger, more varied reflections. Large nearby leaf cards and simplified figures remain visible. |
| Neighborhood street | 62 | 63 | The distant houses stay clearer through the atmosphere. The asphalt grain is oversized in the foreground. |
| Square aerial | 68 | 70 | Roof edges and parking stripes read more distinctly. Large façades still repeat. |
| 8th Street aerial | 60 | 62 | Road markings and parcel boundaries hold at the same distance. Surface detail still drops across broad lots. |
| Crystal Bridges aerial | 68 | 69 | Clearer structure and a softer horizon help the site read from above. Water and the terrain around the ravine still look simplified. |
| Neighborhood aerial | 64 | 65 | Lots and roof edges are easier to distinguish. The largest yards still look soft. |
| XNA aerial | 59 | 60 | Atmospheric depth improves the distant boundary. Patches of repeated field texture and basic terminal volumes remain prominent. |
| Downtown storefront row | 65 | 68 | Paint, glazing and shaded siding show more variation while the windows keep their existing geometry. The sidewalk is lightly occupied. |
| Residential driveway | 68 | 69 | Tree shade across the lawn and porch reads with more color separation. The garages and walls remain visually simple. |

## Auto Low frame time

Each pair drives the same 70 m course under keyboard throttle. Chromium SwiftShader used a 960 × 540 viewport and 384 × 216 internal resolution. The controlled pairs ran with the browser and runner on CPUs 0–3, matching the container's four-CPU quota. Both plain controlled pairs averaged below 92 ms. Pooled frame time was **64.7 ms mean / 116.6 ms p95 on Main** and **61.9 ms mean / 100.0 ms p95 on Pass 6**.

| Run | Main mean / p95 | Pass 6 mean / p95 |
| --- | ---: | ---: |
| Default affinity, Main first | 175.3 / 233.3 ms | 256.0 / 466.7 ms |
| Default affinity, Pass 6 first | 145.1 / 300.0 ms | 106.7 / 250.0 ms |
| Fixed affinity, diagnostic | 93.1 / 166.7 ms | 85.5 / 183.4 ms |
| Fixed affinity, Main first | 62.8 / 100.0 ms | 59.3 / 100.0 ms |
| Fixed affinity, Pass 6 first | 66.7 / 133.3 ms | 64.7 / 100.1 ms |

The default-affinity pairs varied substantially. The diagnostic pair found zero in-drive shader compiles, program links or shader log waits on either build. Both builds requested the same radio track during the run. An uninstrumented run still recorded a 516.8 ms maximum on Pass 6. The worst-case frame time on this host is unresolved. Hardware frame time was outside this comparison. [Frame intervals, peak times and course endpoints](../gallery/realism-pass-6/auto-low.json)

```sh
taskset -c 0-3 env BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 \
  REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
```

## Verification

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed |
| Node tests, including isolated limb timing | 1,042 passed |
| Online unit suite | 122 passed |
| Local replica package | Verified 155 tiles, 310 models and 632 collision groups |
| Two-browser replica lobby | 8 passed, including invite, preset chat, interior visibility and removal |
| Replica water | Passed walking entry, swim, dive, ascent and dry shore exit |
| Replica street and flight | Passed pickups, shops, wallet receipts in two areas, plane taxi/takeoff/landing and flying-car handling |
| Weather and reflection retest after the flight horizon adjustment | 22 passed |
| Matched Ultra cameras | 12 pairs, equal resident tile counts, all seven street probes ready and verified terrain detail visible in all five aerial views |
