import type {DialogueChoice, DialogueNode} from './types'
import {detourVoiceCueId} from './voices'

export const DETOUR_NAMES = {
  raul: 'Raul',
  samantha: 'Samantha',
  festival: 'Square Lights Weekend',
  organizer: 'Nora Whitfield',
  dispatcher: 'Theo Park',
  formerDispatcher: 'Jules Avery',
  maya: 'Maya Torres',
  garage: 'Torres Repair',
  eli: 'Eli Mercer',
  contractor: 'Crestline Staging',
  rosa: 'Rosa Delgado',
  rosaStall: 'Rosa’s Tamales',
  ada: 'Ada Hollis',
  adaStall: 'Hollis Kettle Corn',
  wes: 'Wes Carter',
  wesStall: 'Ozark Honey Co.',
  pickupVolunteer: 'Willa Boone',
  loadingAttendant: 'Cal Moreno',
  deskVolunteer: 'Leah Webb',
  plazaVolunteer: 'Ben Ortiz',
  squareVolunteer: 'Priya Shah',
  lotAttendant: 'Devon Mills',
  boardChair: 'Marisol Keene',
  stageVolunteer: 'Emerson Vega',
  trailSteward: 'Inez Flores',
} as const

const {
  raul, samantha, organizer, dispatcher, formerDispatcher, maya, eli, contractor, rosa, ada, wes,
  pickupVolunteer, loadingAttendant, deskVolunteer, plazaVolunteer, squareVolunteer, lotAttendant, boardChair,
  stageVolunteer, trailSteward,
} = DETOUR_NAMES

const line = (speaker: string, text: string, choices?: readonly DialogueChoice[]): DialogueNode => ({
  speaker, text, ...(choices ? {choices} : {}),
})

export type DetourIntroShot = 'square' | 'couple' | 'shop'
export type DetourIntroLine = Readonly<{speaker: string; text: string; shot: DetourIntroShot}>

/** Friday night, just before the first pickup. Camera changes follow the conversation. */
export const DETOUR_INTRO = [
  {shot: 'square', speaker: samantha, text: 'Look at the Square. By tomorrow every one of those tables will have somebody behind it asking where the spare chairs went.'},
  {shot: 'couple', speaker: raul, text: 'One case from the Square to the festival grounds. The app says it’s a controller for the lights. Ten minutes, quick money.'},
  {shot: 'couple', speaker: samantha, text: 'The last time my boyfriend promised me ten minutes, we split dinner in a parking lot.'},
  {shot: 'couple', speaker: raul, text: 'I remember. You gave me the bigger half.'},
  {shot: 'shop', speaker: maya, text: 'Raul, come find me at the bay before you go. You can borrow the van for the pickup.'},
  {shot: 'shop', speaker: raul, text: 'Thanks, Maya. I’ll bring it back tonight.'},
  {shot: 'couple', speaker: samantha, text: 'I’ll be at check-in. Find me when you’re done and we’ll get a real dinner.'},
] as const satisfies readonly DetourIntroLine[]

export type DetourStoryText = Readonly<{after: number; from: string; to: string; text: string}>

/** The story app reveals each message after the listed number of completed main missions. */
export const DETOUR_STORY_TEXTS = [
  {after: 0, from: samantha, to: raul, text: 'I’m at the check-in desk. Willa has the case at the Square. Find me when the run’s done.'},
  {after: 1, from: raul, to: samantha, text: 'I made it back to Maya’s with the case. Thank you for telling me to keep driving.'},
  {after: 2, from: samantha, to: raul, text: 'Theo gave me his desk copy. I’m bringing it to Maya’s, where we can lay everything out together.'},
  {after: 3, from: raul, to: samantha, text: 'I thought the cart at rehearsal was stuck for good. Turns out it helps to ask somebody. Thanks for asking then, and again tonight.'},
  {after: 4, from: organizer, to: samantha, text: 'I have all three invoice copies. I’ll check the dates against Crestline’s transfer list. Thank Rosa, Ada and Wes for trusting us.'},
  {after: 5, from: maya, to: raul, text: 'Keep the loan slip somewhere you can reach it. Saturday lot shifts get busy. Send me a check-in when you have a quiet minute.'},
  {after: 6, from: formerDispatcher, to: samantha, text: 'The paper schedule with the pencil box is the original. Thanks for making sure I found my way off the trail.'},
  {after: 7, from: organizer, to: samantha, text: 'I put the two out-of-town copies aside. First we give our board the originals. Friday’s pickup doesn’t get to be the last word.'},
  {after: 8, from: samantha, to: raul, text: 'Nora has the records and the people who want to be heard. I saved a place for you near the board door.'},
  {after: 9, from: organizer, to: samantha, text: 'The correction is on the same noticeboard. I’ll make sure the other event organizers across Arkansas get the paperwork.'},
] as const satisfies readonly DetourStoryText[]

