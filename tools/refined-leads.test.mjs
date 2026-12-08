import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export {Scene,Vector3} from 'three';
    export {Models} from './src/entities/models';
    export {PlayerGait} from './src/entities/playerGait';
    export {campaignLeadLooks} from './src/entities/leadLooks';`,
    resolveDir:new URL('..',import.meta.url).pathname},
  bundle:true,format:'esm',write:false,
});
const {Scene,Vector3,Models,PlayerGait,campaignLeadLooks}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const root={x:0,y:0,z:0,yaw:.25,ground:0};
const eye=new Vector3(0,2,4);
const quality={eye,range:24,nearbyActors:6,regional:true,ultra:true};

test('Ultra reserves a sculpted head and torso for the lead drawn after ten pedestrians',()=>{
  const models=new Models(new Scene());
  const gait=new PlayerGait();
  gait.reset(root);
  models.begin(eye,quality);
  for(let i=0;i<10;i++){
    assert.equal(models.claimPedestrianDetail(0,1,-i),true);
    models.part('pedHead',0,1.6,-i,.19,.23,.20,0x946449);
    models.part('pedTorso',0,1.2,-i,.42,.5,.29,0x4f716c);
  }
  assert.equal(models.claimPedestrianDetail(0,1,2),false);
  assert.equal(models.remaining('pedTorso'),1);
  assert.equal(models.remaining('pedHead'),1);
  const sleeves=models.remaining('sleeve');
  gait.draw(models,root,1,campaignLeadLooks.raul);
  assert.equal(models.remaining('pedHead'),0);
  assert.equal(models.remaining('pedTorso'),0);
  assert.equal(models.remaining('sleeve'),sleeves-8);
  models.finish();
});

test('refined leads retain the skin, outfit and planted sole transforms from normal play',()=>{
  const gait=new PlayerGait(),models=new Models(new Scene());
  const part=models.part.bind(models);
  let parts=[];
  models.part=(...args)=>{parts.push(args);part(...args);};
  const walking={...root};
  gait.reset(root);
  for(let i=0;i<28;i++){
    walking.z+=2/60;
    gait.step(walking,1/60,0,2,false,0,0,0);
  }
  const draw=(look,ultra)=>{
    parts=[];
    models.begin(eye,{...quality,ultra});
    gait.draw(models,walking,.68,look);
    models.finish();
    return parts;
  };
  const soles=parts=>parts.filter(part=>part[0]==='cloth'&&part[4]===.166&&part[5]===.028&&part[6]===.276);
  for(const lead of Object.values(campaignLeadLooks)){
    const high=draw(lead,false),ultra=draw(lead,true);
    assert.ok(high.every(part=>part[0]!=='pedHead'&&part[0]!=='pedTorso'));
    assert.equal(ultra.find(part=>part[0]==='pedHead')[7],lead.skin);
    assert.equal(ultra.find(part=>part[0]==='pedTorso')[7],lead.jacket);
    assert.ok(ultra.some(part=>part[0]==='round'&&part[7]===lead.hair));
    assert.equal(soles(high).length,2);
    assert.deepEqual(soles(ultra),soles(high));
  }
});
