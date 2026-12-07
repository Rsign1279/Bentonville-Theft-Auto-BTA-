# Phase 3 architecture plan: The Bentonville Detour

> Recovered read-only from the school cloud session transcript (session_01ByEJXAfswooqSHEXpecukh), output of its "Plan phase 3 Detour architecture" agent (completed Dec 6 ~9:51 PM CT). No code was written by that agent. Paths `/home/user/Bentonville-Theft-Auto-BTA-` = repo root in the cloud sandbox.

I've mapped the code you'll build on and turned it into a plan for phase 3, "The Bentonville Detour". Nothing was modified. I checked every coordinate below against `buildingNear`, `roadDistance` and `routeDistance` from `src/world/mapData.ts`, using esbuild in memory with no files written.

Three findings drive most of the design:
- Both draw-call baselines are measured downtown. `tools/perf.mjs` records "quiet" at the new-game spawn (7,33) beside the Square, and "heavy" in the `stress()` chase at (14,33). The festival will be in exactly that spot.
- The city's static world builder (`Fabric` in `src/world/props.ts`) is filled once at startup and cannot be switched off later. So every festival addition has to be drawn into the existing per-frame actor batches (`Models` in `src/entities/models.ts`), with collisions added and removed on the fly.
- When the campaign is not running, the world must be exactly the baseline.

## 0. What the code does today

**`src/game.ts` (1174 lines, very long lines)**
- **Missions.** `Activities` (`src/systems/missions.ts`) runs three contracts. It exposes `objective`, `prompt`, `target`, `active` and `interior`, and talks to the game through the `ActivityAPI` callbacks.
- **Story and leads.** `RegionalStory` (`src/systems/regionalStory.ts`) holds a stage list plus two-beat follow-ups that are gated by lead (`interact()` returns `blocked`/`step`/`complete`).
  - `switchLead(health)` swaps the active lead and keeps health separately per lead.
  - The J key calls `chooseLead()` (line 379), which then calls `applyLeadAppearance()`, which calls `player.setLeadAppearance()`.
- **Phone.** Apps are a `FieldPhoneApp[]` array (lines 385-542) with `view()`/`act(id)`. `mapWaypoint()` (line 319) opens the map with a waypoint.
- **HUD.** `refreshHud()` (lines 937-986) picks an objective/prompt/target by priority: activities, then planning, then training, then the relay, then the phone story.
- **F key.** F interacts in the same priority order (lines 698-714).
- **Save.** `store()` (line 602) writes `saveGame({version:1,…, regional:{story, recreation, …}})`.
  - `readSave()` (`src/systems/save.ts`) passes the whole `regional` object through untouched. A new `regional.detour` key therefore needs no change to the save schema; older builds simply ignore it.
- **Debug hooks.** `window.__game` (line 1129) exposes `debug()` (including `draws`) and, under `?verify`, `travel`, `look`, `vantage`, `stress`, `save`, `reset`, `regional`, `waypoint`, `drive`, `wanted` and `setHour`. The online module adds `window.__online`.
- **Lazy loading precedent.** `openOnline()` (line 1162) uses `import('./online/runtime')` behind the narrow `GameBridge` interface. Copy this exactly.
- **Reserved vehicle precedent.** `raceCar` is created and pushed into `traffic.cars` before `ContactShadows` is sized (lines 553-555).

**Lead appearance and rendering**
- `LeadAppearance` (`src/entities/leadAppearance.ts`) only has `variant/jacket/trousers/trim/cap/pack`.
- `PlayerGait.draw` (`src/entities/playerGait.ts` lines 330-411) always draws a cap and backpack, uses the fixed hair colour `0x493529`, and takes skin from `skins[variant]`.
- `Ped.draw` (`src/entities/ped.ts`) has the same limits for the hero branch. Remote players use `Ped.draw` (`src/online/remoteView.ts`).
- Batch capacities in `Models`: `box` 3200, `cloth` only 48 (one gait-rendered hero uses about 24), `round` 500, `lamp` 600. `place()` throws `Entity batch capacity exceeded` when a batch is full.
- In the quiet scene, `box`, `cloth`, `round`, `lamp` (vehicles), `shell` and wheels are already visible. Adding instances to them costs no draw calls.

**Co-op and online**
- `CrewSession` and `CoopTransport` live in `src/systems/coop.ts`; `WebSocketCoopTransport` is in `src/online/coopTransport.ts`.
- `server/src/lobbyCore.ts` `message()` case `'coop'`: the sender is stamped, intents go to the host only, snapshots go host to everyone else, and there is a `RATE.coop` bucket.
- `LEADS = ['rowan','drew']` (`src/online/protocol.ts` line 57) and is range-checked. On a v2 client, an out-of-range lead index fails the whole `d` message.
- `PROTOCOL_VERSION = 2` (phase 2, not deployed).

