# Radar and vehicle dashboard

## In the field

The circular radar rotates with the camera. The arrow in its center shows your actual heading, so turning the camera alone changes the map around the arrow. The `N` marker identifies north. Open the full atlas with **M** or the radar's **Map** button to pan, zoom, or place a waypoint.

| Radar mark | Meaning |
| --- | --- |
| Pale solid or dashed lines | Streets, highways, and trails |
| Green bag | A shop or service counter |
| Small gold dot | A local landmark or point of interest |
| Amber diamond | A mission marker or an active objective |
| Teal ring | A waypoint you marked in the atlas |
| Small teal dot | A nearby teammate in your invite-only lobby |
| Blue/red dot and cone | A nearby patrol unit and its heading during a pursuit |

Active objectives and waypoints can appear on the rim when their destinations are outside the radar radius. Wanted stars and the arrest meter appear in the upper right. The cones show patrol heading. With the system's reduced-motion preference enabled, HUD transitions are instantaneous and patrol blips hold a steady blue.

Health and armor read from your current player state. At the Motor Works counter, choose **Fit protective padding** to refill armor for free. Each point of padding absorbs one point of damage before it reaches health. The local field journal saves the remaining armor. An older save opens with empty armor, and an exhibition race starts with its own loadout and restores your town loadout when you leave.

## Behind the wheel

| Reading | Source and units |
| --- | --- |
| Make, model, speed, and gear | Fictional model names, actual speed in MPH, and the current automatic gear band or **R** in reverse |
| Fuel | Fuel remaining and total tank capacity in liters |
| Engine and body | Engine health and body condition as percentages. Body condition also shows its damage percentage. Both derive from the game's vehicle damage state. |
| Performance | Nominal top speed in MPH, acceleration and braking in m/s², and dry grip from the model's tuning. Actual performance varies with road grip and condition. |
| Radio | Current station and track or station segment. The station label indicates when the radio is muted. |

The pedal bike shows its own speed, condition, and performance readings. Fuel, engine, and radio are unavailable on the bike. Shuttle passengers see Walton Link and the next-stop objective, with driver instruments unavailable.

| Input | Next station | Previous station |
| --- | --- | --- |
| Keyboard | **R** or **↑** | **↓** |
| Xbox controller | **X** | **D-pad Down** |
| Touch | Right station arrow | Left station arrow |

Tap **Map** to open the atlas on a touch screen. Use the context button to enter a nearby vehicle or exit after slowing down. The station arrows also support native keyboard focus when the pointer is unlocked. [Map data, HUD art, and radio credits](../CREDITS.md#radar-and-vehicle-dashboard)

## Verification

Run the HUD source checks and browser suite against a production preview. Set `VERIFY_URL` if the preview uses a different origin.

```sh
node --test tools/hud-*.test.mjs tools/player-armor.test.mjs tools/vehicle-telemetry.test.mjs
VERIFY_RENDERER=swiftshader VERIFY_URL=http://127.0.0.1:4173 node tools/verify-cockpit-hud.mjs
```

<!-- Add final runtime test counts and note any limitations before opening the pull request. -->

## Matched performance

The production comparison uses the same renderer, resolution, camera and weather fixtures on both builds. The quiet Square, Crystal Bridges pond and rainy night pursuit cover the radar on foot and the dashboard while driving.

<!-- Add the final before/after table, comparison method details and any measured exceptions. -->

## Screenshots

<!-- Link the before/after comparisons and the current driving and touch layouts. -->
