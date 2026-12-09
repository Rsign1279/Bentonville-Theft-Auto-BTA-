# Driving presentation

The chase camera holds a lower rear angle on the GT and Sprint. It looks farther down the road at speed and follows the start of a grade or turn when aligned with the car. The view retracts against solids, and free look, the cockpit and reduced-motion mode retain their dedicated behavior.

High and Ultra show a warm, ground-following headlight beam for the occupied motor vehicle on a hardware renderer. The beam samples the road and nearby terrain and fades before obstructions. Town streets, bridges and rural roads use the same effect. The game draws it in one mesh and uses the existing streetlight pools for the rest of the road. Wet surfaces pick up more light.

Grass and chert tint changes carry across large ground surfaces. Fine texture sampling fades into the broader ground color with depth. Ultra trees keep their full nearby silhouette and draw fewer overlapping interior leaves farther down the street. The sun cascades combine their shadow weights before shading a material. The nearest map retains 1024 × 1024 detail. The two more distant maps run at 512 × 512 and share a stable snapping grid with the nearest map.

## Matched frame times

The [comparison harness](../tools/verify-visual-refinement.mjs) uses a parked Courier, matching game clocks, and fixed cameras in Bentonville Square, East residential and I-49 after dark. Lower times are better. Main is `fa69154`. Chromium used SwiftShader. The full Ultra comparison explicitly enabled the effects path on that renderer, and native GPU timing remains unverified.

| Preset | Drawing buffer | Intervals per view and build | Three-view mean, main → branch |
| --- | ---: | ---: | ---: |
| Automatic Low | 512 × 288 | 72 | 50.92 → 51.70 ms (+1.5%) |
| Full Ultra effects on SwiftShader | 512 × 288 | 48 | 311.91 → 307.97 ms (−1.3%) |

| View | Automatic Low mean, ms | Automatic Low p95, ms | Full Ultra mean, ms | Full Ultra p95, ms |
| --- | ---: | ---: | ---: | ---: |
| Bentonville Square | 78.7 → 80.8 | 133.3 → 149.9 | 642.3 → 560.4 | 883.2 → 700.0 |
| East residential | 36.6 → 38.2 | 66.7 → 66.7 | 172.2 → 237.1 | 316.6 → 466.7 |
| I-49 after dark | 37.5 → 36.1 | 66.7 → 50.1 | 121.2 → 126.4 | 250.0 → 216.7 |

The Ultra Square improved in both paired rounds. East residential moved by −3.5 ms in one round and +133.3 ms in the other. The automatic Low measurements used `6a6fd49`. The Ultra measurements used `644a84a`, which added the distance-based shadow resolutions. The edited cascades run on Ultra.

## Verification

The production build, client and server type checks, and 574 source tests passed. The source suite covers driving grades, free look, camera retraction, headlight terrain height, the headlight draw and query budget, and all three shadow map sizes. Full Ultra rendered all three benchmark views in Chromium without browser errors.

## Driving screenshots

The occupied Courier is moving under keyboard control in all three 1280 × 720 screenshots.

- [Bentonville Square](driving-presentation/square-drive.jpg)
- [East residential](driving-presentation/neighborhood-drive.jpg)
- [I-49 headlights after dark](driving-presentation/highway-headlights.jpg)
