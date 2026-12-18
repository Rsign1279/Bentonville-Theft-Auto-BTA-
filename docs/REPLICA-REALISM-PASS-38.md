# Replica realism pass 38

Branch `replica-realism-pass-38` (from Pass 37 `71bc8a7`). Colour/normal-only changes: no geometry, index or draw changes.

## Changes
- **Aerial flat-roof banding, root cause:** about 20% of the vertices on `Gravel and weathered rubber membrane` / `Seamed metal roof sheets` primitives carried smoothed, tilted normals (y 0.6-0.95) which interpolated across the large roof triangles as diagonal facets. `tools/p38-street-arch.mjs` snaps those normals to +Y (148,743 vertices) and fully flattens roof luminance. Run once on the pristine Pass 36 `architecture` tiles (`git checkout 8839937 -- public/replica/v1/architecture` first).
- **Window recesses:** the Pass 37 per-pane sky gradient was too bright and merged windows into blue bands at aerial distance; the sky tint is cut to ~1/3 with a darker interior, restoring individual dark recesses on the orange brick office facade.
- **Paint:** the ground paint shader is brighter/higher contrast (`replicaGroundMaterials.ts`) so existing crossing and stall markings read better. No new crosswalk or stop-bar geometry was added.
- **Not done:** plaza paver joint sharpening (the paver path was not traced; the capture renderer uses the lite shader path), new crosswalks/stop bars.

## Blind review (two reviewers, hash-verified private maps; SHA-256 in `evidence/pass38/blind-map-sha256.txt`)
- Standard cameras: Main 61.04 -> Pass 38 61.62; 7/12 >= Main. Below: aerial-square (59.5 -> 57.0), aerial-eighth, aerial-neighborhood, aerial-xna, street-eighth.
- Fixed-resident repeats: 65.00 -> 66.14; 7/7 >= Main.
- Gate 1 (12/12 + 7/7) **not met**. Overall realism remains ~62-66/100, well under 70-80. Per-view table: `gallery/realism-pass-38/README.md`.

## Verification
- Weather: 38/38 clear, rainSegments 0 (`evidence/pass38/capture/weather-per-capture.tsv`).
- `public/replica` == `dist/replica` (sha256 in evidence); bundle `index-Cw_Jxaif`.
- tsc and server typecheck exit 0; unit 1336 tests / 1335 pass / 0 fail / 1 skipped.
- First verifier sweep: 19/20; `parity-b` failed under load (also fails on Main in earlier passes). Theft run 2 of 3 failed once (34 checks, XNA apron plane assertion) under load. Isolated reruns: vehicle theft **3/3 consecutive 35/35**; `parity-b` still fails on rerun (it also fails on Main in earlier passes; not re-measured against Main this pass). Final sweep therefore 19/20.

## Follow-up verification (orchestrator)
- parity-b isolated comparison: Pass 38 failed 2/2 and Main (76286da, :4680) failed 2/2, all on the same stolen car drives (speed 0.0, odometer 1.0) assertion, so this is a shared failure, not a Pass 38 regression (evidence/pass38/verify/parity-b-candidate-vs-main.txt).
- Re-run: tsc --noEmit exit 0, npm run server:typecheck exit 0, unit 1336 tests / 1335 pass / 1 skipped / 0 fail.
- Perf top-up brought candidate-first to 20 valid pairs and the candidate-first control to 8 valid pairs; see the performance doc. 1/6 cells at or below Main on mean, p95 and longest.
- Correction: standard cameras at or above Main are 7/12, not 8/12 (below: aerial-square, aerial-eighth, aerial-neighborhood, aerial-xna, street-eighth).
