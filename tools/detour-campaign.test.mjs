import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/systems/detour/campaign'; export * from './src/systems/detour/save'; export * from './src/systems/detour/missions'; export * from './src/systems/detour/places'; export * from './src/systems/detour/dialogue'; export * from './src/world/replicaAnchors';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  format: 'esm',
  write: false,
});
const {DetourCampaign, decodeDetour, freshDetour, detourEnding, DETOUR_MISSIONS, DETOUR_STORIES, DETOUR_PLACES, DETOUR_DIALOGUE, REPLICA_DETOUR_MAP} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);

function at(view, fallback = DETOUR_PLACES.garage) {
  const target = view.target ?? fallback;
  const vehicle = view.vehicle === 'van' || view.vehicle === 'loaner' ? view.vehicle : view.vehicle === 'vehicle' ? 'other' : null;
  return {x: target.x, z: target.z, yaw: 0, health: 100, vehicle};
}

function advance(campaign, preferences = {}, fallback) {
  const view = campaign.view();
  const actor = at(view, fallback);
  if (view.options.length) {
    const wanted = preferences[view.stepId];
    const index = wanted ? view.options.findIndex(option => option === wanted) : 0;
    assert.ok(index >= 0, `choice ${wanted} was not offered at ${view.stepId}`);
    return campaign.choose(index, actor);
  }
  if (view.dialogue?.canContinue) return campaign.choose(0, actor);
  if (view.kind === 'switch') return campaign.switchLead(actor);
  if (view.kind === 'talk' || view.kind === 'beat' || view.kind === 'start') return campaign.interact(actor);
  if (view.target) return campaign.update(.1, actor);
  assert.fail(`no action for ${view.missionName} / ${view.stepId} / ${view.kind} with ${view.lead}`);
}

function play(campaign, options = {}, fallback) {
  const events = [];
  for (let turns = 0; turns < 450 && campaign.view().kind !== 'complete'; turns++) events.push(...advance(campaign, options, fallback));
  assert.equal(campaign.view().kind, 'complete', 'campaign reaches its finish without fixture jumps');
  return events;
}

function until(campaign, id, options) {
  for (let turns = 0; turns < 150 && campaign.view().stepId !== id; turns++) advance(campaign, options);
  assert.equal(campaign.view().stepId, id);
}

function opening(campaign, id) {
  until(campaign, id);
  while (!campaign.view().options.length) advance(campaign);
  return campaign.view();
}

const service = {'lot-choice': 'Take the service exit', 'van-check': 'Let Maya check the van'};

test('replica coordinates run the main campaign and both crew stories, with replica saves retaining world metres', () => {
  const map = REPLICA_DETOUR_MAP;
  assert.deepEqual(Object.keys(map.places).sort(), Object.keys(DETOUR_PLACES).sort());
  for (const story of ['detour', ...Object.keys(DETOUR_STORIES)]) {
    const campaign = new DetourCampaign(undefined, story, map);
    campaign.start();
    const events = play(campaign, {}, map.places.garage);
    assert.equal(events.filter(event => event.type === 'cash').length, story === 'detour' ? 9 : DETOUR_STORIES[story].length);
    if (story === 'detour') assert.equal(campaign.state.ending, 'keys');
    const save = campaign.save();
    save.leads.raul = {...save.leads.raul, x: -7336, z: -1587};
    const restored = new DetourCampaign(save, story, map);
    assert.equal(restored.state.leads.raul.x, -7336);
    assert.equal(restored.state.leads.raul.z, -1587);
  }
  const campaign = new DetourCampaign(undefined, 'detour', map);
  campaign.start();
  play(campaign, service, map.places.garage);
  assert.equal(campaign.state.ending, 'bill');
});

