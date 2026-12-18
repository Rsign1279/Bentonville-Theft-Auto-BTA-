# Credits and data

The Square street centre lines use [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors. The original extract in `data/osm/square.json` and the derivation in `src/world/osmGraft.ts` are distributed under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [original extraction notes](https://github.com/Rsign1279/bentonville-racer/blob/6fbcc968d61af79f8b14ab9dd319e929d3747535/docs/ACCURACY.md) describe the public-source projection; `node tools/osm-graft.mjs --write` regenerates the graft locally. No third-party basemap tiles are used.

The Square-area street data is registered to the game's original intersections. Traffic follows the registered geometry on matched blocks without changing the mission graph or simulated street directions. The east frontage uses a fictional motor street next to the modeled pedestrian promenade because removing the authored connection would change existing drives. Unmatched streets retain their original layout. Do not use this game for navigation.

Three.js ([MIT](public/licenses/three.txt)) and Rapier ([Apache-2.0](public/licenses/rapier.txt)) are runtime dependencies. The menu titles use [Barlow Condensed](https://github.com/jpt/barlow) Bold by The Barlow Project Authors ([SIL Open Font License 1.1](public/licenses/barlow-condensed-OFL.txt)), self-hosted as `public/fonts/barlow-condensed-700.woff2` (Latin subset from the Fontsource package). Vite, TypeScript, and Playwright are development tools. The game art, UI, procedural assets, sound effects, and fiction are original to the game. The downtown models use the supplied photographs as visual references.

The original online lobby and profile interface uses the existing game assets and preset copy. The local backend uses [Wrangler and Miniflare](https://github.com/cloudflare/workers-sdk) (MIT or Apache-2.0 for Wrangler, MIT for Miniflare) and [workerd](https://github.com/cloudflare/workerd) (Apache-2.0).

## The Bentonville Detour

Rahul Viswanath wrote the original campaign outline and designed the two playable leads, Raul and Samantha. The scripted campaign, **Signal at Sundown**, **A Map for the Rain**, and their procedural characters, outfits, festival dressing and props were created for Bentonville Getaway 6ix. The location references follow the game’s credited street data. [Owner story spec](docs/STORY-BENTONVILLE-DETOUR.md) · [Campaign guide](docs/DETOUR.md)

The opening, character profiles, phone exchanges, subtitles, and performance settings for each character's dialogue were written for Bentonville Getaway 6ix. The cast's spoken lines and the pursuit scanner calls are recorded clips in `public/voices/`, synthesized offline for this game with [Kokoro-82M](https://github.com/hexgrad/kokoro) (hexgrad, Apache-2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT); no human performer is imitated. The voice choice per character is in `tools/voices/cast.json`, and `npm run bake:voices` re-records changed lines. If a clip is missing, the browser's locally installed speech voices read the line instead. [Licence](public/licenses/kokoro.txt) [Story voices and subtitles](docs/DETOUR.md#voices-and-subtitles)

## Online avatars

The preset faces, hairstyles, clothes, color palettes and avatar preview were created for Bentonville Getaway 6ix using its procedural character rig and interface styles. [Avatar editor and outfit catalog](docs/ONLINE.md#avatars-and-outfits)

## Town Shop

The Town Shop interface, lobby theme palettes, and vehicle paint and decal patterns were created for Bentonville Getaway 6ix. Vehicle styles use the game’s procedural vehicle batches. [Style catalog](docs/ONLINE.md#town-shop-and-earned-currency)

## Interior and streetscape art

The cabinet fittings, wood grain, tile, terrazzo, sports fixtures, masonry, storefront displays,
cloud layers and close-up character geometry were generated for Bentonville Getaway 6ix. The
interior bevels use the existing Three.js geometry library credited above. The streetscape
details use original building models and the credited geographic sources. [Realism review](docs/REALISM.md)

## Northwest Arkansas regional realism

The road wear patterns, surface color, roughness and normals, roadside utilities and
house frontage, native tree and grass models, Ozark ridgelines, sky, vehicle reflections
and pedestrian motion were created for Bentonville Getaway 6ix. The game generates
these assets from code, including the surface atlases and compressed color textures.
Three.js supplies the credited geometry and rendering tools. The supplied commercial
game screenshot served only as a visual reference for lighting, street density and
camera framing. Its image and assets are absent from the project. The comparison
screenshots show Bentonville Getaway 6ix builds.

## Ultra model refinement

The sculpted vehicle bodies, pedestrian and player geometry, tree branches and leaves,
residential details, and storefront finishes were authored procedurally for Bentonville
Getaway 6ix. Three.js renders the generated meshes and canvas atlases. The Crystal Bridges
roof and glazing treatment uses procedural seams and reflections alongside the existing
Charvex copper and concrete atlas credited below. The supplied game screenshot guided
general art direction for proportions, foliage and streetside detail.

The driving camera, projected headlights, ground color variation and foliage distance
adjustments are original procedural work for Bentonville Getaway 6ix.

## Foliage textures

The leaf, bark and lawn plates are photographic CC0 scans. `node tools/fetch-foliage-textures.mjs`
downloads them, cuts the leaves out with their opacity maps, composes the per-species branch
sprays and re-grades the bark and lawn tiles to the mean of the painted tiles they replace. The
result is 630 kB of derived tiles in `public/textures/foliage/`; the sources are linked only.

| In-game use | Creator and license | Original source |
| --- | --- | --- |
| `public/textures/foliage/canopy-atlas.png` — Square oak, elm, maple and ornamental leaf sprays, their autumn variants and the bed-shrub card | ambientCG, [CC0 1.0](https://ambientcg.com/license) | [Leaf 001](https://ambientcg.com/view?id=Leaf001), [Leaf 002](https://ambientcg.com/view?id=Leaf002) and [Leaf 003](https://ambientcg.com/view?id=Leaf003). Leaves were cut out with each set's opacity map, tinted and packed into eight 256 px cards at 1024 × 512 |
| `public/textures/foliage/roadside-atlas.png` — streamed roadside oak, maple, shortleaf pine and dogwood sprays | ambientCG, [CC0 1.0](https://ambientcg.com/license) | The same Leaf 001–003 sets, composed into eight 256 px branch sprays at 1024 × 512; the pine cards stay procedural needles |
| `public/textures/foliage/bark.jpg` — Square limbs and regional branch cylinders | Poly Haven, [CC0 1.0](https://polyhaven.com/license) | [Bark Willow](https://polyhaven.com/a/bark_willow), 1K diffuse resized to 512 px and graded to the painted bark mean |
| `public/textures/foliage/lawn.jpg` — Ozark ground and the Square lawns | ambientCG, [CC0 1.0](https://ambientcg.com/license) | [Grass 004](https://ambientcg.com/view?id=Grass004), 1K colour resized to a 512 px repeating tile and graded to the painted turf mean |

The alpha silhouettes, cell layout and the `sources.json` manifest are original to Bentonville
Getaway 6ix. No real game assets or likenesses are used.

Round three canopy and ground (`src/canopy/`, Medium and up) adds no downloaded files and no
files in `public/`. Everything is generated in the browser and is original to Bentonville
Getaway 6ix, released with the game:

| In-game use | Creator and license | Original source |
| --- | --- | --- |
| Canvas leaf sprays (oak, maple, shortleaf pine and dogwood, two variants each; 256 px cells on Medium, 512 px on High and Ultra) and canvas bark for forest-stand and card trees | Original procedural canvas, Bentonville Getaway 6ix | `src/canopy/leafAtlas.ts` |
| Far-tree impostor atlas, baked at start-up from the game's own card-tree models | Original, rendered in the player's browser | `src/canopy/impostors.ts` |
| Ozark scenery hills, far crown texture, farm (barn, silo, poultry houses, hay bales, board fence) and limestone ledges | Original procedural geometry and canvas | `src/canopy/scenery.ts`, `src/canopy/scenerySites.ts` |
| Leaf-litter patches under forest stands and the meadow macro variation of the ground | Original procedural shader and canvas work | `src/canopy/litter.ts`, `src/world/regionalGround.ts` |

## World detail sources

| In-game use | Creator and license | Original source |
| --- | --- | --- |
| `public/world-detail/crystal-bridges-materials.webp` | Charvex, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Crystal Bridges Museum of American Art, April 12, 2012](https://commons.wikimedia.org/wiki/File:Crystal_Bridges_Museum_of_American_Art--2012-04-12.jpg). The copper and concrete were cropped, converted to grayscale, normalized and packed into two repeatable 32 × 32 tiles. [Pinned image copy and metadata](https://github.com/gillharsimran0000-lang/CAC/blob/32847ad63da02a83b4928dd7fa50ba00996b3836/src/data/photos.ts#L36) |
| `public/world-detail/walton-stucco.webp` | Russ, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Walton Five and Dime, Bentonville, AR](https://commons.wikimedia.org/wiki/File:Walton_five_and_dime_Bentonville_AR_(14292373504).jpg). A plain section of stucco was cropped, converted to grayscale, softened, normalized and mirrored to make a 48 × 48 repeating tile. [Pinned copy and attribution](https://github.com/joelfjohnson/PathAble/blob/6688dde37366aa216566ac84432a588873b8e1b7/public/ar/ATTRIBUTION.md) |
| Reference for Crystal Bridges galleries and walkway | Road Travel America, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Crystal Bridges Museum of American Art, with walkway and galleries](https://commons.wikimedia.org/wiki/File:Crystal_Bridges_Museum_of_American_Art,_in_Bentonville,_Arkansas,_with_walkway_and_galleries.jpg) |
| Reference for the museum roof silhouette and materials | Michael Barera, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [Crystal Bridges Museum of American Art, May 2017](https://commons.wikimedia.org/wiki/File:Crystal_Bridges_Museum_of_American_Art_May_2017_03.jpg) |
| Reference for the museum entrance colonnade | Alan Islas, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [Crystal Bridges Museum of American Art](https://commons.wikimedia.org/wiki/File:Crystal_Bridges_Museum_of_American_Art.jpg) |
| Reference for the museum trail, Square and Terry Block | Brandonrush, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) for the trail, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) for the downtown views | [Crystal Bridges Trail](https://commons.wikimedia.org/wiki/File:Crystal_Bridges_Trail.jpg) · [Downtown Bentonville](https://commons.wikimedia.org/wiki/File:Downtown_Bentonville,_AR.jpg) · [Terry Block Building](https://commons.wikimedia.org/wiki/File:Terry_Block_Building.jpg) |
| Map cues for Library, Amazeum and parks | OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/) | [Library](https://www.openstreetmap.org/way/424950621) · [Amazeum](https://www.openstreetmap.org/way/533182186) · [Orchards Park](https://www.openstreetmap.org/way/254750619) · [Memorial Park](https://www.openstreetmap.org/way/254750618) |
| Thaden Field runway surface, dimensions and threshold proportions | David Megginson and OurAirports contributors, [public-domain dedication](https://github.com/davidmegginson/ourairports-data/blob/19a16f152d818cf3a7762f34d49106df89d1e629/LICENSE) | [Pinned runway data, airport KVBT](https://github.com/davidmegginson/ourairports-data/blob/19a16f152d818cf3a7762f34d49106df89d1e629/runways.csv) |

Only the two specified reference-texture crops ship with the game. The photos used as modeling
references stay linked to their source pages, and the CC0 foliage plates are credited in the
section above. Ground textures, props and all new geometry were created for the game.

## Reference landmark exteriors

The rebuilt Crystal Bridges, Bentonville Community Center, Bentonville High School and
Bentonville West High School exteriors, signs, grounds and comparison diagrams were drawn
procedurally for Bentonville Getaway 6ix. The photographs supplied for this pass guided
the shapes, colors and site layout. Their pixels are absent from the shipped assets and
comparison gallery. The museum model continues to use the existing CC0 Charvex copper
and concrete atlas credited above. The sites use the game's established OpenStreetMap
references and compressed layout. [Landmark guide and comparisons](docs/REFERENCE-LANDMARKS.md)

## Bentonville places

| In-game use | Creator and license | Source |
| --- | --- | --- |
| `src/places/atlas.ts` — the places sign, menu, mural, map, banner and wayfinding atlas (drawn at run time on a 2048 or 1024 px canvas) | Original to Bentonville Getaway 6ix, released with the game's own art | Code-drawn text, shapes and gradients; no photographs, fonts or downloaded images are bundled. Business names on it (Ozark Fuel, Benton Feed & Seed, Hilltop Tire, 71 Truck Corral, Oak Hill Chapel, Creekside Coffee, the three food trucks) are fictional |
| `src/places/*.ts` — the Momentary tower and lawn stage, 8th Street Market patio and food trucks, museum entry and six abstract art-trail sculptures, Coler trailhead, Greenway furniture, Walton Blvd strip and Main Street dressing | Original to Bentonville Getaway 6ix, released with the game's own art | Procedural geometry written for this pass. The sculptures are original abstract forms and copy no real artwork |

The real place names on the signs (The Momentary, Crystal Bridges, Coler Preserve, the Greenway,
8th Street Market, Compton Gardens, Bentonville) are geographic references only; no logos,
trade dress or retailer names are reproduced.

## Vehicle radio

| Station | Track | Artist | License | Source |
| --- | --- | --- | --- | --- |
| 91.3 Hollow FM | Americana | Kevin MacLeod | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [Incompetech](https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1200092) |
| 91.3 Hollow FM | Honky-Tonk Villain | Tanner Helland | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [Artist's archive](https://github.com/tannerhelland/free-music/blob/f6bfe16f49feab2181075ab86b13b24740592aa6/ogg/Honky-Tonk%20Villain.ogg) |
| 91.3 Hollow FM | Banjo_something | G_P | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/banjosomething) |
| 91.3 Hollow FM | Miniature Saloon | Zane Little Music | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/miniature-saloon) |
| 98.6 Glasshouse | Syntheticity | Tanner Helland | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [Artist's archive](https://github.com/tannerhelland/free-music/blob/f6bfe16f49feab2181075ab86b13b24740592aa6/ogg/Syntheticity.ogg) |
| 98.6 Glasshouse | (Loop) Remembering the Time at the Disco | Alex McCulloch (Pro Sensory) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/loop-remembering-the-time-at-the-disco) |
| 98.6 Glasshouse | Slampe - Synthwave House | Fupi | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/slampe-synthwave-house) |
| 98.6 Glasshouse | Synth Wave | Alex McCulloch (Pro Sensory) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/synth-wave) |
| 104.7 Blue Hour | Windows Down | HoliznaCC0 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Bandcamp](https://holiznacc0.bandcamp.com/track/windows-down) |
| 104.7 Blue Hour | laundry On The Wire | HoliznaCC0 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Bandcamp](https://holiznacc0.bandcamp.com/track/laundry-on-the-wire) |
| 104.7 Blue Hour | Midnight Cruiser | Zane Little Music | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/midnight-cruiser) |
| 104.7 Blue Hour | Chill Lofi Inspired | isaiah658 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [OpenGameArt](https://opengameart.org/content/chill-lofi-inspired) |

The recordings were loudness-normalized and re-encoded as MP3 for the game. “Americana” uses a 120-second excerpt with a fade-out from [the credited redistribution](https://github.com/Geigle/TheBattery/blob/d43c4c73e032ac77e9e89fd92b4d889ae0943bc2/ATTRIBUTION.md). Tanner Helland publishes his tracks under CC BY 4.0 in [his music archive](https://github.com/tannerhelland/free-music/tree/f6bfe16f49feab2181075ab86b13b24740592aa6). HoliznaCC0 dedicates both tracks to the public domain on the [Public Domain Lo-Fi album page](https://holiznacc0.bandcamp.com/album/public-domain-lo-fi).

DJ scripts, fictional ads, and synthesized jingles were created for the game. The station breaks use synthesized voices from [Festival Lite](https://github.com/festvox/flite).

## Interior detail

Room geometry, furniture, material patterns, wayfinding and ambient poses were
created for Bentonville Getaway 6ix. The room textures and label atlas are generated
in the game. Shared primitives, instancing and shading use the credited Three.js
library above. Existing gallery art remains original to the game.

The civic rooms follow the compressed campus context already recorded in
[`campuses.ts`](src/world/campuses.ts) and the public campus/venue features in the
[landmark implementation](https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA-/pull/2).
The existing geographic positions derive from OpenStreetMap contributors under
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Interior layouts and furniture
locations are original game designs.

## Solid terrain and water

The water patterns, surface and bed materials, fish, turtles, ladders, and swimmer poses
were created for Bentonville Getaway 6ix. Three.js supplies the previously credited
rendering geometry and instancing. The local collision world uses Rapier from the
project's existing dependencies. Regional water positions build on the geographic
references credited earlier. [Solid terrain and swimming](docs/SOLID-WORLD-WATER.md)

## Radar and vehicle dashboard

Radar icons, gauge styling, and the fictional Prairie Forge, Switchgrass, and
Briarwheel make names were created for Bentonville Getaway 6ix. The HUD uses
Canvas, inline vector shapes, CSS, and system fonts. The radar renders the
game's street and landmark data locally, including the Square centerlines from
OpenStreetMap contributors under ODbL 1.0. The dashboard displays station and
track names from the existing radio catalog. [Map data](#credits-and-data) · [Radio recordings](#vehicle-radio)

## Side jobs and street activities

The Thimblefern Paper Cart and Buttonpine Pocket Goods kiosks, street furniture,
Prism Wave pickup and light effect, Mossline Skipper styling, vehicle door
animation, pedestrian reactions, and job presentation were created for
Bentonville Getaway 6ix. Signs are drawn locally with Canvas and system fonts.
These additions use the existing Three.js and Rapier dependencies and the
credited town map. They include no third-party images, models, textures, or
recordings. [Street activities and side jobs](docs/STREET-JOBS.md)

## Street life and ambient sound

| In-game use | Creator and license | Source |
| --- | --- | --- |
| `src/ambience/bed.ts` — the ambient bed: cicadas, crickets, katydids, dawn birds, wind in leaves, the Square fountain, the hourly church bell, highway hum, market murmur and the freewheel tick | Original to Bentonville Getaway 6ix, released with the game's own sound effects | Synthesised at run time with the Web Audio API from generated noise and oscillators; no recordings or sound files are bundled |
| `src/streetlife/*.ts` — parked-car wheels and footprint shadows, cyclists, mountain bikers, joggers and their bikes | Original to Bentonville Getaway 6ix, released with the game's own art | Procedural geometry and a canvas-drawn footprint; parked bodies reuse the game's own `public/vehicles` models credited below |

## Free Roam pursuit

Pursuit scanner lines, HUD and radar artwork, the patrol check-in, the road mat,
and the featured patrol models were created for Bentonville Getaway 6ix.
Scanner static and chirps, sirens, horn tones and the search-dog bark use the game's
synthesized audio. Optional spoken scanner lines use installed local English system
voices. The previously credited town map guides the in-game patrol routes.
[Pursuit behavior and comparisons](docs/PURSUIT.md)

## Photographic surface textures

`public/textures/<kind>/albedo.webp` and `detail.webp` are resampled, luminance-neutralised and packed crops of
CC0 photographs. Each was reduced to 512 or 1024 px, encoded as WebP, and split into a neutral albedo and a
packed tangent-space normal (OpenGL +Y), roughness and ambient-occlusion map.
[Pipeline and payload](docs/REALISM-PIPELINE.md) · `node tools/fetch-textures.mjs` regenerates them.

| In-game use | Creator and license | Original source |
| --- | --- | --- |
| `public/textures/asphalt/` — roads | ambientCG, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [Asphalt033](https://ambientcg.com/a/Asphalt033) |
| `public/textures/brick/` — storefront and church walls | Rob Tuytel, Dimitrios Savva, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [brick_wall_001](https://polyhaven.com/a/brick_wall_001) |
| `public/textures/stone/` — masonry and plinths | Amal Kumar, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [stone_wall_04](https://polyhaven.com/a/stone_wall_04) |
| `public/textures/paving/` — sidewalks and plaza | ambientCG, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [PavingStones070](https://ambientcg.com/a/PavingStones070) |
| `public/textures/concrete/` — cast concrete | Dario Barresi, Charlotte Baglioni, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) |
| `public/textures/plaster/` — painted stucco | Amal Kumar, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) |
| `public/textures/metal/` — painted and brushed metal | Rob Tuytel, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [metal_plate](https://polyhaven.com/a/metal_plate) |

All other surface kinds (`paint`, `marking`) and the software renderer keep the procedural maps generated in
`src/core/remasterRendering.ts`.

Road wear (round three, Medium and up only): the decal atlas of patches, crack seal, utility covers, oil,
skid marks and scuffs is painted at run time from original vector shapes in `src/world/roadDecals.ts`, and
the asphalt, paving and lane-paint wear is shader noise in `src/core/remasterRendering.ts`. No file is
downloaded or shipped for either; both are original work of this repository under the game's own licence.

## Characters

The skinned street characters in `public/characters/` (12 adult bodies, their clothes, hair and shared
walk, run, idle and jump clips) are baked by `tools/characters/bake.mjs` from the generated CC0 output of
CharacterCreator by Kasper Olesen. Those files derive from the MakeHuman "system assets" pack
(makehuman_system, <http://www.makehumancommunity.org>), released as CC0 in September 2020, plus
CharacterCreator's own generated data (coat and dress skirts, hood, belts, procedural cloth textures and the
animation clips), which its owner also released as CC0. CharacterCreator's code is GPL-3.0-or-later and is
not part of this game; the bake only reads its output files. Every baked file is CC0-1.0.
[Character licences and sources](public/characters/LICENSES.md) · [Bake notes](tools/characters/README.md)

## Vehicles

| Asset | Author / source | Licence |
|---|---|---|
| public/vehicles/{courier,wagon,sprint,gt,patrol,pickup,bike}.glb, wheel.glb, manifest.json | Original generic car designs generated by this repository's tools/cars/build_cars.py (Blender bpy + numpy) and tools/cars/postprocess.mjs; no third-party models, textures, badges, logos or brand shapes | CC0 1.0 (public/vehicles/LICENSES.md) |

The models are compressed with [meshoptimizer](https://github.com/zeux/meshoptimizer) by Arseny Kapoulkine (MIT), whose decoder ships in the game bundle.

## Night lights and sky (round three)

| In-game use | Creator and license | Original source |
| --- | --- | --- |
| `src/nightlights/poles.ts` — cobra-head and post lamp meshes, lamp halos | Original procedural geometry for Bentonville Getaway 6ix, same licence as the game | Authored in code; no downloaded models |
| `src/nightlights/sky.ts` — moon with phase, stars, town glow and lit cumulus | Original procedural shader for Bentonville Getaway 6ix, same licence as the game | Authored in code; no textures or photographs |
| `src/nightlights/rooms.ts`, `src/world/blockFacades.ts` — lit room, blind, curtain and shelf windows | Original procedural shader for Bentonville Getaway 6ix, same licence as the game | Authored in code; no textures |

## Streamed Bentonville replica

Rahul Viswanath created the Bentonville 3D replica. This integration reads pinned release `bta6-1c53c2cf925054341eb0` and includes its runtime adapter. The locally staged archive preserves the upstream credits and full geographic source ledger, including © OpenStreetMap contributors under ODbL 1.0, Microsoft footprint data under CDLA, the CC BY 4.0 canopy source, USGS and USDA public-domain sources, and the Arkansas imagery program. The upstream ledger records unresolved terms for some municipal-derived layers. [Replica credits](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/CREDITS.md) · [Source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)

The furnished room templates, Blue Kestrel Courier Wing aircraft, and supplemental XNA arcade airfield are original game art. OurAirports contributors provide public-domain airfield locations used for map registration. The XNA layout and plane controls are game designs. [OurAirports public-domain data](https://ourairports.com/data/) · [Game setup](docs/REPLICA-PACKAGE.md)

### Replica realism and street activity

BTA 6ix contributors made the new white oak, red maple, flowering dogwood, eastern red cedar and shortleaf pine models, their leaf and bark atlas, the facade and roof finishes, ground detail maps, flight scenery, vehicle details and fictional roadside kiosks. The new procedural artwork uses no third-party image, HDRI or model. Generated aircraft and native tree mesh output, their original texture atlases, and the original XNA countryside artwork are dedicated to CC0 1.0. Surveyed placement and retained imagery keep the Pass 6 attribution. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Aircraft mesh dedication](public/vehicles/LICENSES.md) · [Pass 6 attribution and terms](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)

The independent downtown layer rebuild uses the tracked OpenStreetMap snapshot, © OpenStreetMap contributors under ODbL 1.0. It writes the source link and verified snapshot digest alongside the derived local vectors. These intermediate results are outside the served directory. [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Rebuild scope](docs/REPLICA-PUBLIC-RELEASE.md)

### Replica realism pass 2

- BTA 6ix contributors created the folded canopy meshes, bark normal maps, directional foliage atlas, and shrub art. The models use the archive’s existing canopy coordinates and species categories. [CC0 1.0 art dedication](https://creativecommons.org/publicdomain/zero/1.0/) · [Canopy data and original survey sources](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/docs/forest.md)
- High and Ultra reuse ambientCG Asphalt033 and Grass004, and Poly Haven concrete_wall_008 by Dario Barresi and Charlotte Baglioni. The wear, driveway grout, facade, shingle, and roof-equipment artwork is original BTA 6ix procedural work. [Asphalt033](https://ambientcg.com/a/Asphalt033) · [Grass004](https://ambientcg.com/a/Grass004) · [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- BTA 6ix contributors created the parked vehicle fittings, roadside props, original pedestrian outfit geometry, lantern heads, cloud artwork, and fictional XNA terminal, runway details, and surrounding land cover. The water uses original shaders and the existing reflection pass. [CC0 1.0 art dedication](https://creativecommons.org/publicdomain/zero/1.0/) · [Vehicle asset terms](public/vehicles/LICENSES.md) · [Water references and licenses](#solid-terrain-and-water)
- The mapped parking outlines use the tracked downtown OpenStreetMap snapshot, © OpenStreetMap contributors under ODbL 1.0. Stall markings and material assignments are procedural. The checked-in generator verifies the source digest and reproduces the available derived outlines. [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Snapshot](data/osm/square.json) · [Generator](tools/build-replica-mapped-parking.py)

### Replica realism pass 3

- The aerial renderer uses the local replica road atlas, the bundled ODbL parking outlines, and documented paved parking aisles derived from the same downtown snapshot. Pavement shoulders and parking stall marks are authored finishes. Terrain classification uses the archive's credited USDA NAIP imagery on the local replica. Exterior elevation, survey geometry and navigation retain their existing source terms. [Parking aisle generator](tools/build-replica-parking-aisles.py) · [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md) · [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Public archive rights](docs/REPLICA-PUBLIC-RELEASE.md)
- BTA 6ix contributors created the new roof, home frontage, street furniture, vegetation, crop rows, fences, ground finish, and atmosphere art. The cloud volume and water optics are procedural. The new art is dedicated to CC0 1.0. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- Software Ultra reuses the credited MakeHuman-derived characters and baked animation pack. [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 4

- The new mapped ground-area data comes from the checked-in downtown OpenStreetMap snapshot, © OpenStreetMap contributors under ODbL 1.0. Paving patterns, stall marks and contact shading are authored rendering details. Staged imagery and survey inputs keep their existing terms. [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Area generator](tools/build-replica-ground-areas.py) · [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)
- The optional far-tile detail sidecar reuses the pinned archive's locally staged USDA NAIP imagery at its original near-layer resolution. It checks the source GLB hashes and terrain UV and position buffers before extraction. [Staging script](tools/stage-replica-ortho-detail.py) · [Imagery provenance](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)
- BTA 6ix contributors created the new canopy sprays, roof finishes, house trim, street props, water treatment and car reflection shader. Active cars and ambient people reuse the project's credited models. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 5

- BTA 6ix contributors authored the illustrated XNA airport and fields, the façade joins and glazing, the street fixtures and parking finish, and the shoreline and vehicle material changes. Original new art is dedicated to CC0 1.0. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- The aerial terrain finish preserves fine detail in the already staged USDA NAIP imagery. The 8th Street placement uses the existing credited survey and OpenStreetMap geometry. Vehicles and ambient characters use the existing licensed models and textures. [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md) · [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 6

- BTA 6ix contributors authored the procedural atmospheric radiance, cloud lighting and depth-based contact shadows. The renderer generates the HDR sky texture in memory and takes reflection samples from the credited in-game scene. Three.js provides environment prefiltering and GTAO. [Three.js MIT license](public/licenses/three.txt) · [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)

### Replica realism pass 7

- BTA 6ix contributors created the Crystal Bridges masonry, glazing and sills, garden grass, limestone banks, housing details, downtown displays, sidewalk and parking treatments, aerial surface finishes, and the XNA countryside and airside details. The new art uses original procedural geometry and textures fitted to the credited local replica. [CC0 1.0 art dedication](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)
- The close parked-car batches reuse the credited Courier, Wagon, Sprint, and wheel models. Ambient sidewalk visitors reuse the credited everyday MakeHuman characters and motion pack, with original procedural bags and clothing accessories. [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 8

- The aerial drive and alley locations are derived from the checked-in downtown OpenStreetMap snapshot, © OpenStreetMap contributors under ODbL 1.0. Decal widths and surface finishes are authored illustrations. The local imagery and archive keep their existing terms. [OpenStreetMap terms](https://www.openstreetmap.org/copyright) · [Snapshot](data/osm/square.json) · [Driveway generator](tools/build-replica-driveways.py) · [Replica source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)
- BTA 6ix contributors created the roof monitors, mechanical equipment, façade fittings, pavement marks, XNA field art, Crystal Bridges grounds and copper finish, and new wardrobe and vehicle fittings. The new procedural artwork is dedicated to CC0 1.0. The lead rigs, hair, clothes and reusable vehicle bodies carry their existing credits. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Character licenses](public/characters/LICENSES.md) · [Vehicle licenses](public/vehicles/LICENSES.md)


### Replica realism pass 10

- BTA 6ix contributors authored the façade finishes, parcel and parking paint, roof fittings, canopy filtering, XNA field finishes, masonry details, street planting, vehicle finishes and wardrobe pieces. The new procedural art is dedicated to CC0 1.0. Build surfaces use the surveyed geometry and the already credited map inputs. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)
- Detailed parked bodies and wheels reuse the original credited GLBs. People use the existing credited meshes, hair, everyday clothes and motion assets. [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 11

- BTA 6ix contributors created the fitted façade and roof artwork, canopy and understory models, market and sidewalk furniture, aerial pavement and airfield finishes, lane wear, cloud shading, vehicle cabin shading, and apparel patterns. These procedural additions are dedicated to CC0 1.0. Lane wear, stall layouts and placement use the credited archive surveys and, where applicable, OpenStreetMap-derived parking data under ODbL 1.0. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)
- Pavement and lawn materials reuse the credited Asphalt033 and Grass004 sets from ambientCG and concrete_wall_008 from Poly Haven by Dario Barresi and Charlotte Baglioni. Vehicle and pedestrian models reuse the existing credited files and motion. [Asphalt033](https://ambientcg.com/a/Asphalt033) · [Grass004](https://ambientcg.com/a/Grass004) · [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008) · [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 12

- The building replacements use the shipped near and far survey meshes and the Bentonville-3d `volume6` footprint, use and entrance registry. BTA 6ix contributors created the original baked masonry, siding, glass, roofs, trim and textures. Baked rooftop equipment reuses the credited procedural roof geometry from earlier passes. The archive and its inputs retain their published source terms. [Architecture baker](tools/build-replica-architecture.mjs) · [Pinned source registry](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/reports/volume6.json) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)
- The baked parcel art uses the credited footprints, terrain and navigation, plus bundled OpenStreetMap paths and parking under ODbL 1.0. The illustrative yard layouts, paving, parking paint and planting are original. [Parcel baker](tools/build-replica-parcels.py) · [OpenStreetMap terms](https://www.openstreetmap.org/copyright)
- The new canopy geometry and textures, reshaped Courier, Wagon and Pickup, and pedestrian anatomy and outfit meshes are original BTA 6ix art dedicated to CC0 1.0. The existing character rigs, wardrobes and motion pack retain their prior credits. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 13

- BTA 6ix contributors created the fitted facade and roof profiles, street fixtures and sign artwork, near-tree mesh changes, original ground treatments, and continuous pedestrian garment geometry and pose layers. The added procedural art is dedicated to CC0 1.0. The existing vehicle, character and movement assets keep their published terms. The credited survey and OpenStreetMap inputs supply building envelopes, parking locations and pedestrian links. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica source ledger](docs/REPLICA-DATA-SOURCES.md) · [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 14

- BTA 6ix contributors authored the individually fitted 8th Street and Crystal Bridges approach architecture, block and trail planting, pane optics, sandstone and asphalt wear, bark and twig detail, and pedestrian clothing and motion refinements. This original art is dedicated to CC0 1.0. The parcel and building work uses the shipped replica survey and already credited OpenStreetMap ways. The existing textures, character rigs and movement assets retain their published terms. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica source ledger](docs/REPLICA-DATA-SOURCES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 15

- BTA 6ix contributors authored the modeled native tree crowns, storefront plaques, shop details, fitted downtown facades, roofs, pavement joints and parcel surfaces, and the close pedestrian garment contours, heads and accessories. The new procedural artwork is dedicated to CC0 1.0. The adapted MakeHuman-derived models and textures retain their existing CC0 credits. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Character licenses](public/characters/LICENSES.md)
- Downtown buildings follow the pinned Bentonville footprints and entrance survey. SE J lots and walk edges use the shipped USDA NAIP ortho detail, OpenStreetMap ways and survey footprints. The new finishes and planting are original illustrative artwork. Existing images, textures, survey data and OpenStreetMap-derived layouts retain their published source terms. [Replica data sources](docs/REPLICA-DATA-SOURCES.md) · [OpenStreetMap terms](https://www.openstreetmap.org/copyright)

### Replica realism pass 16

- BTA 6ix contributors modeled the civic, parking, hotel and retail volumes, new lot finishes, storefront shelves and unbranded goods, woodland boughs and additive pedestrian gestures. This original art is dedicated to CC0 1.0. The building envelope, entrances, and parcel elevations use the shipped replica survey. The SE 8th Street pads and preserved access road follow the credited USDA NAIP imagery and OpenStreetMap data. Existing character rigs, atlas images and walk cycles retain their credits. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 17

- BTA 6ix contributors modeled the Square approach buildings, folded native foliage, XNA surface finishes and farm structures. The new procedural artwork is dedicated to CC0 1.0. Detailed lawn, gravel and hardscape finishes follow the shipped USDA NAIP imagery and replica survey. Existing tree atlases, character rigs and animation retain their earlier credits. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 18

- BTA 6ix contributors modeled the Northwest J homes and yards, downtown masonry and awnings, XNA hangars and pavement, and the pedestrian clothing and movement layers. This original procedural artwork is dedicated to CC0 1.0. The new homes follow existing surveyed footprints and entrances. The rebuilt yards follow the shipped terrain, parcels and OpenStreetMap ways. Existing models, terrain sources and textures retain their published terms. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 19

- BTA 6ix contributors created the East 8th Street roofs, recessed retail bays and paving, the Northwest J porch and planted verge, the Square shop displays, and the Crystal Bridges limestone, masonry finishes and plant models. The original procedural artwork is dedicated to CC0 1.0. Building volumes follow existing surveyed footprints, roof planes and door anchors. The Northwest J lawn uses the credited archive terrain. Existing replica data, assets and textures retain their published terms. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 20

- BTA 6ix contributors modeled the Square and Museum shop corridor, arcade glazing, roof seams, driveway sidewalk tapers, gravel access tracks and civilian garment finishes. These procedural additions are dedicated to CC0 1.0. Building and paving geometry follows the existing archive and credited survey, and garments use the existing licensed character meshes and UVs. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md) · [Character licenses](public/characters/LICENSES.md)

### Replica realism pass 21

- BTA 6ix contributors modeled the A Street Promenade's glazing, roof courts, planting beds and paving, along with the 8th Street aggregate yard and the XNA hangars. These original models and procedural finishes are dedicated to CC0 1.0. Promenade placement follows the existing survey and OpenStreetMap. The 8th Street yard follows the existing terrain and reuses the credited parcel normal map. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 22

- BTA 6ix contributors modeled the commercial roof courts, recessed street bays, parking and service surfaces, and cottage trim and planting. The original procedural work is dedicated to CC0 1.0. Placement follows the credited survey, terrain and OpenStreetMap. The revised bakes reuse the published facade and ground textures. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 23

- BTA 6ix contributors authored the procedural paving, storefront window surrounds, glazing and shade panels, and native crown deformation. The additions are dedicated to CC0 1.0. Buildings and street-tree placements follow the existing survey and OpenStreetMap data. The new near bakes reuse the published texture atlas. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 24

- BTA 6ix contributors authored the six West Main storefront, eave and roof designs as procedural kits. The additions are dedicated to CC0 1.0. Building placement follows the existing survey data. The new near and far bakes reuse the published texture atlas and add no new images. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)


### Replica realism pass 25

- BTA 6ix contributors authored the lot-boundary, curb, pasture and airfield-shoulder variation, the walker clothing palette and the fourteen northwest house designs as procedural additions. They are dedicated to CC0 1.0. Building placement follows the existing survey data and the rebuilt tile reuses the published texture atlas, adding no new images. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 26

- BTA 6ix contributors authored the parcel lawn, gravel and scraped-yard colour variation, the baked roof-tone variation and the aerial field colour adjustment as procedural colour rewrites of the existing baked tiles. They are dedicated to CC0 1.0. They add no images, geometry or textures and keep the published survey-derived footprints. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 27

- BTA 6ix contributors authored the per-instance crown variation (shader and tint maths inside the existing instanced tree draws), the parcel lawn, mow-stripe and asphalt colour rewrite of the baked parcel tiles, and the wider walker outfit palette. They are dedicated to CC0 1.0. They add no images, geometry or textures and keep the published survey-derived footprints; the Pass 26 roof-tone rewrite of the architecture tiles was reverted to the Pass 25 baked colours. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 28

- BTA 6ix contributors authored the rooftop equipment boxes (air handlers, condensers, hatches, vents), the restored parking-stall paint, darker asphalt and brick baseline cladding colour rewrite of the baked parcel and architecture tiles, and the rounded woodland crown shaping inside the existing instanced tree shaders. They are dedicated to CC0 1.0. They add no images or textures; the equipment is plain vertex-coloured boxes appended to the survey-derived buildings. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 29

- BTA 6ix contributors authored the wall-only brick colour restore of the baked architecture tiles, the subdivided and mottled parcel pads and lots, the per-tree crown tone variety inside the existing instanced tree shaders, and the geometry baked into the Auto Low tile `tiles/0_-1.glb` (rooftop equipment boxes, window sills, lintels, jambs and mullions, and facade plinths, belt courses, cornices, dentils and pilasters). They are dedicated to CC0 1.0. They add no images or textures; every added surface is plain vertex-coloured or UV-continued geometry appended to existing survey-derived buildings. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [Replica data sources](docs/REPLICA-DATA-SOURCES.md)

### Replica realism pass 34

- BTA 6ix contributors authored the neutral matte colour rewrite of flat commercial roofs in the baked architecture tiles, the warm brown 8th Street workshop roof, the restored Site-surfaces lawn colours of the 8th Street parcel, the softer ground-contact occlusion term, the warm brick colour west of the Terry Block, the slate-blue house roof shingle palette, and the parking-lot paint and asphalt wear colours. They are dedicated to CC0 1.0. They add no images, textures, sounds or text; the data are colour values and shader terms. City of Bentonville and Arkansas GIS source credits above are unchanged.

### Replica realism pass 33

- BTA 6ix contributors authored the residential roof colour palette in the fitted-home styles, the colour re-hue of the two apartment rows and townhouse brick in the baked architecture tiles, the runway skid-patch term in the XNA apron shader, the denser field-hedge tree rows, the Crystal Bridges shoreline gravel and pond reflection terms, the ground-contact occlusion term in the exterior wall shader, the stronger flat-roof weld seams, and the removal of the hidden inner cap rings of low-poly tyre meshes from the Auto Low tile `tiles/0_-1.glb` (with matching renumbering of `parked-actors.json` face references). They are dedicated to CC0 1.0. They add no images, textures, sounds or text; the data are colour values, shader terms and removed triangles. City of Bentonville and Arkansas GIS source credits above are unchanged.

### Replica realism pass 32

- BTA 6ix contributors authored the brick-wall chroma and colour restore of the baked architecture tiles, the yellow taxiway centerlines, runway threshold numerals and calmer concrete joints of the XNA apron, the red barn roofs and wider field tone range of the XNA land cover, the richer Crystal Bridges copper and pond reflectance finish, the crisper plaza paver contrast in the ground shader, the further-trimmed geometry baked into the Auto Low tile `tiles/0_-1.glb`, and the clear-weather gallery capture rules. They are dedicated to CC0 1.0. They add no images or textures; the data are colour rewrites, a few extra painted boxes and removals of previously baked trim.

### Replica realism pass 31

- BTA 6ix contributors authored the colour rewrites of the baked roof tiles (teal to slate) and one parcel pad, the runway, apron and land-cover tone changes and the crisper concrete joints in the ground shader, and the trimmed set of geometry baked into the Auto Low tile `tiles/0_-1.glb`. They are dedicated to CC0 1.0. They add no images or textures; the data are colour rewrites and removals of previously published derived geometry. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · City of Bentonville and Arkansas GIS credits are unchanged ([Replica source ledger](docs/REPLICA-DATA-SOURCES.md))

### Replica realism pass 30

- BTA 6ix contributors authored the baked parcel-ground colour anchoring to the surveyed baseline, the roof and facade colour restore of the baked architecture tiles, the density-based woodland grove mask inside the existing instanced tree shaders and the darker mineral finish in the ground shader. They are dedicated to CC0 1.0. They add no images, textures or geometry; the data are colour rewrites of the published survey-derived tiles. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

### Replica vehicle theft

- BTA 6ix contributors created the window-fragment geometry, cabin hatch details, and procedural window audio. The existing replica vehicles, mobility artwork, actor rigs, and survey data retain their published terms. [Vehicle licenses](public/vehicles/LICENSES.md) · [Character licenses](public/characters/LICENSES.md) · [Replica source ledger](docs/REPLICA-DATA-SOURCES.md)

## Bentonville map data (live replica world)

The Bentonville replica is the default world of the live game. Data credits, shown in the in-game Credits screen and listed with each source's published terms in [docs/REPLICA-DATA-SOURCES.md](docs/REPLICA-DATA-SOURCES.md):

- Contains data from the City of Bentonville GIS Department and the Arkansas GIS Office (GeoStor), including composite building footprints, DEM elevation and 2023 ADOP imagery.
- © OpenStreetMap contributors, available under the ODbL 1.0 (https://www.openstreetmap.org/copyright); extract by Geofabrik.
- Microsoft Global ML Building Footprints (CDLA Permissive 2.0); composite footprints also credit DHS, FIMA, FEMA, Oak Ridge National Laboratory and USGS.
- USGS 3D Elevation Program (public domain) and USDA National Agriculture Imagery Program imagery.
- High Resolution Canopy Height Maps by Meta and the World Resources Institute (CC BY 4.0); source imagery © 2016 Maxar; processed and combined with other data.
- Credited as published; the terms each publisher states (several state none) are recorded in docs/REPLICA-DATA-SOURCES.md. No endorsement implied. Derived OpenStreetMap-based map data is available under the ODbL. Hosting details: [docs/REPLICA-HOSTING.md](docs/REPLICA-HOSTING.md).
