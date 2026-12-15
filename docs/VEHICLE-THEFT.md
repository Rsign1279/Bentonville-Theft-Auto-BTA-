# Replica vehicle theft

In **Explore in free roam**, approach a stopped or slow vehicle and press **E**, controller **LB**, or the contextual vehicle button. The player follows the pavement around the vehicle. On a locked ride, use **E / LB** to bypass the lock or **F / B** to break the window. A window break is more likely to set off an alarm. **Esc / P** cancels an attempt before a lobby claim. Start outside a protected campus and leave room beside the door. Vehicles moving faster than 3.4 m/s must slow down first.

Drivers and modeled passengers leave from supported exterior poses. The driver briefly falls using the existing bloodless ragdoll system, then flees, cowers, or defends themselves. Pedestrians can report a theft. A civilian ride starts at one star, planes and shuttles at two, and patrol cars at three. Ground units keep a perimeter around an airborne suspect's last sighting, then resume direct pursuit after touchdown. The story, recreation and protected spaces keep their own controls.

## Where to try it

| In-game location | Vehicle |
| --- | --- |
| Downtown street and surveyed parking lots | Ambient cars, vans and patrol cars. Parked Courier, Wagon, Sprint, GT and Pickup models keep their factory colors. |
| XNA and Thaden aprons | Parked aircraft and aircraft with pilots. Three former XNA static twins retain their stands and geometry. Thaden adds three flyable apron aircraft alongside its two existing planes. |
| Sugar Creek Airfield | Existing flyable fleet. |
| Market plaza and lake path | Parked and rider-occupied bikes and scooters. |
| Walton Link stops | Take a stopped or slow shuttle with **E** or board as a passenger with **F**. Later departures remain available after a run is taken. |

Use the existing flight controls. Throttle with **W**, brake with **S**, and steer with **A/D**. Use **Space** to climb and **Shift** to descend when airborne. The shared replica has 13 apron aircraft. Solo pilots taxi slowly on surveyed aprons. Lobby aircraft wait at their shared stands. The lake kayak remains player-only recreation. The replica has no separate driveable watercraft or taxi fleet.

## Ownership and saves

A replica lobby using the updated Worker grants each vehicle source once. Other clients remove their parked or ambient copy. The owner’s driven vehicle and factory appearance travel through the existing remote-player stream. The player who takes the vehicle sees the full ejection sequence. A taken vehicle left by its owner is local after dismount. Preset quick-chat and invite rules stay in place.

An older Worker continues to support the existing lobby features. Shared theft becomes available when the Worker supports the new capability and all peers negotiate it. Solo theft works with the normal frontend build.

The local save keeps taken parking, transit and aircraft source receipts, the mounted model and paint, and the aircraft’s apron ID. Claims won by other lobby members are scoped to the current lobby and excluded from the local save.

The procedural glass and synthesized audio are original project work. The airport, street assets, and archive use the existing attribution. [Credits](../CREDITS.md) · [Gallery](../gallery/steal-anything/)

## Play verification

The production-style replica build passed all 31 checks in the standalone vehicle theft verifier. The Courier and Wagon retained their identities after boarding from opposite sides. The Wagon was already moving at 1.35 m/s. Both break-in choices kept the mapped body and paint. The XNA twin climbed about 22 m with its two-star pursuit active. At Thaden Field the pilot got clear and the aircraft climbed about 19 m.

The two-browser lobby run passed all four claims checks against a local updated Worker. Simultaneous E presses on the same mapped car left one shared claim, one driver, and an empty space on both clients. The showcase uses live browser frames from the same controls. [Eight scene captures](../gallery/steal-anything/)

```sh
VERIFY_URL=http://127.0.0.1:4757 node tools/verify-replica-vehicle-theft.mjs
THEFT_SCENES=online ONLINE_PORT=8849 ONLINE_WEB_URL=http://127.0.0.1:4760 \
REPLICA_ONLINE_REUSE_LOCAL_WORKER=1 node tools/verify-replica-vehicle-theft.mjs
```

For the second command, run the updated Worker on port 8849, and serve a production build configured with `VITE_ONLINE_URL=http://127.0.0.1:8849` on port 4760.

## Regression checks

| Area | Result |
| --- | --- |
| Replica parity A / B / S | 17 / 48 / 8 passed. These cover the default map, saves, street mechanics, protected places, swimming, basic flight and the online Town Shop. |
| Spawn and Detour | 57 checks passed across 30 spawn, respawn, mission, save and invite cases. The Detour opening and campaign browser runs passed 15 and 17 checks. The anchor audit verified 55 grounded positions. |
| Replica lobby and original map | 8 lobby, 15 ambient, 10 co-op and 6 lobby UI checks passed. The original-map online verifier passed 71 checks. |
| World archive | Release integrity, 19,367 entrances, 233 surveyed parked vehicles and nine Side Jobs verified. Both high school interiors, the Community Center pool and lake swimming passed separate browser verifiers. |
| Online service | 156 online tests passed. The local Worker passed 53 checks with 320 clients, then 23 limits and origin checks. |

The parity runs used the theft runtime at `f46c4b6`. The original-map verifier and flight correction were tested at `e453836`. The lobby ownership race also passed at `b79749c`. [Coverage and verifier commands](REPLICA-PARITY.md#vehicle-theft-verification)

## Matched Auto Low performance

Runtime `19763a4` and Main `1f47130` ran the same 14 m sidewalk and 70 m driving routes on Chromium SwiftShader. Both used Auto Low at 384 × 216 internal resolution and 960 × 540 output, the same native spawn, zero rich asset requests and CPUs 0–3. Each run reports mean / p95 milliseconds. The last row pools frame intervals across all four pairs.

| Paired run | Native on foot | Keyboard walk | Driving |
| --- | ---: | ---: | ---: |
| Round 1, Main first | 117.7 / 250.0 → 66.0 / 116.7 | 83.7 / 233.3 → 95.5 / 233.3 | 66.7 / 116.6 → 74.9 / 133.3 |
| Round 1, branch first | 68.7 / 116.7 → 67.4 / 116.7 | 67.3 / 116.7 → 72.2 / 133.4 | 66.9 / 133.3 → 65.0 / 133.3 |
| Round 2, Main first | 71.2 / 116.7 → 67.0 / 116.7 | 62.1 / 83.4 → 61.2 / 83.3 | 67.6 / 116.7 → 61.0 / 116.7 |
| Round 2, branch first | 64.9 / 83.4 → 69.1 / 116.7 | 63.9 / 83.4 → 68.3 / 116.6 | 75.6 / 150.0 → 59.6 / 100.1 |
| **All intervals** | 80.6 / 150.0 → 67.4 / 116.7 | 68.5 / 116.6 → 72.5 / 133.3 | 69.0 / 133.3 → 64.7 / 133.3 |

Stationary mean and p95 improved. Driving mean improved and p95 held at 133.3 ms. Keyboard walking was 4.0 ms slower on mean and 16.7 ms slower at p95, so the full performance target remains open.

The preceding runtime, `450c816`, had a 249.9 ms driving interval during a separate traced run. A 240.4 ms Chromium graphics-presentation event overlapped it, using 1.8 ms of thread CPU. The interval recorded zero instrumented WebGL uploads or shader compiles, and the near and far tiles remained the same throughout the route. The final branch keeps unchanged scenery indices in their existing GPU buffers and uploads only the parts that changed. This reduces writes as the player walks or drives without changing the view, detail distance, collision or resolution. The trace leaves the cause of the presentation wait unresolved. [All measured intervals, earlier trials and trace excerpts](../gallery/steal-anything/performance.json)
