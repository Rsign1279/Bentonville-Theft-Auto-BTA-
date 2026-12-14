import type {DetourStoryId} from './storyCatalog';

export const DETOUR_LEADS = ['raul', 'samantha'] as const;
export const DETOUR_DAYS = ['fri', 'sat', 'sun'] as const;
export const DETOUR_FLAGS = [
  'wrongVanWaited', 'wrongVanService', 'scoutedReconnect', 'toldVendors', 'mayaUpdatedSat', 'mayaUpdatedSun',
  'loanVerified', 'missedTrail', 'rosaOnRecord', 'adaOnRecord', 'wesOnRecord', 'organizerBriefed',
  'volunteerPermit', 'vanInspected', 'vanLost', 'loanerOffered', 'tailNoticed',
] as const;

export type LeadId = typeof DETOUR_LEADS[number];
export type Day = typeof DETOUR_DAYS[number];
export type Flag = typeof DETOUR_FLAGS[number];
export type Ending = '' | 'keys' | 'bill';
export type StoryVehicle = 'van' | 'loaner';
export type LeadValues<T> = Record<LeadId, T>;
export type DetourPlace = {x: number; z: number; yaw?: number; radius?: number; label?: string};

export type Effect = {trust: number} | {van: number} | {recognition: number} | {flag: Flag}
  | {hour: number} | {rewind: number} | {cash: number} | {closures: Day}
  | {vehicle: StoryVehicle; at?: string} | {place: {lead: LeadId; at: string}};

export type Condition = {flag: Flag; is?: boolean} | {recognitionAtLeast: number} | {vanAtLeast: number}
  | {trustAtLeast: number} | {vanLost: boolean} | {ending: Exclude<Ending, ''>}
  | {not: Condition} | {all: readonly Condition[]} | {any: readonly Condition[]};

export type DialogueChoice = {label: string; effects?: readonly Effect[]; next?: number; step?: string};
export type DialogueNode = {speaker: string; text: string; choices?: readonly DialogueChoice[]};

type StepBase = {
  id: string; objective: string; next?: string; onFail?: string; when?: Condition; otherwise?: string;
  effects?: readonly Effect[]; failureEffects?: readonly Effect[]; timer?: number;
};
export type VehicleRequirement = 'foot' | 'vehicle' | StoryVehicle | 'any';
export type Step = StepBase & (
  | {kind: 'goto'; lead: LeadId | 'either'; place: string; radius?: number; mode?: VehicleRequirement}
  | {kind: 'talk'; lead: LeadId; npc: string; place: string; dialogue: string}
  | {kind: 'drive'; lead: 'raul'; route: readonly string[]; vehicle: StoryVehicle | 'any'; tail?: {gap: number; lose: number}}
  | {kind: 'walk'; lead: LeadId; route: readonly string[]; escort?: string}
  | {kind: 'switch'; to: LeadId}
  | {kind: 'parallel'; raul: readonly Step[]; samantha: readonly Step[]}
  | {kind: 'beat'; text: string; seconds: number; speaker?: string}
);
export type Mission = {
  id: string; title: string; day: Day; hour: number; lead: LeadId; reward: number; steps: readonly Step[];
  start?: string; startAt?: string; placements?: Partial<LeadValues<string>>; effects?: readonly Effect[];
};

export type LeadPose = {x: number; z: number; yaw: number; health: number; inVan: boolean};
export type VanState = {x: number; z: number; yaw: number; condition: number; lost: boolean; kind: StoryVehicle | 'none'};
export type DetourActor = {
  x: number; z: number; yaw?: number; health?: number; lead?: LeadId;
  vehicle?: StoryVehicle | 'other' | 'bike' | null; tailDistance?: number; staffZone?: boolean; speed?: number;
};
export type DetourState = {
  version: 1; mode: 'off' | 'on'; story: DetourStoryId; mission: number; step: number; running: boolean;
  cursor: LeadValues<number>; route: LeadValues<number>; nodes: LeadValues<number>; node: number; completed: number[];
  active: LeadId; leads: LeadValues<LeadPose>; companion: 'follow' | 'stay'; day: Day; hour: number;
  trust: number; van: VanState; recognition: number; flags: Flag[]; ending: Ending; timer: number; elapsed: number;
  vanAway: number; tailTime: number; hooks: string[];
};
export type DetourSnapshot = Pick<DetourState,
  'story' | 'mission' | 'step' | 'cursor' | 'route' | 'nodes' | 'node' | 'active' | 'running' | 'day' |
  'flags' | 'trust' | 'recognition' | 'timer' | 'ending'> & {van: Pick<VanState, 'condition' | 'lost' | 'kind'>};
export type DetourDialogueView = {speaker: string; text: string; options: readonly string[]; canContinue: boolean};
export type DetourTarget = {id: string; x: number; z: number; radius: number};
export type DetourView = {
  objective: string; prompt: string; target: DetourTarget | null; lead: LeadId; canSwitch: boolean; switchUnlocked: boolean;
  kind: Step['kind'] | 'start' | 'complete' | 'off' | 'waiting'; missionName: string; stepId: string; stepCode: number;
  vehicle: VehicleRequirement; npc?: string; escort?: string; tail?: {gap: number; lose: number};
  options: readonly string[]; dialogue: DetourDialogueView | null;
};
export type DetourEvent =
  | {type: 'toast'; text: string}
  | ({type: 'dialogue'} & DetourDialogueView)
  | {type: 'dialogueClosed'}
  | {type: 'cash'; amount: number; mission: number}
  | ({type: 'teleport'; lead: LeadId} & LeadPose)
  | {type: 'spawnVehicle'; vehicle: StoryVehicle; x: number; z: number; yaw: number}
  | {type: 'removeVehicle'}
  | {type: 'closures'; day: Day; trail: boolean}
  | {type: 'hour'; hour: number}
  | {type: 'ring'; speaker: string; text: string}
  | {type: 'result'; mission: number; ending?: Exclude<Ending, ''>}
  | {type: 'lead'; lead: LeadId}
  | {type: 'companion'; following: boolean};

export type DetourIntent = {kind: 'arrive' | 'talk' | 'choose' | 'ready'; choice?: number};
