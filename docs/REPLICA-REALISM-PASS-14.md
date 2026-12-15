# Replica realism pass 14

Main `76286da` is the comparison base. Both builds use the live Bentonville replica archive `bta6-1c53c2cf925054341eb0`. Main’s local production build matches the merge’s runtime sources and pinned public assets. The [gallery](../gallery/realism-pass-14/) records the same camera position, aim, hour, quality and render size on each side.

## Surveyed blocks

**8th Street.** Nineteen individually fitted designs cover the Market and SE H–J storefronts, workshops, office strips and residential approaches. The visible Market elevations use distinct storefront, studio and service bays. The near and far architecture tiles carry the new facade proportions, materials and window placement. Selected roofs get clerestory courts, new coping or contrasting equipment and roof finishes. The existing survey footprint and entry clearance define each replacement. The parcel tile adds eleven residential approaches, landscaped parking borders at SE J and planting and stone edges around the mapped meadow paths and cycleway.

**Crystal Bridges approaches.** Fourteen fitted designs cover office, visitor, service and residential buildings across the two approach tiles. Parcel layouts follow 34 mapped paths and seven service-court axes and use the survey for the 901 NE J parking courts. The campus views also show smaller coursed stone slabs, timber-slat benches and viewing-angle reflections in the recessed glazing. The aerial renderer retains distant LOD crowns inside near tiles in the detailed presets, filling the visible gap in the surveyed woods around the ravine.

The new district facade allowance is separate from the allowance for the earlier fitted buildings. Added monitor roofs stay inside the original roof volume. The three changed parcel tiles still use one draw per LOD and clip against the existing survey, door, route and gameplay anchors. Building replacements and parcel GLBs load only through the existing detailed artwork path. [Asset terms and original art](../CREDITS.md#replica-realism-pass-14)

## Street surfaces and people

The plaza uses staggered sandstone with less visible repetition. Asphalt adds aggregate at street scale, patches and occasional utility lids. New pane optics vary reflection and room depth with position and viewing angle. Near trees have bent leaf packets, branch-directed lighting, species-specific leaf shapes and bark detail. Refined pedestrians gain clearer clothing, shoe and hair silhouettes. Existing skinned meshes now interpret their packed coordinates in metres for cloth and shoe detail. [Character licences](../public/characters/LICENSES.md)

## Compact renderer and doors

A door index keeps the survey order, strict reach, facade facing and floor checks. It narrows the 516-door tile at the starting sidewalk to the cells around the player. The loaded tile lookup reuses the same key for nearby queries. Compact foliage preserves unchanged instance slots and accumulates only dirty matrix, tint and species ranges until the renderer consumes them. New rich artwork remains out of Auto Low requests.
