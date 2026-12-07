# Credits and data

The Square street centre lines use [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors. The original extract in `data/osm/square.json` and the derivation in `src/world/osmGraft.ts` are distributed under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [original extraction notes](https://github.com/Rsign1279/bentonville-racer/blob/6fbcc968d61af79f8b14ab9dd319e929d3747535/docs/ACCURACY.md) describe the public-source projection; `node tools/osm-graft.mjs --write` regenerates the graft locally. No third-party basemap tiles are used.

The Square-area street data is registered to the game's original intersections. Traffic follows the registered geometry on matched blocks without changing the mission graph or simulated street directions. The east frontage uses a fictional motor street next to the modeled pedestrian promenade because removing the authored connection would change existing drives. Unmatched streets retain their original layout. Do not use this game for navigation.

Three.js ([MIT](public/licenses/three.txt)) and Rapier ([Apache-2.0](public/licenses/rapier.txt)) are runtime dependencies. Vite, TypeScript, and Playwright are development tools. The game art, UI, procedural assets, sound effects, and fiction are original to the game. The downtown models use the supplied photographs as visual references.

The original online lobby and profile interface uses the existing game assets and preset copy. The local backend uses [Wrangler and Miniflare](https://github.com/cloudflare/workers-sdk) (MIT or Apache-2.0 for Wrangler, MIT for Miniflare) and [workerd](https://github.com/cloudflare/workerd) (Apache-2.0).

## The Bentonville Detour

Rahul Viswanath wrote the original campaign outline and designed the two playable leads, Raul and Samantha. The scripted campaign, **Signal at Sundown**, **A Map for the Rain**, and their procedural characters, outfits, festival dressing and props were created for Bentonville Getaway 6ix. The location references follow the game’s credited street data. [Owner story spec](docs/STORY-BENTONVILLE-DETOUR.md) · [Campaign credits and guide](docs/DETOUR.md)

## Online avatars

The preset faces, hairstyles, clothes, color palettes and avatar preview were created for Bentonville Getaway 6ix using its procedural character rig and interface styles. [Avatar editor and outfit catalog](docs/ONLINE.md#avatars-and-outfits)

## Town Shop

The Town Shop interface, lobby theme palettes, and vehicle paint and decal patterns were created for Bentonville Getaway 6ix. Vehicle styles use the game’s procedural vehicle batches. [Style catalog](docs/ONLINE.md#town-shop-and-earned-currency)

## Interior and streetscape art

The cabinet fittings, wood grain, tile, terrazzo, sports fixtures, masonry, storefront displays,
cloud layers and close-up character geometry were generated for Bentonville Getaway 6ix. The
interior bevels use the existing Three.js geometry library credited above. The streetscape
details use original building models and the credited geographic sources. [Realism review](docs/REALISM.md)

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
