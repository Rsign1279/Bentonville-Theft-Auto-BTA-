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

The High and Ultra near tree variants use closed, irregular clusters on the existing branches with small tip sprigs. All five species retain their source trunk and foliage shapes and use the same original cutout atlas. The compact variants match Pass 12 byte for byte. The tests compare silhouettes from four angles across five species and check connectivity and size of tips.

Nearby ambient pedestrians on High and Ultra have continuous trouser legs and sleeves that bend at the same joints used by the existing grounded gait. The materials and joint parameters are batched. Pelvis, shoulders and head counter the stride. Existing skinned pedestrians turn their head into a change of direction and glance briefly while walking. Rest, walking and turning keep the existing foot pins, while scripted dialogue, falls, protective poses and ragdoll behavior retain their respective animation paths.

## Buildings and street life

Thirteen surveyed buildings have individually fitted finishes and facade geometry in Crystal Bridges, the Square, 8th Street and Northwest J Street. The baker fits glazing, arches, wall courses and parapets to the existing surveyed faces and uses common floor elevations around stepped or curved walls. The curved building in the Crystal Bridges distance now has recessed glazing. Its neighbor uses a separate concrete course pattern. The surrounding stock uses building-type profiles with texture fallback where the per-tile geometry allowance is exhausted. The original archive remains the source for footprints, entrances and collision. Named structures and authored frontage faces stay on their existing art path.

High and Ultra place more of the existing traffic along surveyed street approaches. More marked parking bays are occupied. Walkers favor supported public links near the Square, Market and Museum within the existing per-view budget. Signs, lamps and repair stations use the surveyed street view and existing clearance checks. Auto Low keeps its original spawn policy, and a change of preset leaves cars already on the road in place.

The richer asphalt uses smaller, quieter aggregate and keeps lane wear and patches distinct. Crystal Bridges grounds blend the meadow materials with finer blade relief. Plaza paving has subtler bevels and worn faces in the existing geometry batches.
