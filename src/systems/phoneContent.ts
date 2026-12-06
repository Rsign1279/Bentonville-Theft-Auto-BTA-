export type ContactId = 'maren' | 'tobias' | 'june' | 'rae' | 'unknown'

export interface PhoneContact {
  id: ContactId
  name: string
  role: string
  initials: string
  tone: string
  note: string
  callable: boolean
  checkin: string
  unlock?: string
  callableWhen?: string
  reveal?: { flag: string; name: string; role: string; initials: string }
}

export interface ScriptChoice {
  label: string
  next: string
  flag?: string
  effect?: string
}

export interface ScriptNode {
  text: string
  from?: 'them' | 'you' | 'note'
  choices?: ScriptChoice[]
  next?: string
  end?: boolean
  flag?: string
  effect?: string
}

export interface PhoneScript {
  id: string
  kind: 'call' | 'thread'
  contact: ContactId
  title: string
  start: string
  nodes: Record<string, ScriptNode>
  complete?: {
    flags?: string[]
    effect?: string
    chapter?: number
    objective?: string | null
    summary?: string
  }
}

export interface StoryChapter {
  number: number
  title: string
  summary: string
}

export const phoneSaveKey = 'ozark-after-hours.phone.1'

export const contacts: PhoneContact[] = [
  {
    id: 'maren', name: 'Maren Voss', role: 'Dispatch · Market Express', initials: 'MV', tone: '#e9b872',
    note: 'Keeps the board moving and the clock honest.', callable: true,
    checkin: 'Board is quiet. Enjoy it while it lasts.',
  },
  {
    id: 'tobias', name: 'Tobias Rell', role: 'Steward · Greenway trail', initials: 'TR', tone: '#8fd6b4',
    note: 'Marks the gates, counts the seconds.', callable: true,
    checkin: 'Trail is dry. The gates are where I left them.',
  },
  {
    id: 'june', name: 'June Calloway', role: 'Night registrar · Crystal Bridges', initials: 'JC', tone: '#b8b3e6',
    note: 'Knows which gallery lights stay on.', callable: true,
    checkin: 'The gallery is closed. The lights are off. Mostly.',
  },
  {
    id: 'rae', name: 'Rae Mercer', role: 'Mechanic · Motor Works', initials: 'RM', tone: '#e79b8f',
    note: 'Fixes what the road bends.', callable: true,
    checkin: 'If this is about the wagon, it was already like that.',
  },
  {
    id: 'unknown', name: 'Number withheld', role: 'Unlisted · Bentonville', initials: '??', tone: '#c9c2a8',
    note: 'No name on the line.', callable: false, callableWhen: 'penn.named',
    checkin: 'The press is warm. Bring coffee, not questions.',
    unlock: 'unknown.contact',
    reveal: { flag: 'penn.named', name: 'Hollis Penn', role: 'Printer · Pond at Dusk studio', initials: 'HP' },
  },
]

export const chapters: StoryChapter[] = [
  { number: 0, title: 'The Board', summary: 'Three dispatches, one driver on the clock.' },
  { number: 1, title: 'First Shift', summary: 'Maren Voss puts the market run in your hands.' },
  { number: 2, title: 'Trail Ledger', summary: 'Tobias Rell counts four gates and one soft berm.' },
  { number: 3, title: 'Closing Bell', summary: 'A print leaves the gallery on a loan nobody signed.' },
  { number: 4, title: 'The North Forest', summary: 'The print goes home, one way or another.' },
]

