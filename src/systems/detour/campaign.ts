import {DETOUR_DIALOGUE} from './dialogue';
import {DETOUR_PLACES, DETOUR_STAFF_ZONES, type DetourMap} from './places';
import {CHAPTER_HOOK_IDS} from './chapterHooks';
import {decodeDetour, missionsFor} from './save';
import type {DetourStoryId} from './storyCatalog';
import {
  DETOUR_LEADS, type Condition, type DetourActor, type DetourDialogueView, type DetourEvent, type DetourIntent,
  type DetourSnapshot, type DetourState, type DetourTarget, type DetourView, type Effect, type Ending, type Flag,
  type LeadId, type LeadValues, type Mission, type Step, type StoryVehicle, type VehicleRequirement,
} from './types';

export const DETOUR_KEYS_TRUST = 55;
export const DETOUR_KEYS_VAN_CONDITION = 40;
export const DETOUR_SERVICE_REDEMPTION_TRUST = 70;
export const DETOUR_LOANER_TRUST = 40;
const other = (lead: LeadId): LeadId => lead === 'raul' ? 'samantha' : 'raul';
const pair = <T>(value: T): LeadValues<T> => ({raul: value, samantha: value});
const bounds = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const near = (actor: {x: number; z: number}, target: {x: number; z: number}, radius: number) =>
  Math.hypot(actor.x - target.x, actor.z - target.z) <= radius;
const findStep = (steps: readonly Step[], id: string | undefined, fallback: number) => {
  const found = id === undefined ? -1 : steps.findIndex(step => step.id === id);
  return found < 0 ? fallback : found;
};
const dialogueAt = (step: Step | undefined) => step?.kind === 'talk' ? DETOUR_DIALOGUE[step.dialogue] : undefined;

export function detourEnding(state: Pick<DetourState, 'trust' | 'van' | 'flags'>): Exclude<Ending, ''> {
  return state.trust >= DETOUR_KEYS_TRUST && state.van.condition >= DETOUR_KEYS_VAN_CONDITION &&
    (!state.flags.includes('wrongVanService') || state.trust >= DETOUR_SERVICE_REDEMPTION_TRUST) ? 'keys' : 'bill';
}

export class DetourCampaign {
  state: DetourState;
  private guestLead: LeadId | null = null;
  private mirrorLead: LeadId | null = null;

  constructor(raw?: unknown, story: DetourStoryId = 'detour', private readonly map?: DetourMap) {
    this.state = decodeDetour(raw, story, map);
  }
  get controlledLead(): LeadId {
    return this.mirrorLead ?? (this.guestLead ? other(this.guestLead) : this.state.active);
  }
  get mission(): Mission | undefined { return missionsFor(this.state.story)[this.state.mission]; }
  private get outer(): Step | undefined { return this.mission?.steps[this.state.step]; }
  get switchUnlocked() { return this.state.story === 'detour' && this.state.completed.includes(2); }

  load(raw: unknown) { this.state = decodeDetour(raw, this.state.story, this.map); }
  save(): DetourState { return structuredClone(this.state); }

  start(_actor?: DetourActor): DetourEvent[] {
    if (this.state.mode === 'on') return this.projection(true);
    this.state.mode = 'on';
    if (!this.state.running && this.state.mission === 0 && !this.state.completed.length) return this.startMission();
    return this.projection(true);
  }

  stop(): DetourEvent[] {
    this.state.mode = 'off';
    return [{type: 'dialogueClosed'}, {type: 'removeVehicle'}];
  }

  startMission(_actor?: DetourActor): DetourEvent[] {
    const mission = this.mission;
    if (this.state.mode === 'off' || this.state.running || !mission || this.mirrorLead) return [];
    const events: DetourEvent[] = [];
    this.state.running = true;
    this.state.day = mission.day;
    this.state.hour = mission.hour;
    this.state.active = mission.lead;
    this.state.companion = 'stay';
    events.push({type: 'companion', following: false}, {type: 'lead', lead: this.controlledLead},
      {type: 'hour', hour: this.state.hour}, this.closureEvent());
    for (const lead of DETOUR_LEADS) {
      const at = mission.placements?.[lead];
      if (at) this.placeLead(lead, at, events);
    }
    this.effects(mission.effects, events);
    this.go(findStep(mission.steps, mission.start, 0), events);
    if (!events.some(event => event.type === 'teleport' && event.lead === this.controlledLead)) {
      events.push(this.teleport(this.controlledLead));
    }
    return events;
  }

