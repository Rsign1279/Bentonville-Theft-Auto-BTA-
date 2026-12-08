# Northwest Arkansas streets and landscape

The exterior art pass adds worn asphalt, chipped paint, curb and sidewalk detail, cast utility covers, verge signage, hydrants, mailboxes and sagging utility spans. House frontages use varied roofs and siding, foundation trim, hedges, walls, gates and paths. Existing mapped roads, destinations and building entries determine where the details fit.

Oak, maple, shortleaf pine and dogwood forms use the existing tree anchors. Wind moves instanced grass and sedge patches along verges, trails and shores. Original silhouettes give the Ozark horizon three layers of aerial perspective. The sun follows a Northwest Arkansas latitude arc, with separate daylight, dusk and weather lighting. The foreground hills and world edges continue to use the map’s playable terrain and collision.

Cars use original paint and glass reflections, working headlamps, brake lights and reverse lamps. Local traffic follows lane paths, stops at the marked crossing for its signal phase and yields at unmarked junctions. Nearby pedestrians use varied proportions, everyday clothing and a walking cycle. The chase view sits lower behind the car with damped turns and a wider field of view at speed. Reduced motion keeps the field of view fixed. The camera continues to use world collision for clearance.

## Graphics settings

| Preset | Hardware resolution and view | Rendering |
| --- | --- | --- |
| Low | 70%, 180 m | Compact actors and geometry, no dynamic shadows |
| Medium | 80%, 250 m | More streaming detail, no dynamic shadows |
| High | 100%, 265 m | PBR materials, close actor detail and soft shadows |
| Ultra | 100% output, 385 m | Three shadow cascades and a shared pass for contact AO, bloom, grading and subtle distant defocus. The color and depth pass runs at 87% on each axis. |

Capable GPUs default to High. Reported low-memory or older hardware starts on Medium. SwiftShader and other detected software renderers start on Low with a 40% internal resolution. On software all four choices retain a 180 m view and skip premium passes. The resolution choices are 40%, 40%, 55% and 70%. Settings can override resolution and view distance separately.

Most world detail streams through spatial cells and distance tiers, reusing instanced batches, a facade atlas and frustum tests. An additional occlusion check skips distant ambient vehicles completely hidden behind verified opaque buildings. The vehicle still updates its simulation. Grass uses one capped batch. The physical surface shaders use generated albedo, normals, roughness and metalness. Supported hardware stores procedural albedo mip chains in BC1 sRGB, with a lossless packed detail map and an uncompressed albedo fallback. [Asset credits](../CREDITS.md)

## Matched scene comparison

The comparison script stages the same stationary car, eye position, viewing direction and daylight in Central Avenue, east residential streets and the I-49 interchange. Start production builds of `origin/main` and this branch on separate local ports. The script alternates which build goes first and records frame intervals, draw calls, geometry and camera settings. On `main`, it uses the equivalent legacy quality and explicitly matches resolution, draw distance and shadow settings where those differ. To save the six scene images on the first round, set `REGIONAL_CAPTURES` to a preset.

```sh
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  REGIONAL_BASELINE=http://127.0.0.1:4396 VERIFY_URL=http://127.0.0.1:4398 \
  REGIONAL_CAPTURES=ultra node tools/verify-regional-realism.mjs
```

The attached visual reference informed camera composition, lighting and street density. The game retains its own shapes, map and artwork.
