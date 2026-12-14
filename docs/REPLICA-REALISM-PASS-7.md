# Bentonville replica realism, pass 7

Main at `6e2bf1a` is the comparison build. Both builds use the same verified local replica archive and imagery sidecar. The HDR sky, street probe and shadow pipeline from Pass 6 still light the model and surface changes. [Pass 6 rendering review](REPLICA-REALISM-PASS-6.md) · [Archive setup](REPLICA-PACKAGE.md)

| Priority | Model and surface changes |
| --- | --- |
| Crystal Bridges | Three surveyed brick wall runs have measured apertures, recessed reflective glass, mullions, projecting sills and display backs. Fescue follows the original slope. Batched limestone and sedges detail the south basin waterline. |
| XNA | Continuous countryside shading follows fields and road edges. Farm tracks, fences and tree lines surround the terminal. Hangar extensions, static reserve aircraft, service vehicles and apron fittings use bounded geometry. A worker prepares the high-resolution terrain texture behind a small initial texture. |
| Houses | Roofs and overhangs, porch piers, steps, garage slabs, jointed gutters, downpipes and chimney caps use real geometry. Cladding gives way at window openings with separate recessed glass and cased openings. |
| Cars and people | Close parked vehicles use the credited detailed bodies and wheels with depth in glazing, panel breaks and fitted lights and mirrors. Street visitors use the existing adult rigs and clothing with original small wardrobe additions. |
| Façades | Projecting awnings, raised signs, cornices and recessed displays add depth to the downtown frontage, including Terry Block. |
| Street fill | 8th Street and NW J Street use curb and walkway detail, bays, seating, landscaping and sidewalk visitors placed along the navigable corridors. |
| Aerial detail | Roof profiles sharpen standing seams, parapets and drainage edges, with bounded rooftop fixtures. A second pass adds a standing-seam finish and roof-contained vents to the 8th Street Market. Flight-height ground shading recovers more contrast from the verified local imagery and separates mapped lawns, asphalt patches and concrete joints. |

[Matched image pairs and camera metadata](../gallery/realism-pass-7/) · [Auto Low investigation and timing results](REPLICA-REALISM-PASS-7-PERFORMANCE.md)

## Visual review

A reviewer who did not author the scene changes compared the fixed captures against a modern realistic open-world game. Geometry, materials, landscape, lighting and occupancy each contribute up to 20 points. The reviewer rescored Main and Pass 7 together using this rubric.

The independent review averaged **59.3 → 62.7/100**. Eleven cameras improved and Crystal Bridges aerial tied. The best result was **69/100** at the Walmart Museum, and **0 of 12** reached 80. The largest gains were the 8th Street plaza (+7), the XNA aerial (+6) and the residential driveway (+6).

| Camera | Main | Pass 7 | Remaining gap |
| --- | ---: | ---: | --- |
| Square street | 61 | 64 | Close displays read clearly. Far façades and the long paved view remain sparse and low-detail. |
| 8th Street | 52 | 59 | The paved forecourt is clearer. The opposite frontage and long roadway remain sparse, and the pavers are very regular. |
| Crystal Bridges street | 58 | 61 | Brickwork and inset panes are clear. The lawn has regular banding, and little shoreline depth is visible from this angle. |
| Walmart Museum | 66 | 69 | The upper sashes fit the original surrounds and the parked car has better defined wheels. The glass still hides much of the café interior at this distance. |
| Neighborhood street | 59 | 63 | The view gains paths, parking and trim. House silhouettes and mid-distance yards repeat and the asphalt texture reads large. |
| Square aerial | 60 | 61 | Some roofs are cleaner. Large uniform roof runs still dominate. |
| 8th Street aerial | 57 | 58 | The forecourt and roads are clearer. The roof vents are small and large empty lots remain prominent. |
| Crystal Bridges aerial | 64 | 64 | The campus silhouette and canopy hold. The hillside, pond and roof ribs show little change at this angle. |
| Neighborhood aerial | 58 | 60 | Edges and some driveways read better. Yard boundaries and the distant ground are still soft. |
| XNA aerial | 56 | 62 | Continuous fields, hangars and aircraft read clearly. Farmland, terminal massing and distant coverage remain simplified. |
| Downtown storefront row | 60 | 65 | Shelves, lighting and glazing read well. Upper façades and the large sidewalk joints remain stylized. |
| Residential driveway | 60 | 66 | The gabled porch, chimney and walk are visible. The neighboring shells and shrubs remain simplified, and less of the original white fence is visible by the parked car. |