**Collisions, physics and traffic**
- `SpatialHash` (`src/core/spatial.ts`) is built once from `city.obstacles`.
- Rapier obstacle colliders are created once in the `RemasterVehiclePhysics` constructor (`obstacleHandles`); there is no add/remove.
- `RoadGraph.next()` and `nearest()` (`src/world/roadGraph.ts`) have no notion of a closed lane.

**Gamepad**
- `src/core/gamepad.ts` standard map is `{0:Space, 1:KeyF, 2:KeyR, 3:KeyC, 4:KeyE, 8:KeyM, 9:KeyP, 12:KeyU}`. D-pad right (button 15) is unbound.
- In menus, buttons 12/13 move focus and 0 clicks, inside `.oz-menu` or `.oz-veil`.

**Safety scan**
- `tools/pressure-matrix.mjs` scenario 0 bans these words in any string literal in `src`: kill, shoot, gun, hell, damn, crap, high on, casino, drunk, beer, wine and others.

**Name clash.** An existing phone contact is "Rae Mercer, Mechanic · Motor Works", and the spec's villain is "Eli Mercer". This needs Rahul's decision.

## 1. Data model: a pure campaign module, `src/systems/detour/`

None of these files import three.js. They can be tested with esbuild in memory, the same way `tools/regional-story.test.mjs` works.

| File | Est. lines | Contents |
|---|---|---|
| `types.ts` | 120 | `LeadId='raul'\|'samantha'`, `Day='fri'\|'sat'\|'sun'`, `Step`, `Mission`, `Effect`, `Condition`, `DetourEvent` |
| `places.ts` | 120 | Every coordinate in section 3, `closuresByDay`, `trailCrossings` |
| `dialogue.ts` | 450 | Dialogue trees: `{id, nodes:{text, speaker, choices?:[{label, effects, next}]}}` |
| `missions.ts` | 380 | The nine missions as step lists; text is referenced by id only |
| `campaign.ts` | 520 | `DetourCampaign` engine |
| `save.ts` | 160 | `decodeDetour(raw)`, `migrateDetour`, `DETOUR_SAVE_VERSION=1` |
| `net.ts` | 180 | Snapshot/intent encoding and `validateIntent()` for the host (pure) |

### Step types (each has an `id`, an optional `next`, `onFail` and `when`)

```ts
type Step =
 | {kind:'goto';   lead:LeadId|'either'; place:PlaceId; radius?:number; mode?:'foot'|'vehicle'|'van'|'any'; timer?:number}
 | {kind:'talk';   lead:LeadId; npc:NpcId; place:PlaceId; dialogue:DialogueId}   // choices live in dialogue nodes
 | {kind:'drive';  lead:'raul'; route:PlaceId[]; vehicle:'van'|'loaner'|'any'; tail?:{gap:number; lose:number}; timer?:number}
 | {kind:'walk';   lead:LeadId; route:PlaceId[]; escort?:NpcId}                  // on foot through the grounds or the trail
 | {kind:'switch'; to:LeadId}                                                    // "switch to Raul" beat
 | {kind:'parallel'; raul:Step[]; samantha:Step[]}                               // two-person missions; joins when both finish
 | {kind:'beat';   text:TextId; seconds:number; effects?:Effect[]}                // calls, headlines, rewinds
type Effect = {trust:number}|{van:number}|{recognition:number}|{flag:Flag}|{hour:number}|{rewind:number}|{cash:number}|{closures:Day}|{vehicle:'van'|'loaner'}|{place:{lead:LeadId;at:PlaceId}}
```

### State

```ts
interface DetourState {
  version: 1
  mode: 'off'|'on'                       // 'off' = back to Rowan and Drew; nothing drawn
  mission: number                        // 0..8 = current, 9 = finished
  cursor: {raul: number; samantha: number}  // step index per lead (needed for parallel blocks)
  node: number                           // dialogue node in progress (resumable)
  completed: number[]                    // mission indices, each paid once
  active: LeadId
  leads: Record&lt;LeadId, {x:number; z:number; yaw:number; health:number; inVan:boolean}&gt;
  companion: 'follow'|'stay'             // Meet Up
  trust: number                          // Maya, 0..100, starts at 50
  van: {x:number; z:number; yaw:number; condition:number; lost:boolean}  // condition = 100 - damage
  recognition: number                    // 0..100 ("recognized in the van")
  flags: Flag[]                          // closed enum: 'wrongVanWaited'|'wrongVanService'|'scoutedReconnect'|'toldVendors'|'mayaUpdatedSat'|'mayaUpdatedSun'|'loanVerified'|'missedTrail'|…
  ending: ''|'keys'|'bill'
  timer: number
  elapsed: number
}
```

