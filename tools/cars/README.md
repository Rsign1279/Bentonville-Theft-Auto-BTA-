# Original car models (package D, asset half)

Six original, generic car bodies (Courier, Wagon, Sprint, GT, Patrol, and the round-three Pickup that
rides on the Wagon chassis, see `CHASSIS` in `designs.py`) and one shared wheel,
authored procedurally by a script, licensed CC0. Bike, Scooter and police-flagged non-Patrol
kinds keep the primitive models in `src/`.

## Pipeline

1. `node tools/cars/export-specs.mjs` reads the game's own dimensions from `src/` into
   `tools/cars/specs.json` (body styles, wheel placement, physics). Only rerun it when those change.
2. `/home/claude/bpyenv/bin/python tools/cars/build_cars.py --kinds Courier,Wagon,Sprint,GT,Patrol,Pickup --export`
   builds both LODs of every body, bakes per-vertex AO and writes raw glTF to `tools/cars/out/`
   (git-ignored), plus `out/kinds.json` (placement facts) and `tools/cars/styles.json`.
   For an installed Blender executable, pass the same script options after `blender -b --python tools/cars/build_cars.py --`.
   Delete `out/kinds.json` before a full re-export; a partial `--kinds` run merges into it.
   `--rays N` (default 96) is the AO ray count per vertex for LOD0 and LOD1; glass uses 16. A full
   six-car export takes about a minute on one core. Run `tools/cars/bike.py` before postprocessing so
   `out/` also holds `bike.glb` and the `_bike` facts (postprocess rewrites every file in `out/`).
3. `node tools/cars/postprocess.mjs` prunes, reorders, quantizes (KHR_mesh_quantization) and
   meshopt-compresses (EXT_meshopt_compression) into `public/vehicles/`, and writes `manifest.json`.
4. `node --test tools/vehicle-models.test.mjs` checks files, byte caps, triangle caps, bounding boxes
   against the chassis, wheel centres and arch clearance at full steer and ±3 cm travel, the
   COLOR_0 contract and the door region, and the licence files. `node --test tools/vehicle-ao.test.mjs`
   checks the baked AO: cabin and glass wound outward, roofs open (mean AO >= .85), underbody dark, LOD1
   smooth (`AO_REPORT=1` prints the numbers).

Review renders (Cycles, CPU):

    python tools/cars/build_cars.py --kinds GT --render v1 --views front,side,rear [--samples 40] [--size 1000x560]
    python tools/cars/lineup.py /path/lineup.png

Images go to `/mnt/project-files/bta-redesign/round2/cars/` unless `CAR_OUT` is set, named
`<kind>_<tag>[_lod1][_ao]_<view>.png`.
Extra views: `top`, `frontlow`, `nose`, `tail`, `topq`, `tailc`, `nosec`, and the gameplay ones: `chase` (the
follow camera: 6.04 m behind, 2.26 m up, aimed at 1.1 m, 18 mm), `chase25` (the same orbited 25 degrees) and
`street` (a pedestrian 20 m away; use with `--lod 1`, the LOD drawn there). `--debug` paints back faces red.

Previews bake the AO exactly as `--export` does (same rays, smoothing and 8-bit steps; add a few seconds per
car) and darken each material's base colour by `mix(1, ao, .75)`, so roofs, arches and sills look as they do
in game. `--ao-only` renders the baked AO alone as flat grey (raw view transform: pixel value = AO);
`--no-ao` gives the old look without it.

## How a body is built (`carlib/`)

- `shape.py`: the lower body is an implicit surface (smooth max of side, top, bottom, front and rear
  fields built from monotone profiles), so panels are smooth and closed.
- `body.py`: projects a lattice onto that surface, cuts the wheel arches at the gameplay wheel
  centres, adds liners and tubs, and tags panel zones (door, bonnet, boot) for the shut lines.
- `greenhouse.py`: lofts the cabin as rings around the plan outline: pillars, recessed glass
  (glass sits 9 mm inside the frame), roof.
- `details.py` / `assemble.py`: lamps, grille, bumpers and lips, mirrors, handles, panel-gap ribbons,
  underbody, exhausts and a simple interior (tub, dash, seats, steering wheel, driver door card).
- `designs.py`: one function per kind with all styling numbers. Everything is generic; no real model,
  badge, logo or grille is reproduced.
- `wheel.py`: tyre with sidewall and tread blocks, a five-twin-spoke (ten-spoke) rim, disc and caliper.
- `export.py`: AO bake and the glTF writer. Per vertex, 96 cosine-weighted rays (16 on glass), stratified
  8 x 12 over the hemisphere and shifted by a per-vertex random offset, are cast against the LOD0 body, the
  four wheels and the ground (0.8 m reach). The values are then averaged twice over edge neighbours of the
  same style whose normals are within 25 degrees and whose AO differs by at most .05 (`smooth_ao`), and only
  then quantised to 8 bits, so creases such as arch lips and sills, and visible paint next to a hidden face,
  keep their contrast while the ray noise goes.
  Against a 1024-ray reference (same occluders), the per-corner RMS error is .013-.015 at both LODs for
  every kind; round five's 16 shared rays on LOD1 (32 on LOD0, one sample set for every vertex) gave
  .053-.055 (.027-.030).
  When a design switches a form feature off for LOD1 (`hull_res[1]`, e.g. the GT's and Sprint's
  `arch_lip=False`), LOD1 is baked against a LOD0 body built with the same switch (`occluder_body`):
  LOD1's rim otherwise sits just inside LOD0's 8 mm proud rim and bakes a dark ring round every arch
  (LOD1 roughness 9.2 -> 5.2-5.4). Kinds without such switches use the plain LOD0 body as before.
