import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles: [module]} = await build({
  stdin: {
    contents: `
      export {RegionalPlanning, planningSites} from './src/systems/regionalPlanning';
      export {buildingNear} from './src/world/mapData';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, format: 'esm', write: false,
});
const {RegionalPlanning, planningSites: sites, buildingNear} =
  await import('data:text/javascript;base64,' + Buffer.from(module.contents).toString('base64'));

const at = (site, options = {}) => ({lead:'rowan',stars:0,onFoot:true,...sites[site],...options});
const card = (options = {}) => ({id:'1',kind:'Wagon',color:0xe1dac3,x:10,z:20,speed:0,active:true,police:false,...options});
const by = (car, options = {}) => at('casing',{x:car.x,z:car.z,...options});

function openPanel(plan) {
  assert.equal(plan.advance(at('casing')).kind,'step');
  const actor = at('panel',{lead:'drew'});
  assert.equal(plan.advance(actor).kind,'board');
  return actor;
}

function matchPanel(plan,actor) {
  let result;
  for (const symbol of plan.view(actor).board.symbols) result = plan.handle({type:'symbol',symbol},actor);
  assert.equal(result.kind,'step');
}

test('regional relay anchors are accessible and require checking in face to face', () => {
  for (const site of Object.values(sites)) assert.equal(buildingNear(site.x,site.z,1),false,site.name);
  const plan = new RegionalPlanning();
  assert.equal(plan.view(at('casing')).started,false);
  assert.equal(plan.advance(at('casing',{onFoot:false})),null);
  assert.equal(plan.advance(at('casing',{x:300})),null);
  assert.equal(plan.advance(at('casing',{stars:2})).kind,'blocked');
  assert.equal(plan.handle({type:'advance'},at('casing')).kind,'step');
  assert.equal(plan.advance(at('panel')).kind,'blocked');
});

test('the two lead roles, alarm flag, clean escape and one-time play cash payout work across saves', () => {
  const plan = new RegionalPlanning(), actor = openPanel(plan);
  assert.equal(plan.press('sun',at('panel',{x:300,lead:'drew'})),null);
  assert.equal(plan.press('sun',actor).kind,'board');
  assert.equal(plan.view(actor).alarm,false);
  assert.match(plan.press('sun',actor).line,/alarm/i);
  assert.equal(plan.view(actor).alarm,true);
  matchPanel(plan,actor);
  assert.equal(plan.advance(at('pickup',{lead:'drew'})).kind,'blocked');
  assert.equal(plan.advance(at('pickup')).camera,true);
  assert.equal(plan.view(at('exchange')).marked,195);
  plan.update(70.5);
  const restored = new RegionalPlanning();
  restored.load(JSON.parse(JSON.stringify(plan.save())));
  assert.equal(restored.view(at('exchange')).seconds,395);
  assert.equal(restored.advance(at('exchange',{stars:1})).cash,0);
  assert.equal(restored.advance(at('exchange')).cash,195);
  assert.equal(restored.advance(at('exchange')),null);
  const after = new RegionalPlanning();
  after.load(restored.save());
  assert.equal(after.view(at('exchange')).complete,true);
  assert.equal(after.advance(at('exchange')),null);
});

test('a clean relay avoids the camera and an expired case has no payout', () => {
  const plan = new RegionalPlanning(), actor = openPanel(plan);
  matchPanel(plan,actor);
  assert.equal(plan.advance(at('pickup')).camera,false);
  assert.equal(plan.update(-5),null);
  assert.equal(plan.update(NaN),null);
  assert.equal(plan.update(464.9),null);
  assert.match(plan.update(.2).line,/ran out/i);
  assert.equal(plan.view(at('exchange')).marked,0);
  assert.equal(plan.advance(at('exchange')),null);
  assert.equal(plan.advance(actor).kind,'board');
});

test('the simulated seat replaces switches and acknowledges each matched cue', () => {
  const plan = new RegionalPlanning();
  plan.inviteAssist();
  assert.equal(plan.advance(at('casing')).kind,'step');
  const actor = at('panel');
  assert.equal(plan.advance(actor).kind,'board');
  const [a,b,c,d] = plan.view(actor).board.symbols;
  assert.equal(plan.press(a,actor).kind,'board');
  assert.equal(plan.press(b,actor).kind,'blocked');
  plan.update(.625);
  assert.equal(plan.press(b,actor).kind,'blocked');
  plan.update(.05);
  assert.equal(plan.press(b,actor).kind,'board');
  plan.update(1);
  assert.equal(plan.press(c,actor).kind,'board');
  plan.update(1);
  assert.equal(plan.press(d,actor).kind,'step');
  assert.equal(plan.advance(at('pickup',{lead:'drew'})).kind,'step');
  assert.equal(plan.inviteAssist().kind,'blocked');
});

test('old and new matching cards differ and complete only beside the stopped subject', () => {
  const plan = new RegionalPlanning(), old = card(), modern = card({id:'gt',kind:'GT'});
  assert.equal(plan.beginClaim(modern,false,by(modern)).kind,'blocked');
  assert.equal(plan.buyEchoTag(89).kind,'blocked');
  assert.equal(plan.buyEchoTag(Infinity).kind,'blocked');
  assert.equal(plan.buyEchoTag(90).cash,-90);
  assert.equal(plan.buyEchoTag(900).kind,'blocked');
  assert.equal(plan.beginClaim(old,false,by(old)).kind,'board');
  assert.equal(plan.claimView.age,'vintage');
  assert.equal(plan.claimView.symbols.length,3);
  for (const symbol of plan.claimView.symbols) {
    const result = plan.press(symbol,by(old),old);
    assert.equal(result.kind,plan.claimView ? 'board' : 'vehicle');
    if (!plan.claimView) assert.deepEqual([result.vehicleId,result.ownerReport,result.tracker],['1',true,false]);
  }
  assert.equal(plan.beginClaim(modern,undefined,by(modern)).kind,'board');
  assert.equal(plan.claimView.age,'modern');
  assert.equal(plan.claimView.symbols.length,4);
  const first = plan.claimView.symbols[0];
  assert.equal(plan.press(first,by(modern),{...modern,speed:1.5}).kind,'blocked');
  assert.equal(plan.claimView,null);
  assert.equal(plan.beginClaim({...modern,police:true},true,by(modern)),null);
  assert.equal(plan.beginClaim({...modern,kind:'Bike'},true,by(modern)),null);
  assert.equal(plan.beginClaim(modern,true,by(modern,{x:20})),null);
  assert.equal(plan.beginClaim(modern,true,by(modern,{onFoot:false})),null);
});

test('high-value trackers expire, release by identity and survive a valid saved mount', () => {
  const plan = new RegionalPlanning(), modern = card({id:'gt',kind:'GT'});
  plan.beginClaim(modern,true,by(modern));
  plan.update(29);
  assert.equal(plan.claimView,null);
  plan.beginClaim(modern,true,by(modern));
  for (const symbol of plan.claimView.symbols) {
    const result = plan.press(symbol,by(modern),modern);
    if (!plan.claimView) assert.equal(result.tracker,true);
  }
  assert.equal(plan.wantsTracker('gt'),true);
  plan.clearTracker('wrong');
  assert.equal(plan.wantsTracker('gt'),true);
  const restored = new RegionalPlanning();
  restored.load(plan.save());
  assert.equal(restored.wantsTracker('gt'),true);
  restored.update(36);
  assert.equal(restored.wantsTracker('gt'),false);
  plan.clearTracker('gt');
  assert.equal(plan.wantsTracker('gt'),false);
});

test('legacy or malformed data cannot synthesize an active exchange, claim, or tracker', () => {
  const plan = new RegionalPlanning(), actor = at('exchange');
  plan.load({story:{version:1}});
  assert.equal(plan.view(actor).stage,'casing');
  plan.load({version:1,stage:'exchange',seconds:Infinity,wrong:-2,alarm:true,tracker:{id:'',seconds:1000}});
  assert.equal(plan.view(actor).stage,'panel');
  assert.equal(plan.view(actor).marked,0);
  assert.equal(plan.view(actor).alarm,false);
  assert.equal(plan.view(actor).trackerSeconds,0);
  assert.equal(plan.claimView,null);
  assert.equal(plan.advance(actor),null);
});

test('Game wiring clears a premium tracker when the lead ditches the car and plays the K9 bark cue', async () => {
  const {readFile} = await import('node:fs/promises')
  const game = await readFile(new URL('../src/game.ts', import.meta.url), 'utf8')
  const exit = game.slice(game.indexOf('function exitVehicle('), game.indexOf('function unlock('))
  assert.equal(exit.match(/planning\.clearTracker\(vehicleToken\(v\)\)/g)?.length, 2, 'both dismount and wreck recovery clear the beacon')
  assert.match(game, /if\(support\.bark\)audio\.patrolBark\(\)/)
})
