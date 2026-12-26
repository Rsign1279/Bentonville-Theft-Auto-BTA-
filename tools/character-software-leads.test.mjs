// Pass 8: on the replica's software Ultra path the companion, other leads and officers wear the
// baked rigs (with their own pack and cap) instead of the box-built primitive body. Every avatar
// hair style maps to a baked body. Runs the real SkinnedActors on the baked assets in Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {install,settle} from './bench/stubs.mjs';

install();
const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export * as T from 'three';
  export {createSkinnedActors,softwareRigAllowed} from './src/characters/index';
  export {appearanceFor} from './src/characters/appearance';
  export {characterBudget,realismBudget} from './src/core/graphics';
  export {Ped} from './src/entities/ped';
  export {Player} from './src/entities/player';
  export {Companion} from './src/entities/companion';
  export {leadLooks} from './src/entities/leadLooks';
  export {avatarAppearance,encodeAvatar} from './src/entities/avatars';
  export {ReplicaWardrobe} from './src/characters/wardrobe';
  export {createCharacterMaterial} from './src/characters/material';
  export {CharacterLoader} from './src/characters/assets';
  export {tailorStreetBody} from './src/characters/streetTailoring';
  export {pedestrianCounterSwing} from './src/characters/pose';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,
define:{'import.meta.env.BASE_URL':'"/"'}});
const {T,createSkinnedActors,softwareRigAllowed,appearanceFor,characterBudget,realismBudget,Ped,Player,Companion,leadLooks,avatarAppearance,encodeAvatar,
  ReplicaWardrobe,createCharacterMaterial,CharacterLoader,tailorStreetBody,pedestrianCounterSwing}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const variants=JSON.parse(readFileSync(new URL('../public/characters/manifest.json',import.meta.url),'utf8')).variants;

test('replica fabric keeps the baked skin and hair path and uses the rest-space garment weave',()=>{
  const material=createCharacterMaterial([],true),base=createCharacterMaterial([]);
  const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader});
  const richShader=shader(),baseShader=shader();
  material.onBeforeCompile(richShader);
  base.onBeforeCompile(baseShader);
  assert.match(richShader.vertexShader,/characterGarmentRest = position/);
  assert.match(richShader.vertexShader,/position \* characterRestScale \+ characterRestOffset/);
  assert.match(richShader.fragmentShader,/characterRegion == 1 \|\| characterRegion == 2 \|\| characterRegion == 6/);
  assert.match(richShader.fragmentShader,/fwidth\(cloth\)/);
  assert.doesNotMatch(baseShader.fragmentShader,/characterGarmentRest/);
  assert.notEqual(material.customProgramCacheKey(),base.customProgramCacheKey());
  assert.match(richShader.fragmentShader,/diffuseColor.a \*= characterHair \? characterTexel.a/);
  assert.match(richShader.fragmentShader,/float sole = smoothstep/);
  material.setRestSpace(new T.Matrix4().makeScale(.96,.96,.96).setPosition(0,.96,-.024));
  assert.deepEqual(richShader.uniforms.characterRestScale.value.toArray(),[.96,.96,.96]);
  assert.deepEqual(richShader.uniforms.characterRestOffset.value.toArray(),[0,.96,-.024]);
  assert.equal(baseShader.uniforms.characterRestOffset,undefined);
  assert.deepEqual(richShader.uniforms.characterStreetCut.value.toArray(),[0,1]);
  material.setStreetCut(2,1.8);
  assert.deepEqual(richShader.uniforms.characterStreetCut.value.toArray(),[2,1.8]);
  assert.equal(baseShader.uniforms.characterStreetCut,undefined);
  material.dispose();
  base.dispose();
});

test('street clothing and walk counter-swing stay scoped to civilian locomotion',()=>{
  const lead={jacket:0x385968,trousers:0x314259,hairStyle:'short'};
  assert.equal(appearanceFor({seed:7},variants).civilian,true);
  for(const request of [{seed:7,lead},{seed:7,cop:true},{seed:7,palette:{...lead,skin:0xae815c,hair:0x362722}}])
    assert.equal(appearanceFor(request,variants).civilian,false);
  assert.equal(pedestrianCounterSwing(.21,0,.75),0);
  const left=pedestrianCounterSwing(.07,1,.75),right=pedestrianCounterSwing(.57,1,.75);
  assert.ok(left>.10&&left<.13);
  assert.ok(Math.abs(left+right)<1e-9);
  assert.ok(pedestrianCounterSwing(.07,.4,.1)<left);
});

