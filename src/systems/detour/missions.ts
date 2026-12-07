import {DETOUR_NAMES} from './dialogue'
import {DETOUR_STORY_IDS, DETOUR_STORY_TITLES} from './storyCatalog'
import type {Condition, LeadId, Mission, Step} from './types'

type StepOptions = Pick<Step, 'next' | 'onFail' | 'when' | 'otherwise' | 'effects' | 'failureEffects' | 'timer'>

function go(
  id: string, objective: string, lead: LeadId | 'either', place: string,
  mode: 'foot' | 'vehicle' | 'van' | 'any' = 'any', options: StepOptions = {},
): Step {
  return {kind: 'goto', id, objective, lead, place, mode, ...options}
}

function talk(
  id: string, objective: string, lead: LeadId, place: string, npc: string, dialogue: string, options: StepOptions = {},
): Step {
  return {kind: 'talk', id, objective, lead, place, npc, dialogue, ...options}
}

function drive(
  id: string, objective: string, route: readonly string[],
  options: StepOptions & {vehicle?: 'van' | 'loaner' | 'any'; tail?: {gap: number; lose: number}} = {},
): Step {
  return {kind: 'drive', id, objective, lead: 'raul', route, vehicle: 'van', ...options}
}

function walk(
  id: string, objective: string, lead: LeadId, route: readonly string[], options: StepOptions & {escort?: string} = {},
): Step {
  return {kind: 'walk', id, objective, lead, route, ...options}
}

function beat(
  id: string, objective: string, text: string, seconds: number, options: StepOptions & {speaker?: string} = {},
): Step {
  return {kind: 'beat', id, objective, text, seconds, ...options}
}

function change(id: string, to: LeadId, objective: string): Step {
  return {kind: 'switch', id, objective, to}
}

function parallel(id: string, objective: string, raul: readonly Step[], samantha: readonly Step[]): Step {
  return {kind: 'parallel', id, objective, raul, samantha}
}

const {
  raul, maya, garage, organizer, dispatcher, formerDispatcher, eli, contractor, rosa, ada, wes,
  pickupVolunteer, loadingAttendant, deskVolunteer, plazaVolunteer, squareVolunteer, lotAttendant, stageVolunteer, trailSteward,
} = DETOUR_NAMES
const [, signalStory, rainStory] = DETOUR_STORY_IDS
const [, signalTitle, rainTitle] = DETOUR_STORY_TITLES

const clearedGate: Condition = {any: [{flag: 'volunteerPermit'}, {flag: 'loanVerified'}, {not: {recognitionAtLeast: 60}}]}

