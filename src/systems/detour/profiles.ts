type ProfileNote = { after: number; label: string; text: string }
type Profile = {
  id: string
  name: string
  role: string
  summary: string
  after?: number
  notes?: readonly ProfileNote[]
}

// These are optional field-journal notes. The numbered gates count finished
// missions, so opening the pause menu in the middle of a reveal stays safe.
const profiles: readonly Profile[] = [
  {
    id: 'raul', name: 'Raul', role: 'Delivery driver',
    summary: 'Raul knows which loading doors stick and which routes are clear when the Square shuts down. He can usually hear when a van needs attention before he sees a warning light.',
    notes: [
      { after: 1, label: 'Home roads', text: 'Raul grew up in Springdale, riding shotgun on family parts runs. He still keeps a pencil in the glove box to mark a better route.' },
      { after: 3, label: 'A rehearsal in Bentonville', text: 'Raul met Samantha at a festival rehearsal when he tried to move a stuck cart by himself. She rounded up three volunteers, freed the wheel, and stayed to help him finish unloading. They became a couple after the festival.' },
      { after: 5, label: 'A route of his own', text: 'Raul wants a small, reliable delivery route built on customers he knows. Maya has been teaching him how to earn that trust one job at a time.' },
      { after: 7, label: 'His name on the sheet', text: 'Telling the vendors what he signed was harder than any drive that weekend. He wants people to be able to take his word for things, so he told them himself.' },
    ],
  },
  {
    id: 'samantha', name: 'Samantha', role: 'Festival check-in',
    summary: 'Samantha remembers the names on both sides of the check-in table. If a gate is closed, she knows who can tell her when it opens and which public route is faster.',
    notes: [
      { after: 2, label: 'First sign-in sheet', text: 'Samantha grew up in Rogers, helping at school fairs. She learned to keep a spare pencil and offer people a chair before asking them to read a form.' },
      { after: 3, label: 'A rehearsal in Bentonville', text: 'Samantha called volunteers over to help Raul with a stuck cart at a festival rehearsal. They became a couple after the festival. She still asks him to tell the version where he says he had it under control.' },
      { after: 4, label: 'Her own festival', text: 'Samantha wants to run a festival where the people doing the work have a say in how it happens. She keeps a list of quiet improvements she would make to check-in.' },
      { after: 8, label: 'Who gets to speak', text: 'Samantha asked the vendors how they wanted to tell their stories. When the board was ready, they knew exactly what she would share and when she would ask them to speak.' },
    ],
  },
  {
    id: 'maya', name: 'Maya Torres', role: 'Owner of Torres Repair',
    summary: 'Maya lends Raul her van and keeps the signed paperwork close. She has a crossword for slow mornings and a firm rule about returning a borrowed vehicle ready for its next job.',
    notes: [
      { after: 3, label: 'An open workbench', text: 'Maya clears her workbench when the two need somewhere quiet to compare notes. She expects them to make room for the work her shop still needs to do.' },
      { after: 5, label: 'The loan slip', text: 'Maya knows exactly what her paperwork proves. Keeping her in the loop gives her a chance to speak for her own shop.' },
    ],
  },
  {
    id: 'nora', name: 'Nora Whitfield', role: 'Festival organizer', after: 1,
    summary: 'Nora runs Square Lights Weekend. When a pickup differs from her schedule, she calls the people doing the work and checks the paper trail herself.',
    notes: [
      { after: 3, label: 'Presentation and paperwork', text: 'Nora keeps the festival’s stage schedule and the vendor records on separate clipboards. Comparing what she sees at both desks is how she spotted the missing payments.' },
      { after: 7, label: 'A case to present', text: 'Nora checks what every witness is willing to share before taking the records to the festival board.' },
    ],
  },
  {
    id: 'theo', name: 'Theo Park', role: 'Festival dispatcher', after: 2,
    summary: 'Theo keeps track of the route sheets and the folding chairs at the dispatch tent. When Samantha asks about the changed trips, he offers the older desk copy.',
    notes: [
      { after: 6, label: 'The earlier printout', text: 'Theo’s desk copy helped Samantha follow the changes back through dispatch. Jules’s printout gave her the original schedule to compare it with.' },
    ],
  },
  {
    id: 'willa', name: 'Willa Boone', role: 'Pickup volunteer', after: 1,
    summary: 'Willa checks the label on every parcel before it leaves the Square. She usually spends the last ten minutes of a shift making sure the next volunteer has a pencil and a clear list.' },
  {
    id: 'cal', name: 'Cal Moreno', role: 'Loading attendant', after: 1,
    summary: 'Cal unlocks the loading bay and checks each pickup code. The extra person by the ramp was already there when he came on shift.' },
  {
    id: 'leah', name: 'Leah Webb', role: 'Check-in volunteer', after: 2,
    summary: 'Leah directs teams across the Square and keeps the check-in line moving. She remembers where a change slip went even when the table is crowded.' },
  {
    id: 'ben', name: 'Ben Ortiz', role: 'Plaza volunteer', after: 2,
    summary: 'Ben files the plaza’s change slips in arrival order. He can tell when a stack came off the printer all at once.' },
  {
    id: 'priya', name: 'Priya Shah', role: 'Square volunteer', after: 2,
    summary: 'Priya keeps the original dispatch folder at her station. She remembers the login printed on every change because she had to check it against the desk copy.' },
  {
    id: 'rosa', name: 'Rosa Delgado', role: 'Owner of Rosa’s Tamales', after: 4,
    summary: 'Rosa records the day’s totals before she packs up her stall. She has her invoice ready when Samantha asks about the festival payment.',
    notes: [
      { after: 7, label: 'The timestamp', text: 'Rosa held on to the payment message. She gave Samantha a copy and kept the original where she could find it.' },
    ],
  },
  {
    id: 'ada', name: 'Ada Hollis', role: 'Owner of Hollis Kettle Corn', after: 4,
    summary: 'Ada slips a copy of every receipt into the pocket of her apron. At the festival, she keeps those copies close and expects to choose when her name goes on a public statement.' },
  {
    id: 'wes', name: 'Wes Carter', role: 'Owner of Ozark Honey Co.', after: 4,
    summary: 'Wes is happiest talking about the names on his honey jars. He is just as methodical with the transfer numbers printed on his invoices.' },
  {
    id: 'eli', name: 'Eli Mercer', role: 'Festival logistics director', after: 4,
    summary: 'Eli runs Crestline Staging and still has a public role at the festival. He knows the stage schedule by heart and prefers to steer conversations back to it.',
    notes: [
      { after: 7, label: 'The copied approvals', text: 'The original schedule and Rosa’s message give Nora a way to show the board how Eli reused Raul’s approval.' },
      { after: 8, label: 'The loading bay', text: 'Eli ended the meeting when he learned Nora was already with the board.' },
    ],
  },
  {
    id: 'devon', name: 'Devon Mills', role: 'Satellite lot attendant', after: 5,
    summary: 'Devon keeps the satellite lot moving and recognizes the van from the clip. Maya’s signed loan slip is the proof he needs to let it through.' },
  {
    id: 'jules', name: 'Jules Avery', role: 'Former dispatcher', after: 6,
    summary: 'Jules kept a printed schedule because paper preserves the last set of changes they saw. They know the greenway and agree to bring Samantha the original schedule.' },
  {
    id: 'inez', name: 'Inez Flores', role: 'Greenway steward', after: 6,
    summary: 'Inez walks the low path after it rains and keeps dry-day maps in a separate stack. In A Map for the Rain, she asks Raul and Samantha for a route families can walk without stepping into water.' },
  {
    id: 'marisol', name: 'Marisol Keene', role: 'Festival board chair', after: 9,
    summary: 'Marisol wants the vendor statements and the original records together. She puts the review on the record before returning the microphone to the festival crew.' },
  {
    id: 'emerson', name: 'Emerson Vega', role: 'Stage volunteer', after: 9,
    summary: 'Emerson rehearsed the hand cues with the stage crew before the festival opened. When the lights run manually, they can keep the whole team on the same count.' },
]

export type DetourProfile = Pick<Profile, 'id' | 'name' | 'role' | 'summary'> & {
  notes: readonly Pick<ProfileNote, 'label' | 'text'>[]
}

export function selectDetourProfiles(raw: unknown): { completed: number; cast: DetourProfile[] } {
  const save = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
  const mission = save?.mission
  // Detour's save decoder also treats a missing story ID as the main campaign.
  const completed = save?.version === 1 && (save.story === undefined || save.story === 'detour') &&
    typeof mission === 'number' && Number.isInteger(mission) && mission >= 0 && mission <= 9 ? mission : 0
  const cast = profiles.filter(profile => (profile.after ?? 0) <= completed).map(({id, name, role, summary, notes = []}) => ({
    id, name, role, summary, notes: notes.filter(note => note.after <= completed).map(({ label, text }) => ({ label, text })),
  }))
  return { completed, cast }
}
