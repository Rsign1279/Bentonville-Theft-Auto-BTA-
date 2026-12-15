// Mission/story parity for the Bentonville replica. Pure logic assertions run always; the
// archive-backed placement assertions skip cleanly when public/replica/v1 is not staged.
import {strict as assert} from 'node:assert'
import {existsSync,readFileSync} from 'node:fs'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import RAPIER from '@dimforge/rapier3d-compat'
import {build} from 'esbuild'

const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {REPLICA_DETOUR_MAP,REPLICA_REGIONAL_SITES,projectReplicaPoint,REPLICA_CONTACT_POSES} from './src/world/replicaAnchors';
      export {DETOUR_MISSIONS,DETOUR_STORIES} from './src/systems/detour/missions';
      export {DetourCampaign} from './src/systems/detour/campaign';
      export {decodeDetour,missionsFor} from './src/systems/detour/save';
      export {DETOUR_STORY_IDS} from './src/systems/detour/storyCatalog';
      export {CHAPTER_HOOKS,selectChapterHooks} from './src/systems/detour/chapterHooks';
      export {DETOUR_NAMES,DETOUR_DIALOGUE} from './src/systems/detour/dialogue';
      export {detourCastLook} from './src/systems/detour/castLooks';
      export {selectDetourProfiles} from './src/systems/detour/profiles';
      export {REPLICA_STREET_JOBS} from './src/world/replicaStreetJobs';
      export {streetJobs} from './src/systems/streetJobs';
      export {replicaContracts,replicaRace} from './src/world/replicaContracts';
      export {raceModes} from './src/systems/remasterRaces';
      export {RegionalStory,regionalSequels,regionalStorySites,regionalSequelSites} from './src/systems/regionalStory';
      export {campuses} from './src/world/campuses';
      export {decodeCollision,sampleWater} from './src/world/BentonvilleStream';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url)),
  },
  bundle:true,write:false,format:'esm',platform:'node',
  plugins:[{name:'shared-rapier',setup(bundler){
    bundler.onResolve({filter:/^@dimforge\/rapier3d-compat$/},({path})=>({path:import.meta.resolve(path),external:true}))
  }}],
})
const M=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
const {REPLICA_DETOUR_MAP:map,DETOUR_MISSIONS,DETOUR_STORIES,DetourCampaign,decodeDetour,missionsFor,DETOUR_STORY_IDS,
  CHAPTER_HOOKS,selectChapterHooks,DETOUR_NAMES,DETOUR_DIALOGUE,detourCastLook,selectDetourProfiles,REPLICA_STREET_JOBS,
  streetJobs,replicaContracts,replicaRace,raceModes,RegionalStory,regionalSequels,regionalStorySites,regionalSequelSites,
  REPLICA_REGIONAL_SITES,projectReplicaPoint,REPLICA_CONTACT_POSES,campuses,decodeCollision,sampleWater}=M

const archive=new URL('../public/replica/v1/',import.meta.url)
const staged=existsSync(new URL('manifest.json',archive))
const read=path=>readFileSync(new URL(path,archive))

// Every mission, by id, in play order.
const missions=[...DETOUR_MISSIONS.map((mission,index)=>({story:'detour',index,mission})),
  ...DETOUR_STORY_IDS.filter(id=>id!=='detour').map(story=>({story,index:0,mission:DETOUR_STORIES[story][0]}))]

function stepPlaces(step,out){
  if('place' in step&&step.place)out.add(step.place)
  if('route' in step)step.route.forEach(id=>out.add(id))
  if(step.kind==='parallel')[...step.raul,...step.samantha].forEach(inner=>stepPlaces(inner,out))
  for(const effect of step.effects??[]){
    if(effect.vehicle&&effect.at)out.add(effect.at)
    if(effect.place)out.add(effect.place.at)
  }
}
function missionPlaces(mission){
  const out=new Set()
  if(mission.startAt)out.add(mission.startAt)
  Object.values(mission.placements??{}).forEach(id=>out.add(id))
  mission.steps.forEach(step=>stepPlaces(step,out))
  return out
}
function npcNames(step,out){
  if(step.kind==='talk')out.add(step.npc)
  if(step.kind==='parallel')[...step.raul,...step.samantha].forEach(inner=>npcNames(inner,out))
}

