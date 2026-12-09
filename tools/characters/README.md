# Character bake

`node tools/characters/bake.mjs` (also `npm run bake:characters`) turns the CC0 output files of
CharacterCreator into the street characters in `public/characters/`. It runs in Node with
`@gltf-transform/*`, `meshoptimizer` and `sharp` (about 25 s) and is deterministic: the same sources give the
same bytes. The baked files are committed; the game never runs the bake.

- Sources: `CC_OUTPUT_DIR` (default `/home/claude/research/CharacterCreator/output`). Only its output data is
  read (GLB, JSON). Its code is GPL-3.0-or-later and none of it is copied here.
- Output folder: `CHARACTERS_OUT` (default `public/characters/`).
- Variants: `variants.json` (slider recipe, outfit, hair, roles, default tints). Adults only; the bake
  refuses `age < 0`.
- Licences: the bake writes `public/characters/LICENSES.md` from `clothing.json` / `hair.json` and fails if a
  used asset has no CC0 row. `CREDITS-fragment.md` is the CREDITS.md text for the main session to merge.

## Steps (per variant)

1. Read and dequantise the body, garments and hair (`lib/source.mjs`).
2. Morphs from the recipe (`lib/morph.mjs`): bipolar sliders to target pairs, `height_tall` x 0.45,
   correctives `corr_A__B = infl(A) * infl(B)`, applied to POSITION and NORMAL.
3. Joints from `base_body.joints.json` plus the morph offsets, made parent-local; rest rotations kept; one
   inverse bind matrix per variant (`lib/assemble.mjs`, `lib/write.mjs`). The whole body is shifted so the
   lowest rest vertex (shoe sole) is at y = 0.
4. Hidden surfaces (`lib/occlude.mjs`): body triangles in the outfit's `hidesBodyZones`; inner layers that an
   outer garment covers from every street view (rays along the normal, tilted up and down); skin enclosed by
   a skirt, dress or shorts above the hem. Less hidden geometry means more triangles for what is seen and
   nothing left to poke through the cloth.
5. No teeth, tongue, cornea or mouth interior; eyelashes only on LOD0.
6. 53 joints pruned to 23 (fingers into the hands), 4 influences renormalised. Skirt and coat hems below the
   hip are rebound to the thighs and calves (narrow centre band that stretches); long hair below the skull is
   blended to the neck and upper spine so a nod does not lift it off the shoulders.
7. One shared 2048 atlas (`lib/atlas.mjs`): skyline packer, 4 px gutters, dilation and push-pull fill. Texels
   no triangle uses are refilled from used neighbours. Skin head island at higher density. Per-vertex
   `_REGION` byte: skin 0, top 1, bottom 2, shoes 3, hair 4, fixed 5, outer 6.
8. Merge into one primitive and simplify with meshoptimizer (`lib/simplify.mjs`): face x3 and hands x2
   importance, hair simplified separately (20 % of the budget), the garments' own open borders (hems, cuffs,
   collars, coat fronts) and the eyelid / lip rims locked. LOD0 <= 7,500 tris, LOD1 <= 2,400. LOD1 also pushes
   covered inner layers 12 mm further in, recesses the eyeballs 4 mm and paints the scalp under the hair with
   a solid hair-coloured patch (hair cap).
9. No morph targets; meshopt reorder, KHR_mesh_quantization, EXT_meshopt_compression.
10. Clips (`lib/clips.mjs`): idle, idle_look, idle_fidget (15 fps), walk, run, walk_back, strafes, jump, fall,
    land (30 fps); loops phase-aligned so the left foot touches down at t = 0.
11. `manifest.json`: rig, files, material conventions, clips (duration, speed, stride, contacts), variants
    (roles, height, hipHeight, legLength, eyeHeight, groundOffset, tris per LOD, joints, per-body gait,
    footDrop, sources) and the licence table.

## Runtime contract (short)

- Units metres, +Y up, characters face +Z. Clips are in place; Root translation is world-axis bob/sway.
- Rebind per variant: bone rotations from the GLB nodes (shared), bone positions from
  `variants[i].joints`, bone inverses from that variant's skin in the GLB (they include the quantisation
  transform, so never rebuild them).
- Material: `manifest.material` (region tints, hair alpha cutout 0.5, double-sided, roughness per region).

## Review

`node tools/characters/review/render.mjs [outDir]` serves the repo on port 4502, renders every variant with
headless Chromium (`CHROME` env overrides the binary) and writes contact sheets: front / side / back of LOD0
and LOD1 in idle and walk, a face close-up, a clip sheet (run, walk_back, strafe, jump crouch and air,
fidget) and `lineup-lod0.png`. `ONLY=id1,id2` limits the variants. The page (`review/index.html`) also takes
`?nonormal` and region tint overrides such as `?top=ff0000` for debugging.

`node --test tools/character-assets.test.mjs` checks the baked files: 23 joints by name, tri caps, no
targets, required extensions, bind consistency, clips, sizes, outfit coverage and licences.
