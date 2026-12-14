import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({
  stdin:{contents:`export * from './src/world/replicaAerial';
    export {bakeLandCover,extent,fieldHedgeTrees,landCoverSize} from './src/world/replicaAerialLandCover';`,
  resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,format:'esm',platform:'node',write:false,
});
const {aerialReach,selectAerialTiles,buildArcadeAirfieldLandscape,bakeLandCover,extent,fieldHedgeTrees,landCoverSize}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

test('the flight horizon reaches nearby archive tiles and remains bounded as altitude rises',()=>{
  assert.ok(aerialReach(0,true)>1792);
  assert.ok(aerialReach(260,true)>aerialReach(100,true));
  assert.equal(aerialReach(420,true),7200);
  assert.equal(aerialReach(420,false),9200);
});

test('the aerial renderer keeps near coverage and prefers the camera heading within a hard tile cap',()=>{
  const point=(id,x,z,distance)=>({tile:{id,bounds:[x-30,0,z-30,x+30,12,z+30]},distance});
  const view={radius:4000,forwardX:0,forwardZ:1,tileLimit:3};
  const candidates=[point('airport-edge',-550,100,500),point('beyond',0,4400,4300),
    point('behind',0,-2150,2000),point('neighborhood',0,2150,2000),point('town',180,2130,2020)];
  assert.deepEqual([...selectAerialTiles(candidates,0,0,view)],['airport-edge','neighborhood','town']);
  assert.deepEqual([...selectAerialTiles(candidates,0,0,{...view,forwardZ:-1})].slice(0,2),['airport-edge','behind']);
});

test('the original XNA landscape has subtle hills and does not cover the gameplay apron',()=>{
  const {children:[{geometry}]}=buildArcadeAirfieldLandscape(0,0,42,{minX:-320,maxX:380,minZ:-300,maxZ:340});
  const positions=geometry.getAttribute('position');
  let elevated=0;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    if(x>=-320&&x<=380&&z>=-300&&z<=340)assert.ok(y<42);
    if(y>45)elevated++;
  }
  assert.ok(elevated>1000&&geometry.index.count<32000);
});

test('the original airfield backdrop meets distant survey bounds without overlaying them',()=>{
  const apron={minX:-230,maxX:230,minZ:-120,maxZ:120};
  const survey=[1850,22,-1860,3050,59,-1360];
  const countryside=buildArcadeAirfieldLandscape(0,0,38,apron,[survey]);
  const [ground,approaches,woods]=countryside.children;
  assert.equal(countryside.children.length,3);
  assert.ok(ground.geometry.boundingSphere.radius>3500);
  assert.ok(approaches.geometry.index.count>600&&woods.geometry.index.count>1500);
  assert.ok(countryside.children.reduce((sum,mesh)=>sum+mesh.geometry.index.count/3,0)<26000);
  const positions=ground.geometry.getAttribute('position');
  let inside=0;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    assert.ok(Number.isFinite(y));
    if(x<survey[0]||x>survey[3]||z<survey[2]||z>survey[5])continue;
    inside++;
    assert.ok(y<survey[1]);
  }
  assert.ok(inside>40);
});

test('the worker map keeps visible crop rows across multiple aerial depths',()=>{
  const size=landCoverSize;
  const atlas=bakeLandCover(0,0,{minX:-230,maxX:230,minZ:-120,maxZ:120},size);
  const pixel=(point,span)=>Math.floor(size*(.5+.5*Math.sign(point)*Math.sqrt(Math.abs(point)/span)));
  for(const [depth,from,to] of [[-250,487,648],[-620,481,618],[-1210,404,596]]){
    const row=pixel(depth,extent.z);
    const samples=[];
    for(let col=pixel(from,extent.x);col<pixel(to,extent.x);col++){
      const i=(row*size+col)*4;
      samples.push((atlas[i]+atlas[i+1]+atlas[i+2])/3);
    }
    assert.ok(Math.max(...samples)-Math.min(...samples)>20,`field contrast at ${depth} m`);
    assert.ok(samples.slice(1).filter((value,i)=>Math.abs(value-samples[i])>8).length>10,
      `multiple distinct planted bands at ${depth} m`);
  }
  const hedges=fieldHedgeTrees();
  assert.ok(hedges.length>=130&&hedges.length<190);
  assert.ok(hedges.every(tree=>Math.abs(tree.x)<extent.x&&Math.abs(tree.z)<extent.z&&tree.scale>3&&tree.scale<7));
});
