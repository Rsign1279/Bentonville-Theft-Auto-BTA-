/** The crew shares one mission cursor and keeps a separate profile for each lead. */

import {defaultLeadAppearance} from '../entities/leadAppearance';

export const regionalLeads = {
  rowan: {...defaultLeadAppearance, id: 'rowan', name: 'Rowan Bell'},
  drew: {id: 'drew', name: 'Drew Pike', variant: 2, jacket: 0x436c73, trousers: 0x2d3846,
    trim: 0x31545b, cap: 0xd1a365, pack: 0x514836},
} as const;

export type RegionalLeadId = keyof typeof regionalLeads;
export type RegionalLead = typeof regionalLeads[RegionalLeadId];
export type BondAction = 'greet' | 'text' | 'call' | 'hangout' | 'gym' | 'drive';
export type BondContact = 'partner' | 'maren' | 'tobias' | 'june' | 'rae' | 'unknown';
type Contract = 'delivery' | 'race' | 'heist';
type ContractOutcome = 'start' | 'complete' | 'fail';
type Point = Readonly<{x: number; z: number}>;

const contacts: readonly BondContact[] = ['partner', 'maren', 'tobias', 'june', 'rae', 'unknown'];
const jobs: readonly Contract[] = ['delivery', 'race', 'heist'];
const stats = {
  greet: {points: 1, cooldown: 15, minimum: 0},
  text: {points: 2, cooldown: 18, minimum: 0},
  call: {points: 3, cooldown: 35, minimum: 2},
  hangout: {points: 4, cooldown: 45, minimum: 8},
  gym: {points: 4, cooldown: 45, minimum: 2},
  drive: {points: 5, cooldown: 60, minimum: 12},
} satisfies Record<BondAction, {points: number; cooldown: number; minimum: number}>;

export const regionalStorySites = {
  square: {name: 'Bentonville Square', x: -12, z: 20},
  workshop: {name: 'Motor Works', x: 156, z: 174},
  gardens: {name: 'Compton Gardens', x: 115, z: -317},
  gallery: {name: 'Museum Way', x: 447, z: -626},
  market: {name: '8th Street Market', x: 453, z: 546},
} as const;

export type StorySite = keyof typeof regionalStorySites;
type Stage = {
  title: string;
  site: StorySite;
  prompt: string;
  objective: string;
  reply: string;
  lead?: RegionalLeadId;
  balance?: number;
  cash?: number;
};

const stages: readonly Stage[] = [
  {
    title: 'The Switchyard Shuffle', site: 'square', prompt: 'Read the relay desk',
    objective: 'Check the relay desk at Bentonville Square',
    reply: 'Our first show went sideways. The demonstration case went north and its stage pass went south. Let’s put the show back together.',
  },
  {
    title: 'Rainy Day Fund', site: 'workshop', prompt: 'Reserve the relay kit',
    objective: 'Build a $400 reserve, then visit Motor Works',
    reply: 'The kit is ready. Try the route notes at Compton Gardens while the crew charges the stage props.',
    balance: 400, cash: -120,
  },
  {
    title: 'A Cue in the Garden', site: 'gardens', prompt: 'Read the crew’s route notes',
    objective: 'Check the route notes at Compton Gardens',
    reply: 'Two desks, two crew members. Rowan checks in at Museum Way and Drew handles the market. The gallery desk can start the timed relay.',
  },
  {
    title: 'Gallery Handoff', site: 'gallery', prompt: 'Start the crew relay',
    objective: 'Have Rowan check in at Museum Way',
    reply: 'Rowan has checked the case. Switch to Drew and take the next cue at 8th Street Market. The clock starts now.',
    lead: 'rowan',
  },
  {
    title: 'Market Handoff', site: 'market', prompt: 'Check in with the market crew',
    objective: 'Have Drew check in at 8th Street Market',
    reply: 'Drew matched the stage pass to the case. Bring the crew report back to Bentonville Square.',
    lead: 'drew',
  },
  {
    title: 'Back on the Board', site: 'square', prompt: 'Close the crew relay',
    objective: 'Return the crew report to Bentonville Square',
    reply: 'The show is back on, and the Porch Report has finally updated its headline. Both crew members earned a thank-you.',
    cash: 285,
  },
];

