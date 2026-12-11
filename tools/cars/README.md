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
   Delete `out/kinds.json` before a full re-export; a partial `--kinds` run merges into it.
3. `node tools/cars/postprocess.mjs` prunes, reorders, quantizes (KHR_mesh_quantization) and
   meshopt-compresses (EXT_meshopt_compression) into `public/vehicles/`, and writes `manifest.json`.
4. `node --test tools/vehicle-models.test.mjs` checks files, byte caps, triangle caps, bounding boxes
   against the chassis, wheel centres and arch clearance at full steer and ±3 cm travel, the
   COLOR_0 contract and the door region, and the licence files.

Review renders (Cycles, CPU):

    python tools/cars/build_cars.py --kinds GT --render v1 --views front,side,rear [--samples 40] [--size 1000x560]
    python tools/cars/lineup.py /path/lineup.png

Images go to `/mnt/project-files/bta-redesign/round2/cars/` unless `CAR_OUT` is set.
Extra views: `top`, `frontlow`, `nose`, `tail`, `topq`. `--debug` paints back faces red.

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
- `export.py`: AO bake (hemisphere rays against body, wheels and ground) and the glTF writer.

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
