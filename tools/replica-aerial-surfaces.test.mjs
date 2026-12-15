import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

const { outputFiles:[bundle] }=await build({
  stdin:{contents:`export * from './src/world/replicaAerialSurfaces';
    export * from './src/world/replicaResidentialPaving';
    export * from './src/world/replicaDrivewaysData';
    export * from './src/world/replicaGroundAreasData';
    export * from './src/world/replicaParkingAislesData';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  platform:'node',format:'esm',bundle:true,write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {
  aerialParkingEnvelopes, atlasSurfaceMask, aerialBuildingContact, mappedParkingAisles, mappedGroundAreas,
  mappedServicePaths, aerialResidentialParcels,
}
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

test('the aerial mask paints mapped Crystal Bridges drives and high-contrast Market stall bands',()=>{
  const prior={document:globalThis.document,Path2D:globalThis.Path2D};
  const strokes=[];
  let markStart,markLength=0;
  const layer={
    setTransform(){},beginPath(){markLength=0;},moveTo(x,z){markStart=[x,z];},
    lineTo(x,z){if(markStart)markLength=Math.max(markLength,Math.hypot(x-markStart[0],z-markStart[1]));},
    setLineDash(){},fill(){},save(){},restore(){},
    clip(){},translate(){},rotate(){},
    stroke(){strokes.push([this.strokeStyle,this.lineWidth,markLength]);},
  };
  globalThis.document={createElement:()=>({getContext:()=>layer})};
  globalThis.Path2D=class{moveTo(){} lineTo(){} closePath(){}};
  try {
    assert.ok(mappedServicePaths.some(([id,kind])=>id===582392668&&kind==='asphalt'));
    const crystal=atlasSurfaceMask({minX:1045,minZ:-1930,maxX:1195,maxZ:-1820},[]);
    assert.ok(crystal);
    assert.ok(strokes.some(([ink,width])=>ink==='#ff4818'&&width===3.15));
    const market=atlasSurfaceMask({minX:1310,minZ:-190,maxX:1485,maxZ:20},[]);
    assert.ok(market);
    assert.ok(strokes.some(([ink,width])=>ink==='#ff99ff'&&width>=.31&&width<=1.05));
    assert.ok(strokes.filter(([ink])=>ink==='#ff99ff').every(([, ,length])=>length<3.2),
      'visible stall stripes stay individual and never trace the full aisle');
    assert.ok(strokes.some(([ink,width])=>ink==='#6d7724'&&width>16));
    market.dispose();
    crystal.dispose();
  } finally {
    for(const [name,value] of Object.entries(prior)){
      if(value===undefined)delete globalThis[name];else globalThis[name]=value;
    }
  }
});

test('neighboring aerial yards share frontage space without touching the recorded road',()=>{
  const home=(id,z)=>({id,kind:'home',point:[12,0,z],normal:[-1,0],width:1});
  const nav={
    doors:[home(101,-5),home(102,5)],
    roads:[{a:[0,-45],b:[0,45],width:6,kind:'residential'}],
    sidewalks:[],controls:[],
  };
  const [first,second]=aerialResidentialParcels(nav);
  assert.ok(first&&second);
  assert.ok(Math.min(...second.boundary.map(([,z])=>z))-Math.max(...first.boundary.map(([,z])=>z))>=.63);
  for(const {boundary,shade} of [first,second]){
    assert.ok(boundary.every(([x])=>x>=4.3));
    assert.ok(Math.max(...boundary.map(([x])=>x))>24);
    assert.ok(Number.isInteger(shade)&&shade>=24&&shade<48);
  }
  assert.notEqual(first.shade,second.shade,'neighboring lots retain their own paint code');
});

test('aerial residential yards derive from registered frontages and keep access through their open side',async t=>{
  const source=new URL('../public/replica/v1/navigation/-1_-1.json',import.meta.url);
  const evidence=await readFile(source,'utf8').catch(error=>{
    if(error.code!=='ENOENT')throw error;
  });
  if(!evidence)return t.skip('Replica archive not staged');
  const navigation=JSON.parse(evidence);
  const parcels=aerialResidentialParcels(navigation).filter(({boundary})=>
    boundary.some(([x,z])=>x>-1000&&x<-650&&z>-1340&&z<-1060));
  assert.ok(parcels.length>=12);
  assert.ok(parcels.some(({edged})=>edged)&&parcels.some(({edged})=>!edged));
  for(const {boundary,paths} of parcels){
    assert.equal(boundary.length,4);
    assert.ok(boundary.every(([x,z])=>Number.isFinite(x+z)));
    assert.ok(paths.some(path=>!path.driveway&&path.width===1.26));
    const front=boundary[3].map((value,i)=>(value+boundary[0][i])*.5);
    const back=boundary[2].map((value,i)=>(value+boundary[1][i])*.5);
    const walk=paths.at(-1);
    assert.ok((front[0]-back[0])*(walk.end.x-walk.start.x)+(front[1]-back[1])*(walk.end.z-walk.start.z)>0);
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
