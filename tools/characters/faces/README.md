# Face bake (round six)

All twelve bodies share one head texture, the brow and lash cards vanish once they are minified, and every
iris was the same brown. This bake paints face shading into the shared head island of the shipped atlases and
makes the iris tintable, using only the shipped CC0 files in `public/characters/` (no new bytes, requests,
draws or materials). It reads the pristine files from the base commit in `base.json`, so a rerun gives the same
bytes instead of stacking.

```
node tools/characters/faces/extract.mjs                               # meshes + pristine atlases -> out/
/root/bvenv/bin/python tools/characters/faces/bake_faces.py --samples 8 # Cycles masks -> out/masks.* (~6 min)
node tools/characters/faces/composite.mjs [--dry]                     # paint, encode, gates, write files
/root/bvenv/bin/python tools/characters/faces/preview.py [outDir]       # before / after portrait sheets
node --test tools/character-faces.test.mjs
```

`out/` is git-ignored. Blender's glTF importer cannot read meshopt GLBs, so `extract.mjs` decodes them in Node
(rest pose from the manifest joints and each body's inverse binds) and the Python steps build meshes with
`from_pydata`.

## What is baked

`bake_faces.py`, for each LOD0 body (rest pose), into 2k atlas space, then averaged per texel over the bodies
(head island coverage IoU >= 0.97 is asserted; iris UVs within 3 texels):

- AO at 0.05 m and 0.25 m on the head island, occluded by skin and eyes only (hair, brows, lashes and clothes
  differ per body and are cut-outs);
- brow and lash card coverage projected onto the skin (selected-to-active, rays from 8 mm out);
- per-texel position (relative to the eyeball midpoint), signed distance from the eyeball surface, and for the
  sclera the direction from the eyeball centre (up, angle from the iris axis).

`composite.mjs` (strengths in `params.mjs`) multiplies the linear colour:

- warm-tinted AO (0.55; 0.25 m term at 0.6 weight: sockets, under the chin);
- brows: the projected coverage blurred and normalised, 45 % darker at the core;
- lash line along the lid margin (upper 55 %, lower 18 %, faded at the corners, denser where the lash cards
  project); the skin inside the eyeball sphere (never seen; the source paints an eye there) gets a smooth fill
  from the lid, so the eye reads dark in the mipmaps;
- lips: the source's pinker texels near the mouth, slightly deeper and redder; a seam along the mouth slit;
- sclera: lid shadow, darker toward the corners, limbal ring just outside the iris; the back of the eyeball is
  left as it was;
- iris: neutral grey (mean linear 0.5 over the ring, the old luminance detail kept) with alpha 255, so the
  material tints it with `tints[5]` (`albedo = tex * 2 * tint`); the pupil keeps its colour at alpha 128.
  The old baked brown (`#452c17`, measured over the iris ring) is `defaultEyeColor` in `src/characters/appearance.ts`.

Edits spread into the 4-texel gutter and the mouth slit so filtering never mixes edited with unedited texels.
Skin alpha stays 255; alpha outside the iris rects is unchanged (digest gate).

## Encoding and gates

2k: q92, effort 6, lossless alpha, from the decoded pristine 2k plus the edits. 1k: the pristine 1k plus the
2k edit (the difference) downsampled, q88. Both with plain chroma subsampling: with sharp YUV
(`smartSubsample`, the character bake's setting) the edited atlas came out about 2 KB over the 2k ceiling and
150 B over the 1k one; plain subsampling fits with room for about 1 dB less PSNR against the source.

Gates (`params.mjs`, checked by `composite.mjs` before writing and by `tools/character-faces.test.mjs`):
`atlas-2k.webp <= 716,542 B`, `atlas-1k.webp <= 217,724 B`, alpha digest outside the iris rects unchanged,
PSNR outside the edited rects >= 42 dB (2k) / 40 dB (1k). The manifest's two atlas byte fields are rewritten
(same digit count) and `LICENSES.md` gains one line; every other character file is untouched. Rects, digests
and results go to `edits.json` (committed). Note that the manifest's `material.albedo` text still says to use
white for the fixed region: that string is part of the byte-identical manifest; the runtime contract now is
`tints[5]` = iris colour.

## Previews

`preview.py` renders with Cycles and a material that mirrors `src/characters/material.ts`'s albedo (region
tints per vertex, hair alpha cut at 0.5), a warm key sun plus sky fill, and three's ACESFilmic applied in
numpy. Gameplay-scale shots (head ~32 px) sample the atlas at its 256-texel mip (linear box average, as the GPU
builds them), where the cut-out brow and lash cards have mostly faded. No browser render was made.
