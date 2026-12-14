# Bentonville replica integration

The replica uses the original world coordinates of the pinned Pass 6 archive. Run the local staging steps, then select **Settings → World map → Bentonville replica** or open `/?map=replica`. The original world remains the public default. [Package setup, version and source rights](REPLICA-PACKAGE.md)

## World and gameplay

- One identity-transform Three.js scene streams 155 tiles and chooses between 310 near and far models. Rapier loads the 632 collision groups as their tiles approach. Streamed support, height checks, sweeps and CCD protect the walking and road-vehicle paths. Local forest detail, pooled distant tree instances, material batches and software frustum cells control the render cost.
- The replica retains 19,367 entries associated with the 19,365 modeled buildings. The entry audit checks for a supported position and an unobstructed interaction at each door. Rooms use original procedural furnishings styled for the 35 exported templates. [Interiors](REPLICA-INTERIORS.md)
- Press **E** to board available traffic, parked cars and aircraft. Replica planes are parked at Thaden Field and Sugar Creek Airfield. The release has no XNA terrain tile, so BTA adds an original arcade airfield in the geographically appropriate part of the map. **W/S** control throttle or brake, **A/D** steer, **Space** climbs and **Shift** descends. In a car, **X** engages flight or requests a landing.
- **F** interacts with doors, original shops and available pickups. The glow blaster briefly dazes eligible nearby characters using the existing physical fall and recovery. Protected grounds, interiors and public landmarks keep their restrictions. The original world keeps its existing controls and vehicle tuning.
- The field map and radar use the replica coordinates, including local roads, sidewalks, water, mission targets and police. The street-job catalog binds all nine jobs to native route points. The Detour campaign binds its nine missions, two endings and two crew stories to named replica anchors. Progress remains versioned per map. Parked scenery with a verified individual render and collider match can become a normal interactive vehicle.
- Replica invites identify the exact release, and the backend rejects mismatched maps. Peers render within the same room or in the shared exterior. Quick chat and reports remain preset. [Online compatibility](ONLINE.md)

## Screenshots

| Bentonville High | Bentonville West High |
| --- | --- |
| ![Bentonville High classroom](replica-captures/bentonville-high-classroom.jpg) | ![Bentonville West classroom](replica-captures/west-high-classroom.jpg) |

| Community Center swimming | Original XNA arcade takeoff |
| --- | --- |
| ![Swimming at the Community Center pool](replica-captures/community-center-dive.jpg) | ![Plane airborne over the original arcade apron](replica-captures/xna-takeoff.png) |

## Reproducing the checks

Once both checkout builds are running, use the sampled browser comparison. It records a Square scene on foot and while driving, captures both builds at a fixed output size, and reports Chromium animation-frame intervals and renderer counts.

```sh
BASELINE_URL=http://127.0.0.1:4389 REPLICA_URL=http://127.0.0.1:4391 VERIFY_RENDERER=swiftshader node tools/bench-replica.mjs
node tools/verify-replica-package.mjs
node tools/verify-replica-portals.mjs
node tools/verify-replica-detour.mjs
node tools/verify-replica-street-jobs.mjs
node tools/verify-replica-parked.mjs
```

Candidate release requires distributable sources, full browser acceptance for both maps and native-GPU performance evidence. The current archive is local because the original municipal-derivative license is unconfirmed. Remaining practical checks include full manual replay of every replica exhibition race and campaign checkpoint and a complete high-altitude traversal across the sparse edge tiles.