export const DETOUR_MISSIONS: readonly Mission[] = [
  {
    id: 'last-pickup', title: 'Last Pickup', day: 'fri', hour: 21, lead: 'raul', reward: 400,
    startAt: 'garage', placements: {raul: 'garage', samantha: 'checkIn'},
    steps: [
      talk('borrow-van', `Borrow the van at ${garage}`, 'raul', 'garage', maya, 'loan', {
        effects: [{vehicle: 'van', at: 'vanBay'}],
      }),
      drive('reach-the-square', 'Drive Maya’s van to the pickup near the Square', ['casePickup']),
      talk('collect-case', 'Pick up the sealed case', 'raul', 'casePickup', pickupVolunteer, 'case'),
      drive('head-for-festival', 'Follow the original festival delivery route', ['reroute']),
      beat('route-change', 'Delivery rerouted', 'Delivery update. Take the case to the south loading bay.', 2.6),
      drive('loading-bay', 'Drive to the new loading bay', ['deliveryTurn', 'loadingApron']),
      talk('check-handoff', 'Check the pickup code at the bay', 'raul', 'loadingBay', loadingAttendant, 'loader'),
      beat('organizer-rings', 'Incoming call', 'Nora is calling about the pickup.', 2.6, {speaker: organizer}),
      talk('answer-organizer', 'Answer the organizer’s call', 'raul', 'loadingBay', organizer, 'noraCall'),
      drive('back-street-chase', 'Keep the case and take the back streets toward the shop', [
        'dockRoad', 'southMarket', 'marketBend', 'oldMillTurn', 'cedarTurn', 'garageRoad', 'vanBay',
      ], {tail: {gap: 6, lose: 4}}),
      beat('case-secure', 'Safely back at the shop', 'Raul kept the case. Twenty minutes earlier, across town…', 3.3),
    ],
  },
  {
    id: 'other-end-of-the-call', title: 'The Other End of the Call',
    day: 'fri', hour: 20 + 40 / 60, lead: 'samantha', reward: 360,
    startAt: 'garage', placements: {samantha: 'checkIn'},
    steps: [
      beat('rewind', 'Friday · Twenty minutes earlier', 'Samantha is checking in the last festival deliveries.', 2.5),
      talk('review-reroutes', 'Review the three route changes at check-in', 'samantha', 'checkIn', deskVolunteer, 'checkIn'),
      talk('plaza-volunteer', 'Ask Ben about the change slips', 'samantha', 'plazaVolunteer', plazaVolunteer, 'plazaVolunteer'),
      walk('cross-grounds', 'Walk from the plaza to the Square', 'samantha', ['squareVolunteer']),
      talk('square-volunteer', 'Read Priya’s original dispatch folder', 'samantha', 'squareVolunteer', squareVolunteer, 'squareVolunteer'),
      talk('find-dispatcher', 'Find the dispatcher who approved the changes', 'samantha', 'dispatchTent', dispatcher, 'theo'),
      talk('call-raul', 'Call Raul before he hands over the case', 'samantha', 'dispatchTent', raul, 'samanthaCall'),
    ],
  },
  {
    id: 'meet-at-the-shop', title: 'Meet at the Shop', day: 'fri', hour: 21.33, lead: 'samantha', reward: 450,
    startAt: 'garage', placements: {raul: 'vanBay'},
    steps: [
      parallel('regroup', `Regroup at ${garage}`, [
        talk('raul-garage', 'Check in with Maya at the van bay', 'raul', 'vanBay', maya, 'garageRaul'),
      ], [
        talk('samantha-garage', 'Bring the desk copies to Maya’s shop', 'samantha', 'garage', organizer, 'garageSamantha'),
      ]),
      talk('open-case', 'Open the case with Nora and Samantha', 'samantha', 'garage', organizer, 'openCase'),
      beat('two-leads', 'Both leads are ready', 'Raul will sort out the van. Samantha will follow the records. You can switch between them in free roam.', 3.8),
    ],
  },
  {
    id: 'market-morning', title: 'Market Morning', day: 'sat', hour: 9.5, lead: 'samantha', reward: 480,
    startAt: 'square',
    steps: [
      beat('market-opens', 'Saturday · The market opens', 'The Square is open on foot. Ask the vendors what they actually invoiced.', 2.7),
      talk('rosa-invoice', `Ask ${rosa} about the missing payment`, 'samantha', 'rosaStall', rosa, 'rosaInvoice'),
      talk('ada-invoice', `Ask ${ada} for a copy of her invoice`, 'samantha', 'adaStall', ada, 'adaInvoice'),
      talk('wes-invoice', `Ask ${wes} to trace the transfer number`, 'samantha', 'wesStall', wes, 'wesInvoice'),
      talk('compare-invoices', 'Show Nora where the transfers went', 'samantha', 'checkIn', organizer, 'marketOrganizer', {
        effects: [{flag: 'organizerBriefed'}],
      }),
    ],
  },
  {
    id: 'wrong-van', title: 'Wrong Van', day: 'sat', hour: 11.25, lead: 'raul', reward: 440,
    startAt: 'garage',
    steps: [
      beat('missing-van-report', 'Saturday · The wrong van', 'Maya’s van was reported missing. She is staffing the roadside assistance booth and has the signed loan slip.', 3.4),
      drive('drive-to-lot', 'Reach Maya’s satellite parking booth', ['roadsideParking']),
      talk('get-loan-slip', 'Ask Maya for the signed loan slip', 'raul', 'roadsideBooth', maya, 'loanSlip'),
      talk('lot-choice', 'Talk to Devon by the utility cart', 'raul', 'lotCart', lotAttendant, 'wrongVan'),
      beat('wait-for-maya', 'Wait for Maya to verify the loan', 'Maya takes the signed slip to the lot attendant.', 2.4),
      talk('van-cleared', 'Check what Maya told the lot attendant', 'raul', 'roadsideBooth', maya, 'clearedVan'),
      drive('main-exit', 'Leave through the main exit with the loan cleared', ['lotExit'], {next: 'lot-finish'}),
      drive('service-exit', 'Leave through the service gate', ['serviceExit', 'serviceLane'], {next: 'lot-finish'}),
      beat('lot-finish', 'Back on the road', 'Jules, a former dispatcher, has an old schedule and a place to meet.', 2.5),
    ],
  },
  {
    id: 'the-long-way-around', title: 'The Long Way Around', day: 'sat', hour: 13.5, lead: 'samantha', reward: 660,
    startAt: 'trailStart', placements: {raul: 'trailVan', samantha: 'trailStart'},
    steps: [
      beat('cedar-setup', 'Saturday · Meet on the greenway', 'Jules can wait only a short time. Raul is covering the pickup side of Cedar Street.', 2.8, {
        when: {vanLost: false}, otherwise: 'replacement-setup', next: 'meet-jules',
        effects: [{vehicle: 'van', at: 'trailVan'}],
      }),
      beat('replacement-setup', 'Saturday · Meet on the greenway', 'Jules can wait only a short time. We’ll make the pickup work with what we have.', 2.6, {
        when: {trustAtLeast: 40}, otherwise: 'meet-jules', effects: [{vehicle: 'loaner', at: 'trailVan'}],
      }),
      talk('meet-jules', 'Meet Jules before the trail gets busy', 'samantha', 'trailMeet', formerDispatcher, 'trailSchedule', {
        timer: 55, onFail: 'missed-pickup', failureEffects: [{flag: 'missedTrail'}],
      }),
      walk('closed-trail', 'Guide Jules to the Cedar crossing', 'samantha', ['trailFence'], {escort: formerDispatcher}),
      beat('find-detour', 'Cedar trail exit closed', 'Raul is on the road side. Take the van around to Birch so Jules can reach an open pickup.', 3.1),
      change('take-raul', 'raul', 'Switch to Raul at the Cedar road crossing'),
      drive('drive-around', 'Drive around the closure using the east turns', ['cedarEast', 'birchEast', 'trailReconnect'], {
        when: {flag: 'scoutedReconnect', is: false}, otherwise: 'scouted-drive', next: 'back-to-samantha',
      }),
      drive('scouted-drive', 'Use the west turns you scouted to reach Birch', ['cedarWest', 'birchWest', 'trailReconnect']),
      change('back-to-samantha', 'samantha', 'Switch back to Samantha and guide Jules around the fence'),
      walk('escort-jules', 'Walk Jules around the barrier to the Birch pickup', 'samantha', [
        'trailEscortBend', 'trailEscortCross', 'trailNorth', 'trailReconnect',
      ], {escort: formerDispatcher}),
      talk('birch-handoff', 'Collect the original schedule at Birch', 'samantha', 'trailReconnect', formerDispatcher, 'birchPickup', {next: 'schedule-secure'}),
      beat('missed-pickup', 'Trail pickup moved', 'Jules sent a message. Meet at the Main Street walk near the Square instead.', 2.7),
      parallel('fallback-crew', 'Meet Jules at the backup pickup', [
        drive('fallback-drive', 'Reach the Main Street pickup lane', ['trailFallbackParking']),
      ], [
        walk('fallback-walk', 'Follow the walk to the backup meeting point', 'samantha', ['trailFallback']),
      ]),
      talk('fallback-handoff', 'Get Jules’s schedule at the second meeting point', 'samantha', 'trailFallback', formerDispatcher, 'lateTrail'),
      beat('schedule-secure', 'Original schedule collected', 'There are approval numbers in the margins. Raul recognizes them.', 2.6),
    ],
  },
  {
    id: 'what-we-signed', title: 'What We Signed', day: 'sat', hour: 15.5, lead: 'samantha', reward: 530,
    startAt: 'trailFallback',
    steps: [
      talk('read-schedule', 'Read the original schedule together', 'samantha', 'trailFallback', raul, 'signedSchedule'),
      parallel('tell-the-vendors', 'Tell the vendors and bring Nora the schedule', [
        talk('raul-tells-vendors', 'Tell the vendors what you approved', 'raul', 'rosaStall', rosa, 'raulAdmission', {
          effects: [{flag: 'toldVendors'}],
        }),
      ], [
        talk('brief-nora', 'Give Nora the original dispatch schedule', 'samantha', 'checkIn', organizer, 'preliminaryBoard', {
          effects: [{flag: 'organizerBriefed'}],
        }),
      ]),
      talk('confirm-timestamp', 'Get a copy of Rosa’s timestamped message', 'samantha', 'rosaStall', rosa, 'rosaMessage'),
      beat('board-deadline', 'The board meets before closing', 'Nora needs the records and vendor statements before Sunday’s closing show.', 3),
    ],
  },
  {
    id: 'closing-time', title: 'Closing Time', day: 'sun', hour: 17.5, lead: 'raul', reward: 740,
    startAt: 'rosaStall',
    steps: [
      beat('eli-rings', 'Incoming call', 'Eli is calling about the case.', 2.6, {speaker: eli}),
      talk('get-eli-offer', 'Answer Eli’s call about the handoff', 'raul', 'rosaStall', eli, 'eliOffer'),
      parallel('sunday-handoff', 'Keep Eli at the bay while Nora receives the records', [
        drive('drive-to-handoff', 'Take the case to the original loading bay', ['loadingApron']),
        talk('wait-for-eli', 'Meet Eli at the bay and wait for his call', 'raul', 'loadingBay', eli, 'waitHandoff'),
      ], [
        walk('cross-closing-crowds', 'Walk the records across the festival grounds', 'samantha', ['square', 'board']),
        talk('board-handoff', 'Deliver the records and statements to Nora', 'samantha', 'board', organizer, 'boardHandoff'),
      ]),
      talk('answer-eli', 'Hear what Eli just learned from the festival office', 'raul', 'loadingBay', eli, 'closingHandoff'),
      beat('handoff-breaks', 'The board has the records', 'Eli has ended the meeting. Raul needs to get across town while Samantha checks on the vendors.', 2.8),
      parallel('two-jobs', 'Reach the board and gather the speakers', [
        drive('across-town', 'Get across town by the open back streets', ['marketBend', 'oldMillTurn', 'cedarTurn', 'cedarEast', 'closingParking']),
        go('wait-at-gate', 'Approach the festival service entrance on foot', 'raul', 'staffGate', 'foot', {when: clearedGate, otherwise: 'walkway', next: 'crew-entrance'}),
        go('walkway', 'Use the public walkway around the service checkpoint', 'raul', 'backGate', 'foot'),
        go('crew-entrance', 'Meet Nora outside the festival board', 'raul', 'board', 'foot'),
      ], [
        talk('volunteer-permit', 'Ask Leah to clear Raul’s festival access', 'samantha', 'checkIn', deskVolunteer, 'permit', {
          effects: [{flag: 'volunteerPermit'}],
        }),
        talk('invite-rosa', 'Ask Rosa to stay for the board', 'samantha', 'rosaStall', rosa, 'rosaClosing', {
          when: {any: [{flag: 'rosaOnRecord'}, {flag: 'toldVendors'}]}, otherwise: 'invite-ada',
        }),
        talk('invite-ada', 'Ask Ada to stay for the board', 'samantha', 'adaStall', ada, 'adaClosing', {
          when: {flag: 'adaOnRecord'}, otherwise: 'invite-wes',
        }),
        talk('invite-wes', 'Ask Wes to stay for the board', 'samantha', 'wesStall', wes, 'wesClosing', {
          when: {flag: 'wesOnRecord'}, otherwise: 'bring-speakers',
        }),
        go('bring-speakers', 'Walk the willing speakers to Nora', 'samantha', 'board', 'foot'),
      ]),
      talk('maya-support', 'Meet Maya at the board entrance', 'raul', 'board', maya, 'mayaClosing', {
        when: {trustAtLeast: 55}, otherwise: 'waiting-for-board',
      }),
      beat('waiting-for-board', 'The board is reading the originals', 'Nora will make an announcement before the show. The crew is ready to run the lights by hand.', 3),
    ],
  },
  {
    id: 'after-the-lights', title: 'After the Lights', day: 'sun', hour: 18.75, lead: 'samantha', reward: 570,
    startAt: 'board',
    steps: [
      talk('board-correction', 'Hear the board’s decision and Nora’s correction', 'samantha', 'board', organizer, 'sundayBoard'),
      walk('watch-lights', 'Walk to the closing show', 'samantha', ['plaza', 'stage']),
      talk('run-lights', 'Give the stage crew the manual lighting cue', 'samantha', 'stage', stageVolunteer, 'manualLights'),
      beat('closing-show', 'Sunday · The closing lights', 'The lights come on by hand. The festival crew takes a bow.', 3.8, {
        effects: [{hour: 19.2}],
      }),
      change('take-van-home', 'raul', 'Switch to Raul for the last drive'),
      drive('return-van', `Return Maya’s van to ${garage}`, ['vanBay'], {
        when: {vanLost: false}, otherwise: 'return-loaner', next: 'van-check',
      }),
      drive('return-loaner', `Return the replacement to ${garage}`, ['vanBay'], {
        when: {flag: 'loanerOffered'}, otherwise: 'walk-back-to-maya', next: 'loss-check',
      }),
      walk('walk-back-to-maya', `Walk back to ${garage}`, 'raul', ['garage'], {next: 'loss-check'}),
      talk('van-check', 'Talk with Maya about the van', 'raul', 'garage', maya, 'vanCheck', {next: 'keys'}),
      talk('loss-check', 'Tell Maya what happened to the van', 'raul', 'garage', maya, 'lossCheck'),
      talk('keys', 'Hear what Maya decided', 'raul', 'garage', maya, 'keys', {
        when: {ending: 'keys'}, otherwise: 'repair-bill', next: 'after-board',
      }),
      talk('repair-bill', 'Hear what Maya decided', 'raul', 'garage', maya, 'repairBill'),
      beat('after-board', 'The records go further', `Nora found ${contractor} entries for events elsewhere in Arkansas. She’ll send their organizers the paperwork.`, 3.5, {
        effects: [{place: {lead: 'samantha', at: 'finish'}}],
      }),
      talk('breakfast', 'Meet Samantha outside', 'raul', 'finish', DETOUR_NAMES.samantha, 'breakfast'),
    ],
  },
]