test('all nine missions, Friday rewind, and the keys ending use authored progression', () => {
  const campaign = new DetourCampaign();
  const start = campaign.start();
  assert.equal(campaign.controlledLead, 'raul');
  assert.equal(campaign.view().stepId, 'borrow-van');
  assert.equal(campaign.view().canSwitch, false);
  assert.ok(start.some(event => event.type === 'hour' && event.hour === 21));
  const events = play(campaign);
  assert.equal(campaign.state.ending, 'keys');
  assert.deepEqual(campaign.state.completed, DETOUR_MISSIONS.map((_, i) => i));
  assert.deepEqual(events.filter(event => event.type === 'cash').map(event => event.amount), DETOUR_MISSIONS.map(mission => mission.reward));
  assert.ok(events.some(event => event.type === 'hour' && Math.abs(event.hour - (21 - 20 / 60)) < .001));
  assert.ok(events.some(event => event.type === 'dialogue' && event.text === 'Walking distance.'));
  assert.ok(events.some(event => event.type === 'result' && event.ending === 'keys'));
});

test('the service exit and leaving the van check to Maya leads to a bill with the same breakfast', () => {
  const campaign = new DetourCampaign();
  campaign.start();
  const events = play(campaign, service);
  assert.equal(campaign.state.ending, 'bill');
  assert.ok(campaign.state.flags.includes('wrongVanService'));
  assert.ok(!campaign.state.flags.includes('loanVerified'));
  assert.ok(events.some(event => event.type === 'dialogue' && /repair bill/.test(event.text)));
  assert.ok(events.some(event => event.type === 'dialogue' && event.text === 'Walking distance.'));
});

test('festival crew side stories each have standalone objectives and pay once', () => {
  for (const story of Object.keys(DETOUR_STORIES)) {
    const campaign = new DetourCampaign(undefined, story);
    campaign.start();
    const events = play(campaign);
    assert.equal(campaign.state.story, story);
    assert.deepEqual(events.filter(event => event.type === 'cash').map(event => event.amount), DETOUR_STORIES[story].map(mission => mission.reward));
    const restored = new DetourCampaign(campaign.save());
    assert.equal(restored.view().kind, 'complete');
    assert.deepEqual(restored.interact(at(restored.view())), []);
  }
});

test('only the scripted lead is available early and free-roam switching starts after Meet at the Shop', () => {
  const campaign = new DetourCampaign();
  campaign.start();
  assert.deepEqual(campaign.switchLead(at(campaign.view())), []);
  until(campaign, 'review-reroutes');
  assert.equal(campaign.controlledLead, 'samantha');
  assert.equal(campaign.view().canSwitch, false);
  until(campaign, 'samantha-garage');
  assert.equal(campaign.view().canSwitch, true, 'both leads have active work at the garage');
  while (campaign.state.mission < 3) advance(campaign);
  assert.equal(campaign.view().kind, 'start');
  assert.equal(campaign.switchUnlocked, true);
  const destination = {...campaign.state.leads.raul};
  const events = campaign.switchLead({x: 400, z: 420, yaw: 1.2, health: 85});
  assert.equal(campaign.controlledLead, 'raul');
  assert.deepEqual(events.find(event => event.type === 'teleport'), {type: 'teleport', lead: 'raul', ...destination});
  assert.deepEqual(campaign.state.leads.samantha, {x: 400, z: 420, yaw: 1.2, health: 85, inVan: false});
});

test('Meet Up follows, remembers the passenger pose, and keeps a split lead where they stopped', () => {
  const campaign = new DetourCampaign();
  campaign.fixture(2, 'open-case');
  assert.deepEqual(campaign.meetUp(), []);
  while (campaign.state.mission < 3) advance(campaign);
  assert.equal(campaign.meetUp()[0].following, true);
  campaign.trackCompanion(86, 77, .2, true);
  assert.deepEqual(campaign.state.leads.raul, {x: 86, z: 77, yaw: .2, health: 100, inVan: true});
  assert.equal(campaign.meetUp()[0].following, false);
  campaign.trackCompanion(90, 80, .4);
  assert.equal(campaign.state.leads.raul.x, 86);
});

test('Wrong Van tweaks trust and recognition by the stated choice', () => {
  const wait = new DetourCampaign(), exit = new DetourCampaign();
  wait.fixture(4, 'lot-choice', {trust: 50, recognition: 40});
  exit.fixture(4, 'lot-choice', {trust: 50, recognition: 40});
  opening(wait, 'lot-choice');
  opening(exit, 'lot-choice');
  wait.choose(0);
  exit.choose(1);
  assert.equal(wait.state.trust, 65);
  assert.equal(wait.state.recognition, 20);
  assert.equal(wait.view().stepId, 'wait-for-maya');
  assert.ok(wait.state.flags.includes('loanVerified'));
  assert.equal(exit.state.trust, 25);
  assert.equal(exit.state.recognition, 55);
  assert.equal(exit.view().stepId, 'service-exit');
});

