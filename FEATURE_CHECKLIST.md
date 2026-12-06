# Bentonville Getaway 6ix regional feature checklist

Baseline `6f7d551`. Each row records the implemented scope, verification, and work still required for release. Source tests exercise isolated rules. Browser checks and matched captures are recorded separately.

| Feature | Current implementation | Verification and remaining work |
| --- | --- | --- |
| Bentonville and NWA world scale | Existing downtown, Crystal Bridges, roads, suburbs, trails and lake preserved. | Establish comparative road widths, walkable parcel scale and regional density before marking complete. |
| Interiors | Five added rooms for a café, fitness studio, hotel pool room, loft and patrol desk. Existing museum, shop and garage retain their routes. | Recreation activity browser fixture passes. Verify actual room entry, return, reload and blocked-door behavior in the assembled build. |
| Time and weather | Optional 36-minute day, moving storm fronts, wind and uneven pavement drying in Cloudline. | Six weather tests pass. Classic day and forced rain matched the baseline pixels and submission counts in isolation. Verify regional weather at water and air activities. |
| Public transit and wildlife | Walton Link publishes departures and boarding for four stops. Existing regional scenery gets non-interactive birds, deer, squirrels and fish. | Schedule and instance-budget source tests pass. Browser fleet check boards at Walton Commons, rides to Eighth Street West, saves a safe stop and resumes after arrival (passes). |
| Vehicle ownership and services | Fuel, engine condition, stations, persistent equipment trunk, crew bookings and buyer requests through Motor Desk. | Fleet tests and the 17 vehicle checks pass. Browser fleet check covers booking delay, single charge, loan/trunk reload, reserve fuel, repair, refuel and one-time buyer handoff (passes). |
| Food, fitness and recreation | Cafés serve smoothies, soda and snacks. Gym reps and walking improve fitness. Playable billiards and store shifts. | Seven recreation tests and a standalone Chromium modal exercise pass. Verify payout duplication, health caps and touch input in the assembled game. |
| Lighting, characters and sky | Existing town lighting, wet roads, sky, faces and animation remain the visual floor. Regional skies and rain use the weather system. | Matched scene and frame-time comparison pending. Crowd activities, facial fidelity and further lighting work remain open. |
| Lake surface and underwater | North Lake swimming, kayaking and scuba are in development. | Verify a safe return, weather, visual transitions and both render tiers. |
| Two leads and original story | Rowan Bell and Drew Pike share a journal and can switch in the field. Their optional regional relay includes earnings, a handoff, reputation and local headlines. | Eight source tests pass. Verify live switching, inherited contracts, contact friendship through completed calls and save migration. |
| Friendship and dialogue | Texts, calls, time at the loft, gym and shared drives award friendship. Existing contacts keep their call and message threads. | Verify cooldowns and event durations in the assembled game. Pedestrian reactions and dialogue are in development. |
| Fictional heists and vehicle claims | A separate planning module is in development. Existing After the Closing Bell remains the contract regression gate. | Verify casing, cameras, fictional puzzles, timed return, marked token exchange and repeat-abuse prevention. |
| Phone apps and side activities | Crewline, Town Map, Dialtone, Cloudline, Motor Desk and Walton Link. Existing race exhibitions remain available. | Verify navigation and controller/touch controls. Camera and air activities remain open. |
| Witnesses, pursuit and police | Evidence and conversation rules are in development. | Six-star regional clamp with legacy three-star clamp is tested. K9 bark cue now plays from the game loop; ditching a tracked car clears its beacon (source tests). Verify the full six-star loop and evidence evasion live. |
| Action and equipment | Existing arcade supply pickups and practice gear remain. A focused skills arena is in development. | Verify cover, tag and surrender behavior alongside the existing activity. Shop access and gear reactions remain open. |
| Co-op readiness | Shared lead and mission state are explicit in regional story code. | A simulated partner seat and multiplayer integration seams remain open. |
| Family content and radio | Existing recovery screens now use family-friendly headings. The 12 licensed recordings and nine original station breaks retain their credits and encoding receipts. | The first content review is recorded in `CONTENT_AUDIT.md`. Full recordings by ear and the final asset, wording and animation sweep remain open. |

## Release verification

- [x] Production build and all source tests (124/124)
- [x] 16 browser smoke checks, 17 vehicle checks and 107 audio checks
- [x] All three browser contracts, including the complete $920 After the Closing Bell return
- [ ] Legacy save migration and regional save recovery
- [ ] Matched scene draw counts, triangle counts, frame time and image review
- [ ] Complete feature pressure matrix and final content audit
- [ ] All ten scores at 9/10 or higher, commit on GitHub and verified production release
