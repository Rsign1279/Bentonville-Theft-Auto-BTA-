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

The 14 HUD browser checks exercise normal keyboard controls, the Xbox mapping through the game's controller loop, and native Playwright touch taps. They check red and blue radar pixels, live operation of both station buttons, reverse, the pedal bike, and a real vehicle impact that consumes armor and persists the updated value. The touch layout is checked in portrait, landscape, and at 320 × 240. The source suite covers radar projection and caching, field journal compatibility, vehicle telemetry, and keyboard focus.

## Matched performance

The production comparison uses the same renderer, resolution, camera and weather fixtures on both builds. The quiet Square, Crystal Bridges pond and rainy night pursuit cover the radar on foot and the dashboard while driving.

Run `tools/verify-solid-water-perf.mjs` for each build. In the matched run, `SOLID_WATER_ONLY` was `quiet-square,crystal-bridges-pond,staged-rainy-chase`. Save the first run's `solid-water-metrics.json` and pass its path to `SOLID_WATER_BASELINE` on the second run to check scene equivalence. Each build uses three rounds with at least 72 animation frame intervals per scene and round. Mean is over all intervals. Median and p95 use the middle value from the three rounds.

The baseline was `origin/main` at `5fc01ee`. The HUD build was `3629dfc`. Headless Chromium 156 used ANGLE SwiftShader, the Performance preset, a 1280 × 720 viewport, a fixed 512 × 288 render buffer, a 180 m draw distance and shadows off on both builds. The final touch adjustment in `6141ab9` applies at widths up to 430 px and heights up to 320 px.

| Scene | Mean ms before → after | Median ms before → after | p95 ms before → after | Median draws before → after | Median triangles before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quiet Square | 47.61 → 47.22 | 50.0 → 50.0 | 66.6 → 66.8 | 49 → 49 | 26,782 → 26,782 |
| Crystal Bridges pond | 31.71 → 28.39 | 16.7 → 33.3 | 50.0 → 50.0 | 14 → 14 | 15,198 → 15,198 |
| Rainy pursuit | 52.46 → 58.64 | 50.0 → 50.0 | 66.7 → 83.4 | 55 → 55 | 32,600 → 32,632 |

The camera, weather, traffic and pursuit checks passed. Starting draw counts stayed at 49, 14 and 58. The pursuit exceeded the frame-time target for mean and per-round p95 in this software renderer. Its p95 across all pooled intervals was 83.4 ms on both builds. Performance on a hardware GPU was outside this measurement.

## Screenshots

[Matched Square and rainy pursuit on both builds](cockpit-hud/hud-before-after.webp)

[Radar, dashboard, pursuit and portrait touch controls](cockpit-hud/hud-in-play.webp)
