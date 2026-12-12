# The Bentonville Detour

The Bentonville Detour is the main story of Bentonville Getaway 6ix. Raul and Samantha have one
festival weekend to untangle a rerouted delivery and set the record straight. Raul knows the
roads and the delivery workers. Samantha knows the festival staff and the vendors. Rahul
Viswanath wrote the campaign outline. [Owner story spec](STORY-BENTONVILLE-DETOUR.md)

## Start and continue

A new game opens the introduction and the nine-mission campaign. Continue resumes the saved
session. Choose **Explore in free roam** on the title screen to open regular Bentonville and
keep the saved Detour journal.

While playing the campaign, open **The Bentonville Detour** in the field phone to start the
next mission, mark the current objective, check recognition and van condition, or return to
regular free play. The phone and HUD tell you which lead belongs at the next objective.
Walk into route markers and use the interact prompt for conversations and choices.

| Input | Action |
| --- | --- |
| F / B | Interact at the current objective or speak to a story contact |
| E / LB | Enter or exit a nearby vehicle |
| J | Switch leads when the story allows it |
| I | Toggle **Meet Up** or **Split up** in campaign free roam |
| H / Hold D-pad Right / Crew on touch | Open the crew wheel. Choose **Switch** or **Meet Up**. On controller, use Up/Down and press A to confirm. |
| U / D-pad Up | Open the field phone when it is safe to use |

**Meet at the Shop** unlocks free-roam switching. When you switch, you take over at the other
lead’s saved position. **Meet Up** brings the other lead along when playing solo. They can walk
with you, ride as a passenger when nearby, and comment when you stop near food. **Split up**
leaves them where you parted. Some campaign steps switch automatically. The Cedar pickup
asks you to make both switches yourself when you play alone.

## Story scenes and characters

The Friday introduction starts with the Square before the festival opens. It moves to Raul
and Samantha near Torres Repair, where Maya offers the van for the evening’s final pickup.
The conversation leads into **Last Pickup**. During the weekend, story scenes use in-engine
camera framing and playable handoffs. The moving intro shots respect the system's reduced
motion setting.

Raul grew up riding along on parts runs out of Springdale. He wants to build a delivery route
with customers who can count on him. Samantha grew up helping people check in at school
fairs in Rogers. She wants to run a festival where the people doing the work have a say. The
two met at a rehearsal in Bentonville when a cart got stuck and Samantha brought volunteers
over to help. Their conversation at Maya's workbench and their field phone notes add to that
history as the weekend unfolds.

Pause and open **Characters** to read Raul, Samantha, and Maya's profiles. More cast members
and notes appear as you finish missions. In the Detour app on the field phone, **Calls & texts**
shows the story's call and text history as you unlock it. The mission conversations and
in-world calls use authored dialogue.

### Voices and subtitles

**Story voices** in Settings controls campaign speech independently of the vehicle radio.
Each scripted exchange has on-screen text. Every spoken line has a recorded clip (one small MP3
per line in `public/voices/`, loaded only when the line plays, with the next line loaded early).
Where a clip is missing or cannot play, the voice director falls back to locally installed
English speech voices where the browser allows playback. Use **Replay voice**
if the browser asks for a direct tap or click. Captions stay available on devices without
a local English voice. The director uses
different speaking rates and pitches for the cast. Available voices depend on the device.
If the device has no compatible voice, follow the subtitles and use the usual dialogue
controls to continue.

