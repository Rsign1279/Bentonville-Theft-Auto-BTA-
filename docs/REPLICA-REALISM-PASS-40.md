# Replica realism pass 40

DRAFT. Gate 1 not met (11/12 standard, 6/7 repeats).

Base: Pass 37 (71bc8a7), not Pass 38 (58bce3c) or Pass 39 (ae984e8). Neither Pass 38's roof-normal flattening nor Pass 39's hotel glazing shader is carried over. Main stays 76286da.

## Change (one visual change)

The Square hotel w967676430 had been rebuilt by the baked architecture pass as a single orange wall with sparse horizontal glazing strips. On Main the same building is the archived survey facade: four vertical bays in varied brick and tan tones with a full grid of dark square windows.

In public/replica/v1/architecture/0_-1.glb (near LOD):
- removed the 8,163 baked hotel wall triangles (wall materials only; roof, coping and rooftop equipment kept) inside the hotel footprint x 633-681, z -913 to -834, above y 41;
- added the 64 hotel facade faces of source node 20 (Buildings 111, "Facade and footing") back to sourceCuts["20"] (556 -> 620 ordinals), so the archived Main facade is drawn instead of retired. Those 64 faces are byte-identical in tiles/0_-1.glb between Main and Pass 37.

Net triangles go down, no new draws. architecture/0_-1.far.glb, tiles, shaders, src/ and parked-actors.json are unchanged. The architecture index.json entry for 0_-1 near was updated (bytes and sha256).

Visual check: /workspace/bta-pass8-work/p40-preview/final-cmp-hotel.png (Main vs Pass 37 vs Pass 40 crop). Pass 40 matches Main's four bays and window grid.

## Capture

38/38 captures clear, rainSegments 0. The first standard street-eighth pair landed at about 29 s with no pedestrians on the left, so street-eighth was recaptured on both builds: weather clock 23.30 s (Main) and 24.12 s (Pass 40), two pedestrians in frame on the left half.

## Blind scores (2 reviewers, effort medium, maps sha256 4/4 OK, blind images 76/76 hash-matched)

- 12 standard: 61.29 -> 63.00 (+1.71), 11/12 >= Main. Below: aerial-eighth 57.5 -> 57.0.
- 7 repeats: 64.64 -> 65.57 (+0.93), 6/7 >= Main. Below: staged eighth 62.0 -> 61.5.
- aerial-square 60.5 -> 61.5, street-square 63.0 -> 64.0.

## Auto Low triangles and draws (3 bench runs with sidewalk walk)

- stationary 69,961 / 86 draws
- keyboard walk 71,616 / 71,714 / 71,616, 86 draws
- drive 55,245 / 55,043 / 55,083; draws 49 / 52 / 49

## Checks

- tsc --noEmit passes (build index-D2A_dLtP, same JS bundle name as Pass 37 since only a GLB changed)
- unit tests 1335 pass, 1 skipped, 0 fail
- package verifier PASS; baked-artwork verifier 6/6 PASS
- public/replica == dist/replica (1197 files); parked-actors.json unchanged; no scratch scripts tracked

## Not run

Perf qualification, Main-vs-Main control, theft suite and full verifier sweep were skipped because Gate 1 missed.
