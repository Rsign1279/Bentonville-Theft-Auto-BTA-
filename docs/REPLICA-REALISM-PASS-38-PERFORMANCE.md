# Pass 38 Auto Low performance (local preview, fresh browsers, CPU 0-4)

Measured on a loaded box (average load1 ~11.8 during the final runs; Main on :4680, Pass 38 on :4738). `mf` = Main launched first, `cf` = candidate first. Reported strictly as measured.

```
fin mf valid pairs=20
  stationary     average main 46.2 cand 45.3 (<=) | p95 main 137.5 cand 140.0 (>) | max main 262.5 cand 218.3 (<=) | cand tris 69961-69961 draws [86]
  keyboard walk  average main 56.6 cand 54.0 (<=) | p95 main 180.8 cand 158.3 (<=) | max main 365.0 cand 351.7 (<=) | cand tris 71417-72655 draws [86]
  drive          average main 41.2 cand 41.2 (>) | p95 main 109.2 cand 113.3 (>) | max main 172.5 cand 175.8 (>) | cand tris 54792-55278 draws [49]
  kbd walk >73k: 0 / 20
fin cf valid pairs=18
  stationary     average main 47.0 cand 46.8 (<=) | p95 main 158.3 cand 141.6 (<=) | max main 282.4 cand 277.8 (<=) | cand tris 69961-69961 draws [86]
  keyboard walk  average main 58.1 cand 55.8 (<=) | p95 main 177.8 cand 179.6 (>) | max main 380.5 cand 350.0 (<=) | cand tris 71520-72897 draws [86]
  drive          average main 42.6 cand 42.7 (>) | p95 main 116.7 cand 119.4 (>) | max main 189.8 cand 187.0 (<=) | cand tris 55081-55278 draws [49]
  kbd walk >73k: 0 / 18
```

Counts: 20 valid pairs for `mf`, only **18** valid for `cf` (sidewalk-invalid runs under load; not topped up).

## Main-vs-Main control
```
ctrl mf valid pairs=8
  stationary     average main 46.7 cand 49.2 (>) | p95 main 125.0 cand 160.4 (>) | max main 254.1 cand 289.6 (>) | cand tris 91047-91047 draws [86]
  keyboard walk  average main 59.0 cand 61.8 (>) | p95 main 187.5 cand 175.0 (<=) | max main 358.3 cand 360.4 (>) | cand tris 80325-82027 draws [86]
  drive          average main 46.4 cand 48.5 (>) | p95 main 135.4 cand 143.8 (>) | max main 252.1 cand 208.3 (<=) | cand tris 58399-58883 draws [49]
  kbd walk >73k: 8 / 8
ctrl cf valid pairs=1
  stationary     average main 56.9 cand 44.4 (<=) | p95 main 199.9 cand 199.9 (>) | max main 250.1 cand 233.3 (<=) | cand tris 91047-91047 draws [86]
  keyboard walk  average main 80.7 cand 55.7 (<=) | p95 main 316.6 cand 150.0 (<=) | max main 350.1 cand 183.3 (<=) | cand tris 80208-80208 draws [86]
  drive          average main 60.2 cand 45.9 (<=) | p95 main 183.4 cand 133.3 (<=) | max main 266.6 cand 366.6 (>) | cand tris 58883-58883 draws [49]
  kbd walk >73k: 1 / 1
```
The control got 8 valid `mf` pairs but only **1** valid `cf` pair, so the `cf` control is not meaningful. Control triangle counts are Main's own (91k stationary), not the candidate's.

## Triangles / draws
Stationary 69,961; keyboard walk 71,417-72,897 (0/38 above 73k); drive 54,792-55,278; draws 86/86/49 - unchanged from Pass 37 (no geometry change).

## Gates
Means are at or below Main in most cells, but p95 and longest-frame regress in several cells (e.g. stationary p95 and drive p95/max in `mf`; walk p95 and drive in `cf`), within the noise the control shows. Gates 2 and 3 are **not** claimed as met.

