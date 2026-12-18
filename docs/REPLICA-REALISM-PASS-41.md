# Replica realism pass 41

DRAFT. Gate 1 not met (9/12 standard, 6/7 repeats).

Base: Pass 40 (6fa817a). The Pass 40 hotel restore (w967676430) is untouched: public/replica/v1/architecture is byte-identical to Pass 40. Main stays 76286da. Build index-BkPHI1mL.

## Change (Eighth St only)

Diagnosis from the Pass 40 captures: in aerial-eighth the Pass 40 foreground yard (lower left, in front of the houses) is a flat, saturated bright-green lawn overlay, while Main shows a mottled, patchy lawn with worn areas. In the Eighth St plaza (street-eighth and staged eighth) the paver joints read softer than on Main.

1. public/replica/v1/parcels/1_0.glb (near): removed 4,075 flat-green parcel triangles inside x 1278-1408, z 2-115, so the terrain lawn underneath shows through. 89,808 -> 85,733 triangles. 367 non-green triangles in that box (paths, beds, edges) were kept. parcels/index.json hash updated. parcels/1_0.far.glb unchanged.
2. src/world/replicaPublicRealm.ts: for plaza paving east of x 1200 and north of z -200 only (the Eighth St plaza), slightly wider and darker mortar joints, a touch warmer stone tone and stronger bevel relief. No geometry change, no new draws.

Visual check: gallery/realism-pass-41/final-cmp-eighth.png (Main vs Pass 40 vs Pass 41). The foreground yard now shows Main-like mottling, but the reviewers read the exposed patches as bare lawn (notes: "bare patches", "bare lawns").

## Capture

38/38 captures clear, rainSegments 0. The first Main standard street-eighth frame had only one pedestrian on the left (weather clock 25.85 s), so Main street-eighth was recaptured: weather clock 26.83 s Main and 24.63 s Pass 41, both with two pedestrians on the left half.

## Blind scores (2 reviewers, effort medium, maps sha256 4/4 OK, blind images 76/76 hash-matched)

- 12 standard: 55.54 -> 56.38 (+0.83), 9/12 >= Main. Below: aerial-eighth 53.5 -> 48.0, aerial-square 57.0 -> 53.5, street-neighborhood 62.0 -> 61.0.
- 7 repeats: 58.71 -> 59.21 (+0.50), 6/7 >= Main. Below: staged eighth 57.0 -> 56.5.
- street-eighth 57.5 -> 59.5.

Reviewer sessions scored lower in absolute terms than the Pass 40 sessions, so compare within this pass only.

## Auto Low triangles and draws (3 bench runs with sidewalk walk, 70 m drive route)

- stationary 69,961 / 86 draws
- keyboard walk 71,520 / 72,553 / 71,520, 86 draws (0 runs over 73k)
- drive 55,278 / 55,235 / 55,090; draws 49 / 49 / 49

The first bench attempt left out REPLICA_BENCH_METRES=70, so the drive sample was taken partway along the route (24-42 m, draws 51-54 on both builds, Main included). Those runs were discarded and rerun with the 70 m route.

## Checks

- tsc --noEmit passes
- unit tests 1335 pass, 1 skipped, 0 fail
- package verifier PASS; baked-artwork verifier 6/6 PASS
- public/replica == dist/replica (1197 files); parked-actors.json unchanged; no scratch scripts tracked

## Not run

Perf qualification, Main-vs-Main control, theft suite and full verifier sweep were skipped because Gate 1 missed.
