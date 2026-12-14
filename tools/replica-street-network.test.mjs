import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Scene} from 'three';

const {outputFiles:[bundle]} = await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaStreetNetwork.ts',import.meta.url))],
  bundle:true, platform:'node', format:'esm', write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three(?:\/.*)?$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {replicaStreetCells, ReplicaStreetNetwork, replicaStreetSaveIds} =
  await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const empty = {id:'0_0',roads:[],sidewalks:[],doors:[],controls:[],lanes:[],water:[]};
const sidewalk = (id,x,z=6,kind='sidewalk') => ({id,way:id,a:[x,z],b:[x+9,z],width:1.5,kind});
const road = (a,b) => ({id:410,way:410,name:'Fixture Road',a,b,kind:'residential',width:7,oneWay:false,limit:9});
const tile = {id:'0_0',i:0,j:0};
const anchors = [{id:'replica-glow',kind:'blaster',x:403,z:29,yaw:0,name:'Prism Wave blaster'}];
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

function neighborhood(){
  return {...empty,
    roads:[road([0,0],[220,0])],
    sidewalks:[sidewalk(1,15),sidewalk(2,29),sidewalk(3,44),sidewalk(4,61),sidewalk(5,79),
      sidewalk(6,94),sidewalk(7,116),sidewalk(8,140),sidewalk(9,158),sidewalk(10,178),
      sidewalk(11,116,7,'crossing'),sidewalk(12,95,1,'walk'),sidewalk(13,15,6,'trail')],
    doors:[{point:[16,2,6],width:2}],controls:[{at:[67,6]}],
  };
}

test('layouts use unique sidewalk shoulders, skip door and crossing approaches, and ignore input order',()=>{
  const navigation=neighborhood(), buildCells=data=>replicaStreetCells(data,[0,0],tile,1024);
  const layout=buildCells(navigation);
  const reordered=buildCells({...navigation,sidewalks:[...navigation.sidewalks].reverse()});
  assert.deepEqual(layout,reordered);
  assert.ok(layout.has('0_0')&&layout.has('1_0'));
  const props=[...layout.values()].flat();
  const ids=new Set();
  for(const prop of props){
    assert.ok(!ids.has(prop.id));
    ids.add(prop.id);
    assert.ok(!/\/(4|7|11|12|13)$/.test(prop.id),'control, crossing and road footprint stay clear');
    assert.ok(distance(prop,{x:16,z:6})>=4.1,'front entrance stays clear');
    assert.ok(prop.z>6,'the sidewalk shoulder is away from the road');
  }
  assert.ok(props.some(prop=>prop.kind==='blaster'));
  assert.ok(props.some(prop=>prop.kind==='shop'&&prop.value>0&&prop.item));
  assert.deepEqual(buildCells({...navigation,sidewalks:[sidewalk(5,79),sidewalk(5,79)]}).get('0_0')?.length,1);
  assert.equal(replicaStreetCells(navigation,[0,0],{i:1,j:0},1024).size,0);
});

test('save reload retains legacy and deterministic streamed fixture IDs with a bounded guard',()=>{
  const ids=replicaStreetSaveIds(anchors);
  assert.ok(ids.size>1000&&ids.size<200_000);
  assert.ok(ids.has('replica-glow'));
  assert.ok(ids.has('replica-street/blaster/0'));
  assert.ok(ids.has('replica-street/blaster/31'));
  assert.ok(!ids.has('replica-street/shop/20001'));
  assert.ok(!ids.has('replica-street/door/1'));
  assert.ok(!ids.has('replica-street/shop/-1'));
});

test('nearby cells own only live fixtures and keep stable colliders while standing still or streaming a neighbor',()=>{
  const world = new Scene(), navigation = neighborhood();
  const stream = {manifest:{origin:[0,0],size:1024,tiles:[tile]}, tiles:new Map([[tile.id,{data:navigation}]]), tileVersion:0};
  const installed=new Set();
  const physics={refreshes:0,addStreetFixture(){const collider={};installed.add(collider);return collider;},
    removeStreetFixture(collider){assert.ok(installed.delete(collider));},refreshStreetFixtures(){this.refreshes++;}};
  // StreetMischiefView rasterizes original vendor signs onto canvas in production.
  const oldDocument=globalThis.document;
  globalThis.document={createElement(){return {getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})};}};
  try{
    let allowed=false, roomForNewProps=true;
    const network = new ReplicaStreetNetwork(world,stream,()=>12,()=>allowed,anchors,()=>roomForNewProps);
    const camera={position:{x:60,z:8}};
    const used=new Set();
    network.attachCollisions(physics);
    network.update(camera,true,used,0,camera.position);
    assert.equal(network.props.length,anchors.length);
    assert.equal(installed.size,0);
    allowed=true;
    stream.tileVersion++;
    network.update(camera,true,used,.1,camera.position);
    assert.ok(installed.size>0);
    assert.ok(network.props.length>anchors.length);
    const pickup=network.props.find(prop=>prop.id.startsWith('replica-street/')&&prop.kind==='blaster');
    assert.ok(pickup);
    assert.equal(network.nearest(pickup.x,pickup.z,used)?.id,pickup.id);
    used.add(pickup.id);
    assert.equal(network.nearest(pickup.x,pickup.z,used),null);
    const refreshes=physics.refreshes;
    network.update(camera,true,used,.2,camera.position);
    assert.equal(physics.refreshes,refreshes);
    roomForNewProps=false;
    stream.tileVersion++;
    network.update(camera,true,used,.25,camera.position);
    assert.equal(physics.refreshes,refreshes,'installed fixtures are not tested against themselves');
    network.update(camera,false,used,.3);
    assert.equal(network.props.length,anchors.length);
    assert.equal(installed.size,0);
    roomForNewProps=true;
    network.update(camera,true,used,.4,camera.position);
    assert.equal(network.nearest(pickup.x,pickup.z,used),null);
    network.dispose();
    assert.equal(installed.size,0);
    assert.equal(world.children.length,0);
  }finally{globalThis.document=oldDocument;}
});

