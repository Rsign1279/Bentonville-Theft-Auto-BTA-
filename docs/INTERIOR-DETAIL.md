# Bentonville interiors

Use the existing street doors to enter the 18 indoor locations. Each keeps its original
entry, return point and saved room ID. The schools and Community Center have new
connected rooms inside their existing entrances. Their campus safe zones still stow
practice gear and keep patrol activity outside the indoor play areas.

| Enterable location | What to look for |
| --- | --- |
| Bentonville High School | Tiger-orange locker hall, science lab, art classroom, cafeteria, front office, school library, hardwood gym and sideline bleachers. |
| Bentonville West High School | Blue-and-teal halls, different classroom and cafeteria wings, media classroom, design classroom, front office, library, gym and bleachers. |
| Bentonville Community Center | Two-height reception, court markings, basketball hoops, pool deck and lane ropes, activity studio, study room and a community information board. |
| Five & Dime, Ozark Coffee, Hwy 71 Diner | Store displays and checkout, a working café counter and seating, diner booths, service supplies and original room signs. |
| Paper & Ink Loft, Trailhead Outfitters | Living and writing spaces, kitchenette and garment storage, gear shelving and a fitting area. |
| Stride House, Ozark Hotel Game Room | Exercise equipment and check-in, playable billiards, cues and spectator seating. |
| Motor Works | Service counter, workbench and tools, and a vehicle display beside the legacy sales route. |
| Crystal Bridges | Admissions and seating in the lobby. Gallery 02 retains the print exhibit and the original contract route. |
| Bentonville Public Library, Scott Family Amazeum | Reading and study spaces, book stacks and children's area. The Amazeum has distinct tinkering, water and climbing exhibits. |
| Thaden Field Terminal / Hangar Café | Café seating, runway viewing, terminal displays and a flight simulator. |
| Square Patrol Desk, Bentonville Police | Neighborhood and municipal front desks, seating, signage and everyday staff activity. |

The designs use game-scaled dimensions informed by existing map cues. The school and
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

## Matched-scene results

Main `382ef56` and interior detail `5e3b611` use the same Chromium SwiftShader settings and camera fixtures. Lower frame times are better.

| Scene | Opening draws | Median draws | Median triangles | Mean ms | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Square daylight | 49 → 49 | 49 → 49 | 26,614 → 26,614 | 41.97 → 39.43 | 33.4 → 33.4 | 66.7 → 50.1 |
| Five & Dime | 13 → 13 | 13 → 13 | 7,284 → 6,400 | 24.46 → 21.06 | 16.7 → 16.7 | 50.0 → 33.4 |
| Motor Works | 13 → 13 | 13 → 13 | 8,424 → 4,952 | 25.15 → 19.06 | 16.7 → 16.7 | 50.0 → 33.3 |
| Gallery 02 | 24 → 23 | 24 → 23 | 7,942 → 5,214 | 25.93 → 19.14 | 16.7 → 16.7 | 50.0 → 33.3 |
| Ozark Coffee | 13 → 14 | 13 → 14 | 6,684 → 9,182 | 23.61 → 19.75 | 16.7 → 16.7 | 50.0 → 33.4 |
| Stride House | 13 → 13 | 13 → 13 | 8,724 → 7,348 | 23.38 → 18.90 | 16.7 → 16.7 | 50.0 → 33.3 |
| Ozark Hotel Game Room | 14 → 14 | 14 → 14 | 8,868 → 10,286 | 23.92 → 19.13 | 16.7 → 16.7 | 49.9 → 33.4 |
| Paper & Ink Loft | 13 → 14 | 13 → 14 | 7,908 → 6,702 | 23.76 → 22.22 | 16.7 → 16.7 | 50.0 → 33.5 |
| Square Patrol Desk | 12 → 12 | 12 → 12 | 7,920 → 4,262 | 23.22 → 18.83 | 16.7 → 16.7 | 50.0 → 33.3 |
| Trailhead Outfitters | 12 → 13 | 12 → 13 | 6,624 → 7,278 | 25.85 → 20.29 | 16.7 → 16.7 | 50.0 → 33.4 |
| Hwy 71 Diner | 13 → 13 | 13 → 13 | 7,944 → 7,934 | 23.76 → 18.52 | 16.7 → 16.7 | 50.0 → 33.3 |
| Crystal Bridges Lobby | 14 → 12 | 14 → 12 | 8,544 → 4,394 | 25.00 → 19.29 | 16.7 → 16.7 | 50.0 → 33.4 |
| Bentonville Police | 14 → 12 | 14 → 12 | 7,032 → 4,130 | 23.76 → 17.36 | 16.7 → 16.7 | 50.0 → 16.8 |
| Bentonville Community Center | 14 → 14 | 14 → 14 | 9,060 → 9,940 | 25.77 → 22.84 | 16.7 → 16.7 | 50.0 → 50.0 |
| Bentonville High School | 13 → 13 | 13 → 13 | 7,380 → 7,112 | 23.53 → 22.30 | 16.7 → 16.7 | 50.0 → 49.9 |
| Bentonville West High School | 13 → 13 | 13 → 13 | 7,380 → 6,680 | 26.39 → 21.76 | 16.7 → 16.7 | 50.0 → 33.4 |
| Bentonville Public Library | 14 → 14 | 14 → 14 | 11,004 → 6,872 | 28.32 → 22.38 | 33.3 → 16.7 | 50.0 → 33.4 |
| Scott Family Amazeum | 14 → 13 | 14 → 13 | 8,208 → 5,302 | 24.77 → 19.60 | 16.7 → 16.7 | 50.0 → 33.4 |
| Thaden Field Terminal | 13 → 13 | 13 → 13 | 10,212 → 6,674 | 26.93 → 20.68 | 16.7 → 16.7 | 50.0 → 33.4 |
| Moving rainy pursuit | 58 → 58 | 54 → 54 | 32,086 → 32,260 | 46.54 → 47.98 | 50.0 → 50.0 | 66.7 → 66.7 |