**Engine API (`DetourCampaign`).**
- `load(raw)`, `save()`, `view(actor)`
  - `view` returns objective text id, prompt, target, lead and `canSwitch`.
- `update(dt, actor)` and `interact(actor)`, which return `DetourEvent[]`.
- `choose(index)`, `switchLead(health)`, `meetUp()`, `onRespawn(reason)`, `onVanDamage(d)`, `onRecognitionTick(dt, ctx)`.
- `snapshot()`, `fromSnapshot()` and `applyIntent(pid, intent, poseOf)` for online play.
- Events are `toast`, `dialogue`, `cash`, `teleport`, `spawnVehicle`, `closures`, `hour`, `ring` and `result`. `game.ts` carries them out through a bridge. The engine never touches the game directly, which mirrors how `planningResult()` consumes `PlanningResult`.

**Rules taken from the spec**

| Rule | How it works |
|---|---|
| Free-roam switching | Unlocks when `completed.includes(2)` (mission 3). Before that, each mission's `lead` decides who you play. |
| In-mission switching | `canSwitch` is true only inside a `parallel` block where both leads have an unfinished step, or at a `switch` beat. |
| Wrong Van (mission 5) | "Wait for Maya" sets `trust +15` and `loanVerified` (recognition halved). "Service exit" sets `trust -25` and `wrongVanService`. |
| Van care | At the end of each mission: condition ≥ 70 gives `trust +5`; ≤ 30 gives `trust -10`. |
| Keeping Maya in the loop | Optional Saturday and Sunday check-in texts (Detour phone app) give `trust +5` each. |
| Ending | `keys` if `trust &gt;= 55 &amp;&amp; van.condition &gt;= 40 &amp;&amp; !(wrongVanService &amp;&amp; trust &lt; 70)`, otherwise `bill`. Both endings close with Samantha's breakfast exchange ("Walking distance."). The thresholds are constants in `campaign.ts`. |
| Recognition | From mission 3 onward, being in the van inside a `staffZone` adds about 6 per second; being parked or on foot removes about 10 per second; `loanVerified` halves the rise. At 60 or more, gate steps refuse Raul, and the alternate route is "switch to Samantha, volunteer desk, get permission" (a `when` guard on the step). |
| Plan fails | `onFail` targets: |
| | - Mission 6 timer runs out: `missedTrail`, and the next meeting point becomes `trailFallback`. |
| | - Van wrecked (condition 0) or abandoned (more than 250 m away for 60 s): if `trust &gt;= 40`, a loaner `Courier` appears at the garage; otherwise Raul goes on foot or by bike. |
| | - Busted or Wasted (hooked into `respawn()`): restart from the last checkpoint step. |
| | Every path reaches mission 8. |
| Days | Each mission sets a day and an hour: Friday 21.0 (mission 2 rewinds by 0.33 h), Saturday 9.5, Sunday 17.5. In free roam, the day is the day of the next mission. |

**Save and migration** (`save.ts`)
- Stored under `regional.detour = {version:1, …}`.
- `decodeDetour` behaves like `decode()` in `src/systems/regionalStory.ts`: every number is clamped, unknown flags are dropped, an unknown version starts a fresh campaign, and a step index outside the mission is reset to that mission's checkpoint.
- `migrateDetour(raw)` is a version switch so a future v2 can upgrade v1.
- `game.ts` keeps a `detourRaw: unknown` copied from `data.regional.detour` in `start()`. `store()` writes `detour?.save() ?? detourRaw`. This way a save that has never loaded the lazy module still keeps the campaign blob intact.
- Old saves have no `detour` key, which reads as "not started".

## 2. The two leads, switching and Meet Up