test('a blocked pickup falls back deterministically and keeps its save ID on tile updates and reentry',()=>{
  const navigation={...empty, roads:[road([0,0],[123,0])],
    sidewalks:Array.from({length:11},(_,i)=>sidewalk(501+i,4+i*10))};
  const fixtures=replicaStreetCells(navigation,[0,0],tile,1024,true).get('0_0');
  const options=fixtures.filter(prop=>prop.kind==='blaster');
  assert.equal(options.length,5);
  const [primary,fallback]=options;
  const camera={position:{x:55,z:8}};
  const stream={manifest:{origin:[0,0],size:1024,tiles:[tile]},tiles:new Map([[tile.id,{data:navigation}]]),tileVersion:0};
  let primaryBlocked=true;
  const available=(x,z)=>!primaryBlocked||distance({x,z},primary)>.05;
  const oldDocument=globalThis.document;
  globalThis.document={createElement(){return {getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})};}};
  try{
    const network=new ReplicaStreetNetwork(new Scene(),stream,()=>12,()=>true,[],available);
    const pickedUp = new Set([fallback.id]);
    network.update(camera,true,new Set(),0);
    assert.equal(network.props.find(prop=>prop.kind==='blaster')?.id,fallback.id);
    primaryBlocked=false;
    stream.tileVersion++;
    network.update(camera,true,pickedUp,1);
    assert.equal(network.props.find(prop=>prop.kind==='blaster')?.id,fallback.id);
    network.update(camera,false,pickedUp,2);
    network.update(camera,true,pickedUp,3);
    assert.equal(network.props.find(prop=>prop.kind==='blaster')?.id,fallback.id);
    assert.equal(network.nearest(fallback.x,fallback.z,pickedUp),null);
    network.dispose();
    const reload=new ReplicaStreetNetwork(new Scene(),stream,()=>12,()=>true,[],available);
    reload.update(camera,true,pickedUp,4);
    assert.equal(reload.props.find(prop=>prop.kind==='blaster')?.id,fallback.id);
    reload.dispose();
  }finally{globalThis.document=oldDocument;}
});

test('staged replica navigation distributes fictional carts and pickups beyond their original block',async t=>{
  const base=new URL('../public/replica/v1/',import.meta.url);
  let manifest;
  try{manifest=JSON.parse(await readFile(new URL('manifest.json',base),'utf8'));}
  catch(error){if(error.code==='ENOENT')return t.skip('Replica archive not staged');throw error;}
  const inspect=['0_-1','-2_4','1_0','-5_4','0_-3','2_1'];
  for(const id of inspect){
    const tile=manifest.tiles.find(tile=>tile.id===id);
    assert.ok(tile);
    const navigation=JSON.parse(await readFile(new URL(tile.data,base),'utf8'));
    const cells=replicaStreetCells(navigation,manifest.origin,tile,manifest.size);
    const props=[...cells.values()].flat();
    assert.ok(cells.size>=4,`${id}: ${cells.size} street cells`);
    assert.ok(props.some(prop=>prop.kind==='blaster'),`${id}: blaster pickup`);
    assert.ok(props.some(prop=>prop.kind==='shop'),`${id}: fictional shop`);
    assert.ok(props.every(prop=>replicaStreetSaveIds([]).has(prop.id)),`${id}: all props can persist on reload`);
    if(id==='0_-1'){
      const options=replicaStreetCells(navigation,manifest.origin,tile,manifest.size,true).get('5_-3');
      const pickups=options.filter(prop=>prop.kind==='blaster');
      assert.equal(pickups[0].id,'replica-street/blaster/14077');
      assert.equal(pickups.length,4,'8th Street retains its original first choice and has three additional sidewalks');
    }
  }
});
