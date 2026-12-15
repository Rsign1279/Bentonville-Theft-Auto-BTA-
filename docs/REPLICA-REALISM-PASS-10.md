# Bentonville replica realism, pass 10

The baseline is Main at `e97f550`. Work continued from the three handoff commits ending at `c1aae43`. The public game runs the Astra replica when the verified archive loads. The original world remains available at `?map=original`. [Replica hosting](REPLICA-HOSTING.md) · [166-row gameplay parity audit](REPLICA-PARITY.md)

## Spawn placement

Replica walking starts test the camera boom, space around the lens and a sample of the view through the actual collision world. The placement search uses standable ground and rejects walls, water and closed mission barriers. The camera check also applies to respawns and mission and activity placement. Continuing an outdoor walking save keeps a usable pose. If the view is blocked, the search tries a new heading first, limits its search to six metres and keeps the walker on the saved deck when available.

The solo browser run passed 53 assertions across 28 cases. It covered the default campaign opening, all eight archive starts, both respawns, 11 mission starts, three activity starts and cold save recovery. Five placements had an unclear camera before clearance. The default spawn clears 2.2 m around the lens and restores the 3.4 m boom. The Interstate and Twining survey points fit a walker but overlap the Courier chassis, so legacy mounted saves at those points move 6.01 m along the same deck. Real saves from the settled vehicles reload in place.

A separate test opened an actual local Worker lobby and joined from an isolated guest browser carrying a wall-facing save. Both cameras cleared the wall. The guest stayed on the saved deck within two metres, with the same cash and health. [Spawn verifier](../tools/verify-replica-spawn.mjs) · [Solo captures and metrics](../gallery/spawn-pass-10/) · [Online camera metrics](../gallery/spawn-pass-10/online-results.json)

## Matched art review

The gallery retains the standard 12 camera positions, targets, initial hours and Ultra settings. The 1280 × 720 captures use Chromium SwiftShader at 896 × 503 internally. Both builds serve the same verified terrain and archive. A reviewer scored geometry, materials, landscape, lighting and scene activity out of 20 each, with independently shuffled image labels for each view.

The handoff's first art round scored 59.6/100 against 59.5/100 on Main. Visible Square rooftop equipment accounted for the increase. The second round refined lot markings, frontage paving, parked vehicle models and outdoor materials. A third round restored a Northwest J utility span displaced by the updated street layout and refined the conspicuously round driveway shrubs. The independent reviewer scored the final set **60.6/100** against **59.5/100** on Main. All 12 after views matched or improved on the baseline score. The best view reached 70/100.

| Camera | Main | Pass 10 | Blind review observation |
| --- | ---: | ---: | --- |
| Square street | 61 | 61 | Glazing and awnings hold. The pale road-edge surfaces and empty foreground remain conspicuous. |
| 8th Street | 55 | 56 | Plaza pavers have quieter joints and variation among stones. Distant walls and the wide road still read sparsely. |
| Crystal Bridges street | 59 | 59 | Bridge, paving and tree cover hold. The extra trail visitor is small in frame. |
| Museum | 69 | 70 | The close hatchback has a smoother side profile, cleaner sill and more readable lighting strips. |
| Neighborhood street | 62 | 63 | The bin and better tailgate and bumper improve the foreground. The last retake confirms the original pole and wire remain visible. |
| Square aerial | 60 | 61 | Solar arrays, roof fittings and roof finish variation are legible. Street surfaces still read as broad pale slabs. |
| 8th Street aerial | 53 | 55 | Individual parking stalls register against asphalt instead of reading as a bright grid. Other lots remain sparse. |
| Crystal Bridges aerial | 63 | 63 | The roof forms and wooded approach hold. Far slopes still read as mottled ground. |
| Neighborhood aerial | 54 | 56 | A solar bank and continuous parcel edges improve the roof and front-yard pattern. Large backyards remain generic. |
| XNA aerial | 54 | 56 | Crop rows stay visible with quieter greens and fewer harsh transitions. Hangars and apron retain simple forms. |
| Storefront row | 64 | 65 | The leading parked car has a cleaner silhouette and door seam. The existing storefronts remain the dominant detail. |
| Residential driveway | 60 | 62 | The bonnet and headlamp are more coherent, and the mulched beds have layered, irregular leaves and clusters. |
| **Overall** | **59.5** | **60.6** | **Target 80/100 remains open.** |

