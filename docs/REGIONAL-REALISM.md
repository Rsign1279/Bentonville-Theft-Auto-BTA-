# Northwest Arkansas streets and landscape

The exterior art pass adds worn asphalt, chipped paint, curb and sidewalk detail, cast utility covers, verge signage, hydrants, mailboxes and sagging utility spans. House frontages use varied roofs and siding, foundation trim, hedges, walls, gates and paths. Existing mapped roads, destinations and building entries determine where the details fit.

Oak, maple, shortleaf pine and dogwood forms use existing tree anchors and new clusters beyond sidewalks, highway shoulders and trails. Wind moves instanced grass and sedge on sampled ground grades. The Ozark horizon uses three original silhouettes with aerial perspective. The sun follows a Northwest Arkansas latitude arc, with separate daylight, dusk and weather lighting. High and Ultra add nearby streetlight pools. The foreground hills and world edges continue to use the map’s playable terrain and collision.

Cars use original paint and glass reflections, working headlamps, brake lights and reverse lamps. Local traffic follows lane paths, stops at the marked crossing for its signal phase and yields at unmarked junctions. Nearby pedestrians use varied proportions, everyday clothing and a walking cycle. The chase view sits lower behind the car with damped turns and a wider field of view at speed. Reduced motion keeps the field of view fixed. The camera continues to use world collision for clearance.

## Graphics settings

| Preset | Hardware resolution and view | Rendering |
| --- | --- | --- |
| Low | 70%, 180 m | Compact actors and geometry, no dynamic shadows |
| Medium | 80%, 250 m | More streaming detail, no dynamic shadows |
| High | 100%, 265 m | PBR materials, close actor detail and soft shadows |
| Ultra | 100% output, 385 m | Three shadow cascades and a shared pass for contact AO, bloom, grading and subtle distant defocus. The color and depth pass runs at 87% on each axis. |

Capable GPUs default to High. Reported low-memory or older hardware starts on Medium. SwiftShader and other detected software renderers start on Low with a 40% internal resolution. On software all four choices retain a 180 m view and skip premium passes. The resolution choices are 40%, 40%, 55% and 70%. Settings can override resolution and view distance separately. With a controller, focus a setting and use D-pad Left or Right to change it.

Most world detail streams through spatial cells and distance tiers, reusing instanced batches, a facade atlas and frustum tests. An additional occlusion check skips distant ambient vehicles completely hidden behind verified opaque buildings. The vehicle still updates its simulation. Grass uses one capped batch. The physical surface shaders use generated albedo, normals, roughness and metalness. Supported hardware stores procedural albedo mip chains in BC1 sRGB, with a lossless packed detail map and an uncompressed albedo fallback. [Asset credits](../CREDITS.md)

## Matched scene comparison

The comparison script stages the same stationary car, eye position, viewing direction and daylight in Central Avenue, east residential streets and the I-49 interchange. Start production builds of `origin/main` and this branch on separate local ports. The script alternates which build goes first and records frame intervals, draw calls, geometry and camera settings. On `main`, it uses the equivalent legacy quality and explicitly matches resolution, draw distance and shadow settings where those differ. To save the six scene images on the first round, set `REGIONAL_CAPTURES` to a preset.

```sh
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  REGIONAL_BASELINE=http://127.0.0.1:4396 VERIFY_URL=http://127.0.0.1:4398 \
  REGIONAL_CAPTURES=ultra node tools/verify-regional-realism.mjs
```

## SwiftShader results

The production comparison used `main` at `32032db` and the regional rendering revision `0419324`. It used Chromium ANGLE on SwiftShader, a 1280 × 720 viewport, a 180 m draw distance, fixed resolution and disabled shadows. Each view has three rounds of 32 rendered frame intervals on each build. Mean gives every interval equal weight. Median and p95 are the medians of the three round statistics. Lower milliseconds are faster.

| Preset | View | Buffer | Mean ms | Median ms | p95 ms | Median draws |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Low | Central Avenue | 512 × 288 | 82.8 → 78.3 | 83.3 → 66.7 | 116.7 → 150.0 | 54 → 54 |
| Low | East residential | 512 × 288 | 38.4 → 36.8 | 33.4 → 33.4 | 66.7 → 66.7 | 18 → 19 |
| Low | I-49 | 512 × 288 | 38.9 → 40.3 | 33.3 → 33.4 | 66.7 → 66.7 | 21 → 21 |
| Medium | Central Avenue | 512 × 288 | 81.4 → 112.1 | 83.3 → 83.3 | 150.0 → 150.0 | 54 → 54 |
| Medium | East residential | 512 × 288 | 39.6 → 61.5 | 33.4 → 33.4 | 66.6 → 83.2 | 18 → 19 |
| Medium | I-49 | 512 × 288 | 46.4 → 54.9 | 33.4 → 33.4 | 66.7 → 66.6 | 21 → 21 |
| High | Central Avenue | 704 × 396 | 107.3 → 107.1 | 100.0 → 100.0 | 200.0 → 150.0 | 54 → 54 |
| High | East residential | 704 × 396 | 53.3 → 50.7 | 50.0 → 50.0 | 83.4 → 66.7 | 18 → 19 |
| High | I-49 | 704 × 396 | 61.5 → 53.6 | 50.0 → 50.0 | 100.0 → 83.4 | 21 → 21 |
| Ultra | Central Avenue | 896 × 503 | 136.3 → 144.6 | 133.2 → 133.2 | 249.9 → 266.6 | 54 → 54 |
| Ultra | East residential | 896 × 503 | 70.0 → 77.6 | 66.7 → 66.7 | 116.7 → 133.4 | 18 → 19 |
| Ultra | I-49 | 896 × 503 | 67.2 → 79.0 | 66.7 → 66.7 | 100.1 → 133.3 | 21 → 21 |

The initial Low default run reduced the mean across all three views by 2.9%. Central Avenue’s p95 and the I-49 mean rose. High’s software mean fell 4.8%. Ultra’s software mean rose 10.2%. Medium’s software mean rose 36.5% and included one slower round across all three views. These results cover the ordinary software profiles. Native GPU frame-time parity remains unverified.

The Low default repeat measured the release code at `86bc88e` after the public access-drive placement fix. The three-view mean fell from 59.43 to 55.73 ms, a 6.2% improvement. Central Avenue’s mean and the residential view’s p95 rose in this repeat.

| Low default repeat | Mean ms | Median ms | p95 ms |
| --- | ---: | ---: | ---: |
| Central Avenue | 79.9 → 84.2 | 83.3 → 83.3 | 166.6 → 116.7 |
| East residential | 50.3 → 40.8 | 33.4 → 33.4 | 66.7 → 83.3 |
| I-49 | 48.1 → 42.2 | 33.3 → 33.4 | 66.7 → 66.7 |

## Before and after

The captures use identical chase framing and the High rendering path selected in SwiftShader. The supplied screenshot informed composition, lighting and street density. The captured game still uses stylized models and original artwork.

High-path capture draw counts were 65 → 72 on Central Avenue, 21 → 30 in East residential, 21 → 27 at I-49 at dusk and 21 → 28 at I-49 after dark. These count the renderer’s work for the captures. The timed runs above use normal software profiles.

![Central Avenue before and after](regional-realism/central-avenue.webp)

![East residential street before and after](regional-realism/east-residential.webp)

![I-49 interchange at dusk before and after](regional-realism/interstate-interchange.webp)

![I-49 interchange after dark before and after](regional-realism/interstate-night.webp)
