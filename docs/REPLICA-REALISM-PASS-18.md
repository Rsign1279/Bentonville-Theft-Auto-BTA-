# Replica realism pass 18

This pass starts from `3866f89` and compares with Main `76286da`. It replaces surveyed residential frontages across connected blocks, fits more of downtown and 8th Street, and rebuilds XNA hangar doors and pavement. The replica archive, navigation, vehicle stands, entrances and collision use the published survey coordinates. The pass also adds frame-by-frame tracing and culls fully off-screen parking rows before checking individual trim instances. [Performance, historical bisection and controls](REPLICA-REALISM-PASS-18-PERFORMANCE.md)

## Scenery and people

- Northwest J and adjoining blocks now use 35 individually fitted surveyed homes. Four roof forms and four window rhythms distinguish the fronts. Terrain-faceted lawns, rear courts, driveways, gardens and planted edges cover two neighborhood tiles. Both near and far parcel LODs carry the layout. The final tiles ship 2,152 fewer bytes than Pass 17 and use the preceding draw batches. The 15 Northwest J homes preserve their textured front and side approaches. New lots sit behind those houses. Two surveyed front gardens preserve their planting, and a low planted island is fitted by the corner mailbox. Two brick houses use the original compact hip profile. The driveway house has a wider recessed picture window beside its porch.
- Square and Museum blocks gain deeper limestone sashes, masonry surrounds, arched entries, pilasters and cornices. The 8th Street workshop and garage now have shaped awnings, clerestory glazing, a seamed hip roof with eave and ridge detail, rooftop service access and vent banks. The fittings use the surveyed walls, roof pitches and entrances.
- XNA hangars have recessed bays with jambs, differentiated pitch and skylights. Concrete slabs, repaired pavement, taxi shoulders and wheel wear distinguish the airside surfaces. Taller barns, grain bins, equipment sheds, gravel courts and windbreaks make the surrounding farmsteads distinct from the air. The hangars use the existing five airfield material batches, flight collision and stands.
- Detailed pedestrians have different clothing profiles, including hoodies, coats, dresses and tees. Their shoulders and hips move with the step cycle. Standing visitors use modeled shoes, limbs and hair when the skinned slots are busy. One existing Northwest J resident walks from the sidewalk to the foot of the porch, clear of the drive lanes. Detailed Northwest J trees expose their mature forks while keeping full upper crowns. These local refinements use the detailed presets.

[Credits](../CREDITS.md#replica-realism-pass-18) · [Content audit](../CONTENT_AUDIT.md#replica-realism-pass-18)

## Blind camera comparison

Across the 12 matched Ultra views, the final blind score rose from **54.6 to 57.5**. Ten views improved and the neighborhood aerial tied. The Square aerial and Museum each gained six points. The reviewers saw deeper shop windows, varied roof profiles, clearer XNA markings and farmsteads, and a more open tree fork and occupied street on Northwest J. [All 12 captures, scores and reviewer notes](../gallery/realism-pass-18/)

The initial round lost detail in the driveway yard and Northwest J street and had fewer visible XNA farm structures. Subsequent rounds restored the textured driveway, walk edges and original hipped roof and picture window, improved the adjoining blue-gray house and added a short resident walk to the porch approach. Other corrections opened the mature street tree forks and restored taller barn and silo silhouettes around XNA. The latest driveway frame scored **56 versus Main's 58**. Its repetitive brick, dark glazing and shallow façade detail still read as a game surface. The independent re-review gave the initial driveway frame 49. [Earlier captures and independent review notes](../gallery/realism-pass-18/iterations/)

The 80-point and every-camera targets remain open. The largest gaps are repeated commercial blocks at mid-distance, uniform materials across large lawns and roads, coarse crowns, and sparse activity beyond the authored streets. The next substantial change would replace several remaining commercial blocks end to end with full window and roof depth. Those blocks need lot-specific paving, smaller modeled tree clusters and street activity that reads from the sidewalk. The driving results support keeping another expansion of geometry out of this draft until it can be measured separately. [Auto Low qualification and trace evidence](REPLICA-REALISM-PASS-18-PERFORMANCE.md)

## Build and verification

The tested runtime is `63a08ce9fcb3a9a6491400c2afe0e1216b3b7c96`. Single-player browser checks use the `VERCEL=1` production build. Invite tests use the same application source with a local Worker.

| Check | Result |
| --- | --- |
| Client and server typechecks and `VERCEL=1 npm run build` | Passed |
| All Node tests | 1,305 passed, including the isolated limb and aerial timing suites |
| Separate `npm run test:online` | 156 passed |
| Static archive, doors and parked vehicles | 155 tiles, 19,367 collision-checked entrances and 233 archived vehicles verified |
| Static Detour, Side Jobs and phone | 55 grounded Detour anchors, 9 Side Jobs with 22 checkpoints, and 11 phone checks passed |
| Replica browser parity A / B / S | 17 / 48 / 8 passed |
| Spawn clearance | 57 passed across 30 cases, including campaign starts, saves, respawns and the invited guest's saved floor |
| Replica co-op Detour | 10 passed |
| Vehicle theft | 31 passed, including both approach sides, both locked-car methods, original parked model and paint, and stolen XNA and Thaden aircraft in flight |
| Contested online vehicle ownership | 4 passed. One shared claim, one driver and no duplicate car. |
| Replica lobby and lobby UI | 8 and 6 passed, including invites, mute and reporting |
| Bicycles, scooters, shuttle and aircraft catalog | Node coverage passed for both rider types and the shuttle takeover. The 13 flyable stands serve Thaden, Sugar Creek and XNA. |
| High → Low → High | 6 passed. The same home remained supported and enterable at both settings. |
| Detour opening and presentation | 15 passed, including voice fallback, checkpoint restoration, lead switching and both endings |
| Solo Detour and its two draw-call budgets | 17 passed on an isolated rerun. The initial run reported $495 instead of $625 at the Last Pickup payout check. The unchanged verifier passed the payout and completed the full run in isolation. |
| Replica ambient replication | 15 passed |
| Replica default and map fallback | 4 passed |
| Replica interiors | Both high schools and the Community Center pool passed physics and entry checks |
| Original input paths in the replica | Parked-vehicle takeover, a blaster pickup with wanted response, and lake swimming, diving and shoreline exit passed |
| Replica street and flight play | Pickups and wallet receipts across separate districts passed. Both a plane and a flying car took off, steered and landed. The plane streamed surrounding tiles in flight. |
| Original-map online browser verifier | 71 passed with a local Worker |
