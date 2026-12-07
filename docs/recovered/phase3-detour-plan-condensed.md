> Recovered read-only from the school cloud session transcript: the condensed plan Claude wrote to its scratchpad (Dec 6 9:52 PM CT) from the architecture plan. See phase3-architecture-plan.md for the full version.

# Phase 3 plan: The Bentonville Detour (from planning agent, verified coordinates)

## Key constraints found
- Draw-call baselines are measured downtown: perf.mjs "quiet" at new-game spawn (7,33) beside the Square, "heavy" in stress() chase at (14,33). Festival is exactly there.
- City static Fabric (src/world/props.ts) is built once and can't be toggled; all festival additions must be drawn into the per-frame actor batches (Models, src/entities/models.ts: box 3200, cloth 48 (one gait hero ~24), round 500, lamp 600; place() throws when full), collisions added/removed at runtime. Campaign off => world exactly baseline.
- game.ts: Activities (missions.ts) contracts; RegionalStory (regionalStory.ts) stages; J -> chooseLead() (~line 379) -> applyLeadAppearance() -> player.setLeadAppearance(); phone apps FieldPhoneApp[] (lines ~385-542) view()/act(id); mapWaypoint() ~319; refreshHud() ~937-986 priority activities>planning>training>relay>phone story; F key ~698-714 same order; store() ~602 saveGame({version:1,...,regional:{...}}); readSave (src/systems/save.ts) passes regional through untouched -> new regional.detour key needs no schema change. window.__game (~1129) debug()/travel/look/vantage/stress/save/reset/regional/waypoint/drive/wanted/setHour under ?verify. openOnline() ~1162 import('./online/runtime') behind GameBridge: copy this pattern. raceCar pre-allocated into traffic.cars before ContactShadows sized (~553-555).
- LeadAppearance (src/entities/leadAppearance.ts) only variant/jacket/trousers/trim/cap/pack. PlayerGait.draw (playerGait.ts ~330-411) always draws cap+backpack, fixed hair 0x493529, skin skins[variant]. Ped.draw same for hero branch; remote players use Ped.draw (remoteView.ts).
- Collisions: SpatialHash (src/core/spatial.ts) built once from city.obstacles; Rapier obstacle colliders created once in RemasterVehiclePhysics constructor (obstacleHandles). RoadGraph (roadGraph.ts) next()/nearest() no closed lanes.
- Gamepad src/core/gamepad.ts map {0:Space,1:KeyF,2:KeyR,3:KeyC,4:KeyE,8:KeyM,9:KeyP,12:KeyU}; D-pad right (15) unbound. Menus: 12/13 move focus, 0 clicks inside .oz-menu/.oz-veil.
- tools/pressure-matrix.mjs scenario 0 bans words in any src string literal: kill, shoot, gun, hell, damn, crap, high on, casino, drunk, beer, wine, etc. Use "filming"/"recording" not "shooting".
- Existing contact "Rae Mercer, Mechanic · Motor Works" vs villain "Eli Mercer" (keep both; flag to Rahul).

## Module layout (no three.js in src/systems/detour/*)
types.ts, places.ts, dialogue.ts, missions.ts, campaign.ts (DetourCampaign engine), save.ts (decodeDetour/migrateDetour, DETOUR_SAVE_VERSION=1), net.ts (snapshot/intent + validateIntent). runtime.ts (lazy, implements against types-only bridge.ts). src/ui/detour.ts + detour.css (dialogue/choice card with oz-veil class). src/entities/leadLooks.ts (tiny), src/entities/companion.ts (Meet Up, Ped-based), src/world/detourFestival.ts (dressing into Models box/round/lamp, 140 m cull / 90 m software, budget <=450 box +60 round +40 lamp, models.remaining() guard), src/world/detourBarriers.ts (small SpatialHash; RemasterVehiclePhysics.setExtraObstacles; Lane.closed + RoadGraph.setClosed).

Step kinds: goto{lead,place,radius,mode,timer} | talk{lead,npc,place,dialogue} | drive{lead:'raul',route,vehicle,tail,timer} | walk{lead,route,escort} | switch{to} | parallel{raul[],samantha[]} | beat{text,seconds,effects}. Effects: trust, van, recognition, flag, hour, rewind, cash, closures, vehicle, place.
State: version, mode off/on, mission 0..9, cursor{raul,samantha}, node, completed[], active lead, leads{pose,health,inVan}, companion follow/stay, trust 0..100 start 50, van{pose,condition,lost}, recognition 0..100, flags (closed enum), ending ''|keys|bill, timer, elapsed.
Events: toast, dialogue, cash, teleport, spawnVehicle, closures, hour, ring, result (game carries them out through the bridge).