test('street satchels pool three torso attachments and clear them on the next frame',()=>{
  const wardrobe=new ReplicaWardrobe();
  try {
    assert.equal(wardrobe.mesh.getObjectByName('Replica crossbody satchels'),undefined);
    wardrobe.begin();
    for(let i=0;i<5;i++)wardrobe.addSatchel({x:i,y:1.32,z:-5,yaw:0,pitch:0,roll:0},1,i);
    wardrobe.finish();
    const satchels=wardrobe.mesh.getObjectByName('Replica crossbody satchels');
    const matrix=new T.Matrix4();
    satchels.getMatrixAt(2,matrix);
    assert.equal(satchels.count,3);
    assert.equal(matrix.elements[12],2);
    assert.equal(wardrobe.mesh.visible,true);
    wardrobe.begin();
    wardrobe.finish();
    assert.equal(satchels.count,0);
    assert.equal(wardrobe.mesh.visible,false);
  }finally{wardrobe.dispose()}
});

test('replica close clothes have actual drape, with unchanged joints, face and shoes',async()=>{
  const loader=new CharacterLoader('/characters/',8_000_000);
  try {
    const assets=await loader.loadBase();
    await loader.loadDetail();
    const index=assets.manifest.variants.findIndex(({id})=>id==='m_jacket');
    const variant=assets.manifest.variants[index],source=assets.lod0[index];
    const tailored=tailorStreetBody(source,variant,assets.rest[0]);
    try {
      assert.equal(tailored.inverses,source.inverses);
      assert.equal(tailored.geometry.index,source.geometry.index);
      for(const attribute of ['normal','skinIndex','skinWeight','uv','_region'])
        assert.equal(tailored.geometry.attributes[attribute],source.geometry.attributes[attribute]);
      const old=source.geometry.attributes.position,changed=tailored.geometry.attributes.position;
      assert.equal(old.count,changed.count);
      let draped=0;
      for(let i=0;i<old.count;i++){
        const distance=Math.hypot(changed.getX(i)-old.getX(i),changed.getY(i)-old.getY(i),changed.getZ(i)-old.getZ(i));
        if(distance<1e-6)continue;
        assert.ok([1,2,6].includes(source.geometry.attributes._region.getX(i)));
        assert.ok(distance<.04);
        if(distance>.002)draped++;
      }
      assert.ok(draped>300,'separate folds affect the shapes of the jacket and trousers');
    }finally{tailored.geometry.dispose()}
  }finally{loader.dispose()}
});

test('the same street drape reaches LOD1 with no additional vertex or joint load',async()=>{
  const baseLoader=new CharacterLoader('/characters/',8_000_000);
  const replicaLoader=new CharacterLoader('/characters/',8_000_000,true);
  try {
    const [base,replica]=await Promise.all([baseLoader.loadBase(),replicaLoader.loadBase()]);
    const index=base.manifest.variants.findIndex(({id})=>id==='m_hoodie');
    const lead=base.manifest.variants.findIndex(({id})=>id==='m_casual_lead');
    const before=base.lod1[index].geometry,after=replica.lod1[index].geometry;
    assert.deepEqual(before.index.array,after.index.array);
    assert.deepEqual(before.attributes.skinIndex.array,after.attributes.skinIndex.array);
    assert.deepEqual(before.attributes.skinWeight.array,after.attributes.skinWeight.array);
    assert.deepEqual(base.lod1[lead].geometry.attributes.position.array,replica.lod1[lead].geometry.attributes.position.array);
    const original=before.attributes.position,tailored=after.attributes.position;
    let changed=0;
    for(let i=0;i<original.count;i++){
      const delta=Math.hypot(tailored.getX(i)-original.getX(i),tailored.getY(i)-original.getY(i),tailored.getZ(i)-original.getZ(i));
      if(delta<=1e-6)continue;
      assert.ok([1,2,6].includes(before.attributes._region.getX(i)));
      changed++;
    }
    assert.ok(changed>150);
  }finally{
    baseLoader.dispose();
    replicaLoader.dispose();
  }
});

test('software rigs: ambient walkers always, leads and officers only with the lead budget, never while knocked down',()=>{
  const ped=(fields={})=>Object.assign(new Ped(1),fields);
  assert.equal(softwareRigAllowed(ped(),false),true);
  assert.equal(softwareRigAllowed(ped({hero:true}),false),false);
  assert.equal(softwareRigAllowed(ped({cop:true}),false),false);
  assert.equal(softwareRigAllowed(ped({hero:true}),true),true);
  assert.equal(softwareRigAllowed(ped({cop:true}),true),true);
  for(const down of [{stun:1},{streetFall:.5},{streetDizzy:true},{impact:{lift:0,roll:0,pitch:0,spin:0}}]){
    assert.equal(softwareRigAllowed(ped({hero:true,...down}),true),false);
    assert.equal(softwareRigAllowed(ped(down),true),false);
  }
});