test('keys evaluation uses both boundaries and a higher trust threshold after the service exit', () => {
  const base = freshDetour();
  const score = (trust, condition, flags = []) => detourEnding({...base, trust, van: {...base.van, condition}, flags});
  assert.equal(score(54, 40), 'bill');
  assert.equal(score(55, 39), 'bill');
  assert.equal(score(55, 40), 'keys');
  assert.equal(score(69, 100, ['wrongVanService']), 'bill');
  assert.equal(score(70, 40, ['wrongVanService']), 'keys');
});

test('Maya check-ins can earn trust once on Saturday and once on Sunday', () => {
  const campaign = new DetourCampaign();
  campaign.start();
  assert.deepEqual(campaign.checkIn(), []);
  campaign.fixture(3, undefined, {trust: 50});
  assert.notEqual(campaign.checkIn().length, 0);
  assert.equal(campaign.state.trust, 55);
  assert.deepEqual(campaign.checkIn(), []);
  campaign.fixture(7);
  assert.notEqual(campaign.checkIn().length, 0);
  assert.equal(campaign.state.trust, 60);
  assert.deepEqual(campaign.checkIn(), []);
});

test('recognition rises near staff, grows more slowly with a verified loan, then clears on foot', () => {
  const campaign = new DetourCampaign();
  campaign.fixture(4, 'drive-to-lot', {recognition: 56});
  assert.equal(campaign.onRecognitionTick(1, {x: 0, z: 0, vehicle: 'van'})[0].type, 'toast');
  assert.equal(campaign.state.recognition, 62);
  campaign.fixture(4, 'drive-to-lot', {recognition: 62, flags: ['loanVerified']});
  campaign.onRecognitionTick(1, {x: 0, z: 0, vehicle: 'van'});
  assert.equal(campaign.state.recognition, 65);
  campaign.onRecognitionTick(2, {x: 0, z: 0});
  assert.equal(campaign.state.recognition, 45);
});

test('missing the greenway pickup still leads to the schedule and the Sunday closing handoff', () => {
  const campaign = new DetourCampaign();
  const van = {...freshDetour().van, kind: 'van'};
  campaign.fixture(5, 'meet-jules', {van});
  campaign.update(56, {x: 200, z: 200});
  assert.equal(campaign.view().stepId, 'missed-pickup');
  assert.ok(campaign.state.flags.includes('missedTrail'));
  until(campaign, 'get-eli-offer');
  assert.equal(campaign.state.mission, 7);
});

test('scouting Birch during free roam selects the alternate M6 driving route', () => {
  const campaign = new DetourCampaign();
  campaign.fixture(4, 'lot-finish');
  advance(campaign);
  assert.equal(campaign.view().kind, 'start');
  campaign.update(.1, DETOUR_PLACES.trailReconnect);
  assert.ok(campaign.state.flags.includes('scoutedReconnect'));
  until(campaign, 'scouted-drive');
  assert.equal(campaign.controlledLead, 'raul');
  assert.equal(campaign.view().target.id, 'cedarWest');
});

test('a lost van produces a trusted loaner or an on-foot path without blocking the campaign', () => {
  for (const [trust, kind, requirement] of [[40, 'loaner', 'loaner'], [39, 'none', 'foot']]) {
    const setup = freshDetour();
    const campaign = new DetourCampaign();
    campaign.fixture(4, 'drive-to-lot', {trust, van: {...setup.van, kind: 'van'}});
    const events = campaign.onVanDamage(100);
    assert.equal(campaign.state.van.kind, kind);
    assert.equal(campaign.view().vehicle, requirement);
    assert.ok(events.some(event => event.type === 'removeVehicle'));
    assert.equal(events.some(event => event.type === 'spawnVehicle'), trust >= 40);
    until(campaign, 'get-eli-offer');
    assert.equal(campaign.state.mission, 7);
  }
});

