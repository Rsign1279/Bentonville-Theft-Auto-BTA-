# Bentonville interiors

Use the existing street doors to enter the 18 indoor locations. Each keeps its original
entry, return point and saved room ID. The schools and Community Center have new
connected rooms inside their existing entrances. Their campus safe zones still stow
practice gear and keep patrol activity outside the indoor play areas.

| Enterable location | What to look for |
| --- | --- |
| Bentonville High School | Tiger-orange locker hall, science lab, art classroom, cafeteria, front office, school library, hardwood gym and sideline bleachers. |
| Bentonville West High School | Navy-and-gold halls, different classroom and cafeteria wings, media classroom, design classroom, front office, library, gym and bleachers. |
| Bentonville Community Center | Two-height reception, court markings, basketball hoops, pool deck and lane ropes, activity studio, study room and a community information board. |
| Five & Dime, Ozark Coffee, Hwy 71 Diner | Store displays and checkout, a working café counter and seating, diner booths, service supplies and original room signs. |
| Paper & Ink Loft, Trailhead Outfitters | Living and writing spaces, kitchenette and garment storage, gear shelving and a fitting area. |
| Stride House, Ozark Hotel Game Room | Exercise equipment and check-in, playable billiards, cues and spectator seating. |
| Motor Works | Service counter, workbench and tools, and a vehicle display beside the legacy sales route. |
| Crystal Bridges | Admissions and seating in the lobby. Gallery 02 retains the print exhibit and the original contract route. |
| Bentonville Public Library, Scott Family Amazeum | Reading and study spaces, book stacks and children's area. The Amazeum has distinct tinkering, water and climbing exhibits. |
| Thaden Field Terminal / Hangar Café | Café seating, runway viewing, terminal displays and a flight simulator. |
| Square Patrol Desk, Bentonville Police | Neighborhood and municipal front desks, seating, signage and everyday staff activity. |

The designs use ordinary building dimensions and existing map cues. The school and
Community Center wings are fictional arrangements of public-facing facilities.
Bentonville's actual campus positions and building context are recorded in the game's
map sources. [Art and geographic credits](../CREDITS.md#interior-detail)

## Rendering and navigation

The engine builds a room's scene group on first entry. Only the active room
draws or submits its ambient residents. Room furnishings are instanced by primitive,
wayfinding shares one atlas per room, and ambient gestures use the existing character
box batch. The software renderer culls off-camera furnishings inside each batch
and computes lighting at vertices on indoor architecture, furnishings and floor
surfaces. Floors use original procedural finishes.

Activity markers and ambient walking routes use room-local coordinates. Static
obstacles hold the visible wall and furniture footprints, and the shared navigation
test checks the original interaction positions and door approach against them.
Indoor residents read, supervise desks, browse, stretch, chat and walk on short
fixed paths. Players use existing activities at desks, courts, exhibits and related
stations.

## Reproduce the comparison

Use the production build at `382ef56` for the baseline. Run `npm ci` and
`npm run build` in a baseline worktree and in the candidate checkout.
Serve those builds on ports 4206 and 4207, respectively, with
`npm run preview -- --host 127.0.0.1 --port <port> --strictPort`.
From the candidate checkout, use the same Chromium executable for both runs
and run them one at a time.

```sh
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  VERIFY_URL=http://127.0.0.1:4206 INTERIOR_LABEL=before INTERIOR_REVISION=382ef56 \
  node tools/verify-interior-detail.mjs

CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  VERIFY_URL=http://127.0.0.1:4207 INTERIOR_LABEL=after INTERIOR_REVISION=$(git rev-parse --short HEAD) \
  INTERIOR_BASELINE=artifacts/interior-detail-before/interior-detail-metrics.json INTERIOR_EXTRA_SHOTS=1 \
  node tools/verify-interior-detail.mjs
```

The script starts fresh room sessions, uses the street door to enter, walks
inside with the normal controls, and checks the street exit. It saves JSON
and PNGs under `artifacts/interior-detail-before` and `artifacts/interior-detail-after`.
The Performance preset uses a 1280 × 720 viewport and 512 × 288 internal
resolution on SwiftShader, with shadows off and fixed resolution. Each
stationary view uses three warmed rounds of 72 browser frame intervals.
The moving rain route may collect a few extra frames. Median and p95 are
the medians of the per-round percentiles. The mean uses all intervals.
Measurements cover warmed rendering. The 15 new-wing views are additional
after screenshots.