  setGuestLead(lead: LeadId | null, actor?: DetourActor): DetourEvent[] {
    if (lead === this.guestLead || this.mirrorLead) return [];
    const prior = this.controlledLead;
    if (actor && this.state.mode === 'on') this.remember(prior, actor);
    this.guestLead = lead;
    if (this.state.mode === 'off') return [];
    const events: DetourEvent[] = [{type: 'dialogueClosed'}];
    if (lead && this.state.companion === 'follow') {
      this.state.companion = 'stay';
      events.push({type: 'companion', following: false});
    }
    if (prior !== this.controlledLead) events.push({type: 'lead', lead: this.controlledLead}, this.teleport(this.controlledLead));
    const dialogue = this.dialogue(this.controlledLead);
    if (dialogue) events.push({type: 'dialogue', ...dialogue});
    return events;
  }

  private stepFor(lead: LeadId) {
    const outer = this.outer;
    return outer?.kind === 'parallel' ? outer[lead][this.state.cursor[lead]] : outer;
  }

  private matches(step: Step, lead: LeadId): boolean {
    return !('lead' in step) || step.lead === 'either' || step.lead === lead;
  }

  private switchable(lead: LeadId): boolean {
    if (this.state.mode === 'off') return false;
    if (!this.state.running) return this.switchUnlocked && !this.guestLead && !this.mirrorLead;
    const outer = this.outer;
    if (outer?.kind === 'switch') return this.guestLead || this.mirrorLead ? outer.to === lead : true;
    if (outer?.kind !== 'parallel' || this.guestLead || this.mirrorLead) return false;
    return DETOUR_LEADS.every(id => this.state.cursor[id] < outer[id].length);
  }

  private targetAt(id: string, radius?: number): DetourTarget | null {
    const place = (this.map?.places ?? DETOUR_PLACES)[id];
    return place ? {id, x: place.x, z: place.z, radius: radius ?? place.radius ?? 4} : null;
  }

  private objectiveTarget(step: Step, lead: LeadId): DetourTarget | null {
    if (step.kind === 'goto' || step.kind === 'talk') return this.targetAt(step.place, step.kind === 'goto' ? step.radius : undefined);
    if (step.kind === 'walk' || step.kind === 'drive') return this.targetAt(step.route[this.state.route[lead]], step.kind === 'drive' ? 12 : undefined);
    return null;
  }

  private requirement(step: Step): VehicleRequirement {
    if (step.kind === 'walk' || step.kind === 'talk') return 'foot';
    if (step.kind === 'goto') return step.mode ?? 'any';
    if (step.kind !== 'drive') return 'any';
    if (step.vehicle === 'van' && this.state.van.lost) return this.state.van.kind === 'loaner' ? 'loaner' : 'foot';
    return step.vehicle === 'any' ? 'vehicle' : step.vehicle;
  }

  private dialogue(lead: LeadId): DetourDialogueView | null {
    const node = dialogueAt(this.stepFor(lead))?.[this.state.nodes[lead]];
    if (!node) return null;
    return {speaker: node.speaker, text: node.text, options: node.choices?.map(choice => choice.label) ?? [], canContinue: !node.choices?.length};
  }

  private stepCode(lead: LeadId) {
    return this.state.step + (Math.min(15, this.state.cursor[lead]) << 6) + (this.state.route[lead] << 10)
      + ((this.state.nodes[lead] + 1) << 13);
  }

