import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureTransform } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { bakeArchivedRooftops, loadRoofBake } from './bake-replica-rooftops.mjs';
import { buildArchitectureGeometry, indexBuildingSurvey } from './replica-architecture.mjs';
import { architectureKits, fittedArchitectureKit, kitWallFloors } from './replica-architectural-kits.mjs';
import { readArchiveModel } from './build-replica-architecture.mjs';

const wall=[
  -5,0,0, 5,0,0, 5,6.5,0, -5,6.5,0,
];
const face=[0,1,2,0,2,3];
const archive=new URL('../public/replica/v1/',import.meta.url);
const source=(group,name)=>({
  nodes:[{mesh:0,extras:{group}},{mesh:0,extras:{group:'landmarks'}}],
  meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}],
  materials:[{name,pbrMetallicRoughness:{baseColorFactor:[.57,.43,.31,1]}}],
});
const site={
  id:102,kind:'shop',type:'retail',layer:'buildings',roof:'flat',base:0,top:6.5,eave:6.5,area:90,
  rings:[[[-5,0],[5,0],[5,-9],[-5,-9],[-5,0]]],door:[0,0,0],normal:[0,1],width:1.4,
};

test('individually fitted architecture kits require the original survey key and avoid protected sites',()=>{
  assert.equal(architectureKits.size,114);
  assert.equal(new Set([...architectureKits.values()].map(kit=>kit.key)).size,114);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='Crystal fringe').length,7);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='West ravine').length,7);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='8th Street blocks').length,19);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='Downtown blocks').length,13);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='Downtown extension').length,14);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='8th Street extension').length,5);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='Square approaches').length,20);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='Commercial approaches').length,12);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.region==='West Main').length,6);
  assert.equal([...architectureKits.values()].filter(kit=>kit.authoredBlock&&kit.market).length,4);
  for(const kit of architectureKits.values()){
    const site={id:kit.id,key:kit.key,layer:'buildings'};
    assert.equal(fittedArchitectureKit(site),kit);
    assert.equal(fittedArchitectureKit({...site,key:'unrelated'}),undefined);
    assert.equal(fittedArchitectureKit({...site,protected:true}),undefined);
    assert.equal(fittedArchitectureKit({...site,layer:'landmarks'}),undefined);
  }
  const first=kitWallFloors(41.1,57.2,40.9,3.42);
  const second=kitWallFloors(42.5,55.2,40.9,3.42);
  assert.deepEqual(first.slice(0,second.length),second,'step changes preserve shared floor datums');
  assert.deepEqual(kitWallFloors(44.9,52.01,44.9,3.46,3.78),[
    {level:0,y:44.9,cap:48.68},
    {level:1,y:48.68,cap:52.14},
  ]);
});

test('the 8th Street rebuild retires the original frontage and layers stock behind recessed coated glass',()=>{
  const id=5581,{key}=architectureKits.get(id);
  const z=21.04;
  const positions=[1389,43.22,z,1424,43.22,z,1424,47.69,z,1389,47.69,z];
  const faces=[0,2,1,0,3,2];
  const target={...site,id,key,area:620,base:43.22,top:47.69,eave:47.69,
    rings:[[[1389,z],[1424,z],[1424,39],[1389,39],[1389,z]]],door:[1406.42,44.34,z],normal:[0,-1],width:1.75};
  const {batch,sourceNodes,sourceCuts}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?faces:positions,indexBuildingSurvey([target]),false);
  assert.deepEqual(sourceNodes,[0]);
  assert.deepEqual(sourceCuts,{},'the old street frontage is fully retired');
  assert.equal(batch.sourceFaces,2);
  assert.ok(batch.kitWallSites.has(id));
  assert.ok(batch.glazed>=6);
  const [cell]=batch.cells.values();
  const glass=cell.surfaces.get('display-glass');
  for(let i=0;i<glass.position.length;i+=3){
    const x=glass.position[i]+cell.origin[0], depth=glass.position[i+2]+cell.origin[2]-z;
    assert.ok(depth>.11&&depth<.15,'clear glass sits behind the survey plane');
    assert.ok(Math.abs(x-target.door[0])>target.width*.5,'tenant stock does not overlap the mapped entrance');
  }
  const backing=cell.surfaces.get('flat').position;
  assert.ok(backing.some((v,i)=>i%3===2&&v+cell.origin[2]>z+.30),'solid reveal, shelves and back surface provide interior depth');
  const far=buildArchitectureGeometry(source('skyline','Roof and wall tones'),
    i=>i?faces:positions,indexBuildingSurvey([target]),true).batch;
  assert.ok(far.kitWallSites.has(id));
  assert.ok(far.faces<batch.faces*.5,'the far LOD keeps window rhythm with fewer surfaces');
});

