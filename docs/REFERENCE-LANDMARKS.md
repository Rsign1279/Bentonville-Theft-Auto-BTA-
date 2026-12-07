# Reference landmark exteriors

Four Bentonville sites have new procedural exteriors and grounds. The supplied photos guided
the building silhouettes, materials and approaches. The models fit the game's existing
compressed map and use its documented OpenStreetMap location and bearing references.
The dimensions and routes are game approximations. [Map and reference credits](../CREDITS.md#reference-landmark-exteriors)

## What changed

| Site | Exterior and grounds |
| --- | --- |
| Crystal Bridges Museum of American Art | Three curved copper-roofed bridge pavilions span linked basins. Framed glass, pale stone galleries and warm window light define the waterside view after dusk. A ribbed canopy, terraces, a boardwalk and a curved arrival court shape the approach. |
| Bentonville Community Center | Long reddish brick and tan-clad wings frame the public entrance. The teal canopy, red curbs, crossings, parking and lawn mark the approach. Behind the aquatics wing are a retention pond, fountain and red spiral slide. |
| Bentonville High School | Stepped brick and gray academic wings wrap a courtyard. The front glazing, accessible parking aisles and crosswalks guide visitors to the entrance. A steel fence carries an original tiger motif, and the sports buildings remain visually distinct from the academic wings. |
| Bentonville West High School | White roofs, gray metal elevations and red masonry distinguish the stepped wings. A covered glass entrance sits above pedestrian crossings and a curved drop-off loop. The bus court and parked buses mark the school arrival area. |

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

<!-- Add verified source, browser, and regression results here. -->

## Matched performance

The exterior lane uses the same views, time of day, renderer and graphics settings on
the baseline and candidate builds. It reports frame times, draw calls and triangles
from rendered frames and checks the candidate against the baseline draw budget.
Set `REFERENCE_LANDMARK_LANE=perf` and pass the baseline results path in
`REFERENCE_LANDMARK_BASELINE` on the candidate run.

<!-- Add measured before/after results, revisions, hardware or software renderer, frame counts, and any exceptions here. -->

## Comparison gallery

The gallery pairs original cue diagrams with matched baseline and updated game renders.
The diagrams depict the main shapes and site cues from the seven supplied viewpoints.

<!-- Add the seven matched comparison views or the verified gallery link here. -->