### What appears in the captures

| Priority | Visible evidence |
| --- | --- |
| Crystal Bridges | Recessed blue glazing, frames, mullions and brick courses are clear at street level. The new lawn reads straighter and finer. Shoreline stones and reeds contribute small silhouettes at this camera distance. |
| XNA | Crop rows, soft boundaries, linked access lanes, hangars and parked aircraft are visible. Fence and service-vehicle detail is small in the aerial composition. |
| Houses | The driveway shows the gabled entry, shaded window openings, chimney, downpipes and defined sidewalk. The neighborhood shot shows variations in entry depth, trim and lot treatment. The far houses still reuse similar shells. |
| Cars and people | Wheels, mirrors and glass are easiest to see around the Museum and storefront row. Visitors add visible activity in the driveway and on 8th Street. The gallery shows standing and walking silhouettes. Hair and animation quality need moving close-up footage to judge. |
| Façades | The Square and storefront row show glazing over shelves, lights and stock, plus projected awnings, trim and signs. The neighboring blocks still include much flatter façades. |
| Street fill | The 8th Street foreground has a continuous paved walk, bench, planter and pedestrian activity. The neighborhood gains curb bays, parked vehicles, mailboxes and paths. |
| Aerial detail | Roof edges, some parking features and residential parcels read slightly more clearly. XNA shows the largest change. The Crystal Bridges aerial retains substantially the same overall terrain, roofs and water. |

The captures still have low-detail survey building shells and repeated roof runs beyond the authored close locations. The archive’s terrain imagery and the procedural countryside beyond its footprint leave distant ground soft and some airport surroundings sparse. Several vehicles and pedestrians still use visibly simplified silhouettes at these ranges. The 896 × 503 software render further limits the detail that survives at altitude. Those are limitations of the current scene coverage and measured software budget. This comparison did not establish an upper limit for browser rendering on a hardware GPU.

The Ultra stills add geometry where the close models are visible. At XNA the measured frame went from 82 to 83 draws and 89,346 to 93,286 triangles. The storefront captured 132 to 136 draws and 229,005 to 389,186 triangles with one resident tile on each build. Occupancy and animation vary between stills. The separate Auto Low drive is the frame-time comparison. [Before renderer counts](../gallery/realism-pass-7/before/cameras.json) · [After renderer counts](../gallery/realism-pass-7/after/cameras.json)

## Reproduce the comparison

Stage the same locally verified archive and terrain sidecar for both builds. Set the two URLs to their local production preview addresses. The gallery uses the existing fixed cameras with Ultra graphics on Chromium SwiftShader, a 1280 × 720 viewport and 896 × 503 internal rendering.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4630
export REPLICA_URL=http://127.0.0.1:4634
export OUTPUT_DIR=artifacts/replica-realism-pass-7
GALLERY_PASS=before GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
GALLERY_PASS=after GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
```

The replica requires explicit map selection. Both comparisons use locally staged data. Public browser delivery requires written permission covering the GIS-derived geometry, collision and navigation layers. [Public archive permissions](REPLICA-PUBLIC-RELEASE.md)

## Automated verification

| Check | Result |
| --- | --- |
| Client and server TypeScript, production build | Passed |
| Node suites | 1,045 passed, plus all nine isolated limb tests and one newly added Market roof test |
| Final source art and replica regressions | 60 passed, including clearance for lanes and garage doors, actual window apertures, roof geometry, parked vehicles and reversible Low culling |
| Online unit suite | 122 passed on a separate run |
| Local replica package | Verified 155 tiles, 310 GLBs, 632 collision groups, 19,367 doors and 61,087 room entries |
| Replica street and flight | Browser checks passed for blaster pickup, shops, wallet receipts in two areas, plane taxi/takeoff/landing and flying-car handling |
| Replica water | Browser checks passed for walking entry, swimming, diving, ascent and dry shore exit |
| Two-browser replica lobby | All eight checks passed, including invite, preset chat, movement, furnished-room visibility and host removal |
| Matched Ultra gallery | 12 pairs with equal resident tile counts and camera settings. All seven street reflection probes were ready, and verified terrain detail was present in all five aerial views. |