test('commons shades project from the west storefronts in the detailed bake only',()=>{
  const id=5581,{key}=architectureKits.get(id);
  const x=1388.75,low=43.22,top=47.69,z0=20.58,z1=38.01;
  const positions=[x,low,z0,x,low,z1,x,top,z1,x,top,z0];
  const target={...site,id,key,area:620,base:low,top,eave:top,
    rings:[[[x,z0],[1424,z0],[1424,z1],[x,z1],[x,z0]]],door:[1406.42,44.34,z0],normal:[0,-1],width:1.75};
  const bake=(far,building)=>buildArchitectureGeometry(
    far?source('skyline','Roof and wall tones'):source('buildings','Facade and footing'),
    i=>i?face:positions,indexBuildingSurvey([building]),far).batch;
  const outward=batch=>[...batch.cells.values()].flatMap(({origin,surfaces})=>{
    const points=surfaces.get('flat')?.position??[];
    const outer=[];
    for(let i=0;i<points.length;i+=3){
      const projection=x-points[i]-origin[0];
      if(projection>.15)outer.push([projection,points[i+1]+origin[1],points[i+2]+origin[2]]);
    }
    return outer;
  });
  const near=bake(false,target);
  assert.ok(near.kitWallSites.has(id));
  const shades=outward(near);
  assert.equal(new Set(shades.map(([d])=>Math.round(d*100))).size,4,'the four bays have distinct projections');
  assert.ok(shades.every(([d,y])=>d<=.9501&&y>=44.34+2.55-.001&&y<top-.16));
  assert.deepEqual(outward(bake(true,target)),[]);

  const doorway={...target,door:[x,44.34,(z0+z1)*.5],normal:[-1,0]};
  const besideDoor=outward(bake(false,doorway));
  assert.ok(besideDoor.length>0);
  assert.ok(besideDoor.every(([, , z])=>Math.abs(z-doorway.door[2])>doorway.width*.5));
});

test('the surveyed block retains its Main Street shop charts and bakes the west wall around its door',()=>{
  const id=2561,{key}=architectureKits.get(id);
  const east=[552.72,44.5,-905, 552.72,44.5,-917, 552.72,55,-917, 552.72,55,-905];
  const west=[503,44.5,-917, 503,44.5,-905, 503,55,-905, 503,55,-917];
  const positions=[...east,...west],faces=[...face,...face.map(i=>i+4)];
  const target={...site,id,key,area:600,base:44.5,top:55,eave:55,
    door:[503,44.6,-911],normal:[-1,0],rings:[[[552.72,-905],[552.72,-917],[503,-917],[503,-905],[552.72,-905]]]};
  const {batch,sourceNodes,sourceCuts}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?faces:positions,indexBuildingSurvey([target]),false);
  assert.deepEqual(sourceNodes,[0]);
  assert.deepEqual(sourceCuts,{0:[0,1]},'the original shop quad supplies the display and awning readers');
  assert.deepEqual([...batch.kitWallSites],[id]);
  const glass=[];
  for(const {origin,surfaces} of batch.cells.values()) {
    const position=surfaces.get('glass')?.position??[];
    for(let i=0;i<position.length;i+=3)glass.push(position.slice(i,i+3).map((value,axis)=>value+origin[axis]));
  }
  assert.ok(batch.glazed>=6&&batch.downtownFaces>150);
  assert.ok(glass.every(([x,y,z])=>x>503.27&&x<503.32&&y>=44.5&&y<=55&&z>=-917&&z<=-905));
  assert.ok(glass.every(([,y,z])=>y>47.28||Math.abs(z+911)>1.1));
});