  view(actor?: DetourActor): DetourView {
    const lead = actor?.lead ?? this.controlledLead;
    const mission = this.mission;
    const base: DetourView = {objective: '', prompt: '', target: null, lead, canSwitch: this.switchable(lead),
      switchUnlocked: this.switchUnlocked, kind: 'off', missionName: mission?.title ?? '', stepId: '', stepCode: this.stepCode(lead),
      vehicle: 'any', options: [], dialogue: null};
    if (this.state.mode === 'off') return base;
    if (!mission) return {...base, kind: 'complete', objective: 'The weekend is yours to explore.'};
    if (!this.state.running) {
      const first = mission.steps[findStep(mission.steps, mission.start, 0)];
      const target = mission.startAt ? this.targetAt(mission.startAt, 9) : first ? this.objectiveTarget(first, lead) : null;
      return {...base, kind: 'start', objective: `Next up · ${mission.title}`, prompt: 'Start next mission', target};
    }
    const step = this.stepFor(lead);
    if (!step || !this.matches(step, lead)) {
      const objective = step && 'lead' in step && step.lead !== 'either'
        ? `Your partner is working on ${mission.title}.` : 'Meet your partner after their next objective.';
      return {...base, kind: 'waiting', objective, stepId: step?.id ?? ''};
    }
    const target = this.objectiveTarget(step, lead);
    const dialogue = this.dialogue(lead);
    const prompt = step.kind === 'talk' ? dialogue ? 'Continue conversation' : `Talk to ${step.npc}`
      : step.kind === 'switch' ? 'Switch lead' : step.kind === 'beat' ? 'Continue' : '';
    return {...base, kind: step.kind, objective: step.objective, prompt, target, stepId: step.id, dialogue,
      options: dialogue?.options ?? [], vehicle: this.requirement(step),
      ...(step.kind === 'talk' ? {npc: step.npc} : {}), ...(step.kind === 'walk' && step.escort ? {escort: step.escort} : {}),
      ...(step.kind === 'drive' && step.tail ? {tail: step.tail} : {})};
  }

  private eligible(actor: DetourActor, target: DetourTarget | null, requirement: VehicleRequirement, margin = 0) {
    if (!target || !near(actor, target, target.radius + margin)) return false;
    if (requirement === 'foot') return !actor.vehicle || (actor.vehicle === 'bike' && this.state.van.lost && this.state.van.kind === 'none');
    if (requirement === 'vehicle') return !!actor.vehicle;
    return requirement === 'any' || actor.vehicle === requirement;
  }

  private remember(lead: LeadId, actor: DetourActor) {
    if (!Number.isFinite(actor.x) || !Number.isFinite(actor.z)) return;
    const pose = this.state.leads[lead];
    pose.x = actor.x;
    pose.z = actor.z;
    if (actor.yaw !== undefined && Number.isFinite(actor.yaw)) pose.yaw = actor.yaw;
    if (actor.health !== undefined && Number.isFinite(actor.health)) pose.health = bounds(actor.health, 1);
    pose.inVan = actor.vehicle === 'van' || actor.vehicle === 'loaner';
    if (pose.inVan) this.trackVan(actor.x, actor.z, pose.yaw);
  }

  trackCompanion(x: number, z: number, yaw: number, inVan = false) {
    if (this.state.companion !== 'follow' || this.guestLead || this.mirrorLead) return;
    Object.assign(this.state.leads[other(this.controlledLead)], {x, z, yaw, inVan});
  }

  trackVan(x: number, z: number, yaw: number) {
    if (this.state.van.kind !== 'none') Object.assign(this.state.van, {x, z, yaw});
  }

  private arrive(lead: LeadId, actor: DetourActor, margin = 0): DetourEvent[] {
    const step = this.stepFor(lead);
    if (!step || !this.matches(step, lead) || !['goto', 'drive', 'walk'].includes(step.kind)) return [];
    if (!this.eligible(actor, this.objectiveTarget(step, lead), this.requirement(step), margin)) return [];
    if ((step.kind === 'drive' || step.kind === 'walk') && this.state.route[lead] + 1 < step.route.length) {
      this.state.route[lead]++;
      return [];
    }
    return this.advance(lead);
  }

  private talk(lead: LeadId, actor: DetourActor, margin = 0): DetourEvent[] {
    const step = this.stepFor(lead);
    if (!step || step.kind !== 'talk' || !this.matches(step, lead)) return [];
    const nodes = dialogueAt(step);
    const index = this.state.nodes[lead];
    if (index < 0 && !this.eligible(actor, this.objectiveTarget(step, lead), 'foot', margin)) return [];
    if (nodes?.[index]?.choices?.length) return [];
    if (!nodes || index + 1 >= nodes.length) return this.advance(lead);
    this.setNode(lead, index + 1);
    return this.dialogueEvent(lead);
  }

