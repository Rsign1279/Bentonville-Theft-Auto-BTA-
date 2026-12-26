# Replica realism pass 42

DRAFT. Gate 1 not met (9/12 standard, 7/7 repeats).

Base: Pass 40 (6fa817a). Main stays 76286da. Build index-BkPHI1mL (game chunk game-e-QNDmyl, same as Pass 41 since the shader change is identical).

## Change

Only src/world/replicaPublicRealm.ts: the Pass 41 Eighth St plaza paver joint / sandstone relief sharpening (plaza paving east of x 1200 and north of z -200 gets slightly wider and darker mortar joints, a touch warmer stone tone and stronger bevel relief). No geometry change, no new draws.

Not carried over: the Pass 41 parcels/1_0.glb lawn triangle removal. public/replica is byte-identical to Pass 40 (all GLBs, parcels, architecture, index files), and dist/replica matches public/replica (1197 files).

Visual check: gallery/realism-pass-42/final-cmp-eighth.png. The staged Eighth plaza paver joints on Pass 42 are visibly crisper than Pass 40 and match Pass 41 (pixel mean diff vs Pass 41 staged after 0.10).

## Capture

38/38 captures clear, rainSegments 0. Standard street-eighth: Main capture 31.10 s (weather clock 28.60 s), Pass 42 28.10 s (weather clock 25.85 s); both frames show the two left-side pedestrians (verified by crop).

Note: the Main standard street-museum frame came out hazier / less blue in the sky than the Pass 40 and Pass 41 Main captures (sky RGB about 106/130/135 vs 116/150/177), although weather is recorded clear with rain 0.

## Blind scores (2 reviewers, effort medium, maps sha256 4/4 OK, blind images 76/76 hash-matched)

- 12 standard: 53.67 -> 54.17 (+0.50), 9/12 >= Main. Below: aerial-neighborhood 51.5 -> 50.5, street-crystal 55.0 -> 54.5, street-neighborhood 60.5 -> 58.5.
- 7 repeats: 56.64 -> 57.07 (+0.43), 7/7 >= Main. Staged eighth 56.0 -> 56.0.
- street-eighth 57.0 -> 57.5; aerial-eighth 49.0 -> 50.5; aerial-square 53.0 -> 53.0.

The three cameras below Main were not touched by this change (the shader only affects the Eighth plaza paving), so the dips look like capture/reviewer variance.

## Auto Low triangles and draws (3 bench runs with sidewalk walk, 70 m drive route)

- stationary 69,961 / 86 draws
- keyboard walk 71,533 / 71,616 / 71,748, 86 draws (0 runs over 73k)
- drive 55,252 / 55,277 / 55,233; draws 49 / 49 / 49

## Checks

- tsc --noEmit passes
- unit tests 1335 pass, 1 skipped, 0 fail
- package verifier PASS; baked-artwork verifier 6/6 PASS
- public/replica == dist/replica (1197 files); parked-actors.json unchanged; no scratch scripts tracked

## Not run

Perf qualification, Main-vs-Main control, theft suite and full verifier sweep were skipped because Gate 1 missed.