test('a mid-dialogue JSON save resumes the node without replaying payments or rewards', () => {
  const campaign = new DetourCampaign();
  campaign.start();
  until(campaign, 'review-reroutes');
  advance(campaign);
  const state = campaign.save();
  const restarted = new DetourCampaign(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restarted.save(), state);
  assert.deepEqual(restarted.view().dialogue, campaign.view().dialogue);
  const events = play(restarted);
  assert.deepEqual(events.filter(event => event.type === 'cash').map(event => event.mission), DETOUR_MISSIONS.slice(1).map((_, i) => i + 1));
});

test('pausing the campaign preserves the active scene for a later resume', () => {
  const campaign = new DetourCampaign();
  campaign.start();
  advance(campaign);
  assert.notEqual(campaign.view().dialogue, null);
  const node = campaign.state.node;
  assert.ok(campaign.stop().some(event => event.type === 'dialogueClosed'));
  assert.equal(campaign.view().kind, 'off');
  const events = campaign.start();
  assert.equal(campaign.state.node, node);
  assert.equal(campaign.view().kind, 'talk');
  assert.ok(events.some(event => event.type === 'dialogue'));
});

test('the story checkpoint keeps patrol and clinic recovery at full health', () => {
  const campaign = new DetourCampaign();
  campaign.fixture(5, 'closed-trail');
  campaign.update(.1, {x: 200, z: 200, health: 8});
  assert.equal(campaign.state.leads.samantha.health, 8);
  const recovery = campaign.onRespawn();
  assert.equal(campaign.view().stepId, 'closed-trail');
  assert.equal(campaign.state.leads.samantha.health, 100);
  assert.deepEqual(recovery.find(event => event.type === 'teleport'), {type: 'teleport', lead: 'samantha',
    x: DETOUR_PLACES.trailFence.x, z: DETOUR_PLACES.trailFence.z, yaw: campaign.state.leads.samantha.yaw, health: 100, inVan: false});
});

test('old, unknown and malformed saves get bounded defaults and checkpoint recovery', () => {
  const fresh = freshDetour();
  assert.deepEqual(decodeDetour(null), fresh);
  assert.deepEqual(decodeDetour({}), fresh);
  assert.deepEqual(decodeDetour({...fresh, version: 9, mission: 8}), fresh);
  const bounded = decodeDetour({...fresh, mission: 5, running: true, step: 999, timer: NaN,
    trust: -2, recognition: 108, flags: ['loanVerified', 'loanVerified', 'inadmissible'], leads: {raul: {health: 600, x: -20_000}}});
  assert.equal(bounded.step, 0);
  assert.equal(bounded.timer, DETOUR_MISSIONS[5].steps[0].seconds);
  assert.equal(bounded.trust, 0);
  assert.equal(bounded.recognition, 100);
  assert.deepEqual(bounded.flags, ['loanVerified']);
  assert.equal(bounded.leads.raul.health, 100);
  assert.equal(bounded.leads.raul.x, -6000);
});

test('the host enforces the guest lead and position while a guest mirror remains read-only', () => {
  const host = new DetourCampaign();
  host.fixture(2, 'regroup');
  host.setGuestLead('samantha', {x: 10, z: 15});
  assert.equal(host.view().lead, 'raul');
  const guestActor = {lead: 'samantha', ...DETOUR_PLACES.garage};
  const before = host.snapshot();
  host.applyIntent({...guestActor, lead: 'raul'}, {kind: 'talk'});
  host.applyIntent({...guestActor, x: 0}, {kind: 'talk'});
  assert.deepEqual(host.snapshot(), before);
  host.applyIntent(guestActor, {kind: 'talk'});
  assert.notEqual(host.snapshot().nodes.samantha, before.nodes.samantha);
  assert.equal(host.snapshot().nodes.raul, before.nodes.raul);
  const snapshot = host.snapshot();
  const guest = new DetourCampaign();
  const events = guest.fromSnapshot(snapshot, guestActor, 'samantha');
  assert.equal(guest.view().stepId, 'samantha-garage');
  assert.ok(events.some(event => event.type === 'dialogue'));
  assert.deepEqual(guest.interact(guestActor), []);
  assert.equal(guest.state.nodes.samantha, snapshot.nodes.samantha);
  assert.doesNotMatch(JSON.stringify(snapshot), /cash|health|stars|\bx\b|\bz\b/);
});

