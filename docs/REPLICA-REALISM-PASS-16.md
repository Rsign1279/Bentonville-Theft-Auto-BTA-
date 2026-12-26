# Replica realism pass 16

Pass 16 starts from Pass 15 `d501dad` and compares with Main `76286da`. Auto Low performance was the first priority. The large baked architecture and parcel GLBs are only requested on detailed presets. The Low recordings request none of them and also skip the detailed crowds, foreground foliage and paving shader branches. [Matched frame times and controls](REPLICA-REALISM-PASS-16-PERFORMANCE.md)

## Rendering cost

A WebGL draw census of the matched stationary spawn found 23,100 triangles from one parked coupe trim draw. The tile submits 55 instances at 420 triangles each because the combined bounds intersect the view. The compact software renderer now builds a packed view from the original instance transforms and tests a conservative bound for each car. Six coupe detail instances, or 2,520 triangles, remained visible in the same census. Draw geometry, colors, archived parking slot IDs and collision stay attached to the original tile. When theft zeroes an archived instance, the compact renderer also stops drawing it. Higher presets and aerial or shadowed views use their existing draws.

The foliage renderer reuses unchanged compact foliage decisions after a stable eye and frustum. For whole cells that mathematically fall inside or outside an existing distance band, it skips redundant distance checks for individual plants. Frustum tests, per-tree hysteresis near boundaries and wind animation still apply.

## Detailed artwork

- Both baked levels now contain 19 additional fitted building kits in the Square and 8th Street tiles. Four parking structures have painted roof courts and inset open decks. A surveyed hotel and nearby street buildings have distinctive recesses, bays and roof accents. The pilot aerial revealed a soft painted hotel elevation. The follow-up bake gives its full envelope recessed glass and stone trim. Two protected street faces keep their existing artwork. Original survey footprints, door anchors and collider ownership are the source of gameplay access.
- The largest visible 8th Street service court now has separate asphalt drives, cream concrete aprons and gravel work surfaces. Two graded pads north of 8th Street follow the archive ortho. The mapped access drive stays open even where the navigation export omits it. Exact clipping to terrain faces reduced the edited parcel tile from 1,779,116 to 1,519,848 bytes near and from 638,900 to 570,536 bytes far. Both LODs keep one parcel draw. The east Crystal Bridges parcel uses 27.4% fewer bytes near and 16.9% fewer far, with the same plant counts and a projected coverage difference of 0.3 m² in each LOD.
- The detailed mid-distance tree geometry uses crooked branch shoulders and staggered folded leaves in the existing atlas batch. It uses 160 triangles per tree. A coverage test over six directions and five atlas species keeps crown coverage at or above the prior mesh.
- The Square, Museum and storefront row now have fitted window displays with distinct merchandise and original materials. Detailed visitors use distance-matched strides and alternate subtle hand and head gestures.

[Artwork credits](../CREDITS.md#replica-realism-pass-16) · [Content audit](../CONTENT_AUDIT.md#replica-realism-pass-16)

## Blind gallery

The first 12-camera round scored 57.2 for Main and 59.8 for Pass 16. The 8th Street street view scored 51 against Main's 54. The review identified a row of similar blue panes that made the shops look flat. A follow-up fits warmer and darker glass, jamb returns, recessed cabinets and screens inside the surveyed wall bays. It keeps the doors and two frontage draws. Only the street and aerial 8th Street cameras load this near frontage layer, so those two views were captured again and assigned to a fresh blind reviewer.

The final paired average is **56.8 → 60.0**. Eleven views gained and the XNA aerial tied. Each pair matches its camera, hour, render resolution, resident tile LODs and terrain detail coverage. The two reviewed 8th Street pairs use runtime `50039bf`. The other ten use runtime `737b6c6` and share the same visible artwork with the refined build. [All matched images, score components and reviewer notes](../gallery/realism-pass-16/)

The 80-point goal remains open. Repeated roof forms still dominate downtown blocks beyond the fitted facades, and broad lawns and lots have few visible surface details from the air. Up close, some leaves still read as oversized cards, pedestrians remain stylized, and the visual-versus-collision height of a few existing sidewalks can obscure shoes. The next art pass should fit complete facades and rooflines on the remaining skyline blocks, add distinct materials to the large parcels, and align close foliage and pedestrian feet to the rendered scene.

## Build and verification

The exact tested runtime is `50039bf86f2f0af5cc93f534735ee7104121811e`. Offline browser runs served its `VERCEL=1` production build. Online tests used a second build of the same source against a local Worker. The verification commit adds the gallery and documentation.

| Check | Result |
| --- | --- |
| Client and server typechecks | Passed |
| `VERCEL=1 npm run build` | Passed |
| All Node tests | 1,282 passed, including the isolated limb and aerial timing suites |
| `npm run test:online` | 156 passed |
| Phone and archive static checks | 11 phone checks, pinned archive, 19,367 mapped entrances and 233 parked vehicles |
| Detour and Side Jobs static checks | 55 grounded Detour anchors, 9 Side Jobs and 22 surveyed checkpoints |
| Replica browser parity A / B / S | 17 / 48 / 8 passed |
| Camera clearance | 57 passed across 30 spawn, respawn, mission, activity, save-load and invite scenarios |
| Replica co-op Detour | 10 passed |
| Replica vehicle theft | 31 passed, covering both approach sides, stopped and slow vehicles, both locked-car entry methods, model and paint retention and stolen XNA and Thaden aircraft in flight |
| Contested online vehicle ownership | 4 passed, including simultaneous theft attempts by two players |
| Replica lobby | 8 passed |
| Replica lobby UI | 6 passed with a fresh local Worker, including quick chat, mute and server-side reporting |
| High → Low → High | 6 passed. Preset changes preserve the same collision, floor support, and home entry and exit. |
| Detour opening and presentation | 15 passed, including both finales and local speech fallback |
| Replica ambient sync | 14 passed, including the two-client position tolerance and local traffic restoration |
| Solo Detour fallback-map campaign | 17 passed, including both endings and the matched renderer draw budgets |

The initial lobby UI setup reused a local Worker, which supplies no captured server log to the verifier. The unchanged test passed on a fresh Worker with its own log capture and the same game source.