/** These mission conversations take place on the phone. The keys are stable step IDs. */
export const DETOUR_PHONE_CALL_STEPS: Readonly<Record<string, string>> = {
  'answer-organizer': organizer,
  'call-raul': raul,
  'get-eli-offer': eli,
}

/** Crew saves and snapshots identify each conversation line and choice by index. */
export const DETOUR_DIALOGUE: Readonly<Record<string, readonly DialogueNode[]>> = {
  loan: [
    line(maya, 'Take my van. I put the signed loan slip in the shop file. Bring it back with enough fuel to get me to breakfast.'),
    line(raul, 'I grew up riding shotgun on parts runs out of Springdale. One last pickup on roads I know. I’ll be back before you finish that crossword.'),
    line(maya, 'It’s the Friday puzzle. Bring the van back and you can help with the long one.'),
  ],
  case: [
    line(pickupVolunteer, 'Here’s the sealed case. I checked the label twice. Lighting controller, festival grounds.'),
    line(raul, 'One case, one stop. Could all my jobs be this easy?'),
  ],
  loader: [
    line(loadingAttendant, 'Pickup code matches. I was told to keep the apron clear, so you can leave the case by the door.'),
    line(raul, 'Does the person filming by the ramp work with you?'),
    line(loadingAttendant, 'They were here when I unlocked. You can set it down right here.'),
  ],
  noraCall: [
    line(organizer, 'Raul, I never booked that pickup. You’re carrying the only backup of the festival’s financial records.'),
    line(raul, 'The label said lights. There’s a camera on me and somebody just started a car.'),
    line(organizer, 'Keep the case with you. I’ll call Samantha.'),
  ],
  checkIn: [
    line(samantha, 'I checked families in at school fairs in Rogers. I know a duplicate when I see one. Three reroutes on Raul’s account, and he only left for one delivery.'),
    line(deskVolunteer, 'The change slips came through dispatch. Ben at the plaza kept the desk copy. Go talk to him. I’ll hold the desk.'),
  ],
  plazaVolunteer: [
    line(plazaVolunteer, 'I filed one of those slips. They all came off the printer within a minute, and I still have the spool receipt. I keep every receipt.'),
    line(samantha, 'Did you see who sent them?'),
    line(plazaVolunteer, 'Theo signed the desk copy. Priya has the folder over at the Square.'),
  ],
  squareVolunteer: [
    line(squareVolunteer, 'The tabs are in time order. The same login is on every change. Theo is folding chairs by the dispatch tent.'),
    line(samantha, 'I’ll ask Theo what happened. Could you keep the original folder here?'),
  ],
  theo: [
    line(dispatcher, 'I approved a route sheet. It already had Raul’s approval stamp.'),
    line(samantha, 'Two of those trips never happened. Where’s the one he actually took?'),
    line(dispatcher, 'They moved it to the south loading bay just now. I can show you the old desk copy.'),
  ],
  samanthaCall: [
    line(samantha, 'Raul, keep driving. Someone used your name for three deliveries and two of them never happened.'),
    line(raul, 'I have the case. Meet me at Maya’s shop?'),
    line(samantha, 'Already on my way. Take the streets you know.'),
  ],
  garageRaul: [
    line(maya, 'Straight into the bay. You and the van can both catch your breath.'),
    line(raul, 'I should have turned around when the route changed. I’m sorry this landed at your door.'),
  ],
  garageSamantha: [
    line(samantha, 'Nora, I brought the desk copies. Let’s open the case where we can check the dates.'),
    line(organizer, 'I’ll walk you through the pages. Maya, may we use the workbench?'),
  ],
  openCase: [
    line(organizer, 'These are last month’s financial records. Rosa, Ada and Wes are each marked paid. All three asked me about missing payments this afternoon.'),
    line(samantha, 'TownLoop just posted the loading bay clip. It starts when Raul pulls away. The caption says he took the light controller.'),
    line(raul, 'I’ll get Maya’s loan slip and take her name out of this. Remember the cart I got stuck at rehearsal? I knew every road and still needed you.'),
    line(samantha, 'I found the volunteers, and you saved me a seat at dinner. I’ll find out who used your name. We’ll check in when we have something.'),
    line(maya, 'Sounds like two jobs. My coffee pot can cover that.'),
  ],
  rosaInvoice: [
    line(rosa, 'Here’s what I sent. Eli’s sheet says I was paid for twice this amount. I’m still waiting for the first payment.'),
    line(samantha, 'I can show Nora the difference. Would you like her to be able to call on you at the board meeting?', [
      {label: 'Ask Rosa to speak on the record', effects: [{flag: 'rosaOnRecord'}]},
      {label: 'Keep the conversation private for now'},
    ]),
  ],
  adaInvoice: [
    line(ada, 'My invoice went straight to the festival office. Then somebody from staging asked me to sign a receipt for money I never got.'),
    line(samantha, 'Nora can review the copies. I can promise she’ll see what you give me. I can’t promise a payment date.', [
      {label: 'Ask Ada to join the board meeting', effects: [{flag: 'adaOnRecord'}]},
      {label: 'Collect only the invoice copy'},
    ]),
  ],
  wesInvoice: [
    line(wes, 'Every transfer number leads back to the same subcontractor. Look at the header here.'),
    line(samantha, 'I’ll take this to Nora. You can choose how much you want to share.', [
      {label: 'Ask Wes to speak on the record', effects: [{flag: 'wesOnRecord'}]},
      {label: 'Keep Wes off the speaker list'},
    ]),
  ],
  marketOrganizer: [
    line(organizer, `That’s ${contractor}. ${eli} owns it and still runs logistics for us. He’s checking the stage schedule this morning.`),
    line(samantha, 'I want to run a festival of my own someday. I’d start by asking the people who work it. For now I’ll ask if they want to speak to the board.'),
  ],
  loanSlip: [
    line(maya, 'I heard the van was reported missing. Here’s the signed slip from yesterday. My name, your name and the loan time are all on it.'),
    line(raul, 'The clip made it look like I ran off with everything. Do you want to talk to the lot worker together?'),
  ],
  wrongVan: [
    line(lotAttendant, 'I recognize that van from the video. I’m keeping the cart here until I hear from the booth. If you have a slip, I can log it.'),
    line(raul, 'Maya can clear it up. There’s also that service exit by the old lot gate.', [
      {label: 'Wait for Maya', step: 'wait-for-maya', effects: [{trust: 15}, {flag: 'wrongVanWaited'}, {flag: 'loanVerified'}, {recognition: -20}]},
      {label: 'Take the service exit', step: 'service-exit', effects: [{trust: -25}, {flag: 'wrongVanService'}, {recognition: 15}]},
    ]),
  ],
  clearedVan: [
    line(maya, 'The lot worker has the slip now. They moved the cart. Thanks for letting me speak for my own shop.'),
    line(raul, 'I’ll be a little easier to find from now on.'),
  ],
  trailSchedule: [
    line(formerDispatcher, 'I printed this before the route board changed. The pencil box marks the original. Look at the times beside the approval stamp.'),
    line(samantha, 'I can get us to Raul at Cedar. Stay with me until we can hand it over.'),
  ],
  birchPickup: [
    line(samantha, 'We made it. Jules has the original schedule.'),
    line(raul, 'Cedar was closed, so I came around to Birch. We can get to the Square from here.'),
    line(formerDispatcher, 'I circled the rows they changed. Take the paper so Nora can check it herself.'),
  ],
  lateTrail: [
    line(formerDispatcher, 'The trail was getting busy. I brought the printout to the Square instead.'),
    line(samantha, 'Good backup plan. Raul’s pulling up nearby. We’ll go through the dates together.'),
  ],
  signedSchedule: [
    line(samantha, 'These approvals are weeks old. The delivery numbers match your old route sheet. I see them again next to Fort Smith and Little Rock.'),
    line(raul, 'I wanted enough steady work to run my own route. I approved a whole batch without checking every entry, and Eli reused my stamp.'),
    line(samantha, 'Tell the vendors in your own words. I’ll bring the copies to Nora so she can flag the other events too.'),
  ],
  raulAdmission: [
    line(raul, 'I signed the original batch too quickly. Eli reused my approval. I should have read every line.'),
    line(rosa, 'Thank you for telling us yourself. Samantha, there’s a timestamp on something Eli sent me.'),
  ],
  preliminaryBoard: [
    line(organizer, 'I can make a case to the board with the route copies and a message from a vendor. The board meets before the lights tomorrow.'),
    line(samantha, 'I’ll bring the originals and anyone who wants to come.'),
  ],
  rosaMessage: [
    line(rosa, 'Here. Eli asked me to confirm a payment on Thursday. I checked my register twice. Nothing came in.'),
    line(samantha, 'I’ll bring a copy with the timestamp visible. You can keep your original.'),
  ],
  eliOffer: [
    line(eli, 'Bring the case to the loading bay and leave the board out of it. I can clear up the story about your delivery.'),
    line(raul, 'I’ll be at the loading bay. I’ll keep my phone on this time.'),
    line(samantha, 'I’ll take the records to Nora while you keep his attention. I’ll save you a seat at the Square.'),
  ],
  waitHandoff: [
    line(raul, 'I have the case. We can talk here by the bay.'),
    line(eli, 'Give me a minute. I’m waiting for a call from the festival office.'),
  ],
  closingHandoff: [
    line(eli, 'Where’s Nora? I just heard she’s gone upstairs with the board.'),
    line(raul, 'She has a meeting. I have a case of papers that belongs to the festival.'),
    line(eli, 'Then this conversation is over.'),
    line(raul, 'I’m headed to the Square. I think you know why.'),
  ],
  boardHandoff: [
    line(samantha, 'The route sheet, all three invoice copies and Rosa’s timestamp. It’s all in order.'),
    line(organizer, 'I’ll show them now. Could you ask anyone who signed on if they’re still willing to be heard?'),
  ],
  permit: [
    line(deskVolunteer, 'The crew entrance is checking everyone after yesterday. Is Raul with Nora’s group?'),
    line(samantha, 'Yes. He’s giving her his copy of the case notes. Could you check with her directly?'),
    line(deskVolunteer, 'Nora just confirmed it. I’ve checked the paper list too. He’s on both.'),
  ],
  rosaClosing: [
    line(rosa, 'I’m staying. I can explain the payment message in person.'),
    line(samantha, 'Nora’s expecting you. We’ll go in together.'),
  ],
  adaClosing: [
    line(ada, 'I asked my neighbor to watch the stall. I’ll give the board my copy.'),
  ],
  wesClosing: [
    line(wes, 'I kept the original envelope. They can see where I sent the invoice.'),
  ],
  mayaClosing: [
    line(maya, 'Nora asked for the loan slip. I brought the shop copy and your keys.'),
    line(raul, 'Thanks for showing up, Maya. I’ll bring the van back myself after the show.'),
  ],
  sundayBoard: [
    line(boardChair, `We have paused remaining payments to ${contractor}. We’re reviewing the records and will contact every vendor. My office will log each reply.`),
    line(organizer, 'Raul was asked to move a mislabeled case. He kept it safe and brought the paperwork back. The festival’s earlier statement was wrong.'),
    line(samantha, 'Thanks for making the correction where everyone can hear it.'),
  ],
  manualLights: [
    line(stageVolunteer, 'We have enough hands to run the lights from the booth. I’ve called the cues out loud twice. Tell me when the plaza is ready.'),
    line(samantha, 'Ready. Let’s give everybody the show they came for.'),
  ],
  vanCheck: [
    line(maya, 'Before we put the keys away, how did the van hold up?', [
      {label: 'Walk Maya through the van check', effects: [{trust: 5}, {flag: 'vanInspected'}]},
      {label: 'Let Maya check the van'},
    ]),
  ],
  lossCheck: [
    line(maya, 'Tell me where you last left the van. I can send someone from the shop to check on it.', [
      {label: 'Tell Maya where the van stopped', effects: [{trust: 5}, {flag: 'vanInspected'}]},
      {label: 'Ask to work it out with Maya on Monday'},
    ]),
  ],
  keys: [
    line(maya, 'You kept me in the loop and looked after the van. If you still need it Monday, here are the keys.'),
    line(raul, 'Thanks, Maya. I’ll bring you the easy crossword next time.'),
  ],
  repairBill: [
    line(maya, 'Here’s the repair bill. Sit down with me Monday and we’ll work out the details.'),
    line(raul, 'I’ll be here. I owe you that much.'),
  ],
  breakfast: [
    line(samantha, 'Want breakfast?'),
    line(raul, 'How far?'),
    line(samantha, 'Walking distance.'),
  ],
  signalPickup: [
    line(maya, 'Nora asked for the spare signal board. Take it straight to the stage crew. I’ve marked the service pullout on your map.'),
    line(raul, 'Board, brackets and a map. I can make this run before the first song.'),
  ],
  signalDesk: [
    line(organizer, 'The lantern walk has two entrances, and the evening crew mixed up the signals. Check the arrows at the plaza. Raul’s bringing a spare board.'),
    line(samantha, 'We’ll send families toward the clear entrance and keep the stage path open.'),
  ],
  signalVerify: [
    line(stageVolunteer, 'I can see the arrow from this side. Could you radio the desk to check the view from the Square?'),
    line(raul, 'Ready here. Samantha has the plaza count.'),
  ],
  signalFinale: [
    line(samantha, 'Both entrances can see the arrows. Ready to start the lantern walk?'),
    line(organizer, 'Ready. Take one lap together. This time you get to enjoy the lights.'),
  ],
  rainBrief: [
    line(trailSteward, 'A puddle covered the low path this morning. The printed maps still point families right into it. I need a route people can walk without stepping into water.'),
    line(samantha, 'I’ll test the high path and the ramp. Raul can bring a fresh map board to the Square.'),
  ],
  rainLoad: [
    line(maya, 'Take the blank map board and two clips. The spare clips are for the wind.'),
    line(raul, 'I’m starting to think the good jobs all come with extra clips.'),
  ],
  rainBoard: [
    line(raul, 'The board is up by the Square. What did you find?'),
    line(samantha, 'The high spur stays dry, and the paved ramp stays open. Let’s mark both at the fork.'),
    line(trailSteward, 'That’ll get people where they’re going. I’ll keep the old maps for the next dry day.'),
  ],
}