test('every mission, side story and ending starts on replica anchors and runs through the pure campaign', ()=>{
  assert.equal(DETOUR_MISSIONS.length,9)
  assert.deepEqual(Object.keys(DETOUR_STORIES).sort(),['a-map-for-the-rain','signal-at-sundown'])
  for(const {story,index,mission} of missions){
    const places=missionPlaces(mission)
    for(const id of places){
      const at=map.places[id]
      assert.ok(at&&Number.isFinite(at.x)&&Number.isFinite(at.z),`${mission.id}: place ${id} is anchored in the replica`)
    }
    const start=mission.startAt??mission.steps[0].place
    assert.ok(map.places[start],`${mission.id}: start place ${start}`)
    // Not running: the HUD offers the start marker at the replica anchor.
    const campaign=new DetourCampaign({version:1,story,mode:'on',mission:index,step:0,running:false},story,map)
    assert.equal(campaign.mission.id,mission.id)
    const view=campaign.view()
    assert.equal(view.kind,'start',mission.id)
    assert.ok(view.target,`${mission.id}: start target`)
    if(mission.startAt)assert.deepEqual([view.target.x,view.target.z],[map.places[start].x,map.places[start].z])
    // Standing at the target starts the mission and places the controlled lead on the replica.
    const events=campaign.interact({x:view.target.x,z:view.target.z,yaw:0,health:100,vehicle:null})
    assert.equal(campaign.state.running,true,`${mission.id} starts`)
    assert.ok(events.some(event=>event.type==='teleport'&&event.lead===campaign.controlledLead),`${mission.id} teleports the lead`)
    for(const event of events.filter(e=>e.type==='teleport')){
      assert.ok(Number.isFinite(event.x)&&Number.isFinite(event.z))
      assert.ok(event.x>-10136&&event.x<5267&&event.z>-8408&&event.z<10920,`${mission.id} teleport in replica bounds`)
      assert.ok(Math.hypot(event.x-map.places[start].x,event.z-map.places[start].z)<1500)
    }
    // The fixture path (used by browser verifiers) enters the same mission.
    const fixture=new DetourCampaign(undefined,story,map)
    fixture.fixture(index)
    assert.equal(fixture.state.running,true)
    assert.equal(fixture.mission.id,mission.id)
    assert.ok(fixture.view().target||fixture.view().kind==='beat',`${mission.id}: first objective has a target`)
  }
})

test('both endings are reachable on the replica map', ()=>{
  for(const ending of ['keys','bill']){
    const campaign=new DetourCampaign(undefined,'detour',map)
    campaign.start()
    for(let turn=0;turn<450&&campaign.view().kind!=='complete';turn++){
      const view=campaign.view(),target=view.target??map.places.garage
      const actor={x:target.x,z:target.z,yaw:0,health:100,
        vehicle:view.vehicle==='van'||view.vehicle==='loaner'?view.vehicle:view.vehicle==='vehicle'?'other':null}
      const wanted=ending==='bill'?{'van-check':'Let Maya check the van','lot-choice':'Take the service exit'}[view.stepId]:undefined
      const pick=wanted?view.options.findIndex(option=>option===wanted):0
      if(view.options.length)campaign.choose(pick<0?0:pick,actor)
      else if(view.dialogue?.canContinue)campaign.choose(0,actor)
      else if(view.kind==='switch')campaign.switchLead(actor)
      else if(['talk','beat','start'].includes(view.kind))campaign.interact(actor)
      else campaign.update(.1,actor)
    }
    assert.equal(campaign.view().kind,'complete')
    assert.equal(campaign.state.ending,ending)
  }
})

