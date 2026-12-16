# Bentonville Getaway 6ix regional feature checklist

Regional baseline `6f7d551`. The tables record the original regional work and the subsequent online phases. “Source” means `node --test tools/*.test.mjs`. Browser scripts use SwiftShader unless noted.

| Feature | Implementation | Verification |
| --- | --- | --- |
| World scale and density | Real-world scale norms (3.5 m lanes, 4.2 m shop floors, 3.6 m upper storeys). Storefronts snap to 2–3 storeys; I-49 ramps corrected. About 990 extra suburb houses, 62 I-49 roadside lots, lane paint, light poles and gantries, all instanced. Lots keep 60 m from mission routes; original tree layout preserved. | `regional-density.test.mjs`; contracts; perf (49 draw calls). |
| Interiors | Ozark Coffee, Stride House, Ozark Hotel Game Room, Paper & Ink Loft, Square Patrol Desk, Trailhead Outfitters, Hwy 71 Diner, Crystal Bridges Lobby, Bentonville Police, plus museum, shop and garage. | Pressure matrix enters all nine regional rooms, blocks doors while wanted, survives reload. |
| Time and weather | Optional 36-minute day, moving storm fronts, wind, uneven drying, warm golden hour with longer shadows, wind-driven clouds. Wind affects the lake and air activities. Classic remains the default simulation. | Weather and graphics-wave tests; pressure matrix rain/night/Cloudline fast driving. |
| Transit and wildlife | Walton Link with four stops on a schedule; ambient birds, deer, squirrels, fish. | Fleet browser check boards, rides, saves and resumes; pressure matrix mid-ride reload. |
| Vehicles, fuel, theft | Fuel, engine health, service stops, crew bookings, trunk, buyer requests and wanted-car list with map waypoints. Car claims by age, Echo Tag gate, owner reports, premium tracker cleared by ditching the car. | Fleet browser check (3 scenarios); story browser waypoint check; source tests. |
| Food, fitness, recreation | Smoothies, soda, snacks; gym fitness saved; billiards; store shifts; swim, scuba (C/Ctrl down, Space up), kayak, skydive, glider. | Recreation browser check; live playthrough; pressure matrix mid-scuba/skydive reload. |
| Graphics | Wet roads with neon reflections, projecting neon blade signs (full tier, night only), regional skies, North Lake waves and underwater scene, crowds walking/chatting/stretching, faces with eyes, brows, mouths and blinking, idle weight shifts. Software tier adds no draw calls. | Graphics tests; screenshots reviewed (dusk, neon rain street, face close-up); perf 49/58 calls. |
| Story and leads | Rowan Bell and Drew Pike, switchable with J mid-mission. Switchyard Shuffle (score goes wrong, $400 gate) then Rogers Rink Rerun, Trail Mix-Up and Springdale Encore ($1,500 gate). Social feed and news satire. | Story tests; live and story browser scripts; pressure matrix lead switching, single payouts. |
| Friendship | Texts, calls, hangouts, gym, drives with cooldowns; levels from Acquaintances to Best Friends. | Story tests; Crewline UI. |
| Heists | Lantern Relay: casing, cue board, alarm/camera branch, timed escape, marked play cash exchange, simulated second seat (`?coop`). | Live browser playthrough; planning and co-op tests. |
| Phone apps | Crewline, Town Map, Dialtone, Cloudline, Motor Desk, Walton Link, Lantern Relay, Hello Local, Trail Club, Trail Lens, Trailhead Outfitters. App-to-map waypoints. | Feature browser checks (15); story browser check. |
| Witnesses and police | Witness evidence (outfit, car, gear, crew, camera) with HUD badges, grace before small mistakes, up to six stars. Road incidents use the witness route outside missions. Caution mat, stand-off K9 with bark cue, searchlight helicopter, dispatch notices. | `six-star-loop.test.mjs`; wanted tests; contracts. |
| Combat and gear | Non-injuring tackle on already-hostile people (owner approved), foam dart blaster (hands up), flash beacon (upset people jog away), people react to visible gear. Gear from Trailhead Outfitters, mission rewards and trunk locker; saved. | Encounters tests; pressure matrix crowd scenario. |
| Talking to people | Greet, calm, challenge pedestrians; contact threads; crew dialogue sets up jobs. | Dialogue tests. |
| Co-op readiness | `src/systems/coop.ts`: crew sessions, world snapshots, local and WebSocket transports, and partner intents. | `coop.test.mjs`. |
| Family content and radio | Full string audit and pressure-matrix safety scan; title renamed to Bentonville Getaway 6ix. 12 licensed/CC recordings and nine original station breaks keep credits. | `CONTENT_AUDIT.md`; audio audit 107/107. By-ear listening of the 12 recordings must be done by a person. |

## Release verification

- [x] Production build and all source tests (162/162)
- [x] 16 browser smoke checks, 17 vehicle checks and 107 audio checks
- [x] All three browser contracts, including the complete $920 After the Closing Bell return
- [x] Legacy save migration and regional save recovery
- [x] Pressure matrix (9 scenarios), live, story, fleet and recreation browser scripts
- [x] Draw calls unchanged against baseline (49 quiet, 58 heavy rain)
- [ ] Hardware-GPU frame-time probe (no GPU in the build VM)
- [ ] By-ear review of the 12 licensed recordings (needs a person)

## Civic landmarks and campus safe zones

Real OSM positions are projected with the tools/osm-graft.mjs projection (origin 36.372605 N, 94.208448 W, +1.75/+6.8), then compressed toward the square keeping compass bearing and side of I-49 (see src/world/campuses.ts):

| Landmark | Real (game axes) | Game centre | Bearing real / game | I-49 side | Access |
|---|---|---|---|---|---|
| Bentonville Community Center | (-1515, 4574) | (-1270, 1700) | 198 / 217 deg | east | drive south from Park Ave |
| Bentonville High School (Tigers) | (1142, 2431) | (925, 1408) | 155 / 147 deg | east | drive west from Rainbow Rd |
| Bentonville West High School (Wolverines) | (-7922, -465) | (-2070, -195) | 273 / 275 deg | west | drive west from Elm St |

