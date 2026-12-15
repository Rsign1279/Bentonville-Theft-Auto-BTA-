# Bentonville replica realism, pass 4

> **Superseded Dec 15 2026:** the replica is now the default world and its archive ships with the build; see [REPLICA-HOSTING.md](REPLICA-HOSTING.md). Text below describes the earlier opt-in state.

The baseline is the PR #33 merge into main at `ca0279f`. Both builds stage the hash-verified Pass 6 archive `bta6-1c53c2cf925054341eb0`. The aerial captures use `d1ab16b`. Pass 2 provides the foliage baseline. [Replica package](REPLICA-PACKAGE.md) · [Pass 2 gallery](../gallery/realism-pass-2/README.md)

| Area | Work in this pass |
| --- | --- |
| Foliage | Rebuilt branch sprays recover the projected leaf coverage lost in pass 3. Close, middle and far silhouettes use species-specific masks with visible gaps and retain bark and contact shadows. |
| Aerial ground | Verified mapped lot, park and pitch boundaries supplement the staged resident road and path geometry. Sharper land-class finishes, connections, stripes and building contact shading work from the available data. High and Ultra use frustum culling for near scenery during flyovers to retain visible roofs. |
| Roofs and houses | Per-roof material families, coping and mechanical details vary the Square roofscape. Several roof, porch, siding and garage treatments extend the residential pass while preserving verified entrances. |
| Streets and vehicles | Cleared placements add curbside fixtures, plants and parked cars. Active traffic on rich software presets uses the existing detailed wheel, lamp, glazing and body models. The aerial view can show the actual airfield fleet from farther away. |
| Water and people | The Crystal Bridges ponds have individual shoreline and reflection treatment. Ultra extends the viewing range of the existing licensed skinned ambient people. |

## Reproduce the comparison

Serve production builds of the baseline and candidate with the same local archive. The twelve Ultra cameras reuse the pose, aim, hour, and SwiftShader settings from previous passes. The viewport is 1280 × 720 and rendering resolution is 896 × 503. [Matched gallery](../gallery/realism-pass-4/README.md)

For the Pass 4 aerial captures, stage the optional detail sidecar before the candidate build. It extracts the archive's credited USDA NAIP 512 × 512 terrain imagery from verified near GLBs for far tiles with matching positions and UVs. It stages 151 textures locally, uses at most two concurrent texture requests, and preserves the archive maps for Auto Low. The source archive and sidecar stay in the Git- and Vercel-ignored package path.

```sh
python3 tools/stage-replica-ortho-detail.py
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4580
export REPLICA_URL=http://127.0.0.1:4585
GALLERY_PASS=before node tools/capture-replica-realism.mjs
GALLERY_PASS=after GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/replica-performance-reversed node tools/bench-replica.mjs
```

The frame-time test holds `W` in the starter Courier across a 70 m odometer interval. Auto Low uses the 960 × 540 viewport at 384 × 216 internally. The budget is at most 92 ms mean and at most the matched Main p95.

| Unpinned SwiftShader run | Main mean | Pass 4 mean | Main p95 | Pass 4 p95 |
| --- | ---: | ---: | ---: | ---: |
| Main first, initial | 131.5 ms | 74.6 ms | 383.3 ms | 133.3 ms |
| Pass 4 first, initial | 85.8 ms | 167.2 ms | 200.0 ms | 316.7 ms |
| Pass 4 first, repeat | 97.5 ms | 74.0 ms | 233.3 ms | 183.3 ms |
| Main first, repeat | 71.1 ms | 69.2 ms | 116.7 ms | 116.6 ms |
| All frame intervals pooled | **92.2 ms** | **85.3 ms** | **216.6 ms** | **200.1 ms** |

The pooled comparison meets both budgets. Three of four paired runs also meet both. The initial Pass 4-first run exceeded the mean limit and the paired Main p95, so the result varies between runs. The pooled row uses every sampled frame interval from all four runs. All runs used the same software renderer and route, with the capture browsers closed. Auto Low requested zero richer vehicle, character or terrain assets. [Raw samples from all four runs](../gallery/realism-pass-4/performance/)

## Foliage verification

An independent reviewer compared the four matched falloff-sensitive street cameras with pass 2. A fixed-crop chroma count provides a scene-level cross-check, and a geometry test rasterizes the five species from four directions at a consistent scale to check the projected leaf-coverage floor. [Pass 2, Main and Pass 4 side by side](../gallery/realism-pass-4/canopies.md)