**Appearance.** Extend `LeadAppearance` with optional fields: `skin?`, `hair?`, `hairStyle?: 'cap'|'short'|'long'`, `height?`. When these are absent, Rowan and Drew render pixel-identical to today.
- **Raul:** `skin 0xa16c4e`, `hair 0x1b1715`, `hairStyle 'short'`, `height 1.06`, slate-blue overshirt `0x3f5a78`, khaki trousers `0x6b6250`.
- **Samantha:** `skin 0xb98260` (both skins come from the existing `skins` palette in `src/entities/ped.ts`; Raul's is a touch darker), `hairStyle 'long'`, dark brown `0x34241a` (colour to confirm with Rahul), `height 0.93`, teal festival-volunteer vest over a long-sleeve top, jeans.
- Put both appearances in a tiny `src/entities/leadLooks.ts` (about 30 lines) that the main bundle and `remoteView` can import without pulling in the campaign text.

**Rendering changes**
- `PlayerGait.draw` (+30 lines): if `hairStyle` is set, skip the cap parts and draw a hair "round" over the head. For `long`, add two or three `box` hair panels behind the shoulders that swing with `sway` and `swing` ("flowing"). Use `box`/`round` only, never `cloth`.
- `Ped.draw` (+20 lines): the same hair branch, and use `heroAppearance.skin` when present.
- `Models.at()` (+6 lines): add an optional `scale` (a `root.scale` set). Use it uniformly for `Ped`; for gait rendering scale Y only, so world-space foot placement stays correct.
- Add `Models.remaining(shape)` so the festival scenery can stop cleanly before the batch capacity throw.

**Switching**
- `chooseLead()` in `game.ts` becomes `if(detour?.owns()) detour.switchLead() else` (existing code).
- `owns()` is true when the campaign is on and free-roam switching is unlocked or a switch beat is active.
- The runtime swaps the player's pose with the other lead's stored pose (`foot(x,z,yaw)`), swaps health, and calls `player.setLeadAppearance(leadLooks[id])`. "You take over wherever the other character is."
- If you switch away while driving: brake the van, keep `occupied=true`, and record `leads.raul.inVan` (that lead is not drawn). Switching back calls `ride(van)`.

**Controls**
- Keyboard: J switches (as today); I toggles Meet Up. I is currently unbound; Q and Z are taken by online, X by aiming.
- Gamepad (`src/core/gamepad.ts`, +25 lines): add hold detection for button 15 (D-pad right).
  - Holding for 250 ms or more calls `action('CrewWheel')`. That opens a small wheel with "Switch" (default) and "Meet Up"; D-pad up/down cycles; releasing confirms.
  - A quick tap does nothing. Add "Hold D-pad right · Switch" to the controls page text in `src/ui/index.ts`.

**Meet Up companion** (`src/entities/companion.ts`, about 150 lines)
- `Companion extends Ped` with `hero=true` and the other lead's look, drawn with `Ped.draw` into `box`/`round`. This deliberately avoids `cloth`, whose 48 slots a second gait rig would fill completely.
- **Follow:** steer toward a point 1.8 m behind the player, walking up to 7 m/s, using `grid.moveCircle` and the detour barrier grid.
- **Ride together:** if the player enters a vehicle with the companion within 8 m, the companion is hidden as a passenger and exits with the player.
- **Food stops:** inside a food venue (Ozark Coffee, Hwy 71 Diner) or near a festival food truck while following, the companion says one line from `meetUpTalk[lastMission]` plus `regionalStory.bond('hangout')`.
- **Split:** `stay` leaves the companion where you left it, so you can set up two starting positions.
- Contact-shadow capacity is +2 (companion and campaign van) at line 555.

**Reserved vehicle.** Pre-allocate `const campaignCar=new Vehicle(traffic.cars.length);traffic.cars.push(campaignCar)` next to `raceCar` (2 lines; inactive by default, so no cost).
- Maya's van is `campaignCar.place('Wagon', …)` with a fixed paint, labelled "Maya's van" on the HUD.
- The loaner is the same slot as `'Courier'`.
- No new vehicle kind is needed, so `VEHICLE_KINDS` and the physics specs stay untouched.

## 3. World additions with zero new draw calls

Keep everything out of `City`/`Fabric`. Use two runtime modules, both in the lazy chunk.

**`src/world/detourFestival.ts` (about 380 lines)**
- `FestivalDressing.draw(models, camera, visible, day, missionCtx)` is called from `game.ts` `draw()` right after `crowds.draw`, so it shares the same `models.begin`/`finish` pass.
- It uses only `box`, `round` and `lamp` parts; all three are already visible in both baseline scenes.
- Distance culling: dressing within 140 m (90 m in software mode) and frustum-tested per cluster. Budget at most 450 `box` + 60 `round` + 40 `lamp` instances, checked against `models.remaining()`.
- When the mode is off, nothing is called.
- Contents:
  - Stalls: 2.6 × 2 m counter, canopy and two posts, about 9 boxes each.
  - Banners: coloured box strips on existing lamp-post positions, no text.
  - String lights on Friday: `lamp` bulbs.
  - Barricades: striped boxes plus an orange diamond.
  - Food trucks: box bodies, labelled "food truck" or "cafe cart" only in dialogue.
  - Maya's Garage: about 35 boxes plus a roller door.
  - Loading-bay dock.
  - Roadside assistance booth and utility cart.
  - Volunteer check-in desk with tent.
  - Fence panels on the greenway.
  - Festival crowds: a `visitors` list per day in the `crowdLocations` pattern from `src/world/regionalCrowds.ts`, drawn with `Ped`-style boxes.

**`src/world/detourBarriers.ts` (about 90 lines)**
- `setBoxes(boxes)` builds a small `SpatialHash` for closures and campaign buildings.
- On foot, `game.ts` chains `barriers.moveCircle` after `grid.moveCircle` (line 849) and `barriers.resolve` in `exitVehicle`/`clearResumePose`.
- Physics: add `RemasterVehiclePhysics.setExtraObstacles(boxes)` (+25 lines). It removes the previous handles with `world.removeCollider`, creates fixed cuboids, and registers them in `obstacleHandles` so they count as walls.
- Traffic: add `closed?:boolean` to `Lane` plus `RoadGraph.setClosed(edgeKeys)` (+8 lines). `next()` and `nearest()` skip closed lanes; `Traffic.update` respawns any agent that is on a closed lane (+4 lines).

### Places (verified: no building overlap, road distance as listed)

| Place | Coordinates | Notes |
|---|---|---|
| Case pickup ("near the Square") | (-22, 44.5) | Central Ave north sidewalk (curb at z 42, buildings start at z 46.5) |
| Maya's Garage | centre (300, 184), footprint 18×14, door N (300, 177), van bay (300, 172) | Clear 18×14; 13.5 m to Cedar Street (z=166, edge `36:166&gt;175:166` continues east); 125 m from contract routes; houses at (277,190) and (326,188) do not overlap |
| Festival grounds | Square (0, 2) plus Lawrence Plaza paving (109, -130), 71×35 | Stage/light booth at (136, -128), east of the fountain jets at x 98-119 |
| Volunteer check-in desk | (78, -120) | Lawrence Plaza west end; 18 m off road |
| Festival dispatch tent (mission 2) | (20, -28) | SE turf of the Square |
| Loading bay | (487, 545), apron (487, 552) | Clear; 9.5 m to 8th Street (z=559); east of 8th Street Market (x ≤ 480.5); about 48 m from `fleetBuyer` (440, 547), so prompts don't overlap |
| Satellite lot | Home Office lot (-556, 374), 130×17 | Existing painted lot in `City.districts()` |
| Roadside assistance booth | (-482, 382) | 15.5 m off road |
| Lot exit / utility cart block | cart at (-478, 374), exit to street x=-460 at (-462, 374) | |
| Service exit | gate (-623, 374), then across the lawn to street x=-710 | Off-road grip already applies |
| Greenway meet (mission 6) | (60, 262) | Between greenline nodes (57,275) and (72,184) |
| Closed trail exit and fence | Cedar Street crossing (72.5, 166); fence across the exit at z ≈ 172 | Raul's van visible at (82, 166) |
| Trail/road reconnect (new pickup) | Birch Street crossing (74.3, 103) | `scoutedReconnect` is set by passing within 10 m in free roam after mission 3 |
| Trail fallback (missed pickup) | Main Street walk (46.6, 20), on `greenwayDetour` | |
| Festival board / organizer | courthouse west face (52.5, 4) | Courthouse is centred at (81.7, 4), 55.6 m wide |
| Mission 9 finish | van bay (300, 172); Samantha waits at (306, 172) | |

`trailCrossings` is computed in `places.ts` from `greenwayPoints` and street edges. A unit test asserts each crossing lies on both a trail and a street.

### Road closures by day

Vehicle barricades go across the carriageway at each intersection mouth; sidewalks stay open.

| Day | Closed segments (edge keys in `mapData` `x:z` form) |
|---|---|
| Friday (setup) | Main Street `36:-36&gt;36:36` |
| Saturday (market) | Square block: `-36:36&gt;36:36` (Central Ave), `-36:-36&gt;36:-36` (North Square), `-36:-36&gt;-36:36` (West Square), `36:-36&gt;36:36` (Main St); plus the greenway Cedar Street exit fence during mission 6 |
| Sunday (closing) | Saturday's set (without the fence), plus Central Avenue `36:36&gt;175:36` and street z=-83 `36:-83&gt;175:-83` |

**Closure guards**
- Closures apply only while the mode is on, `!activities.active` and `!raceReturn`. Starting a contract lifts them with the toast "Festival crew opened the barricades for your delivery". The Market Express and heist routes in `contractRoutes` cross the Square streets.
- On Saturday and Sunday, move the starter Courier (`traffic.cars[12]` at (2,33)) and any saved vehicle pose inside a closure to `closures.exitPoint()`, so nobody is boxed in.

## 4. Online: running the campaign in a lobby

**Model**
- The host's `DetourCampaign` is authoritative and progresses the host's own save.
- With two crew members, one plays Raul and the other Samantha. The guest runs a read-only mirror built with `DetourCampaign.fromSnapshot`. Text comes from the guest's own copy of `missions.ts`/`dialogue.ts`, keyed by id, so there is still no free text on the wire.
- Solo in a lobby, or offline, uses switching plus the AI companion.
- Extra lobby members see a status line only ("Crew run: Wrong Van") and free-roam as normal.

### Protocol: bump `PROTOCOL_VERSION` to 3

Extending `LEADS` to four entries would fail every `d` message on a v2 client, so a clean 4001 version close is the safer break. Tests should read the constant instead of using literals.

```ts
export const LEADS = ['rowan','drew','raul','samantha'] as const
export const STORY_ACTS = ['arrive','talk','choose','ready','seat','release'] as const
export type StoryWire =
 | {k:'snap'; s:number; run:number; mi:number; st:number; st2:number; nd:number; day:number;
    seat:[number, number]; fl:number; tr:number; van:number; rc:number; tm:number; end:number}
 | {k:'act'; s:number; run:number; mi:number; st:number; a:number; c?:number; ld?:number}
```

Ranges for `snap`:
- `s`, `run`: 0..2^31
- `mi`: 0..9; `st`, `st2`, `nd`: 0..63; `day`: 0..2
- `seat`: player ids 0..255 (0 = AI or host switching)
- `fl`: 0..2^20 bitfield; `tr`, `van`, `rc`: 0..100; `tm`: 0..900; `end`: 0..2

Ranges for `act`: `a` indexes `STORY_ACTS`; `c` 0..3; `ld` 0..1.

- Client message: `{t:'story', m:StoryWire}`. Server message: `{t:'story', p:number, m:StoryWire}`.
- Add `parseStory()` beside `parseCoop()` (+90 lines in `src/online/protocol.ts`). Every field is a range-checked integer, unknown fields are dropped, and the only string is `k`.

### Server (`server/src/lobbyCore.ts`, +25 lines)

```ts
case 'story': {
  if (!take(r.buckets.story, RATE.story, now)) return this.strike(r)
  if (m.m.k === 'act') { if (this.meta.host === pid) return; const host = this.conn(this.meta.host); if (host) this.sink.send(host, {t:'story', p: pid, m: m.m}); return }
  if (this.meta.host !== pid) return
  return this.broadcast({t:'story', p: pid, m: m.m}, pid)
}
```

- `RATE.story = {capacity: 8, perSecond: 3}` in `src/online/tokenBucket.ts`.
- In rehydrate, add `record.buckets.story ??= bucket(RATE.story, now)` (same pattern as line 84), so records from a hibernated lobby keep working.
- No storage writes, which keeps the free-plan budget.
- The existing 2 KiB attachment test still covers the extra bucket.

### Host validation (`net.ts` `validateIntent`, pure)

| Check | Rule |
|---|---|
| Stale | `run`, `mi` and `st` must match the sender's seat cursor; otherwise drop |
| `arrive` / `talk` | Uses the guest's server-clamped pose from `session.players.get(p).pose`; must be within radius + 3 m; vehicle state taken from `k` |
| `choose` | `c` must be less than the option count, and the current node must belong to the sender's lead (only Raul's seat can make the Wrong Van choice) |
| `ready` | Join or switch beats |
| `seat` / `release` | Claim or free a lead; the host rebroadcasts `seat` |
| Rate | The host also caps 4 acts per second per guest |

