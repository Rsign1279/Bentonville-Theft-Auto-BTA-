import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, ShaderLib, Vector3} from 'three';

const entries = ['replicaStreetDressing','replicaStreetFurnitureArt','replicaStreetAprons','replicaMarketParking',
  'replicaPublicRealm','replicaCorridorFacades','replicaLighting','replicaLotParking'];
const {outputFiles:[bundle]} = await build({
  stdin:{contents:entries.map(path=>`export * from './src/world/${path}'`).join(';'),
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {replicaStreetDressingSites,ReplicaStreetDressing,replicaFurnitureGeometry,replicaDressingKinds,replicaDressingSizes,replicaApronGeometry,
  replicaMarketParking,replicaMarketFrontage,marketVehicleWidth,marketVehicleLength,replicaPublicRealm,replicaPublicRealmMesh,
  buildReplicaCorridorFacades,replicaNightLighting,setReplicaNightLighting,nearbyParkingPlans}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const tile={id:'0_0',i:0,j:0};
const partial={id:'0_0',lanes:[],water:[],roads:[{id:110,way:110,name:'Fixture Road',a:[0,20],b:[242,20],
  kind:'residential',width:8,oneWay:false,limit:9}]};
const sidewalk={id:21,way:22,a:[6,27],b:[239,27],width:1.5,kind:'sidewalk'};
const crossing={id:22,way:23,a:[130,18],b:[130,31],width:1.3,kind:'crossing'};
const neighborhood={...partial,sidewalks:[sidewalk,crossing],doors:[{point:[27,5,28],width:1.7}],controls:[{at:[99,26]}]};
const dist=(p,x,z)=>Math.hypot(x-p.x,z-p.z);

test('mapped lots give every planned stall a distinct claim ID, including large lots',()=>{
  const plans=nearbyParkingPlans({x:0,z:0},Infinity),slots=plans.flatMap(plan=>plan.slots);
  assert.ok(plans.some(plan=>plan.slots.length>512),'this catalog spans larger lots');
  assert.equal(new Set(slots.map(slot=>slot.id)).size,slots.length);
  assert.ok(slots.every(slot=>slot.id>=1_000_000&&slot.id<10_000_000));
});

test('original decorative fixtures are complete indexed geometries with finite height and bounded cost',()=>{
  for(const kind of replicaDressingKinds){
    const geometry=replicaFurnitureGeometry(kind);
    assert.ok(geometry.index.count>72&&geometry.index.count<6500,kind);
    for(const key of ['position','normal','color']){
      const attribute=geometry.getAttribute(key);
      assert.ok(attribute.array.every(Number.isFinite),`${kind} ${key}`);
    }
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.y>-.025,kind);
    assert.ok(geometry.boundingBox.max.y>.38,kind);
    geometry.dispose();
  }
});

test('site layout deterministically avoids travel lanes, crosses, controls, doors and adjacent tile ownership',()=>{
  const sample=replicaStreetDressingSites(neighborhood,[0,0],tile,1024);
  assert.ok(sample.length>=12);
  assert.equal(new Set(sample.map(site=>site.key)).size,sample.length);
  assert.deepEqual(replicaStreetDressingSites(neighborhood,[0,0],tile,1024),sample);
  assert.equal(replicaStreetDressingSites(neighborhood,[0,0],{...tile,i:1},1024).length,0);
  for(const site of sample){
    assert.ok(Math.abs(site.z-20)>4.4,'fixture body is outside the motor lanes');
    assert.ok(dist(site,27,28)>=4.1,'front entrance is clear');
    assert.ok(dist(site,99,26)>=7.8,'traffic control is clear');
    if(site.z>=18&&site.z<=31)assert.ok(Math.abs(site.x-130)>4.1,'crosswalk is clear');
  }
});

test('quality budgets cap batches and colliders and remove them with the details',()=>{
  const scene=new Scene();
  const stream={manifest:{tiles:[tile],origin:[0,0],size:1024},tiles:new Map([['0_0',{data:neighborhood}]]),tileVersion:0};
  const installed=new Set();
  const physics={refreshes:0,addStreetFixture(size,p){
    assert.ok(size.x>0&&Number.isFinite(p.y));
    const collider={size,p};
    installed.add(collider);
    return collider;
  },removeStreetFixture(collider){assert.ok(installed.delete(collider));},refreshStreetFixtures(){this.refreshes++;}};
  const layout=new ReplicaStreetDressing(scene,stream,()=>5,()=>true), eye={x:65,z:24};
  layout.attachCollisions(physics);
  layout.update(eye,0,[]);
  assert.equal(scene.children.length,0);
  assert.equal(installed.size,0);
  assert.equal(physics.refreshes,0);
  const blocked=[{x:83,z:28}];
  layout.update(eye,1,blocked);
  assert.ok(layout.count>0&&layout.count<=14);
  assert.equal(installed.size,layout.count);
  assert.ok([...installed].every(({p})=>dist(p,83,28)>=3.3&&dist(p,65,24)>=3.9));
  const prior=physics.refreshes;
  layout.update(eye,1,blocked);
  assert.equal(physics.refreshes,prior);
  layout.update(eye,3,blocked);
  assert.ok(layout.count>0&&layout.count<=52);
  assert.ok(installed.size>0&&installed.size<=layout.count,"soft planting kinds carry no collider");
  assert.equal(scene.getObjectByName('Streetscape soft contacts').count,layout.count);
  layout.update(eye,0,blocked);
  assert.equal(installed.size,0);
  assert.equal(scene.children.length,0);
  layout.update(eye,3,blocked);
  layout.dispose();
  assert.equal(installed.size,0);
  assert.equal(scene.children.length,0);
});

test('staged navigation yields plausible fixture variety at the Square, 8th Street, and a residential block',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  for(const [id,x,z] of [['0_-1',553,-905],['1_0',1350,-20],['-1_-1',-809,-1178]]){
    const data=manifest.tiles.find(tile=>tile.id===id);
    assert.ok(data);
    const nav=JSON.parse(await readFile(new URL(data.data,base),'utf8'));
    const visible=replicaStreetDressingSites(nav,manifest.origin,data,manifest.size).filter(p=>dist(p,x,z)<88);
    assert.ok(visible.length>=9,`${id}: ${visible.length} fixture sites within 88 m`);
    assert.ok(new Set(visible.map(p=>p.kind)).size>=4,`${id}: varied styles`);
    if(id==='1_0'){
      const beds=visible.filter(p=>p.kind==='verge'&&p.accent);
      assert.ok(beds.length>=6,'distinct native beds populate 8th Street verges');
      assert.ok(beds.every(bed=>bed.tier===2&&bed.corridor==='Southeast 8th Street'));
    }
    if(id==='0_-1'){
      const accents=visible.filter(p=>p.accent);
      assert.ok(accents.some(p=>p.kind==='flowerpot')&&accents.some(p=>p.kind==='bollard'));
    }
    if(id==='-1_-1'){
      const island=visible.find(site=>site.key==='r5823/704');
      assert.ok(island&&island.kind==='marketbed'&&island.tier===2,'the foreground lawn has a detailed soft planting bed');
      assert.ok(island.x < -816 && island.x > -819 && island.z < -1188 && island.z > -1192);
      assert.ok(nav.doors.every(({point})=>dist(island,point[0],point[2])>6),'the planted island leaves all entrances open');
      const scene=new Scene();
      const stream={manifest,tiles:new Map([[id,{data:nav}]]),tileVersion:0};
      const layout=new ReplicaStreetDressing(scene,stream,()=>34.1,()=>true);
      layout.update({x,z:z+5},1,[]);
      assert.equal(scene.getObjectByName('Replica streetscape marketbed'),undefined);
      layout.update({x,z:z+5},3,[]);
      const rendered=scene.getObjectByName('Replica streetscape marketbed');
      assert.equal(rendered?.count,1,'the foreground island survives the camera-distance and overlap budgets');
      const matrix=new Matrix4();
      rendered.getMatrixAt(0,matrix);
      assert.ok(dist(island,matrix.elements[12],matrix.elements[14])<.01);
      layout.dispose();
    }
  }
});

test('downtown sidewalk aprons stay on mapped links and off lanes, crossings and blocked frontage',()=>{
  const path={id:4829,way:17,a:[0,0],b:[30,0],width:1.2,kind:'sidewalk'};
  const road={id:13,way:14,name:'Main',a:[0,4],b:[30,4],width:4,oneWay:false,limit:9,kind:'tertiary'};
  const cross={id:19,way:19,a:[12,0],b:[12,4],width:1.4,kind:'crossing'};
  const nav={...neighborhood,roads:[road],sidewalks:[path,cross]};
  const apron=replicaApronGeometry(nav,(x,z)=>5+x*.012+z*.013,(x,z)=>x<22||z>0);
  assert.ok(apron.index.count>350&&apron.index.count<2500);
  const p=apron.attributes.position,n=apron.attributes.normal;
  for(let i=0;i<p.count;i++){
    assert.ok(p.getZ(i)<1.84,'keeps clear of traffic lanes');
    assert.ok(Math.hypot(p.getX(i)-12,Math.min(p.getZ(i),0))>1.049,'crosswalk stays visible');
    assert.ok(p.getY(i)-(5+p.getX(i)*.012+p.getZ(i)*.013)<.15,'low apron follows existing ground height');
    assert.ok(p.getX(i)<22.7||p.getZ(i)>0,'leaves blocked frontage clear');
    assert.ok(n.getY(i)>.9,'exposed face points upward');
  }
  assert.equal(replicaApronGeometry({...nav,sidewalks:[{...path,id:6}]},()=>5,()=>true),undefined);
  apron.dispose();
});

test('the storefront flowerpot and wayfinding both fit outside the surveyed walk at higher presets',async()=>{
  const archive=new URL('../public/replica/v1/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',archive),'utf8'));
  const tile=manifest.tiles.find(candidate=>candidate.id==='0_-1');
  const data=JSON.parse(await readFile(new URL(tile.data,archive),'utf8'));
  const sites=replicaStreetDressingSites(data,manifest.origin,tile,manifest.size);
  const flowerpot=sites.find(site=>site.key==='p4829/124');
  const wayfinding=sites.find(site=>site.key==='p4829/940');
  assert.equal(flowerpot?.kind,'flowerpot');
  assert.equal(wayfinding?.kind,'wayfinding');
  const path=data.sidewalks.find(path=>path.id===4829), dx=path.b[0]-path.a[0], dz=path.b[1]-path.a[1];
  for(const site of [flowerpot,wayfinding]){
    const distance=Math.abs(dz*(site.x-path.a[0])-dx*(site.z-path.a[1]))/Math.hypot(dx,dz);
    const [width,depth]=replicaDressingSizes[site.kind];
    assert.ok(distance>path.width*.5+Math.hypot(width,depth)*.5);
    assert.equal(site.tier,2);
  }
  const scene=new Scene(), stream={manifest,tiles:new Map([[tile.id,{data}]]),tileVersion:0};
  const dressing=new ReplicaStreetDressing(scene,stream,()=>45,()=>true);
  const focus={x:559.7,z:-980.87}, matrix=new Matrix4(), position=new Vector3();
  for(const quality of [2,3]){
    dressing.update(focus,quality,[]);
    for(const site of [flowerpot,wayfinding]){
      const fixture=scene.getObjectByName(`Replica streetscape ${site.kind}`);
      assert.ok(fixture?.visible);
      assert.ok(Array.from({length:fixture.count},(_,index)=>{
        fixture.getMatrixAt(index,matrix);
        position.setFromMatrixPosition(matrix);
        return Math.hypot(position.x-site.x,position.z-site.z)<.001;
      }).some(Boolean),`${site.kind} keeps its place at preset ${quality}`);
    }
  }
  dressing.update(focus,0,[]);
  assert.equal(scene.children.length,0);
  dressing.dispose();
});