- [x] Brick/glass school blocks, community center with pitched pool-hall roof, striped parking lots, monument signs, flag poles, lamps (shared static batches; quiet draw calls stay 49)
- [x] Tiger Stadium and Wolverine Stadium: field with yard lines and end zones, six-lane track, bleachers, press box, scoreboard, goal posts, light towers
- [x] Enterable rooms: Community Center (gym court, indoor pool, front desk, events board), Tiger Gym and Wolverine Gym (full court, bleachers, study tables)
- [x] Activities: free throws (5-shot sets, timing meter), swim laps (+10 health), study session (+$10, 60 s cooldown), track laps (+$4), community events board
- [x] Town Map landmarks and campus footprints; player west bound widened to -2200 for West High
- [x] Safe zones: no wanted rise, no witness reports, police stand down after 3 s inside (stars cleared), no contracts / Lantern Relay / relay beats / vehicle claims, foam blaster, flash beacon, stun pulse and tackles disabled and gear stowed, provoke disabled (greet/calm allowed), HUD locator "Safe zone · <campus>"
- [x] tools/landmarks.test.mjs and tools/verify-landmarks.mjs (travel, HUD, blocked gear, stars, interiors, activity, save/reload)

### Landmarks wave 2

Same projection; Crystal Bridges (real ~1.1 km N, game (429, -670)) sets the north-east squeeze (~0.8-0.9), the library keeps downtown 1:1 scale, the airport takes the Community Center's ~0.45 squeeze. Mapping documented in src/world/campuses.ts.

| Landmark | Real raw | Game centre | Bearing real / game | Distance real / game | I-49 side | Safe zone | Access |
|---|---|---|---|---|---|---|---|
| Bentonville Public Library | (18, 525) | (108, 473) | 178 / 167 deg | 0.53 / 0.48 km | east | yes | drive east from Main St (real spot is on the Main St contract corridor; set back 37 m) |
| Scott Family Amazeum | (1006, -717) | (872, -628) | 55 / 54 deg | 1.24 / 1.08 km | east | yes | drive north from Tiger Blvd, east of Crystal Bridges |
| Orchards Park | (1182, -399) | (951, -310) | 71 / 72 deg | 1.25 / 1.00 km | east | yes | drive south from z = -229 |
| Memorial Park | (2069, -245) | (1620, -326) | 83 / 79 deg | 2.08 / 1.65 km | east | yes | drive east from x = 1440 |
| Thaden Field (Bentonville Municipal Airport) | (-1020, 3073) | (-540, 1412) | 198 / 201 deg | 3.24 / 1.51 km | east | no | drive west from Walton Blvd |
| Lake Bella Vista | (-1440, -5864) | existing North Lake (-416, -1490) | 346 / 344 deg | - | east | no | trailhead drive south from z = -1128 |

- [x] Library: limestone/glass building, cedar roof, parking, monument sign; interior reading room (read a chapter, +$6, 60 s cooldown), kids' corner (story time), study tables (study, +$10)
- [x] Amazeum: white box with bright fins and timber canopy, playground, parking; interior water table puzzle (open the gates to match the goal, +$8, 90 s cooldown), canopy climbing net (+8 health), tinkering lab
- [x] Orchards Park: walking loop, playground, splash pad, pavilion, parking; walking loop laps (+$3, 45 s cooldown, +5 health)
- [x] Memorial Park: two ball fields, tennis/pickleball courts, pool and pool house, batting cage (5-pitch timing set, +$5 for 3+ hits)
- [x] Thaden Field: runway 18/36 with markings and lights, taxiway, apron with parked planes (static props, never vehicles), two hangars, tower, windsock, terminal with Hangar Cafe; interior flight-sim kiosk (landing flare timing, +$4) and watch planes. Not a safe zone
- [x] Lake Bella Vista: the existing North Lake already represents it (not duplicated); added trailhead parking, sign and kiosk, lakeside trail, pavilion, earthen dam with spillway and plaque, lake sign at the launch dock
- [x] Town Map labels and footprints (fields, pool, courts, runway, apron), all geometry in shared static batches
- [x] tools/landmarks.test.mjs (placement, bearing, I-49 side, relative scale, no overlaps with buildings/roads/routes/anchors, safe-zone rules, activities, save/load) and tools/verify-landmarks.mjs (visit each, safe-zone HUD, interiors, activities, save/reload, LANDMARK_SHOTS=1 screenshots)

## Online backend and scale

| Feature | Implementation | Verification |
| --- | --- | --- |
| Invite-only play | Share codes and links, host migration, reconnect grace, preset quick chat and generated names, report/mute and host kick/block/lock. Lantern Relay supports a remote partner. | Online source tests, server harness and two-browser run. |
| Optional anonymous profiles | D1 stores server-measured progress. One-time recovery code, token rotation and profile deletion. Visits count after 30 seconds of active play. | Profile source tests, server harness and two-browser run. |
| Lobby scale | Socket hibernation, cached socket identity, batched movement checkpoints, shared encodings for fan-out, nearby updates, distant-player pacing and a counts-only health endpoint. Soft caps and a kill switch protect lobby admission. | Lobby source and wake regression tests, limits harness and [local load results](docs/LOAD-TEST.md). |
| Production setup | A parent or guardian owns Cloudflare, D1, secrets and spending settings and sets `VITE_ONLINE_URL` after hosting is ready. | [Hosting and cost model](docs/HOSTING.md). Production capacity depends on hosting configuration and validation. |

## The Bentonville Detour and crew stories