The average of the 18 room means fell from 24.86 to 20.17 ms (18.9%). Mean frame time met or improved on main in 18/18 rooms. Median and p95 met or improved on main in 18/18 and 18/18 rooms, respectively. The Square and moving rainy pursuit held their 49 and 58 opening draw calls.

The moving rainy pursuit had unchanged median and p95 in the full run, with mean
frame time rising from 46.54 to 47.98 ms and pooled p95 from 66.7 to 83.3 ms.
Five isolated alternating main/candidate pairs had a pooled mean of
49.77 → 49.82 ms, median of 50.0 → 50.0 ms and pooled p95 of 83.3 → 100.0 ms.
The engine opened at the same draw count in each pair, at 58 in four pairs
and 57 in the fifth. Tail frame times varied between repeats.

| Isolated pair | Mean ms | p95 ms |
| --- | ---: | ---: |
| 1 | 47.89 → 48.10 | 83.3 → 83.4 |
| 2 | 53.93 → 51.14 | 100.0 → 100.0 |
| 3 | 46.53 → 48.05 | 83.3 → 116.6 |
| 4 | 46.76 → 50.22 | 66.7 → 116.6 |
| 5 | 53.93 → 51.75 | 100.0 → 83.4 |

## Final wayfinding check

The final wayfinding follow-up at `abe524d` gives these three venues their own wall-sign headers. The table repeats their matched captures and measurements with those headers in place.

| Scene | Mean ms | Median ms | p95 ms | Opening draws |
| --- | ---: | ---: | ---: | ---: |
| Hwy 71 Diner | 23.76 → 19.44 | 16.7 → 16.7 | 50.0 → 33.4 | 13 → 13 |
| Crystal Bridges Lobby | 25.00 → 18.90 | 16.7 → 16.7 | 50.0 → 33.3 | 14 → 12 |
| Bentonville Police | 23.76 → 19.21 | 16.7 → 16.7 | 50.0 → 33.3 | 14 → 12 |

## Screenshot comparisons

Main is on the left and the update is on the right on the first five boards. The last three boards show the new campus rooms.

### Campus entrances

![Both school gyms and the Community Center at the same entrance pose](interior-detail/campus-entries.webp)

### Shops and loft

![Five & Dime, Motor Works, Paper & Ink Loft and Trailhead Outfitters](interior-detail/shops-and-loft.webp)

### Food and recreation

![Ozark Coffee, Stride House, Ozark Hotel Game Room and Hwy 71 Diner](interior-detail/food-and-recreation.webp)

### Arts and learning

![Gallery 02, Crystal Bridges Lobby, Bentonville Public Library and the Amazeum](interior-detail/arts-and-learning.webp)

### Public service and airfield

![Square Patrol Desk, Bentonville Police and Thaden Field Terminal](interior-detail/public-service-and-airfield.webp)

### Community Center rooms

![Reception, basketball court, lap pool, studio and study room](interior-detail/community-center-rooms.webp)

### Bentonville High School rooms

![Bentonville High front office, science lab, library, art classroom and cafeteria](interior-detail/bentonville-high-rooms.webp)

### Bentonville West High School rooms

![West High media classroom, cafeteria, front office, design classroom and library](interior-detail/bentonville-west-rooms.webp)