test('the Square arcade replaces its surveyed wall with arched display bays and keeps a compact far silhouette',()=>{
  const id=2966,{key}=architectureKits.get(id);
  const z=-1003.2;
  const positions=[581,44.39,z, 589,44.39,z, 589,53.4,z, 581,53.4,z];
  const target={...site,id,key,area:2218,base:44.39,top:53.4,eave:53.4,
    rings:[[[581,z],[589,z],[589,z-12],[581,z-12],[581,z]]],door:[585,44.6,z-12],normal:[0,-1]};
  const near=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?face:positions,indexBuildingSurvey([target]),false);
  assert.deepEqual(near.sourceNodes,[0]);
  assert.deepEqual(near.sourceCuts,{},'only the verified archive elevation is replaced');
  const [cell]=near.batch.cells.values();
  const panes=cell.surfaces.get('display-glass');
  assert.equal(panes.position.length,24,'an arched storefront pane uses the modeled shoulders');
  assert.ok(panes.position.every((value,index)=>index%3!==2||Math.abs(value+cell.origin[2]-z+.14)<.0001));
  assert.ok(cell.surfaces.get('flat').position.some((value,index)=>index%3===2&&value+cell.origin[2]<z-.37),
    'the model includes depth behind the coated glass');
  for(const surface of cell.surfaces.values()){
    assert.ok(surface.position.every((value,index)=>index%3!==2||value+cell.origin[2]<=z+.0001));
  }
  const far=buildArchitectureGeometry(source('skyline','Roof and wall tones'),
    i=>i?face:positions,indexBuildingSurvey([target]),true).batch;
  const [farCell]=far.cells.values();
  assert.ok(farCell.surfaces.has('far-glass')&&!farCell.surfaces.has('display-glass'));
  assert.equal(farCell.surfaces.get('far-glass').position.slice(0,24).length,24);
  assert.ok(far.faces<near.batch.faces*.62);
});

test('the Museum side street keeps the same bays in both LODs and distinguishes its near upper sashes',()=>{
  const id=2561,{key}=architectureKits.get(id);
  const z=-917,base=44.08,top=55.38;
  const positions=[520,base,z, 528,base,z, 528,top,z, 520,top,z];
  const faces=[0,2,1,0,3,2];
  const target={...site,id,key,area:600,base,top,eave:top,
    rings:[[[520,z],[528,z],[528,-905],[520,-905],[520,z]]],door:[520,base,-912],normal:[-1,0]};
  const bake=far=>buildArchitectureGeometry(
    source(far?'skyline':'buildings',far?'Roof and wall tones':'Facade and footing'),
    i=>i?faces:positions,indexBuildingSurvey([target]),far).batch;
  const near=bake(false),far=bake(true);
  assert.deepEqual([...near.kitWallSites],[id]);
  assert.equal(near.glazed,6);
  assert.equal(far.glazed,near.glazed);
  const [cell]=near.cells.values();
  const glass=cell.surfaces.get('glass');
  const tints=new Set();
  for(let i=0;i<glass.color.length;i+=3)tints.add(glass.color.slice(i,i+3).join(','));
  assert.ok(tints.size>=3,'office panes retain distinct shade groups');
  for (const surface of cell.surfaces.values()) {
    assert.ok(surface.position.every((value,index)=>index%3!==2||value+cell.origin[2]>=z-.0001));
  }
  const frame=cell.surfaces.get('flat').position;
  assert.ok(frame.some((value,index)=>index%3===2&&Math.abs(value+cell.origin[2]-z-.137)<.0001));
  assert.ok(glass.position.every((value,index)=>index%3!==2||Math.abs(value+cell.origin[2]-z-.24)<.0001));
});

test('the corridor omits ground fittings at a mapped entrance before crafting the upper panes',()=>{
  const id=2551,{key}=architectureKits.get(id),x=553.3;
  const positions=[x,45.08,-1017,x,45.08,-1022,x,55,-1022,x,55,-1017];
  const target={...site,id,key,area:545,base:45.08,top:55,eave:55,
    rings:[[[x,-1017],[x,-1022],[x-9,-1022],[x-9,-1017],[x,-1017]]],
    door:[x,45.84,-1020],normal:[1,0],width:1.75};
  const {batch}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?face:positions,indexBuildingSurvey([target]),false);
  assert.ok(batch.kitWallSites.has(id));
  const [cell]=batch.cells.values();
  assert.ok(!cell.surfaces.has('display-glass'));
  assert.ok(cell.surfaces.has('glass'));
  const vertical=cell.surfaces.get('glass').position.filter((_,i)=>i%3===1);
  assert.ok(vertical.every(y=>y+cell.origin[1]>target.door[1]+2.63));
});