| Feature | Implementation | Verification |
| --- | --- | --- |
| Main story | The Bentonville Detour is the primary campaign. The title offers story progression, Free Roam, and access to the existing invite-only crew stories. | Title, pause, and save paths are covered by campaign browser checks. |
| Opening and dialogue | The opening moves from the Square to Torres Repair with Raul, Samantha, and Maya. In-engine framing accompanies key conversations. Locally installed voices play the captioned dialogue where supported. | Voice director and camera checks. Subtitles give access to every authored exchange. |
| Characters and phone | Original story looks distinguish the leads. Profiles and their weekend notes unlock by mission progress. Scripted story texts appear in the Detour app. | Profile, appearance, and phone checks. |
| Results and checkpoints | The mission result reports the actual payout. The campaign keeps the lead, location, vehicle, and completed choices in the saved journal. The patrol and clinic screens offer a checkpoint retry. | Campaign source and browser recovery checks. |
| Nine-mission festival weekend | Raul and Samantha investigate the changed delivery from Friday night to Sunday closing. Three vendor interviews, the parallel loading-bay and board handoff, a final van return, and two Maya outcomes. | Campaign source tests cover all nine missions and both endings. [Full mission list](docs/DETOUR.md#festival-weekend) |
| Distinct leads and switching | Original Raul and Samantha appearances. Intro missions select the lead. **Meet at the Shop** unlocks free-roam switching at saved positions. The keyboard, crew wheel and phone expose the permitted switches. | Campaign and lead source tests. Detour browser playthrough. |
| Meet Up and local exploration | Walk together, ride with a nearby passenger, stop for food and split up at stored positions. Maya check-ins, vendor consent, recognition and festival permission change later paths. | Campaign and lead source tests. Detour browser playthrough. |
| Closures and recovery | Traffic and physical routes change by festival day. Parking-lot choice, timed Cedar/Birch pickup, alternate meeting, loaner or bike/foot recovery and regular recovery checkpoints. | World and campaign source tests. Physical closure checks in the Detour browser script. |
| Invite-only story seats | Two roles, host-side mission rules, preset guest actions, guest release and recovery after host migration. Protocol v3 carries fixed indices. | Story source tests and two-browser verification. |
| Original lobby side stories | **Signal at Sundown** and **A Map for the Rain**, each with separate driving and walking objectives, preset dialogue, and a shared finish. | Campaign/online story tests and story selection in the two-browser verification. |

## Online avatars and outfits

| Feature | Implementation | Verification |
| --- | --- | --- |
| Preset avatar editor | Three body shapes, three face shapes, five hairstyles, six skin tones, and five everyday outfits. Preview, apply, cancel or restore the original look in the online menu. | Avatar source tests and two-browser editor checks. |
| Remote appearance | A validated numeric selection travels in player state. The browser remembers the choice and reapplies it when joining or reconnecting. | `tools/online-avatars.test.mjs` and two-browser verification. [Avatar controls](docs/ONLINE.md#avatars-and-outfits) |
| Story and rendering | Raul and Samantha retain their authored campaign looks. The local and remote rigs draw avatar presets into shared instanced batches. | `tools/avatars.test.mjs` and lead appearance tests, including a full lobby batch check. |

## Town Shop and earned customization

| Feature | Implementation | Verification |
| --- | --- | --- |
| Earned Town Tickets and Trail Stamps | D1 wallet on an anonymous profile. Verified moving time earns 5 tickets per minute and 1 stamp per five minutes, up to three eligible hours a day. | Wallet and lobby source tests and local Worker checks. |
| Lobby themes and vehicle styles | Free Classic, Factory, and Plain styles plus nine earned theme, paint and decal presets. The host applies their lobby theme. Players equip their own vehicle styles. | Catalog, protocol, ownership and two-browser tests. |
| Server-authoritative shop | Fixed item IDs, idempotent purchases, guarded debit, private balance and ownership, and cleanup with the profile. | D1 migration, wallet concurrency and lifecycle tests. [Town Shop guide](docs/ONLINE.md#town-shop-and-earned-currency) |
| Real-money stub | The Town Shop shows a disabled **Real-money store** button. | Shop browser and content-safety checks. |
| Hosting | Wallet rows, retention and shop traffic budgeted separately from lobby movement. | [Hosting estimates](docs/HOSTING.md#210-earnings-and-town-shop) |

## Realism and interiors

| Feature | Implementation | Verification |
| --- | --- | --- |
| 18 enterable rooms | Room-specific finishes, shaped furnishings and lighting. The gallery, vehicle display, diners, civic rooms, game room and school gyms keep their established activities. | Interior bounds and batch tests. Matched browser walkthrough enters and exits all 18. |
| Buildings, weather and characters | Textured masonry and storefront displays, fitted entrances, dusk and wet-road shading, and close-range features for pedestrians and leads. | Weather and actor source tests, landmark routes and matched screenshots. |
| Performance and rescore | The room art and close-up features use shared draw batches. Measured quiet, rainy and interior views compare the same scenes against Phase 5. | [Measurements and ten-category scorecard](docs/REALISM.md) |

## Regional world detail

| Area | Implementation |
| --- | --- |
| Neighborhoods and town boundaries | House frontage and yard details, porches, siding, shrubs, occasional parked cars, and background ridges beyond the playable edge. |
| Roads, I-49 and trails | Visible asphalt, sidewalks, curb edges, roadway delineators, wayposts, cedar rails, benches and verge lights. Furniture is placed outside travel lanes and venue approaches. |
| Landscape | The existing tree positions gain town, upland, shoreline and meadow palettes. Bounded understory placement fills visual gaps around the map. The ground uses a repeating grass and gravel texture. |
| Landmarks | Photo-informed Crystal Bridges shells and Five & Dime stucco, mapped civic exteriors, school and stadium detail, park paths and furnishings, measured Thaden runway markings, and the Bella Vista shore and spillway. |
| Verification | Matched day, night and rain scenes compare the same camera and route on both builds. [Screenshots, source coverage and measurements](docs/WORLD-DETAIL.md) |

## Reference landmark exteriors

| Site | Implementation |
| --- | --- |
| Crystal Bridges Museum of American Art | Three curved copper-roofed bridge pavilions over linked basins, pale gallery walls, framed glass that glows at night, and a ribbed approach canopy with waterside paths. |
| Bentonville Community Center | Long brick and tan-clad wings, teal entry canopy, red curbs, lawn and retention pond, and a red waterslide landmark at the aquatics wing. |
| Bentonville High School | Stepped brick and glass academic wings around a courtyard, separated sports massing, marked accessible approaches, and a steel fence with an original tiger motif. |
| Bentonville West High School | Stepped white-roofed, gray-metal and brick blocks, covered glass entrance, curved arrival loop, and a bus court with original scenery. |
| Gameplay and verification | Existing exterior doors lead to the same lobby, gallery and civic rooms. Indoor activities and campus safe zones stay in place. [Walking access, matched performance and gallery](docs/REFERENCE-LANDMARKS.md) |

## Enterable interiors

| Area | Implementation |
| --- | --- |
| Schools | Both existing school entrances open onto separate school layouts with locker corridors, classrooms, cafeteria, library, front office, hardwood gym and bleachers. |
| Community Center | Reception, marked gym, five-lane pool, study and multipurpose rooms. Court, pool and event interactions retain their existing stations. |
| Existing venues | All 18 rooms have purpose-specific furnishing, finishes, signs and ambient people. Entry, exit, saved room IDs and known activity locations are covered by regression tests. |
| Indoor performance | Construction occurs on first visit. Room-local signs and props use shared draw batches, and everyday poses reuse the character renderer. [Measurements, screenshots and test instructions](docs/INTERIOR-DETAIL.md) |

## Solid terrain and swimming

| Area | Implementation |
| --- | --- |
| Outdoor solids | Transformed Rapier terrain meshes, fitted property and roadside colliders, physical boundaries and collision-shaped crossing surfaces. |
| Vehicle and camera motion | Full-body fast collision sweeps, relative vehicle sweeps, grounded suspension, player capsule and following-camera sphere. |
| Swimming | Surface breaststroke and freestyle, treading, underwater movement and breath recovery, bank and ladder exits, and clothes that dry after swimming. |
| Water scenery | Transparent water at Lake Bella Vista, Crystal Bridges Pond, Coler Creek and the Community Center and Memorial Park pools. Visible beds, depth lighting, waves, ripples and decorative wildlife. |
| Verification | [Collision and swim controls, matched measurements and screenshots](docs/SOLID-WORLD-WATER.md) |

## Radar and vehicle dashboard

| Area | Implementation |
| --- | --- |
| Local radar | Circular, camera-relative streets and trails, a player heading arrow, shops, landmarks, mission and waypoint markers, and dots for nearby invited teammates. The full atlas retains its pan, zoom, and waypoint controls. |
| Pursuit and vitals | Wanted stars and arrest risk in the upper right, with blue/red patrol blips and heading cones on the radar during a pursuit. Health and armor follow live player state. Reduced motion uses a steady patrol color. |
| Protective padding | Fit armor for free at Motor Works. Padding absorbs damage before health and persists in the local journal. Old saves start with empty armor, and exhibition races keep the town loadout separate. |
| Vehicle instruments | Original make and model, MPH, forward or reverse gear, fuel and tank capacity in liters, engine health, body condition and damage, model performance specifications, and the current station and track. |
| Input and verification | Keyboard and Xbox station shortcuts, touch map and station buttons, and a contextual touch enter/exit control. [HUD controls, coverage, and matched scene measurements](docs/COCKPIT-HUD.md) |

## Side jobs and street activities

| Area | Implementation |
| --- | --- |
| Vehicle taking | Low-speed civilian cars have an animated driver door and an unhurt driver exit. The player can take a bicycle or Mossline Skipper scooter from marked street curb locations. |
| Street actions | Two original pop-up shops carry small items. Street pedestrians carry one wallet each per save. Cash and the dollar value appear together when an item or wallet is taken. Benches and bins can be tipped. The original Prism Wave pickup fires a bright pulse that briefly dazes pedestrians. |
| Boundaries and pursuit | Schools, the Community Center, named landmark grounds, and interiors are excluded from these street actions. Protected areas apply to the player and target. Street incidents feed the existing pursuit, radar and escape systems. |
| Side Jobs board | Nine jobs span car retrieval, a bike or scooter run, getaway driving, a pursuit challenge, collectibles, a timed race and odd jobs. The map and phone show the job location, checkpoint progress, payout, and assigned vehicle value where applicable. The field journal saves earned payouts and checkpoints. |
| Input and verification | Keyboard, controller, and contextual touch actions use the same gameplay rules. [Controls, verification, and matched scenes](docs/STREET-JOBS.md) |

## Free Roam pursuit overhaul

| Area | Implementation |
| --- | --- |
| Offenses and reports | Local police observations and delayed civilian reports feed pursuit pressure. Driving observations use the road limits, crossings, and terrain around the player. Contact and eligible street actions feed the same response. |
| Six-star response | Additional stars add ground units and widen the search, with road patrol routes and foot officers. At three stars and above, a roadblock can include an amber slowdown mat. A helicopter and a non-attacking search dog can assist at high levels. A patrol Wagon joins at six stars. |
| Search and difficulty | Patrols track visible players and search around the last reported position. Stars fall one at a time after sustained loss of sight. Relaxed, Standard, and Challenging settings adjust the response and the wait for each star to clear. |
| Status and outcomes | The HUD shows tracking and search status, a search meter, and scanner captions. The radar displays ground units and their search cones, the last-known area, and active air or roadblock support. Motor Works offers a paid respray after an unseen approach. Patrol stops end with a non-graphic check-in and fine. |
| Existing play | Solo Free Roam uses the new system. Story and contract scenes retain their authored pursuit behavior, and campus safe zones govern both. Invite-only sessions keep their existing rules. [Pursuit guide and verification](docs/PURSUIT.md) |

## Northwest Arkansas exterior realism

| Area | Implementation |
| --- | --- |
| Street surfaces and frontage | Original asphalt wear, lane paint and concrete detail. Hardware High and Ultra add roughness, metalness and normal maps where applicable, with compressed procedural albedo on supported adapters. Streets and yards gain raised curbs, drain covers, hydrants, mailboxes, road signs, porch details, varied boundaries and sagging power lines. |
| Ozark landscape | Regional oaks, maples, shortleaf pines and flowering dogwoods use established tree positions and new verge clusters. Streamed grass and sedges follow terrain grade and sway in wind on hardware tiers above Low. Three distant ridges, aerial haze, a latitude-based sun path and nearby streetlight pools add depth by day and night. |
| Road users and camera | Vehicles gain reflective paint, glazing and lamp detail on hardware. Nearby pedestrians gain revised proportions and gait. Ambient traffic reads the same signal phases as the displayed lights. The chase camera sits lower, retracts at solid geometry and widens gently at speed. Reduced-motion mode keeps its field of view fixed. |
| Presets and budget | Low, Medium, High and Ultra persist in Settings. Auto selects Low on detected software renderers and High on capable GPUs. Ultra adds sun-shadow cascades and a single pass for ambient occlusion, bloom, grading and subtle distant depth of field. Shared instances stream by distance and frustum. Distant ambient vehicles hidden by opaque buildings can skip drawing. |
| Verification scope | Matched captures and frame timings use the same road positions and cameras. Hardware-GPU frame time and visual parity with the reference remain unverified. |

## Ultra model refinement

| Area | Implementation |
| --- | --- |
| Vehicles | Nearby Courier, Wagon, Sprint, GT and Patrol cars use rounded bodywork, fitted glazing, shaped wheel arches and model-specific trim. The model selection accounts for distance, door state, and cockpit views. |
| People | Nearby pedestrians and the playable leads use sculpted heads, fitted torsos and rounded limbs. Refined walkers plant their feet against the ground, and the active lead has reserved render capacity. |
| Vegetation | Nearby oaks, maples, shortleaf pines and dogwoods use tapered branches and foliage sprays from procedural atlases. A bounded view-dependent selection swaps to the simpler model with distance. |
| Architecture | Nearby homes gain detailed gables, siding and inset glazing. Commercial upper floors gain fitted window surrounds and sills. Crystal Bridges gains standing roof seams, modeled fascia and angle-aware pavilion glass. |
| Render budget | Ultra streams nearby architectural variants from separate spatial chunks and caps the vehicle, actor and foliage batches. Each shadow cascade batches its own opaque static casters. [Matched captures and timings](docs/ULTRA-REFINEMENT.md) |

The driving presentation adds terrain-following headlights, a chase camera that leads into turns and grades, and distance-based ground and canopy shading. [Driving presentation and performance](docs/DRIVING-PRESENTATION.md)

## Streamed Bentonville replica

| Area | Integrated | Release verification |
| --- | --- | --- |
| Map selection and private staging | Versioned replica selector, signed-invite map identity, separate revisioned saves, reproducible LFS assembly, checksummed per-tile assets | Asset verification uses the pinned upstream archive. Public default still uses the original map while redistribution and full acceptance are pending. |
| Collision, roads and terrain | Streamed Rapier terrain and fixtures, near/far LODs, tree clusters, exact directed lane successors, sidewalk navigation and original supplemental runway | Focused streamed collider, lane, and flight tests. Whole-map collision behavior has sampling coverage. |
| Interiors and water | Exported entrance templates, authored procedural rooms and furnishings, usable floors, stairs, occupants, collision, reversible doors, shoreline and indoor pool sampling | Artifact audit counts 19,367 entrances for 19,365 buildings. Procedural room paths and sampled public venues are exercised separately. |
| Vehicles and street actions | Road vehicles, arcade planes at two mapped airfields and an original XNA airfield, flight-capable cars, pursuit, cash side jobs and stun-only glow blaster | The exact archive includes some baked scenery vehicles with merged fixtures. Drivable coverage is verified for live traffic and the aircraft fleet. |
| Progression and invite-only play | Replica road map and radar, native story and contract anchors, save separation, map negotiation, quick-chat, and room-specific online visibility | Existing contracts and the latest story have separate regression checks. Full unassisted replay of every replica story and race is a release gate. |

## Replica flight, street activity and realism

| Area | Current scope |
| --- | --- |
| Flight | Bounded camera-facing horizon tiles, farther atmospheric sightlines, original non-landable XNA countryside, and immediate throttle, brake and steering at the 60 Hz physics tick. |
| Street activity | Preserved original pickup route plus deterministic, local sidewalk placements for fictional carts, blasters and street furniture. Arcade wallet receipts persist per neighborhood. Safe zones and online restrictions apply. |
| World art | Five native tree models across three LODs, original procedural exterior and ground materials, roof details, shaped vehicle shells, and geographic daylight with bounded nighttime lamp pools. Surveyed building volumes and archived collisions remain the source of navigation and physics. |
| Verification | Ten matched street and aerial viewpoints, camera scores, and frame-time measurements. [Validation report](docs/REPLICA-REALISM-VALIDATION.md) |
| Public release | Original map remains the public default. Full release needs cleared rights for the pinned archive or a complete independent bake. The open downtown vectors are an intermediate rebuild. [Public release status](docs/REPLICA-PUBLIC-RELEASE.md) |

## Replica realism pass 2

- Detailed canopy models, surveyed positions retained, foliage LODs, and richer grass, asphalt and sidewalk materials.
- Collision-backed pitched roofs on identified homes, deeper cladding, scoped residential paths and driveways, and details on verified parked cars.
- New original roadside fixtures, mapped parking surfaces, ambient walker outfit variants, shadows and contact lighting, cloud detail, and visible water reflections.
- Twelve matched software-rendered camera pairs, route benchmarks and release notes. [Realism pass 2 validation](docs/REPLICA-REALISM-PASS-2.md)

## Replica realism pass 3

- Aerial surface assignments and projected road edges, original XNA crop and field treatment, roof variations, fitted residential fronts and corrected downtown sidewalks.
- Thinner leaf coverage with visible branches, additional street fixtures and parked vehicle detailing, depth-shaded clouds and updated water optics, and a bounded ambient rig pool on software Ultra.
- Twelve repeated camera pairs and matched Auto Low driving mean and p95. [Pass 3 validation](docs/REPLICA-REALISM-PASS-3.md)

## Replica realism pass 4

- Canopy density measured against pass 2, verified mapped aerial surfaces, roof and neighborhood variation, street fill, and basin-specific reflections.
- Twelve matching camera pairs, absolute realism scores, and Auto Low mean and p95. [Pass 4 validation](docs/REPLICA-REALISM-PASS-4.md)
- [ ] Reach at least 80/100 in each fixed camera review. The pass 4 review averaged 62.3/100. [Per-camera results](docs/REPLICA-REALISM-PASS-4.md#independent-visual-scores)

## Replica realism pass 5

- Illustrated XNA airport and fields, sharper mapped aerial terrain, façade joinery, refined vehicles and ambient actor rendering, 8th Street fill, and more dimensional Crystal Bridges water. [Pass 5 validation](docs/REPLICA-REALISM-PASS-5.md)
- [ ] Reach 80/100 on each of the 12 reference cameras. The fresh review averaged 65.3/100 in Pass 5. [Per-camera scores](docs/REPLICA-REALISM-PASS-5.md#independent-visual-scores)

## Replica realism pass 6

- [x] Use one linear HDR atmosphere for the visible sky and sky reflections. Add depth-based solar contact shadows and retain distant surface detail on High and Ultra. [Rendering changes](docs/REPLICA-REALISM-PASS-6.md)
- [x] Capture nearby street reflections on software Ultra without drawing six faces on a camera cut.
- [ ] Reach 80/100 on every reference camera. The Pass 6 matched self-review averaged 66.2/100. [All twelve scores](docs/REPLICA-REALISM-PASS-6.md#visual-review)

## Replica realism pass 7

- [x] Recessed Crystal Bridges windows, fescue and waterline stones. Continuous XNA fields, apron service detail and a worker-built terrain texture.
- [x] Modeled residential fronts and roof fixtures, close parked vehicles, detailed pedestrians, and new downtown shop displays and street furniture.
- [x] Aerial surface detail, and conservative software Low clipping of off-camera geometry. [Pass 7 validation](docs/REPLICA-REALISM-PASS-7.md)
- [ ] Reach 80/100 on every reference camera. The matched Pass 7 review averaged 62.7/100 and the best view scored 69/100. [Pass 7 visual review](docs/REPLICA-REALISM-PASS-7.md#visual-review)
- [ ] Meet the Auto Low frame-time budgets in every matched run. The plain default-affinity run still exceeded the paired Main p95, and the traced run exceeded the 92 ms mean budget. [All measured runs](docs/REPLICA-REALISM-PASS-7-PERFORMANCE.md#integrated-pass-7-trials)

## Replica realism pass 10

- [x] Check all eight archive starts, respawns, mission and activity placements, save recovery and real online invite entry against the loaded replica collision world. [Spawn evidence](gallery/spawn-pass-10/)
- [x] Refine road-facing building details, street plantings, aerial parcel and parking finishes, and near vehicle and pedestrian silhouettes. [Pass 10 comparison](docs/REPLICA-REALISM-PASS-10.md)
- [ ] Reach 80/100 in the matched realism review. [Blind per-view scores](docs/REPLICA-REALISM-PASS-10.md#matched-art-review)
- [ ] Match Main's Auto Low p95 at the native on-foot start. The identical open pose improved in both measured pairs. [Frame-time results](docs/REPLICA-REALISM-PASS-10-PERFORMANCE.md)

## Replica realism pass 11

- [x] Fit varied architectural skins, model native tree species, and add surveyed frontage and lot activity with richer vehicle and pedestrian models.
- [x] Add lane-aligned pavement wear, varied sidewalk finishes and original flight-height airport and ground treatments.
- [x] Batch compatible Auto Low street meshes while preserving parking edits, camera framing and streamed geometry.
- [x] Match or improve Main's Auto Low p95 on the native view, keyboard sidewalk, and drive in all four paired trials. [Frame-time measurements](docs/REPLICA-REALISM-PASS-11-PERFORMANCE.md#final-auto-low-result)
- [ ] Reach 80/100 overall in the blind matched-gallery review. Pass 11 scored 63.5, up from 59.8 on the same 12 views. [Gallery and review](docs/REPLICA-REALISM-PASS-11.md#blind-review)

## Replica realism pass 12

- [x] Replace eligible surveyed building meshes with baked near and far envelopes while preserving authored frontage faces, portal anchors and archive collision.
- [x] Bake surveyed and fitted yards, driveways, planting, meadow edges and parking surfaces into both parcel LODs.
- [x] Bake existing parapets and rooftop machinery into the replacement near models and fit solar banks and skylights to surveyed roof facets.
- [x] Refine native crowns, three vehicle models and the articulated High and Ultra pedestrian LOD. [Pass 12 art](docs/REPLICA-REALISM-PASS-12.md)
- [ ] Match Main's Auto Low on-foot timings. The release matched driving p95 and had higher stationary and keyboard-walking p95. [Per-run timing and rejected-run record](docs/REPLICA-REALISM-PASS-12-PERFORMANCE.md)
- [ ] Reach 80/100 overall in the blind matched-gallery review. Pass 12 scored 63.7 against Main's 63.5. [Matched views and scores](gallery/realism-pass-12/)

## Replica realism pass 13

- [x] Compare all 12 Pass 12 views with Main and identify the changes that were visible, including the foliage and distant Crystal Bridges regressions. [Per-view audit](docs/REPLICA-REALISM-PASS-13.md#why-pass-12-stayed-at-637)
- [x] Fit near and far facade and roof kits to prominent surveyed buildings and retain the baked parcel pipeline. [Pass 13 artwork](docs/REPLICA-REALISM-PASS-13.md)
- [x] Refine near tree crowns, ambient pedestrian meshes and movement, and fill surveyed streets with parked cars, street fixtures and foot traffic. [Pass 13 artwork](docs/REPLICA-REALISM-PASS-13.md)
- [x] Improve Auto Low mean and p95 across both launch orders for native, walking and driving samples. The reversed native pair was slower. [Per-run frame times and trace](docs/REPLICA-REALISM-PASS-13-PERFORMANCE.md)
- [ ] Reach 80/100 overall in the blind matched-gallery review. Pass 13 scored 62.1 against Main's 60.0. [Gallery](gallery/realism-pass-13/)

## Replica vehicle theft

- [x] Route the player around the exterior to either accessible door on stopped or slow vehicles, then animate opening, civilian ejection and boarding.
- [x] Preserve surveyed parked car models and paints. Add fictional lock bypass, window shatter and vehicle alarms.
- [x] Convert the XNA reserve apron aircraft and service pickups and add playable equivalents to the Thaden apron. Add occupied apron planes and a slow taxi route.
- [x] Support rider ejection on replica bikes and scooters and promote the Walton Link shuttle to a driveable bus.
- [x] Arbitrate vehicle sources in replica invite lobbies and suppress the source on other clients. [Controls and coverage](docs/VEHICLE-THEFT.md)

## Replica realism pass 14

- [x] Fit distinctive street elevations and roof finishes to surveyed blocks on 8th Street and the Crystal Bridges approaches. Add mapped site paving, planted front yards, parking borders, and pedestrian links.
- [x] Refine bark, close foliage packets, clothing, glazing, and roadway surface finishes. Extend distance-appropriate foliage across detailed aerial views.
- [x] Reduce the door prompt scan and preserve packed instance data across compact foliage updates.
- [ ] Meet Main's Auto Low mean and p95 in all three matched scenes. The retained build met both metrics stationary and driving. The keyboard-walk mean was 0.4 ms slower.
- [ ] Reach 80/100 overall in an independent blind review of the 12 matched cameras. Pass 14 scored 60.8 against Main's 60.6. [Pass 14 gallery](gallery/realism-pass-14/)

## Replica realism pass 15

- [x] Restore cut joints and aggregate detail on the street and improve the depth and reflections of the 8th Street, downtown and Crystal Bridges glazing.
- [x] Fit 13 surveyed downtown buildings in both LODs and bake mapped parking, walks and distinct parcel finishes beside SE J.
- [x] Model more of the nearby tree crowns, trunks and branches. Refine the closest pedestrian garments, faces and everyday accessories.
- [x] Skip the road ray in conservatively empty cells and keep the exact Rapier result for ground, road and bridge hits.
- [x] Meet or beat Main in all 12 matched camera pairs. Ten improved and two tied.
- [ ] Meet Main's Auto Low mean and p95 in each of the three scenes. [Paired timing results and controls](docs/REPLICA-REALISM-PASS-15-PERFORMANCE.md)
- [ ] Reach 80/100 overall in an independent blind review. Pass 15 scored 61.6 against Main's 59.2. [Pass 15 gallery](gallery/realism-pass-15/)

## Replica realism pass 16

- [x] Cull offscreen archived parked-car trim on Auto Low while preserving vehicle IDs, theft and restoration. Reuse compact foliage decisions without changing LOD or visibility criteria.
- [x] Fit 19 building kits into both detailed LODs and model distinct 8th Street and Crystal Bridges parcels with less geometry.
- [x] Add visible displays behind glass, more natural detailed walking and conversation, and irregular mid-distance tree branches and leaves.
- [x] Meet or beat Main in all 12 blind camera pairs after revising the 8th Street frontage. [Pass 16 gallery](gallery/realism-pass-16/)
- [ ] Meet Main's Auto Low mean and p95 in all three matched scenes. [Every paired run and control](docs/REPLICA-REALISM-PASS-16-PERFORMANCE.md)
- [ ] Reach 80/100 overall in an independent blind review. Pass 16 scored 60.0 against Main's 56.8 in the final review.

## Replica realism pass 17

- [x] Preserve exact visible parked trim and original ownership while reusing unchanged frustum and instance data on Auto Low.
- [x] Fit 20 additional downtown building envelopes in both detailed LODs, add distinct aerial surfaces, and refine XNA's field, runway and apron cues.
- [x] Reduce oversized near leaf cards and place detailed pedestrian soles on rendered sidewalks and aprons.
- [x] Meet or beat Main in all 12 matched blind camera pairs after revising the XNA view. [Pass 17 gallery](gallery/realism-pass-17/)
- [ ] Match Main's Auto Low mean and p95 in all three scenes. Stationary improved, and the driving p95 missed across the six complete paired drives. [Paired runs and same-build controls](docs/REPLICA-REALISM-PASS-17-PERFORMANCE.md)
- [ ] Reach 80/100 overall. The final independent review scored Pass 17 at 58.3 against Main's 54.4.

## Replica realism pass 18

- [x] Fit 35 surveyed residential fronts across connected Northwest J blocks, with varied roofs, yard parcels and textured driveway approaches.
- [x] Model deeper downtown storefronts, XNA hangars and farmsteads, and more natural street pedestrian clothing and motion.
- [x] Bisect the Auto Low driving tail and capture Chromium presentation, CPU, shader, texture and buffer activity. [Matched performance](docs/REPLICA-REALISM-PASS-18-PERFORMANCE.md)
- [x] Match or improve pooled Auto Low stationary and keyboard-walk mean and p95.
- [ ] Match Auto Low driving mean and p95 across launch orders. Pooled driving was 74.6 / 150.0 ms on Main and 83.3 / 216.8 ms on Pass 18.
- [x] Render the 12 matched fixed cameras and repeat blind review on revised locations. [Pass 18 gallery](gallery/realism-pass-18/)
- [ ] Match Main in every view and reach 80/100 overall. Pass 18 scored 57.5 against Main's 54.6. Eleven views held or improved. The residential driveway scored 56 against Main's 58.

## Replica realism pass 19

- [x] Test the combined Pass 15 renderer rollback and Chromium's desynchronized drawing mode against the matched drive. [Diagnostic runs](docs/REPLICA-REALISM-PASS-19-PERFORMANCE.md)
- [x] Skip back-facing flat roof faces when the compact camera stays below them.
- [x] Restore the textured Northwest J verge and improve the driveway glass, porch and planting.
- [x] Rebuild the four surveyed East 8th Street commercial volumes at both detailed LODs and model the adjoining apron, Square shop interiors, and Crystal Bridges shoreline planting.
- [x] Match Main's six pooled Auto Low frame-time metrics in six valid pairs and measure the 8th Street block separately on Ultra. [Paired results](docs/REPLICA-REALISM-PASS-19-PERFORMANCE.md)
- [ ] Confirm driving non-regression consistently in both launch orders. The pooled drive matched Main and the median differences still varied by order and metric.
- [x] Capture and independently score all 12 views at matched settings. [Pass 19 gallery](gallery/realism-pass-19/)
- [ ] Match Main in every view and reach 80/100 overall. Eleven views improved and the average moved from 53.2 to 57.8. The neighborhood street scored 60 against Main's 61 in the standard capture.
- [x] Pass the Vercel build, Node and online tests, and all 20 browser suites, including spawn, theft, preset switching, both Detour endings and co-op. [Verification](docs/REPLICA-REALISM-PASS-19.md#build-and-verification)

## Replica realism pass 20

- [x] Measure identical Main builds in four fresh-process pairs per launch order, including the longest driving frame in each pair.
- [x] Preserve compact parked artwork and avoid repeat culling work for parked vehicles, foliage, scenery and daytime lights.
- [x] Ease Northwest J sidewalks around parking and keep the three street visitors on the paved sections.
- [x] Bake a connected Square and Museum corridor and more readable 8th Street gravel yards into both detailed tile levels.
- [x] Refine clothing shapes and foot-locked ambient walking on detailed presets.
- [x] Expand the Main control and Pass 20 comparison to six driving pairs per order. Report the excluded short walks, all long frames and the traced swap stages. [Qualification](docs/REPLICA-REALISM-PASS-20-PERFORMANCE.md)
- [ ] Meet the Auto Low gate for stationary, walking and driving in both launch orders. Driving p95 rose in both orders.
- [x] Capture all 12 Ultra views at matched settings and match or improve each Main score. The blind average rose from 55.2 to 60.2. [Before and after](gallery/realism-pass-20/)
- [ ] Reach 80/100 overall. The strongest views scored 65. Repetitive roof and ground finishes, coarse foliage and stiff street actors still limit the score.
- [x] Verify the reported runtime with 1,315 Node tests, 156 online tests, both typechecks, the Vercel build and 20 passing browser suites. [Verification and timing retries](docs/REPLICA-REALISM-PASS-20.md#build-and-verification)

## Replica realism pass 21

- [x] Time five isolated Pass 20 rollbacks against both Pass 20 and Main. Retain both launch orders, the clean runtime repeats and the identical-code control. [Bisection](docs/REPLICA-REALISM-PASS-21-PERFORMANCE.md#rollback-comparisons)
- [x] Bake fitted glazing, roof courts and paving for the A Street Promenade in both detailed tile levels. Regrade the 8th Street yard with irregular soil and gravel, and model distinct XNA hangar roofs and recessed doors.
- [x] Clip offscreen far terrain and proven back-facing roof slopes on compact Low, while keeping full terrain for the aerial and detailed views and preserving underwater visibility.
- [x] Keep archive parked draw buffers while mounted in a ground vehicle and compact draws on foot. Driving and keyboard walking held or improved on mean and p95 in both launch orders. [Mounted-only qualification](docs/REPLICA-REALISM-PASS-21-PERFORMANCE.md#mounted-only-qualification)
- [ ] Meet the full Auto Low gate in both orders. Main-first stationary p95 was 100.0 ms on Main and 116.7 ms on the selected build.
- [x] Capture all 12 matched Ultra views and rescore blind. The average rose from 50.7 to 53.6. Museum and driveway also received matched repeats. [Gallery and per-view scores](gallery/realism-pass-21/)
- [ ] Match or improve each standard camera and reach 80 overall. The original driveway pair scored 60 → 58, and its repeat scored 56 → 58.
- [x] Pass both typechecks, the Vercel build, 1,321 Node tests, 156 online tests and all 20 browser suites, including vehicle theft, parity and spawn clearance. [Verification and retry](docs/REPLICA-REALISM-PASS-21.md#build-and-verification)

## Replica realism pass 22

- [x] Repeat the exact Pass 21 native stationary comparison eight times per launch order. Test the far-terrain and shallow-roof changes independently. [Stationary recheck and culling evidence](docs/REPLICA-REALISM-PASS-22-PERFORMANCE.md#stationary-recheck)
- [x] Audit the driveway images by pixel region and record their actor, camera and bake coverage. Add a staged walker repeat and full indexed art verification to the gallery tool. [Driveway audit](docs/REPLICA-REALISM-PASS-22.md#driveway-diagnosis)
- [x] Fit 22 surveyed commercial envelopes and revise both detailed LODs in three parcel tiles. Keep the existing texture payloads and draw counts. [Commercial block and ground work](docs/REPLICA-REALISM-PASS-22.md#commercial-block-and-public-realm)
- [x] Reduce storefront glass edge highlights, vary commercial concrete pours, and refine the driveway cottage window, planting and porch light.
- [x] Qualify at least eight stationary pairs and six walking and driving pairs per launch order. Retain all short samples in the inclusive comparison, including four in the corrected batch. [Exact Pass 22 timing](docs/REPLICA-REALISM-PASS-22-PERFORMANCE.md#corrected-pass-22-qualification)
- [ ] Meet the strict Auto Low gate in both orders. The corrected build missed keyboard walking in both orders and stationary and driving in the reverse order.
- [x] Blind-score all 12 matched Ultra views. The mean rose from 50.5 to 54.4. The fixed-camera driveway rose from 55 to 63 in the standard pair. [Standard gallery](gallery/realism-pass-22/README.md)
- [ ] Match or improve each standard camera and reach 80 overall. Street-level 8th Street scored 54 → 50. The separately staged driveway repeat scored 59 → 54. [Staged gallery](gallery/realism-pass-22/staged/README.md)
- [x] Pass both typechecks, the Vercel-style build, 1,325 Node tests, 156 online tests and all 20 browser suites. The unchanged solo Detour verifier passed on retry in isolation. [Verification results](docs/REPLICA-REALISM-PASS-22.md#verification)

## Replica realism pass 23

- [x] Recheck Pass 22 against both pinned Main and Pass 21 with Chromium timing, CPU and per-frame graphics probes. Restore the Pass 21 source fingerprint for compact pavement. [Performance findings](docs/REPLICA-REALISM-PASS-23-PERFORMANCE.md)
- [x] Add sharper detail to the 8th Street public paving and market windows, restore definition to the Museum side-street bays, and give the driveway canopy more coverage above the surveyed clearance. [Art changes](docs/REPLICA-REALISM-PASS-23.md)
- [x] Qualify eight fresh stationary and driving pairs per launch order and at least six valid walks per order. Publish the short walk in the inclusive tally. [All timing pairs](docs/REPLICA-REALISM-PASS-23-PERFORMANCE.md#pass-23-qualification)
- [ ] Meet the strict per-order performance gate. The Main-first drive and Pass-23-first walk missed.
- [x] Match or beat Main in all 12 standard cameras and seven matched street repeats. [Blind per-view gallery](gallery/realism-pass-23/README.md) · [Fixed-resident repeats](gallery/realism-pass-23/staged/README.md)
- [ ] Reach 80 overall. The final standard average is 54.8 → 59.8.
- [x] Pass both typechecks, the Vercel-style build, 1,328 Node checks, 156 online unit checks and 20 browser suites. The unchanged solo Detour check passed on its third run. [Final verification](docs/REPLICA-REALISM-PASS-23.md#verification)