  private setNode(lead: LeadId, node: number) {
    this.state.nodes[lead] = node;
    this.state.node = this.state.nodes[this.state.active];
  }

  private dialogueEvent(lead: LeadId): DetourEvent[] {
    if (lead !== this.controlledLead) return [];
    const node = this.dialogue(lead);
    return node ? [{type: 'dialogue', ...node}] : [{type: 'dialogueClosed'}];
  }

  interact(actor: DetourActor): DetourEvent[] {
    if (this.state.mode === 'off' || this.mirrorLead) return [];
    const lead = this.controlledLead;
    this.remember(lead, actor);
    if (!this.state.running) {
      const target = this.view().target;
      return !target || near(actor, target, target.radius) ? this.startMission(actor) : [];
    }
    const step = this.stepFor(lead);
    if (step?.kind === 'talk') return this.talk(lead, actor);
    if (step?.kind === 'beat') return this.advance(lead);
    if (step?.kind === 'switch') return this.switchLead(actor);
    return this.arrive(lead, actor);
  }

  choose(index: number, _actor?: DetourActor): DetourEvent[] {
    return this.mirrorLead || this.state.mode === 'off' ? [] : this.chooseFor(this.controlledLead, index);
  }

  private chooseFor(lead: LeadId, index: number): DetourEvent[] {
    const step = this.stepFor(lead);
    if (!step || step.kind !== 'talk' || !this.matches(step, lead) || !Number.isInteger(index)) return [];
    const nodes = dialogueAt(step);
    const node = this.state.nodes[lead];
    const line = nodes?.[node];
    if (!line) return [];
    if (!line.choices?.length) {
      if (index !== 0) return [];
      if (!nodes?.[node + 1]) return this.advance(lead);
      this.setNode(lead, node + 1);
      return this.dialogueEvent(lead);
    }
    const choice = line.choices[index];
    if (!choice) return [];
    const events: DetourEvent[] = [];
    this.effects(choice.effects, events);
    if (choice.next !== undefined && dialogueAt(step)?.[choice.next]) {
      this.setNode(lead, choice.next);
      events.push(...this.dialogueEvent(lead));
    } else events.push(...this.advance(lead, choice.step));
    return events;
  }

  switchLead(actor: DetourActor): DetourEvent[] {
    const lead = this.controlledLead;
    if (!this.switchable(lead) || this.mirrorLead) return [];
    this.remember(lead, actor);
    const outer = this.outer;
    const events: DetourEvent[] = [{type: 'dialogueClosed'}];
    this.select(this.state.running && outer?.kind === 'switch' ? outer.to : other(lead), events);
    if (this.state.running && outer?.kind === 'switch') events.push(...this.advance(this.state.active));
    return events;
  }

  meetUp(): DetourEvent[] {
    if (this.state.mode === 'off' || !this.switchUnlocked || this.guestLead || this.mirrorLead || this.state.running) return [];
    const following = this.state.companion !== 'follow';
    this.state.companion = following ? 'follow' : 'stay';
    return [{type: 'companion', following}, {type: 'toast', text: following ? 'Meet Up is on. Explore together.' : 'Your partner will wait here.'}];
  }

  checkIn(): DetourEvent[] {
    if (this.state.mode === 'off' || this.state.story !== 'detour' || this.mirrorLead || this.state.day === 'fri') return [];
    const flag = this.state.day === 'sat' ? 'mayaUpdatedSat' : 'mayaUpdatedSun';
    if (this.state.flags.includes(flag)) return [];
    this.addFlag(flag);
    this.state.trust = bounds(this.state.trust + 5);
    return [{type: 'toast', text: 'Maya got the update. Thanks for keeping her in the loop.'}];
  }

  onVanDamage(damage: number): DetourEvent[] {
    if (this.state.mode === 'off' || this.state.van.kind !== 'van' || !Number.isFinite(damage) || damage <= 0 || this.mirrorLead) return [];
    this.state.van.condition = bounds(this.state.van.condition - damage);
    return this.state.van.condition === 0 ? this.loseVan() : [];
  }

