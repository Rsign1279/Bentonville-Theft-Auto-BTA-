// Round three, Package B. Light and sky: street lights beyond downtown (cobra heads on
// the arterials, the downtown globe post continued along Main Street and Central
// Avenue, a lamp at each 9 m junction), their ground pools and halos, the Medium+
// pool and headlight look, stars, moon, town glow, cumulus and the night exposure lift.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more.
import * as T from 'three';
import type {RealismBudget} from '../core/graphics';
import type {SolidHandle,WorldContext,WorldFrame,WorldModule} from '../core/realismHooks';
import {sunState} from '../core/sunState';
import {addRoadLights,setRoadLightStyle} from '../world/roadLights';
import {addStreakLamps} from '../world/props';
import {setVehicleBeamStyle} from '../world/vehicleBeams';
import {setFacadeWindowLight} from '../world/blockFacades';
import {cobraGeometry,haloMesh,poleMaterial,postGeometry} from './poles';
import {LampGrid,poleBudget,SolidPool} from './selection';
import {lamps,poleRadius,lampHeight,type LampSite} from './sites';
import {createSkyLayer} from './sky';
import {roomWindows} from './rooms';

type Night=Readonly<{exposureLift:number;poolGain:number;poolLift:number;beamGain:number;glow:number;halo:number}>;
/** Medium renders straight to the screen (display-space blending); High and Ultra to a linear HDR target. */
const looks:Record<'display'|'hdr',Night>={
  display:{exposureLift:-.08,poolGain:2.0,poolLift:.26,beamGain:.30,glow:1.6,halo:.55},
  hdr:{exposureLift:-.12,poolGain:7.0,poolLift:.22,beamGain:.19,glow:3.2,halo:1.1},
};
const exposureKey='__btaNightExposure';
const setExposureLift=(value:number|undefined)=>{(globalThis as Record<string,unknown>)[exposureKey]=value};