test('Crystal fringe arcades emit shoulder-cut glazing behind the exact source plane',()=>{
  const positions=[-5,40.9,0, 5,40.9,0, 5,54.6,0, -5,54.6,0];
  const northFacing=[0,2,1,0,3,2];
  const target={...site,id:6209,key:'w1287526111',kind:'generic',type:'yes',area:4229.002,
    base:40.9,eave:48.03,top:60.6,door:[0,42.2,0],normal:[0,-1],
    rings:[[[-5,0],[5,0],[5,9],[-5,9],[-5,0]]]};
  const {batch,sourceNodes}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?northFacing:positions,indexBuildingSurvey([target]),false);
  assert.deepEqual(sourceNodes,[0]);
  assert.ok(batch.kitSites.has(target.id)&&batch.kitFaces>42);
  const glass=[];
  for(const {origin,surfaces} of batch.cells.values()){
    const position=surfaces.get('glass')?.position??[];
    for(let i=0;i<position.length;i+=3)glass.push(position.slice(i,i+3).map((value,axis)=>value+origin[axis]));
    for(const surface of surfaces.values())for(let i=0;i<surface.position.length;i+=3){
      const [x,y,z]=surface.position.slice(i,i+3).map((value,axis)=>value+origin[axis]);
      assert.ok(x>=-5&&x<=5&&y>=40.9&&y<=54.6&&z>=-.00001&&z<=.22);
    }
  }
  assert.ok(glass.length>45&&glass.length%6===0,'each pane has two actual shoulder cuts');
  assert.ok(glass.every(([x,y,z])=>z>.19&&(Math.abs(x)>.99||y>44.88)),'the recessed glass clears the surveyed entry');
});

test('the curved Crystal fringe frontage cannot consume the neighboring garage geometry allowance',()=>{
  const positions=[],indices=[];
  const addNorthWall=(x,w,z)=>{
    const at=positions.length/3;
    positions.push(x,40.9,z, x+w,40.9,z, x+w,66.9,z, x,66.9,z);
    indices.push(...[0,2,1,0,3,2].map(i=>i+at));
  };
  for(let i=0;i<6;i++)addNorthWall(1287,82,-1710+i*8);
  addNorthWall(1487,94,-1794);
  const curve={...site,id:6209,key:'w1287526111',kind:'generic',base:40.9,door:[0,0,0]};
  const garage={...site,id:6214,key:'w1287526121',kind:'garage',base:40.07,door:[0,0,0]};
  const {batch}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?indices:positions,center=>center.x<1400?curve:garage,false);
  assert.ok(batch.primaryFaces.get(curve.id)>=4650);
  assert.ok(batch.primaryFaces.get(garage.id)>700);
  assert.deepEqual([...batch.kitWallSites],[curve.id,garage.id]);
});

test('near replacement uses real window jamb depth entirely inside the original wall and leaves the surveyed door clear',()=>{
  const {batch,sourceNodes}=buildArchitectureGeometry(
    source('buildings','Facade and footing'),i=>i?face:wall,indexBuildingSurvey([site]),false);
  assert.deepEqual(sourceNodes,[0],'the authored landmark is ineligible even with identical geometry');
  assert.equal(batch.sourceFaces,2);
  assert.ok(batch.glazed>=3);
  const points=[],glazing=[];
  for(const {origin,surfaces} of batch.cells.values())for(const [style,{position}] of surfaces) {
    for(let i=0;i<position.length;i+=3){
      const item=position.slice(i,i+3).map((value,axis)=>value+origin[axis]);
      points.push(item);
      if(style==='glass')glazing.push(item);
    }
  }
  assert.ok(glazing.every(([x,y,z])=>z<-.12&&(Math.abs(x)>=.95||y>2.68)));
  assert.ok(points.every(([x,y,z])=>x>=-5&&x<=5&&y>=0&&y<=6.5&&z<=.0001&&z>=-.20));
  assert.ok(points.some(([x,y,z])=>x===-5&&y===0&&z===0));
  assert.ok(points.some(([x,y,z])=>x===5&&y===6.5&&z===0));
});

test('protected survey faces and far envelopes retain exact extents across class replacement',()=>{
  const protectedSite={...site,kind:'school'};
  const result=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?face:wall,indexBuildingSurvey([protectedSite]),false);
  assert.equal(result.batch.retainedFaces,2);
  assert.equal(result.batch.faces,0);
  assert.deepEqual(result.sourceNodes,[]);
  assert.equal(result.batch.glazed,0);
  const far=buildArchitectureGeometry(source('skyline','Roof and wall tones'),
    i=>i?face:wall,indexBuildingSurvey([site]),true);
  assert.deepEqual(far.sourceNodes,[0]);
  assert.ok(far.batch.glazed>=1);
  for(const {origin,surfaces} of far.batch.cells.values())for(const data of surfaces.values()) {
    assert.ok(data.position.filter((_,i)=>i%3===2).every(z=>z+origin[2]===0),'far walls use no recess geometry or projection');
  }
});