  private loseVan(): DetourEvent[] {
    const events: DetourEvent[] = [{type: 'removeVehicle'}];
    this.state.van.lost = true;
    this.state.van.condition = 0;
    this.state.van.kind = 'none';
    this.addFlag('vanLost');
    for (const lead of DETOUR_LEADS) this.state.leads[lead].inVan = false;
    if (this.state.trust >= DETOUR_LOANER_TRUST) {
      this.addFlag('loanerOffered');
      this.spawn('loaner', 'vanBay', events);
      events.push({type: 'toast', text: 'Maya left a smaller loaner at the garage.'});
    } else events.push({type: 'toast', text: 'The van is out of service. Continue on foot or use a bike.'});
    return events;
  }

  onRecognitionTick(dt: number, actor: DetourActor): DetourEvent[] {
    if (this.state.mode === 'off' || this.state.story !== 'detour' || this.state.mission < 2 || this.mirrorLead || !Number.isFinite(dt) || dt <= 0) return [];
    const zone = actor.staffZone ?? (this.map?.staffZones ?? DETOUR_STAFF_ZONES).some(place => near(actor, place, place.radius));
    const driving = actor.vehicle === 'van' && (actor.speed === undefined || actor.speed > .5);
    const old = this.state.recognition;
    if (zone && driving && this.controlledLead === 'raul') this.state.recognition = bounds(old + dt * (this.state.flags.includes('loanVerified') ? 3 : 6));
    else this.state.recognition = bounds(old - dt * 10);
    return old < 60 && this.state.recognition >= 60 ? [{type: 'toast', text: 'Festival staff recognize the van. Park, or try the volunteer desk.'}] : [];
  }

  update(dt: number, actor: DetourActor): DetourEvent[] {
    if (this.state.mode === 'off' || this.mirrorLead || !Number.isFinite(dt) || dt < 0) return [];
    const events: DetourEvent[] = [];
    const lead = this.controlledLead;
    this.remember(lead, actor);
    this.state.elapsed += dt;
    events.push(...this.onRecognitionTick(dt, actor));
    if (lead === 'raul' && this.state.van.kind === 'van') {
      this.state.vanAway = near(actor, this.state.van, 250) ? 0 : this.state.vanAway + dt;
      if (this.state.vanAway >= 60) events.push(...this.loseVan());
    }
    if (!this.state.running) {
      const reconnect = (this.map?.places ?? DETOUR_PLACES).trailReconnect;
      if (this.switchUnlocked && reconnect && near(actor, reconnect, 10) && !this.state.flags.includes('scoutedReconnect')) {
        this.addFlag('scoutedReconnect');
        events.push({type: 'toast', text: 'Trail shortcut noted.'});
      }
      return events;
    }
    const outer = this.outer;
    if (outer && (outer.timer !== undefined || outer.kind === 'beat')) {
      this.state.timer = Math.max(0, this.state.timer - dt);
      if (this.state.timer === 0) {
        if (outer.kind === 'beat') events.push(...this.advance(lead));
        else {
          this.effects(outer.failureEffects, events);
          events.push(...this.advance(lead, outer.onFail, false));
        }
        return events;
      }
    }
    const step = this.stepFor(lead);
    if (step?.kind === 'drive' && step.tail && actor.tailDistance !== undefined && actor.tailDistance <= step.tail.gap) {
      this.state.tailTime += dt;
      if (this.state.tailTime >= step.tail.lose && !this.state.flags.includes('tailNoticed')) {
        this.addFlag('tailNoticed');
        this.state.recognition = bounds(this.state.recognition + 20);
        events.push({type: 'toast', text: 'The trailing car got a clear photo.'});
      }
    } else this.state.tailTime = 0;
    events.push(...this.arrive(lead, actor));
    return events;
  }

  onRespawn(): DetourEvent[] {
    if (this.state.mode === 'off' || !this.state.running || this.mirrorLead) return [];
    const lead = this.controlledLead;
    this.state.route[lead] = 0;
    this.setNode(lead, -1);
    const target = this.view().target;
    const saved = this.state.leads[lead];
    this.state.leads[lead] = {...saved, ...(target ? {x: target.x, z: target.z} : {}), health: 100, inVan: false};
    this.state.timer = this.outer?.timer ?? (this.outer?.kind === 'beat' ? this.outer.seconds : 0);
    return [{type: 'dialogueClosed'}, this.teleport(lead), {type: 'toast', text: 'Back at the story checkpoint.'}];
  }

