// Round three, Package C. Bentonville places: Momentary, 8th Street Market,
// museum grounds, Coler trailhead, Greenway, Walton strip, Main Street.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Each place is merged code geometry in at
// most six draws (kit.ts), shown within 320 m; text and art come from one
// run-time canvas atlas (atlas.ts, 1024 px Medium, 2048 px High and Ultra).
// Round seven: street props come from the Sculta-authored public/props/props.glb
// once it loads (glbProps.ts); the place meshes are rebuilt then, with the same
// buckets and so the same draws, and props swap LOD0/LOD1 at 40 m. Solids and
// lights are left alone by that rebuild.
import * as T from 'three';
import type {RealismBudget} from '../core/graphics';
import type {SolidHandle,WorldContext,WorldFrame,WorldModule} from '../core/realismHooks';
import {registerRoadLight} from '../world/roadLights';
import {buildAtlas,type Atlas} from './atlas';
import {buildMarket,buildMomentary,type BuildContext} from './arts';
import {attachPropLods,loadPropPack,propPack,propStatus,type PropLods} from './glbProps';
import {Kit,blinkMaterial,disposeSignMaterial,kitMeshes,placeMaterials,placeUniforms} from './kit';
import {placeCentres,placements,showRange,type PlaceId} from './layout';
import {buildColer,buildGreenway,buildMainStreet,buildMuseum,buildWalton} from './regional';

type Built={id:PlaceId;group:T.Group;draws:number;triangles:number;lods?:PropLods};
const builders:Record<PlaceId,(k:Kit,c:BuildContext)=>void>={
  momentary:buildMomentary,market:buildMarket,museum:buildMuseum,coler:buildColer,
  greenway:buildGreenway,walton:buildWalton,mainStreet:buildMainStreet,
};
const order:PlaceId[]=['momentary','market','museum','coler','greenway','walton','mainStreet'];