export function createNightLights(context:WorldContext):WorldModule{
  const {scene}=context;
  const grid=new LampGrid<LampSite>(lamps);
  const solidPool=new SolidPool(grid as LampGrid<{x:number;z:number}>);
  const solids=new Map<number,SolidHandle>();
  let tier=0,budget=poleBudget(0,0,0),look=looks.display;
  let built:ReturnType<typeof build>|null=null;
  let removeLights:(()=>void)|null=null;
  let drawn:number[]=[],halos=0,lastSelect={x:Infinity,z:Infinity,dx:0,dz:0,frames:0};
  // A waxing gibbous moon: the phase is fixed so the night sky reads the same in every session.
  const phase=.38;
  const frustum=new T.Frustum(),viewProjection=new T.Matrix4(),sphere=new T.Sphere(),forward=new T.Vector3();
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),scale=new T.Vector3(),position=new T.Vector3(),upAxis=new T.Vector3(0,1,0);
  const tint=new T.Color();
  const rooms=roomWindows();
  let roomScan=0;

  function build(){
    const cobraCap=96,postCap=96;
    const cobraMat=poleMaterial(0xffc27a),postMat=poleMaterial(0xffe8c4);
    const cobra=new T.InstancedMesh(cobraGeometry(),cobraMat,cobraCap);
    const post=new T.InstancedMesh(postGeometry(),postMat,postCap);
    for(const mesh of [cobra,post]){
      mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(mesh);
    }
    cobra.name='Street lights: cobra heads';post.name='Street lights: globe posts';
    const halo=haloMesh(cobraCap+postCap);
    const sky=createSkyLayer();
    sky.uniforms.moonPhase.value=phase;
    scene.add(halo.mesh,sky.mesh);
    return {cobra,post,cobraMat,postMat,halo,sky};
  }

  function attachLights(on:boolean){
    if(on&&!removeLights){
      const heads=lamps.map(l=>({x:l.headX,z:l.headZ,height:l.headY,color:l.color,yaw:l.yaw}));
      const pools=addRoadLights(scene,heads),streaks=addStreakLamps(heads);
      removeLights=()=>{pools();streaks()};
    }else if(!on&&removeLights){removeLights();removeLights=null}
  }

  function clearSolids(){
    for(const handle of solids.values())handle.remove();
    solids.clear();
    solidPool.reset();
  }

  function hide(){
    if(!built)return;
    built.cobra.visible=built.post.visible=built.halo.mesh.visible=built.sky.mesh.visible=false;
  }

  function select(frame:WorldFrame){
    const camera=frame.camera,{x,z}=camera.position;
    camera.getWorldDirection(forward);
    const moved=(x-lastSelect.x)**2+(z-lastSelect.z)**2,turned=forward.x*lastSelect.dx+forward.z*lastSelect.dz;
    if(moved<16&&turned>.997&&++lastSelect.frames<45)return false;
    lastSelect={x,z,dx:forward.x,dz:forward.z,frames:0};
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    drawn=grid.nearest(x,z,budget.range,budget.poles,(lamp)=>{
      sphere.center.set((lamp.x+lamp.headX)/2,lampHeight[lamp.kind]/2,(lamp.z+lamp.headZ)/2);
      sphere.radius=lampHeight[lamp.kind]*.6+2;
      return frustum.intersectsSphere(sphere);
    });
    return true;
  }

  function writeInstances(frame:WorldFrame){
    const b=built!;
    let cobras=0,posts=0;
    halos=0;
    const glowing=frame.night>.05;
    const haloArray=b.halo.halo.array as Float32Array,tintArray=b.halo.tint.array as Float32Array;
    for(const index of drawn){
      const lamp=lamps[index];
      const ground=context.ground(lamp.x,lamp.z,1.5);
      const size=lamp.kind==='corner'?.81:1;
      rotation.setFromAxisAngle(upAxis,lamp.yaw);
      scale.set(size,size,size);
      position.set(lamp.x,ground,lamp.z);
      matrix.compose(position,rotation,scale);
      if(lamp.kind==='post')b.post.setMatrixAt(posts++,matrix);
      else b.cobra.setMatrixAt(cobras++,matrix);
      if(glowing){
        const post=lamp.kind==='post';
        const headY=ground+(post?lampHeight.post+.17:lampHeight[lamp.kind]*size-.12);
        const headX=post?lamp.x:lamp.x+(lamp.headX-lamp.x)*size;
        const headZ=post?lamp.z:lamp.z+(lamp.headZ-lamp.z)*size;
        haloArray.set([headX,headY,headZ,post?.8:lamp.kind==='corner'?.95:1.2],halos*4);
        tint.setHex(lamp.color);
        tintArray.set([tint.r,tint.g,tint.b],halos*3);
        halos++;
      }
    }
    b.cobra.count=cobras;b.post.count=posts;
    b.cobra.instanceMatrix.needsUpdate=b.post.instanceMatrix.needsUpdate=true;
    b.halo.mesh.geometry.instanceCount=halos;
    b.halo.halo.needsUpdate=b.halo.tint.needsUpdate=true;
  }

  function updateSolids(frame:WorldFrame){
    const wanted=solidPool.update(frame.player.x,frame.player.z,budget.solids);
    if(!wanted)return;
    for(const [index,handle] of solids)if(!wanted.has(index)){handle.remove();solids.delete(index)}
    for(const index of wanted)if(!solids.has(index)){
      const lamp=lamps[index],r=poleRadius[lamp.kind];
      const h=lamp.kind==='post'?lampHeight.post:lampHeight[lamp.kind]*(lamp.kind==='corner'?.81:1);
      solids.set(index,context.addSolid({x:lamp.x,z:lamp.z,w:r*2,d:r*2,h,shape:'cylinder'}));
    }
  }

  let glowWasOn=false;
  function update(frame:WorldFrame){
    if(tier<=0||!built)return;
    if(!frame.outdoor){hide();setExposureLift(undefined);return}
    const b=built;
    b.cobra.visible=b.post.visible=b.sky.mesh.visible=true;
    const glow=frame.night>.05;
    const changed=select(frame);
    if(changed||glow!==glowWasOn)writeInstances(frame);
    glowWasOn=glow;
    updateSolids(frame);
    const nightRamp=Math.min(1,Math.max(0,(frame.night-.08)/.7));
    b.cobraMat.emissiveIntensity=b.postMat.emissiveIntensity=look.glow*nightRamp;
    b.halo.mesh.visible=glow&&halos>0;
    b.halo.uniforms.strength.value=look.halo*nightRamp*(1-.25*frame.wet);
    const camera=frame.camera,height=context.renderer.domElement.height||720;
    b.halo.uniforms.pixelScale.value=height*.5*camera.projectionMatrix.elements[5];
    // Sky layer.
    const u=b.sky.uniforms,sun=sunState.direction.value;
    u.sunDir.value.copy(sun).normalize();
    u.sunColor.value.copy(sunState.color.value);
    if(scene.fog&&'color' in scene.fog)u.horizon.value.copy((scene.fog as T.Fog).color);
    u.night.value=frame.night;u.day.value=1-frame.night;u.wet.value=frame.wet;
    const altitude=u.sunDir.value.y;
    u.golden.value=Math.max(0,Math.min(1,(.34-altitude)/.26))*Math.max(0,Math.min(1,(altitude+.06)/.1));
    u.time.value=frame.time;
    u.drift.value=(frame.time*.0035)%1000;
    const {x,z}=camera.position,distance=Math.hypot(x,z);
    u.townDir.value.set(-x/(distance||1),-z/(distance||1),Math.min(1,Math.max(0,(distance-150)/750)));
    u.townGlow.value=.13*(1-.55*Math.min(1,Math.max(0,(distance-300)/2200)));
    setExposureLift(1+look.exposureLift*nightRamp);
    setFacadeWindowLight(frame.hour,frame.time);
    // The window batches appear as the city streams in; look for new ones every couple of seconds.
    if(rooms.count<2&&(roomScan-=frame.dt)<=0){roomScan=2;rooms.apply(scene)}
  }

  function setBudget(next:RealismBudget){
    tier=next.tier;
    budget=poleBudget(tier,next.world.lightPoles,next.world.lightPools);
    if(tier<=0){
      hide();clearSolids();attachLights(false);rooms.restore();roomScan=0;
      setRoadLightStyle(scene,null);setVehicleBeamStyle(null);setExposureLift(undefined);
      return;
    }
    look=tier>=2?looks.hdr:looks.display;
    built??=build();
    attachLights(true);
    setRoadLightStyle(scene,{extraPools:budget.pools,range:175,gain:look.poolGain,lift:look.poolLift});
    setVehicleBeamStyle({gain:look.beamGain});
    lastSelect.frames=1e9;
  }

  const module:WorldModule&{drawnLamps():unknown;scene():T.Scene;pick(x:number,y:number):unknown}={
    update,
    setBudget,
    /** Verify helper: the lamps drawn this frame (kind, pole foot, ground) and the scene. */
    drawnLamps:()=>drawn.map(i=>({...lamps[i],ground:context.ground(lamps[i].x,lamps[i].z,1.5)})),
    scene:()=>scene,
    /** Verify helper: what the camera sees at a pixel (mesh name, material type and emissive settings). */
    pick:(px:number,py:number)=>{
      const camera=context.camera,ray=new T.Raycaster();
      const canvas=context.renderer.domElement;
      ray.setFromCamera(new T.Vector2(px/canvas.clientWidth*2-1,1-py/canvas.clientHeight*2),camera);
      return ray.intersectObjects(scene.children,true).slice(0,4).map(hit=>{
        const material=(hit.object as T.Mesh).material as T.Material&{emissive?:T.Color;emissiveIntensity?:number;map?:T.Texture|null};
        return {name:hit.object.name,type:hit.object.type,distance:Math.round(hit.distance*10)/10,material:material?.type,
          materialName:material?.name,emissive:material?.emissive?.getHexString(),intensity:material?.emissiveIntensity,map:material?.map?.name??!!material?.map,
          instance:hit.instanceId};
      });
    },
    stats:()=>({lamps:lamps.length,poles:drawn.length,halos,pools:budget.pools,solids:solids.size,roomMaterials:rooms.count,
      moonPhase:Math.round(phase*100)/100,tier}),
    dispose(){
      clearSolids();attachLights(false);rooms.restore();
      setRoadLightStyle(scene,null);setVehicleBeamStyle(null);setExposureLift(undefined);
      if(built){
        const b=built;
        for(const mesh of [b.cobra,b.post,b.halo.mesh,b.sky.mesh]){
          scene.remove(mesh);mesh.geometry.dispose();
          (mesh.material as T.Material).dispose();
        }
        b.cobra.dispose();b.post.dispose();
        built=null;
      }
    },
  };
  return module;
}