test('documented 8th Street lot fills only clear stalls and unloads its colliders when switching to Low',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const market=manifest.tiles.find(tile=>tile.id==='1_0');
  const nav=JSON.parse(await readFile(new URL(market.data,base),'utf8'));
  const eye={x:1350,z:-20}, floor=()=>43;
  const clear=(x,z)=>x>1390&&z<-45;
  const actors=replicaMarketParking(nav,eye,floor,clear);
  assert.equal(actors.length,11);
  assert.deepEqual(replicaMarketParking(nav,eye,floor,clear),actors);
  assert.equal(replicaMarketParking(nav,eye,floor,()=>false).length,0,'never occupies blocked or flooded support');
  const nextToActor={x:actors[0].x,z:actors[0].z};
  const safe=replicaMarketParking(nav,nextToActor,floor,clear);
  assert.ok(safe.every(car=>dist(car,nextToActor.x,nextToActor.z)>=6),'never spawns a car on player focus');
  const scene=new Scene();
  const contacts=new Set();
  const physics={
    addStreetFixture(size,position){const token={size,position};contacts.add(token);return token;},
    removeStreetFixture(token){assert.ok(contacts.delete(token));},
    refreshStreetFixtures(){},
  };
  const stream={manifest,tiles:new Map([[nav.id,{data:nav}]]),tileVersion:0};
  const dressing=new ReplicaStreetDressing(scene,stream,floor,clear);
  dressing.attachCollisions(physics);
  const blocked=[];
  dressing.update(eye,3,blocked);
  assert.ok(scene.getObjectByName('8th Street Market stationary vehicles'));
  const parked=[...contacts].filter(({size})=>size.x===marketVehicleWidth&&size.z===marketVehicleLength);
  assert.equal(parked.length,actors.length,'each rendered vehicle owns a fixed query collider');
  for(const {position} of parked)assert.ok(actors.some(actor=>dist(actor,position.x,position.z)<.001));
  const taken=actors[0];
  assert.equal(dressing.nearbyParked(taken.x,taken.y,taken.z,3.25**2)?.id,taken.id);
  assert.equal(dressing.findParked(taken.id)?.id,taken.id);
  dressing.setParkedRemoved(new Set([taken.id]));
  assert.equal(dressing.findParked(taken.id),undefined);
  assert.ok(![...contacts].some(({position})=>dist(taken,position.x,position.z)<.001));
  const matrix=new Matrix4(),position=new Vector3();
  const art=scene.getObjectByName('8th Street Market stationary vehicles');
  for(const batch of art.children.filter(entry=>entry.isInstancedMesh&&entry.visible)){
    for(let index=0;index<batch.count;index++){
      batch.getMatrixAt(index,matrix);
      position.setFromMatrixPosition(matrix);
      assert.ok(dist(taken,position.x,position.z)>.001,'Taken cars leave the static art batch');
    }
  }
  dressing.update(eye,0,blocked);
  assert.equal(contacts.size,0);
  assert.equal(scene.children.length,0);
  dressing.update(eye,3,blocked);
  assert.equal(dressing.findParked(taken.id),undefined,'The receipt survives a graphics preset round trip');
  dressing.setParkedRemoved(new Set());
  assert.equal(dressing.findParked(taken.id)?.id,taken.id);
  dressing.dispose();
});

