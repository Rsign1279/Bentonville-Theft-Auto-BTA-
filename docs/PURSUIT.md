# Free Roam pursuit

Free Roam patrols respond to reported incidents, look for the player and search around
the last reported position when they lose sight. The system applies during eligible
solo Free Roam. Story missions and contracts keep their authored pursuit sequences.

## What brings patrols

Patrol sightings can raise a star immediately. Nearby witnesses can call the patrol
desk. Their report describes the incident location and reaches dispatch after a short
delay. Smaller driving incidents build pressure over time. The game tracks speeding,
crossing a red light, tailgating or repeatedly honking around patrols, driving on
sidewalks, yards or parks, trespassing in the marked airfield area, eligible street actions,
and significant impacts. Existing street actions such as taking an occupied car or
grabbing stock from a kiosk also trigger a direct response. **V** or **D-pad Left** sounds
the horn while driving.

## Reading the pursuit

| HUD | Meaning |
| --- | --- |
| **Spotted** or **Pursuit active** | A patrol can see you. |
| **Police searching** | The patrol is checking the last reported area. The search meter shows progress toward losing the current star. |
| **Patrol lost** | The pursuit has ended. |
| Capture meter | Nearby officers are closing in while you are stopped or moving slowly. |
| Scanner | Captions for the current game-generated dispatch or patrol call. Local speech availability depends on your browser and device. |

The radar shows ground units and their viewing cones. While patrols are searching, it
marks the last-known area. A helicopter or an active road mat gets its own marker.
Scene geometry can block patrol sight.

## Response and losing stars

One star starts a single ground response. Further stars add ground units, more coverage,
and longer searches. Drivers use the road network to flank and predict turns, then fan
out from the last reported position. Officers leave cars to search on foot. At three stars
and above, a roadblock can appear with a bypassable amber slowdown mat. Patrols favor
mapped highway ramps and the street approach to the museum bridges. Interceptors can
nudge a car off its line during a contact. A searchlight helicopter can assist at five
stars. At six stars, the response includes an armored-style patrol Wagon. A search dog
can follow and bark during high-level on-foot searches.

The search meter fills while you stay out of patrol sight. A sighting or a fresh report
renews the search. Each full meter clears one star. Changing vehicles while already out
of sight can shorten the current star's remaining search. Buildings, tunnel roofs and
bridge decks can interrupt sight. Indoor hiding still uses the full search timer. Visit
the Motor Works paint bay and use **F** after stopping out of sight for a **$75** respray.
The bay declines an approach that patrols have seen, including after a save and reload.
Campus safe zones still stand patrols down and keep normal school and civic activities
available.

In Settings, **Police pursuit difficulty** offers Relaxed, Standard, and Challenging.
Difficulty changes pressure, sight range, speed, and how long patrols search. The
table gives Standard search times in seconds of play and the fine at each level.

| Stars | Seconds without a sighting or report | Check-in fine |
| ---: | ---: | ---: |
| 1 | 15 | $45 |
| 2 | 23 | $55 |
| 3 | 34 | $65 |
| 4 | 45 | $80 |
| 5 | 58 | $95 |
| 6 | 72 | $110 |

## Patrol check-in

Stop near an officer and use **F** to submit when the prompt appears. If the capture
meter fills during a Free Roam pursuit, **Stopped by Patrol** ends the chase. Select
**Continue** to leave the patrol station on foot.
The charge is capped by the cash you have.

## Verification

Use a production preview for the browser checks.

```sh
npm run typecheck
npm run build
node --test tools/pursuit-*.test.mjs tools/wanted-pressure.test.mjs tools/regional-patrol.test.mjs
node tools/verify-pursuit-flow.mjs
```

| Check | Result |
| --- | --- |
| Client and server typechecks, production build | Passed |
| Full source suite | 509 passed, including 43 new pursuit checks |
| Existing online source tests | 115 passed as a subset of the full source suite |
| Existing suspension and audio checks | 17 and 107 passed |
| Pursuit browser flow | 8 passed on the final build, including witness delay, station release, both respray outcomes, and the saved paint-bay arrival |
| Touch layout while six stars, scanner and arrest meter are active | 320 × 240 mounted layout checks passed, including a radio station tap |
| Existing three contract playthroughs | All passed, including the two-star gallery escape and courier handoff |
| Existing landmark browser checks | 13 passed, including campus stand-down and activities |
| Existing Street Jobs browser checks | 12 passed, including eligible street offenses, resume, protected areas, and an escape payout through normal simulation |
| Existing local Worker and rate-limit checks | 53 server checks and 23 limits checks passed |
| Existing local two-browser online checks | 67 passed |
| Matched live pursuit benchmark | 432 sampled gameplay intervals per build across both scenes |

## Matched performance

The browser performance lane compares `origin/main` at `291a732` with the final gameplay
revision `85ec599`. It uses two- and six-star rainy night drives on Central Avenue in
Chromium SwiftShader. Both builds use a 1280 × 720 viewport, 512 × 288 render buffer,
180 m view distance, and disabled shadows and adaptive resolution. Each row samples
216 gameplay frame intervals in three rounds per build. All sampling windows had 12
nearby civilian vehicles. The two-star repeat uses the same baseline sample.