/** Follow-up contracts that open across the region once the Switchyard Shuffle is home. */
export const regionalSequelSites = {
  rogersRink: {name: 'Rogers Rink Lot', x: 1440, z: -1630},
  rogersBox: {name: 'Rogers Ticket Window', x: 1090, z: -1960},
  bridgesNorth: {name: 'Crystal Bridges North Trail', x: 149, z: -800},
  bridgesSpring: {name: 'Crystal Bridges Spring Loop', x: 288, z: -957},
  springdaleDepot: {name: 'Springdale Depot Plaza', x: 1440, z: 1565},
  springdaleStage: {name: 'Springdale Band Shell', x: 1950, z: 922},
} as const

export type SequelSite = keyof typeof regionalSequelSites;
type Beat = {site: SequelSite; lead: RegionalLeadId; prompt: string; objective: string; reply: string; cash?: number};
type SequelContract = {title: string; area: string; earned?: number; headline: string; feed: string; beats: readonly [Beat, Beat]};

export const regionalSequels: readonly SequelContract[] = [
  {
    title: 'Rogers Rink Rerun', area: 'Rogers',
    headline: 'The Porch Report · Rogers rink adds a second Zamboni “for morale.”',
    feed: '@SkateMomRogers: anyone else see a kid in a teal jacket carrying a trophy case like a pizza? 10/10 form',
    beats: [
      {site: 'rogersRink', lead: 'rowan', prompt: 'Pick up the rink trophy case',
        objective: 'Have Rowan pick up the trophy case at the Rogers Rink Lot',
        reply: 'Rowan signed for the trophy case. Drew has the ticket stubs at the Rogers Ticket Window.'},
      {site: 'rogersBox', lead: 'drew', prompt: 'Match the ticket stubs',
        objective: 'Have Drew match the ticket stubs at the Rogers Ticket Window',
        reply: 'Drew matched every stub. The Saturday skate night is back on, and the rink paid the crew.', cash: 240},
    ],
  },
  {
    title: 'Trail Mix-Up', area: 'Crystal Bridges trails',
    headline: 'TownLoop · Trail sculpture reported missing turns out to be facing the other way.',
    feed: '@BentonBirdNerd: the heron statue is back and honestly it looks smug about it',
    beats: [
      {site: 'bridgesNorth', lead: 'drew', prompt: 'Read the trail sign-in sheet',
        objective: 'Have Drew read the sign-in sheet on the Crystal Bridges North Trail',
        reply: 'Drew found the mix-up: the sculpture crate went the long way round. Rowan can meet it at the Spring Loop.'},
      {site: 'bridgesSpring', lead: 'rowan', prompt: 'Turn the sculpture around',
        objective: 'Have Rowan straighten the sculpture at the Crystal Bridges Spring Loop',
        reply: 'Rowan turned the heron to face the water. The trail crew sent a thank-you and a tip jar.', cash: 310},
    ],
  },
  {
    title: 'Springdale Encore', area: 'Springdale', earned: 1500,
    headline: 'The Porch Report · Springdale band shell confirms it is “still very much a shell.”',
    feed: '@SpringdaleSoundGuy: if you borrowed our encore banner please return it, we have one (1) encore',
    beats: [
      {site: 'springdaleDepot', lead: 'rowan', prompt: 'Book the encore banner',
        objective: 'Have Rowan book the encore banner at Springdale Depot Plaza',
        reply: 'Rowan booked the banner. Drew is the friendly face the band asked for at the Springdale Band Shell.'},
      {site: 'springdaleStage', lead: 'drew', prompt: 'Hang the encore banner',
        objective: 'Have Drew hang the encore banner at the Springdale Band Shell',
        reply: 'The banner is up and the band played two encores. The whole crew is a local favorite now.', cash: 450},
    ],
  },
];
const sequelBeats = regionalSequels.flatMap(contract => contract.beats);

/** Friendship tiers shown on the phone. */
export function friendshipLevel(points: number): string {
  return points >= 80 ? 'Best Friends' : points >= 50 ? 'Close Friends' : points >= 25 ? 'Friends' : points >= 8 ? 'Pals' : 'Acquaintances';
}

const timedStart = 4;
const relaySeconds = 660;
const radiusSquared = 3.4 * 3.4;