test('Market frontage uses the original walk, avoids occupied space and adds a low-cost parking surface',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let nav;
  try{nav=JSON.parse(await readFile(new URL('navigation/1_0.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const eye={x:1350,z:-20},floor=(x,z)=>43+x*.002+z*.005;
  assert.equal(replicaMarketFrontage({...nav,sidewalks:[]},eye,floor,()=>true),undefined);
  assert.equal(replicaMarketFrontage(nav,eye,floor,()=>false),undefined);
  const sampled=replicaMarketFrontage(nav,eye,floor,(x,z)=>x<1392||x>1396);
  assert.ok(sampled.cars.length>=3);
  assert.ok(sampled.cars.every(car=>car.z<-22&&car.z>-28&&(car.x<1392||car.x>1396)));
  assert.ok(sampled.geometry.index.count>90&&sampled.geometry.index.count<420);
  const {position,normal}=sampled.geometry.attributes;
  for(let i=0;i<position.count;i++){
    assert.ok(Math.abs(position.getY(i)-floor(position.getX(i),position.getZ(i)))<.046);
    assert.ok(normal.getY(i)>.98);
  }
  const occupied=sampled.cars[0];
  const away=replicaMarketFrontage(nav,occupied,floor,()=>true);
  assert.ok(away.cars.every(car=>dist(car,occupied.x,occupied.z)>=6));
  sampled.geometry.dispose();
  away.geometry.dispose();
});

test('new public walks, curbs and parking stay outside both corridors’ motor lanes',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  const areas=[['1_0','market',{x:1350,z:-20}],['-1_-1','neighborhood',{x:-809,z:-1178}]];
  for(const [id,realm,focus] of areas){
    let nav;
    try{nav=JSON.parse(await readFile(new URL('navigation/'+id+'.json',base),'utf8'));}
    catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
    const block=replicaPublicRealm(nav,realm,focus,()=>43,()=>true);
    assert.ok(block);
    assert.ok(block.geometry.index.count<4000);
    const {position,groundStyle}=block.geometry.attributes;
    assert.ok(block.parking.length>=2&&block.parking.length<=8);
    assert.ok(new Set(groundStyle.array).size>=(realm==='market'?5:4));
    const roads=nav.roads.filter(({a,b})=>[a,b].some(([x,z])=>Math.hypot(x-focus.x,z-focus.z)<220));
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),z=position.getZ(i);
      for(const {a:[ax,az],b:[bx,bz],width} of roads){
        const dx=bx-ax,dz=bz-az;
        const u=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
        assert.ok(Math.hypot(x-ax-u*dx,z-az-u*dz)>width*.5,realm+' motor lane stays clear');
      }
      assert.ok(Math.abs(position.getY(i)-43.05)<.06);
    }
    const occupied=block.parking[0],away=replicaPublicRealm(nav,realm,occupied,()=>43,()=>true);
    assert.ok(away.parking.every(car=>dist(car,occupied.x,occupied.z)>6.8));
    assert.equal(replicaPublicRealm(nav,realm,focus,()=>43,()=>false),undefined);
    block.geometry.dispose();
    away.geometry.dispose();
  }
});

