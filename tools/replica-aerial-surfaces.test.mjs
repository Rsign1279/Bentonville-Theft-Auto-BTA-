import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

const { outputFiles:[bundle] }=await build({
  stdin:{contents:`export * from './src/world/replicaAerialSurfaces';
    export * from './src/world/replicaGroundAreasData';
    export * from './src/world/replicaParkingAislesData';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  platform:'node',format:'esm',bundle:true,write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const { aerialParkingEnvelopes, atlasSurfaceMask, aerialBuildingContact, mappedParkingAisles, mappedGroundAreas }
  =await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

test('a closed aisle network provides directional paving inside mapped Market ways',()=>{
  const market=mappedParkingAisles.filter(([id])=>id===896842911||id===896842912).map(([,line])=>line);
  assert.equal(market.length,2);
  const hulls=aerialParkingEnvelopes(market);
  assert.equal(hulls.length,1);
  const polygon=hulls[0];
  assert.ok(polygon.some(([x])=>x>1440)&&polygon.some(([x])=>x<1400));
  const documented=new Set(market.flat().map(point=>point.join(',')));
  assert.ok(polygon.every(point=>documented.has(point.join(','))));
  assert.deepEqual(aerialParkingEnvelopes([[[0,0],[20,0]],[[50,0],[90,0]]]),[]);
  assert.deepEqual(aerialParkingEnvelopes([[[0,0],[210,0],[210,80],[0,80]]]),[]);
});

test('ground masks retain documented parks and parking without treating decks as paved ground',()=>{
  assert.equal(mappedGroundAreas.find(([id])=>id===254750489)?.[1],'garden');
  assert.equal(mappedGroundAreas.find(([id])=>id===1335273984)?.[1],'parking');
  assert.equal(mappedGroundAreas.some(([id])=>id===967680647||id===582392670),false);
  assert.ok(mappedGroundAreas.every(([, , ring])=>ring.length>=3&&ring.every(([x,z])=>Number.isFinite(x+z))));
});

test('the local terrain mask draws archived road and pedestrian widths in world space',()=>{
  const calls=[];
  const prior={document:globalThis.document,Path2D:globalThis.Path2D};
  const layer={setTransform(){},beginPath(){},moveTo(){},lineTo(){},setLineDash(){},stroke(){
    calls.push([this.strokeStyle,this.lineWidth]);
  }};
  globalThis.document={createElement:()=>({getContext:()=>layer})};
  try{
    const bounds={minX:20,minZ:20,maxX:350,maxZ:350};
    const road={a:[25,28],b:[103,28],width:9.5},walk={a:[25,34],b:[103,34],width:1.7,kind:'sidewalk'};
    const texture=atlasSurfaceMask(bounds,[],true,{roads:[road],sidewalks:[walk]});
    assert.ok(texture);
    assert.equal(texture.image.width,1024);
    assert.ok(calls.some(([ink,width])=>ink==='#ff0800'&&width===9.75));
    assert.ok(calls.some(([ink,width])=>ink==='#ffc900'&&width===1.7));
    texture.dispose();
  }finally{
    for(const [name,value] of Object.entries(prior)){
      if(value===undefined)delete globalThis[name];else globalThis[name]=value;
    }
  }
});

test('contact approximation projects documented skyline triangles and excludes road meshes',()=>{
  const paths=[];
  const prior={document:globalThis.document,Path2D:globalThis.Path2D};
  globalThis.Path2D=class{
    points=[];
    moveTo(...point){this.points.push(point);}
    lineTo(...point){this.points.push(point);}
    closePath(){}
  };
  globalThis.document={createElement:()=>({getContext:()=>({fill(path){paths.push(path.points);}})})};
  try{
    const root=new Group();
    const geometry=new PlaneGeometry(3,6).rotateX(-Math.PI/2);
    const roof=new Mesh(geometry,new MeshStandardMaterial());
    const road=new Mesh(geometry,new MeshStandardMaterial());
    roof.userData.group='skyline';roof.position.set(3,8,4);
    road.userData.group='paving';road.position.set(14,0,14);
    root.add(roof,road);
    const texture=aerialBuildingContact(root,{minX:0,minZ:0,maxX:20,maxZ:20});
    assert.ok(texture);
    assert.equal(texture.image.width,256);
    assert.equal(paths[0].length,6);
    assert.ok(paths[0].every(([x,z])=>x/12.8>=1.5&&x/12.8<=4.5&&z/12.8>=1&&z/12.8<=7));
    assert.equal(roof.position.y,8);
    texture.dispose();
  }finally{
    for(const [name,value] of Object.entries(prior)){
      if(value===undefined)delete globalThis[name];else globalThis[name]=value;
    }
  }
});
