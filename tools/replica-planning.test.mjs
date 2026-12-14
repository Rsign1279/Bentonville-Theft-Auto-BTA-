import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import {build} from 'esbuild';

const {outputFiles:[bundle]} = await build({
  stdin:{
    contents:`export {RegionalPlanning,planningSites} from './src/systems/regionalPlanning';
      export {replicaPlanningSites} from './src/world/replicaPlanning';
      export {decodeCollision,sampleWater} from './src/world/BentonvilleStream';
      export {WorldMotion} from './src/world/worldMotion';
      export {ReplicaSafeAreas} from './src/world/replicaSafeAreas';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url)),
  },
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'shared-rapier',setup(bundler){
    bundler.onResolve({filter:/^@dimforge\/rapier3d-compat$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {RegionalPlanning,planningSites,replicaPlanningSites,decodeCollision,sampleWater,WorldMotion,ReplicaSafeAreas} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);
const at=(id,lead='rowan',stars=0)=>({...replicaPlanningSites[id],lead,stars,onFoot:true});

test('replica relay completes and preserves progression on reload at its own map coordinates',()=>{
  const relay = new RegionalPlanning(replicaPlanningSites);
  assert.strictEqual(new RegionalPlanning().sites,planningSites);
  assert.equal(relay.advance({...at('casing'),...planningSites.casing}),null);
  assert.equal(relay.advance(at('casing')).kind,'step');
  assert.deepEqual(relay.view(at('panel')).site,replicaPlanningSites.panel);
  assert.equal(relay.advance(at('panel','drew')).kind,'board');
  assert.equal(relay.press('leaf',{...at('panel','drew'),...planningSites.panel}),null);
  for(const symbol of relay.view(at('panel','drew')).board.symbols)relay.press(symbol,at('panel','drew'));
  assert.equal(relay.advance(at('pickup')).camera,false);
  const restored = new RegionalPlanning(replicaPlanningSites);
  restored.load(relay.save());
  assert.deepEqual(restored.view(at('exchange')).site,replicaPlanningSites.exchange);
  assert.equal(restored.advance(at('exchange','rowan',1)).kind,'blocked');
  assert.equal(restored.advance(at('exchange')).cash,195);
  assert.equal(restored.advance(at('exchange')),null);
});

test('all replica relay stops have protected-property setbacks, dry walking clearance, and directed road access',async t=>{
  const root=new URL('../public/replica/v1/',import.meta.url);
  const manifest=await readFile(new URL('manifest.json',root),'utf8').then(JSON.parse,error=>{
    if(error.code!=='ENOENT')throw error;
    t.skip('stage the pinned replica package to check real collision');
  });
  if(!manifest)return;
  const sites=Object.entries(replicaPlanningSites);
  const expectedWalks={casing:12258,panel:14584,pickup:15776,exchange:14089};
  const approachLanes={casing:25844,panel:29704,pickup:29934,exchange:29260};
  const tiles=manifest.tiles.filter(({bounds:[minX,,minZ,maxX,,maxZ]})=>
    minX<1070&&maxX>425&&minZ< -480&&maxZ> -2035);
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  try {
    const surfaces=new Set(), lanes=new Map(), sidewalks=new Map(), water=[];
    for(const tile of tiles){
      const data=JSON.parse(await readFile(new URL(tile.data,root),'utf8'));
      for(const lane of data.lanes)lanes.set(lane.id,lane);
      for(const sidewalk of data.sidewalks)sidewalks.set(sidewalk.id,sidewalk);
      water.push(...data.water.filter(shape=>shape.interior===undefined));
      const bytes=await readFile(new URL(tile.collision,root));
      for(const [kind,{points,faces}] of decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges)){
        const collider=world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces,
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES|RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES));
        if(kind==='terrain'||kind==='roads')surfaces.add(collider.handle);
      }
    }
    world.step();
    const safe=new ReplicaSafeAreas({manifest,waterAt:(x,z)=>water.map(w=>sampleWater(w,x,z)).find(Boolean)});
    const motion=new WorldMotion(world);
    let prior;
    for(const [id,site] of sites){
      const {x,z}=site,walk=sidewalks.get(expectedWalks[id]);
      assert.equal(walk?.kind,'sidewalk',site.name);
      const dx=walk.b[0]-walk.a[0],dz=walk.b[1]-walk.a[1],length=Math.hypot(dx,dz);
      const offset=((x-walk.a[0])*dx+(z-walk.a[1])*dz)/length;
      assert.ok(offset>=0&&offset<=length&&Math.abs((x-walk.a[0])*dz-(z-walk.a[1])*dx)/length<.08,site.name);
      for(const step of [-1.3,0,1.3]){
        const atX=x+dx*step/length,atZ=z+dz*step/length;
        assert.ok(safe.streetAllowed(atX,atZ),`${site.name} is in water or a protected area`);
        const ray=new RAPIER.Ray({x:atX,y:200,z:atZ},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,500,false,undefined,undefined,undefined,undefined,c=>surfaces.has(c.handle));
        assert.ok(hit,`${site.name} has no ground`);
        assert.ok(motion.canStand(atX,200-hit.timeOfImpact,atZ),`${site.name} is obstructed`);
      }
      const approach=approachLanes[id],lane=lanes.get(approach);
      assert.ok(lane,`Missing approach lane for ${site.name}`);
      const lx=lane.b[0]-lane.a[0],lz=lane.b[1]-lane.a[1],square=lx*lx+lz*lz;
      const progress=Math.max(0,Math.min(1,((x-lane.a[0])*lx+(z-lane.a[1])*lz)/square));
      assert.ok(Math.hypot(x-lane.a[0]-lx*progress,z-lane.a[1]-lz*progress)<12,`${site.name} is too far from its approach`);
      if(prior){
        // Check the archived successor chain. The patrol route finder has a separate
        // look-ahead budget and does not govern how the player drives between stops.
        const seen=new Set([prior]);
        for(const id of seen){
          if(id===approach)break;
          for(const next of lanes.get(id)?.next??[])seen.add(next);
        }
        assert.ok(seen.has(approach),`No directed route to ${site.name}`);
      }
      prior=approach;
    }
  } finally{world.free();}
});