- Details that sit on the cabin can read the finished cabin skin and its roof-edge ring from
  `d['gh']['_cabin']` / `d['gh']['_roof_ring']`; the Sprint's roof spoiler is swept along that edge and
  rests on the roof skin (a blade overlapping the roof buried roof faces under it: roof AO .78, cabin
  outward share .94).
- The greenhouse is lofted facing into the cabin; `build_car` flips it and its glass (`Part.flipped`) so
  normals and AO rays point out of the car (round five baked the roof and pillars from inside the cabin:
  roof AO about .3). `untangle` then collapses the one place a cabin ring doubles back on itself (the GT's
  C-pillar meets the roof 1.6 cm behind its own front edge, a fold that baked as a dark line across the
  roof), dropping 72 LOD0 and 16 LOD1 triangles there. `d['wheel_x'] = (front, rear)` optionally sets each
  axle's track (default: from the body half-width).

## Runtime contract

Axes: `+x` = vehicle left (driver door on `-x`), `+y` up, `+z` forward, metres. Origin on the ground
under the body centre. See `public/vehicles/manifest.json` for per-kind wheel positions, door hinge,
bounds and triangle counts.

- Nodes: `body_lod0`, `glass_lod0`, `body_lod1`, `glass_lod1`; `wheel.glb` has `wheel_lodN`, `caliper_lodN`.
- Quantized meshes carry a node transform: bake `node.matrixWorld` into the geometry before use.
  Load with `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`.
- COLOR_0 (uint8, normalized): `R` = style id (table below, `round(R*255)`), `G` = driver-door weight
  (rotate vertices with G>0.5 about the hinge's vertical axis), `B` = baked AO, `A` = 1.
- Wheels: axle along x, outer face toward `+x`. Right-side wheels (`flipped`) are rotated 180° about y
  (not mirrored), so their spin sign flips. Calipers steer but do not spin.
- Paint is per instance: style 0 is the body colour, style 1 the Patrol's dark panels (or a darker
  shade of the paint on other kinds).

## Style ids

| id | name | use |
|---|---|---|
| 0 | paint | body colour (per-instance paint), clear-coated metallic |
| 1 | paint2 | second livery colour (Patrol dark panels; else a darker shade of paint) |
| 2 | trim | unpainted textured black plastic (rockers, lips, diffusers, cladding) |
| 3 | gloss_black | piano-black trim (window frames, pillars, bezels) |
| 4 | chrome | bright metal (exhaust tips, accents) |
| 5 | glass | tinted automotive glass (glass mesh only) |
| 6 | headlamp | headlamp emitter / LED signature, emissive when lamps are on |
| 7 | lamp_housing | reflector chrome inside lamp units |
| 8 | lens | clear lamp lens (glass mesh only) |
| 9 | taillamp | tail / brake lamp red, emissive with lamps or braking |
| 10 | indicator | amber turn signal, emissive when blinking |
| 11 | reverse | white reversing lamp, emissive in reverse |
| 12 | rubber | tyre rubber |
| 13 | interior | dark cabin plastics (dash, door cards, tub) |
| 14 | underbody | underbody, arch liners, tubs: near-black matte |
| 15 | grille | grille mesh: dark, suits a procedural honeycomb in the shader |
| 16 | plate | licence plate blank (light, matte) |
| 17 | rim | alloy wheel metal |
| 18 | brake_disc | brake disc steel |
| 19 | caliper | brake caliper (painted) |
| 20 | beacon_red | Patrol light bar red, emissive when lit |
| 21 | beacon_blue | Patrol light bar blue, emissive when lit |
| 22 | gap | panel shut-line (near-black, no reflection) |
| 23 | mirror | mirror glass (bright, sharp reflection) |
| 24 | beacon_base | light bar housing |
| 25 | tail_lens | red tail lamp lens (glass mesh only) |
| 26 | interior_light | lighter cabin fabric (seats) |

## Budgets

LOD0 ≤ 16k triangles and LOD1 ≤ 4.5k per car (body + glass, wheels excluded); ≤ 260 KB per car file
and ≤ 60 KB for `wheel.glb`. The test enforces all four.

## Round three

- Sprint and GT bodies sit below their gameplay roof (`VISUAL_ROOF` in `designs.py`: 1.335 m and 1.265 m,
  height/length .314 and .288) with a longer bonnet and more screen rake; collision, wheelbase and wheel
  radius are unchanged. Rims are 70 % of the tyre diameter.
- Every body has dark lamp surrounds (`lamp_surround`) so a red tail lamp reads on red paint, and the
  grille and intake get a raised lip and slats (`grille_relief`).
- `pickup.glb`: single cab, short bed, 4.78 m, on the Wagon chassis (`CHASSIS`). Style 27 `pad` is the
  tailgate bike pad, drawn only on instances with the trim bit.
- `bike.glb` (`tools/cars/bike.py`, run after `build_cars.py --export`, then `postprocess.mjs`): a road and a
  hardtail mountain bike, each at most 1.2k triangles with both wheels and the crank. Not a gameplay kind;
  `manifest.bike` carries the seat, hand, bottom-bracket and wheel anchors for riders.
