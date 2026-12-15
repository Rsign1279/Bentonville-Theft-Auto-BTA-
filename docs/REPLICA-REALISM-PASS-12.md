# Replica realism pass 12

Main at `28e7fce` is the comparison baseline. The public replica release, archive terrain, physics and navigation remain the registered Bentonville survey. [Replica data sources](REPLICA-DATA-SOURCES.md) · [Replica parity](REPLICA-PARITY.md)

## Building and parcel bake

The architecture baker reconstructs the eligible surveyed building meshes into complete visible envelopes. It chooses finishes and bay layouts using building use, footprint, survey height and roof type. Near models include fully modeled window recesses and original surface maps. Distant models use simplified geometry, varied volumes and mapped window rhythms. Recessed wells break up large flat roofs while fitting the original surveyed plane. Registered landmarks and retained authored frontage faces keep their exact survey geometry and existing detail.

The parcel baker uses the archive terrain, footprints, doors, navmesh references, and bundled OpenStreetMap geometry to fit parking surfaces, stall paint, paths, driveways, low gardens and verges. A placement clearance subtracts streets, sidewalks, entrances, mission and spawn areas, and water. Near and far baked meshes follow the original terrain. The established vehicle lease and parking systems still own interactive cars.

Each GLB has a byte length and SHA-256 receipt for its tile and LOD. High and Ultra stream these assets alongside their base tiles. Verified architecture removes exactly the corresponding base faces before scene preparation. The original survey still supplies the residential roof collision generator, and the original `.col` and navigation files continue to supply gameplay. An artwork-only swap keeps the published floor, roof and fixture colliders through a graphics preset change. Optional requests have deadlines of five seconds for indexes and ten seconds for individual art files. The archive supplies the tile when those requests stall or fail. Auto Low uses the compact archive path. [Credits](../CREDITS.md#replica-realism-pass-12)

| Layer | Near tiles | Far tiles | Payload |
| --- | ---: | ---: | ---: |
| Replacement architecture | 123 | 126 | 114.1 MB |
| Baked parcels | 84 | 84 | 60.0 MB |

The architecture builder classified 17,322 sites in near meshes and 19,367 in far meshes, including preserved faces for protected sites. The near bake includes 166,289 glazed bays, 1,909 roof wells and 2,203 solar banks. The parcel bake follows the mapped Razorback Greenway, Southeast J Street sidepath, Market service drive and 8th Street sidewalk around the open meadow. Its ground finish preserves the undeveloped center of that parcel.

Native crowns use smaller twig clusters, fuller curved branches and continuous trunks. High and Ultra use a bounded anatomical pedestrian LOD when available animation rigs are occupied. Courier, Wagon and Pickup have newly shaped rooflines, glazing, grilles, rear panels and wheel detail in both model LODs. [Vehicle credits](../public/vehicles/LICENSES.md)

## Reproduce the baked asset layers

Use the already credited Bentonville-3d checkout at `41f67bf0161a3237450b7c4dbdb34364d307ca04` and the staged BTA 6ix replica. The architecture baker checks the shipped GLB hashes and the pinned source volume registry. The parcel baker uses Python with NumPy, Pillow, Shapely 2.1 or later, and GDAL. The JavaScript and Python bakers use the repository's installed npm dependencies.

```sh
node tools/build-replica-architecture.mjs /path/to/Bentonville-3d
PYTHONHASHSEED=0 python tools/build-replica-parcels.py \
  --replica-source /path/to/Bentonville-3d --output public/replica/v1/parcels
node tools/verify-replica-package.mjs
```

## Matched gallery method

Both sets use the 12 standard camera poses at Ultra, a 1280 × 720 viewport and 896 × 503 SwiftShader internal resolution. A fresh Main gallery used the production bundle with the same application source and public files as `28e7fce`. Captures record matching position, aim, hour, and settled replica and orthophoto coverage. [Matched gallery](../gallery/realism-pass-12/) · [Auto Low results](REPLICA-REALISM-PASS-12-PERFORMANCE.md)

The largest gallery submission increased from 272 to 402 draws and from 822,459 to 985,284 triangles at Ultra. The native Auto Low spawn remained at 86 draws. The matched gallery used software rendering throughout.

The first pilot exposed blank brick faces where the initial full-node replacement retired the Square and museum storefronts. The next export retained the exact authored faces in those high-detail corridors and used baked window textures where long faces could not support individual recesses. The second Square capture confirmed that the storefronts, awnings and window trim had returned. Large roof facets gained inset equipment and skylights in the regenerated assets.

The first complete blind review averaged 62.2 against Main's 63.5. It identified missing rooftop equipment, paving and turf overlaps, and unnaturally flat foreground foliage. The clearance mask now protects the full width of the authored South Main aprons and two surveyed Northwest J garden frontages. The near export reuses the original parapet, rooftop equipment and service-room planner against the same archived roof facets and entrance data. Solar and skylight banks also follow those facets. The far export keeps its simplified roof treatment. The nearby flowering dogwood uses shallower folds to keep its foliage from reading as long flat panels at street height. The two-camera follow-up confirmed the rooftop equipment was visible again and the 8th Street dogwood retained its canopy with shallower folds.

## Blind review

A separate reviewer scored randomized pairs on geometry, materials, landscape, lighting and occupancy, with 20 points available per category. The final set averaged **63.7/100**, up from **63.5/100** on Main. Square aerial scored highest at 68. The 8th Street aerial gained three points for clearer field variation and the planted site edge. Four views gained, four tied, and four lost one point. Visible foliage planes lowered the Museum, Neighborhood street and Residential driveway views. A smoother distant wall lowered the Crystal Bridges aerial. [Twelve comparisons and component scores](../gallery/realism-pass-12/)

The 80 target remains open. Repeated distant window layouts, sparse street activity, flat foliage at close range and stylized people are still visible. The next substantial step would be to fit individually authored roofline and façade kits to visible blocks, use true branch and leaf clusters on trees near the camera, and upgrade the pedestrian meshes and motion that dominate street-level shots. The present pass anchors those changes to the surveyed footprint and portal data and adds no new source imagery.

## Build and verification

The final art revision is `25cb44066a95ff5cd4edfa9a85230f6d89f4501b`. The gallery used its production preview at fixed Ultra settings. Runtime `048cdf1` also keeps published collision handles during graphics preset changes. The frozen Auto Low replica browser lane used `7671747`. Static preset runs use the same gameplay paths across these builds. The original archive, navigation, collision files and Worker remained byte-identical to Main.

| Check | Result |
| --- | --- |
| Production build and staging | `VERCEL=1` build passed. The production hosting test verified all 778 base archive files, 250 architecture files and 169 parcel files plus the original archive hashes and both baked indexes. |
| Node tests and typechecks | 1,208 passed on the final runtime across 1,193 combined tests and 15 isolated timing tests. Client and server typechecks passed. |
| `npm run test:online` | 148 passed in the separate online run. |
| Replica data | 155 tiles, 310 base models, 632 collision groups, 19,367 entrances, 55 Detour anchors and 233 parked vehicles verified. |
| Replica spawn and camera sweep | 57 passed across 30 cases, including a real host and invited guest, preserved saved floor, respawns, activities and story starts. |
| Replica lobby and ambient | 8 lobby, 6 lobby UI and 15 ambient checks passed. |
| Replica co-op Detour | 10 passed, including the separate player tasks, shared finish and matching Market Morning result. |
| Browser parity A, B and S | 17 replica-default, 48 solo replica gameplay and 8 Town Shop checks passed. Stage B checks a complete dismount before continuing on foot. |
| Detour opening and campaign | 15 opening and presentation checks and 17 campaign browser checks passed. The standalone campaign uses the original map's geometry fixtures. Replica mission anchors and co-op are checked separately. |
| Replica gameplay browser probes | Map default and fallback, parked and street input, the two school interiors, the Community Center pool, lake swimming and diving, street actions, plane flight and flying-car takeoff, steering and landing passed. The flight verifier exercises the same controls on a clear apron lane away from parked service vehicles. |
| Graphics presets and access | 6 browser checks passed on the final runtime. High mounts the artwork, Low clears it, and returning to High preserves support and room entry at the same home. A physics test also verifies that an artwork-only swap retains the same native handles even when the visual roof changes. |
| Legacy online browser verifier | 71 checks passed on the final runtime with local offline and online builds. The verifier's disk-saving option hardlinked byte-identical static files for both builds and ran the same browser assertions. |
| Worker harness and limits | 53 and 23 passed. |
