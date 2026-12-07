import type {StorySnapshotBody} from '../../online/protocol';
import {DETOUR_STORY_IDS} from './storyCatalog';
import {DETOUR_DAYS, DETOUR_FLAGS, DETOUR_LEADS, type DetourSnapshot} from './types';

const endings = ['', 'keys', 'bill'] as const;
const vehicles = ['none', 'van', 'loaner'] as const;
const whole = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n)));

/** Translates authored campaign state to preset indices. Local saves, health and money
 * do not enter the online story message. */
export function encodeDetourSnapshot(s: DetourSnapshot): StorySnapshotBody {
  return {
    j: DETOUR_STORY_IDS.indexOf(s.story), mi: s.mission, step: s.step,
    st: s.cursor.raul, st2: s.cursor.samantha, route: [s.route.raul, s.route.samantha],
    nd: s.node + 1, nodes: [s.nodes.raul + 1, s.nodes.samantha + 1], ld: DETOUR_LEADS.indexOf(s.active),
    go: s.running ? 1 : 0, day: DETOUR_DAYS.indexOf(s.day),
    fl: DETOUR_FLAGS.reduce((bits, flag, i) => s.flags.includes(flag) ? bits | (1 << i) : bits, 0),
    tr: whole(s.trust, 100), van: whole(s.van.condition, 100), vk: vehicles.indexOf(s.van.kind), vl: s.van.lost ? 1 : 0,
    rc: whole(s.recognition, 100), tm: whole(s.timer, 900), end: endings.indexOf(s.ending),
  };
}

/** Reads a snapshot that has already passed the shared wire validator. */
export function decodeDetourSnapshot(s: StorySnapshotBody): DetourSnapshot {
  return {
    story: DETOUR_STORY_IDS[s.j], mission: s.mi, step: s.step,
    cursor: {raul: s.st, samantha: s.st2}, route: {raul: s.route[0], samantha: s.route[1]},
    node: s.nd - 1, nodes: {raul: s.nodes[0] - 1, samantha: s.nodes[1] - 1}, active: DETOUR_LEADS[s.ld],
    running: s.go === 1, day: DETOUR_DAYS[s.day], flags: DETOUR_FLAGS.filter((_, i) => !!(s.fl & (1 << i))),
    trust: s.tr, van: {condition: s.van, kind: vehicles[s.vk], lost: s.vl === 1}, recognition: s.rc,
    timer: s.tm, ending: endings[s.end],
  };
}
