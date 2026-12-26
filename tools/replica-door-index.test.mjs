import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';

const {outputFiles:[bundle]}=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaDoorIndex.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false,
});
const {ReplicaDoorIndex}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

function scan(doors,x,y,z,reach){
  let best;
  for(const door of doors){
    const [a,h,b]=door.point,[nx,nz]=door.normal;
    if(Math.abs(y-h)>1.2||(x-a)*nx+(z-b)*nz<0)continue;
    const distance=Math.hypot(x-a,z-b);
    if(distance<reach){best=door;reach=distance;}
  }
  return best;
}

test('door cells preserve surveyed floor, facade direction, reach and archive order',()=>{
  const doors=[
    {point:[.4,4,0],normal:[-1,0]},
    {point:[-.4,4,0],normal:[1,0]},
    {point:[0,6,0],normal:[0,1]},
  ];
  const index=new ReplicaDoorIndex(doors);
  assert.equal(index.nearby(0,4,0,2),doors[0],'an equal-distance door in the first archive slot wins');
  assert.equal(index.nearby(0,4,0,.4),undefined,'an anchor exactly at the limit stays outside');
  assert.equal(index.nearby(0,6,0,2),doors[2]);
  assert.equal(index.nearby(.5,4,0,2),doors[1],'the earlier anchor is behind its facade');
  assert.equal(index.nearby(1e30,4,0,2),undefined,'coordinates outside the city terminate');
  assert.equal(index.nearby(0,4,0,14),doors[0],'wide diagnostic queries use the same ordering');
});

test('indexed door prompts match a full scan across surveyed approaches and cell seams',async()=>{
  for(const tile of ['0_-1','1_0','1_-2']){
    const source=new URL('../public/replica/v1/navigation/'+tile+'.json',import.meta.url);
    const data=await readFile(source,'utf8').catch(error=>{
      if(error.code!=='ENOENT')throw error;
    });
    if(!data)continue;
    const {doors}=JSON.parse(data);
    const index=new ReplicaDoorIndex(doors);
    for(const {point:[x,y,z],normal:[nx,nz]} of doors){
      for(const side of [-1,1,2.65]){
        const qx=x+side*nx,qz=z+side*nz;
        assert.equal(index.nearby(qx,y,qz,2.65),scan(doors,qx,y,qz,2.65));
      }
    }
  }
});
