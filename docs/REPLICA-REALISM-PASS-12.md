# Replica realism pass 12

Main at `28e7fce` is the comparison baseline. The public replica release, archive terrain, physics and navigation remain the registered Bentonville survey. [Replica data sources](REPLICA-DATA-SOURCES.md) · [Replica parity](REPLICA-PARITY.md)

## Building and parcel bake

The architecture baker reconstructs the eligible surveyed building meshes into complete visible envelopes. It chooses finishes and bay layouts using building use, footprint, survey height and roof type. Near models include fully modeled window recesses and original surface maps. Distant models use simplified geometry, varied volumes and mapped window rhythms. Recessed wells break up large flat roofs while fitting the original surveyed plane. Registered landmarks and retained authored frontage faces keep their exact survey geometry and existing detail.

The parcel baker uses the archive terrain, footprints, doors, navmesh references, and bundled OpenStreetMap geometry to fit parking surfaces, stall paint, paths, driveways, low gardens and verges. A placement clearance subtracts streets, sidewalks, entrances, mission and spawn areas, and water. Near and far baked meshes follow the original terrain. The established vehicle lease and parking systems still own interactive cars.

Each GLB has a byte length and SHA-256 receipt for its tile and LOD. High and Ultra stream these assets alongside their base tiles. Verified architecture removes exactly the corresponding base faces before scene preparation. The original survey still supplies the residential roof collision generator, and the original `.col` and navigation files continue to supply gameplay. A quality change keeps the loaded tile present until the next visual variant has been prepared. Optional requests have deadlines of five seconds for indexes and ten seconds for individual art files. The archive supplies the tile when those requests stall or fail. Auto Low uses the compact archive path. [Credits](../CREDITS.md#replica-realism-pass-12)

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

The first pilot exposed blank brick faces where the initial full-node replacement retired the Square and museum storefronts. The next export retained the exact authored faces in those high-detail corridors and used baked window textures where long faces could not support individual recesses. The second Square capture confirmed that the storefronts, awnings and window trim had returned. Large roof facets gained inset equipment and skylights in the regenerated assets.

The street and aerial review identified additional gaps. The clearance mask now protects the full width of the authored South Main aprons and Northwest J's surveyed garden frontage. The near export reuses the original parapet, rooftop equipment and service-room planner against the same archived roof facets and entrance data. Solar and skylight banks also follow those facets. The far export keeps its simplified roof treatment. The nearby flowering dogwood uses shallower folds to keep its foliage from reading as long flat panels at street height.