test('five chapter hooks unlock after mission nine for a replica save', ()=>{
  assert.equal(CHAPTER_HOOKS.length,5)
  assert.deepEqual(selectChapterHooks({version:1,mission:8,hooks:[]}),[])
  assert.equal(selectChapterHooks({version:1,mission:9}).length,5)
  const finished=decodeDetour({version:1,story:'detour',mode:'on',mission:9,step:0},'detour',map)
  assert.deepEqual(finished.hooks,CHAPTER_HOOKS.map(hook=>hook.id))
  const view=new DetourCampaign(finished,'detour',map).view()
  assert.equal(view.kind,'complete')
})

test('every named Detour character is placed, dressed and profiled in replica mode', ()=>{
  const spoken=new Set()
  for(const {mission} of missions)mission.steps.forEach(step=>npcNames(step,spoken))
  const cast=selectDetourProfiles({version:1,story:'detour',mission:9}).cast
  const profiled=new Set(cast.map(person=>person.name))
  for(const name of Object.values(DETOUR_NAMES)){
    if(['Square Lights Weekend','Torres Repair','Crestline Staging','Rosa’s Tamales','Hollis Kettle Corn','Ozark Honey Co.'].includes(name))continue
    assert.ok(profiled.has(name),`${name} has a profile`)
    if(!['Raul','Samantha'].includes(name))assert.ok(detourCastLook(name),`${name} has a cast look`)
  }
  for(const name of spoken)assert.ok(profiled.has(name)||['Raul','Samantha'].includes(name),`${name} is in the cast`)
  for(const {mission} of missions)for(const step of mission.steps){
    const check=inner=>{
      if(inner.kind==='talk'){
        assert.ok(map.places[inner.place],`${inner.npc} stands at ${inner.place} in the replica`)
        assert.ok(DETOUR_DIALOGUE[inner.dialogue]?.length,`${inner.npc}: dialogue ${inner.dialogue}`)
      }
      if(inner.kind==='parallel')[...inner.raul,...inner.samantha].forEach(check)
    }
    check(step)
  }
})

test('the regional relay and its three follow-up contracts run on replica sites', ()=>{
  assert.deepEqual(Object.keys(REPLICA_REGIONAL_SITES.story).sort(),Object.keys(regionalStorySites).sort())
  assert.deepEqual(Object.keys(REPLICA_REGIONAL_SITES.sequel).sort(),Object.keys(regionalSequelSites).sort())
  const story=new RegionalStory(REPLICA_REGIONAL_SITES)
  const stand=(site,extra={})=>({x:site.x,z:site.z,cash:5000,stars:0,onFoot:true,...extra})
  const legacy=new RegionalStory()
  assert.notDeepEqual(story.view(stand(REPLICA_REGIONAL_SITES.story.square)).target,legacy.view(stand(regionalStorySites.square)).target)
  let guard=0
  while(!story.view(stand({x:0,z:0})).complete||story.view(stand({x:0,z:0})).ongoing&&guard<40){
    guard++
    const view=story.view(stand({x:0,z:0}))
    if(view.complete&&!view.ongoing)break
    const target=view.target
    assert.ok(target,'target exists')
    assert.ok(Math.abs(target.x)>100,'target is a replica coordinate')
    const lead=view.objective.includes('Rowan')?'rowan':view.objective.includes('Drew')?'drew':story.lead.id
    while(story.lead.id!==lead)story.switchLead(100)
    const result=story.interact(stand(target))
    assert.ok(result&&result.kind!=='blocked',`${view.title}: ${result?.text}`)
  }
  const done=story.view(stand({x:0,z:0}))
  assert.equal(done.contractsDone,regionalSequels.length)
  assert.equal(done.complete,true)
})

test('street jobs keep their ids and categories with replica checkpoints', ()=>{
  assert.deepEqual(REPLICA_STREET_JOBS.map(job=>job.id),streetJobs.map(job=>job.id))
  for(const job of REPLICA_STREET_JOBS){
    const legacy=streetJobs.find(entry=>entry.id===job.id)
    assert.equal(job.category,legacy.category)
    assert.equal(job.stages.length,legacy.stages.length)
    for(const stage of job.stages)if(stage.kind!=='escape')assert.ok(stage.point.x>0||stage.point.x<0)
  }
})

