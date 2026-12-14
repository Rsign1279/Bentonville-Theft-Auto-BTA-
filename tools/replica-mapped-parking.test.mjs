import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaMappedParking.ts',import.meta.url))],
  bundle:true,write:false,platform:'node',format:'esm',
  plugins:[{name:'share-three',setup(builder){
    builder.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {ReplicaMappedParking}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
const ground=(x,z)=>x>810&&x<1030&&z>90&&z<180?33+z*.01:undefined;
const site=(roads=[])=>new Map([['1_0',{lod:'near',data:{roads}}]]);

test('batches terrain-conforming paving and original stalls from the OSM 8th Street area',()=>{
  const parking=new ReplicaMappedParking(ground,()=>true,()=>false);
  parking.update(916,134,site(),1,false);
  assert.equal(parking.root.visible,false);
  assert.equal(parking.root.children[0].visible,false);
  parking.update(916,134,site(),1,true);
  const mesh=parking.root.children[0],position=mesh.geometry.getAttribute('position');
  const normal=mesh.geometry.getAttribute('normal'), color=mesh.geometry.getAttribute('color');
  assert.ok(mesh.visible&&position.count>250);
  assert.equal(parking.root.children.length,1);
  assert.ok(position.count<=(2600+211)*3,'capped geometry across all resident lots');
  let markings=0;
  for(let i=0;i<position.count;i++){
    const z=position.getZ(i),lift=position.getY(i)-33-z*.01;
    assert.ok(lift>.044&&lift<.065);
    assert.ok(normal.getY(i)>.99);
    if(color.getX(i)>.4)markings++;
  }
  assert.ok(markings>0);
  parking.dispose();
});

test('excludes mapped road, water, obstruction and unloaded terrain when tile version changes',()=>{
  let available=true;
  const parking=new ReplicaMappedParking((x,z)=>available?ground(x,z):undefined,
    (x)=>x<970||x>979,(_x,z)=>z>147&&z<158);
  const road={id:1,a:[910,96],b:[910,175],width:8};
  parking.update(916,134,site([road]),1,true);
  const mesh=parking.root.children[0],position=mesh.geometry.getAttribute('position');
  assert.ok(mesh.visible);
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    assert.ok(Math.abs(x-910)>=4.54);
    assert.ok(x<970||x>979);
    assert.ok(z<=147||z>=158);
  }
  available=false;
  parking.update(916,134,site(),2,true);
  assert.equal(mesh.visible,false);
  parking.dispose();
});
