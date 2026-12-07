# Solid terrain and swimming

## Movement and collisions

The city registers permanent physics shapes as it places its art. The hills, bluffs and ridges
use the rendered vertex positions and transforms in Rapier trimeshes. Building footprints,
posts, fences and bridge decks use fitted collision shapes. Broad landscape limits include
physical boundaries, and the lake, pond and creek have cutouts in the ground collider.
Road and paver support is shared by the terrain sampler and the vehicle suspension.

Rapier tests vehicle motion through the full body width and length. It uses continuous collision
detection for fast motion and relative-motion sweeps for a fast closing pair of cars.
Wheel contact supports shallow grades. A steep face causes a wall impact, while a high-speed
vehicle contact slows both vehicles and retains the established damage and recovery rules.
Players use a swept capsule and the following camera uses a swept sphere against the same
static geometry. Existing indoor route solids continue to protect room furnishings.

Some visibly overlapping landforms near Crystal Bridges were moved with their colliders.
The Greenway and museum service road keep their existing routes through the landscape.

## Water controls

| Action | Control |
| --- | --- |
| Enter from a bank or pool deck | Walk into the water |
| Swim at Lake Bella Vista's marked launch | F or the usual interact button |
| Move | Usual movement controls |
| Breaststroke and freestyle | Swim on the surface and hold Shift to blend into freestyle |
| Dive or rise | C/Ctrl to dive and Space to ascend |
| Use a ladder | Interact near the ladder at the surface |
| Return from a bank or take the safe way out | Swim onto the bank or use the interact prompt |

The swimmer treads when idle, glides and kicks underwater, and climbs onto a deck at a
ladder. The breath meter appears underwater. Running low on breath brings the swimmer back
to the surface to recover. Clothes darken when wet and dry progressively after leaving.
The Trail Club still offers its lake scuba and kayak activities.

Lake Bella Vista, Crystal Bridges Pond, the playable Coler Creek stretch and the Community
Center pool use the same water boundary and depth data for movement and rendering. Wave lighting,
procedural sky and shoreline reflections, warped bed transmission, caustics, ripples and
underwater shafts vary with position and light. The renderer limits nearby wildlife and depth
effects by distance and quality. Fish and turtles are decorative wildlife. The beds, water
patterns, and animals were modeled for the game. [Credits](../CREDITS.md#solid-terrain-and-water)

## Verification

The high-speed browser test drives into a wall, tree, pole, hillside, bluff, another car and
the world edge. It checks physical position, speed loss and recorded impacts. The same suite
walks to a wall, enters water from a real launch and a bank, dives and resurfaces, and climbs
out at the Community Center pool.
