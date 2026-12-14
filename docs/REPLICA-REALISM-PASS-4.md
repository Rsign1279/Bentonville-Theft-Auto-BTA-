# Bentonville replica realism, pass 4

The baseline is the PR #33 merge into main at `ca0279f`. Both builds stage the hash-verified Pass 6 archive `bta6-1c53c2cf925054341eb0`. Pass 2 provides the independent foliage baseline. [Replica package](REPLICA-PACKAGE.md) · [Pass 2 gallery](../gallery/realism-pass-2/README.md)

| Area | Work in this pass |
| --- | --- |
| Foliage | Rebuilt branch sprays recover the projected leaf coverage lost in pass 3. Close, middle and far silhouettes use species-specific masks with visible gaps and retain bark and contact shadows. |
| Aerial ground | Verified mapped lot, park and pitch boundaries supplement the staged resident road and path geometry. Sharper land-class finishes, connections, stripes and building contact shading work from the available data. |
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
export REPLICA_URL=http://127.0.0.1:4583
GALLERY_PASS=before node tools/capture-replica-realism.mjs
GALLERY_PASS=after node tools/capture-replica-realism.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 node tools/bench-replica.mjs
BASELINE_MAP=replica REPLICA_PRESET=auto REPLICA_BENCH_METRES=70 REPLICA_BENCH_FRAMES=48 REPLICA_BENCH_ORDER=candidate-first OUTPUT_DIR=artifacts/replica-performance-reversed node tools/bench-replica.mjs
```

The frame-time test holds `W` in the starter Courier across a 70 m odometer interval. Auto Low uses the 960 × 540 viewport at 384 × 216 internally. The budget is at most 92 ms mean and at most the matched Main p95.

## Public release

The replica is opt-in and requires local staging. The project carries forward the documented full-area data access block. Public redistribution of the pinned archive requires written GIS permissions for the original municipal-derived roads, paths, tree inventory, Clarendon and Community Center geometry, the Arkansas source footprints and elevation, and the replica creator’s transformed models and navigation. [Layer-by-layer release requirements](REPLICA-PUBLIC-RELEASE.md)