interface LeadProfile {
  health: number;
  rapport: Partial<Record<BondContact, number>>;
  cooldowns: Partial<Record<`${BondContact}:${BondAction}`, number>>;
}

interface RegionalStorySave {
  version: 1;
  active: RegionalLeadId;
  stage: number;
  routeLeft: number;
  elapsed: number;
  reputation: number;
  sequel: number;
  finishes: Contract[];
  crew: Record<RegionalLeadId, LeadProfile>;
}

export interface RegionalStoryActor extends Point {
  readonly cash: number;
  readonly stars: number;
  readonly onFoot: boolean;
}

export interface RegionalStoryView {
  readonly chapter: number;
  readonly title: string;
  readonly objective: string;
  readonly prompt: string;
  readonly target: Point | null;
  readonly lead: RegionalLead;
  readonly started: boolean;
  readonly complete: boolean;
  readonly secondsLeft: number;
  readonly reputation: number;
  readonly reputationName: string;
  readonly partnerFriendship: number;
  readonly headline: string;
  /** True while either the relay or a regional follow-up contract is in progress. */
  readonly ongoing: boolean;
  readonly area: string;
  readonly contractsDone: number;
  readonly friendshipLevel: string;
  readonly feed: readonly string[];
}

export interface RegionalStoryInteraction {
  readonly kind: 'blocked' | 'step' | 'complete';
  readonly text: string;
  readonly cash: number;
}

