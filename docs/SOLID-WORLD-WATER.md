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
The Greenway and museum service road keep their existing routes through the landscape.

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
viewpoints. Fish and turtles are scenery. The beds, water patterns, and animals were modeled for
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
