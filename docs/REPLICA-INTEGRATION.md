# Bentonville replica integration

The replica uses the original world coordinates of the pinned Pass 6 archive. Run the local staging steps, then select **Settings → World map → Bentonville replica** or open `/?map=replica`. The replica is the default world whenever the verified package is staged and loadable; the original world is the automatic fallback and the public default (the archive is never published). See [parity](REPLICA-PARITY.md). [Package setup, version and source rights](REPLICA-PACKAGE.md)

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

## Measured performance

One sequential Chromium pass used SwiftShader, the Low preset, a 960 × 540 viewport, and 384 × 216 internal rendering. The sample used 72 animation frames per scene. The baseline was `f5ea15f`. Each build used the Square spawn and a normal throttle-driven run from its own starter Courier. The two streets have different geometry and the cars traveled 166 m on main and 115 m on the replica during the sampling runs.

| Scene | Main mean / p95 | Replica mean / p95 | End-of-sample draws and triangles, main → replica |
| --- | ---: | ---: | ---: |
| Square on foot | 218.7 / 583.2 ms | 83.1 / 233.3 ms | 49 / 22,758 → 81 / 76,647 |
| Square driving | 91.7 / 200.1 ms | 116.2 / 266.7 ms | 24 / 5,998 → 63 / 48,226 |

The replica's drive averaged 24.5 ms slower and had a p95 66.6 ms higher in that software run. These measurements include software-driver and scheduler overhead. Native GPU WebGL could not initialize on the test machine. Separately, the three fixed-camera forest geometry estimates reduced approximately 1.51–1.53 million submitted triangles to 72,504–95,693 with pooled foliage LOD and software cell culling.

The original-map CPU harness completed its full preset run on main and its Low-software run on the integration worktree. That harness exercises the original authored map with mock GL. It supplements the Chromium samples above.

## Verification coverage

| Check | Result |
| --- | --- |
| Package integrity and entrance approaches | SHA-256 and tile hashes verified. The portal sweep found clear approaches at all 19,367 exported entries. |
| Flight in Chromium | XNA and Thaden parking, takeover, taxi, takeoff, landing and exit. The flying Courier returned to road drive after landing with the final X binding. |
| Interiors in Chromium | Both high school classrooms, pool access and pool swimming. The separate archived lake run reached 1.17 m below the surface and returned to dry ground. |
| Replica street input and mapped jobs | Chromium collected the blaster and a glow pulse triggered one wanted star. A rendered parked takeover paid $65 and triggered one star. Native checks covered all 22 checkpoints across nine side jobs. |
| Invite-only multiplayer | 122 online source checks and eight Chromium/Workerd checks. Matching-room visuals, generated peer labels, exterior isolation, quick chat and removal passed. |
| Original map | 16 Chromium smoke checks and successful legacy delivery, Greenway Sprint and supervised gallery drill, including contract save/continue. |
| Renderer and CPU tools | `verify:gpu` ran its software path. Native WebGL did not initialize. The original-map CPU harness completed. |
