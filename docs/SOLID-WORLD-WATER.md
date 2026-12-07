# Solid terrain and swimming

## Movement and collisions

The city registers permanent physics shapes as it places its art. The hills, bluffs and ridges
use the rendered vertex positions and transforms in Rapier trimeshes. Building footprints,
posts, fences and bridge decks use fitted collision shapes. Leaves, grass and fine facade trim
are decorative. The world has physical boundaries, with cutouts where outdoor basins sit.
Road and paver support is shared by the terrain sampler and the vehicle suspension.

Rapier tests the chassis and cabin of mounted cars. It uses continuous collision detection
at speed and relative-motion sweeps for closing pairs of cars. Suspension follows gentle
slopes. Steep ground and hard contacts can deflect the car, reduce its speed and cause
impact-scaled vehicle damage. Vehicle impacts slow the other car too.
Players use a swept capsule and the following camera uses a swept sphere against the same
static geometry. Existing indoor route solids continue to protect room furnishings. Bicycles,
traffic, the glider and the skydiving rig use fitted swept shapes for their active motion.

Some visibly overlapping landforms near Crystal Bridges were moved with their colliders.
The Greenway keeps its existing route through the landscape. The Crystal Bridges service loop
has a compacted surface through its bend. I‑49 keeps a painted center separator and moves
solid barriers to the shoulder with room for cross streets and ramps.

## Water controls

| Action | Control |
| --- | --- |
| Enter from a bank or pool deck | Walk into the water |
| Swim at Lake Bella Vista's marked launch | F or the usual interact button |
| Move | Usual movement controls |
| Breaststroke and freestyle | Swim on the surface and hold Shift or controller X to blend into freestyle |
| Dive or rise | C/Ctrl or controller Y to dive. Space or controller A to ascend. |
| Use a ladder | Interact near the ladder at the surface |
| Return from a bank or take the safe way out | Swim onto the bank or use the interact prompt |

The swimmer treads when idle, glides and kicks underwater, and climbs onto a deck at a
ladder. The breath meter appears underwater. Running low on breath lifts the swimmer toward
the surface. Under a solid overhang, swim to open water or interact to return safely.
Clothes darken when wet and dry progressively after leaving.
The Trail Club still offers its lake scuba and kayak activities.

Lake Bella Vista, Crystal Bridges Pond, the playable Coler Creek stretch, and both the Community
Center and Memorial Park pools use shared boundary and depth data. Transparent waves reveal the
modeled beds. The shader bends a sampled caustic pattern to approximate refraction and changes
the procedural sky and shoreline reflections with viewing angle. Splashes, ripples, and shafts
of light vary with activity and conditions. A simpler software view draws the pond from high
viewpoints with depth and reflections in one pass. Fish and turtles are scenery. The beds, water patterns, and animals were modeled for
the game. [Credits](../CREDITS.md#solid-terrain-and-water)

## Verification

The high-speed browser test drives into a wall, tree, pole, hillside, bluff, another car and
the world edge. It checks physical position, speed loss and recorded impacts. The same suite
checks the courthouse camera, enters water from a launch, bank and outdoor pool deck, changes
surface strokes, dives and resurfaces, and climbs out at the lake dock and Community Center.
The separate save check covers legacy positions outside all four boundaries, a valid West High
save and an indoor Community Center save.

Run the browser checks against a production preview using the preview origin in `VERIFY_URL`.
`CHROMIUM_PATH` may point to the system Chromium and `OUTPUT_DIR` may point to an artifact folder.

```sh
VERIFY_RENDERER=swiftshader node tools/verify-solid-world-water.mjs
VERIFY_RENDERER=swiftshader node tools/verify-solid-save-world-edge.mjs
```

## Matched performance

The baseline was `origin/main` at `fce2093`, and the optimized game build was `e8ab02a`. Both production builds used Chromium with
SwiftShader at the Performance preset, a 1280×720 viewport, a fixed 512×288 internal
resolution, and a 180 m draw distance. Each scene used three warmed blocks of at least 72
frame intervals. The harness matched camera placement, time, weather and pursuit workload.
Mean is over all collected intervals. The p50 and p95 are medians across the three blocks.

| Scene | Mean ms, main → branch | p50 ms, main → branch | p95 ms, main → branch | Median draws, main → branch | Median triangles, main → branch |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quiet Square | 43.29 → 41.59 | 33.4 → 33.4 | 66.7 → 66.6 | 49 → 49 | 26,768 → 26,782 |
| Coler forest trail | 21.91 → 20.76 | 16.7 → 16.7 | 33.4 → 33.4 | 14 → 16 | 5,850 → 6,050 |
| East town edge | 25.00 → 24.30 | 16.7 → 16.7 | 50.0 → 50.0 | 15 → 15 | 3,862 → 3,862 |
| Lake Bella Vista bank | 19.52 → 19.75 | 16.7 → 16.7 | 33.4 → 33.4 | 18 → 18 | 5,432 → 5,780 |
| Crystal Bridges pond | 28.93 → 24.53 | 33.2 → 16.7 | 50.1 → 49.9 | 15 → 14 | 15,111 → 15,198 |
| Rainy night pursuit | 56.88 → 51.72 | 50.0 → 50.0 | 83.4 → 66.8 | 54 → 55 | 32,064 → 32,632 |

The first sampled draw counts for the Square and pursuit stayed at 49 and 58.
Median and p95 held or improved in all six scenes. The Lake Bella Vista bank mean rose
0.23 ms. Repeating the unchanged `main` build gave mean frame times of 46.76 ms at the Square,
29.78 ms at the pond and 50.22 ms in the pursuit. The optimized pursuit's mean was 1.50 ms higher
than that repeat and its p95 was 16.6 ms lower than both main runs. These measurements cover
one software adapter. The swimming and underwater captures are visual checks.

To repeat the comparison, build and preview each revision, then run the same harness
against each preview. Use the baseline report for the candidate's camera and settings checks.

```sh
VERIFY_RENDERER=swiftshader VERIFY_URL=http://localhost:4216 SOLID_WATER_LABEL=main OUTPUT_DIR=artifacts/solid-main node tools/verify-solid-water-perf.mjs
VERIFY_RENDERER=swiftshader VERIFY_URL=http://localhost:4227 SOLID_WATER_LABEL=candidate OUTPUT_DIR=artifacts/solid-candidate SOLID_WATER_BASELINE=artifacts/solid-main/solid-water-metrics.json SOLID_WATER_CANDIDATE_SHOTS=1 node tools/verify-solid-water-perf.mjs
```

## Screenshots

- [Matched water scenes](solid-world-water/matched-water.webp) show Coler, Lake Bella Vista and Crystal Bridges from the baseline and candidate cameras.
- [Matched street scenes](solid-world-water/matched-streets.webp) show the Square, the east edge and the rainy pursuit.
- [Swimming and diving](solid-world-water/in-play-water.webp) shows lake wildlife, the breath meter, both public pools and the Community Center ladder.