export const scripts: Record<string, PhoneScript> = {
  'intro-call': {
    id: 'intro-call', kind: 'call', contact: 'maren', title: 'First shift',
    start: 'start',
    nodes: {
      start: {
        text: "Maren Voss, Market Express dispatch. The board's lit and I've got one driver on the clock. That's you.",
        choices: [
          { label: "I'm listening.", next: 'listen' },
          { label: 'Who gave you my number?', next: 'number' },
        ],
      },
      listen: { text: "Three dispatches: a market run, a trail sprint, and a gallery closing. Any order. Keep this phone on — I don't chase people down twice.", end: true },
      number: { text: "The field guide did. Same page that says you can drive. Three dispatches: market, trail, gallery. Any order.", end: true },
    },
    complete: { flags: ['intro.done'], effect: 'phone.ready', chapter: 1, objective: 'Check the dispatch board at the square', summary: 'Maren Voss put three dispatches on the board: Market Express, Greenway Sprint, and After the Closing Bell.' },
  },
  'maren-route': {
    id: 'maren-route', kind: 'thread', contact: 'maren', title: 'Which route',
    start: 'start',
    nodes: {
      start: {
        text: 'Two ways to the 8th Street Market. Short lane through the square, or the river road for a little more pay. Which are you taking?',
        choices: [
          { label: 'Short and clean.', next: 'short', flag: 'maren.short', effect: 'tip.delivery.short' },
          { label: "River road. I'll take the miles.", next: 'river', flag: 'maren.river', effect: 'tip.delivery.river' },
        ],
      },
      short: { text: 'That is the answer I hoped for. The market hand waves late — give the loading lane room.', end: true },
      river: { text: 'Good. The river gate sticks after rain, so ease through it. Extra mile, extra patience.', end: true },
    },
    complete: { objective: 'Market Express · reach the 8th Street Market loading zone', summary: 'Maren marked a route to the market. The loading lane stays tight either way.' },
  },
  'tobias-call': {
    id: 'tobias-call', kind: 'call', contact: 'tobias', title: 'Four gates',
    start: 'start',
    nodes: {
      start: {
        text: 'Tobias Rell, trail steward. Saw the Courier come back with both mirrors. That is a good sign.',
        choices: [
          { label: "What's the ask?", next: 'ask' },
          { label: 'You were watching?', next: 'watch' },
        ],
      },
      ask: { text: "Greenway Sprint. Four gates, one clock. Loaner bike's at the north trailhead. Don't cut the berm — soil's still soft from Tuesday.", end: true },
      watch: { text: 'I watch the trail, not you. Four gates in order. Bike is at the north trailhead. The berm is closed in spirit, if not on the map.', end: true },
    },
    complete: { flags: ['tobias.intro'], chapter: 2, objective: 'Greenway Sprint · clear the four trail gates', summary: 'Tobias set the sprint: four gates north of the square, and a berm that will not forgive a shortcut.' },
  },
  'rae-thread': {
    id: 'rae-thread', kind: 'thread', contact: 'rae', title: 'Service lane',
    start: 'start',
    nodes: {
      start: {
        text: "Saw the board. If you're taking the sprint, the service lane behind Motor Works is open. Saves you the square.",
        choices: [
          { label: 'Thanks. I owe you one.', next: 'ally', flag: 'rae.ally', effect: 'tip.race.lane' },
          { label: "I'll stay on the marked trail.", next: 'solo', flag: 'rae.solo' },
        ],
      },
      ally: { text: "Owe me a coffee and we're square. And don't tell Tobias I moved his cones.", end: true },
      solo: { text: 'Suit yourself. The berm is soft and the cones are honest.', end: true },
    },
    complete: { summary: 'Rae offered a service lane through the Motor Works yard.' },
  },
  'june-call': {
    id: 'june-call', kind: 'call', contact: 'june', title: 'The closing bell',
    start: 'start',
    nodes: {
      start: {
        text: 'June Calloway, night registrar at Crystal Bridges. You moved the market crates without cracking a seal. I noticed.',
        choices: [
          { label: 'What do you need?', next: 'need' },
          { label: "I don't work for the gallery.", next: 'gallery' },
        ],
      },
      need: { text: "A print left the collection on a loan nobody signed. I want it back in the North Forest portfolio before the closing bell. Gallery two. Stay out of the amber light.", end: true },
      gallery: { text: "You'd be working for the print, not the gallery. Pond at Dusk. It belongs to the person who pulled it. Gallery two, before the closing bell.", end: true },
    },
    complete: { flags: ['june.intro', 'unknown.contact'], chapter: 3, objective: 'After the Closing Bell · lift the Pond at Dusk print from gallery two', summary: 'June wants the Pond at Dusk print back in its portfolio before the closing bell. Gallery two. Amber light means patrol.' },
  },
  'unknown-thread': {
    id: 'unknown-thread', kind: 'thread', contact: 'unknown', title: 'East camera',
    start: 'start',
    nodes: {
      start: {
        text: "You don't know me. The east camera resets at 9:40. June knows the lights; I know the clock.",
        choices: [
          { label: 'Who is this?', next: 'who', flag: 'penn.trust', effect: 'closing.penn' },
          { label: "I'll follow June.", next: 'june', flag: 'closing.june' },
        ],
      },
      who: { text: 'The person who pulled the print. Call me Hollis. Trust June\u2019s lights and my clock, and the North Forest goes home.', end: true, flag: 'penn.named' },
      june: { text: "Then follow her. She's careful. Careful isn't the same as right.", end: true },
    },
    complete: { summary: 'A withheld number offered a clock for the east camera. June offered the lights.' },
  },
  'epilogue-penn': {
    id: 'epilogue-penn', kind: 'call', contact: 'unknown', title: 'The North Forest',
    start: 'start',
    nodes: {
      start: {
        text: "Hollis. The print's in the flat file, June signed the cancellation, and the North Forest is whole again. Come by the studio when the rain stops.",
        choices: [
          { label: "Glad it's home.", next: 'home' },
          { label: 'Keep the coffee warm.', next: 'coffee' },
        ],
      },
      home: { text: 'So am I. First press is yours. Bring a steady hand.', end: true },
      coffee: { text: 'Always do. Bring your own cup.', end: true },
    },
    complete: { flags: ['story.complete'], chapter: 4, objective: null, summary: 'The Pond at Dusk print went back to Hollis Penn. The North Forest portfolio is whole.' },
  },
  'epilogue-june': {
    id: 'epilogue-june', kind: 'call', contact: 'june', title: 'The North Forest',
    start: 'start',
    nodes: {
      start: {
        text: "The print is back in the portfolio. The loan file is thinner than it was. I won't ask which of us you believed.",
        choices: [
          { label: "It's home. That's what matters.", next: 'home' },
          { label: 'You were right to call.', next: 'right' },
        ],
      },
      home: { text: 'It is. The lights are off. Go home, driver.', end: true },
      right: { text: 'I hope so. Goodnight.', end: true },
    },
    complete: { flags: ['story.complete'], chapter: 4, objective: null, summary: 'The print went back into the North Forest portfolio. June kept the loan file to herself.' },
  },
  'epilogue-maren': {
    id: 'epilogue-maren', kind: 'call', contact: 'maren', title: 'Shift over',
    start: 'start',
    nodes: {
      start: {
        text: 'Gallery called. Something about a print and a closing bell. They sounded satisfied, which is rare. Shift is over.',
        choices: [
          { label: 'Any paperwork?', next: 'paper' },
          { label: 'Tell them the North Forest says thanks.', next: 'thanks' },
        ],
      },
      paper: { text: "None I'm signing. Go home.", end: true },
      thanks: { text: "I'll tell them nothing. Goodnight.", end: true },
    },
    complete: { flags: ['story.complete'], chapter: 4, objective: null, summary: 'The gallery closed satisfied. Maren let the shift end without a lecture.' },
  },
  'delivery-fail': {
    id: 'delivery-fail', kind: 'thread', contact: 'maren', title: 'Market run',
    start: 'start',
    nodes: { start: { text: 'Heard the market run came apart. No lecture. The board is still there when you are.', end: true } },
  },
  'race-fail': {
    id: 'race-fail', kind: 'thread', contact: 'tobias', title: 'Sprint',
    start: 'start',
    nodes: { start: { text: "Sprint's still open. Gates do not move. Neither does the clock.", end: true } },
  },
  'heist-fail': {
    id: 'heist-fail', kind: 'thread', contact: 'june', title: 'Gallery',
    start: 'start',
    nodes: { start: { text: 'The gallery is closed for the night. The print is still here. So is the amber light.', end: true } },
  },
}

export const introScript = 'intro-call'
export const ringSeconds = 18
