import {CHAPTER_HOOK_IDS, sanitizeHookIds} from './chapterHooks';
import {DETOUR_DIALOGUE} from './dialogue';
import {DETOUR_MISSIONS, DETOUR_STORIES} from './missions';
import {DETOUR_PLACES, type DetourMap} from './places';
import {DETOUR_STORY_IDS, type DetourStoryId} from './storyCatalog';
import {DETOUR_DAYS, DETOUR_FLAGS, type DetourState, type LeadPose, type LeadValues, type Step} from './types';

export const DETOUR_SAVE_VERSION = 1;

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const number = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const index = (value: unknown, fallback: number, min: number, max: number) => Math.floor(number(value, fallback, min, max));
const roles = <T>(raul: T, samantha: T): LeadValues<T> => ({raul, samantha});

export function missionsFor(story: DetourStoryId) {
  return story === 'detour' ? DETOUR_MISSIONS : DETOUR_STORIES[story];
}

const legacyBounds = [-6000, 6000, -6000, 6000] as const;

function position(data: Record<string, unknown>, fallback: Pick<LeadPose, 'x' | 'z' | 'yaw'>,
  [minX,maxX,minZ,maxZ]: NonNullable<DetourMap['saveBounds']> = legacyBounds) {
  return {
    x: number(data.x, fallback.x, minX, maxX), z: number(data.z, fallback.z, minZ, maxZ),
    yaw: number(data.yaw, fallback.yaw, -Math.PI * 4, Math.PI * 4),
  };
}

function pose(raw: unknown, fallback: LeadPose, limits?: DetourMap['saveBounds']): LeadPose {
  const data = object(raw);
  return {...position(data, fallback, limits), health: number(data.health, 100, 1, 100), inVan: data.inVan === true};
}

const pathLength = (step: Step | undefined) => step?.kind === 'walk' || step?.kind === 'drive' ? step.route.length : 1;
const dialogueLength = (step: Step | undefined) => step?.kind === 'talk' ? (DETOUR_DIALOGUE[step.dialogue]?.length ?? 0) : 0;

export function freshDetour(story: DetourStoryId = 'detour', map?: DetourMap): DetourState {
  const mission = missionsFor(story)[0];
  const places = map?.places ?? DETOUR_PLACES;
  const garage = places.garage ?? DETOUR_PLACES.garage;
  const bay = places.vanBay ?? DETOUR_PLACES.vanBay;
  return {
    version: DETOUR_SAVE_VERSION, mode: 'off', story, mission: 0, step: 0, running: false,
    completed: [], cursor: roles(0, 0), route: roles(0, 0), nodes: roles(-1, -1), node: -1,
    active: mission.lead, companion: 'stay', day: mission.day, hour: mission.hour,
    leads: roles({x: garage.x, z: garage.z, yaw: 0, health: 100, inVan: false},
      {x: garage.x + 4, z: garage.z, yaw: 0, health: 100, inVan: false}),
    trust: 50, recognition: 0, flags: [], ending: '', timer: 0, elapsed: 0, vanAway: 0, tailTime: 0, hooks: [],
    van: {x: bay.x, z: bay.z, yaw: bay.yaw ?? 0, condition: 100, lost: false, kind: 'none'},
  };
}

/** Invalid steps fall back to the chapter checkpoint. The campaign blob is additive in the game save. */
export function decodeDetour(value: unknown, fallbackStory: DetourStoryId = 'detour', map?: DetourMap): DetourState {
  const data = object(value);
  if (data.version !== DETOUR_SAVE_VERSION) return freshDetour(fallbackStory, map);
  const story = DETOUR_STORY_IDS.find(candidate => candidate === data.story) ?? fallbackStory;
  const base = freshDetour(story, map);
  const missions = missionsFor(story);
  const missionIndex = index(data.mission, 0, 0, missions.length);
  const mission = missions[missionIndex];
  const checkpoint = Math.max(0, mission?.steps.findIndex(step => step.id === mission.start) ?? 0);
  const stepIndex = typeof data.step === 'number' && Number.isInteger(data.step) && data.step >= 0 && data.step < (mission?.steps.length ?? 0)
    ? data.step : checkpoint;
  const step = mission?.steps[stepIndex];
  const active = data.active === 'raul' || data.active === 'samantha' ? data.active : mission?.lead ?? base.active;
  const cursorData = object(data.cursor), routeData = object(data.route), nodeData = object(data.nodes);
  const cursor = step?.kind === 'parallel'
    ? roles(index(cursorData.raul, 0, 0, step.raul.length), index(cursorData.samantha, 0, 0, step.samantha.length))
    : roles(0, 0);
  const raul = step?.kind === 'parallel' ? step.raul[cursor.raul] : step;
  const samantha = step?.kind === 'parallel' ? step.samantha[cursor.samantha] : step;
  const route = roles(index(routeData.raul, 0, 0, Math.max(0, pathLength(raul) - 1)), index(routeData.samantha, 0, 0, Math.max(0, pathLength(samantha) - 1)));
  const nodes = roles(index(nodeData.raul ?? (active === 'raul' ? data.node : undefined), -1, -1, dialogueLength(raul) - 1),
    index(nodeData.samantha ?? (active === 'samantha' ? data.node : undefined), -1, -1, dialogueLength(samantha) - 1));
  const flags = DETOUR_FLAGS.filter(flag => Array.isArray(data.flags) && data.flags.includes(flag));
  const day = DETOUR_DAYS.find(candidate => candidate === data.day) ?? mission?.day ?? missions.at(-1)!.day;
  const leads = object(data.leads), van = object(data.van);
  const lost = van.lost === true || flags.includes('vanLost');
  const kind = van.kind === 'loaner' || van.kind === 'none' ? van.kind : van.kind === 'van' && !lost ? 'van' : base.van.kind;
  const running = !!mission && data.running === true;
  return {
    ...base, mode: data.mode === 'on' ? 'on' : 'off', mission: missionIndex, step: stepIndex, running, cursor, route, nodes, node: nodes[active],
    completed: missions.slice(0, missionIndex).map((_, i) => i), active, day,
    leads: roles(pose(leads.raul, base.leads.raul, map?.saveBounds), pose(leads.samantha, base.leads.samantha, map?.saveBounds)),
    companion: data.companion === 'follow' ? 'follow' : 'stay',
    hour: number(data.hour, mission?.hour ?? base.hour, 0, 24),
    trust: number(data.trust, 50, 0, 100), recognition: number(data.recognition, 0, 0, 100), flags,
    van: {...position(van, base.van, map?.saveBounds),
      condition: number(van.condition, 100, 0, 100), lost, kind},
    ending: data.ending === 'keys' || data.ending === 'bill' ? data.ending : '',
    timer: running ? number(data.timer, step?.timer ?? (step?.kind === 'beat' ? step.seconds : 0), 0, 900) : 0,
    elapsed: number(data.elapsed, 0, 0, 1e12), vanAway: number(data.vanAway, 0, 0, 60), tailTime: number(data.tailTime, 0, 0, 900),
    // Older finished saves predate hooks, so finishing mission 9 unlocks them all.
    hooks: story === 'detour' && missionIndex >= 9 ? [...CHAPTER_HOOK_IDS] : sanitizeHookIds(data.hooks),
  };
}

export function migrateDetour(raw: unknown, story: DetourStoryId = 'detour') {
  return decodeDetour(raw, story);
}
