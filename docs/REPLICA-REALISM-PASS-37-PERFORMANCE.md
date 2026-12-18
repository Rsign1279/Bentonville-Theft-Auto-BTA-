# Pass 37 Auto Low performance and verification

Method: local preview (`vite preview` of `dist`; Main on :4680, Pass 37 on :4737), fresh browsers, `taskset -c 0-4`, SwiftShader, `tools/bench-replica.mjs` (70 m route, 48 frames, sidewalk route), both launch orders (`mf` = Main first, `cf` = candidate first). 20 valid pairs per order (all 40 pairs were valid on the first try). Control = 8 Main-vs-Main pairs per order. Box load average during the runs: about 10 (1-minute mean 10.1 over the 56 runs, max about 11), so absolute milliseconds are noisy. Raw tables: `docs/evidence/pass37/perf/`. "Stationary" is the `walk` pose in `results.json`; "keyboard walk" is the keyboard route.

## Triangles and draws (candidate)

- Stationary: 69,961 (<= 70k) in 40/40, draws 86.
- Keyboard walk: 71,520-72,897 (mf), 71,417-72,907 (cf). **0/40 above 73k** (the Pass 36 outlier of 75,544 did not recur), draws 86.
- Drive: 54,792-55,278 (<= 55.3k); draws 49 in 39/40, **51 in one mf run** (the known z-overshoot quirk that Main shows too), so "49 strictly" is missed by that one run.
- Main for reference (control runs): stationary 91,047, walk 80,208-81,377, drive 58,567-58,883.

## Final, 20 valid pairs per order (Main -> Pass 37, ms)

| Order | Scenario | Mean | p95 | Longest |
| --- | --- | --- | --- | --- |
| mf | stationary | 44.7 -> 43.9 | 131.7 -> 144.2 (worse) | 238.3 -> 232.5 |
| mf | keyboard walk | 54.9 -> 53.2 | 157.5 -> 147.5 | 346.7 -> 335.8 |
| mf | drive | 41.3 -> 40.4 | 112.5 -> 104.2 | 180.0 -> 184.2 (worse) |
| cf | stationary | 46.4 -> 43.9 | 158.3 -> 120.0 | 287.5 -> 214.2 |
| cf | keyboard walk | 52.7 -> 53.1 (worse) | 161.7 -> 162.5 (worse) | 285.0 -> 328.3 (worse) |
| cf | drive | 41.0 -> 40.2 | 110.0 -> 107.5 | 171.7 -> 170.0 |

Cells where mean, p95 and longest all stay <= Main: **3 of 6** (mf walk, cf stationary, cf drive). Gates 2/3 (mean+p95 and longest in all cells) are **not met**.

## Control (Main vs Main, 8 pairs/order; second value is the second Main instance)

mf: stationary mean 47.5/47.3, p95 135.4/154.2, longest 281.2/195.8; walk 56.6/51.1, 164.6/139.6, 327.1/266.6; drive 40.1/41.6, 108.3/110.4, 160.4/181.3. cf: stationary 50.1/48.0, 135.4/162.5, 283.3/247.9; walk 53.3/54.0, 145.9/152.1, 312.5/345.8; drive 40.7/41.0, 116.7/116.6, 187.5/179.2. Identical builds miss in several cells (p95 up to +27 ms, longest up to +33 ms), so the misses above are within noise on this loaded box. This is parity, not a measured speed-up or slowdown. Full tables: `docs/evidence/pass37/perf/`.

## Tests and verifiers

- `tsc --noEmit` and server typecheck: exit 0. `VERCEL=1 npm run build`: ok (`index-D2A_dLtP`); `public/replica` == `dist/replica` (1197 files).
- Unit (`node --test tools/*.test.mjs`): 1336 tests, 1335 pass, 1 skipped, 0 fail. `test:online`: 156/156.
- Vehicle theft (carjack, break-in, aircraft, online): **3/3 consecutive runs, 35/35 each**.
- Sweep (`verify37.sh`): package, parity-a, parity-s, theft, baked-artwork, spawn (57 checks passed, spawn camera clearance), detour-opening, detour-solo, default, interiors, parked-input, water, street-input, realism-play, replica-online, lobby-ui, ambient, coop all exit 0.
- **parity-b failed in the sweep** ("stolen car drives", speed 0), the same load-sensitive check that fails on Main. Extra isolated runs (`docs/evidence/pass37/verifier-logs/parity-b-runs`, interleaved): candidate 2 passes (48 checks) and 1 failure; Main 1 pass, 1 failure with the identical assertion, and 1 run cut off by a harness time limit (no result). Candidate in total: 2 of 4 runs passed (sweep included); Main: 1 of 2 completed runs passed. Small sample; not shown to be purely environmental, but Main fails the same assertion.
