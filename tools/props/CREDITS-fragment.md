<!-- Merge into CREDITS.md (round seven, package D: street props). -->
| Asset / tool | Author / source | Licence |
|---|---|---|
| public/props/props.glb (bench, picnic table, bike rack, bollard, planter, light pole, two boulders, litter bin, mailbox, hydrant, bus shelter, trail sign frame, wayfinding sign post; LOD0 and LOD1 each) | Original generic designs written for this repository as Sculta scripts in tools/props/src/*.sc and packed by tools/props/build.mjs (@gltf-transform weld, quantize, meshopt); no third-party models, textures, logos or brand shapes | CC0 1.0 (public/props/LICENSES.md) |
| Sculta 0.4.6 (npm `sculta-3d`), headless polyhedral modeller | Used offline as a build tool only, run by `npx -y sculta-3d@0.4.6` from tools/props/build.mjs; not a dependency in package.json, not imported by src/, not shipped in the game build. Its output (our models) is not covered by its licence | GPL-3.0-or-later (tool only) |
