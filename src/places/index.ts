// Round three, Package C. Bentonville places: Momentary, 8th Street Market,
// museum grounds, Coler trailhead, Greenway, Walton strip, Main Street.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Each place is merged code geometry in at
// most six draws (kit.ts), shown within 320 m; text and art come from one
// run-time canvas atlas (atlas.ts, 1024 px Medium, 2048 px High and Ultra).
import * as T from 'three';
import type {RealismBudget} from '../core/graphics';
import type {SolidHandle,WorldContext,WorldFrame,WorldModule} from '../core/realismHooks';
import {registerRoadLight} from '../world/roadLights';
import {buildAtlas,type Atlas} from './atlas';
import {buildMarket,buildMomentary,type BuildContext} from './arts';
import {Kit,blinkMaterial,disposeSignMaterial,kitMeshes,placeMaterials,placeUniforms} from './kit';
import {placeCentres,placements,showRange,type PlaceId} from './layout';
import {buildColer,buildGreenway,buildMainStreet,buildMuseum,buildWalton} from './regional';

type Built={id:PlaceId;group:T.Group;draws:number;triangles:number};
const builders:Record<PlaceId,(k:Kit,c:BuildContext)=>void>={
  momentary:buildMomentary,market:buildMarket,museum:buildMuseum,coler:buildColer,
  greenway:buildGreenway,walton:buildWalton,mainStreet:buildMainStreet,
};
const order:PlaceId[]=['momentary','market','museum','coler','greenway','walton','mainStreet'];

export function createPlaces(context:WorldContext):WorldModule{
  const root=new T.Group();root.name='places';root.visible=false;
  context.scene.add(root);
  let level=0,atlasSize=0,atlas:Atlas|undefined,built:Built[]=[],solids:SolidHandle[]=[];
  let lightsRegistered=false,shown=0,night=0;
  // Terrain height without roofs (sampled before this module's solids exist).
  const ground=(x:number,z:number)=>context.ground(x,z,1.2);

  function clear(){
    for(const b of built){root.remove(b.group);b.group.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()})}
    built=[];
    for(const s of solids)s.remove();
    solids=[];
  }

  function rebuild(nextLevel:number,nextAtlas:number){
    clear();
    if(atlas&&(atlas.size!==nextAtlas||!nextLevel)){disposeSignMaterial(atlas.texture);atlas.texture.dispose();atlas=undefined}
    level=nextLevel;atlasSize=nextAtlas;
    if(!level)return;
    atlas??=buildAtlas(atlasSize);
    const materials=placeMaterials(atlas.texture);
    const lights:[number,number,number,number][]=[];
    const ctx:BuildContext={ground,atlas,light:(x,z,h,color)=>lights.push([x,z,h,color])};
    for(const id of order){
      const kit=new Kit(level);
      builders[id](kit,ctx);
      const meshes=kitMeshes(kit,materials,id);
      const group=new T.Group();group.name=`places/${id}`;
      let triangles=0;
      for(const m of meshes){group.add(m);triangles+=m.geometry.attributes.position.count/3}
      root.add(group);
      built.push({id,group,draws:meshes.length,triangles});
    }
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
      if(!level||!frame.outdoor){root.visible=false;return}
      root.visible=true;
      night=frame.night;
      placeUniforms.night.value=Math.min(1,Math.max(0,(frame.night-.08)*1.6));
      blinkMaterial.color.setScalar(Math.sin(frame.time*Math.PI*2.2)>0?1:.12);
      const cam=frame.camera.position;
      shown=0;
      for(const b of built){
        const c=placeCentres[b.id];
        const visible=Math.hypot(cam.x-c.x,cam.z-c.z)<showRange+c.radius;
        b.group.visible=visible;
        if(visible)shown++;
      }
    },
    stats(){
      const s:Record<string,number|boolean|string>={level,atlas:atlasSize,places:built.length,shown,solids:solids.length,night:+night.toFixed(2)};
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