export function createPlaces(context:WorldContext):WorldModule{
  const root=new T.Group();root.name='places';root.visible=false;
  context.scene.add(root);
  let level=0,atlasSize=0,atlas:Atlas|undefined,built:Built[]=[],solids:SolidHandle[]=[];
  let lightsRegistered=false,shown=0,night=0,propsBuilt=false,lastCam:T.Vector3|undefined;
  // Terrain height without roofs (sampled before this module's solids exist).
  // The rebuild after the prop pack arrives runs with the solids in place, so
  // it reuses the heights sampled by the first (box) build of the same level.
  const groundCache=new Map<string,number>();
  const ground=(x:number,z:number)=>{
    const key=`${x},${z}`,hit=groundCache.get(key);
    if(hit!==undefined)return hit;
    const y=context.ground(x,z,1.2);
    if(!solids.length)groundCache.set(key,y);
    return y;
  };

  function clearMeshes(){
    for(const b of built){root.remove(b.group);b.group.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()})}
    built=[];
  }
  function clear(){
    clearMeshes();
    for(const s of solids)s.remove();
    solids=[];
  }

  /** Builds one place's meshes (props from the pack if it is loaded, boxes otherwise). */
  function buildPlace(id:PlaceId,atlasNow:Atlas,light:BuildContext['light']):Built{
    const kit=new Kit(level);
    builders[id](kit,{ground,atlas:atlasNow,light});
    const meshes=kitMeshes(kit,placeMaterials(atlasNow.texture),id);
    const lods=attachPropLods(kit,meshes);
    const group=new T.Group();group.name=`places/${id}`;
    for(const m of meshes)group.add(m);
    const b:Built={id,group,draws:meshes.length,triangles:0,lods};
    if(lods&&lastCam)lods.update(lastCam.x,lastCam.z);
    b.triangles=drawnTriangles(b);
    return b;
  }
  function buildMeshes(){
    const lights:[number,number,number,number][]=[];
    if(!atlas)return lights;
    propsBuilt=!!propPack();
    rebuildQueue=[];
    for(const id of order){
      const b=buildPlace(id,atlas,(x,z,h,color)=>lights.push([x,z,h,color]));
      root.add(b.group);built.push(b);
    }
    return lights;
  }
  /** After the pack arrives: rebuild one place per frame (about 5-25 ms each), same buckets and draws. */
  let rebuildQueue:PlaceId[]=[];
  function rebuildNext(){
    const id=rebuildQueue.shift();
    if(!id||!atlas)return;
    const i=built.findIndex(b=>b.id===id);
    if(i<0)return;
    const old=built[i],next=buildPlace(id,atlas,()=>{});
    next.group.visible=old.group.visible;
    root.remove(old.group);old.group.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()});
    root.add(next.group);built[i]=next;
  }
  /** Triangles drawn now (an indexed prop mesh draws its draw range). */
  function drawnTriangles(b:Built){
    let n=0;
    for(const o of b.group.children){
      const g=(o as T.Mesh).geometry;
      n+=(g.index?Math.min(g.drawRange.count,g.index.count):g.attributes.position.count)/3;
    }
    return n;
  }

  function rebuild(nextLevel:number,nextAtlas:number){
    clear();
    groundCache.clear();
    if(atlas&&(atlas.size!==nextAtlas||!nextLevel)){disposeSignMaterial(atlas.texture);atlas.texture.dispose();atlas=undefined}
    level=nextLevel;atlasSize=nextAtlas;
    if(!level)return;
    atlas??=buildAtlas(atlasSize);
    const lights=buildMeshes();
    // The prop pack loads once, after the first box build; then the meshes are rebuilt.
    if(!propPack())void loadPropPack(context.baseUrl).then(pack=>{
      if(pack&&level&&!propsBuilt){propsBuilt=true;rebuildQueue=[...order]}
    });
    // Solids last, so ground() above sampled the bare terrain.
    for(const p of placements()){
      if(!p.solid||p.level>level)continue;
      solids.push(context.addSolid({x:p.x,z:p.z,w:p.w,d:p.d,h:p.h,yaw:p.yaw,shape:p.shape}));
    }
    if(!lightsRegistered){
      lightsRegistered=true;
      for(const [x,z,h,color] of lights)registerRoadLight(context.scene,x,z,h,color);
    }
  }

  const module={
    update(frame:WorldFrame){
      if(!level)return;
      if(rebuildQueue.length)rebuildNext();
      if(!frame.outdoor){root.visible=false;return}
      root.visible=true;
      night=frame.night;
      placeUniforms.night.value=Math.min(1,Math.max(0,(frame.night-.08)*1.6));
      blinkMaterial.color.setScalar(Math.sin(frame.time*Math.PI*2.2)>0?1:.12);
      const cam=frame.camera.position;
      (lastCam??=new T.Vector3()).copy(cam);
      shown=0;
      for(const b of built){
        const c=placeCentres[b.id];
        const visible=Math.hypot(cam.x-c.x,cam.z-c.z)<showRange+c.radius;
        b.group.visible=visible;
        if(visible){shown++;if(b.lods?.update(cam.x,cam.z))b.triangles=drawnTriangles(b)}
      }
    },
    stats(){
      const status=propStatus();
      const s:Record<string,number|boolean|string>={level,atlas:atlasSize,places:built.length,shown,solids:solids.length,night:+night.toFixed(2),
        props:status,loading:!!level&&status==='loading',rebuilding:rebuildQueue.length,propsNear:built.reduce((n,b)=>n+(b.lods?.near()??0),0),
        propLodSwaps:built.reduce((n,b)=>n+(b.lods?.swaps()??0),0)};
      for(const b of built){s[`${b.id}Draws`]=b.draws;s[`${b.id}Triangles`]=b.triangles}
      return s;
    },
    setBudget(budget:RealismBudget){
      const w=budget.tier>0?budget.world:undefined;
      const nextLevel=w?w.places:0,nextAtlas=w?w.placesAtlas||1024:0;
      if(nextLevel===level&&nextAtlas===atlasSize)return;
      rebuild(nextLevel,nextAtlas);
      root.visible=level>0;
    },
    dispose(){
      clear();context.scene.remove(root);
      if(atlas){disposeSignMaterial(atlas.texture);atlas.texture.dispose();atlas=undefined}
      level=0;
    },
  };
  module.setBudget(context.budget);
  return module;
}
