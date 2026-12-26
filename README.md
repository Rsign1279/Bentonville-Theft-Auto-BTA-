# Bentonville Getaway 6ix

Start The Bentonville Detour, a nine-mission story about a rerouted delivery and a festival weekend. Explore downtown Bentonville, Arkansas on foot or behind the wheel in Free Roam, and pick up replayable jobs from the field map. The Square, the Walmart Museum and Walton's 5–10, and the water tower and brick church are modeled after local landmarks. The street layout is adapted for play, with fictional vehicles, businesses, and contracts.

After starting the production preview, [open the local game](http://127.0.0.1:4173).

```sh
npm install
npm run dev
npm run build
npm run preview -- --port 4173 --strictPort
```

Node.js 22 is supported. The build serves its scripts, generated scenery, and licensed radio recordings from the game’s own origin. Music loads when you tune in from a vehicle. Play requires no account.

## Controls

| Input | Action |
| --- | --- |
| W / A / S / D | Move; accelerate, steer, or reverse in a vehicle |
| Mouse | Orbit the camera; click the game to lock the pointer. Right-drag is the fallback. |
| Alt / Shift | Walk / sprint on foot |
| Ctrl | Sneak in the gallery |
| Space / Shift | Space jumps on foot; either handbrakes in a vehicle |
| E / controller LB | Approach, take, or enter a nearby vehicle. At a locked vehicle, press again to bypass the lock. Slow down before exiting. |
| F / controller B | Use a door, start a job, or interact with a counter. At a locked vehicle, choose Break window. |
| C | Switch between chase and driver cameras |
| R or ↑ / ↓ | Tune to the next / previous radio station |
| U / D-pad ↑ | Open the field phone while stopped outside and clear of pursuit |
| J / hold D-pad → | Switch leads when available. On a controller, use the Detour crew wheel and release Right to confirm. |
| I | Snatch a loose wallet in eligible solo free roam, or manage your partner in Detour |
| Z / X / N | Punch, shove, or use the Prism Wave after picking it up |
| 1 / 2 / G | Use a first-aid pouch, use a repair kit in a car, or pulse the Fresh Paint practice boards |
| M | Open the field map, mark a contract, or click to place a waypoint |
| Esc / P | Pause. Use P if the browser consumes Esc to release the pointer. |

The teal Courier is parked near the spawn on Central Avenue. Start **Market Express** from the dispatch marker at the square, **Greenway Sprint** from the trailhead, or **After the Closing Bell** from the museum approach. The field map's Contract Index marks each start. For Greenway Sprint, follow the trail markings around the courthouse to the first gate. Enter the Five & Dime or Motor Works with **F**. The garage sells four cars, and purchased models can be recalled at the counter.

When officers close in while you're stopped or moving slowly, the arrest meter fills. Break contact to drain it. Losing officers clears wanted stars over time. A full meter opens **Stopped by Patrol**. Zero health opens **Clinic Check-In**. Each screen names the nearest local landmark and tells you where you recover.

The field phone has contacts, incoming calls, messages, and a story journal. Use the tabs or swipe to switch screens. Talking to a contact in town opens their contact card. Miss a call and the conversation becomes a message thread. The vehicle radio tunes in when you enter a motor vehicle. Tune between Hollow FM, Glasshouse, and Blue Hour from the dashboard, or mute the music in Settings while keeping sirens audible. Music credits are available from the title and pause menus.

The west-side **Fresh Paint** kiosk offers fictional tagging and signal practice props for marked boards only. Pick up optional first-aid and repair supplies nearby. Holiday lights turn on at dusk; you can switch them off in Settings. The Square and historic storefronts are procedural interpretations of the reference photos, not photo textures.

Open **Exhibition races** from the title or pause menu for Greenway Trail Sprint, Downtown Circuit, or Square Drift. These modes provide a loaner and do not advance or overwrite your contract save. Use **Leave race** in the pause menu or at the finish to return.

Xbox layout: left stick moves and steers, RT accelerates, LT brakes and reverses, right stick looks, LB mounts or exits, A jumps or handbrakes, B interacts, and Menu pauses. Use the [standalone controller checker](/pad-check.html) to track live inputs, confirm rumble you can actually feel, and export the locally saved results.

Continue restores the original v1 save slot. If a new building blocks an old position, Continue places you just outside the obstruction instead of wrecking the saved vehicle. Jobs autosave on completion; the running game also autosaves every 60 seconds, on pause, and when leaving the page. Saves belong to the exact browser origin: a hosted build cannot read saves from `127.0.0.1`, and private browsing or another browser has separate storage.

**Balanced** defaults to fixed 100% internal resolution, shadows, and a 265 m view distance on hardware. **Performance** runs at fixed 70%, without shadows, at 180 m. **Cinematic** runs at fixed 100%, with shadows, a 385 m view distance and local wet-road reflections. A recognized software renderer starts at fixed 40% without shadows and uses simpler scenery. The HUD stays at display resolution. Adaptive resolution in Settings scales from 60% to 125% on hardware, or 25% to 55% on software. High and Ultra use up to 2× display density on HiDPI hardware. Extra pixels above the previous 1.5× limit are budgeted for 1440p on High and 4K on Ultra before the resolution slider is applied. Balanced and Cinematic reuse shadow maps between refreshes, with immediate refreshes after camera cuts.

Player-controlled cars use a 60 Hz Rapier chassis with wheel-by-wheel suspension, load-sensitive grip, and brake bias. The trail bike uses a separate lean and steering model. On foot, the controller accelerates into a planted gait and sweeps a collision circle against the city. The camera and character poses interpolate between simulation ticks. See [Credits](CREDITS.md) for OpenStreetMap coverage and radio licenses.

## Radar and vehicle dashboard

The circular radar shows nearby roads, shops, landmarks, objectives, and patrol directions during a pursuit. Health and armor sit beside the radar, with wanted stars in the upper-right corner. Fit protective padding for free at the Motor Works counter. The dashboard shows live vehicle and radio readings alongside model specifications. Xbox **X** tunes forward and **D-pad Down** tunes backward. On touch screens, use the visible map, station arrows, and contextual enter or exit button. [HUD controls, measurements, and screenshots](docs/COCKPIT-HUD.md)

Solo Free Roam has six pursuit levels, last-known-position searches, scanner captions, and a Motor Works paint bay. [Police pursuit, difficulty, and performance](docs/PURSUIT.md)

## Side jobs and street activities

Open **Side Jobs** on the phone to start or track a vehicle retrieval, bike run, getaway, pursuit challenge, token hunt, timed sprint, or curbside errand. Use the Town Map's Side Jobs list to find the next marker. The field journal records completed checkpoints and payouts.

In solo play, contextual actions include taking eligible civilian vehicles, tipping street furniture, and using the glowing Prism Wave pickup. Only the fictional Thimblefern Paper Cart and Buttonpine Pocket Goods kiosks offer shoplifting. School and civic safe zones, real landmarks, and building interiors stay protected. After the Closing Bell is an authorized gallery security drill with a training reproduction. [Controls, job payouts, and verification](docs/STREET-JOBS.md)

In replica free roam, press **E** beside a stopped or slow vehicle. An occupied ride plays a walk-up and door-opening sequence before its driver and passengers get clear. Parked vehicles keep their model and factory paint. A locked ride offers **E** to bypass the lock or **F** to break the window. Touch uses the two contextual buttons. Nearby witnesses can report theft, and patrol vehicles and aircraft draw more attention. In an invite lobby, the server awards each vehicle source to one player. [Replica theft controls, coverage, and gallery](docs/VEHICLE-THEFT.md)

## The Bentonville Detour

A new game opens the main story. Raul and Samantha follow a rerouted delivery through nine missions over one festival weekend. Continue resumes your saved session. Choose **Explore in free roam** from the title screen to play regular Bentonville while keeping the Detour journal. The pause menu's **Characters** page adds cast notes as you play, and the Detour app on the field phone keeps unlocked calls and texts. Story dialogue has subtitles and on-device speech where available. Play solo or share the lead seats in an invite-only lobby. [Campaign and controls](docs/DETOUR.md)

## Invite-only online play

The online menu supports private share-code lobbies, preset quick chat, a remote Lantern Relay partner and optional anonymous progress profiles. Choose **Customize avatar** to combine a body, face, hairstyle, skin tone and outfit for online free roam. In **Crew stories**, play The Bentonville Detour or take on **Signal at Sundown** and **A Map for the Rain**. A parent or guardian owns hosted Cloudflare setup, secrets and `VITE_ONLINE_URL`. [Online play and local setup](docs/ONLINE.md) · [Hosting and costs](docs/HOSTING.md) · [Local load results](docs/LOAD-TEST.md)

Open **Shop** to spend Town Tickets and Trail Stamps earned by playing on lobby themes, vehicle paint and decals. Earned styles use an anonymous online profile. The real-money store control is disabled. [Town Shop and earned currency](docs/ONLINE.md#town-shop-and-earned-currency)

Fitted entrances connect the streets to 18 furnished interiors. The game depicts the Square’s masonry and shopfronts, the Crystal Bridges approach, civic gyms and neighborhood gathering places in a procedural 3D style. [Realism pass and matched-scene results](docs/REALISM.md)

## World detail

The regional pass carries the Square’s approach to streets, neighborhoods, trails and landmarks across the map. [World detail, screenshots and performance](docs/WORLD-DETAIL.md)

Open Settings to choose Low, Medium, High or Ultra. The game selects a starting preset from the browser’s renderer and saves your choice. [Regional art, graphics presets and comparison](docs/REGIONAL-REALISM.md)

Ultra adds rounder vehicle silhouettes, detailed pedestrians, layered foliage and nearby building trim. [Ultra model refinement and screenshots](docs/ULTRA-REFINEMENT.md)

The chase camera looks into bends and grades. High and Ultra add terrain-following headlights on hardware. [Driving presentation and performance](docs/DRIVING-PRESENTATION.md)

Crystal Bridges, the Community Center and both Bentonville high schools have reference-modeled exteriors and grounds. [Landmark views and draw budgets](docs/REFERENCE-LANDMARKS.md)

## Enterable interiors

Classrooms, cafeterias and locker halls connect to both school gyms. The Community Center has a gym, pool, front desk and activity rooms. The other enterable venues have their own furnishings, signs and everyday people. [Interior walkthrough, screenshots and performance](docs/INTERIOR-DETAIL.md)

## Verification

```sh
npm run typecheck
npm run build
npx playwright install chromium
npm run verify
npm run preview -- --port 4173 --strictPort
# With preview running, in another shell:
npm run verify:contracts
npm run verify:gpu
VERIFY_RENDERER=swiftshader node tools/verify-detour-opening.mjs
VERIFY_RENDERER=swiftshader node tools/verify-detour.mjs
```

Run `npm run bench:resources` against a production preview to sample a stationary High replica scene at 960×540 and DPR 2. Pass one or more preview URLs after `--` for fresh Chromium runs. The JSON reports the actual framebuffer, frame rate, CPU time across browser processes (100% per core), rolling WebGL GPU timings when supported, and heap and backing storage. Summed process RSS on macOS and Linux includes shared pages. macOS GPU utilization includes other apps. Compare repeated runs on the same machine with other workloads idle.

The production smoke suite exercises walking and driving via keyboard, checks NPC pools, and records screenshots and `artifacts/verification.json`. It also checks four three-minute traffic simulations at the normal 12-car density for queues of three or more cars stopped for over ten seconds. The contract suite drives the game with keyboard events and UI clicks from a fresh session. On Linux with SwiftShader it defaults to simulation-only browser replay. Set `PLAYTHROUGH_RENDER=1` to draw the scene during that run. The GPU probe measures separate quiet and rainy night-pursuit workloads at each preset’s fixed resolution. Hardware mode rejects software adapters. Windows uses D3D11, and `VERIFY_RENDERER=headed` runs the probe with a visible Chromium window.

`VERIFY_RENDERER=swiftshader npm run verify` checks the software path (PowerShell: `$env:VERIFY_RENDERER='swiftshader'; npm run verify`). Both modes reject gameplay failures, browser errors, and external requests. The hardware smoke applies a 33 ms mean frame-time limit. The software smoke verifies that the game holds Low and records its actual 120-frame mean. The separate performance probe reports draw calls, triangles, CPU preparation and submission time, and GPU time where the adapter supports timer queries. Add `?profile` to a game URL to read the same timing fields from `window.__game.debug().renderTiming`. `OUTPUT_DIR` and `VERIFY_URL` can redirect artifacts and the preview origin.

The 60 Hz loop in `src/core/loop.ts` drives `src/game.ts`, which coordinates input, actors, contracts, saves, and rendering. `src/entities/player.ts` and `src/entities/playerGait.ts` own on-foot control and animation. `src/entities/remasterVehiclePhysics.ts` and `src/core/followCamera.ts` own vehicle dynamics and camera follow. `src/world/mapData.ts` and `src/world/roadGraph.ts` define map geometry and lanes. `src/world/city.ts` streams scenery, `src/systems/weather.ts` handles daylight, and `src/systems/radio.ts` defines the stations and music credits.

## Solid terrain and swimming

Roadside objects, landforms and the world boundary have physical collision shapes. Swim
from the banks or use the marked lake launch, explore below the surface, and climb out
onto the dock or a public pool deck. [Controls, tests and screenshots](docs/SOLID-WORLD-WATER.md)

### Bentonville replica

The branch includes a replica mode using Rahul Viswanath's pinned Bentonville-3d streaming release. The replica is the default world for every visitor (the verified package is committed under `public/replica/v1` and served by the build); use `?map=original` or **Settings → World map** for the original map, which is also the automatic fallback if the replica fails to load. The two maps have separate saves. Use **F** to enter and leave buildings and **E** to board vehicles. In replica cars, **X** requests takeoff or landing. Aircraft and flying cars use **W/S** for throttle and brake, **A/D** to steer, **Space** to climb, and **Shift** to descend. [Package setup and source rights](docs/REPLICA-PACKAGE.md)

The replica has native woodland, baked building and parcel detail, and authored vehicle and pedestrian models. High and Ultra stream the baked visual tile layers and use the procedural atmosphere for the sky and reflections. Auto Low uses compact software rendering and batches compatible street geometry. Replica entry points check camera clearance against the streamed collision world. [Matched views, scores and performance](docs/REPLICA-REALISM-PASS-13.md) · [Latest pass: scores and Auto Low results](docs/REPLICA-REALISM-PASS-33.md) · [Spawn camera validation](docs/REPLICA-REALISM-PASS-10.md) · [Public release status](docs/REPLICA-PUBLIC-RELEASE.md)

Realism pass 3 adds projected aerial road and parking surfaces, varied roofs, fitted house fronts, neutral sidewalks, and updated sky, water and trees. [Twelve matched views and driving mean and p95](docs/REPLICA-REALISM-PASS-3.md)

Replica flight streams a longer visual horizon around aircraft. Sidewalk activity is generated in walkable neighborhoods, and graphics presets set the cost of the new native trees, exterior finishes and lights. The full archive ships with the build ([hosting](docs/REPLICA-HOSTING.md), [data sources](docs/REPLICA-DATA-SOURCES.md)). [Realism validation](docs/REPLICA-REALISM-VALIDATION.md) · [Public release status](docs/REPLICA-PUBLIC-RELEASE.md)