test('a mixed source keeps the authored Main Street triangles and bakes the rest of that node',()=>{
  const downtown=wall.map((value,index)=>index%3===0?value+550:index%3===2?value-909:value+45);
  const ordinary=wall.map((value,index)=>index%3===0?value+1600:index%3===1?value+45:value);
  const positions=[...downtown,...ordinary];
  const triangles=[...face,...face.map(index=>index+4)];
  const {batch,sourceNodes,sourceCuts}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?triangles:positions,indexBuildingSurvey([]),false);
  assert.deepEqual(sourceNodes,[0]);
  assert.deepEqual(sourceCuts,{0:[0,1]});
  assert.ok(batch.glazed>0);
  assert.ok([...batch.cells.values()].every(({origin})=>origin[0]>1500));
});

test('survey-keyed decks use recessed bays and keep the measured opening and far plan',()=>{
  const kit=architectureKits.get(2544);
  const deck={...site,id:kit.id,key:kit.key,kind:'garage',type:'parking'};
  const bake=(lod,record=deck)=>buildArchitectureGeometry(
    lod?source('skyline','Roof and wall tones'):source('buildings','Facade and footing'),
    i=>i?face:wall,indexBuildingSurvey([record]),lod).batch;
  const near=bake(false),far=bake(true);
  assert.deepEqual([...near.kitWallSites],[kit.id]);
  assert.deepEqual([...far.kitWallSites],[kit.id]);
  assert.equal(near.glazed+far.glazed,0,'parking deck bays do not use office glazing');
  const points=batch=>[...batch.cells.values()].flatMap(({origin,surfaces})=>
    [...surfaces.values()].flatMap(({position})=>position.reduce((result,x,i)=>{
      if(i%3===0)result.push([x+origin[0],position[i+1]+origin[1],position[i+2]+origin[2]]);
      return result;
    },[])));
  const inset=points(near).filter(([,,z])=>z<-.1);
  assert.ok(inset.length>8&&inset.every(([x,y,z])=>
    x>=-5&&x<=5&&y>=0&&y<=6.5&&z>=-kit.inset&&(Math.abs(x)>.98||y>2.68)));
  assert.ok(points(far).every(([,,z])=>z>=-.028&&z<=0),'far retains cap trim without deep bays');
  const hotel=architectureKits.get(2803);
  const civicHotel={...site,id:hotel.id,key:hotel.key,kind:hotel.kind,type:hotel.type};
  assert.ok(bake(false,civicHotel).kitWallSites.has(hotel.id));
  assert.equal(bake(false,{...civicHotel,type:'public'}).kitWallSites.size,0);
  assert.equal(bake(false,{...civicHotel,key:'unrelated'}).kitWallSites.size,0);
});

test('the keyed hotel fits recessed glass on the final elevation charts',()=>{
  const hotel=architectureKits.get(2803);
  const record={...site,id:hotel.id,key:hotel.key,kind:hotel.kind,type:hotel.type,door:[252,0,0]};
  const coordinates=[],indices=[];
  for(let chart=0;chart<31;chart++) {
    const x=chart*8,start=coordinates.length/3;
    coordinates.push(x,0,0,x+8,0,0,x+8,23,0,x,23,0);
    indices.push(...face.map(index=>index+start));
  }
  const {batch}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?indices:coordinates,()=>record,false);
  const windows=[...batch.cells.values()].flatMap(({origin,surfaces})=>{
    const glass=surfaces.get('glass')?.position??[];
    return glass.filter((_,i)=>i%3===0&&glass[i+2]+origin[2]<-.20).map(x=>x+origin[0]);
  });
  const firstRecess=windows.some(x=>x<8),finalRecess=windows.some(x=>x>241);
  assert.ok(firstRecess&&finalRecess,'earlier charts cannot leave the last elevation with a painted wall');
});

