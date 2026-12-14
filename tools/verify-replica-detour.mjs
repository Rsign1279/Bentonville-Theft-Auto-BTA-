import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`export {REPLICA_DETOUR_MAP} from './src/world/replicaAnchors';
    export {DETOUR_MISSIONS,DETOUR_STORIES} from './src/systems/detour/missions';`,
  resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,format:'esm',write:false,
});
const {REPLICA_DETOUR_MAP,DETOUR_MISSIONS,DETOUR_STORIES} = await import(`data:text/javascript;base64,${Buffer.from(bundle.text).toString('base64')}`);
const root = new URL('../public/replica/v1/',import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json',root)));
const places = Object.entries(REPLICA_DETOUR_MAP.places);
const roads = new Map();
const lanes = new Map();
const floors = new Map();

function axis(a,b,c,x,z){
  const u=b[0]-a[0],v=b[2]-a[2],p=c[0]-a[0],q=c[2]-a[2];
  const det=u*q-v*p;
  if(Math.abs(det)<1e-7)return;
  const s=((x-a[0])*q-(z-a[2])*p)/det,t=(u*(z-a[2])-v*(x-a[0]))/det;
  if(s>=-1e-7&&t>=-1e-7&&s+t<=1+1e-7)return a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]);
}

for(const tile of manifest.tiles){
  const [x0,,z0,x1,,z1]=tile.bounds;
  const samples=places.filter(([,at])=>x0-1<=at.x&&at.x<=x1+1&&z0-1<=at.z&&at.z<=z1+1);
  if(!samples.length)continue;
  const data=JSON.parse(await readFile(new URL(tile.data,root)));
  for(const road of data.roads)roads.set(road.id,road);
  for(const lane of data.lanes)lanes.set(lane.id,lane);
  const bytes=await readFile(new URL(tile.collision,root));
  const vertices=bytes.readUInt32LE(0), offset=8+12*vertices;
  const read=(f,k)=>{
    const i=8+12*bytes.readUInt32LE(offset+12*f+4*k);
    return [bytes.readFloatLE(i),bytes.readFloatLE(i+4),bytes.readFloatLE(i+8)];
  };
  for(const layer of ['terrain','roads']){
    const [first,count]=tile.ranges[layer]??[0,0];
    for(let i=first;i<first+count;i++){
      const a=read(i,0),b=read(i,1),c=read(i,2);
      const minX=Math.min(a[0],b[0],c[0]),maxX=Math.max(a[0],b[0],c[0]),minZ=Math.min(a[2],b[2],c[2]),maxZ=Math.max(a[2],b[2],c[2]);
      for(const [id,{x,z}] of samples){
        if(x<minX||x>maxX||z<minZ||z>maxZ)continue;
        const y=axis(a,b,c,x,z);
        if(y!==undefined&&y>(floors.get(id)??-Infinity))floors.set(id,y);
      }
    }
  }
}

const endpoint=at=>at.map(v=>Math.round(v*100)).join(':');
const canonical=key=>key.split('>').sort().join('>');
const actual=new Set([...roads.values()].map(({a,b})=>canonical(`${endpoint(a)}>${endpoint(b)}`)));
const closures=new Set(Object.values(REPLICA_DETOUR_MAP.closuresByDay).flat());
for(const key of closures)assert.ok(actual.has(canonical(key)),`Closure is absent from the road graph at ${key}`);
for(const [id] of places)assert.ok(floors.has(id),`No streamed collision support for ${id}`);

const drive=new Set();
function inspect(step){
  if(step.kind==='drive')step.route.forEach(id=>drive.add(id));
  if(step.kind==='parallel')[...step.raul,...step.samantha].forEach(inspect);
}
const sideStories=Object.values(DETOUR_STORIES);
[...DETOUR_MISSIONS,...sideStories.flat()].forEach(mission=>mission.steps.forEach(inspect));
const serviceAprons=new Set(['loadingApron','vanBay','roadsideParking','lotExit','serviceExit','closingParking']);
const roadTargets=[];
const apronTargets=[];
for(const id of drive){
  const at=REPLICA_DETOUR_MAP.places[id];
  assert.ok(at,`Undefined driving objective ${id}`);
  if(serviceAprons.has(id)){apronTargets.push(id);continue;}
  let nearest=Infinity;
  for(const {a,b} of lanes.values()){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=dx*dx+dz*dz;
    if(!length)continue;
    const t=Math.max(0,Math.min(1,((at.x-a[0])*dx+(at.z-a[1])*dz)/length));
    nearest=Math.min(nearest,Math.hypot(at.x-a[0]-t*dx,at.z-a[1]-t*dz));
  }
  assert.ok(nearest<=12,`Driving objective ${id} is ${nearest.toFixed(2)} m from the nearest lane`);
  roadTargets.push({id,distance:+nearest.toFixed(2)});
}

console.log(JSON.stringify({release:manifest.id,groundedAnchors:floors.size,verifiedClosureEdges:closures.size,
  mainMissions:DETOUR_MISSIONS.length,crewStories:sideStories.length,roadTargets,apronTargets}));
