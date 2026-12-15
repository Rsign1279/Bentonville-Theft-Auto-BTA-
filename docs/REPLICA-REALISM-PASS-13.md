# Replica realism pass 13

Pass 13 builds on `e7bfa61`. The comparison base is Main at `28e7fce` and the replica archive remains `bta6-1c53c2cf925054341eb0`. The [matched gallery](../gallery/realism-pass-13/) uses the 12 standard camera positions and identical hours, field of view, output size and software-rendering settings.

## Why pass 12 stayed at 63.7

The review compared all 24 published images independently of the implementation. The four improved views were offset by four losses. Architecture and parcels were measurable improvements when they changed the silhouette, color separation or boundary of a large site. Near the ground, bakes occupied too little of the frame to improve the streetscape. The longest building runs still read as regular masses, and the near foliage changed the view more than many of the building bakes did. XNA is outside the building bake's footprint.

| View | Pass 11 | Pass 12 | What changed in the published images |
| --- | ---: | ---: | --- |
| Square street | 61 | 62 | A projecting cornice and a red end wall broke a beige run. The intersection and foreground asphalt remained plain. |
| 8th Street | 64 | 64 | A distant planted strip and shifted crowns were visible. The plaza, paving and hard curb still read much the same. |
| Crystal Bridges street | 62 | 62 | One crown changed shape beside the footbridge. Glazing, lawn, rocks and water remained at the earlier level of detail. |
| Museum | 63 | 62 | Large intersecting foliage planes obscured the café frontage and passer-by on the right. |
| Neighborhood street | 65 | 64 | The existing porch and setback reads held up. Large leaf planes entered the top and right of frame, and the rough foreground asphalt remained distracting. |
| Square aerial | 67 | 68 | New wall colors and clearer parapets separated blocks. Roof equipment stayed readable, although some solar strips were too blue. |
| 8th Street aerial | 60 | 63 | Perimeter planting and differentiated wall colors made the market site easier to read. Empty intersections and broad fields still dominated. |
| Crystal Bridges aerial | 67 | 66 | The background palette varied more, but a prominent distant block lost its window and vent rhythm. The museum roofs, paths and water changed little. |
| Neighborhood aerial | 61 | 62 | Wall colors separated near blocks. A rear complex read as a gray plane and open parcels remained. |
| XNA aerial | 66 | 66 | Runway, apron, crops, haze and ground activity looked effectively the same. |
| Storefront row | 62 | 62 | The passing figure was in a different pose. Glazing, stocked windows, paving and cars read at the same level. |
| Residential driveway | 64 | 63 | Flat overlapping leaf planes competed with the porch and driveway. The house and foreground landscaping changed little. |
| **Overall** | **63.5** | **63.7** | Four gains, four ties and four losses. |

## People and foliage

The High and Ultra near tree variants distribute smaller leafy branchlets in several directions and at different heights. The first closed-volume trial read as large angular clumps in the browser and was replaced. The five species keep the original cutout atlas and their individual trunk and crown profiles. The compact variants match Pass 12 byte for byte. The tests compare silhouettes from four angles across five species and check branchlet separation and tip size.

Nearby ambient pedestrians on High and Ultra have continuous trouser legs and sleeves that bend at the same joints used by the existing grounded gait. The materials and joint parameters are batched. Pelvis, shoulders and head counter the stride. Existing skinned pedestrians turn their head into a change of direction and glance briefly while walking. Rest, walking and turning keep the existing foot pins, while scripted dialogue, falls, protective poses and ragdoll behavior retain their respective animation paths.

## Buildings and street life

Thirteen surveyed buildings have individually fitted finishes and facade geometry in Crystal Bridges, the Square, 8th Street and Northwest J Street. The baker fits glazing, arches, wall courses and parapets to the existing surveyed faces and uses common floor elevations around stepped or curved walls. It allocates geometry to the curved wall and neighboring garage separately, giving their public-facing elevations recessed glazing and distinct patterns of masonry and concrete. Another 2,863 surveyed volumes use building-type profiles with texture fallback where the per-tile geometry allowance is exhausted. The original archive supplies footprints, entrances and collision. Named structures and authored frontage faces use their existing art.

High and Ultra fill more marked parking bays. Walkers favor supported public links near the Square, Market and Museum within the existing per-view budget. Signs, lamps and repair stations use the surveyed street view and existing clearance checks. The 8th Street plaza has a bicycle beside the bench, with space between the rack and pedestrian route. The driveway planting bed models individual leaves, woody stems, mulch and stones in the existing batch.

A traffic trial favored closer approaches on High and Ultra. In one parity check a traffic collision stopped the stolen car during the driving assertion. An archive replay showed that the trial put a vehicle on the same westbound Southeast 3rd Street lane and changed the random sequence for later spawns. The release restores the stock driving and spawning policy for every preset. Original moving traffic, additional parked cars, and the street artwork supply vehicle activity. The rebuilt game passed all 48 Stage B checks. The stolen car drove 7.5 metres and reached 9.2 m/s in the unchanged browser test.

