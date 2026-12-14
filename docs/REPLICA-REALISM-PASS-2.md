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

## Deployment

The full-area OSM, Microsoft and USGS downloads returned HTTP 403 from Cloud egress. The open layer converter can reproduce the licensed downtown vector subset from the checked-in OSM extract and verifies its digest before projecting it. The archived municipal road widths, plats, sidewalk inventory, civic-site geometry and tree placement, plus the Arkansas composite building and elevation terms, remain the specific public-release constraints. The map stays opt-in for local staging. [Retry and written permissions](REPLICA-PUBLIC-RELEASE.md)
