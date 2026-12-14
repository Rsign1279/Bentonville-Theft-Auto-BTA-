import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaResidentialPaving.ts',import.meta.url))],
  bundle:true, write:false, platform:'node', format:'esm',
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {ReplicaResidentialPaving}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const road={id:1,kind:'residential',a:[-100,22],b:[95,22],width:7};
const house={id:60,kind:'home',point:[0,15,0],normal:[0,1]};
const site=(options={})=>new Map([['0_0',{data:{roads:[road],sidewalks:[],doors:[house],controls:[],...options}}]]);

test('fits an upward-facing paved strip to terrain and stops before the public road',()=>{
  const paving=new ReplicaResidentialPaving((_x,z)=>14.9+z*.025);
  paving.update(0,6,site(),1,true);
  const mesh=paving.root.children[0];
  assert.ok(mesh.visible);
  const positions=mesh.geometry.getAttribute('position'), normal=mesh.geometry.getAttribute('normal');
  for(let i=0;i<positions.count;i++){
    const z=positions.getZ(i);
    assert.ok(z>0&&z<18.3,'lifted paving stays between the door and its curb');
    assert.ok(Math.abs(positions.getY(i)-(14.938+z*.025))<.00001,'each segment follows sampled grade');
    assert.ok(normal.getY(i)>.98,'strip winding faces the sky');
  }
  paving.update(0,6,site(),1,false);
  assert.equal(paving.root.visible,false,'low preset hides the draw without rebuilding');
  paving.dispose();
});

test('skips signals, steep yard discontinuities and water, and clears evicted tiles',()=>{
  const paving=new ReplicaResidentialPaving(()=>15);
  const mesh=paving.root.children[0];
  paving.update(0,0,site({controls:[{at:[-.2,18]}]}),1,true);
  assert.equal(mesh.visible,false);
  paving.update(0,0,site({sidewalks:[{kind:'crossing',a:[0,20],b:[0,24]}]}),2,true);
  assert.equal(mesh.visible,false);
  paving.update(0,0,site(),3,true);
  assert.equal(mesh.visible,true);
  paving.update(0,0,new Map(),4,true);
  assert.equal(mesh.visible,false);
  const steep=new ReplicaResidentialPaving((_x,z)=>z>10?16.25:15);
  steep.update(0,0,site(),1,true);
  assert.equal(steep.root.children[0].visible,false);
  const wet=new ReplicaResidentialPaving(()=>15,()=>true,(_x,z)=>z>8&&z<13);
  wet.update(0,0,site(),1,true);
  assert.equal(wet.root.children[0].visible,false);
  paving.dispose();steep.dispose();wet.dispose();
});

test('rejects roads behind the facade and shares one bounded draw across valid lots',()=>{
  const paving=new ReplicaResidentialPaving(()=>15);
  paving.update(0,0,site({doors:[{...house,normal:[0,-1]}]}),1,true);
  assert.equal(paving.root.children[0].visible,false);
  const doors=Array.from({length:90},(_,id)=>({...house,id,point:[id*1.6-61,15,0]}));
  paving.update(0,0,site({doors}),2,true);
  assert.equal(paving.root.children.length,1);
  assert.ok(paving.root.children[0].geometry.index.count<=26*22*12);
  paving.dispose();
});

test('flares the beveled driveway to the curb and keeps the walkway if a second road crosses the approach',()=>{
  const paving=new ReplicaResidentialPaving(()=>15);
  const shortRoad={...road,a:[-100,14],b:[95,14]};
  paving.update(0,0,site({roads:[shortRoad]}),1,true);
  const mesh=paving.root.children[0];
  assert.ok(mesh.visible);
  const entries=mesh.geometry.getAttribute('position');
  const end=entries.count-3;
  assert.ok(Math.abs(entries.getZ(end)-10.36)<.0001);
  assert.ok(entries.getZ(end)<10.5,'all flared paving ends outside the asphalt');
  assert.ok(Math.abs(entries.getX(end)-entries.getX(end+2))>3.4,'mouth widens beside the curb');
  assert.ok(entries.getY(1)>entries.getY(0)+.02,'concrete has beveled edges');
  assert.ok(entries.getY(end+1)<entries.getY(1),'the slab tapers at the curb');

  const sideRoad={...road,id:2,kind:'primary',width:.8,a:[-1.55,4],b:[-1.55,8]};
  paving.update(0,0,site({roads:[shortRoad,sideRoad]}),2,true);
  assert.ok(mesh.visible,'the viable footpath remains');
  const footpath=mesh.geometry.getAttribute('position');
  assert.ok(Math.abs(Math.abs(footpath.getX(0)-footpath.getX(2))-1.26)<.0001);
  assert.ok(footpath.getZ(footpath.count-1)<10);
  paving.dispose();
});

test('the pinned Northwest J neighborhood yields paths in the residential camera district',async t=>{
  let data;
  try{data=JSON.parse(await readFile(new URL('../public/replica/v1/navigation/-1_-1.json',import.meta.url),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Stage the replica for sample coverage');throw error;}
  const paving=new ReplicaResidentialPaving(()=>34);
  paving.update(-809,-1178,new Map([['-1_-1',{data}]]),1,true);
  assert.ok(paving.root.children[0].visible);
  const position=paving.root.children[0].geometry.getAttribute('position');
  let visible=0;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    if(x>-840&&x<-777&&z>-1250&&z<-1150)visible++;
  }
  assert.ok(visible>12,'fits several paths around the photographed house rows');
  paving.dispose();
});