  snapshot(): DetourSnapshot {
    const {story, mission, step, cursor, route, nodes, node, active, running, day, flags, trust, recognition, timer, ending, van} = this.state;
    return {story, mission, step, cursor: {...cursor}, route: {...route}, nodes: {...nodes}, node, active, running,
      day, flags: [...flags], trust, recognition, timer, ending, van: {condition: van.condition, lost: van.lost, kind: van.kind}};
  }

  fromSnapshot(snapshot: DetourSnapshot, actor?: DetourActor, seatLead?: LeadId): DetourEvent[] {
    const prior = this.state;
    const lead = seatLead ?? this.mirrorLead ?? snapshot.active;
    const changedLead = this.mirrorLead !== lead;
    const changedMission = prior.story !== snapshot.story || prior.mission !== snapshot.mission || (!prior.running && snapshot.running);
    const previousStep = this.stepFor(lead)?.id;
    const previousNode = prior.nodes[lead];
    this.mirrorLead = lead;
    this.state = decodeDetour({...prior, ...snapshot, mode: 'on', van: {...prior.van, ...snapshot.van}}, snapshot.story, this.map);
    if (actor) this.remember(lead, actor);
    const events: DetourEvent[] = [];
    if (changedMission || changedLead) {
      events.push({type: 'lead', lead}, this.closureEvent());
      const mission = this.mission;
      const at = snapshot.running ? mission?.placements?.[lead] : undefined;
      if (at) this.placeLead(lead, at, events);
      if (mission && snapshot.running) events.push({type: 'hour', hour: mission.hour});
    }
    const vehicleChanged = prior.van.kind !== this.state.van.kind;
    const trailPickup = snapshot.story === 'detour' && snapshot.running && snapshot.mission === 5;
    if (vehicleChanged && this.state.van.kind === 'none') events.push({type: 'removeVehicle'});
    else if (lead === 'raul' && this.state.van.kind !== 'none' && (changedLead || vehicleChanged || (changedMission && trailPickup))) {
      // Ordinary chapter transitions leave the guest's car where they parked it. The greenway
      // chapter deliberately stages the current campaign vehicle on the road side of the fence.
      this.spawn(this.state.van.kind, trailPickup ? 'trailVan' : 'vanBay', events);
    }
    if (changedMission || changedLead || previousStep !== this.stepFor(lead)?.id || previousNode !== this.state.nodes[lead]) {
      events.push(...this.dialogueEvent(lead));
      const step = this.stepFor(lead);
      if (snapshot.running && step?.kind === 'beat') events.push(this.beatEvent(step));
    }
    return events;
  }

  applyIntent(actor: DetourActor & {lead: LeadId}, intent: DetourIntent): DetourEvent[] {
    if (this.state.mode === 'off' || !this.state.running || this.mirrorLead || actor.lead !== this.guestLead) return [];
    const lead = actor.lead;
    this.remember(lead, actor);
    if (intent.kind === 'choose') return intent.choice === undefined ? [] : this.chooseFor(lead, intent.choice);
    if (intent.kind === 'talk') return this.talk(lead, actor, 3);
    if (intent.kind === 'arrive') return this.arrive(lead, actor, 3);
    if (this.outer?.kind !== 'switch' || this.outer.to !== lead) return [];
    const events: DetourEvent[] = [];
    this.select(lead, events);
    events.push(...this.advance(lead));
    return events;
  }

  /** Browser verification uses the same projection and mission entry as a normal run. */
  fixture(missionIndex: number, stepId?: string, values: Partial<DetourState> = {}): DetourEvent[] {
    const mission = missionsFor(this.state.story)[missionIndex];
    if (!mission) return [];
    this.state = decodeDetour({...this.state, mode: 'on', mission: missionIndex, step: 0, active: mission.lead,
      day: mission.day, hour: mission.hour, running: false, ending: '', ...values}, this.state.story, this.map);
    const events = this.startMission();
    if (stepId !== undefined) this.go(findStep(mission.steps, stepId, this.state.step), events);
    return events;
  }