test('8th Street stone relief uses the existing survey mesh with no texture reads',()=>{
  const geometry=new PlaneGeometry(5,2,2,2);
  const pavement=replicaPublicRealmMesh(geometry);
  const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  pavement.material.onBeforeCompile(shader);
  assert.equal(pavement.geometry,geometry);
  assert.deepEqual(pavement.children,[]);
  assert.equal(pavement.material.map,null);
  assert.equal(pavement.material.normalMap,null);
  assert.match(shader.fragmentShader,/float edgeChip=stoneGrain/);
  assert.match(shader.fragmentShader,/float offcut=/);
  assert.match(shader.fragmentShader,/mix\(footprint\.x,footprint\.y,step\(edgeDistance\.y,uprightCut\)\)/);
  assert.match(shader.fragmentShader,/float bevel=smoothstep\(mortar,mortar\+\.028,faceEdge\)/);
  assert.match(shader.fragmentShader,/dFdx\(stoneRelief\)/);
  assert.doesNotMatch(shader.fragmentShader,/texture2D\(/);
  pavement.material.dispose();
  geometry.dispose();
});

test('Northwest J concrete eases behind parking bays without narrowing the sidewalk',async t=>{
  let nav;
  try{nav=JSON.parse(await readFile(new URL('../public/replica/v1/navigation/-1_-1.json',import.meta.url),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const block=replicaPublicRealm(nav,'neighborhood',{x:-809,z:-1178},()=>43,()=>true);
  assert.ok(block);
  const {groundStyle,position,uv}=block.geometry.attributes;
  const offsets=new Set();
  let besideBays=0,flushSlabs=0;
  for(let i=0;i<uv.count;i+=4){
    const style=groundStyle.getX(i);
    if(style===3){
      assert.ok(Math.abs(uv.getX(i+1)-uv.getX(i)-5.74)<.0001,'marked bays retain their length');
      assert.ok(Math.abs(Math.abs(uv.getY(i+3)-uv.getY(i))-2.46)<.0001,'marked bays retain their width');
    }
    if(style!==0)continue;
    const advance=uv.getX(i+1)-uv.getX(i);
    const taper=Math.abs(uv.getY(i+1)-uv.getY(i))/advance;
    assert.ok(taper<.65,'every sidewalk slab follows a gentle taper');
    assert.ok(Math.abs(Math.abs(uv.getY(i+3)-uv.getY(i))-1.16)<.0001,'slab width stays constant');
    offsets.add(Math.round(Math.abs(uv.getY(i))*1000));
    if(Math.abs(Math.abs(uv.getY(i))-6.73)<.0001)besideBays++;
    if(Math.abs(position.getY(i)-43.032)<.0001)flushSlabs++;
  }
  assert.ok(offsets.has(4360)&&offsets.size>12,'the walk meets its curb line through intermediate offsets');
  assert.ok(besideBays>3,'the full-width sidewalk remains behind the bay edges');
  assert.ok(flushSlabs>4,'slabs retain their lowered driveway crossings');
  block.geometry.dispose();
});

test('additional corridor blocks use side space and preserve the original foreground layouts',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  const layouts=[
    ['1_0','marketOpposite',{x:1350,z:-20},[1400,13]],
    ['-1_-1','neighborhoodNorth',{x:-809,z:-1178},[-808,-1321]],
    ['0_-1','downtownEast',{x:553.48,z:-905.43},[590,-980]],
  ];
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  for(const [id,realm,eye,focus] of layouts){
    const tile=manifest.tiles.find(candidate=>candidate.id===id), nav=JSON.parse(await readFile(new URL(tile.data,base),'utf8'));
    const marks=replicaPublicRealm(nav,realm,eye,()=>43,()=>true);
    assert.ok(marks&&marks.geometry.index.count>96,realm);
    assert.ok(marks.geometry.index.count<7000,realm);
    const streets=nav.roads.filter(road=>[road.a,road.b].some(([x,z])=>dist({x,z},...focus)<180));
    const positions=marks.geometry.getAttribute('position');
    for(let i=0;i<positions.count;i++)for(const {a:[ax,az],b:[bx,bz],width} of streets){
      const x=positions.getX(i), z=positions.getZ(i);
      const dx=bx-ax,dz=bz-az;
      const u=Math.min(1,Math.max(0,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
      assert.ok(Math.hypot(x-ax-u*dx,z-az-u*dz)>width*.5,realm+' lane clearance');
    }
    const sites=replicaStreetDressingSites(nav,manifest.origin,tile,manifest.size).filter(site=>site.extended);
    assert.ok(sites.length>=4,realm);
    assert.ok(sites.every(site=>site.tier===2),realm+' skips Low');
    marks.geometry.dispose();
  }
});

test('mid-block façade batches retain survey faces and leave registered storefront entrances open',()=>{
  const scene=new Group();
  const geometry=new PlaneGeometry(24,3.8);
  const wall=new Mesh(geometry,new MeshStandardMaterial());
  wall.userData.group='buildings';
  wall.position.set(1408,45.8,20.7);
  wall.rotation.y=Math.PI;
  scene.add(wall);
  scene.updateMatrixWorld(true);
  const coordinates=Array.from(geometry.getAttribute('position').array), indices=Array.from(geometry.index.array);
  const sources=[{mesh:wall,finish:'metal'}];
  const clear=buildReplicaCorridorFacades(scene,sources,[]);
  const frames=clear.getObjectByName('Modulated glass on 8th Street');
  const glassShader={uniforms:{},vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader};
  frames.material.onBeforeCompile(glassShader);
  assert.match(glassShader.fragmentShader,/diffuseColor\.a=mix\(\.16,\.51,graze\)\*\(1\.0-\.28\*gasket\)/);
  const transform=new Matrix4(), center=new Vector3();
  frames.getMatrixAt(0,transform);
  center.setFromMatrixPosition(transform);
  assert.ok(center.z<20.7&&center.z>20.3,'glass sits outboard of the survey facade');
  const entrance={point:[center.x,44,20.7],width:1.16};
  const reserved=buildReplicaCorridorFacades(scene,sources,[entrance]);
  const panes=reserved.getObjectByName('Modulated glass on 8th Street');
  assert.ok(panes.count<frames.count,'door-width space has no pane');
  for(let i=0;i<panes.count;i++){
    panes.getMatrixAt(i,transform);
    assert.ok(Math.abs(new Vector3().setFromMatrixPosition(transform).x-center.x)>1.5);
  }
  assert.deepEqual(Array.from(wall.geometry.getAttribute('position').array),coordinates);
  assert.deepEqual(Array.from(wall.geometry.index.array),indices);
  wall.userData.group='landmarks';
  assert.equal(buildReplicaCorridorFacades(scene,sources,[]),undefined,'preserves registered landmark fixes');
  for(const group of [clear,reserved])for(const mesh of group.children){
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  geometry.dispose();
  wall.material.dispose();
});

test('the staged 8th Street and Central Avenue survey walls receive visible fascia on a two-draw budget',async t=>{
  const archive=new URL('../public/replica/v1/',import.meta.url);
  for(const [id,name] of [['1_0','Buildings 120'],['0_-1','Buildings 111']]){
    let bytes;
    try{bytes=await readFile(new URL('tiles/'+id+'.glb',archive));}
    catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
    const jsonLength=bytes.readUInt32LE(12), dataAt=28+jsonLength;
    const document=JSON.parse(bytes.subarray(20,20+jsonLength));
    const values=(index,columns)=>{
      const a=document.accessors[index],v=document.bufferViews[a.bufferView];
      const base=dataAt+(v.byteOffset??0)+(a.byteOffset??0), width=a.componentType===5123?2:4;
      const stride=v.byteStride??columns*width;
      const load=a.componentType===5123?'readUInt16LE':a.componentType===5125?'readUInt32LE':'readFloatLE';
      return Array.from({length:a.count*columns},(_,i)=>bytes[load](
        base+Math.floor(i/columns)*stride+i%columns*width));
    };
    const world=new Group(), sources=[];
    for(const node of document.nodes.filter(node=>node.mesh!==undefined&&
      (node.name===name&&node.extras?.group==='buildings'||id==='1_0'&&node.extras?.group==='new_shells'))){
      for(const p of document.meshes[node.mesh].primitives){
        const materialName=document.materials[p.material].name, source=node.extras.group;
        if(source==='buildings'?materialName!=='Facade and footing':!['Painted lap siding','Running bond brick'].includes(materialName))continue;
        const geometry=new BufferGeometry();
        geometry.setAttribute('position',new Float32BufferAttribute(values(p.attributes.POSITION,3),3));
        geometry.setIndex(values(p.indices,1));
        const mesh=new Mesh(geometry,new MeshStandardMaterial());
        mesh.userData.group=source;
        mesh.material.name=materialName;
        world.add(mesh);
        if(source==='buildings')sources.push({mesh,finish:'brick'});
      }
    }
    world.updateMatrixWorld(true);
    const {doors}=JSON.parse(await readFile(new URL('navigation/'+id+'.json',archive),'utf8'));
    const installed=buildReplicaCorridorFacades(world,sources,doors);
    assert.ok(installed&&installed.children.length<=(id==='1_0'?2:1),id);
    assert.ok(installed.children[0].count>=12&&installed.children[0].count<700,id);
    if(id==='1_0'){
      assert.ok(installed.getObjectByName('Modulated glass on 8th Street').count>=8);
      const frames=installed.children[0], matrix=new Matrix4(), position=new Vector3(), scale=new Vector3();
      let headers=0;
      for(let i=0;i<frames.count;i++){
        frames.getMatrixAt(i,matrix);
        position.setFromMatrixPosition(matrix);
        scale.setFromMatrixScale(matrix);
        if(position.x>1398&&position.x<1422&&position.z<-40&&position.z>-58&&scale.z>.8){
          assert.ok(position.y-scale.y*.5>45.7,'the mounted canopy leaves headroom on the Market walk');
          headers++;
        }
      }
      assert.ok(headers>=3,'the left service-lane façade receives its own visible canopy');
    }
    for(const mesh of [...world.children,...installed.children]){
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
});

test('local streets get a tier-2 fill pass with poles, bins and hedges that stays off the lanes',()=>{
  const sites=replicaStreetDressingSites(neighborhood,[0,0],tile,1024);
  const fill=sites.filter(site=>/^r110\/3\d\d$/.test(site.key));
  assert.ok(fill.length>=6,`${fill.length} fill sites`);
  assert.ok(fill.every(site=>site.tier===2&&Math.abs(site.z-20)>4.4));
  assert.ok(new Set(fill.map(site=>site.kind)).size>=3);
});

test('residential fronts bake yard props into the shared facade batch',async()=>{
  const {ResidentialFronts}=await import('data:text/javascript;base64,'+Buffer.from((await build({
    stdin:{contents:"export {ResidentialFronts} from './src/world/replicaResidentialFronts'",
      resolveDir:fileURLToPath(new URL('..',import.meta.url))},
    bundle:true,platform:'node',format:'esm',write:false,
    plugins:[{name:'share-three',setup(b){b.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));}}],
  })).outputFiles[0].contents).toString('base64'));
  const edge=(ax,az,bx,bz)=>({a:new Vector3(ax,0,az),b:new Vector3(bx,0,bz)});
  const grow=id=>{
    const fronts=new ResidentialFronts();
    const door={id,point:[6,0,0],normal:[0,1],width:1.6,kind:'home'};
    const edges=[edge(0,0,18,0),edge(18,0,18,-9),edge(18,-9,0,-9),edge(0,-9,0,0)];
    assert.ok(fronts.home(edges,3,door));
    return fronts.siding.positions.length/3;
  };
  const counts=Array.from({length:24},(_,i)=>grow(100+i*7));
  assert.ok(Math.max(...counts)-Math.min(...counts)>60,'yard objects vary vertex counts per home');
  assert.ok(Math.max(...counts)<4000,'bounded geometry per home');
});

test('pass 10 street trees and utility cabinets are registered, sized, and only in High/Ultra fill',()=>{
  for(const kind of ['streetTree','utilityBox']){
    assert.ok(replicaDressingKinds.includes(kind));
    const g=replicaFurnitureGeometry(kind);
    g.computeBoundingBox();
    assert.ok(g.index.count<6500);
    assert.ok(g.boundingBox.max.y>(kind==='streetTree'?4.5:1));
  }
  const sites=replicaStreetDressingSites(neighborhood,[0,0],tile,1024);
  for(const site of sites)if(site.kind==='streetTree'||site.kind==='utilityBox')assert.ok(site.tier>=2,site.key);
});

test('Square and Northwest J mid-block beds fit the surveyed gaps without new collision obstacles',async t=>{
  const archive=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',archive),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const near=(path,x,z)=>{
    const [ax,az]=path.a,dx=path.b[0]-ax,dz=path.b[1]-az;
    const at=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(x-ax-at*dx,z-az-at*dz);
  };
  for(const [id,eye,minimum] of [['-1_-1',{x:-809,z:-1173},4],['0_-1',{x:551.85,z:-900.71},2]]){
    const tile=manifest.tiles.find(t=>t.id===id);
    const nav=JSON.parse(await readFile(new URL(tile.data,archive),'utf8'));
    const dressing=replicaStreetDressingSites(nav,manifest.origin,tile,manifest.size);
    if(id==='-1_-1'){
      const expected=[['r5823/309',-812.07,-1200.20],['r5823/311',-811.70,-1220.49]];
      for(const [key,x,z] of expected){
        const pole=dressing.find(site=>site.key===key);
        assert.ok(pole?.kind==='pole'&&pole.side===1&&pole.corridor==='Northwest J Street'&&dist(pole,x,z)<.02,
          `${key} keeps its existing utility span position`);
      }
    }
    const sites=dressing.filter(s=>s.kind==='yardBed');
    assert.ok(sites.length>=minimum,id);
    for(const {x,z,tier,extended} of sites){
      assert.equal(tier,2);
      assert.ok(extended&&dist({x,z},eye.x,eye.z)>32);
      assert.ok(nav.roads.every(road=>near(road,x,z)>road.width*.5+1));
      assert.ok(nav.sidewalks.every(path=>near(path,x,z)>path.width*.5+1));
      assert.ok(nav.doors.every(({point,width})=>dist({x,z},point[0],point[2])>width+2.6));
    }
    const scene=new Scene(),installed=[];
    const stream={manifest,tiles:new Map([[id,{data:nav}]]),tileVersion:0};
    const layout=new ReplicaStreetDressing(scene,stream,()=>43,()=>true);
    layout.attachCollisions({addStreetFixture(_size,point){installed.push(point);return point;},
      removeStreetFixture(){},refreshStreetFixtures(){}});
    layout.update(eye,1,[]);
    assert.equal(scene.getObjectByName('Replica streetscape yardBed'),undefined);
    layout.update(eye,3,[]);
    const rendered=scene.getObjectByName('Replica streetscape yardBed');
    assert.ok(rendered?.count>=minimum,`${id} has visible room for the planted groups`);
    for(let i=0;i<rendered.count;i++){
      const transform=new Matrix4(),p=new Vector3();
      rendered.getMatrixAt(i,transform);
      p.setFromMatrixPosition(transform);
      assert.ok(!installed.some(point=>dist(point,p.x,p.z)<.01),'the low planting has no collider');
    }
    layout.dispose();
  }
});

test('lamp glass responds to shared dusk from the existing batched mesh',async()=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));
  const tile=manifest.tiles.find(tile=>tile.id==='1_0');
  const nav=JSON.parse(await readFile(new URL(tile.data,base),'utf8'));
  const scene=new Scene(),stream={manifest,tiles:new Map([[tile.id,{data:nav}]]),tileVersion:0};
  const layout=new ReplicaStreetDressing(scene,stream,()=>43,()=>true);
  try{
    layout.update({x:1350,z:-20},0,[]);
    assert.equal(scene.getObjectByName('Replica streetscape bannerLamp'),undefined);
    layout.update({x:1350,z:-20},3,[]);
    const lamps=scene.getObjectByName('Replica streetscape bannerLamp');
    assert.ok(lamps?.isInstancedMesh&&lamps.count>=2);
    const mask=lamps.geometry.attributes.fixtureLens,positions=lamps.geometry.attributes.position;
    assert.equal(mask.count,positions.count);
    assert.ok(mask.array.some(value=>value===1)&&mask.array.some(value=>value===0));
    for(let i=0;i<mask.count;i++)if(mask.getX(i))assert.ok(Math.abs(positions.getY(i)-3.57)<.13);
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',
      fragmentShader:'#include <common>\n#include <emissivemap_fragment>'};
    lamps.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.streetLampDusk,replicaNightLighting);
    assert.match(shader.fragmentShader,/totalEmissiveRadiance \+= vFixtureLens \* streetLampDusk/);
    setReplicaNightLighting(0);
    assert.equal(shader.uniforms.streetLampDusk.value,0);
    const count=scene.getObjectsByProperty('isInstancedMesh',true).length;
    setReplicaNightLighting(1);
    assert.equal(shader.uniforms.streetLampDusk.value,1);
    assert.equal(scene.getObjectsByProperty('isInstancedMesh',true).length,count);
  }finally{
    setReplicaNightLighting(0);
    layout.dispose();
  }
});