test('a Square approach volume has stepped glass rhythm and a distinct street-level material in both LODs',()=>{
  const {id,key,inset}=architectureKits.get(2543);
  const positions=[-12,0,0, 12,0,0, 12,14.6,0, -12,14.6,0];
  const target={...site,id,key,kind:'generic',type:'yes',roof:'gable',area:432,top:15.5,eave:14.6,
    door:[0,0,0],normal:[0,1],rings:[[[-12,0],[12,0],[12,-18],[-12,-18],[-12,0]]]};
  for(const far of [false,true]){
    const batch=buildArchitectureGeometry(
      far?source('skyline','Roof and wall tones'):source('buildings','Facade and footing'),
      i=>i?face:positions,indexBuildingSurvey([target]),far).batch;
    assert.deepEqual([...batch.kitWallSites],[id]);
    const vertices=style=>[...batch.cells.values()].flatMap(({origin,surfaces})=>{
      const data=surfaces.get(style)?.position??[],points=[];
      for(let i=0;i<data.length;i+=3)points.push(data.slice(i,i+3).map((value,axis)=>value+origin[axis]));
      return points;
    });
    const glass=vertices(far?'far-glass':'glass'),masonry=vertices('brick');
    assert.ok(glass.length>=32&&masonry.length>20);
    assert.ok(!masonry.some(([,y])=>y<=.42),'stone closes the base below the upper brick courses');
    assert.ok(glass.every(([x,y,z])=>x>=-12&&x<=12&&y>=0&&y<=14.6&&z>=-inset-.00001&&z<=.00001));
    assert.ok(!glass.some(([x,y])=>Math.abs(x)<.98&&y<2.68),'door volume is clear');
    assert.ok(Math.abs(Math.min(...glass.map(([, ,z])=>z))+(far?0:inset))<.0001);
    const lower=[...new Set(glass.filter(([,y])=>y<3.78).map(([x])=>x.toFixed(2)))];
    const upper=[...new Set(glass.filter(([,y])=>y>4&&y<7).map(([x])=>x.toFixed(2)))];
    assert.ok(lower.length>2&&upper.length>2);
    assert.notDeepEqual(lower,upper,'the entrance floor and upper bays have distinct opening rhythm');
  }
});

test('an irregular surveyed triangle retains a textured aperture instead of a solid brick face',()=>{
  const geometry=[0,0,0, 9,0,0, 3,8,0];
  const {batch,sourceNodes}=buildArchitectureGeometry(source('buildings','Facade and footing'),
    i=>i?[0,1,2]:geometry,indexBuildingSurvey([]),false);
  const [{surfaces}]=batch.cells.values();
  assert.deepEqual(sourceNodes,[0]);
  const fallback=surfaces.get('window-wall');
  assert.equal(fallback.index.length,3);
  assert.ok(fallback.uv.some(value=>value>1),'the aperture rhythm follows the wall in metres');
});

test('roof daylight wells fit the original footprint and collision height and leave house roofs whole',()=>{
  const roof=[0,9,0, 0,9,20, 30,9,20, 30,9,0];
  const parcel={...site,area:600,top:9,eave:9,rings:[[[0,0],[0,20],[30,20],[30,0],[0,0]]]};
  const accessor=i=>i?face:roof,model=source('buildings','Roof seam sheet 1');
  const {batch}=buildArchitectureGeometry(model,accessor,indexBuildingSurvey([parcel]),false);
  assert.equal(batch.roofWells.size,1);
  assert.ok(batch.faces>8);
  for(const {origin,surfaces} of batch.cells.values())for(const {position} of surfaces.values()){
    for(let i=0;i<position.length;i+=3){
      const [x,y,z]=position.slice(i,i+3).map((value,axis)=>value+origin[axis]);
      assert.ok(x>=0&&x<=30&&z>=0&&z<=20&&y<=9&&y>=8.7);
    }
  }
  const home=buildArchitectureGeometry(model,accessor,indexBuildingSurvey([{...parcel,kind:'home'}]),false);
  assert.equal(home.batch.roofWells.size,0);
  assert.equal(home.batch.faces,2);
});

test('the corridor daylight monitors form a recessed roof inside the survey volume',()=>{
  const id=5528;
  const {key}=architectureKits.get(id);
  const parcel={...site,id,key,area:600,top:9,eave:9,rings:[[[0,0],[0,20],[30,20],[30,0],[0,0]]]};
  const roof=[0,9,0, 0,9,20, 30,9,20, 30,9,0];
  const model=source('buildings','Roof seam sheet 1');
  const {batch}=buildArchitectureGeometry(model,i=>i?face:roof,indexBuildingSurvey([parcel]),false);
  assert.deepEqual([...batch.kitSites],[id]);
  assert.equal(batch.roofWells.size,1);
  const glass=[...batch.cells.values()].flatMap(({origin,surfaces})=>
    (surfaces.get('glass')?.position??[]).filter((_,i)=>i%3===1).map(y=>y+origin[1]));
  assert.ok(glass.some(y=>y<8.8)&&glass.some(y=>y>8.93),'the monitor slopes between its sill and crown');
  for(const {origin,surfaces} of batch.cells.values())for(const {position} of surfaces.values()){
    for(let i=0;i<position.length;i+=3){
      const [x,y,z]=position.slice(i,i+3).map((value,axis)=>value+origin[axis]);
      assert.ok(x>=0&&x<=30&&z>=0&&z<=20&&y<=9&&y>=8.4);
    }
  }
});

