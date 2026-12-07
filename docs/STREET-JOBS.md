# Side jobs and street activities

Open **Side Jobs** on the field phone while stopped outside and clear of pursuit. Choose a job, then use **Show on map** to mark its current location. The Town Map also has a **Side Jobs** list. Take one job at a time. The phone keeps completed jobs visible and lists steps finished on the active job.

| Job | What to do | Vehicle value | Payout |
| --- | --- | ---: | ---: |
| Juniper Dispatch | Deliver the marked Courier to the curbside drop | $1,250 | $160 |
| Spoke Street Swap | Take the marked Wagon to the Tansy handoff | $2,180 | $225 |
| Sparrow Parts Run | Ride a bike or scooter through three parts-route stops | | $100 |
| Quick Turn Pickup | Drive both getaway checkpoints and lose the patrol | | $210 |
| Blue Light Break | Get at least 75 m from dispatch and lose the patrol | | $175 |
| Tin Trail Tokens | Collect the wren, leaf, and cloud tokens on foot | | $85 |
| Bramble Street Sprint | Drive through the three checkpoints within 48 seconds | | $135 |
| Pocket Press Drop | Carry a package between two sidewalk crews | | $65 |
| Kestrel Supply Walk | Deliver paper supplies on foot | | $55 |

Retrieval jobs follow the marked vehicle. Use the **F** prompt at package pickups, collectibles, and timed starts. The field journal saves job progress and completion, the remaining time on an active sprint, and the cash from completed jobs. A finished job pays once. Patrol stand-down at a campus does not qualify as an escape for a pursuit job.

## Street controls

| Keyboard | Action |
| --- | --- |
| **E** | Open the driver door of an eligible stopped or slowly moving civilian car, or take a bike or scooter from a curb. Press again to exit after slowing down. |
| **F** | Use the visible prompt to tip a bench or bin, take a kiosk item, collect a Prism Wave pickup, or advance a job. |
| **I** | Snatch a wallet from an eligible nearby pedestrian. In Detour, I retains its partner action. |
| **Z** / **X** | Punch or shove on foot during eligible free roam. |
| **N** | Send a Prism Wave pulse after collecting the pickup. |
| **U** / **M** | Open the phone or Town Map. |

On an Xbox controller, use **LB** for seats and **B** for prompts. Hold **RB** and press **B** for wallets, **A** for punch, **X** for shove, or **Y** for a glow pulse. On touch, use the seat button, the contextual interaction button, or the **Street actions** menu.

Thimblefern Paper Cart stocks a folded field notebook worth $4. Buttonpine Pocket Goods stocks a button tin worth $7. Pedestrian wallet receipts range from $8 to $24. Taking and mounting an ordinary street ride credits $16–$115, depending on the model. The field journal saves kiosk stock, wallet receipts, and the two fixed parking spots you have claimed. A tagged contract car shows its appraised value at pickup and pays the separate contract reward at delivery.

Eligible civilian drivers stumble away unhurt and can report you. Pedestrians hit by a shove, punch, or Prism Wave pulse are briefly dazed, then get up and flee or ward you off. The Prism Wave is an original sci-fi gadget with a glowing pulse. Street incidents use the existing wanted stars, responding patrols, and radar. Break contact to clear stars outside protected areas.

Street actions are available in eligible solo free roam, with the restrictions still in effect during an online lobby reconnect. Protected sites include school and Community Center grounds, real landmarks, civic areas, and all interiors. You cannot reach across their boundaries with a street action. After the Closing Bell is a separate and authorized security drill in which you carry a signed-out training reproduction to the gallery courier.

## Verification

Use a production preview and run the targeted source and browser checks.

```sh
npm run typecheck
npm run build
node --test tools/street-*.test.mjs
VERIFY_RENDERER=swiftshader VERIFY_URL=http://127.0.0.1:4173 node tools/verify-street-jobs.mjs
```

All 443 source tests passed, including 37 new street checks. The 12 street browser checks cover the phone and map, delayed boarding, saved receipts and jobs, protected boundaries, recovery animations, and patrol escape through the normal game loop. The compact controls also passed a 320 × 240 touch and keyboard run.

## Matched performance and screenshots

Use `tools/verify-solid-water-perf.mjs` on the base and feature builds. Keep the same viewport, renderer, quality preset, scene, and sample counts. Set `SOLID_WATER_ONLY=quiet-square,crystal-bridges-pond,staged-rainy-chase` and pass the baseline run's JSON path in `SOLID_WATER_BASELINE` on the second run.

The fresh pair used `origin/main` at `bfab90f` and the feature build at `62094ea`. Chromium 156 used ANGLE SwiftShader with the Performance preset, a 1280 × 720 viewport, a fixed 512 × 288 internal render, a 180 m draw distance, and shadows off. Each scene used three rounds of 72 frame intervals. The mean uses all intervals, and the median and p95 report the middle result from the three rounds.

| Scene | Mean ms before → after | Median ms before → after | p95 ms before → after | Median draws before → after | Median triangles before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quiet Square | 43.36 → 43.52 | 33.4 → 49.9 | 66.7 → 66.7 | 49 → 49 | 26,782 → 26,782 |
| Crystal Bridges pond | 28.63 → 25.77 | 33.3 → 16.7 | 50.0 → 50.0 | 14 → 14 | 15,198 → 15,198 |
| Rainy pursuit | 60.57 → 59.72 | 50.1 → 50.1 | 99.9 → 83.3 | 55 → 55 | 32,626 → 32,632 |

All workload equivalence checks passed. Starting draws were 49, 14, and 58 on main and 49, 14, and 57 on the feature build. The pond and pursuit improved on mean frame time. The Square averaged 0.16 ms slower and moved to a higher median frame-time bucket. These measurements use the software renderer.

[Matched before and after screenshots](street-jobs/street-jobs-before-after.webp)

[Side jobs, street actions, and patrol response](street-jobs/street-jobs-in-play.webp)