export const DETOUR_STORIES: Readonly<Record<string, readonly Mission[]>> = {
  [signalStory]: [
    {
      id: signalStory, title: signalTitle, day: 'fri', hour: 19.25, lead: 'samantha', reward: 420,
      startAt: 'checkIn', placements: {raul: 'garage', samantha: 'checkIn'},
      steps: [
        parallel('signal-crew', 'Bring a spare board and check the lantern walk entrances', [
          talk('signal-parts', 'Collect the spare signal board from Maya', 'raul', 'garage', maya, 'signalPickup', {
            effects: [{vehicle: 'van', at: 'vanBay'}],
          }),
          drive('signal-delivery', 'Bring the spare board to the service pullout', ['stageLoad']),
          talk('signal-install', 'Show Emerson the spare board', 'raul', 'stage', stageVolunteer, 'signalVerify'),
        ], [
          talk('signal-brief', 'Hear which lantern walk entrances need help', 'samantha', 'checkIn', organizer, 'signalDesk'),
          walk('check-arrows', 'Check the arrows from the plaza and the Square', 'samantha', ['plaza', 'square']),
          go('signal-plaza-count', 'Bring the entrance count back to the stage', 'samantha', 'stage', 'foot'),
        ]),
        talk('light-the-walk', 'Confirm both entrances and start the lantern walk', 'samantha', 'stage', organizer, 'signalFinale'),
      ],
    },
  ],
  [rainStory]: [
    {
      id: rainStory, title: rainTitle, day: 'sat', hour: 14.25, lead: 'samantha', reward: 430,
      startAt: 'rainShelter', placements: {raul: 'garage', samantha: 'rainShelter'},
      steps: [
        talk('rain-brief', 'Ask Inez about the wet trail and the old maps', 'samantha', 'rainShelter', trailSteward, 'rainBrief'),
        parallel('send-new-map', 'Survey the dry route and set up the new map board', [
          talk('rain-load', 'Collect the blank board and clips from Maya', 'raul', 'garage', maya, 'rainLoad', {
            effects: [{vehicle: 'van', at: 'vanBay'}],
          }),
          drive('rain-delivery', 'Bring the map board to the Square pickup lane', ['trailFallbackParking']),
          go('post-board', 'Set the board on the public walkway', 'raul', 'trailPoster', 'foot'),
        ], [
          walk('trace-dry-route', 'Walk the higher trail spur and test the paved ramp', 'samantha', ['higherSpur', 'dryRamp']),
          go('bring-trail-notes', 'Bring the route notes to Raul at the Square', 'samantha', 'trailPoster', 'foot'),
        ]),
        talk('post-new-route', 'Mark the dry route with Raul and Inez', 'samantha', 'trailPoster', trailSteward, 'rainBoard'),
      ],
    },
  ],
}