test('Bentonville Community Center, High School and West High exist in the original world', ()=>{
  for(const [id,name] of [['commons','Bentonville Community Center'],['tigers','Bentonville High School'],['wolverines','Bentonville West High School']]){
    assert.equal(campuses[id]?.name,name)
    assert.ok(Number.isFinite(campuses[id].entrance.x)&&Number.isFinite(campuses[id].entrance.z))
  }
})

test('Bentonville Community Center, High School and West High exist in the replica', {skip:!staged},()=>{
  const manifest=JSON.parse(read('manifest.json'))
  for(const [needle,id] of [['Bentonville Community Center',17339],['Bentonville High School',10],['Bentonville West High School',17412]]){
    const landmark=manifest.landmarks.find(entry=>entry.name.startsWith(needle))
    assert.ok(landmark,needle)
    assert.equal(landmark.id,id)
    const [x,,z]=landmark.point
    const tile=manifest.tiles.find(({bounds:[x0,,z0,x1,,z1]})=>x>=x0&&x<=x1&&z>=z0&&z<=z1)
    assert.ok(tile,`${needle} sits in a staged tile`)
    const door=JSON.parse(read(tile.data)).doors.find(entry=>entry.id===id)
    assert.ok(door,`${needle} has an entry door`)
  }
})

// ---------------------------------------------------------------------------------------------
// Archive-backed placement: dry ground, floor, free of solids, and reachable on the navigation.
// ---------------------------------------------------------------------------------------------

function spots(manifest){
  const list=[],add=(group,id,x,z,mode)=>list.push({group,id,x,z,mode,key:`${group}:${id}`})
  const used=new Map()
  for(const {mission} of missions)for(const id of missionPlaces(mission)){
    used.set(id,[...(used.get(id)??[]),mission.id])
  }
  const driving=new Set()
  const scan=step=>{
    if(step.kind==='drive')step.route.forEach(id=>driving.add(id))
    if(step.kind==='parallel')[...step.raul,...step.samantha].forEach(scan)
  }
  missions.forEach(({mission})=>mission.steps.forEach(scan))
  const startIds=new Set(missions.flatMap(({mission})=>[mission.startAt,...Object.values(mission.placements??{})]).filter(Boolean))
  for(const [id,at] of Object.entries(map.places)){
    if(!used.has(id))continue
    add(startIds.has(id)?'mission-start':'mission-place',id,at.x,at.z,driving.has(id)?'drive':'foot')
  }
  for(const job of REPLICA_STREET_JOBS){
    job.stages.forEach((stage,index)=>{
      if(stage.kind==='escape')return
      add('street-job',`${job.id}#${index}`,stage.point.x,stage.point.z,stage.ride==='motor'||stage.ride==='assignment'?'drive':'foot')
    })
    if(job.assignment)add('street-job',`${job.id}#park`,job.assignment.point.x,job.assignment.point.z,'drive')
  }
  const activity=replicaContracts(()=>0)
  for(const [id,at] of Object.entries(activity.starts))add('contract',`start-${id}`,at.x,at.z,'foot')
  for(const id of ['board','carPark','bikePark','market','receiver','getawayPark','parking'])add('contract',id,activity[id].x,activity[id].z,['carPark','getawayPark','parking'].includes(id)?'drive':'foot')
  for(const [id,at] of Object.entries(activity.doors))add('contract',`door-${id}`,at.x,at.z,'foot')
  activity.gates.forEach((at,index)=>add('contract',`gate-${index}`,at.x,at.z,'foot'))
  for(const mode of ['sprint','circuit','drift']){
    const route=replicaRace(mode)
    add('race',`${mode}-start`,route.start.x,route.start.z,mode==='sprint'?'foot':'drive')
    route.points.forEach((at,index)=>add('race',`${mode}-${index}`,at.x,at.z,mode==='sprint'?'foot':'drive'))
  }
  for(const [id,at] of Object.entries(REPLICA_REGIONAL_SITES.story))add('regional-story',id,at.x,at.z,'foot')
  for(const [id,at] of Object.entries(REPLICA_REGIONAL_SITES.sequel))add('regional-story',id,at.x,at.z,'foot')
  // Phone contacts (src/game.ts contactsAt) stand at the projected legacy markers.
  for(const [id,x,z] of [['maren',4,27],['tobias',73,81],['june',418,-641],['rae',151,176]]){
    const at=REPLICA_CONTACT_POSES[id]??projectReplicaPoint({x,z});add('contact',id,at.x,at.z,'foot')
  }
  for(const landmark of manifest.landmarks)if(/High School|Community Center/.test(landmark.name))add('landmark',landmark.name,landmark.point[0],landmark.point[2],'foot')
  return list
}