test('downtown service bands and pitched truss lights keep the original roof boundary and height',()=>{
  const roof=[0,9,0, 0,9,20, 30,9,20, 30,9,0];
  for(const id of [2541,2566])for(const far of [false,true]){
    const {key}=architectureKits.get(id);
    const siteFit={...site,id,key,area:600,top:9,eave:9,rings:[[[0,0],[0,20],[30,20],[30,0],[0,0]]]};
    const batch=buildArchitectureGeometry(
      far?source('skyline','Roof and wall tones'):source('buildings','Roof seam sheet 1'),
      i=>i?face:roof,indexBuildingSurvey([siteFit]),far).batch;
    assert.ok(batch.roofWells.has(id)&&batch.faces>20);
    const glass=[];
    for(const {origin,surfaces} of batch.cells.values())for(const [style,{position}] of surfaces){
      for(let i=0;i<position.length;i+=3){
        const [x,y,z]=position.slice(i,i+3).map((value,axis)=>value+origin[axis]);
        assert.ok(x>=0&&x<=30&&z>=0&&z<=20&&y<=9&&y>=8.4);
        if(style.endsWith('glass'))glass.push(y);
      }
    }
    if(id===2541)assert.equal(glass.length,0,'equipment court is opaque');
    if(id===2566)assert.ok(glass.some(y=>y>8.92)&&glass.some(y=>y<8.57),'daylight side slopes under the ridge');
  }
});

test('the shared surveyed membrane recipe bakes shaded rooftop fixtures and skips mapped homes',async()=>{
  const position=new Float32Array([0,9,0, 0,9,20, 30,9,20, 30,9,0]),index=Uint16Array.from(face);
  const model=source('buildings','Roof seam sheet 1'),accessor=id=>id===0?position:index;
  const roofTools=await loadRoofBake();
  const report=buildArchitectureGeometry(model,accessor,indexBuildingSurvey([]),false);
  const bare=report.batch.faces;
  const {fixtures}=bakeArchivedRooftops(report,model,accessor,[],roofTools);
  assert.ok(fixtures>70&&fixtures<9865,'the original cap and mechanical plant are conserved');
  assert.ok(report.batch.faces>bare+70);
  const parts=[...report.batch.cells.values()].map(({surfaces})=>surfaces.get('roof-plant')).filter(Boolean);
  assert.ok(parts.some(part=>new Set(part.color).size>10&&part.normal.some(axis=>axis<-.9)));
  const home=buildArchitectureGeometry(model,accessor,indexBuildingSurvey([]),false);
  const protectedResult=bakeArchivedRooftops(home,model,accessor,[{kind:'home',point:[15,0,0]}],roofTools);
  assert.equal(protectedResult.fixtures,0,'the original home exclusion still protects the playable roof');
});

test('baked gallery roofs ship their fitted equipment, original hashes and distinct roof material',async()=>{
  const scratch=process.env.BTA_REPLICA_ARCHITECTURE_OUTPUT;
  const directory=scratch?pathToFileURL(resolve(scratch)+'/'):new URL('architecture/',archive);
  const index=JSON.parse(await readFile(new URL('index.json',directory),'utf8'));
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization,KHRTextureTransform])
    .registerDependencies({'meshopt.decoder':MeshoptDecoder});
  for(const tile of ['0_-1','1_0']){
    const receipt=index.tiles[tile].near;
    const bytes=await readFile(new URL(tile+'.glb',directory));
    assert.equal(bytes.length,receipt.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.sha256);
    const doc=await io.readBinary(bytes);
    const fixtures=doc.getRoot().listMeshes().flatMap(mesh=>mesh.listPrimitives())
      .filter(primitive=>primitive.getMaterial().getName()==='Surveyed roof coping, service rooms and solar racks');
    assert.ok(fixtures.length>0&&fixtures.length<=9);
    assert.ok(fixtures.every(part=>part.getAttribute('NORMAL')&&part.getAttribute('COLOR_0')&&
      part.getMaterial().getRoughnessFactor()>.6));
    const faces=fixtures.reduce((count,part)=>count+part.getIndices().getCount()/3,0);
    assert.ok(faces>=5000&&faces<20000,`plausible and bounded gallery tile equipment: ${faces}`);
  }
});