The review identified sparse traffic and streets, repeated survey shells and simplified tree and figure silhouettes as the largest remaining gaps. The art rounds addressed localized materials, fixtures and near models. Closing the remaining gap would require broader replacement of surveyed building geometry and vegetation, with separate nighttime, collision, licensing and streaming validation. Software captures also lose detail below their 896 × 503 render resolution. [Matched gallery](../gallery/realism-pass-10/)

## Auto Low performance

The on-foot view improved from 158.2 to 91.7 ms p95 with both builds at the identical open camera pose. On the native start, p95 rose from 70.9 to 91.7 ms as the clearer view increased draw calls from 60–61 to 99. The native driving p95 fell from 100.0 to 87.5 ms. These summaries average the p95 values of the individual runs. A separate 14 m keyboard walk on the same archived sidewalk measured 99.9 to 100.0 ms p95, with the mean improving from 62.7 to 56.6 ms. One driving interval reached 416.7 ms, and the traced repeat found compositor waits during a smaller hitch. The native-start performance gate remains open. [Every run, raw frame intervals and diagnostics](REPLICA-REALISM-PASS-10-PERFORMANCE.md)

## Build and verify

```sh
VERCEL=1 npm run build
npm run preview
export VERIFY_URL=http://127.0.0.1:4173 VERIFY_RENDERER=swiftshader
node tools/verify-replica-spawn.mjs
node tools/verify-replica-parity-browser.mjs
node tools/verify-replica-coop.mjs
```

The browser scripts use the checked-in archive and temporary local online state. [Verifier setup](BROWSER-VERIFIERS.md)

| Check | Result |
| --- | --- |
| Client and server type checks and `VERCEL=1 npm run build` | Passed. The served manifest identified `bta6-1c53c2cf925054341eb0`. |
| Node tests | 1,172 distinct tests passed across the full batch and the isolated rerun. The XNA bake exceeded its unchanged six-second bound during the concurrent run, then passed in 2.40 seconds in the isolated run. |
| `npm run test:online` | 148 passed. |
| Replica package and gameplay data | Archive verification passed for 155 tiles, 310 models and 632 collision groups. Static checks passed for 55 Detour anchors, 233 parked vehicles, 19,367 entrances and nine side jobs with 22 checkpoints. |
| Spawn cameras | 53 solo assertions across 28 cases, plus actual host and invite-guest entry. |
| Replica parity stages A, B and S | 17, 48 and 8 assertions passed. Stage B now reopens the Side Jobs app after accepting a job and asserts that cancellation clears the active job. |
| Map selection and input | Four default, explicit and fallback map cases passed. Parked and street interaction scripts passed. |
| Interiors, water, street and flight | Passed. Browser runs verified both school interiors and the pool, lake entry and launch, street mechanics, and takeoff and landing for the plane and flying car. |
| Detour campaign and opening | 17 and 15 passed in serial production-build reruns. They covered both endings, mission payout, the legacy shop-exit save, and the replica's default campaign opening. |
| Replica online, ambient replication, co-op and lobby controls | 8, 14, 10 and 6 assertions passed through local Workers. |
| `VERCEL=1 npm run verify:online` | 71 passed across configured and offline builds. The verifier now proves keyboard driving and a full stop before checking the guest's replicated position against the existing 1.5 m tolerance. |
| Online server harness | 53 passed with 20 simulated lobbies and 16 players per lobby. |
