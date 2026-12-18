# Family-content audit

Baseline `6f7d551` and the first regional source wave. The review covered tracked asset types, visible source copy, procedural character and animation branches, and the radio recording manifest. An isolated production browser run exercised the baseline world with the revised recovery screens.

## Baseline inventory

| Area | Evidence | Finding |
| --- | --- | --- |
| Bundled media | `git ls-files public`, `public/radio/` | The tracked media consists of 12 music recordings and nine original station breaks. Visual assets, icons, signage, and animation are generated in the game. |
| World and scenery | `src/world/city.ts`, `src/world/downtownLandmarks.ts`, `src/world/interiors.ts`, `src/world/mapData.ts`, storefront, prop and façade modules under `src/world/` | The art depicts streets, municipal landmarks, storefronts, trails, and shop, garage and gallery interiors. Downtown photographs serve as visual reference. The original gallery artwork and murals are procedural. The OpenStreetMap street data and local civic names have separate attribution. |
| Outfits and poses | `src/entities/player.ts`, `src/entities/playerGait.ts`, `src/entities/ped.ts`, `src/entities/cop.ts`, `src/systems/peds.ts`, `src/world/interiors.ts` | Leads, pedestrians, patrol and gallery staff use ordinary clothing or uniforms. The rigs handle standing, walking, running, jumping, crouching, vehicle poses and a brief stumble/stun on contact. |
| Gameplay reactions | `src/game.ts`, `src/systems/wanted.ts`, `src/systems/wantedPressure.ts`, `src/systems/arcadeGear.ts` | Pedestrian contact temporarily stuns and uses a plain fall pose. Officer contact leads to a patrol stop. The clinic restores the player without a graphic injury scene. The paint marker and radio pulse use named practice boards, and the other items are first aid and repair kits. |
| Visible copy | `index.html`, `public/manifest.webmanifest`, `public/pad-check.*`, `src/core/branding.ts`, `src/ui/`, `src/systems/phoneContent.ts`, `src/systems/missions.ts`, `src/systems/remasterRaces.ts` | The title, menus, controls, contracts, venue labels, and fictional crew dialogue were reviewed for adult or sexual material, substances, graphic descriptions, slurs, and profanity. The earlier paired recovery headings were replaced with **Stopped by Patrol** and **Clinic Check-In**. The underlying recovery routes, fines, and save identifiers use their existing values. |
| Synthesized effects | `src/systems/audio.ts`, `src/systems/arcadeGear.ts` | The runtime synthesizes engine, collision, horn, weather, radio static, siren and notification effects. Spoken breaks come from the original recording set below. |

## Radio

