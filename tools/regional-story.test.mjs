import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [module]} = await build({
  stdin: {
    contents: `
      export {RegionalStory, regionalLeads, regionalStorySites, regionalSequels, regionalSequelSites, friendshipLevel} from './src/systems/regionalStory';
      export {Player} from './src/entities/player';
      export {buildingNear} from './src/world/mapData';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {RegionalStory, regionalLeads, regionalStorySites: sites, regionalSequels, regionalSequelSites: sequelSites, friendshipLevel, Player, buildingNear} =
  await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

function at(site, options = {}) {
  return {...sites[site], onFoot: true, cash: 585, stars: 0, ...options};
}

function stageRelay(story) {
  assert.equal(story.interact(at('square'))?.kind, 'step');
  assert.equal(story.interact(at('workshop'))?.cash, -120);
  assert.equal(story.interact(at('gardens'))?.kind, 'step');
}

test('regional story keeps the existing mission space and every site clear of a building', () => {
  for (const site of Object.values(sites)) assert.equal(buildingNear(site.x, site.z, .8), false, site.name);
  const story = new RegionalStory();
  assert.equal(story.view(at('square')).started, false);
  assert.equal(story.interact(at('square', {onFoot: false})), null);
  assert.equal(story.interact(at('square', {x: 1200})), null);
  assert.equal(story.interact(at('square', {stars: 1}))?.kind, 'blocked');
  assert.equal(story.view(at('square')).started, false);
});

test('a score goes wrong, a real balance gates the kit, and the relay pays exactly once', () => {
  const story = new RegionalStory();
  assert.match(story.interact(at('square')).text, /first show went sideways/i);
  const blocked = story.interact(at('workshop', {cash: 399}));
  assert.equal(blocked.kind, 'blocked');
  assert.equal(blocked.cash, 0);
  assert.equal(story.interact(at('workshop', {cash: 400})).cash, -120);
  assert.equal(story.interact(at('workshop')), null);
  assert.equal(story.interact(at('gardens')).kind, 'step');
  assert.equal(story.interact(at('gallery')).kind, 'step');
  assert.equal(story.view(at('market')).secondsLeft, 660);
  assert.match(story.interact(at('market')).text, /Drew Pike/);
  story.switchLead(72);
  assert.equal(story.interact(at('market')).kind, 'step');
  assert.equal(story.interact(at('square')).cash, 285);
  assert.equal(story.interact(at('square')), null);
  assert.equal(story.view(at('square')).complete, true);

  const restored = new RegionalStory();
  restored.load(JSON.parse(JSON.stringify(story.save(67))));
  assert.equal(restored.view(at('square')).complete, true);
  assert.equal(restored.interact(at('square')), null);
});

test('both lead roles are enforced on the same shared operation cursor through a reload', () => {
  const story = new RegionalStory();
  stageRelay(story);
  assert.equal(story.switchLead(34).health, 100);
  assert.match(story.interact(at('gallery')).text, /Rowan Bell/);
  assert.deepEqual(story.switchLead(87), {lead: regionalLeads.rowan, health: 34});
  assert.equal(story.interact(at('gallery')).kind, 'step');
  story.update(59.5);
  assert.deepEqual(story.switchLead(29), {lead: regionalLeads.drew, health: 87});
  const saved = JSON.parse(JSON.stringify(story.save(64)));
  const restored = new RegionalStory();
  restored.load(saved);
  assert.equal(restored.lead.id, 'drew');
  assert.equal(restored.view(at('market')).secondsLeft, 601);
  assert.equal(restored.interact(at('market')).kind, 'step');
  assert.deepEqual(restored.switchLead(64), {lead: regionalLeads.rowan, health: 29});
  assert.equal(restored.interact(at('square')).cash, 285);
});

test('a timed-out role handoff can be retried without paying for a second kit', () => {
  const story = new RegionalStory();
  stageRelay(story);
  story.interact(at('gallery'));
  story.switchLead(100);
  story.interact(at('market'));
  assert.equal(story.update(659.9), null);
  assert.match(story.update(.11), /clock ran out/);
  assert.equal(story.update(1), null);
  assert.equal(story.interact(at('workshop')), null);
  assert.match(story.interact(at('gallery')).text, /Rowan Bell/);
  story.switchLead(100);
  assert.equal(story.interact(at('gallery')).cash, 0);
  assert.equal(story.view(at('market')).secondsLeft, 660);
});

test('friendship is separate by lead and contact with duration and cooldown limits', () => {
  const story = new RegionalStory();
  assert.equal(story.bond('greet', 0, 'june'), true);
  assert.equal(story.bond('greet', 0, 'june'), false);
  assert.equal(story.bond('call', 1, 'june'), false);
  assert.equal(story.bond('call', 6, 'june'), true);
  assert.equal(story.bond('text', 0, 'june'), true);
  assert.equal(story.bond('gym', 3), true);
  assert.equal(story.bond('hangout', 10), true);
  assert.equal(story.bond('drive', 11), false);
  assert.equal(story.bond('drive', 12), true);
  assert.equal(story.friendship('june'), 6);
  assert.equal(story.friendship(), 13);
  story.switchLead(100);
  assert.equal(story.friendship(), 0);
  assert.equal(story.friendship('june'), 0);
  story.switchLead(100);
  story.update(15);
  assert.equal(story.bond('greet', 0, 'june'), true);
  assert.equal(story.friendship('june'), 7);
  assert.equal(story.bond('drive', Infinity), false);
});

test('reputation recognizes a baseline contract once without changing money or progression', () => {
  const story = new RegionalStory();
  story.contract('heist', 'fail');
  assert.equal(story.view(at('square')).reputation, 0);
  story.contract('heist', 'complete');
  story.contract('heist', 'complete');
  assert.equal(story.view(at('square')).reputation, 13);
  assert.equal(story.view(at('square')).reputationName, 'Good Neighbor');
  assert.equal(story.view(at('square')).started, false);
});

test('legacy and malformed extension data recover safely and save snapshots are independent', () => {
  const story = new RegionalStory();
  for (const legacy of [null, undefined, {}, 'garbled', {version: 99, active: 'drew'}]) {
    story.load(legacy);
    assert.equal(story.lead.id, 'rowan');
    assert.equal(story.view(at('square')).chapter, 1);
  }
  story.load({
    version: 1, active: 'drew', stage: 5, routeLeft: Infinity, reputation: 10000,
    finishes: ['unknown', 'heist', 'heist'],
    crew: {rowan: {health: -1}, drew: {health: Infinity, rapport: {partner: 812, other: 7}}},
  });
  const snapshot = story.save(58);
  assert.equal(snapshot.stage, 3);
  assert.deepEqual(snapshot.finishes, ['heist']);
  assert.equal(snapshot.crew.rowan.health, 1);
  assert.equal(snapshot.crew.drew.health, 58);
  assert.deepEqual(snapshot.crew.drew.rapport, {partner: 100});
  snapshot.crew.drew.rapport.partner = 0;
  snapshot.finishes.length = 0;
  assert.equal(story.friendship(), 100);
  assert.deepEqual(story.save(58).finishes, ['heist']);
  assert.equal(story.view(at('square')).reputationName, 'Local Legend');
});

function actorDraw(player, riderPose) {
  const geometry = [], color = [];
  player.draw({
    at(...args) { geometry.push(args); },
    part(kind, x, y, z, w, h, d, tint, ...angles) {
      geometry.push([kind, x, y, z, w, h, d, ...angles]); color.push(tint);
    },
    segment(kind, x, y, z, endX, endY, endZ, w, d, tint) {
      geometry.push([kind, x, y, z, endX, endY, endZ, w, d]); color.push(tint);
    },
  }, .65, riderPose);
  return {geometry, color};
}

test('switching appearance mid-operation keeps the planted walk and occupied ride poses intact', () => {
  const story = new RegionalStory();
  stageRelay(story);
  story.interact(at('gallery'));
  const player = new Player();
  const input = {down: code => code === 'KeyW', pad: {scheme: 'keyboard'}};
  for (let tick = 0; tick < 48; tick++) {
    player.walk(1/60, input, Math.PI / 3);
    player.finishWalk(1/60);
  }
  const original = actorDraw(player), position = {...player.renderPose(.65)};
  const riderPose = {x: player.x, y: .24, z: player.z, yaw: .85, roll: .14, pitch: .04};
  player.rider = true;
  const originalRider = actorDraw(player, riderPose);
  player.setLeadAppearance(regionalLeads.rowan);
  assert.deepEqual(actorDraw(player, riderPose), originalRider);
  player.setLeadAppearance(story.switchLead(76).lead);
  const changedRider = actorDraw(player, riderPose);
  assert.equal(player.rider, true);
  assert.deepEqual(changedRider.geometry, originalRider.geometry);
  assert.notDeepEqual(changedRider.color, originalRider.color);
  player.rider = false;
  const changed = actorDraw(player);
  assert.deepEqual({...player.renderPose(.65)}, position);
  assert.deepEqual(changed.geometry, original.geometry);
  assert.notDeepEqual(changed.color, original.color);
  assert.equal(story.view(at('market')).secondsLeft, 660);
  assert.equal(story.interact(at('market')).kind, 'step');
});

function finishedRelay(extra = {}) {
  const story = new RegionalStory();
  story.load({version: 1, active: 'rowan', stage: 6, reputation: 30, ...extra});
  return story;
}
const atSequel = (site, options = {}) => ({...sequelSites[site], onFoot: true, cash: 585, stars: 0, ...options});

test('three follow-up contracts span Rogers, Crystal Bridges trails and Springdale with lead beats', () => {
  assert(regionalSequels.length >= 3);
  assert.deepEqual(regionalSequels.map(c => c.area), ['Rogers', 'Crystal Bridges trails', 'Springdale']);
  for (const site of Object.values(sequelSites)) assert.equal(buildingNear(site.x, site.z, .8), false, site.name);
  for (const contract of regionalSequels) {
    assert.deepEqual(contract.beats.map(b => b.lead).sort(), ['drew', 'rowan'], contract.title);
    assert.match(contract.feed, /^@\w+:/);
    assert.match(contract.headline, /^(The Porch Report|TownLoop) · /);
  }
  assert(regionalSequels.some(c => c.earned >= 1000), 'one contract is gated by earnings');
});

test('follow-ups only open after the Switchyard Shuffle and enforce leads, cash and payouts once', () => {
  const fresh = new RegionalStory();
  assert.equal(fresh.interact(atSequel('rogersRink')), null);
  const story = finishedRelay();
  let view = story.view(atSequel('rogersRink'));
  assert.equal(view.title, 'Rogers Rink Rerun');
  assert.equal(view.ongoing, true);
  assert.equal(view.complete, true);
  assert.deepEqual(view.target, sequelSites.rogersRink);
  assert.equal(view.prompt, 'Pick up the rink trophy case');
  story.switchLead(100);
  assert.match(story.interact(atSequel('rogersRink')).text, /Switch to Rowan Bell/);
  story.switchLead(100);
  assert.equal(story.interact(atSequel('rogersRink')).kind, 'step');
  assert.match(story.interact(atSequel('rogersBox')).text, /Drew Pike/);
  story.switchLead(100);
  const paid = story.interact(atSequel('rogersBox'));
  assert.deepEqual([paid.kind, paid.cash], ['complete', 240]);
  assert.equal(story.interact(atSequel('rogersBox')), null);
  view = story.view(atSequel('bridgesNorth'));
  assert.equal(view.contractsDone, 1);
  assert.match(view.feed[0], /@SkateMomRogers/);
  assert.match(view.headline, /Zamboni/);
  assert.equal(story.interact(atSequel('bridgesNorth')).kind, 'step');
  story.switchLead(100);
  assert.equal(story.interact(atSequel('bridgesSpring')).cash, 310);
  const gated = story.interact(atSequel('springdaleDepot', {cash: 1499}));
  assert.deepEqual([gated.kind, gated.cash], ['blocked', 0]);
  assert.match(gated.text, /\$1500 in earnings/);
  assert.match(story.view(atSequel('springdaleDepot')).objective, /^Earn \$1500/);
  assert.equal(story.interact(atSequel('springdaleDepot', {cash: 1500})).kind, 'step');
  story.switchLead(100);
  assert.equal(story.interact(atSequel('springdaleStage', {stars: 2})).kind, 'blocked');
  assert.equal(story.interact(atSequel('springdaleStage')).cash, 450);
  const restored = new RegionalStory();
  restored.load(JSON.parse(JSON.stringify(story.save(90))));
  const done = restored.view(atSequel('springdaleStage'));
  assert.equal(done.ongoing, false);
  assert.equal(done.contractsDone, 3);
  assert.equal(done.feed.length, 3);
  assert.equal(restored.interact(atSequel('springdaleStage')), null);
});

test('sequel progress is ignored before the relay ends and friendship shows level and cooldowns', () => {
  const story = new RegionalStory();
  story.load({version: 1, stage: 2, sequel: 4});
  assert.equal(story.save(100).sequel, 0);
  assert.equal(friendshipLevel(0), 'Acquaintances');
  assert.equal(friendshipLevel(30), 'Friends');
  assert.equal(friendshipLevel(100), 'Best Friends');
  for (const [action, seconds, wait] of [['text', 0, 18], ['call', 5, 35], ['hangout', 9, 45], ['gym', 3, 45], ['drive', 20, 60]]) {
    assert.equal(story.cooldown(action), 0);
    assert.equal(story.bond(action, seconds), true);
    assert.equal(story.cooldown(action), wait, action);
    assert.equal(story.bond(action, seconds), false, `${action} cooldown`);
  }
  assert.equal(story.view(at('square')).friendshipLevel, 'Pals');
  story.update(18);
  assert.equal(story.cooldown('text'), 0);
  assert.equal(story.cooldown('drive'), 42);
});