The `DetourRecordingPlayer` adapter in `src/systems/detour/voices.ts` allows a build
to supply recorded dialogue by cue ID. It returns whether it started a clip and receives
an abort signal when the line is replaced or closed. The current story uses on-device speech
and its original scripts. [Campaign credits](../CREDITS.md#the-bentonville-detour)

## Festival weekend

| Day | Mission | Lead and objective |
| --- | --- | --- |
| Friday | 1. Last Pickup | Raul borrows Maya’s van, collects a sealed case and follows the changed route to a loading bay. Nora’s call and the camera at the handoff send him back through the side streets with the case. |
| Friday | 2. The Other End of the Call | Samantha rewinds twenty minutes, checks the three changed dispatches with festival volunteers and reaches Raul before the handoff. |
| Friday | 3. Meet at the Shop | Both leads regroup at Torres Repair. Samantha and Nora open the case and compare payment records while Raul explains the van and the misleading clip. |
| Saturday | 4. Market Morning | Samantha talks to Rosa, Ada and Wes, compares their invoice copies, gives each a choice about speaking to the board and traces the transfers to Crestline Staging. |
| Saturday | 5. Wrong Van | Raul gets Maya’s signed loan slip at the satellite lot. Wait for Maya to clear the main exit or leave through the service gate. The choice affects her trust. |
| Saturday | 6. The Long Way Around | Samantha meets Jules on the greenway. The Cedar exit is fenced, so Raul drives around to Birch and Samantha guides Jules to the open pickup. |
| Saturday | 7. What We Signed | Raul explains his role in the original approval. Samantha shares the original schedule with Nora and collects Rosa’s timestamped payment message. |
| Sunday | 8. Closing Time | Raul meets Eli at the loading bay while Samantha gets records to the board. Raul crosses town as Samantha obtains permission and gathers the vendors willing to speak. |
| Sunday | 9. After the Lights | Samantha hears the correction and cues the manual lights. Raul returns to Maya’s shop. Maya offers keys or a repair bill, and the couple makes plans for breakfast. |

### Choices and recovery

- Check in with Maya once on Saturday and once on Sunday. Van care, the lot choice and the
  final inspection carry into her decision. Vendors can choose whether to speak on the record.
- Park and walk to lower recognition. Maya’s signed verification and Samantha’s volunteer
  desk permission can open an easier route. The public walkway stays available if the service
  checkpoint refuses Raul.
- Scout the Birch crossing between missions to discover a shorter route. If Jules leaves the
  timed pickup, the objective moves to the Main Street walk near the Square.
- If the van is lost, Maya may offer a loaner based on trust. The campaign allows continuing on
  foot or by bike when the van is unavailable. The patrol and clinic screens offer
  **Retry checkpoint** during the campaign.
- The mission result shows the actual payout. After a mission ends, use the Detour app to
  start the next one.
- Street barricades change from Friday setup to the Saturday market and Sunday closing.
  The Cedar fence and lot cart appear for their mission beats. Traffic uses open streets,
  sidewalks remain usable, and road barriers lift while other contracts or races are active.

## Play in an invite-only lobby

The host and a friend join the same share-code lobby. From **Crew stories**, the host chooses a
story and the guest selects **Play as Raul** or **Play as Samantha**. The host gets the other
lead. Each player follows their own current objective. The host may complete both roles alone
if a seat is free. Extra lobby members can keep exploring town.

| Crew story | Split responsibilities |
| --- | --- |
| The Bentonville Detour | Work through the nine-mission campaign with a player in each lead seat. |
| Signal at Sundown | Raul brings a spare signal board to the stage. Samantha checks the entrance arrows and brings the plaza count back before the lantern walk. |
| A Map for the Rain | Raul sets up a replacement route board at the Square. Samantha tests the high spur and paved ramp before the pair marks a dry route for Inez. |

If the guest leaves, the host regains both roles. If the host changes, the story pauses and the
promoted host can choose **Continue crew run without saving**. Ordinary host progress in the
main campaign uses their browser’s save. The guest’s story seat and the two side stories run as
temporary sessions. The guest returns to their own game on leaving the story. Ambient actors,
traffic and a lead’s story vehicle are simulated locally. [Online play and parent setup](ONLINE.md)

## Implementation and verification

- `src/systems/detour/` contains the mission graph, original dialogue, role rules, versioned save
  data, voice and camera directors, and co-op snapshot codec.
- `src/online/storyLink.ts` uses `CrewSession` and `CoopTransport` for the two seats. The Worker
  routes bounded preset messages. The host receives the sender’s server-checked position and
  validates the role, current step, objective radius and choice before advancing.
- `src/world/` adds the temporary Rapier and traffic barriers and procedural festival scenery
  using the existing actor render batches. Two new lead appearances use the existing actor rig.

| Verification tool | Coverage |
| --- | --- |
| `node --test tools/detour-*.test.mjs` | Mission rules, branching and recovery, saved progress, lead rigs, alternate streets, dynamic colliders and render batch bounds |
| `node --test tools/online-story.test.mjs` | Story message validation, host routing, seats, stale acts and host transition |
| `VERIFY_RENDERER=swiftshader node tools/verify-detour-opening.mjs` | Production New Game, in-engine shots, local speech requests, saved introduction and vehicle, story phone, Characters, checkpoint retry, crew switch, payouts and both endings |
| `VERIFY_RENDERER=swiftshader node tools/verify-detour.mjs` | Solo browser playthrough, mission switching, saves, physical closures and matched scene render measurements |
| `VERIFY_RENDERER=swiftshader npm run verify:online` | Two-browser story catalog, seat assignment and shared Meet at the Shop objectives |

### Original campaign dressing probe

The solo browser verifier passed 17 checks. Its matched measurements used SwiftShader at
1280 × 720 with 512 × 288 internal rendering, sampling 16 frames per scene and state.

| Scene | Draw calls, off → on | Triangles, off → on | Mean frame time, off → on | p95 frame time, off → on |
| --- | ---: | ---: | ---: | ---: |
| Quiet Square | 49 → 47 | 26,578 → 26,636 | 80.21 → 118.74 ms | 150.1 → 350 ms |
| Fixed rainy chase view | 47 → 44 | 28,514 → 30,720 | 79.17 → 86.46 ms | 266.6 → 166.6 ms |

The rainy probe uses a fixed camera and its own traffic setup. The main `verify:gpu` stress
scene uses staged traffic and has a separate draw-call baseline. Frame times here describe
the local software renderer and a short browser sample on a shared machine. The short timing samples varied across repeated runs. The staged stress probe measured 49 quiet and 58 rainy pursuit draw calls with the campaign off.

### Main story release evidence

| Check | Result |
| --- | --- |
| Client and server typechecks and production build | Passed |
| Full source suite | 466 passed, including 115 online source tests |
| Opening and presentation | 14 browser checks passed |
| Campaign progression | 17 solo Detour browser checks passed |
| Local online | 53 server checks, 23 limits checks and 67 two-browser checks passed |

The reference build was `origin/main` at `7c17bf2`. The campaign build was `3714a32`.
Both ran in Chromium SwiftShader at 1280 × 720 with a fixed 512 × 288 render buffer and the
Performance preset. Each run used three rounds of at least 72 frame intervals. The repeat
ran the campaign build first. In the town scenes, p95 is the median of the three round
percentiles. In the two story checkpoints, p95 uses the pooled frame intervals.

| Scene | Initial mean ms | Repeat mean ms | Initial p95 ms | Repeat p95 ms | Median draws across repeats | Median triangles, repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Quiet Square | 50.9 → 42.1 | 45.8 → 41.6 | 66.8 → 66.7 | 66.7 → 66.7 | 49 → 49 | 26,782 → 26,782 |
| Crystal Bridges pond | 27.4 → 28.5 | 26.9 → 27.6 | 50.0 → 50.0 | 50.0 → 49.9 | 14 → 14 | 15,198 → 15,198 |
| Staged rainy pursuit | 58.1 → 67.7 | 54.5 → 59.5 | 83.4 → 83.4 | 83.4 → 66.7 | 55 → 55 | 32,601 → 32,618 |

| Story checkpoint | Mean ms | p95 ms | Median draws | Median triangles |
| --- | ---: | ---: | ---: | ---: |
| Last Pickup near Maya | 32.3 → 27.2 | 66.6 → 50.0 | 19 → 19 | 5,968 → 5,968 |
| Market Morning at the Square | 45.1 → 45.3 | 66.7 → 66.7 | 48 → 48 | 27,571 → 27,571 |

The quiet Square and rainy pursuit stayed within the first-frame budgets of 49 and 58
draw calls. All five scenes held or improved p95 at the displayed precision. Both pond and
rainy pursuit runs recorded higher mean frame times on the campaign build. Market Morning
held its median and p95 with a 0.2 ms higher mean. These timings are from a software renderer.
The two active story views use the same “Borrow Maya’s van” and Rosa invoice checkpoints
on both builds, with matching positions, camera angles, time and route state.

- [Opening and campaign screenshots](detour-main/detour-campaign.webp)
- [Matched Square, pond and rainy pursuit screenshots](detour-main/detour-before-after.webp)
- [Matched active story screenshots](detour-main/detour-active-before-after.webp)
- [Both endings, with spoilers](detour-main/detour-endings.webp)

**Eli Mercer** is the festival logistics director. **Rae Mercer** is the separate, existing
Motor Works contact. Both original names are retained.
