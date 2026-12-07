# Reference landmark exteriors

Four Bentonville sites have new procedural exteriors and grounds. The supplied photos guided
the building silhouettes, materials and approaches. The models fit the game's existing
compressed map and use its documented OpenStreetMap location and bearing references.
The aerial photos and the map data already in the repository guided the site layouts.
The dimensions and routes are game approximations. [Map and reference credits](../CREDITS.md#reference-landmark-exteriors)

## What changed

| Site | Exterior and grounds |
| --- | --- |
| Crystal Bridges Museum of American Art | Three curved copper-roofed bridge pavilions span linked basins. Framed glass, pale stone galleries and warm window light define the waterside view after dusk. A ribbed canopy, terraces, a boardwalk and a curved arrival court shape the approach. |
| Bentonville Community Center | Long reddish brick and tan-clad wings frame the public entrance. The teal canopy, red curbs, crossings, parking and lawn mark the approach. Behind the aquatics wing are a retention pond, fountain and red spiral slide. |
| Bentonville High School | Stepped brick and gray academic wings wrap a courtyard. The front glazing, accessible parking aisles and crosswalks guide visitors to the entrance. A steel fence carries an original tiger motif, and the sports buildings remain visually distinct from the academic wings. |
| Bentonville West High School | White roofs, gray metal elevations and red masonry distinguish the stepped wings. A covered glass entrance sits above pedestrian crossings and a curved drop-off loop. The bus court and a parked school bus mark the arrival area. |

The new exteriors use original geometry, procedural finishes and lane markings. The museum
continues to use the credited CC0 copper and concrete atlas from the earlier world detail
pass. The supplied photo pixels are absent from the game and comparison gallery.
[Material sources](../CREDITS.md#world-detail-sources)

## Doors and activities

The two Crystal Bridges approaches still lead to the lobby and gallery. In the lobby,
use the gallery map prompt. In the gallery, the exhibit label identifies *Pond at Dusk*.

The Community Center, Tiger Gym and Wolverine Gym retain their existing entrance and
interior layouts. Walk to the marked door and use **F** to enter. Gym free throws and the
other civic activities use the existing interactions. Campus safe-zone rules still apply
indoors and outside.

## Verification

Use a production preview for the browser checks. The landmark runtime lane covers the
walk up to each of the five outdoor doors, indoor movement, activity prompts, room save
and reload, and exit back to the street. The campus checks also exercise the safe-zone
HUD, gear controls and patrol state.

```sh
npm run typecheck
npm run build
VERIFY_RENDERER=swiftshader REFERENCE_LANDMARK_LANE=runtime node tools/verify-reference-landmarks.mjs
```

| Check | Result |
| --- | --- |
| Client and server typechecks, production build | Passed |
| Existing source tests | 466 passed, including 115 online source tests |
| Public doors, indoor activities, save and resume, and exits | 5 walkthroughs passed |
| Existing landmark checks | 13 passed |
| World-edge and interior save recovery | 6 passed |
| Solid world, camera clearance, swimming and pool access | 16 passed |
| Matched exterior draw calls | 7 views passed |

## Matched performance

The exterior lane holds the camera, time of day, renderer and graphics settings across
both builds. It checks p95 draw calls against the baseline. Run the same verification
script against each build with its `VERIFY_URL`. Set `REFERENCE_LANDMARK_LANE=perf`
and point `REFERENCE_LANDMARK_BASELINE` at the baseline report for the second run.

Compared `origin/main` at `2dc8e82` with the landmark code at `519cc8e` in Chromium
SwiftShader. Both used a 1280 × 720 viewport, a fixed 512 × 288 render buffer, a 180 m
draw distance, and disabled shadows and adaptive resolution. The same inspection-only
camera selected each scene on both builds. Each timed view used three rounds of 60
rendered frame intervals, after warming up for 25 rendered frames each round. The three
supplemental views used 16 intervals for draw and triangle counts.

| View | Frame intervals | Mean ms before → after | p95 ms before → after | p95 draws before → after | Median triangles before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Crystal Bridges ravine at dusk | 180 | 27.59 → 26.39 | 50.00 → 50.00 | 15 → 15 | 15,168 → 11,016 |
| Crystal Bridges opposite elevated view | 16 | — | — | 28 → 28 | 24,160 → 24,316 |
| Community Center public entrance | 180 | 22.78 → 24.35 | 50.00 → 50.00 | 20 → 18 | 4,452 → 6,034 |
| Community Center rear lawn and pond | 16 | — | — | 15 → 14 | 5,440 → 7,628 |
| Bentonville High campus from above | 16 | — | — | 22 → 22 | 4,736 → 7,374 |
| Bentonville High street entrance | 180 | 23.15 → 28.42 | 33.40 → 50.00 | 23 → 20 | 4,574 → 6,812 |
| Bentonville West entry and drop-off court | 180 | 21.85 → 24.54 | 33.40 → 50.00 | 23 → 22 | 6,856 → 6,652 |

All seven views matched or improved p95 draw calls. Average frame time rose at the
Community Center entrance and both high school approaches. Both school approaches also
had higher p95 frame times. The at-or-better frame-time target remains open on software.
Hardware GPU frame times remain unmeasured.

## Comparison gallery

The seven comparison plates place original architectural diagrams beside updated game
captures. The diagrams show shapes and site cues from the supplied viewpoints. Two
additional plates show the main and updated builds at the same camera positions.
The game captures use a 1280 × 720 viewport, 100% render resolution and 500 m view
distance with the HUD hidden. The performance table uses a separate capture setting.

| Site | Matched views and architectural cues |
| --- | --- |
| Crystal Bridges | Three ribbed roof spans, warm glazing and a diagonal footbridge appear above the ponds. [01. Forest ravine at dusk](reference-landmarks/cb-1-comparison.webp) · [02. Opposite elevated view](reference-landmarks/cb-2-comparison.webp) |
| Bentonville Community Center | A flat canopy on brick columns frames the front drop-off. The rear red slide stands beside the gym and natatorium. [03. Entrance from the left](reference-landmarks/commons-3-comparison.webp) · [04. Rear lawn and pond](reference-landmarks/commons-4-comparison.webp) |
| Bentonville High School | Courtyard wings and parking frame the athletic grounds. Tall entry glazing, a diagonal curb and vertical fence bars mark the street elevation. [05. Campus from above](reference-landmarks/tiger-5-comparison.webp) · [06. Street entrance from the west](reference-landmarks/tiger-6-comparison.webp) |
| Bentonville West High School | Stepped gray and white wings frame the canopy, drop-off island and bus court. [07. Entry and drop-off court](reference-landmarks/west-7-comparison.webp) |

- [Matched main and updated views at Crystal Bridges and the Community Center](reference-landmarks/landmarks-matched-museum-and-commons.webp)
- [Matched main and updated views at both high schools](reference-landmarks/landmarks-matched-high-schools.webp)
- [Day, dusk and night views at all four sites](reference-landmarks/landmarks-lighting.webp)