test('every avatar hair style dresses a baked body; rounded curls wear the curly body',()=>{
  const id=hair=>variants[appearanceFor({seed:5,lead:{jacket:0x385968,trousers:0x314259,hairStyle:hair}},variants).variant];
  assert.equal(id('short').id,'m_casual_lead');
  assert.equal(id(undefined).id,'m_casual_lead');
  assert.equal(id('long').id,'f_casual_lead');
  assert.equal(id('tied').id,'f_casual_lead');
  assert.match(id('curly').hair,/afro/);
  assert.equal(id('curly').sex,'male');
});

test('the replica software Ultra crowd draws the companion, an officer and a curly-haired player on rigs',async()=>{
  const budget=characterBudget(realismBudget('ultra',true,false),'ultra',true,false,true);
  assert.ok(budget.characters.playerRig);
  const scene=new T.Scene();
  const actors=createSkinnedActors({scene,renderer:null,budget,baseUrl:'/',ground:()=>0,reducedMotion:()=>false,
    ambientOnly:true,replica:true});
  for(let i=0;i<200&&!actors.stats().ready;i++){await settle();await new Promise(r=>setTimeout(r,5))}
  assert.ok(actors.stats().ready,'assets loaded headless');
  const camera=new T.PerspectiveCamera(60,16/9,.1,500);
  camera.position.set(0,1.6,0);camera.lookAt(0,1.6,10);camera.updateMatrixWorld(true);
  const companion=new Companion({...leadLooks.samantha});
  Object.assign(companion,{x:1,z:6,yaw:0});
  const capped=new Companion({...avatarAppearance(encodeAvatar({body:1,face:0,hair:0,skin:2,outfit:0}))});
  Object.assign(capped,{x:-1,z:7,yaw:0});
  const officer=Object.assign(new Ped(3),{cop:true,x:-2,z:9,yaw:0});
  const behind=Object.assign(new Companion({...leadLooks.raul}),{x:0,z:-8,yaw:0});
  const knocked=Object.assign(new Companion({...leadLooks.raul}),{x:2,z:5,yaw:0,stun:2});
  const player=new Player();
  player.setAppearance?.(avatarAppearance(encodeAvatar({body:1,face:0,hair:3,skin:2,outfit:3})));
  player.x=0;player.z=3;
  const counts=new Map();
  const wardrobe=scene.getObjectByName('Replica canvas day packs');
  assert.ok(wardrobe,'the replica wardrobe batch exists');
  let packs=0,caps=0;
  try{
    for(let f=0;f<20;f++){
      actors.begin(camera,1/60,f);
      for(const [name,ped] of Object.entries({companion,capped,officer,behind,knocked})){
        if(actors.drawPed(ped,{x:ped.x,y:0,z:ped.z,yaw:0,key:ped}))counts.set(name,(counts.get(name)??0)+1);
      }
      const rig=player.gait.rig({x:player.x,y:0,z:player.z,yaw:0,ground:0},1,player.appearance);
      if(actors.drawPlayer(player,rig))counts.set('player',(counts.get('player')??0)+1);
      actors.finish();
      packs=wardrobe.count;caps=wardrobe.children.filter(c=>c.visible).length;
    }
  }finally{actors.dispose()}
  for(const name of ['companion','capped','officer','player'])assert.ok((counts.get(name)??0)>15,`${name} drawn on a rig (${counts.get(name)??0})`);
  assert.equal(counts.get('behind')??0,0,'a lead out of view keeps no software rig');
  assert.equal(counts.get('knocked')??0,0,'a knocked-out lead keeps the scripted tumble');
  assert.ok(caps>=1,`the capped lead wears the trail cap (${caps})`);
  assert.ok(packs>=1,`a lead with a backpack wears it (${packs})`);
});

test('street people keep torso and trousers apart in value and vary in hair and height',()=>{
  const luma=c=>(c>>16&255)*.3+(c>>8&255)*.59+(c&255)*.11;
  const hairs=new Set(),scales=[];
  for(let seed=1;seed<400;seed++){
    const a=appearanceFor({seed},variants);
    if(!variants[a.variant].roles.includes('police')&&!/coat|dress/.test(variants[a.variant].id))
      assert.ok(Math.abs(luma(a.tints[1])-luma(a.tints[2]))>=30,`seed ${seed} blends top into trousers`);
    hairs.add(a.tints[4]);scales.push(a.scale*variants[a.variant].height);
  }
  assert.ok(hairs.size>=8);
  assert.ok(Math.max(...scales)-Math.min(...scales)>.2);
});