test('Market plaza bike rack stays beside the bench and clear of the surveyed walk',async()=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));
  const tile=manifest.tiles.find(tile=>tile.id==='1_0');
  const nav=JSON.parse(await readFile(new URL(tile.data,base),'utf8'));
  const path=nav.sidewalks.find(path=>path.id===11159);
  const sites=replicaStreetDressingSites(nav,manifest.origin,tile,manifest.size);
  const rack=sites.find(site=>site.kind==='bikeStand'&&site.key.startsWith('p11159/'));
  const seat=sites.find(site=>site.kind==='bench'&&site.key==='p11158/511');
  assert.ok(rack?.featured&&rack.tier===2&&seat);
  const [width,depth]=replicaDressingSizes.bikeStand;
  const dx=path.b[0]-path.a[0],dz=path.b[1]-path.a[1],length=Math.hypot(dx,dz);
  for(const u of [-width/2,width/2])for(const v of [-depth/2,depth/2]){
    const x=rack.x+Math.cos(rack.yaw)*u+Math.sin(rack.yaw)*v;
    const z=rack.z-Math.sin(rack.yaw)*u+Math.cos(rack.yaw)*v;
    const across=Math.abs((x-path.a[0])*dz-(z-path.a[1])*dx)/length;
    assert.ok(across>path.width/2+1.2,'the entire rack leaves the accessible path and shoulder open');
  }
  assert.ok(dist(rack,seat.x,seat.z)>2.55&&dist(rack,seat.x,seat.z)<4.15);
  const scene=new Scene(),stream={manifest,tiles:new Map([[tile.id,{data:nav}]]),tileVersion:0};
  const layout=new ReplicaStreetDressing(scene,stream,()=>43.65,()=>true);
  const installed=new Set();
  layout.attachCollisions({addStreetFixture(_size,p){installed.add(p);return p;},
    removeStreetFixture(p){installed.delete(p);},refreshStreetFixtures(){}});
  const eye=new PerspectiveCamera(59,16/9,.07,2400);
  eye.position.set(1350,45.42,-20);
  eye.lookAt(1417,45.1,-3);
  eye.updateMatrixWorld();
  const focus={x:1345.15,z:-21.23},camera={x:eye.position.x,y:eye.position.y,z:eye.position.z};
  layout.update(focus,0,[],camera);
  assert.ok(!installed.size);
  layout.update(focus,2,[],camera);
  assert.ok([...installed].some(point=>dist(point,rack.x,rack.z)<.01));
  assert.ok([...installed].some(point=>dist(point,seat.x,seat.z)<.01));
  const batch=scene.getObjectByName('Replica streetscape bikeStand');
  const matrix=new Matrix4(),point=new Vector3();
  const drawn=Array.from({length:batch.count},(_,i)=>{
    batch.getMatrixAt(i,matrix);
    return point.setFromMatrixPosition(matrix).clone();
  }).find(point=>dist(point,rack.x,rack.z)<.01);
  assert.ok(drawn);
  drawn.y+=.55;
  drawn.project(eye);
  assert.ok(Math.abs(drawn.x)<.85&&Math.abs(drawn.y)<.85&&drawn.z<1,'the rack sits in the plaza foreground');
  layout.dispose();
  assert.ok(!installed.size);
});