## Top-up in a calmer window (orchestrator, 09:50-09:58 CT, load1 1.1-12.0)
The candidate-first final runs were short 2 valid pairs and the candidate-first control had only 1 valid pair (7 of 8 rejected keyboard walks while box load1 was 28-36). Two extra fin cf pairs (cf-21, cf-22, both valid) and ten extra control cf runs (cf-9..cf-18, all valid) were run alone on the box. Tables below use 20 valid pairs per order and 8 valid control pairs per order (control cf = original cf-1 plus the first 7 valid top-up runs). Evidence: evidence/pass38/perf/topup-tables.txt.

fin mf valid pairs=20
  stationary     average main 46.2 cand 45.3 (<=) | p95 main 137.5 cand 140.0 (>) | max main 262.5 cand 218.3 (<=) | cand tris 69961-69961 draws [86] (baseline draws [86])
  keyboard walk  average main 56.6 cand 54.0 (<=) | p95 main 180.8 cand 158.3 (<=) | max main 365.0 cand 351.7 (<=) | cand tris 71417-72655 draws [86] (baseline draws [86])
  drive          average main 41.2 cand 41.2 (>) | p95 main 109.2 cand 113.3 (>) | max main 172.5 cand 175.8 (>) | cand tris 54792-55278 draws [49] (baseline draws [49])
  kbd walk >73k: 0 / 20
fin cf valid pairs=20
  stationary     average main 46.4 cand 47.0 (>) | p95 main 154.2 cand 149.2 (<=) | max main 270.0 cand 294.2 (>) | cand tris 69961-69961 draws [86] (baseline draws [86])
  keyboard walk  average main 57.6 cand 56.1 (<=) | p95 main 175.8 cand 182.5 (>) | max main 378.3 cand 343.3 (<=) | cand tris 71520-72897 draws [86] (baseline draws [86])
  drive          average main 42.4 cand 42.6 (>) | p95 main 115.8 cand 118.3 (>) | max main 191.7 cand 185.8 (<=) | cand tris 55081-55278 draws [49] (baseline draws [49])
  kbd walk >73k: 0 / 20
ctrl mf valid pairs=8
  stationary     average main 46.7 cand 49.2 (>) | p95 main 125.0 cand 160.4 (>) | max main 254.1 cand 289.6 (>) | cand tris 91047-91047 draws [86] (baseline draws [86])
  keyboard walk  average main 59.0 cand 61.8 (>) | p95 main 187.5 cand 175.0 (<=) | max main 358.3 cand 360.4 (>) | cand tris 80325-82027 draws [86] (baseline draws [86])
  drive          average main 46.4 cand 48.5 (>) | p95 main 135.4 cand 143.8 (>) | max main 252.1 cand 208.3 (<=) | cand tris 58399-58883 draws [49] (baseline draws [49])
  kbd walk >73k: 8 / 8
ctrl(cf-1 + topup cf-9..18) cf valid pairs=8
  stationary     average main 44.0 cand 47.5 (>) | p95 main 137.5 cand 158.3 (>) | max main 233.3 cand 293.7 (>) | cand tris 91047-91047 draws [86] (baseline draws [86])
  keyboard walk  average main 56.1 cand 53.6 (<=) | p95 main 172.9 cand 150.0 (<=) | max main 287.5 cand 327.1 (>) | cand tris 80208-80470 draws [86] (baseline draws [86, 87])
  drive          average main 43.0 cand 40.2 (<=) | p95 main 118.7 cand 108.3 (<=) | max main 187.5 cand 177.1 (<=) | cand tris 58838-58883 draws [49] (baseline draws [49])
  kbd walk >73k: 8 / 8

Cells at or below Main on mean, p95 and longest frame: mf keyboard walk only (1/6). The Main-vs-Main control itself misses in several cells in both orders, so frame times are at parity within load noise, but Gates 2/3 are not met as measured.
