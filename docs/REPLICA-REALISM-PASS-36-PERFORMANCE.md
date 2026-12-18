# Pass 36 Auto Low performance and verification

Method: local preview (`vite preview` of `dist`; Main on :4680, Pass 36 on :4736), fresh browsers, `taskset -c 0-4`, SwiftShader, `tools/bench-replica.mjs` (70 m route, 48 frames, sidewalk route), both launch orders (`mf` = Main first, `cf` = candidate first), pairs with an invalid sidewalk route are discarded and re-run until 20 valid pairs per order. Control = 8 Main-vs-Main pairs per order (the "cand" column in the control is Main). Box load average during the runs was ~8-15 (loaded, other work shared the box), so absolute milliseconds are noisy. Raw tables: `docs/evidence/pass36/perf/`. "Stationary" is the `walk` pose in `results.json`; "keyboard walk" is the keyboard route.

## Triangles and draws (candidate)

- Stationary: 69,961 (<= 70k) in 40/40, draws 86.
- Keyboard walk: 71,417-75,544 (mf), 71,520-72,907 (cf). **1/40 above 73k** (75,544, which also drew 85), so the "0/40 > 73k" target is **missed** by one run; 39/40 are <= 72,907.
- Drive: 54,792-55,278 (<= 55.3k), draws 49.

## Final, 20 valid pairs per order (mean / p95 / longest frame, ms, Main -> Pass 36)

| Order | Scenario | Mean | p95 | Longest |
| --- | --- | --- | --- | --- |
| mf | stationary | 48.6 -> 47.1 | 140.0 -> 135.8 | 229.2 -> 226.7 |
| mf | keyboard walk | 63.5 -> 57.9 | 175.0 -> 174.2 | 350.0 -> 330.0 |
| mf | drive | 45.8 -> 47.3 (worse) | 133.3 -> 124.2 | 210.8 -> 205.0 |
| cf | stationary | 42.8 -> 42.4 | 117.5 -> 137.5 (worse) | 206.7 -> 225.0 (worse) |
| cf | keyboard walk | 51.7 -> 49.5 | 135.0 -> 132.5 | 313.3 -> 292.5 |
| cf | drive | 38.1 -> 38.1 | 103.4 -> 100.8 | 171.7 -> 167.5 |

Cells where mean, p95 and longest all stay <= Main: 4 of 6 (mf stationary, mf walk, cf walk, cf drive). Misses: mf drive mean (+1.5 ms), cf stationary p95 and longest.

## Control (Main vs Main, 8 pairs/order)

mf: stationary 43.4 vs 41.8, walk 50.5 vs 49.4, drive 38.4 vs 38.9. cf: stationary 46.1 vs 41.5, walk 49.9 vs 52.3, drive 38.4 vs 37.5 (p95 and longest also move both ways, up to +20 ms). Identical builds miss in about the same cells, so the misses above are within noise on this loaded box; this is parity, not a measured speed-up or slowdown. Full control table: `docs/evidence/pass36/perf/p36-perf-ctrl-table.txt`.

## Tests and verifiers

- `tsc --noEmit` and server typecheck: exit 0. `VERCEL=1 npm run build`: ok (`index-DwssTDba`); `public/replica` == `dist/replica` (1197 files).
- Unit (`node --test tools/*.test.mjs`): 1336 tests, 1335 pass, 1 skipped, 0 fail. `test:online`: 156/156.
- Vehicle theft (carjack, break-in, aircraft, online): **3/3 consecutive runs, 35/35 each** (box load ~10-11).
- Sweep (`verify36.sh`): package, parity-a, parity-s, theft, baked-artwork, spawn (spawn camera clearance: 57 checks passed), detour-opening, detour-solo, default, interiors, parked-input, water, street-input, realism-play, replica-online, lobby-ui, ambient, coop all exit 0.
- **parity-b failed in the sweep** ("stolen car drives", speed 0 under ~280 ms frames), a load-sensitive check. Isolated candidate reruns: 1 clean pass (48 checks), 2 failures with the identical assertion, and 1 whose saved log is ambiguous (`parity-b-rerun.log` contains "48 checks passed" followed by a trailing assertion trace; its recorded exit code was 0, which I could not reconcile). Main control: 4 runs, 3 passes and 1 failure with the same assertion. The candidate failed more often in this small sample; I could not show it is purely environmental and did not investigate the car-speed check further. Logs: `docs/evidence/pass36/verifier-logs/parity-b-*.log`.