| Scene | Patrol cars | Mean frame time | Pooled p95 | Median draw calls | Median triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Two stars | 2 → 2 | 110.57 → 128.08 ms | 166.6 → 216.7 ms | 58 → 58 | 33,306 → 33,290 |
| Two stars, repeat | 2 → 2 | 110.57 → 118.13 ms | 166.6 → 166.7 ms | 58 → 58 | 33,306 → 33,292 |
| Six stars | 3 → 6 | 106.40 → 122.29 ms | 166.7 → 183.2 ms | 59 → 59 | 29,954 → 29,918 |

Draw calls held steady with twice the patrol cars at six stars. The final build's mean
frame time was higher in these runs. In the earlier comparison at `cfc192d`, mean and
pooled p95 were 112.42 → 104.93 and 183.4 → 133.4 ms at two stars, and 141.51 → 140.35
and 333.3 → 283.3 ms at six stars. The median of the six-star round p95s rose from
200.1 to 266.6 ms in that earlier comparison. These samples show variable software-rendered
frame times, and hardware GPU frame times remain unmeasured.

Run `tools/verify-pursuit-performance.mjs` against both previews. Set
`PURSUIT_BASELINE` to the baseline report path on the candidate run.

## Vehicle physics performance follow-up

The town-wide Rapier collision tree handles walking, camera and patrol sight queries.
The mounted vehicle solver keeps a second tree containing the nearby static shapes.
It loads the next area before the vehicle reaches it and keeps overlapping colliders
in place. Furniture and temporary mission obstacles update both trees. Continuous
collision detection and all six patrol units run at the original simulation rate.

The follow-up compares the pre-pursuit build (`291a732`), merged `main` (`8bb7712`),
and the optimized gameplay revision (`bbf386c`). It rotates the build order in three
72-frame rounds at each wanted level. The rainy night scenes use the same cameras,
12 nearby civilian vehicles, 512 × 288 render buffer, and 180 m view distance.
Shadows and adaptive resolution are disabled in each SwiftShader run.

| Builds | Stars | Patrol cars | Mean frame time | Pooled p95 | Median draw calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pre-pursuit → optimized | 2 | 2 → 2 | 107.56 → 112.26 ms | 166.6 → 216.6 ms | 58 → 58 |
| Pre-pursuit → optimized | 6 | 3 → 6 | 100.69 → 100.15 ms | 149.9 → 150.1 ms | 59 → 59 |
| Merged `main` → optimized | 2 | 2 → 2 | 109.41 → 112.26 ms | 183.4 → 216.6 ms | 58 → 58 |
| Merged `main` → optimized | 6 | 6 → 6 | 106.63 → 100.15 ms | 166.7 → 150.1 ms | 59 → 59 |

The two-star result varied between runs. A repeat pinned Chromium to two cores and
kept a separate browser's verification on two other cores. Each scene used three
48-frame rounds with the same camera, render settings, and traffic.

| Two-core repeat | Mean before → after | Pooled p95 before → after | Median round p95 before → after |
| --- | ---: | ---: | ---: |
| Two stars | 426.37 → 339.46 ms | 700.0 → 650.0 ms | 633.3 → 616.6 ms |
| Six stars | 353.69 → 345.13 ms | 650.0 → 649.9 ms | 650.0 → 583.3 ms |

The collider-only revision was slower in the unpinned two-star run above.

### Unpinned rendering follow-up

Software-rendered city boxes now submit only the three faces toward the camera.
The Terry Block batches skip groups of opaque faces that the camera cannot see
and evaluate their directional lighting at vertices. These changes preserve the
world's surfaces, texture maps, render resolution, and view distance.

The unpinned comparison used merged `main` (`8bb7712`) and gameplay revision
`b365bb5`. Chromium SwiftShader used the same 1280 × 720 viewport, 512 × 288
render buffer, 180 m draw distance, rainy night, and 12 nearby civilian cars.
The benchmark alternated build order across three 72-frame rounds per scene.

| Chase | Patrol cars | Mean before → after | Pooled p95 before → after | Median draws | Median triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Two stars | 2 → 2 | 124.38 → 120.98 ms | 216.7 → 216.7 ms | 58 → 58 | 33,235 → 29,790 |
| Six stars | 6 → 6 | 130.16 → 114.12 ms | 250.0 → 200.0 ms | 59 → 59 | 29,916 → 26,384 |

## Screenshots

- [Two- and six-star chase comparisons](pursuit/pursuit-matched-before-after.webp)
- [Offenses, dispatch, station release and respray](pursuit/pursuit-in-play.webp)
- [Dispatch and scanner caption at full size](pursuit/scanner-and-active-dispatch.webp)
- [Patrol station release and fine at full size](pursuit/patrol-station-fine.webp)
- [Motor Works respray at full size](pursuit/respray-cleared-pursuit.webp)
- [Watched paint-bay arrival after Continue](pursuit/respray-denied-after-reload.webp)
- [Six-star pursuit on a 320 × 240 touch screen](pursuit/compact-six-stars.webp)