## Independent visual scores

The reviewer rated both sets against a modern realistic open-world game. Geometry and scale, materials, landscape structure, lighting and atmosphere, and occupancy and specificity each contribute 20 points. Mean scores rose from **56.2** to **62.3**. Eleven of twelve cameras improved and **zero of twelve reached 80**. This is an independent comparison of the two new galleries using a single rubric.

| Camera | Main | Pass 4 | Assessment |
| --- | ---: | ---: | --- |
| Square street | 56 | 62 | A fuller treeline and jointed pavers. The foreground is broad, with dark storefront glazing. |
| 8th Street | 49 | 56 | Canopies and verge planting restore street definition. The road remains wide and sparsely occupied, and façades are shallow. |
| Crystal Bridges street | 56 | 60 | Fuller trees and warm rippled pavilion reflections. Turf, glazing and the nearby pedestrian still look simplified. |
| Walmart Museum street | 65 | 68 | Vehicle silhouettes and denser crowns improve the streetscape. Several close leaves read as large cards. |
| Neighborhood street | 57 | 62 | Canopies and shadows frame the houses. Grass and road edges are plain, and the street is quiet. |
| Square aerial | 58 | 69 | Complete surrounding rooflines, distinct roofing finishes and occupied streets. Some lots stay soft and the window pattern repeats. |
| 8th Street aerial | 47 | 59 | Buildings, aisles and streets define several blocks. The Market apron and neighboring paved rectangles lack surface detail and activity. |
| Crystal Bridges aerial | 58 | 67 | Water reflections, intact pavilion shapes and contiguous paths. The inland ravine has soft ground and gaps in the forest. |
| Neighborhood aerial | 52 | 63 | Visible building rows, fuller crowns and continuous streets replace parts of the blank terrain. Yards still look indistinct. |
| XNA aerial | 51 | 51 | Crop rows and runway details remain intact. The fixed apron view reads as empty and the surrounding illustrative fields have little ground or lighting detail. |
| Downtown storefront row | 60 | 62 | Jointed neutral paving adds depth. Repeated dark windows and a sparse sidewalk limit the scene. |
| Residential driveway | 65 | 69 | The garage, porch, driveway and canopy shadows distinguish the house. Windows and foundation edges are shallow. |

The first iteration restored canopy mass and refined roof, vehicle and water materials. The visual checks then found two aerial issues. Vite's local asset allowlist excluded the high-resolution terrain files, and the street frustum's distance limit could cut large visible roofs out of flyover views. The final aerial captures enforce attached detail maps and use the expanded High and Ultra frustum path. Unmodeled parcels still rely on broad land-cover classification. The staged archive ends before XNA, where the generated airport fields and buildings set the visual limit. [Twelve matched camera pairs](../gallery/realism-pass-4/README.md)

## Verification

| Check | Result |
| --- | --- |
| Client typecheck, production build and Worker typecheck | Passed |
| All unit tests | 1,027 passed, zero failed or skipped. The nine struck-limbs tests ran with the browser closed so their CPU timing check had an isolated run. |
| `npm run test:online` | 122 passed, also included in the unit total. |
| Archive and authored ground | Verified the pinned archive hashes and 89 generated ODbL areas. The five corrected aerial captures each loaded 19–21 detail maps. |
| Replica street play and flight | Picked up a blaster and used a shop, took and saved wallet payouts in two districts, and took off, steered and landed a plane and flying car. The flight loaded 19 visual-only horizon tiles. |
| Replica water | Walked from shore into water, swam, dived, surfaced and exited onto dry land. |
| Replica invite-only browser play | Eight checks passed across two isolated browsers, including world version matching, invite join, synced movement, preset quick chat, entering a furnished room and host removal. |
| Gallery | All twelve before-and-after pairs matched the camera poses, hours, viewport, renderer and resident tile counts. |

## Public release

The replica is opt-in and requires local staging. The project carries forward the documented full-area data access block. Public redistribution of the pinned archive requires written GIS permissions for the original municipal-derived roads, paths, tree inventory, Clarendon and Community Center geometry, the Arkansas source footprints and elevation, and the replica creator’s transformed models and navigation. [Layer-by-layer release requirements](REPLICA-PUBLIC-RELEASE.md)