All 12 music recordings matched the saved final encoding receipts byte for byte, and MP3 metadata matched the title and artist catalog. Every track has its source and license in the game and in the credits. The HoliznaCC0 album confirms its CC0 dedication, and the public source pages for Fupi and Alex McCulloch confirm the CC0 listings for *Slampe* and *Synth Wave*. *Miniature Saloon* and *Drunken Saloon* are exact artist-supplied track titles and appear as music attribution. [Catalog and licenses](CREDITS.md) · [HoliznaCC0 album](https://holiznacc0.bandcamp.com/album/public-domain-lo-fi) · [Fupi source](https://opengameart.org/content/slampe-synthwave-house) · [Alex McCulloch source](https://opengameart.org/content/synth-wave)

The nine station-break MP3s matched the saved synthesis outputs byte for byte. The original lyrics-free jingle scripts and voice scripts were reviewed as follows.

| Station | ID | First ad | Second ad |
| --- | --- | --- | --- |
| 91.3 Hollow FM | “From the square to the holler. This is Hollow F M.” | Motor Works fixes a squeak. | Ozark Patch and Stitch repairs favorite jeans. |
| 98.6 Glasshouse | “Ninety eight point six. Glasshouse. Keep your eyes on the road.” | Fresh Paint Arcade remembers a high score. | Switchback Cycle Shop repairs a noisy bicycle. |
| 104.7 Blue Hour | “Blue Hour, one oh four point seven. Take the long way home.” | Porchlight Coffee suggests another cup. | Courtyard Books introduces a new chapter. |

The bundled music files have no embedded lyric text. Source pages and metadata cannot establish the content of every audible sample. A by-ear review of the 12 full music recordings remains open. The stations, recordings, and credits are unchanged by this audit.

## First regional wave, source review

| Area | Evidence | Finding |
| --- | --- | --- |
| Crew and communications | `src/systems/regionalStory.ts`, `src/entities/leadAppearance.ts`, `src/ui/phone.ts` | Rowan Bell and Drew Pike use caps, jackets, trousers and packs. The original relay story uses demonstration props, a cash reserve, a time-limited crew handoff, friendship, and neighborhood-news jokes. Reputation runs from Rookie through Good Neighbor and Local Favorite to Local Legend. |
| Interiors and recreation | `src/world/regionalVenues.ts`, `src/world/interiors.ts`, `src/systems/regionalRecreation.ts`, `src/systems/regionalPool.ts`, `src/ui/regionalRecreation.ts` | New spaces are a café, gym, hotel game room, loft and neighborhood patrol desk. Health items are a smoothie, a soda and an oat snack. Workouts use timed or guided reps, the shop job uses snack sorting, and the pool game cues and moves table balls. |
| Transit and wildlife | `src/world/regionalLife.ts`, `src/world/regionalPlaces.ts` | The shuttle and the birds, deer, squirrels and fish are procedural. Wildlife only displays ambient movement. The wildlife update has no interaction for targeting or harming animals. |
| Weather | `src/systems/regionalWeather.ts`, `src/systems/weather.ts` | The new weather uses storm motion, local rain, surface moisture and wind. |
| Fleet | `src/systems/regionalFleet.ts` | The booking and trade-desk copy concerns crew vehicles. Trunk storage accepts the existing practice props and first-aid and repair supplies. |

The regional source review covers the modules listed here. Integrated play, later features and any new assets or copy need a separate review for their release wave.

## Verification

`npm run build` and all 15 checks in `tools/bta-features.mjs` passed on an isolated build based on `6f7d551`. The browser suite covers the original fictional phone story, save reload, practice props, the Walton’s entrance, mobile phone layout, and the revised recovery flows. The winter-light assertion selects the renderer's effective lighting budget so SwiftShader checks the Performance path and hardware checks Cinematic. A separate 390 × 844 touch check confirmed that both recovery headings fit and that either event can be dismissed.

For later waves, review each newly imported image, voice line, recording and character clip with its in-game use. Check that new pursuit and gear interactions use stylized training props, harmless surrender or disengagement, and wildlife observation. Review new swim outfits, friendship dialogue, venue menus, and scripted reactions in their live scenes.

## Regional live wave, full string review (`331eca4`)

Every user-visible string literal in `src/` (UI, phone, missions, regional story, planning, fleet, reactions, training, outdoors, patrol, radio catalog), `index.html`, `public/` text files and `CREDITS.md` was searched for substances, injury and gore wording, profanity and slurs, sexual or suggestive content, grim crime descriptions, and Rockstar/Grand Theft Auto names or places. `data/` holds only OpenStreetMap geometry. No profanity, slurs, sexual content, gore, drug or tobacco wording, and no Rockstar studio, franchise, character or city names were found.

| File | Before | After | Reason |
| --- | --- | --- | --- |
| `src/systems/missions.ts` | Gallery alarm • Lose two stars and meet your receiver at Motor Works. | Gallery alarm • Let patrol clear and meet the gallery courier at Motor Works. | “Receiver” reads as a fence for stolen goods; the print is being returned. |
| `src/systems/missions.ts` | Lose your wanted level before taking a contract. | Let patrol clear before taking a contract. | Softer pursuit wording. |
| `src/systems/missions.ts` | Lose the police before meeting the receiver | Let patrol clear before meeting the gallery courier | As above. |
| `src/systems/missions.ts` | Meet the receiver at Motor Works / The receiver signed for the print. | Meet the gallery courier at Motor Works / The gallery courier signed for the print. | As above. |
| `src/systems/regionalStory.ts` | Our first score went sideways. | Our first show went sideways. | “Score” is heist slang; the story is a stage show. |

Reviewed and kept: the Lantern Relay uses casing, an alarm and “marked play cash” as named game props, and patrol lookouts clear through distance. The recovery modal keeps **Stopped by Patrol** and **Clinic Check-In** (the internal ids are not displayed). *Drunken Saloon* and *Miniature Saloon* remain exact artist-supplied titles in the radio attribution, as recorded above.

Flagged for the owner, not changed: the product title “Bentonville Theft Auto 6ix” (`src/core/branding.ts`, `src/ui/index.ts`, manifest) echoes the *Grand Theft Auto* trademark pattern and names theft. It is the existing original name, so it stays, but a trademark review of the title is recommended before release.

`tools/verify-regional-live.mjs` plays the lead switch, the Lantern Relay, Coler Trail Skills and the lake and air outings in the browser.


## Title rename

The owner approved renaming the product to avoid echoing another franchise's naming pattern. The visible title is now **Bentonville Getaway 6ix** (page title, menu wordmark, manifest, controller check page, README). Internal ids (`bta-6ix` package name, debug product id, download filename) and the repository/Vercel project names are unchanged so saves, tests and the deployment keep working.

## Owner decision: close-range tackle

The owner approved keeping the tackle as designed: it only works on NPCs who are already hostile (challenged twice), they sit down dazed, recover and walk away, and nobody is hurt. No whistle or non-contact swap.

## Radio swap: Drunken Saloon removed

The owner approved replacing *Drunken Saloon* (iamoneabe, CC0) on 104.7 Blue Hour because its title references alcohol. It is replaced by *Chill Lofi Inspired* by isaiah658 (CC0 1.0, OpenGameArt), re-encoded to the radio standard (44.1 kHz stereo, 96 kbps MP3, title/artist tags, loudness normalized to about -16 LUFS to match the other tracks). *Miniature Saloon* is kept by owner decision. The radio still carries 12 licensed/CC recordings with credits.

## Civic landmarks (Community Center, Bentonville High, West High)

Real public places are named factually ("Bentonville Community Center", "Bentonville High School · Home of the Tigers", "Bentonville West High School · Home of the Wolverines"). Campuses are safe zones: no police pursuit, no combat practice gear, no tackles or provoking, no contracts or relay jobs. Activities are positive only (free throws, swimming, studying, track laps, community events). The free-throw prompt reads "Take free throws" so the copy scan stays clean; no weapons, violence or school-security content on campus.

## Landmarks wave 2 (Library, Amazeum, Orchards Park, Memorial Park, Thaden Field, Lake Bella Vista)

All new copy is family-safe: reading, story time, study, water table puzzle, climbing, tinkering, walking laps, batting cage ("Line drive!" / "Swing and a miss."), flight-sim landings, plane watching. No violent or theft wording; parked aircraft at Thaden Field are static props and cannot be boarded or taken. Rewards are small ($3-$10) with cooldowns. Thaden Field is not a safe zone but has no combat or contract content. Checked by tools/landmarks.test.mjs copy scan and tools/pressure-matrix.mjs.

## Online backend and scale

| Area | Review |
| --- | --- |
| Names and chat | Names come from the generated word lists. Quick chat and reports use fixed phrases and reasons. Lobby codes use a restricted alphabet and block list. Online play has no public lobby directory. |
| Profiles | Profiles use random identifiers and server-measured stats. Recovery and deletion controls belong to the profile owner. Recovery codes stay out of lobby messages and logs. |
| Moderation | Players can mute and report. Hosts can kick, block and lock the lobby. Reports retain the generated names, selected reason, lobby code and time. |
| Gameplay and assets | The phase adds profile and admission notices, no new encounters or media. Remote avatars are visual ghosts and cannot affect another player's health, stars or cash. |

Verification covers rejected free text, moderation, locked lobbies, profile recovery, reconnects and the single-player build in the online source tests and local server and browser harnesses.

## The Bentonville Detour and crew stories

| Area | Review |
| --- | --- |
| Campaign and side-story copy | Reviewed story titles, place and character names, mission objectives, dialogue, choice labels, telephone notices, HUD prompts and menu strings in `src/systems/detour/`, `src/ui/detour.ts`, `src/ui/index.ts` and `src/online/menu.ts`. The fictional investigation concerns a mislabeled delivery, invoices, consent to speak, and a public correction. The side stories coordinate a lantern walk and update a trail route. Romance uses a breakfast invitation and light banter. Both string scans passed their checks for profanity, sexual content, substances, graphic harm and franchise references. |
| Characters and places | Raul and Samantha wear original everyday clothing. Their new profiles and opening conversation cover their work, family memories, and how they met. The festival uses food carts, volunteer desks, market stalls, a repair shop and a public show. Props, actors, outfits, the pursuit car and escort use original procedural art and existing game batches. |
| Story audio and captions | The story exposes original scripts as captions. The voice director filters the browser's speech choices to local voices and reads the authored text. Recorded dialogue can be supplied through the optional cue adapter. The existing licensed recordings and station breaks remain in the credited radio catalog. |
| Gameplay and recovery | The story uses driving, conversation and on-foot routes. The car following Raul is a visual actor. Its story consequence is a photograph and increased recognition. Player seats share objectives without contact. Temporary barriers redirect traffic and preserve campus rules. The owner-approved tackle stays part of existing regional gameplay. |
| Online protocol | Story messages carry fixed indices, numeric mission state and role IDs, and the sender stamp and position provided by the Worker. The host validates the action against the current mission. Dialogue comes from local game data. Lobbies remain invite-only with preset quick chat, generated display names, reporting, mute, block and kick. |
| Naming note | Festival logistics director Eli Mercer and existing Motor Works contact Rae Mercer are separate characters who share a surname. Both original names are retained. |

Verification includes the campaign content test and the project-wide pressure-matrix string scan. Story protocol tests cover stripped free-text, client position and balance fields, host-only snapshots, server-stamped guest intents, and rejection of wrong-role or out-of-range actions. The player-facing campaign guide lists the routes, choices and co-op limits. [The Bentonville Detour](docs/DETOUR.md)

## Online avatars and outfits

| Area | Review |
| --- | --- |
| Outfit catalog | **Creekside Layers**, **Square Weekend**, **Market Morning**, **Park Volunteer**, and **Library Day** use opaque everyday tops, trousers and shoes. Body, face, hair and skin choices use fictional preset geometry and colors. |
| Player-facing editor | Reviewed preset labels, controls and the miniature preview. Players choose from named options. The preview draws from game colors and original interface art. |
| Network and privacy | The editor encodes the chosen combination as one ID. The parser accepts only valid integers from the shared catalog and drops unrelated fields. The browser stores the ID for the player’s own preference. Anonymous profile data and generated names are separate from that setting. |
| Authored leads | Raul’s slate-blue overshirt and short hair and Samantha’s volunteer vest and long hair remain their campaign looks. Custom free-roam models reuse the local and remote character rig. |

The project-wide family-safety string scan passed. Direct checks of both wire parsers accepted
an allowed avatar ID, rejected invalid IDs, and stripped extra fields such as a name, email,
custom color or avatar label. Walking and bike-riding actor batch transforms and colors for
Raul, Samantha, Rowan and Drew matched the pre-avatar branch at `5228c5e`.

## Town Shop and earned customization

| Area | Review |
| --- | --- |
| Catalog and appearance | Reviewed lobby palette names and vehicle paint and decal presets in `src/core/customization.ts`. Each entry is a fixed game color, pattern or theme. |
| Currency and store | Town Tickets and Trail Stamps accrue from verified play and buy known cosmetic items at fixed prices. The **Real-money store** is a disabled control in the Town Shop. |
| Online privacy | Wallet balances and owned item IDs are tied to the existing anonymous profile and returned to its holder. Lobbies relay numeric preset IDs and generated player identities. Players use the same invite-only lobbies and preset communication controls. |
| Ownership | The service uses the shared catalog for prices and D1 for the balance and inventory. The lobby checks ownership and limits theme changes to the host. The default styles are available with a new or guest profile. |

The project-wide family-safety string scan passed. The shop markup uses a disabled button for the
real-money stub, and the purchase handler uses the earned-currency catalog and anonymous profile
token. The numeric protocol, wallet, shop client and vehicle renderer passed 24 focused checks,
including rejection of out-of-catalog styles, repeated purchases and use of the original vehicle
draw batches.

## Interior and streetscape art

| Area | Review |
| --- | --- |
| Interiors | All 18 rooms received a visual pass. The new props depict ordinary retail, food service, home, sports and civic spaces. The diners have coffee and food fixtures. The hotel is a game room with billiard tables. School and community fixtures depict study, swimming and basketball. |
| Signage | New entrance lettering names existing fictional businesses and public landmarks. The Five & Dime interior sign uses the same name as its facade and Town Map. The signs and fixtures are original procedural art. |
| Character close-ups | The preset faces gained eye, cheek and hair contours, restrained blinks and small gaze changes. The pass uses fictional geometry and the existing everyday clothing catalogs. |
| Safety rules | The project checks the owner-approved tackle, safe zones, non-injuring play and preset lobby moderation through existing gameplay and online tests. The 12 credited radio recordings still need a full human listening pass. |

The project-wide copy scan, normal interior entry and exit paths, campus safe-zone checks,
and online moderation are part of the Phase 6 regression runs. [Realism review](docs/REALISM.md)

## Regional world detail

| Area | Review |
| --- | --- |
| Scenery | School facilities, trails, ordinary homes, parked decorative cars, road furniture, waterside structures and public landmark entrances depict civic and everyday activity. Existing safe-zone and route rules govern interaction. |
| Photos | Only small surface crops from verified credited sources are included. The texture crops contain masonry, stucco or roof material. The whole reference photos stay at their source URLs. [Credits](CREDITS.md#world-detail-sources) |
| Online | The changes affect world presentation. Invite codes, quick-chat presets, moderation, privacy, and the disabled real-money control remain governed by their existing tests. |

## Reference landmark exteriors

| Area | Review |
| --- | --- |
| Place identity | Crystal Bridges and the three civic campuses use their public place names and recognizable architectural cues. School artwork, including the tiger motif, uses original shapes. |
| Visitor activities | The museum lobby and gallery retain their visitor activities. The two schools and Community Center retain their normal indoor recreation and learning activities and their campus safe zones. The outdoor slide, parking vehicles and buses are scenery. |
| Child-safe presentation | The campus additions depict everyday paths, accessible stalls, school drop-off, an aquatic center and landscaped grounds. Existing restrictions on pursuit, practice gear and street actions still govern the sites. |
| References and assets | Supplied photos were consulted for site cues. The shipped exteriors and comparison diagrams are original, and the museum retains the earlier credited copper and concrete atlas. [Credits](CREDITS.md#reference-landmark-exteriors) |

## Enterable interiors

| Area | Review |
| --- | --- |
| Schools and Community Center | Indoor activities are study, basketball, swimming and community programs. Original fictional layouts use school and civic visual cues. Existing safe-zone rules and their button/door checks apply inside the campuses. |
| Ambient people | Scenery-only characters use preset reading, desk work, conversation, exercise and walking poses. They use the same in-game clothing and portrait palette as pedestrians. |
| Other venues | Cafés, shops, museum spaces, an airfield terminal, a residential loft and everyday municipal rooms. The existing gallery print contract and vehicle services follow their established rules. |
| Licensing and online | The new interior models, surface patterns and signs were made for the game. Indoor residents use preset local poses. Online lobbies use invite codes, preset quick-chat and moderation, and the purchase control is disabled. [Credits](CREDITS.md#interior-detail) |

## Solid terrain and swimming

| Area | Review |
| --- | --- |
| Impacts | Vehicle damage, control feedback and existing roadside recovery communicate contact. |
| Swimming | The breath meter prompts a safe return to the surface. Exits use dry banks, docks and public pool decks. Characters wear their existing covered outfits or covered scuba gear. The Community Center and Memorial Park pools retain their safe zones. |
| Wildlife | Fish and turtles are decorative. The water simulation treats shoreline terrain, rocks and logs as obstacles. |
| Online | Invite codes, preset quick-chat and moderation govern multiplayer. The purchase control is disabled. |

## Radar and vehicle dashboard

| Area | Review |
| --- | --- |
| Presentation | The original radar and dashboard use geometric icons and fictional vehicle makes. The bars and gauges communicate condition numerically. Protective padding is a free garage service, and damage feedback remains non-graphic. |
| Pursuit | Colored blips and heading cones represent nearby game patrols. With reduced motion enabled, blips use a steady color and the HUD removes its decorative animations. |
| Online privacy | Teammate dots use the existing invited lobby positions. Invite codes, preset quick chat, and moderation govern multiplayer. The real-money control is disabled. |
| Licensed material | The radar draws from the game's credited street data, and the dashboard names stations and tracks from the existing licensed catalog. [Credits](CREDITS.md#radar-and-vehicle-dashboard) |

## Side jobs and street activities

| Area | Review |
| --- | --- |
| Cartoon action | Civilian drivers stumble away unhurt. Street punches, shoves and Prism Wave pulses briefly daze eligible pedestrians. They rise and move away or ward the player off. The visuals use poses and colored light, with no blood, injury effects, deaths or realistic weapons. The existing tackle is unchanged. |
| Fictional targets | Thimblefern Paper Cart and Buttonpine Pocket Goods are original pop-up shops. Their goods and loose wallets award fictional in-game dollars. Job assignments use fictional cars and curbside contacts. |
| Protected places | The street rules cover the player, target and reach between them. They exclude all building interiors and protected outdoor sites, including schools, the Community Center and real landmark grounds. After the Closing Bell describes an authorized gallery security drill with a signed-out reproduction. |
| Online and payments | Street actions and payouts are local and disabled in active online sessions. Invite codes, preset quick chat and moderation remain the online controls. The real-money purchase control remains disabled. |
| Asset provenance | The kiosks, pulse pickup, reactions, scooter styling and job copy were created for the game. [Credits](CREDITS.md#side-jobs-and-street-activities) |

## Free Roam pursuit overhaul

| Area | Review |
| --- | --- |
| On-screen response | Fictional patrols use vehicle routing, foot searches, scanner captions, a searchlight and an amber mat that slows vehicles. The search dog barks and signals. The capture sequence depicts a non-graphic check-in, an in-game fine, and release. |
| Campus and story rules | Schools and civic campuses retain peaceable activities and their restrictions on patrol escalation, practice gear, and street actions. Story and contract scenes use authored pursuit rules. |
| Audio and accessibility | Scanner calls use original captions, optional local system speech and synthesized radio cues. Synthesized effects and the in-game vehicle models use the existing art and audio systems. |
| Online and payments | The new pursuit runs in eligible local Free Roam. Online sessions use the existing invite codes, preset communication, and moderation. The paint charge and patrol fine use only the local game's cash. [Pursuit guide](docs/PURSUIT.md) |

## Regional exterior realism

| Area | Review |
| --- | --- |
| Regional scenery | Original procedural roads, homes, utilities, signage, native plants and skyline depict everyday travel and civic life in Northwest Arkansas. The supplied screenshot served as a visual reference for outdoor composition and light. [Credits](CREDITS.md) |
| People and vehicles | Pedestrian proportions and walk cycles use fictional models with existing everyday clothing. New vehicle optics depict glass, paint, and ordinary road lights. Traffic uses the town's rendered signal phases. The pass adds no injury or violence effects. |
| Protected places | Campus boundaries govern positive school and Community Center activities. Scenery placement reserves campus access drives and venue entrances. The chase camera uses world collision for clearance. |
| Online and payments | Existing invite-only lobbies, preset quick chat, moderation and privacy rules still apply. Cosmetic purchases use earned currency, and the real-money control stays disabled. |

## Ultra model refinement

| Area | Review |
| --- | --- |
| People and vehicles | Pedestrians and playable leads wear everyday shirts or jackets, trousers and shoes. The sculpted vehicle bodies use fictional models and preset paint. The patrol car uses the game's geometric trim and signal lights. |
| Buildings and public venues | Refined windows, siding, roofs and foliage are render details. Walkable surfaces and physical obstacles use the existing world footprints. Venue entrances, labels and campus activity rules use their existing game definitions. |
| Gameplay and online | Gameplay uses the existing PG-13 combat rules, invite-only lobbies, preset quick chat and earned cosmetics. The character and vehicle refinements enter through the Ultra draw path. |
| Artwork | The model and material additions use locally generated geometry and textures alongside the existing credited Crystal Bridges atlas. [Credits](CREDITS.md#ultra-model-refinement) |

The driving presentation uses original headlight, camera and scenery effects. The camera keeps its collision clip and reduced-motion support. [Driving presentation](docs/DRIVING-PRESENTATION.md)

## Streamed replica integration

- The aircraft, runway supplement, and furnished interiors use original geometry and procedural materials. The room plans represent fictional gameplay spaces based on exported use templates, with first names on story characters only.
- Schools, the community center, civic venues, and other registered public areas use the replica coordinates for safe-zone and street-action guards. Existing campus activity and stand-down rules continue to apply. The indoor templates include civilian activities and no non-player combat encounters.
- Vehicle taking and cash side jobs act on game vehicles and fictional fixtures. The glow blaster applies a short physical stumble and recovery. The new flight controls are simplified game inputs. The supplemental XNA airfield is an original game layout.
- The replica online protocol requires an exact map revision before it accepts gameplay poses. It retains invite-only rooms, the preset quick-chat inventory, moderation, and earned-only customization.
- The exact source archive is locally staged. Its municipal data derivatives remain on the redistribution checklist. No archive assets or reference images are committed. [Replica source and access notes](docs/REPLICA-PACKAGE.md)

## Replica realism follow-up

- Original native tree art, ground finishes, façade and roof materials, and aircraft details add no external reference images or extracted artwork. The game screenshots show the locally staged replica with the pinned project’s visible attribution. [Credits](CREDITS.md)
- Interactive carts have fictional names and stock, with payout in game currency. Protected landmarks and campuses retain their outdoor boundaries. Walking activities remain unavailable indoors, in restricted scenes, or during online lobby play. Glow pulses use the existing sci-fi and non-injuring reactions.
- The public game stays on its existing map. The mixed-source Pass 6 package stays outside Git and Vercel while redistribution terms remain unresolved. [Release notes](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 2

The pass adds generic parked vehicle art, clothing, site detail, vegetation and lighting. Decorative placement avoids traffic lanes, entrances and protected action spaces. The original interaction and save rules still govern archived parking and street jobs. Materials are original procedural work or previously credited CC0 textures. The local replica archive remains under the existing release review. [Credits](CREDITS.md) · [Release status](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 3

Original environment art and licensed ambient character models update the presentation. Street landscaping uses nearby road, entrance and water checks. The optional software crowd pool applies to ambient walking and idle poses. Existing protected locations, blaster rules, knocked-out reactions and player saves use their existing gameplay paths. The archive requires local staging and explicit replica selection. [Art attribution](CREDITS.md#replica-realism-pass-3) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 4

The pass adds original foliage, buildings and streetscape finishes and reuses the credited vehicle and ambient character models. Street additions use placement and clearance checks. Existing interaction, save, blaster and ragdoll behavior is preserved. The replica requires local staging and explicit map selection. [Art attribution](CREDITS.md#replica-realism-pass-4) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 5

The fictional airfield scenery, terrain treatments, joinery, vehicle finish and shoreline details use original art and the credited local sources. Rich pedestrian rigs reuse the everyday clothing and existing walk animation. The pass preserves the protected areas, non-injuring blasters, knocked-out reactions, saves, and the preset quick-chat invite flow. [Art attribution](CREDITS.md#replica-realism-pass-5) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 6

Sky radiance comes from the new atmospheric renderer. Street reflections sample the game's existing scenery and omit characters and moving vehicles. Underlying assets retain their existing credits. Safe zones, saves, blaster and ragdoll behavior, and the invite-only preset chat follow their existing gameplay paths. Local staging and replica opt-in remain required. [Art attribution](CREDITS.md#replica-realism-pass-6) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 7

The new displays depict ordinary daytime shops, homes and museum spaces. Decorative sidewalk visitors use the credited everyday adult clothing and walk cycles. Existing saved positions, protected spaces, the non-injuring blaster and ragdoll rules, and invite-only preset chat follow their existing gameplay paths. The replica requires local staging and explicit map selection. [Art attribution](CREDITS.md#replica-realism-pass-7) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 8

The new aerial and street artwork depicts ordinary buildings, working farmland, civic grounds and public sidewalks. Close character detail uses the credited everyday wardrobe, original character identities and existing gameplay animations. Protected spaces, non-injuring blasters, knocked-out reactions and invite-only preset chat use their existing gameplay paths. The replica requires local staging and explicit map selection. [Art attribution](CREDITS.md#replica-realism-pass-8) · [Public archive permissions](docs/REPLICA-PUBLIC-RELEASE.md)

## Replica realism pass 10

The updated assets cover ordinary storefronts, streets, vehicles, civic spaces, fields and everyday clothes. Spawn recovery checks collision clearance while keeping the original character identities and gameplay rules. Sci-fi blasters, knockout ragdolls and the invite-only preset chat continue to use the established gameplay paths. The Astra replica is the public default and retains the credited map inputs. [Art attribution](CREDITS.md#replica-realism-pass-10) · [Map data credits](docs/REPLICA-DATA-SOURCES.md)

## Replica realism pass 11

The new scenes show ordinary civic and residential buildings, market and cycling fixtures, working farmland, and airfield infrastructure. Sidewalk visitors use the existing everyday clothing and animation assets. The pass keeps protected areas, sci-fi blaster and knockout reactions, saved world positions, and invite-only preset chat on their established gameplay paths. [Art attribution](CREDITS.md#replica-realism-pass-11) · [Replica parity](docs/REPLICA-PARITY.md)

## Replica realism pass 12

The baked volumes depict ordinary houses, storefronts, offices and workshops. Parcels depict low planting, paths and parking surfaces. Original sculpted pedestrians wear everyday clothing. The existing archive and game rules govern doors, ground support, protected areas, saves, sci-fi blasters, knockout ragdolls and invite-only preset chat. [Art attribution](CREDITS.md#replica-realism-pass-12) · [Replica parity](docs/REPLICA-PARITY.md)

## Replica realism pass 13

The updated landscape depicts ordinary civic, residential and commercial buildings, public sidewalks and trails, native trees, and routine pedestrian and vehicle traffic. New pedestrian geometry represents everyday clothing. The existing archive supplies entrance, access and protected-area data. Sci-fi blasters, non-injuring knockout reactions, saved positions and invite-only preset chat retain their established game rules. [Art attribution](CREDITS.md#replica-realism-pass-13) · [Replica parity](docs/REPLICA-PARITY.md)

## Replica vehicle theft

Vehicle entry depicts brief fictional window fragments, a non-instructional lock interaction, pedestrian stumbles and temporary dazed poses. Drivers recover and react in ordinary street clothes. Protected campuses, interiors, and story-controlled vehicles use their existing rules. Invite lobbies exchange numeric vehicle identity, appearance and pose data alongside the existing preset quick-chat. [Feature scope and controls](docs/VEHICLE-THEFT.md)

## Replica realism pass 14

The corridor artwork depicts civilian buildings, offices, yards, parking, landscaped walks and public seating. Signs and finishes use the existing original names and procedural artwork. The wardrobe changes refine ordinary street clothes. Doors continue to use the surveyed entry points and their access rules. Existing Teen-rated theft, sci-fi impacts, protected areas and invite-only lobby rules apply. [Pass 14 change and validation record](docs/REPLICA-REALISM-PASS-14.md)

## Replica realism pass 15

The streetscape shows ordinary businesses and offices, public walks, everyday street clothes, native trees and service courts. New shop plaques use fictional names. The sculpted clothes and accessories are suitable for the Teen rating. Building art follows the surveyed footprints and preserves entrances, room access and protected-area rules. Vehicle entry, temporary knockouts from sci-fi blasters, and invite-only preset chat use the existing game logic. [Art and data credits](CREDITS.md#replica-realism-pass-15) · [Pass 15 verification](docs/REPLICA-REALISM-PASS-15.md)

## Replica realism pass 16

The modeled retail displays hold stationery, textiles, ceramics and café serviceware. Visitors in ordinary street clothes walk and gesture on the existing sidewalks. Architectural and parcel art depicts civilian buildings, parking and service courts. The graphics pass uses the existing archive addresses, protected areas, entry poses and parking ownership. Vehicle entry, sci-fi blasters, temporary knockouts with ragdolls, and invite-only preset chat retain their existing Teen-rated game rules. [Art and data credits](CREDITS.md#replica-realism-pass-16) · [Pass 16 verification](docs/REPLICA-REALISM-PASS-16.md)

## Replica realism pass 17

New scenery depicts civilian downtown buildings, farms, runways and native vegetation. Visitors wear the existing everyday clothing. The body and sidewalk changes affect presentation while gameplay uses the same walking support, collision and protectable places. Theft, temporary sci-fi blaster knockouts and invite-only preset communications retain the existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-17) · [Pass 17 verification](docs/REPLICA-REALISM-PASS-17.md)

## Replica realism pass 18

The new neighborhood blocks, downtown frontages and airfield structures are original civilian scenery. Pedestrians wear everyday work or casual clothing. Yard paths and courts follow the surveyed terrain. The street and airfield doors retain their original approaches. Theft, temporary sci-fi blaster knockouts and invite-only preset communications retain the existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-18)

## Replica realism pass 19

Modeled storefronts contain ordinary merchandise and service fittings. The gardens use original models of regional plants, rock and masonry. Building and parcel art uses the existing survey, navigation and door locations. Theft, temporary sci-fi blaster knockouts and invite-only preset communications retain their existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-19)

## Replica realism pass 20

The new storefronts show everyday merchandise. Fitted clothes, footwear and movement depict ordinary street activity. Sidewalk and parcel art uses the existing survey, drive lanes, doors and collision. Vehicle theft, temporary sci-fi blaster knockouts and invite-only preset communications retain their existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-20)

## Replica realism pass 21

The promenade, gravel service yard and hangars depict civilian businesses, landscaped public space and ordinary airport facilities. The block artwork follows the existing entrances, walking routes and colliders. Roof and terrain culling changes which triangles the software renderer submits. Vehicle theft, temporary sci-fi blaster knockouts and invite-only preset communications retain their existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-21)

## Replica realism pass 22

The commercial artwork depicts ordinary shops, offices, service courts and parking. The residential work depicts plants, windows and a porch fixture. The existing archive supplies entrances, floors, collisions, roads and protected areas. The staged resident appears only in verifier captures. Vehicle theft, temporary sci-fi blaster knockouts and invite-only preset communications use the existing Teen-rated rules. [Art and data credits](CREDITS.md#replica-realism-pass-22)

## Replica realism pass 23

The artwork depicts ordinary storefront displays, paving, residential vegetation and the museum street. All new models and material adjustments are original procedures based on the existing credited site data. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. The staged resident fixtures are used for visual comparison. [Asset credits](CREDITS.md#replica-realism-pass-23)

## Replica realism pass 24

The artwork depicts ordinary storefronts, eaves, roofs and rooftop service courts on six commercial buildings. All new geometry is an original procedure based on the existing credited site data and adds no images. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-24)


## Replica realism pass 25

Pass 25 adds only baked, procedural variation: per-side lot boundaries (shaded edge, hedge, open rail or none), curb bands on mapped parking, pasture, cured-grass and airfield-shoulder colour in the baked terrain map, a wider everyday walker clothing palette, and fourteen further house designs. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-25)

## Replica realism pass 27

Pass 27 changes baked parcel colour (calmer lawns, faint mow stripes, asphalt wear), per-instance tree crown scale, lean, mirroring and tint, a wider walker clothing palette and the gallery capture script. It adds no images, people, text, products, brands or story content, and no geometry. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-27)


## Replica realism pass 33

Pass 33 changes residential roof colours, re-hues brick on two baked apartment rows, adds runway skid patches and denser field hedgerows at the XNA airfield, deepens Crystal Bridges pond reflection and shoreline gravel, adds ground-contact occlusion to exterior walls, strengthens flat-roof seams and removes hidden tyre cap triangles from the Auto Low tile. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues (Bentonville Community Center, Bentonville High School and Bentonville West High School remain on the map), collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-33)

## Replica realism pass 32

Pass 32 rewrites baked brick colour in the architecture tiles, adds taxiway centerlines, threshold numerals and calmer concrete joints to the XNA apron, recolours barn roofs and widens field tones in the XNA land cover, brightens the Crystal Bridges copper and pond reflectance, sharpens plaza paver contrast in the ground shader, trims more geometry baked into the Auto Low tile `tiles/0_-1.glb` and makes the gallery capture use a fresh page per camera in clear daylight. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-32) · [Pass notes](docs/REPLICA-REALISM-PASS-32.md)

## Replica realism pass 31

Pass 31 rewrites baked roof and parcel-pad colour, changes runway, apron and land-cover tones at the XNA airfield, crisps concrete joints in the ground shader, trims the geometry baked into the Auto Low tile `tiles/0_-1.glb` and re-measures the street shuttle in the capture metadata. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-31)

## Replica realism pass 30

Pass 30 rewrites baked colour in the parcel and architecture tiles, scopes the broad woodland crown profile to dense groves inside the existing tree shaders, darkens a mineral finish in the ground shader and makes the gallery capture rules restart the simulation per camera so both builds see the same weather. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-30)

## Replica realism pass 29

Pass 29 changes baked colour in the architecture and parcel tiles, subdivides parcel surfaces so their colour can vary, adds rooftop equipment, window trim and facade relief geometry to the Auto Low tile `tiles/0_-1.glb`, adjusts crown tones inside existing tree shaders and refines the gallery and theft-verifier scripts. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-29)

## Replica realism pass 28

Pass 28 changes baked parcel and architecture colour, adds small rooftop equipment boxes to existing building meshes, reshapes tree crowns inside existing shaders and adds an aerial vehicle-count rule to the gallery capture script. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-28)

## Replica realism pass 26

Pass 26 changes only baked colour: darker, patchier gravel and meadow on scraped yards, grainier lawns, lighter and more varied roof tones on the baked architecture tiles, and a colour stretch in the aerial field map. It adds no images, people, text, products, brands or story content, and no geometry. The established Teen-rated gameplay rules, protected venues, collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-26)

Pass 34 neutralises the baked colour of flat commercial roofs, recolours one 8th Street roof, restores lawn colours on one parcel, softens ground-contact occlusion, warms some brick and slate-blue house roofs, and paints parking-lot stripes and asphalt wear in the baked tiles. It adds no images, people, text, products, brands or story content. The established Teen-rated gameplay rules, protected venues (Bentonville Community Center, Bentonville High School and Bentonville West High School remain on the map), collision, invitation-only lobbies and preset communications continue to apply. [Asset credits](CREDITS.md#replica-realism-pass-34)
