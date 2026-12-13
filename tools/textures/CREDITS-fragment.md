<!-- Rows for CREDITS.md (round seven, package C: KTX2 textures). The main session merges this fragment. -->

On High and Ultra, four Medium+ file textures load as KTX2 (Basis Universal) copies that the GPU keeps
block-compressed: the 1k character atlas and the character normal map in `public/characters/`, and the
canopy and roadside foliage atlases in `public/textures/foliage/`. Each copy is encoded from the CC0 file
next to it and stays CC0-1.0. The 2k character atlas did not meet the quality and size rules and stays WebP.
They are transcoded in the browser by the Basis Universal transcoder that ships with Three.js
(`public/basis/basis_transcoder.js` and `.wasm`, copied from `three/examples/jsm/libs/basis`), Apache-2.0
by Binomial LLC, with its Zstandard decoder under BSD-3-Clause. [Licence](public/basis/LICENSE.txt) ·
[Zstandard licence](public/basis/LICENSE-zstd.txt)

The copies are encoded offline by `basisu` from the same project (Basis Universal v1.60, tag `v1_60`, commit
323239a6a5ffa57d6570cfc403be99156e33a8b0, Apache-2.0), built from source by
`tools/textures/build-basisu.sh`. It is a build tool only: it is not in `package.json`, `src/` or the built
game. `node tools/textures/encode-ktx2.mjs` re-encodes; sizes, PSNR and commands are in
`tools/textures/ktx2-report.json`.