  private teleport(lead: LeadId): DetourEvent { return {type: 'teleport', lead, ...this.state.leads[lead]}; }

  private closureEvent(): DetourEvent {
    return {type: 'closures', day: this.state.day, trail: this.state.story === 'detour' && this.state.mission === 5 && this.state.running};
  }

  private projection(place: boolean): DetourEvent[] {
    const events: DetourEvent[] = [{type: 'lead', lead: this.controlledLead}, {type: 'hour', hour: this.state.hour}, this.closureEvent()];
    if (place) events.push(this.teleport(this.controlledLead));
    const {kind, x, z, yaw} = this.state.van;
    if (kind !== 'none') events.push({type: 'spawnVehicle', vehicle: kind, x, z, yaw});
    events.push(...this.dialogueEvent(this.controlledLead));
    return events;
  }

  private select(lead: LeadId, events: DetourEvent[]) {
    const prior = this.controlledLead;
    this.state.active = lead;
    this.state.node = this.state.nodes[lead];
    if (this.controlledLead !== prior) events.push({type: 'lead', lead}, this.teleport(lead));
  }

  private placeLead(lead: LeadId, at: string, events: DetourEvent[]) {
    const place = (this.map?.places ?? DETOUR_PLACES)[at];
    if (!place) return;
    Object.assign(this.state.leads[lead], {x: place.x, z: place.z, yaw: place.yaw ?? 0, inVan: false});
    events.push(this.teleport(lead));
  }

  private spawn(vehicle: StoryVehicle, at: string, events: DetourEvent[]) {
    if (vehicle === 'van' && this.state.van.lost) return;
    const place = (this.map?.places ?? DETOUR_PLACES)[at];
    if (!place) return;
    const yaw = place.yaw ?? 0;
    Object.assign(this.state.van, {kind: vehicle, x: place.x, z: place.z, yaw});
    events.push({type: 'spawnVehicle', vehicle, x: place.x, z: place.z, yaw});
  }

  private addFlag(flag: Flag) { if (!this.state.flags.includes(flag)) this.state.flags.push(flag); }

  private effects(list: readonly Effect[] | undefined, events: DetourEvent[]) {
    for (const effect of list ?? []) {
      if ('trust' in effect) this.state.trust = bounds(this.state.trust + effect.trust);
      else if ('van' in effect) this.state.van.condition = bounds(this.state.van.condition + effect.van);
      else if ('recognition' in effect) this.state.recognition = bounds(this.state.recognition + effect.recognition);
      else if ('flag' in effect) this.addFlag(effect.flag);
      else if ('place' in effect) this.placeLead(effect.place.lead, effect.place.at, events);
      else if ('hour' in effect || 'rewind' in effect) {
        this.state.hour = 'hour' in effect ? effect.hour : (this.state.hour - effect.rewind + 24) % 24;
        events.push({type: 'hour', hour: this.state.hour});
      } else if ('cash' in effect) events.push({type: 'cash', amount: effect.cash, mission: this.state.mission});
      else if ('closures' in effect) {
        this.state.day = effect.closures;
        events.push(this.closureEvent());
      } else if ('vehicle' in effect) this.spawn(effect.vehicle, effect.at ?? 'vanBay', events);
    }
  }

  private passes(condition: Condition): boolean {
    if ('flag' in condition) return (condition.is ?? true) === this.state.flags.includes(condition.flag);
    if ('recognitionAtLeast' in condition) return this.state.recognition >= condition.recognitionAtLeast;
    if ('vanAtLeast' in condition) return this.state.van.condition >= condition.vanAtLeast;
    if ('trustAtLeast' in condition) return this.state.trust >= condition.trustAtLeast;
    if ('vanLost' in condition) return this.state.van.lost === condition.vanLost;
    if ('ending' in condition) {
      this.state.ending ||= detourEnding(this.state);
      return this.state.ending === condition.ending;
    }
    if ('not' in condition) return !this.passes(condition.not);
    if ('all' in condition) return condition.all.every(part => this.passes(part));
    return condition.any.some(part => this.passes(part));
  }

  private skip(steps: readonly Step[], index: number): number {
    const visited = new Set<number>();
    while (index < steps.length) {
      const step = steps[index];
      if (!step.when || this.passes(step.when)) return index;
      if (visited.has(index)) return steps.length;
      visited.add(index);
      index = findStep(steps, step.otherwise, index + 1);
    }
    return index;
  }

