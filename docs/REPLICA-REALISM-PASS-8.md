# Realism pass 8

> **Superseded Dec 15 2026:** the replica is now the default world and its archive ships with the build; see [REPLICA-HOSTING.md](REPLICA-HOSTING.md). "Opt-in" below describes the earlier state.

Both builds use the same staged archive. Main is `827b401`. Frames are Chromium SwiftShader at 896 × 503, Ultra. No hardware GPU exists on this workspace, so the 1920 × 1080 hardware capture was not possible. [Gallery](../gallery/realism-pass-8/README.md) · [Performance](REPLICA-REALISM-PASS-8-PERFORMANCE.md)

## Scores
A fresh blind reviewer scored shuffled before/after pairs 0–100 against a modern realistic open-world game (geometry, materials, landscape, lighting, occupancy, 20 each). This reviewer is stricter than the pass 7 reviewer (62.7 mean), so absolute numbers are not comparable with pass 7; compare the Main and Pass 8 columns. Scoring is a single-reviewer estimate with visible noise of a few points.

| Camera | Main | Pass 8 | Gap to 80 |
| --- | ---: | ---: | ---: |
| Square street | 62 | 62 | 18 |
| 8th Street | 60 | 62 | 18 |
| Crystal Bridges street | 55 | 62 | 18 |
| Walmart Museum | 66 | 66 | 14 |
| Neighborhood street | 63 | 67 | 13 |
| Square aerial | 58 | 63 | 17 |
| 8th Street aerial | 50 | 55 | 25 |
| Crystal Bridges aerial | 46 | 52 | 28 |
| Neighborhood aerial | 58 | 55 | 25 |
| XNA aerial | 42 | 55 | 25 |
| Downtown storefront row | 63 | 64 | 16 |
| Residential driveway | 60 | 64 | 16 |
| **Mean** | **56.9** | **60.6** | **19.4** |

No camera reaches 80. aerial-neighborhood scored 3 below Main in the final blind review (an earlier review had it at -2; the final turf fix was applied after that). It is a regression versus Main on this reviewer's scale.

## Priorities: visible in the after captures?
| Priority | Visible? | Notes |
| --- | --- | --- |
| 1 Aerial buildings and roofs | Yes, modest | Rooftop equipment, service rooms, skylights, bulkheads on survey shells (aerial-square +5, aerial-eighth +5). Roofs are still mostly flat boxes. |
| 2 Aerial ground | Partly | Parking stripes, driveways and lot tones read; lawn mottle was brightened and calmed in a final round. Blotchiness is not fully gone. |
| 3 XNA countryside | Yes, strongest | Per-pixel crop rows, field tones, hedge lines and farmsteads (aerial-xna +13). Rows are still soft at flight height. |
| 4 Street fill | Slightly | Porch lamps, bins, hoops, lawn objects, denser Ultra/High fixtures; effect at street cameras is +0 to +4. |
| 5 Crystal Bridges grounds | Yes | Lawn variation, rocks, reeds, benches (street-crystal +7, aerial-crystal +6). |
| 6 Cars and people | Slightly | Wheel wells, door pulls, hats, hair and height variety. Vehicle shell proportions, tailgates and paint palette were not done. |

## What blocks 80
Software rendering at 896 × 503 with no GPU limits small detail, global illumination and post effects; building geometry is still extruded survey shells; foliage is low-poly; people and traffic are sparse. Further gains need geometry-level work (real roof forms, authored facades) and crowd/traffic density.

Rules kept: Teen rating, no blood or gore, blasters only, original names, replica opt-in, no GIS downloads, no reference images committed.