**Snapshot timing.** Snapshots go out on change, every 2 s, and on a `join` event. That is about 250 bytes, well under the 1024-byte client limit.

**Client glue**
- `src/online/storyLink.ts` (about 150 lines) lives in the online chunk and is used by `runtime.ts` `crew()` alongside the heist.
- `session.ts` +10 lines handles `case 'story'`.
- `GameBridge.story()` (+15 lines in `src/online/bridge.ts`) returns `{campaign, seatLead, onSnap, onIntent}` or null.
- `remoteView` uses `leadLooks[LEADS[p.l]]`.

**Chase.** The tail-car pursuer runs locally on whichever client drives the van; the host only checks arrival at the destination pose. The tail car is a non-police `Sprint` that never rams. If it stays within 6 m for 4 s, the result is "they got a clear photo": recognition +20, no failure.

**Edge cases**
- Guest leaves: the seat is freed, and the host continues solo with the AI companion at the guest's last pose.
- Host migration: the new host gets "Crew run paused (host left)", plus an option to continue it as a run that is not saved.

**Safety**
- The wire carries no cash, health or stars.
- Each client pays its own fixed mission reward. A guest is paid once per mission per local save (`detour.crewCredits`).
- Wanted levels and police stay per player. Safe zones apply as they do now.
- `docs/ONLINE.md` gets a "Story crew runs" section.

