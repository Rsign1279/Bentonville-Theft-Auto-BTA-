# Bentonville replica realism, pass 2

The original map remains the public default. The comparisons use the same locally staged Pass 6 release, `bta6-1c53c2cf925054341eb0`, in the PR #31 merge `311a7b8` and in this branch. [Archive setup and hash](REPLICA-PACKAGE.md) · [Public release permissions](REPLICA-PUBLIC-RELEASE.md)

## Art and renderer

| Area | Change |
| --- | --- |
| Canopy | All 115,000 canopy placements retain the archived positions. Five Northwest Arkansas species use folded cutout leaves, trunks and branches, and species-specific color, size and wind response. Close geometry, a midrange crown, and directional distance impostors share the atlas. Selected Crystal Bridges shrubs have volume. |
| Ground | Asphalt aggregate, cracks, patches, utility covers, tire wear, concrete joints, blade detail and weather-dependent roughness provide detail close to the camera. Broad color variation and a separate aerial grade preserve geographic registration. High and Ultra use packed normal, roughness and occlusion detail. |
| Buildings | New pitched residential roofs include near-tile roof collision. High and Ultra add deeper openings, trim, parallax, roofing materials, rooftop equipment, and selected home approach surfaces. Existing mapped doors and room poses remain the basis for entry and exit. |
| Vehicles and people | The 233 surveyed parked vehicles retain their coordinates and takeover behavior. Their upgraded bodies include wheels and rims, glass, lights and distinct paint. Close traffic and pedestrians use more detailed original silhouettes with varied clothes and speed-matched animation. |
| Streets and XNA | High and Ultra add bounded roadside furniture near mapped sidewalks and use 28 tagged OSM parking outlines as candidates for clear, terrain-following surfaces with procedural markings. The fictional XNA apron gains terminal and hangar buildings with collision, more road and apron markings, and varied original land cover. |
| Light and water | Hardware High and Ultra use the existing cascaded directional shadows and environment lighting. Software Ultra adds a bounded directional shadow map. Software High and Ultra have contact shading and procedural cloud light. Crystal Bridges ponds use Fresnel shading and a rate-limited planar reflection at Ultra. |