The richer asphalt uses smaller, quieter aggregate and keeps lane wear and patches distinct. Crystal Bridges grounds blend the meadow materials with finer blade relief. Plaza paving has subtler bevels and worn faces in the existing geometry batches.

Surveyed sidewalk and street-verge distances set the lower canopy clearance of individual street trees. The final Museum view exposes the café and adjoining storefronts below a dense upper crown. The same placement rule raises foliage near the Northwest J Street walking routes.

The first blind review found one decline at the storefront row. The new wayfinding post was close enough to displace the small flowerpot, and survey walkers could take the same path as authored visitors when the visitors were away from their starting points. Moving the post restored the flowerpot outside the walkway. Reserving the narrow storefront link during the authored walks removed 24 overlaps in the 120-second check. The Square street, Museum, and storefront views were captured again at the same settings because their cameras can see the affected link. A fresh blind comparison brought the storefront row level with Main. The Square and Museum scores held.

## Matched visual result

The independent 12-view mean moved from **60.0 to 62.1 out of 100**. Eight views improved and four tied. The most pronounced changes were the 8th Street aerial at +6, where the site edges separate more clearly, and the Museum at +5, where street activity and the storefront side of the crown become legible. The neighborhood and driveway each gained two points. The glazed fringe returned in the Crystal Bridges aerial, which tied Main at 63 because the wider grounds and campus composition changed little. XNA remained the highest-rated view at 68. The final release was captured again on runtime `7d1364f` after the traffic experiment was removed and the compact foliage update landed. Its fresh blind review used five 20-point components and newly randomized labels. Main’s 60.0 is from that review. The separate historical Pass 12 review scored the same Main captures 63.5. [All 12 pairs, component scores and review notes](../gallery/realism-pass-13/)

## Realism limits

Repeated window grids, simplified roof and building profiles, and sparsely detailed parcels remain visible at the scale of a whole block. Close views still show oversized leaf clusters, visibly tiled glazing and pavement, and pedestrian silhouettes with limited detail beyond a few meters. Tighter street dressing and fitted facade features make individual places easier to read, with the most visible gains on 8th Street and at the Museum. They have less effect on long street corridors and landscape beyond the nearest parcels.

The next larger change would be to author complete facade, roof and yard geometry for the blocks that occupy most of the weakest frames, starting with the 8th Street corridor and the parcels beyond the Crystal Bridges campus. Contiguous blocks would need coherent building envelopes, storefront depth, property edges and ground transitions across both tile LODs. Close assets would benefit from finer foliage silhouettes and a broader set of character bodies and garments. The [blind review](../gallery/realism-pass-13/) records each view and its remaining gaps.

## Build and verification

The browser runs used the final game runtime at `7d1364f`. The offline production build and the production build configured for the local Worker served the same staged replica data. Online checks used local lobbies. The original-map browser check was rerun on free preview and Worker ports after the first run reached stale preview servers. The verifier’s hardlink staging checked each public file against its source. The preset verifier switches High → Low → High and checks floor support and a mapped doorway through both transitions. The [166-row parity matrix](REPLICA-PARITY.md) describes which gameplay paths have browser coverage and which have logic-level coverage. The [build provenance and timing record](REPLICA-REALISM-PASS-13-PERFORMANCE.md) identifies the byte-identical offline build.

| Check | Result |
| --- | --- |
| All Node tests | 1,226 passed, zero failed and zero skipped. The two timing-sensitive files ran separately. |
| Online unit tests and phone | 148 online tests on a separate `test:online` run and 11 phone checks passed. |
| Build and types | Client and server typechecks, normal `VERCEL=1` builds and byte-for-byte runtime comparison passed. |
| Replica parity A / B / S | 17 / 48 / 8 passed against production-style previews. Stage B exercised driving, radio, rooms, water, police, blasters, knockouts and flight. Stage S used a local Worker. |
| Camera, starts and presets | 57 checks across 30 spawn, respawn, start, save and invite cases. All 6 preset-switch checks passed. |
| Detour | 15 opening and 17 campaign browser checks passed. The anchor audit verified 55 grounded story points. |
| Replica online | 8 lobby, 15 ambient, 10 co-op and 6 lobby UI browser checks passed. |
| Other replica verifiers | Package integrity, 19,367 approaches, 233 parked vehicles, nine Side Jobs, replica default and fallback, parked and street input, both high schools and community pool, lake swimming and flight all passed. |
| Original map and backend | 71 original-world online browser checks passed. The unchanged Worker and harness also passed 53 checks with 320 clients in a separate run, plus 23 limit checks. |