test('either crew seat can play its assigned role throughout the complete campaign', () => {
  for (const lead of ['raul', 'samantha']) {
    const host = new DetourCampaign();
    const guest = new DetourCampaign();
    const events = [];
    host.setGuestLead(lead);
    host.start();
    for (let turns = 0; turns < 450 && host.view().kind !== 'complete'; turns++) {
      const local = host.view();
      guest.fromSnapshot(host.snapshot(), undefined, lead);
      const remote = guest.view();
      const remoteAction = local.kind === 'waiting' || (local.kind === 'switch' && !local.canSwitch);
      if (!remoteAction) {
        events.push(...advance(host));
        continue;
      }
      const actor = {...at(remote), lead};
      assert.equal(remote.stepCode, host.view(actor).stepCode, 'the guest mirrors the host’s current step fingerprint');
      if (remote.dialogue) events.push(...host.applyIntent(actor, {kind: 'choose', choice: 0}));
      else if (remote.kind === 'talk') events.push(...host.applyIntent(actor, {kind: 'talk'}));
      else if (remote.kind === 'switch') events.push(...host.applyIntent(actor, {kind: 'ready'}));
      else if (remote.target) events.push(...host.applyIntent(actor, {kind: 'arrive'}));
      else assert.fail(`no crew action at ${remote.missionName} / ${remote.stepId}`);
    }
    assert.equal(host.view().kind, 'complete', `the guest played ${lead} through all nine missions`);
    assert.equal(events.filter(event => event.type === 'cash').length, 9);
  }
});

test('an ordinary co-op chapter transition keeps Raul’s van at its current position', () => {
  const host = new DetourCampaign();
  const guest = new DetourCampaign();
  host.fixture(4, 'lot-finish', {van: {...freshDetour().van, kind: 'van'}});
  const actor = {lead: 'raul', vehicle: 'van', x: -450, z: 374};
  assert.ok(guest.fromSnapshot(host.snapshot(), actor, 'raul').some(event => event.type === 'spawnVehicle'));
  advance(host);
  assert.equal(host.state.mission, 5);
  assert.equal(host.state.running, false);
  const between = guest.fromSnapshot(host.snapshot(), actor, 'raul');
  assert.ok(between.every(event => event.type !== 'spawnVehicle'), 'finishing the previous mission does not move the van');
  assert.equal(guest.state.van.x, actor.x);
  host.startMission();
  const trail = guest.fromSnapshot(host.snapshot(), actor, 'raul');
  assert.equal(trail.find(event => event.type === 'spawnVehicle')?.x, DETOUR_PLACES.trailVan.x, 'the Cedar pickup still stages the van for M6');
  host.fixture(6, 'read-schedule');
  const onward = guest.fromSnapshot(host.snapshot(), {...actor, x: 100, z: 140}, 'raul');
  assert.ok(onward.every(event => event.type !== 'spawnVehicle'), 'starting an ordinary later chapter also preserves parking');
  assert.equal(guest.state.van.x, 100);
});

test('new mission, place, and dialogue copy stays inside the family content scan', () => {
  const copy = JSON.stringify([DETOUR_DIALOGUE, DETOUR_MISSIONS, DETOUR_STORIES, DETOUR_PLACES]);
  const banned = [/\bgta\b/i, /rockstar/i, /grand theft/i, /\b(beer|wine|whiskey|vodka|liquor|booze|drunk|alcohol|cocktail|tequila)\b/i,
    /\b(drug|drugs|weed|cocaine|meth|heroin|marijuana|stoned|high on)\b/i, /\b(blood|bloody|gore|gory|corpse|dead body|kill|killed|murder|stab|shoot|gun|guns|bullet)\b/i,
    /\b(damn|hell|shit|fuck|crap|bitch|ass|bastard|piss)\b/i, /\b(sexy|strip club|stripper|naked|nude|hooker|lingerie)\b/i, /\b(casino|gambl\w*|cigarette|smoking|vape)\b/i];
  for (const pattern of banned) assert.doesNotMatch(copy, pattern);
});