High and Ultra carry the largest geometry and shading changes. Auto Low retains compact foliage, simpler material sampling, and aggressive software scenery culling. The script records the renderer and actual internal resolution. [Asset provenance](../CREDITS.md#replica-realism-pass-2) · [Content audit](../CONTENT_AUDIT.md#replica-realism-pass-2)

## Reproduce the captures and drive

Build the baseline and candidate with the same `public/replica/v1` archive. Serve their Vite outputs separately, including the ignored local archive in each output. Use the candidate scripts for both sides so the camera coordinates match. The gallery pins time of day and captures Chrome SwiftShader at a 1280 × 720 viewport, 896 × 503 internally, with Ultra selected. The original ten eye/aim pairs are unchanged and the last two are new.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4560
export REPLICA_URL=http://127.0.0.1:4564
GALLERY_PASS=before node tools/capture-replica-realism.mjs
GALLERY_PASS=after node tools/capture-replica-realism.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/replica-performance-reversed node tools/bench-replica.mjs
```

Both drive runs use the same starter Courier and hold `W` for a 70 m odometer interval. Timing measures animation-frame intervals. Browser viewport is 960 × 540 with matching internal resolution at Auto Low. The run order is recorded because software rendering and tile loading vary between runs. [Matched capture gallery](../gallery/realism-pass-2/README.md)

### Auto Low frame times

| Run order | Main walk mean | Pass 2 walk mean | Main drive mean | Pass 2 drive mean | Main drive p95 | Pass 2 drive p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Main first | 54.5 ms | 56.6 ms | 64.6 ms | 65.0 ms | 100.1 ms | 116.6 ms |
| Pass 2 first | 58.7 ms | 54.9 ms | 63.5 ms | 64.5 ms | 116.6 ms | 116.6 ms |

Both Pass 2 runs met the **92 ms mean** driving ceiling. They were 0.47 and 1.05 ms slower than their paired Main means. The instrumented end of the route reported 72 to 55 draw calls and 69,041 to 68,147 triangles in both comparisons. Tests used SwiftShader with matching 384 × 216 internal resolution. [Main-first results](../gallery/realism-pass-2/performance/main-first.json) · [Pass-2-first results](../gallery/realism-pass-2/performance/pass-2-first.json)

## Visual review

Scores are subjective image reviews out of 100. The reviewer considered material detail, modeled silhouettes, geographic context, natural activity, and lighting in each pair. The same baseline scores are carried forward for the ten original views. The storefront and driveway views received new baseline scores against the same standards. The largest remaining limit is the visible terrain imagery in aerial views. Street views still show long repeating building shells, thin activity coverage, and stylized figures. The added geometry improves selected areas within the available surveyed or open map coverage.

The twelve-camera mean increased from **54.6 to 64.3**. The original ten moved from **55.2 to 63.6**. Two review rounds between baseline and the final captures scored 62.0 and 63.7. The final range was **57–71**, short of the requested **80 on every camera**.

| Camera | Main | Pass 2 | Visible result and remaining limit |
| --- | ---: | ---: | --- |
| Square street | 53 | 66 | Fuller crowns, pavement detail, and directional shadows. The near wall is still broad, and the intersection feels sparse. |
| 8th Street | 50 | 63 | Varied grass and tree silhouettes. The verge is still empty and the commercial shells repeat. |
| Crystal Bridges street | 54 | 63 | Reflective pond, grounded vegetation, and better-scaled lanterns. The glazing looks flat and the foreground figure is stiff. |
| Walmart Museum street | 65 | 71 | Wheels, curved car glass, close shadows and twilight color. Nearby shop façades and sidewalk activity remain simple. |
| Neighborhood street | 53 | 67 | Pitched roofs, deeper canopy, and readable asphalt. Similar house shells and vacant roadside space remain. |
| Square aerial | 55 | 60 | Roof variation, clearer plaza edges and parked vehicle clusters. The upper half still shows blurry terrain imagery. |
| 8th Street aerial | 53 | 57 | Better road finish and isolated crowns in front. Image-like hardscape and simple massing still dominate. |
| Crystal Bridges aerial | 62 | 64 | Thicker foreground trees and readable pavilion spans. The distant ravine remains bare and the water looks opaque overhead. |
| Neighborhood aerial | 55 | 64 | Distinct roof silhouettes and greener terrain. The far parcel boundaries and canopy are blurred. |
| XNA aerial | 52 | 61 | Terminal and hangar volumes, irregular field edges and haze. The fictional apron is visibly flat and sparsely occupied. |
| Downtown storefront row | 53 | 69 | Car glass, visible tires, joints in the paving and a pedestrian. Brick faces and window interiors still read as flat. |
| Residential driveway | 50 | 67 | Jointed drive, sidewalk transition, pitched roofs and a fence define the parcel. The entrance is shallow and the adjacent houses are too similar. |

## Verification

| Check | Result |
| --- | --- |
| Client typecheck, production build, Worker typecheck | Passed |
| Full test suite | 991 passed, 0 failed, 0 skipped |
| Online test command | 122 passed |
| Replica package | 155 tiles, 310 GLBs, 632 collision groups, 19,367 doors, 61,087 room entries verified |
| Parked vehicles | All 233 registered, with quality switching, takeover, eviction, and reset checked on the pinned geometry |
| Local Worker and two browsers | 8 checks passed, including invites, synchronized movement, preset chat, furnished room visibility, and host removal |
| Local replica gameplay | Distributed pickup and shop interactions, wallet receipts in two districts, plane and flying car takeoff, steering and landing, 19 airborne background tiles |
| Local replica water | Walking entry, swimming, diving, ascent and dry shore exit passed |
| Matched gallery | 12 camera pairs and 24 JPEGs verified with matching settings and resident tile counts |

```sh
npm run typecheck
npm run build
node --test --test-concurrency=1 tools/*.test.mjs
npm run test:online
npm run server:typecheck
node tools/verify-replica-package.mjs
node tools/verify-replica-parked.mjs
node tools/verify-replica-online.mjs
VERIFY_URL="$REPLICA_URL" REPLICA_PROOF_QUALITY=ultra node tools/verify-replica-water.mjs
VERIFY_URL="$REPLICA_URL" node tools/verify-replica-realism-play.mjs
```

## Deployment

The full-area OSM, Microsoft and USGS downloads returned HTTP 403 from Cloud egress. The open layer converter can reproduce the licensed downtown vector subset from the checked-in OSM extract and verifies its digest before projecting it. The archived municipal road widths, plats, sidewalk inventory, civic-site geometry and tree placement, plus the Arkansas composite building and elevation terms, remain the specific public-release constraints. The map stays opt-in for local staging. [Retry and written permissions](REPLICA-PUBLIC-RELEASE.md)