function pointSegment(x,z,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=dx*dx+dz*dz
  const t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length)):0
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)
}

async function analyse(){
  const manifest=JSON.parse(read('manifest.json'))
  const list=spots(manifest)
  const navigation=new Map()
  for(const tile of manifest.tiles)navigation.set(tile.id,JSON.parse(read(tile.data)))
  const inTile=(tile,x,z,margin)=>{const [x0,,z0,x1,,z1]=tile.bounds;return x>=x0-margin&&x<=x1+margin&&z>=z0-margin&&z<=z1+margin}

  // Walkable/drivable graph: road and sidewalk segments joined where their ends meet.
  const segments=[]
  for(const tile of manifest.tiles){
    const data=navigation.get(tile.id)
    for(const road of data.roads)segments.push({a:road.a,b:road.b,kind:'road'})
    for(const walk of data.sidewalks)segments.push({a:walk.a,b:walk.b,kind:'sidewalk'})
  }
  const parent=segments.map((_,index)=>index)
  const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
  const cell=10,grid=new Map()
  const key=(x,z)=>`${Math.floor(x/cell)}:${Math.floor(z/cell)}`
  segments.forEach((segment,index)=>{
    for(const end of [segment.a,segment.b]){
      const k=key(end[0],end[1])
      grid.set(k,[...(grid.get(k)??[]),{index,end}])
    }
  })
  segments.forEach((segment,index)=>{
    for(const end of [segment.a,segment.b]){
      const cx=Math.floor(end[0]/cell),cz=Math.floor(end[1]/cell)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const other of grid.get(`${cx+i}:${cz+j}`)??[]){
        if(Math.hypot(other.end[0]-end[0],other.end[1]-end[1])<=8)parent[find(index)]=find(other.index)
      }
    }
  })
  const squareWalk=segments.findIndex(({a,b})=>pointSegment(553.475,-905.425,a,b)<1)
  const home=find(squareWalk)
  const segmentGrid=new Map()
  segments.forEach((segment,index)=>{
    const steps=Math.max(1,Math.ceil(Math.hypot(segment.b[0]-segment.a[0],segment.b[1]-segment.a[1])/20))
    for(let s=0;s<=steps;s++){
      const x=segment.a[0]+(segment.b[0]-segment.a[0])*s/steps,z=segment.a[1]+(segment.b[1]-segment.a[1])*s/steps
      const k=key(x,z)
      const bucket=segmentGrid.get(k)??[];bucket.push(index);segmentGrid.set(k,bucket)
    }
  })
  const nearest=(x,z)=>{
    let best={distance:Infinity,main:false}
    for(let ring=0;ring<=5;ring++){
      for(let i=-ring;i<=ring;i++)for(let j=-ring;j<=ring;j++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue
        for(const index of segmentGrid.get(`${Math.floor(x/cell)+i}:${Math.floor(z/cell)+j}`)??[]){
          const distance=pointSegment(x,z,segments[index].a,segments[index].b)
          const main=find(index)===home
          if(main&&distance<best.distance||!best.main&&distance<best.distance)best={distance,main,kind:segments[index].kind}
        }
      }
      if(best.main&&best.distance<=ring*cell)break
    }
    return best
  }

  await RAPIER.init()
  const world=new RAPIER.World({x:0,y:0,z:0})
  const loaded=new Set(),surface=new Set()
  const load=tile=>{
    if(loaded.has(tile.id))return
    loaded.add(tile.id)
    const bytes=read(tile.collision)
    const shapes=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),tile.ranges)
    for(const [kind,{points,faces}] of shapes){
      if(!['terrain','roads','buildings','fixtures'].includes(kind))continue
      const collider=world.createCollider(RAPIER.ColliderDesc.trimesh(points,faces))
      if(kind==='terrain'||kind==='roads')surface.add(collider.handle)
    }
  }
  const results=[]
  try{
    for(const spot of list){
      const tiles=manifest.tiles.filter(tile=>inTile(tile,spot.x,spot.z,4))
      const row={...spot,tile:tiles.length>0}
      tiles.forEach(load)
      if(!tiles.length){results.push(row);continue}
      world.step()
      const hit=world.castRay(new RAPIER.Ray({x:spot.x,y:400,z:spot.z},{x:0,y:-1,z:0}),600,false,
        undefined,undefined,undefined,undefined,collider=>surface.has(collider.handle))
      row.floor=hit?400-hit.timeOfImpact:undefined
      if(row.floor!==undefined){
        const radius=spot.mode==='drive'?.9:.3
        const body=new RAPIER.Cylinder(.8,radius)
        row.blocked=world.intersectionWithShape({x:spot.x,y:row.floor+.95,z:spot.z},{x:0,y:0,z:0,w:1},body,
          undefined,undefined,undefined,undefined,collider=>!surface.has(collider.handle))!==null
        const roof=world.castRay(new RAPIER.Ray({x:spot.x,y:row.floor+1.2,z:spot.z},{x:0,y:1,z:0}),30,false,
          undefined,undefined,undefined,undefined,collider=>!surface.has(collider.handle))
        row.roofed=roof!==null
        row.water=tiles.some(tile=>navigation.get(tile.id).water.some(body=>{
          const sample=sampleWater(body,spot.x,spot.z)
          return sample&&row.floor<=sample.surface+.25&&row.floor>=sample.bed-.5
        }))
      }
      row.reach=nearest(spot.x,spot.z)
      results.push(row)
    }
  }finally{world.free()}
  return results
}

