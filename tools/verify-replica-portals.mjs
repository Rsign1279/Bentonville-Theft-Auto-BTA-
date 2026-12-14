import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {default as Rapier} from '@dimforge/rapier3d-compat';
      export {decodeCollision} from './src/world/BentonvilleStream';
      export {WorldMotion} from './src/world/worldMotion';`,
    resolveDir:fileURLToPath(new URL('../',import.meta.url)),
  },
  bundle:true,platform:'node',format:'esm',write:false,
});
const {Rapier,decodeCollision,WorldMotion}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
await Rapier.init();

const archive=new URL('../public/replica/v1/',import.meta.url);
const read=path=>readFileSync(new URL(path,archive));
const manifest=JSON.parse(read('manifest.json'));
const checked=new Set(), clear=new Set();
const offsets=[[.9,0],[1.2,0],[1.6,0],[2.05,0],[2.5,0],[1.1,.6],[1.1,-.6],
  [1.65,1.1],[1.65,-1.1],[2,1.2],[2,-1.2]];
let furthest=0;

for(const tile of manifest.tiles){
  const {doors}=JSON.parse(read(tile.data));
  if(!doors.length)continue;
  const world=new Rapier.World({x:0,y:0,z:0});
  try {
    const terrain=new Set();
    const buffer=read(tile.collision);
    const data=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength);
    for(const [kind,{points,faces}] of decodeCollision(data,tile.ranges)){
      const geometry=Rapier.ColliderDesc.trimesh(points,faces,Rapier.TriMeshFlags.FIX_INTERNAL_EDGES |
        Rapier.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES);
      const collider=world.createCollider(geometry);
      if (kind==='roads'||kind==='terrain') terrain.add(collider.handle);
    }
    world.step();
    const motion=new WorldMotion(world);
    const support=collider=>terrain.has(collider.handle);
    for(const door of doors){
      checked.add(door.id);
      if(clear.has(door.id))continue;
      const [x,y,z]=door.point,[nx,nz]=door.normal;
      for(const [outward,across] of offsets){
        const px=x+nx*outward-nz*across,pz=z+nz*outward+nx*across;
        const origin={x:px,y:y+1.2,z:pz};
        const ray=new Rapier.Ray(origin,{x:0,y:-1,z:0});
        const hit=world.castRay(ray,2.4,false,undefined,undefined,undefined,undefined,support);
        if(!hit)continue;
        const ground=origin.y-hit.timeOfImpact;
        if(!motion.canStand(px,ground,pz))continue;
        if(motion.sightBlocked(px,ground+1,pz,x+nx*.35,y+1,z+nz*.35))continue;
        clear.add(door.id);
        furthest=Math.max(furthest,Math.hypot(outward,across));
        break;
      }
    }
  } finally {
    world.free();
  }
}

assert.equal(checked.size,manifest.counts.doors);
assert.deepEqual([...checked].filter(id=>!clear.has(id)),[],'entrance IDs without a clear approach');
console.log(`${clear.size.toLocaleString('en-US')} entrances with collision-checked approach points. `+
  `Largest verified approach distance ${furthest.toFixed(2)} m.`);