const numeric = (value: unknown, fallback: number, low: number, high: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function profile(value: unknown, elapsed: number): LeadProfile {
  const data = object(value), rapport = object(data.rapport), cooldowns = object(data.cooldowns);
  const out: LeadProfile = {health: numeric(data.health, 100, 1, 100), rapport: {}, cooldowns: {}};
  for (const contact of contacts) {
    const score = Math.floor(numeric(rapport[contact], 0, 0, 100));
    if (score) out.rapport[contact] = score;
    for (const action of Object.keys(stats) as BondAction[]) {
      const key = `${contact}:${action}` as const;
      const next = numeric(cooldowns[key], 0, 0, elapsed + stats[action].cooldown);
      if (next > elapsed) out.cooldowns[key] = next;
    }
  }
  return out;
}

function decode(value: unknown): RegionalStorySave {
  const raw = object(value);
  const data = raw.version === 1 ? raw : {};
  const elapsed = numeric(data.elapsed, 0, 0, 1e12);
  const routeLeft = numeric(data.routeLeft, 0, 0, relaySeconds);
  let stage = Math.floor(numeric(data.stage, 0, 0, stages.length));
  if (stage >= timedStart && stage < stages.length && routeLeft === 0) stage = timedStart - 1;
  const crew = object(data.crew);
  const remembered = data.finishes;
  const finishes = Array.isArray(remembered) ? jobs.filter(job => remembered.includes(job)) : [];
  return {
    version: 1,
    active: data.active === 'drew' ? 'drew' : 'rowan',
    stage,
    elapsed,
    routeLeft: stage >= timedStart && stage < stages.length ? routeLeft : 0,
    reputation: Math.floor(numeric(data.reputation, 0, 0, 100)),
    sequel: stage >= stages.length ? Math.floor(numeric(data.sequel, 0, 0, sequelBeats.length)) : 0,
    finishes,
    crew: {rowan: profile(crew.rowan, elapsed), drew: profile(crew.drew, elapsed)},
  };
}

/** Per-world site overrides. The Bentonville replica uses its own native metres. */
export type RegionalSiteOverrides = {
  story?: Readonly<Record<StorySite, Readonly<Point & {name: string}>>>;
  sequel?: Readonly<Record<SequelSite, Readonly<Point & {name: string}>>>;
};

export class RegionalStory {
  private state = decode(null);

  constructor(private readonly sites: RegionalSiteOverrides = {}) {}

  private storySite(site: StorySite) { return (this.sites.story ?? regionalStorySites)[site]; }
  private sequelSite(site: SequelSite) { return (this.sites.sequel ?? regionalSequelSites)[site]; }

  load(value: unknown) {
    this.state = decode(value);
  }

  save(activeHealth: number): RegionalStorySave {
    const crew = this.state.crew;
    const snapshot: RegionalStorySave = {...this.state, finishes: [...this.state.finishes], crew: {
      rowan: {...crew.rowan, rapport: {...crew.rowan.rapport}, cooldowns: {...crew.rowan.cooldowns}},
      drew: {...crew.drew, rapport: {...crew.drew.rapport}, cooldowns: {...crew.drew.cooldowns}},
    }};
    snapshot.crew[this.state.active].health = numeric(activeHealth, crew[this.state.active].health, 1, 100);
    return snapshot;
  }

  get lead(): RegionalLead { return regionalLeads[this.state.active]; }

  /** Change crew ownership without changing the shared scene, vehicle or mission. */
  switchLead(activeHealth: number): {lead: RegionalLead; health: number} {
    const current = this.state.active;
    const record = this.state.crew[current];
    record.health = numeric(activeHealth, record.health, 1, 100);
    this.state.active = current === 'rowan' ? 'drew' : 'rowan';
    return {lead: this.lead, health: this.state.crew[this.state.active].health};
  }

  update(seconds: number): string | null {
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    this.state.elapsed = Math.min(1e12, this.state.elapsed + seconds);
    if (this.state.stage < timedStart || this.state.stage >= stages.length) return null;
    this.state.routeLeft = Math.max(0, this.state.routeLeft - seconds);
    if (this.state.routeLeft > 0) return null;
    this.state.stage = timedStart - 1;
    return 'The relay clock ran out. Check in at Museum Way to try again.';
  }

  friendship(contact: BondContact = 'partner'): number {
    return this.state.crew[this.state.active].rapport[contact] ?? 0;
  }

  bond(action: BondAction, seconds = 0, contact: BondContact = 'partner'): boolean {
    if (!Object.hasOwn(stats, action) || !contacts.includes(contact) || !Number.isFinite(seconds)) return false;
    const rule = stats[action];
    if (seconds < rule.minimum) return false;
    const record = this.state.crew[this.state.active], key = `${contact}:${action}` as const;
    const current = record.rapport[contact] ?? 0;
    if (current >= 100 || (record.cooldowns[key] ?? 0) > this.state.elapsed) return false;
    record.rapport[contact] = Math.min(100, current + rule.points);
    record.cooldowns[key] = this.state.elapsed + rule.cooldown;
    return true;
  }

  contract(job: Contract, outcome: ContractOutcome) {
    if (outcome === 'complete' && jobs.includes(job) && !this.state.finishes.includes(job)) {
      this.state.finishes.push(job);
      this.raiseReputation(job === 'heist' ? 13 : 8);
    }
  }

  /** Seconds until an action can raise friendship again with this contact. */
  cooldown(action: BondAction, contact: BondContact = 'partner'): number {
    const until = this.state.crew[this.state.active].cooldowns[`${contact}:${action}`] ?? 0;
    return Math.max(0, Math.ceil(until - this.state.elapsed));
  }

  view(actor: RegionalStoryActor): RegionalStoryView {
    const {stage, reputation, routeLeft} = this.state;
    const chapter = stages[stage];
    const friendship = this.friendship();
    const doneContracts = Math.floor(this.state.sequel / 2);
    const feed = regionalSequels.slice(0, doneContracts).map(contract => contract.feed).reverse();
    if (!chapter) {
      const beat = sequelBeats[this.state.sequel], contract = regionalSequels[doneContracts];
      const site = beat ? this.sequelSite(beat.site) : null;
      const objective = !beat || !contract ? 'Every regional contract is wrapped. Enjoy the region.'
        : this.state.sequel % 2 === 0 && contract.earned ? `Earn $${contract.earned}, then: ${beat.objective}` : beat.objective;
      return {
        chapter: stages.length + doneContracts + 1,
        title: contract?.title ?? 'The Region Is Home',
        objective,
        prompt: beat && site && actor.onFoot && this.near(actor, site) ? beat.prompt : '',
        target: site, lead: this.lead, started: true, complete: true,
        secondsLeft: 0, reputation,
        reputationName: reputation >= 75 ? 'Local Legend' : reputation >= 40 ? 'Local Favorite' : reputation >= 12 ? 'Good Neighbor' : 'Rookie',
        partnerFriendship: friendship,
        headline: (regionalSequels[doneContracts - 1] ?? null)?.headline ?? 'The Porch Report · Good news: original headline finally corrected.',
        ongoing: !!beat, area: contract?.area ?? 'Northwest Arkansas', contractsDone: doneContracts,
        friendshipLevel: friendshipLevel(friendship), feed,
      };
    }
    const site = chapter ? this.storySite(chapter.site) : null;
    return {
      chapter: Math.min(stage + 1, stages.length),
      title: chapter?.title ?? 'The Relay Is Home',
      objective: chapter?.objective ?? 'All regional relay jobs are complete',
      prompt: chapter && site && actor.onFoot && this.near(actor, site) ? chapter.prompt : '',
      target: site,
      lead: this.lead,
      started: stage > 0,
      complete: !chapter,
      secondsLeft: Math.ceil(routeLeft),
      reputation,
      reputationName: reputation >= 75 ? 'Local Legend' : reputation >= 40 ? 'Local Favorite' : reputation >= 12 ? 'Good Neighbor' : 'Rookie',
      partnerFriendship: friendship,
      headline: !chapter ? 'The Porch Report · Good news: original headline finally corrected.'
        : stage > 2 ? 'TownLoop · Tracking two relay cases. One has a better publicist.'
        : 'The Porch Report · Local scoreboard issues a formal statement to itself.',
      ongoing: stage > 0, area: 'Bentonville', contractsDone: 0,
      friendshipLevel: friendshipLevel(friendship), feed,
    };
  }

  interact(actor: RegionalStoryActor): RegionalStoryInteraction | null {
    if (this.state.stage >= stages.length) return this.sequel(actor);
    const stage = stages[this.state.stage];
    if (!stage || !actor.onFoot || !this.near(actor, this.storySite(stage.site))) return null;
    if (actor.stars > 0) return {kind: 'blocked', text: 'Give the crew a minute. Come back when things are quiet.', cash: 0};
    if (stage.balance !== undefined && !(actor.cash >= stage.balance)) {
      return {kind: 'blocked', text: `Keep a $${stage.balance} reserve before booking the kit. Try Market Express or Greenway Sprint.`, cash: 0};
    }
    if (stage.lead && stage.lead !== this.state.active) {
      return {kind: 'blocked', text: `Switch to ${regionalLeads[stage.lead].name} for this handoff.`, cash: 0};
    }
    this.state.stage++;
    if (this.state.stage === timedStart) this.state.routeLeft = relaySeconds;
    const complete = this.state.stage === stages.length;
    if (complete) this.state.routeLeft = 0;
    this.raiseReputation(complete ? 22 : 4);
    this.bond('hangout', 8);
    return {kind: complete ? 'complete' : 'step', text: stage.reply, cash: stage.cash ?? 0};
  }

  private sequel(actor: RegionalStoryActor): RegionalStoryInteraction | null {
    const beat = sequelBeats[this.state.sequel], contract = regionalSequels[Math.floor(this.state.sequel / 2)];
    if (!beat || !contract || !actor.onFoot || !this.near(actor, this.sequelSite(beat.site))) return null;
    if (actor.stars > 0) return {kind: 'blocked', text: 'Give the crew a minute. Come back when things are quiet.', cash: 0};
    if (this.state.sequel % 2 === 0 && contract.earned !== undefined && !(actor.cash >= contract.earned)) {
      return {kind: 'blocked', text: `The ${contract.area} crew wants to see $${contract.earned} in earnings first. Run a few more jobs.`, cash: 0};
    }
    if (beat.lead !== this.state.active) {
      return {kind: 'blocked', text: `Switch to ${regionalLeads[beat.lead].name} for this part of ${contract.title}.`, cash: 0};
    }
    this.state.sequel++;
    const finished = this.state.sequel % 2 === 0;
    this.raiseReputation(finished ? 10 : 3);
    this.bond('hangout', 8);
    return {kind: finished ? 'complete' : 'step', text: beat.reply, cash: beat.cash ?? 0};
  }

  private near(actor: Point, site: Point) {
    return (actor.x - site.x) ** 2 + (actor.z - site.z) ** 2 <= radiusSquared;
  }

  private raiseReputation(points: number) {
    this.state.reputation = Math.min(100, this.state.reputation + points);
  }
}