Rules: free-roam switching unlocks after mission 3 completes; before that mission decides lead. canSwitch inside parallel when both have work, or at switch beat. Wrong Van: wait => trust+15, loanVerified (recognition rise halved); service exit => trust-25, wrongVanService. Van care at mission end: cond>=70 trust+5, <=30 trust-10. Maya check-in texts Sat/Sun +5 each. Ending keys if trust>=55 && van>=40 && !(wrongVanService && trust<70), else bill; both end with breakfast / "Walking distance." Recognition (from m3): in van inside staff zone +6/s, parked/on foot -10/s, loanVerified halves; >=60 gates refuse Raul -> switch to Samantha at volunteer desk for permission. Fail paths: m6 timer -> missedTrail -> trailFallback point; van condition 0 or abandoned >250 m 60 s -> loaner Courier if trust>=40 else on foot; busted/clinic -> restart checkpoint. All reach m8. Days: Fri 21.0 (m2 rewinds 0.33 h), Sat 9.5, Sun 17.5.
Save: regional.detour; game keeps detourRaw passthrough when module not loaded.

Leads: Raul skin 0xa16c4e, hair 0x1b1715 short, height 1.06, slate-blue overshirt 0x3f5a78, khaki 0x6b6250. Samantha skin 0xb98260, long hair dark brown 0x34241a (flowing panels swinging), height 0.93, teal volunteer vest over long-sleeve top, jeans. Optional LeadAppearance fields skin/hair/hairStyle/height; absent => Rowan/Drew pixel-identical. Hair via box/round only (never cloth). Models.at optional scale; Models.remaining(shape).
Switching: chooseLead -> detour.switchLead when detour owns(); swap pose with other lead's stored pose, health, appearance; leaving van: brake, keep occupied, inVan. Keys: J switch, I Meet Up. Gamepad hold D-pad right (15) >=250 ms -> crew wheel Switch/Meet Up. Companion follows 1.8 m behind, rides along, food-stop lines, stay mode. Reserve campaignCar next to raceCar (Wagon = Maya's van, Courier = loaner). Contact-shadow capacity +2.

Places (verified clear of buildings):
- Case pickup near Square (-22,44.5)
- Maya's Garage centre (300,184) 18x14, door (300,177), van bay (300,172)
- Festival grounds: Square (0,2) + Lawrence Plaza (109,-130) 71x35; stage/light booth (136,-128)
- Volunteer check-in desk (78,-120); dispatch tent (20,-28)
- Loading bay (487,545), apron (487,552)
- Satellite lot: Home Office lot (-556,374) 130x17; roadside booth (-482,382); utility cart (-478,374), exit (-462,374); service exit gate (-623,374) to street x=-710
- Greenway meet (60,262); closed trail exit at Cedar St crossing (72.5,166) fence z~172, Raul's van visible (82,166); reconnect/new pickup Birch St crossing (74.3,103) (scoutedReconnect if passed within 10 m in free roam after m3); trail fallback (46.6,20)
- Festival board/organizer courthouse west face (52.5,4)
- M9 finish van bay (300,172), Samantha waits (306,172)
Closures (edge keys x:z): Fri Main St 36:-36>36:36. Sat Square block -36:36>36:36, -36:-36>36:-36, -36:-36>-36:36, 36:-36>36:36 (+ greenway Cedar fence during m6). Sun Sat set + 36:36>175:36 and 36:-83>175:-83. Closures only while mode on and no contract/race active (contract start lifts them with toast); relocate starter Courier traffic.cars[12] at (2,33) and saved vehicle poses out of closures.

Online: PROTOCOL_VERSION 3; LEADS add raul, samantha; {t:'story', m:StoryWire} where snap{k,s,run,mi,st,st2,nd,day,seat[2],fl,tr,van,rc,tm,end} and act{k,s,run,mi,st,a(STORY_ACTS arrive/talk/choose/ready/seat/release),c?,ld?}; all ints range-checked. Server lobbyCore 'story' case: act -> host only, stamped p; snap host -> others; RATE.story {capacity 8, perSecond 3}; restore() backfills bucket. Host validateIntent: stale run/mi/st, arrive within radius+3 m using server-clamped pose, choose index/lead ownership. Snapshots on change/2 s/join. storyLink.ts in online chunk. No cash/health/stars on wire; each client pays own fixed reward once per mission per save. Guest leaves -> AI companion; host migration -> paused.

Single player: menu page "The Bentonville Detour" Start/Continue; phone app STORY; auto-load if regional.detour.mode==='on'; loadDetour() like openOnline(); ~8 guarded hook calls (tick, draw, refreshHud, F, chooseLead, respawn, store/start, exit/ride). ?verify window.__detour {state, fixture(mission,step,vars), choose, switch, meetUp, places, closures, draws}.

Tests: tools/detour-campaign.test.mjs, detour-world.test.mjs, detour-online.test.mjs, online-protocol/lobby extensions, tools/verify-detour.mjs (Playwright), same-session draw comparison campaign off vs Saturday fixture on, perf.mjs 49/58, bundle scan (main chunk must not contain "Eli Mercer"/"Walking distance", < 600 kB).
Strings for audit: titles, objectives, dialogue, calls/texts, headlines (reuse fictional outlets Loopster, The Porch Report, TownLoop), HUD prompts, festival labels (cafes, food trucks, bakery, kettle corn, tamales, lemonade; never beer garden/drinks tent), endings, menu/controls text.