let analysisPromise
const analysed=()=>analysisPromise??=analyse()

test('every mission, job, contract, race, regional and school start is dry, supported, clear and reachable on the replica', {skip:!staged,timeout:600000},async()=>{
  const rows=await analysed()
  assert.ok(rows.length>100)
  const problems=[]
  for(const row of rows){
    if(!row.tile){problems.push(`${row.key}: no staged tile at ${row.x},${row.z}`);continue}
    if(row.floor===undefined)problems.push(`${row.key}: no streamed floor support`)
    if(row.water)problems.push(`${row.key}: in a water prism`)
    if(row.group==='landmark')continue
    if(row.blocked)problems.push(`${row.key}: overlaps a building/fixture solid`)
    const limit=row.group==='race'&&row.id.startsWith('sprint')?45:row.mode==='drive'?40:30
    if(!(row.reach.distance<=limit))problems.push(`${row.key}: ${row.reach.distance.toFixed(1)} m from nearest road/sidewalk`)
    else if(!row.reach.main)problems.push(`${row.key}: nearest road/sidewalk is not connected to the Square network`)
  }
  assert.deepEqual(problems,[])
})

test('foot-start markers are not roofed inside a building footprint', {skip:!staged,timeout:600000},async()=>{
  const rows=await analysed()
  const roofed=rows.filter(row=>row.roofed&&row.mode==='foot'&&row.group!=='landmark'&&row.group!=='contract').map(row=>row.key)
  assert.deepEqual(roofed,[])
})