**Other online storylines (optional, needs Rahul's sign-off).** The phase-6 brief asks for "several" online plots. The step-graph engine can run two or three short two-player side jobs over the festival weekend as data only (for example "Lights Check" and "Lost Badge"). Treat these as a stretch; Rahul's spec comes first.

## 5. Single-player access (lazy loaded)

**Main bundle additions (about 2 kB total)**
- `src/ui/index.ts`: a `story` menu page linked from home ("The Bentonville Detour"), with Start story / Continue story buttons sending `action('detour','start'|'continue')`. If there is no session yet, it runs `start(!!readSave())` first.
- `game.ts` `fieldApps`: a `{id:'detour', code:'STORY', title:'The Bentonville Detour'}` app. Its `view()` delegates to the runtime when loaded; otherwise it shows "Start the story", which triggers the import.
- Auto-load: `start()` imports the module when `regional.detour?.mode==='on'`.
- A `loadDetour()` function written like `openOnline()`, plus about 8 hook calls, each guarded with `detour?.`:
  - `tick`, `draw`, `refreshHud` (objective/prompt/target override placed after the activities checks)
  - the F key (story interact before the relay), `chooseLead`, `respawn`, `store`/`start`
  - `exitVehicle`/`ride` (van tracking)
- Total about +70 lines in `game.ts`. All rules stay inside the runtime.

**Lazy chunk**
- `src/systems/detour/runtime.ts` (about 420 lines) implements `DetourRuntime` against a `DetourBridge` interface declared types-only in `src/systems/detour/bridge.ts`. The bridge exposes pose, foot/ride/teleport, cash, toast, ring, hour, waypoint, the models/camera draw hook, barriers, the graph closure setter, modal open/close and `campaignCar`.
- `src/ui/detour.ts` (about 260 lines) plus `detour.css` (about 120 lines): a dialogue/choice card using the `oz-veil` class (so gamepad focus navigation works unchanged), an incoming-call style for the organizer, and the crew wheel. In `key()`, Escape with `modal==='detour'` goes to `detour.closeDialog()`.
- Expected chunk size: about 75 kB raw / 22 kB gzip.
- `?verify` sets `window.__detour = {state, fixture(mission, step, vars), choose, switch, meetUp, places, closures, draws}`, mirroring `window.__online`.

## 6. Tests

**`tools/detour-campaign.test.mjs`** (about 400 lines, node:test plus esbuild)
- Play all 9 missions in both endings by driving `interact`/`update`/`choose` with actors placed at `places`.
- Mission 1 can only be Raul, mission 2 only Samantha; switching unlocks after mission 3.
- Within a `parallel` block, `canSwitch` is true only while both leads have work left.
- Trust arithmetic for "wait" vs "service exit" and van care.
- Endings: wait + good van gives `keys`; service exit + damage gives `bill`. Test the boundary values around 55/40.
- Recovery: an expired mission-6 timer leads to `trailFallback`; the van at 0 leads to the loaner if trust ≥ 40, else on foot; all paths still reach mission 8.
- Rewards are paid exactly once, including after reload.
- Save/load mid-mission keeps the same step, node, timer and lead poses through a JSON round trip.
- Migration: `null`, `{}`, an unknown version, out-of-range step and mission, a NaN timer, unknown flags.
- A save with no `detour` key round-trips through the `game.ts` passthrough (test `decodeDetour` plus the store contract).

**`tools/detour-world.test.mjs`**
- Every place: `buildingNear` false, and `roadDistance` in the expected band.
- Trail crossings sit on both a trail and a street.
- Closures never sit on a `contractRoutes` segment while a contract is active.
- `FestivalDressing` with a real `Models` and three `Scene`: no new meshes, only `box`/`round`/`lamp` instance counts change, nothing is drawn when the mode is off or when far away, and capacity never throws.
- `RoadGraph.setClosed` stops traffic from routing onto closed lanes.

**`tools/detour-online.test.mjs`**
- Host engine plus guest mirror over a loopback.
- Intents rejected for: wrong seat, stale step, too far away, bad choice index, wrong lead's choice.
- Guest payout happens once.
- Snapshots carry no cash, health or stars fields.

**Extend existing online tests**
- `tools/online-protocol.test.mjs`: `parseStory` ranges and dropped fields; v3 constant.
- `tools/online-lobby.test.mjs`: `act` goes to the host only, with `p` stamped; a non-host `snap` is dropped; the rate limit strikes; rehydrate fills the bucket.
- Add a line to `tools/coop.test.mjs` if `CoopMessage` changes.

**`tools/verify-detour.mjs`** (Playwright, `?verify`, SwiftShader)
- Starts the story from the menu and checks the module loads.
- Plays missions 1-3 for real: `travel` to each target, press F, pick choices through the DOM, press J at the switch beat.
- Fixtures jump through missions 4-9 (`__detour.fixture`) to test the Wrong Van choice both ways.
- Mission 6: the fence blocks Samantha; switch; drive the van to (74.3, 103) with `__game.drive`; switch back.
- Both endings.
- Reload mid-mission and use Continue.
- Lead appearance check through `__game.regional()` plus a screenshot.
- Barricade collision at a Saturday closure.
- External-request count of 0 (via `observe`).

**Draw calls**
- In the same session: `look(7,33,-Math.PI/2)` with the campaign off, record `draws`; then switch the Saturday fixture on and assert `draws` is unchanged.
- The same in a `vantage('chase')`-style night/rain scene.
- Also run the standard `node tools/perf.mjs` and confirm 49 quiet / 58 heavy (its fresh game has the campaign off).

**Bundle check**
- After `npm run build`, scan `dist/assets/index-*.js`. It must not contain mission-only strings such as `Eli Mercer` or `Walking distance`, and its size must stay under the 600 kB `chunkSizeWarningLimit`.

**`tools/verify-online.mjs`**
- Two browsers: claim Raul and Samantha seats, both arrive at the garage for the mission 3 regroup, and the guest's objective text updates.

## 7. Player-facing strings for the content audit

All of these go into `CONTENT_AUDIT.md` and must pass the `pressure-matrix.mjs` scan.
- Mission titles (the nine from the spec) and objective lines.
- Dialogue trees and choice labels (organizer, dispatcher, volunteers, three vendors, Eli, Maya, former dispatcher, board).
- Incoming-call screens and texts (organizer call, Samantha's "keep driving", Maya check-ins).
- Headlines and feed posts. Reuse the existing fictional outlets Loopster, The Porch Report and TownLoop; the edited loading-bay footage is described without any crime glamour.
- HUD prompts and toasts (switch, Meet Up, recognition notices, barricade notices, "they got a clear photo").
- Festival dressing labels. Food is cafes, food trucks, a bakery, kettle corn, tamales, lemonade. Never "beer garden" or "drinks tent"; the closing show has "lights" and "music".
- Ending dialogue: keys vs repair bill, and "breakfast… Walking distance."
- Menu, phone and controls text ("Hold D-pad right · Switch", "I · Meet Up").
- Original names: festival name, vendor names, organizer name.

Authoring watch-list for the scanner: don't use "shoot" or "shooting" for filming (write "filming" or "recording"); avoid "kill", "hell", "high on", "drunk", "casino" and "gun".

## 8. Risks and how to avoid them

| Risk | Mitigation |
|---|---|
| Main bundle (about 600 kB) | Only types and about 2 kB of glue are statically imported. Campaign data, engine, scenery, companion, UI and CSS sit behind `import()`. `leadLooks.ts` is tiny. The build-scan test stops campaign text leaking into the main bundle. |
| Draw calls (49/58, measured at the Square) | Nothing goes into `Fabric`. Scenery uses only `Models` box/round/lamp, which are already visible. The mode-off path does nothing. A same-session draw comparison in the verify script plus the dressing unit test. |
| `cloth` batch has 48 slots | The companion and remote leads use `Ped` box drawing. Hair uses `box`/`round` only. `models.remaining()` guard. |
| `game.ts` complexity | Every rule lives in `detour/campaign.ts` and `runtime.ts`. `game.ts` gets single `detour?.` hook calls and no new long lines of logic. |
| Closures trapping vehicles or breaking contracts | Closures are lifted during contracts and races; vehicles and resume poses inside a closure are relocated to `exitPoint()`; sidewalks stay open; traffic lanes are marked closed. |
| Rapier collider churn | Rebuild only when the day or mode changes (at most a few times per session). |
| Online incompatibility | Protocol v3 bump. Server routing mirrors `coop`. The bucket backfill on rehydrate. No storage writes. |
| Save safety | Additive `regional.detour` key, passthrough when the module isn't loaded, defensive decode, a migration switch. |

## Needs Rahul
- **Mercer.** The villain shares a surname with the existing "Rae Mercer" contact: keep it, or rename one of them?
- **Names.** The festival name, the organizer's name and three vendor names are needed. The spec leaves these open.
- **Samantha's hair colour.** The spec only says "long flowing"; the plan uses dark brown as a placeholder.
- **Ending thresholds.** Trust ≥ 55 and van condition ≥ 40 are my proposal.
- **More online stories.** Whether to add two short extra online side stories, or ship the Detour alone for phase 3.

### Critical Files for Implementation
- /home/user/Bentonville-Theft-Auto-BTA-/src/game.ts
- /home/user/Bentonville-Theft-Auto-BTA-/src/systems/regionalStory.ts
- /home/user/Bentonville-Theft-Auto-BTA-/src/entities/playerGait.ts
- /home/user/Bentonville-Theft-Auto-BTA-/src/online/protocol.ts
- /home/user/Bentonville-Theft-Auto-BTA-/server/src/lobbyCore.ts
