import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/systems/vehicleTheft.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
});
const {VehicleTheftSequence,theftAlarm,theftMinimumStars}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

test('an occupied ride opens, transfers ownership once, then boards after evacuation',()=>{
  const sequence=new VehicleTheftSequence(false,true,false);
  assert.equal(sequence.step(.4,false),undefined);
  assert.equal(sequence.phase,'approach');
  assert.equal(sequence.step(.05,true),undefined);
  assert.equal(sequence.phase,'opening');
  assert.equal(sequence.step(.35,true),undefined);
  assert.equal(sequence.step(.01,true),'commit');
  assert.equal(sequence.phase,'ejecting');
  assert.equal(sequence.step(.60,true),undefined);
  assert.equal(sequence.phase,'boarding');
  assert.equal(sequence.step(.27,true),'finish');
});

test('a locked lobby ride only opens after a player choice and an acknowledged claim',()=>{
  const sequence=new VehicleTheftSequence(true,false,true);
  assert.equal(sequence.choose('window'),false);
  sequence.step(.2,true);
  assert.equal(sequence.phase,'choice');
  assert.equal(sequence.choose('bypass'),true);
  assert.equal(sequence.choose('window'),false);
  sequence.step(.83,true);
  assert.equal(sequence.phase,'claiming');
  assert.equal(sequence.step(.9,true),undefined);
  assert.equal(sequence.confirmClaim(),true);
  assert.equal(sequence.confirmClaim(),false);
  assert.equal(sequence.step(.40,true),'commit');
  assert.equal(sequence.phase,'boarding');
});

test('unreachable approaches, idle prompts and unacknowledged claims time out before commit',()=>{
  const unreachable=new VehicleTheftSequence(false,true,false);
  assert.equal(unreachable.step(5.1,false),'timeout');
  const idle=new VehicleTheftSequence(true,false,false);
  idle.step(.2,true);
  assert.equal(idle.step(12.2,true),'timeout');
  const unacknowledged=new VehicleTheftSequence(false,false,true);
  unacknowledged.step(.2,true);
  assert.equal(unacknowledged.step(5.2,true),'timeout');
});

test('alarm likelihood depends on the method and aircraft and patrol have higher wanted tiers',()=>{
  const ids=Array.from({length:100},(_,id)=>id);
  const bypasses=ids.filter(id=>theftAlarm(id,'bypass')).length;
  const windows=ids.filter(id=>theftAlarm(id,'window')).length;
  assert.ok(bypasses>0&&windows>bypasses&&windows<100);
  assert.equal(theftMinimumStars('Bike',false),1);
  assert.equal(theftMinimumStars('Plane',false),2);
  assert.equal(theftMinimumStars('Wagon',true),3);
});