  private beatEvent(step: Extract<Step, {kind: 'beat'}>): DetourEvent {
    return step.speaker ? {type: 'ring', speaker: step.speaker, text: step.text} : {type: 'toast', text: step.text};
  }

  private go(index: number, events: DetourEvent[]) {
    const mission = this.mission;
    if (!mission) return;
    const stepIndex = this.skip(mission.steps, index);
    const step = mission.steps[stepIndex];
    if (!step) { this.complete(events); return; }
    this.state.step = stepIndex;
    this.state.cursor = pair(0);
    this.state.route = pair(0);
    this.state.nodes = pair(-1);
    this.state.node = -1;
    this.state.timer = step.timer ?? (step.kind === 'beat' ? step.seconds : 0);
    this.state.tailTime = 0;
    // An authored switch remains an explicit player action. Other sequential scenes cut to
    // their assigned lead when joining the parallel work or moving to the next scene.
    if (!this.guestLead && !this.mirrorLead && 'lead' in step && step.lead !== 'either') this.select(step.lead, events);
    if (step.kind === 'beat') events.push(this.beatEvent(step));
    if (step.kind === 'parallel') {
      for (const lead of DETOUR_LEADS) this.state.cursor[lead] = this.skip(step[lead], 0);
      if (DETOUR_LEADS.every(lead => this.state.cursor[lead] >= step[lead].length)) {
        this.effects(step.effects, events);
        this.go(findStep(mission.steps, step.next, stepIndex + 1), events);
      }
    }
  }

  private advance(lead: LeadId, branch?: string, applyEffects = true): DetourEvent[] {
    const outer = this.outer;
    const mission = this.mission;
    const step = this.stepFor(lead);
    if (!outer || !mission || !step) return [];
    const events: DetourEvent[] = [];
    if (step.kind === 'talk' && lead === this.controlledLead) events.push({type: 'dialogueClosed'});
    if (applyEffects) this.effects(step.effects, events);
    if (outer.kind !== 'parallel') {
      this.go(findStep(mission.steps, branch ?? step.next, this.state.step + 1), events);
      return events;
    }
    const lane = outer[lead];
    this.state.cursor[lead] = this.skip(lane, findStep(lane, branch ?? step.next, this.state.cursor[lead] + 1));
    this.state.route[lead] = 0;
    this.setNode(lead, -1);
    const next = lane[this.state.cursor[lead]];
    if (next?.kind === 'beat') events.push(this.beatEvent(next));
    const remaining = DETOUR_LEADS.filter(id => this.state.cursor[id] < outer[id].length);
    if (!remaining.length) {
      this.effects(outer.effects, events);
      this.go(findStep(mission.steps, outer.next, this.state.step + 1), events);
    } else if (!this.guestLead && !this.mirrorLead && remaining.length === 1) this.select(remaining[0], events);
    return events;
  }

  private complete(events: DetourEvent[]) {
    const mission = this.mission;
    if (!mission) return;
    const index = this.state.mission;
    const finale = this.state.story === 'detour' && index === 8;
    if (finale) {
      this.state.ending ||= detourEnding(this.state);
      this.state.hooks = [...CHAPTER_HOOK_IDS];
    }
    if (!this.state.completed.includes(index)) {
      this.state.completed.push(index);
      if (mission.reward) events.push({type: 'cash', mission: index, amount: mission.reward});
      if (this.state.story === 'detour') {
        const care = this.state.van.condition >= 70 ? 5 : this.state.van.condition <= 30 ? -10 : 0;
        this.state.trust = bounds(this.state.trust + care);
      }
    }
    this.state.mission++;
    this.state.step = 0;
    this.state.running = false;
    this.state.cursor = pair(0);
    this.state.route = pair(0);
    this.state.nodes = pair(-1);
    this.state.node = -1;
    this.state.timer = 0;
    const next = this.mission;
    this.state.day = next?.day ?? mission.day;
    events.push(this.closureEvent(), {type: 'result', mission: index, ...(finale && this.state.ending ? {ending: this.state.ending} : {})});
  }
}