test('shipped Square, Crystal, 8th Street and neighborhood GLBs authenticate and decode both architecture LODs',async()=>{
  const index=JSON.parse(await readFile(new URL('architecture/index.json',archive),'utf8'));
  assert.equal(index.version,1);
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization,KHRTextureTransform])
    .registerDependencies({'meshopt.decoder':MeshoptDecoder});
  for(const tile of ['0_-1','0_-2','1_0','-1_-1'])for(const lod of ['near','far']) {
    const entry=index.tiles[tile][lod],name=tile+(lod==='far'?'.far':'')+'.glb';
    const bytes=await readFile(new URL('architecture/'+name,archive));
    assert.equal(bytes.length,entry.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
    const doc=await io.readBinary(bytes);
    const [scene]=doc.getRoot().listScenes();
    const {architectureVersion,sourceNodes}=scene.getExtras();
    assert.equal(architectureVersion,1);
    assert.ok(sourceNodes.length>=1&&sourceNodes.length===new Set(sourceNodes).size);
    assert.ok(scene.listChildren().every(node=>node.getExtras().group==='replica_architecture'));
    const meshes=doc.getRoot().listMeshes();
    const primitives=meshes.flatMap(mesh=>mesh.listPrimitives());
    assert.ok(primitives.length>2&&meshes.length<=14);
    assert.ok(primitives.every(primitive=>primitive.getAttribute('NORMAL')&&primitive.getAttribute('COLOR_0')));
    const materials=doc.getRoot().listMaterials();
    assert.ok(materials.some(material=>/glaz|glass/i.test(material.getName())));
    if(lod==='near') {
      assert.ok(materials.some(material=>material.getNormalTexture()&&material.getBaseColorTexture()));
      assert.ok(primitives.some(primitive=>primitive.getAttribute('TEXCOORD_0')?.getNormalized()));
    }
    if(tile==='1_0'){
      const panes=primitives.filter(primitive=>primitive.getMaterial().getName()==='Clear coated market display glass');
      assert.equal(panes.length,lod==='near'?1:0,'market glass shares one near-only blended batch');
      if(lod==='near'){
        assert.equal(panes[0].getMaterial().getAlphaMode(),'BLEND');
        assert.ok(panes[0].getIndices().getCount()>=90,'display glazing covers the surveyed shop row');
      }
    }
    if(tile==='0_-1'&&lod==='near') {
      const cuts=scene.getExtras().sourceCuts,anchor=[4038,4044,4050,4056,4062,4068];
      const {document,accessor}=readArchiveModel(await readFile(new URL('tiles/0_-1.glb',archive)));
      const source=document.nodes.findIndex(node=>{
        if(node.name!=='Buildings 111'||node.mesh===undefined)return false;
        const [child]=document.meshes[node.mesh].primitives;
        const index=accessor(child.indices),position=accessor(child.attributes.POSITION);
        return Math.abs(position[index[4038]*3]-572.63)<.02;
      });
      assert.ok(source>=0,'the cream Square backdrop is present in the pinned archive');
      const cut=new Set(cuts?.[source]);
      assert.ok(sourceNodes.includes(source)&&anchor.every(at=>!cut.has(at/3)&&!cut.has(at/3+1)),
        'all six complete original charts retire for the baked arcade');
      const sourcePrimitive=document.meshes[document.nodes[source].mesh].primitives[0];
      const surveyPosition=accessor(sourcePrimitive.attributes.POSITION);
      const surveyIndices=accessor(sourcePrimitive.indices);
      const from=surveyIndices[anchor[0]]*3,to=surveyIndices[anchor.at(-1)]*3;
      const slope=(surveyPosition[to+2]-surveyPosition[from+2])/(surveyPosition[to]-surveyPosition[from]);
      const panes=doc.getRoot().listNodes().flatMap(node=>{
        const part=node.getMesh()?.listPrimitives().find(primitive=>primitive.getMaterial().getName()==='Clear coated market display glass');
        if(!part)return [];
        const positions=part.getAttribute('POSITION'),matrix=node.getWorldMatrix();
        return Array.from({length:positions.getCount()},(_,i)=>{
          const [x,y,z]=positions.getElement(i,[]);
          return [matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12],matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14]];
        }).filter(([x,z])=>x>572&&x<619&&z>-1004&&z<-1002);
      });
      assert.equal(panes.length,48,'the six replacement panes each keep all eight arched vertices');
      assert.ok(panes.every(([x,z])=>{
        const inset=surveyPosition[from+2]+slope*(x-surveyPosition[from])-z;
        return inset>.115&&inset<.165;
      }),'the shipped arches follow the surveyed wall, recessed by 14 cm');
      assert.ok(Object.values(cuts).some(indices=>indices.length>100),'downtown authored frontage charts remain live');
      for(const indices of Object.values(cuts))assert.ok(indices.every((value,i)=>value%2===i%2),
        'preserving source pairs lets the existing trim reader recover all its wall charts');
    }
  }
});
