# Photographic surface pipeline

The street, wall and pavement surfaces are CC0 photographs from ambientCG and Poly Haven, packed into the two
maps the world shader already samples. `PROFILES` in `src/core/remasterRendering.ts` still owns the per-kind
material response, and `bake()` still generates the procedural pair for every kind without a photo set, for the
software renderer and for the lab surfaces.

## Sources

| Kind | Asset | Photographed area | Creator | License |
| --- | --- | --- | --- | --- |
| `asphalt` | [ambientCG Asphalt033](https://ambientcg.com/a/Asphalt033) | 2.50 m | ambientCG | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `brick` | [Poly Haven brick_wall_001](https://polyhaven.com/a/brick_wall_001) | 1.25 m (measured) | Rob Tuytel, Dimitrios Savva | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `stone` | [Poly Haven stone_wall_04](https://polyhaven.com/a/stone_wall_04) | 2.40 m | Amal Kumar | CC0 1.0 |
| `paving` | [ambientCG PavingStones070](https://ambientcg.com/a/PavingStones070) | 1.15 m | ambientCG | CC0 1.0 |
| `concrete` | [Poly Haven concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) | 3.20 m | Dario Barresi, Charlotte Baglioni | CC0 1.0 |
| `plaster` | [Poly Haven painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | 2.40 m | Amal Kumar | CC0 1.0 |
| `metal` | [Poly Haven metal_plate](https://polyhaven.com/a/metal_plate) | 1.20 m | Rob Tuytel | CC0 1.0 |

ambientCG publishes the scanned area. The brick area is read off the photo: a 71 px course pitch at 1024 px
measures 1.23 m for a 85 mm course, which matches ambientCG's published 1.25 m for an equivalent wall (the
column period reads at half that, which is the staggered-joint beat of a running bond). `stone`, `concrete`, `plaster` and `metal` have no repeat
reference in the photo, so their tile size is set to the architecture they cover.

## The two maps

Each kind writes `public/textures/<kind>/albedo.webp` and `detail.webp`, committed, so nothing is generated at
runtime and no load order changes:

- **albedo** is the photo's luminance divided by its own mean and pulled to a standard deviation of about 0.05,
  so the encoded mean sits within 6% of white and the map stays a neutral multiplier. The instance colour on
  each object still carries the palette.
- **detail** packs R,G = tangent-space normal XY (OpenGL, +Y, as delivered by Poly Haven's `nor_gl` and
  ambientCG's `NormalGL`), B = roughness, A = ambient occlusion. Roughness is shifted so its mean equals
  `PROFILES[kind].roughness`: the photo supplies the variation, the profile keeps the light balance.

`surfaceMaps()` returns that pair and swaps the pixels in when the WebP decodes, into the same canvas and
`DataTexture` objects the shader samples. Nothing waits on it, no material recompiles, and the draw calls are
unchanged. A failed decode falls back to `bake()` in the same objects.

## Tiling and repetition

`PROFILES[kind].size` is the photographed area in metres, so a 3 m wall and a 20 m road tile at the same
real-world size. A 2.5 m asphalt tile would still read as a grid down a 20 m road, so the surface shader adds a
low-frequency tone at roughly 7 m and 30 m wavelengths, scaled per kind by `PHOTO[kind].macro` (0 for the
procedural kinds).

## Payload

14 files, 1.77 MB total, WebP at quality 82 for albedo and 76 for detail; the largest single file is 241 KB.

| Kind | albedo | detail |
| --- | ---: | ---: |
| asphalt | 94 KB | 241 KB |
| brick | 155 KB | 179 KB |
| concrete | 94 KB | 105 KB |
| metal | 42 KB | 174 KB |
| paving | 63 KB | 153 KB |
| plaster | 82 KB | 129 KB |
| stone | 30 KB | 240 KB |

All 14 requests are same-origin; the game makes no external request for them.

## Regenerate

```sh
node tools/fetch-textures.mjs             # download, pack and write public/textures
node tools/fetch-textures.mjs --measure   # report sizes and the measured tile periods
```

The script needs Playwright's Chromium (`node_modules/playwright`) and `unzip` for the ambientCG archives. Raw
1K downloads are cached in `~/.capy/work/texture-cache`, outside the repository; the per-file 250 KB and total
3 MB budgets are enforced, so an oversized source fails the build rather than silently landing.

## Verify

```sh
npm run build
npx vite preview --port 4400 --strictPort &
VERIFY_URL=http://localhost:4400 TEXTURE_BASELINE_URL=http://localhost:4401 \
  node tools/capture-textures.mjs
```

The harness captures `?verify&quality=ultra` at the `square`, `museum` and `chase` vantages into
`artifacts/textures-before-after/`, records draw calls on both builds and measures mean luminance, ground
detail and how much of the frame moved. The last run at 1280×720 kept draw calls identical (69, 32 and 60),
held the frame mean within 0.005 and raised the ground-region detail energy by 54% in the rain chase and 2% in
the Square. The museum vantage is mostly lawn, sky and glazing, so only 4.5% of its pixels moved.

## Still procedural

`marking` and `paint` keep their generated maps so the road paint and the lab practice boards stay legible, and
the software tier (`resolution: 128`, anisotropy 1) never loads a photo set. Roof shingles, wood siding and
lawn were outside this pass: the world has no `SurfaceKind` for them, and the turf and roof materials live in
their own modules.