/** Post-mission conversation for a food stop while both leads are together. */
export const DETOUR_MEET_UP_TALK = [
  'Samantha: I saved half a snack. Call it a delivery with one stop.',
  'Raul: Tell me food trucks give directions more clearly than my phone.',
  'Samantha: We’ve earned five minutes away from the dispatch tent.',
  'Raul: I still owe Maya breakfast. She keeps adding it to the shop clipboard.',
  'Samantha: Rosa says the tamales sell out by noon. We can share the last one.',
  'Raul: Thanks for keeping the crew together. I could use a sandwich.',
  'Samantha: Next time let’s pick the path with a bench.',
  'Raul: You can hold me to checking the fine print. Starting with this menu.',
  'Samantha: The festival’s loud tonight. I’m glad we found a quiet table.',
  'Raul: How far to breakfast?',
] as const

/** Every line the story speaks aloud, with the cue id the voice director and the recorded catalog share. */
export function detourSpokenLines(): readonly {readonly id: string; readonly speaker: string; readonly text: string}[] {
  const lines: {id: string; speaker: string; text: string}[] =
    DETOUR_INTRO.map(({speaker, text}, index) => ({id: `intro-${index + 1}`, speaker, text}))
  for (const nodes of Object.values(DETOUR_DIALOGUE))
    for (const {speaker, text} of nodes) lines.push({id: detourVoiceCueId({speaker, text}), speaker, text})
  return lines
}
