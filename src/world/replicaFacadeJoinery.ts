import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import type { Door } from './BentonvilleStream';
import { buildDowntownStorefronts, downtownDisplayDistance, type DowntownBay } from './replicaDowntownStorefronts';
import { buildReplicaCorridorFacades } from './replicaCorridorFacades';
import { buildReplicaFacadeBanding } from './replicaFacadeBanding';
import { buildReplicaArchitecturalShells } from './replicaArchitecturalShells';

type Finish = 'siding'|'brick'|'metal'|'concrete'|'glass'|'timber'|'survey-glass';
export type ReplicaFacadeSource = {mesh: Mesh;finish: Finish};
type Point = readonly [number, number];
type Bay = DowntownBay & {finish:Finish; commercial:boolean};
type Cornice = { center:Vector3; normal:Vector3; width:number; slope:number; finish:Finish };
const framesByTile=new WeakMap<Group,Group|null>();
const paneLimit=320;
// The archival downtown, Market and museum districts retain close-up joinery
// ahead of the generic outlying shells. The rest of the budget is spread by block.
const detailedDistricts=[[570,-950],[1403,-31],[1037,-2140]] as const;
const trimPalette:Record<Finish,number[]>={
  siding:[0xc9c2ae,0xbab4a3,0x777263], brick:[0xa88f7a,0x8c7160,0x40484a],
  metal:[0x849496,0x647579,0x544a44], concrete:[0xbdb4a5,0x727776,0xa39a8c],
  glass:[0x606f74,0x828683,0xbbb8a8], timber:[0xab9380,0x716251,0x464c43],
  'survey-glass':[0x617073,0xa6a59a,0x867b69],
};
const varied=(x:number,z:number)=>{
  const value=Math.sin(x*31.117+z*47.621)*57239.419;
  return value-Math.floor(value);
};

function inside(point:Point,a:Point,b:Point,c:Point){
  const cross=(p:Point,q:Point)=>(q[0]-p[0])*(point[1]-p[1])-(q[1]-p[1])*(point[0]-p[0]);
  const sides=[cross(a,b),cross(b,c),cross(c,a)];
  return sides.every(v=>v>=-.001)||sides.every(v=>v<=.001);
}

function doorOverlap(bay:Bay,doors:readonly Door[]){
  const {center,normal,width,height}=bay;
  return doors.some(door=>{
    const [x,y,z]=door.point;
    if(center.y-height*.5>y+2.74||center.y+height*.5<y-.12)return false;
    const dx=x-center.x,dz=z-center.z;
    return Math.abs(dx*normal.x+dz*normal.z)<.85&&Math.abs(dx*normal.z-dz*normal.x)<width*.5+door.width*.5+.18;
  });
}

/** Read complete planar GLB wall charts. No placement survives an unsupported
 * corner or overlaps an existing room entrance. Collision uses the source shell. */
function collect({mesh,finish}:ReplicaFacadeSource,doors:readonly Door[],save:(bay:Bay)=>void,
  saveCornice:(cornice:Cornice)=>void,covered?:ReadonlySet<number>){
  const {geometry}=mesh,index=geometry.index,positions=geometry.getAttribute('position');
  const uv=geometry.getAttribute('uv'),commercial=geometry.getAttribute('replicaCommercial');
  const eaves=geometry.getAttribute('replicaEaveUv');
  const surveyed=finish==='survey-glass';
  if(!positions||!index||(!surveyed&&!uv))return;
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3();
  const ab=new Vector3(),ac=new Vector3(),normal=new Vector3(),run=new Vector3(),rise=new Vector3();
  const seen=new Set<string>();
  for(let at=0;at+5<index.count;at+=6){
    if(covered?.has(at))continue;
    const one=[index.getX(at),index.getX(at+1),index.getX(at+2)];
    const two=[index.getX(at+3),index.getX(at+4),index.getX(at+5)];
    const all=[...new Set([...one,...two])];
    if(all.length!==4)continue;
    a.fromBufferAttribute(positions,one[0]).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(positions,one[1]).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(positions,one[2]).applyMatrix4(mesh.matrixWorld);
    d.fromBufferAttribute(positions,all[3]).applyMatrix4(mesh.matrixWorld);
    normal.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a)).normalize();
    if(Math.abs(normal.y)>.11||Math.abs(normal.dot(run.subVectors(d,a)))>.047||normal.lengthSq()<.99)continue;
    normal.y=0; normal.normalize();
    const submit=(center:Vector3,width:number,height:number,isCommercial:boolean,ground:boolean)=>{
      if(width<.51||width>4.6||height<.51||height>3.26)return;
      const key=`${Math.round(center.x*7)}:${Math.round(center.y*7)}:${Math.round(center.z*7)}`;
      if(seen.has(key))return;
      const bay={center,normal:normal.clone(),width,height,finish,commercial:isCommercial,ground};
      if(doorOverlap(bay,doors))return;
      seen.add(key);save(bay);
    };
    if(surveyed){
      const corners=[a,b,c,d], along=corners.map(p=>p.x*normal.z-p.z*normal.x);
      const heights=corners.map(p=>p.y);
      const width=Math.max(...along)-Math.min(...along),height=Math.max(...heights)-Math.min(...heights);
      if(new Set(along.map(v=>Math.round(v*50))).size!==2||new Set(heights.map(v=>Math.round(v*50))).size!==2)continue;
      const center=a.clone().add(b).add(c).add(d).multiplyScalar(.25);
      submit(center,width,height,width>1.65,center.y>=45.4&&center.y<=48.25);
      continue;
    }
    const point=(i:number):Point=>[uv.getX(i),uv.getY(i)];
    const p=one.map(point),q=two.map(point);
    const us=[...p,...q].map(uv=>uv[0]),vs=[...p,...q].map(uv=>uv[1]);
    const minU=Math.min(...us),maxU=Math.max(...us),minV=Math.min(...vs),maxV=Math.max(...vs);
    if(maxU-minU<.47||maxU-minU>24||maxV-minV<.55||maxV-minV>11)continue;
    if(Math.hypot(a.x-551,a.z+951)<54){
      const [upperLeft,upperRight]=[a,b,c,d].sort((left,right)=>right.y-left.y).slice(0,2)
        .sort((left,right)=>(left.x-right.x)*normal.z-(left.z-right.z)*normal.x);
      const roofCenter=upperLeft.clone().lerp(upperRight,.5);
      const roofWidth=Math.hypot(upperRight.x-upperLeft.x,upperRight.z-upperLeft.z);
      if(roofCenter.y>=50&&roofCenter.y<=64&&roofWidth>2.45&&roofWidth<12&&Math.abs(upperRight.y-upperLeft.y)<.28&&
        Math.hypot(roofCenter.x-551,roofCenter.z+951)<47){
        saveCornice({center:roofCenter,normal:normal.clone(),width:roofWidth,finish,
          slope:Math.atan2(upperRight.y-upperLeft.y,roofWidth)});
      }
    }
    const du1=p[1][0]-p[0][0],dv1=p[1][1]-p[0][1],du2=p[2][0]-p[0][0],dv2=p[2][1]-p[0][1];
    const determinant=du1*dv2-du2*dv1;
    if(Math.abs(determinant)<.001)continue;
    run.copy(ab).multiplyScalar(dv2).addScaledVector(ac,-dv1).divideScalar(determinant);
    rise.copy(ac).multiplyScalar(du1).addScaledVector(ab,-du2).divideScalar(determinant);
    if(Math.abs(run.y)>.08||Math.hypot(rise.x,rise.z)>.10)continue;
    const floor=all.reduce((n,i)=>Math.min(n,eaves?.getX(i)??-20),Infinity);
    const style=Math.max(...all.map(i=>commercial?.getX(i)??0));
    for(let v=Math.floor(minV);v<=Math.floor(maxV);v++)for(let u=Math.floor(minU);u<=Math.floor(maxU);u++){
      if(v+.223<floor+.019)continue;
      const shop=v===0&&style>.15;
      const half=shop?(style>.77?.446:.397):finish==='siding'?.251:.346;
      const low=shop?.104:.226,high=shop?.876:finish==='siding'?.726:.776;
      const left=u+.5-half,right=u+.5+half,lo=v+low,hi=v+high;
      const targets:Point[]=[[left,lo],[left,hi],[right,lo],[right,hi]];
      if(!targets.every(pane=>inside(pane,p[0],p[1],p[2])||inside(pane,q[0],q[1],q[2])))continue;
      const center=a.clone().addScaledVector(run,u+.5-p[0][0]).addScaledVector(rise,v+(low+high)*.5-p[0][1]);
      submit(center,run.length()*(right-left),rise.length()*(hi-lo),shop,v===0);
    }
  }
}

const yAxis=new Vector3(0,1,0);

/** Apertures on the east Terry Block façade, registered to its existing public
 * ground-floor mullions and the modeled upper-floor stone surrounds. */
function museumDisplays(scene:Group,doors:readonly Door[]):DowntownBay[]{
  if(!doors.some(door=>door.key==='w211198877'))return [];
  const found=scene.getObjectsByProperty('isMesh',true).some(object=>{
    const mesh=object as Mesh;
    return mesh.userData.group==='landmarks'&&
      [mesh.material].flat().some(material=>material.name==='walmart_museum');
  });
  if(!found)return [];
  const normal=new Vector3(.99997355,0,-.00727253),bays:DowntownBay[]=[];
  const add=(y:number,z:number,width:number,height:number,ground:boolean)=>{
    const center=new Vector3(553.83+(z+936.38)*.00727253,y,z);
    const bay={center,normal,width,height,ground,museum:true};
    if(!doorOverlap({...bay,finish:'survey-glass',commercial:ground},doors))bays.push(bay);
  };
  for(const z of [-937.69,-938.85,-940.16,-943,-944.13,-945.45,-946.68])
    add(46.98,z,1.05,2.40,true);
  // The illustrated sash bands register to horizontal courses on the east
  // wall. Place new glazing inside the painted cream jamb and sill.
  for(const [i,z] of [-938.07,-940.08,-942.13,-944.19,-946.23].entries()){
    add(56.46+i*.012,z,.94,1.84,false);
    add(52.91-i*.014,z-.06,.99,1.80,false);
  }
  return bays;
}

/** Daylight sky reflection and parallax behind the outer wooden or metal frame. */
function windowMaterial(night:{value:number}){
  const material=new MeshBasicMaterial({color:0xffffff});
  material.customProgramCacheKey=()=> 'replica-joinery-glass';
  material.onBeforeCompile=shader=>{
    const varyings=`varying vec2 replicaPaneUV;
      varying vec3 replicaWindowWorld;
      varying vec3 replicaWindowNormal;
      varying vec3 replicaWindowSide;`;
    shader.uniforms.replicaJoineryNight=night;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>\n${varyings}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        replicaPaneUV=uv;
        replicaWindowWorld=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;
        replicaWindowNormal=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*vec3(0.0,0.0,1.0));
        replicaWindowSide=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*vec3(1.0,0.0,0.0));`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>\n${varyings}\nuniform float replicaJoineryNight;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 view=normalize(cameraPosition-replicaWindowWorld);
        float face=max(.16,dot(view,replicaWindowNormal));
        vec3 reflected=reflect(-view,replicaWindowNormal);
        vec2 room=replicaPaneUV-clamp(vec2(dot(view,replicaWindowSide),view.y)*.09/face,vec2(-.20),vec2(.20));
        float glassBay=floor(replicaWindowWorld.y*.33+replicaWindowWorld.x*.31+replicaWindowWorld.z*.46);
        float choice=fract(sin(glassBay*53.913)*12773.83);
        float sky=smoothstep(-.16,.64,reflected.y);
        float reflectedBank=sin(reflected.x*4.9+reflected.z*5.8)*sin(reflected.x*9.5-reflected.z*5.7);
        float tree=smoothstep(-.10,.09,reflected.y-reflectedBank*.052)*(1.0-smoothstep(.01,.29,reflected.y));
        float clouds=smoothstep(.20,.68,sin(reflected.z*11.0+reflected.y*12.6)*cos(reflected.x*7.0-reflected.y*5.8));
        vec3 mirror=mix(vec3(.093,.086,.071),vec3(.195,.306,.405),sky);
        mirror=mix(mirror,vec3(.086,.117,.089),tree*.49);
        mirror+=vec3(.157,.175,.171)*clouds*sky*.72;
        float jamb=min(min(room.x,1.0-room.x),min(room.y,1.0-room.y));
        float rear=smoothstep(-.02,.14,jamb);
        float sash=1.0-smoothstep(.012,.028,abs(fract(room.x*3.0)-.5));
        float blinds=1.0-smoothstep(.09,.16,abs(fract(room.y*21.0)-.25));
        float shade=step(.53,choice)*smoothstep(.50,.57,room.y);
        vec3 interior=mix(vec3(.036,.027,.020),vec3(.109,.088,.062),rear);
        interior+=vec3(.074,.065,.053)*shade*(.64+.36*blinds);
        interior*=1.0-sash*.22;
        float lamplight=smoothstep(.68,.73,choice)*rear;
        interior+=vec3(.31,.18,.080)*lamplight*replicaJoineryNight;
        float fresnel=.26+.62*(1.0-face)*(1.0-face);
        diffuseColor.rgb=mix(interior,mirror*(1.0-replicaJoineryNight*.82),fresnel);
        diffuseColor.rgb*=.87+.13*smoothstep(.0,.095,min(replicaPaneUV.y,1.0-replicaPaneUV.y));`);
  };
  return material;
}

export function showReplicaFacadeJoinery(scene:Group,enabled:boolean,sources:readonly ReplicaFacadeSource[]=[],doors:readonly Door[]=[],night={value:0}){
  const prior=framesByTile.get(scene);
  if(prior!==undefined){if(prior)prior.visible=enabled;return;}
  if(!enabled)return;
  scene.updateMatrixWorld(true);
  const architecture=new Group();
  architecture.name='Replica architectural shells';
  const covered=buildReplicaArchitecturalShells(scene,architecture,sources,doors,night);
  const regions=new Map<string,Bay[]>();
  const cornices=new Map<string,Cornice>();
  const add=(bay:Bay)=>{
    const {x,z}=bay.center,region=`${Math.floor(x/30)}:${Math.floor(z/30)}`;
    const block=regions.get(region);
    if(block){if(block.length<23)block.push(bay);}
    else regions.set(region,[bay]);
  };
  for(const source of [...sources].sort((a,b)=>Number(b.finish==='survey-glass')-Number(a.finish==='survey-glass')))
    collect(source,doors,add,cornice=>{
      if(cornices.size===42)return;
      const {x,y,z}=cornice.center;
      cornices.set([Math.round(x*5),Math.round(y*5),Math.round(z*5)].join(':'),cornice);
    },covered.get(source.mesh));
  const distance=(bay:Bay)=>Math.min(...detailedDistricts.map(([x,z])=>Math.hypot(bay.center.x-x,bay.center.z-z)));
  const commercial=Array.from(regions.values()).flat().filter(bay=>distance(bay)<90)
    .sort((a,b)=>distance(a)-distance(b));
  const bays=commercial.slice(0,paneLimit);
  const blocks=Array.from(regions.values()).map(block=>block.filter(bay=>distance(bay)>=90));
  for(let layer=0;layer<23&&bays.length<paneLimit;layer++)for(const block of blocks){
    if(block[layer]&&bays.length<paneLimit)bays.push(block[layer]);
  }
  const museum=museumDisplays(scene,doors);
  if(museum.length) for(const [y,endA,endB] of [[59.62,-936.55,-948.06],[58.09,-948.53,-951.72],[55.15,-952.24,-961.75]]){
    const z=(endA+endB)*.5;
    cornices.set(String(z),{center:new Vector3(553.83+(z+936.38)*.00727253,y,z),
      normal:new Vector3(.99997355,0,-.00727253),width:Math.abs(endB-endA),slope:0,finish:'concrete'});
  }
  const corridor=buildReplicaCorridorFacades(scene,sources,doors,covered);
  const banding=buildReplicaFacadeBanding(scene,sources,doors,covered);
  if(!bays.length&&!museum.length&&!corridor&&!banding&&!architecture.children.length){framesByTile.set(scene,null);return;}
  const group=new Group();
  group.name='Replica facade joinery';
  const trim=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({roughness:.67,metalness:.12}),bays.length*8+cornices.size*3);
  trim.name='Recessed sashes, lintels and projecting sills';
  const panes=new InstancedMesh(new PlaneGeometry(),windowMaterial(night),bays.length);
  panes.name='Reflective inset facade panes';
  const inverse=scene.matrixWorld.clone().invert(),transform=new Matrix4(),quat=new Quaternion();
  const point=new Vector3(),scale=new Vector3(),side=new Vector3(),tint=new Color();
  const byCloseness=(a:Bay,b:Bay)=>downtownDisplayDistance(a)-downtownDisplayDistance(b);
  const shopfronts=bays.filter(bay=>bay.ground&&bay.width>1.12&&bay.center.y>=45.3&&bay.center.y<=48.35&&downtownDisplayDistance(bay)<33)
    .sort(byCloseness).slice(0,30);
  const upperStoreys=bays.filter(bay=>!bay.ground&&bay.width>1.05&&bay.center.y>=49&&bay.center.y<=53.7&&downtownDisplayDistance(bay)<19)
    .sort(byCloseness).slice(0,15);
  const active=[...shopfronts,...upperStoreys];
  const replaced=new Set(active);
  let count=0,paneCount=0;
  for(const bay of bays){
    if(replaced.has(bay))continue;
    const {center,normal,width,height,finish,commercial}=bay;
    const yaw=Math.atan2(normal.x,normal.z);
    quat.setFromAxisAngle(yAxis,yaw);
    side.set(normal.z,0,-normal.x);
    const thickness=commercial?.073:finish==='survey-glass'?.054:.086;
    const reveal=finish==='survey-glass'?.092:commercial?.17:.146;
    const seed=varied(Math.round(center.x*2),Math.round(center.z*2));
    const palette=trimPalette[finish],color=palette[Math.min(palette.length-1,Math.floor(seed*palette.length))];
    const place=(mesh:InstancedMesh,index:number,x:number,y:number,z:number,w:number,h:number,d:number)=>{
      point.copy(center).addScaledVector(side,x).addScaledVector(normal,z);point.y+=y;
      mesh.setMatrixAt(index,transform.compose(point,quat,scale.set(w,h,d)).premultiply(inverse));
    };
    // Glass lies behind the outer frame face and in front of the existing shell.
    place(panes,paneCount++,0,0,.027,width,height,1);
    const part=(x:number,y:number,z:number,w:number,h:number,d:number,shade=1)=>{
      place(trim,count,x,y,z,w,h,d);trim.setColorAt(count++,tint.setHex(color).multiplyScalar(shade));
    };
    const half=width*.5,top=height*.5;
    part(-half,0,reveal*.38,thickness,height+thickness,reveal,.81);
    part(half,0,reveal*.38,thickness,height+thickness,reveal,.81);
    part(0,top,reveal*.44,width+thickness*1.8,thickness,reveal*1.12,.92);
    part(0,-top,reveal*.62,width+thickness*2.4,thickness*.84,reveal*1.45);
    part(0,0,reveal*.33,thickness*.62,height,thickness*1.18,.57);
    if(!commercial||height>1.76)part(0,height*.16,reveal*.33,width,thickness*.65,thickness*1.16,.64);
    if(commercial&&width>2.35){
      part(-width*.25,0,reveal*.33,thickness*.56,height,thickness*1.15,.57);
      part(width*.25,0,reveal*.33,thickness*.56,height,thickness*1.15,.57);
    }
  }
  const slopeAxis=new Vector3(0,0,1),pitch=new Quaternion();
  for(const cornice of cornices.values()){
    const {center,normal,width,slope,finish}=cornice;
    quat.setFromAxisAngle(yAxis,Math.atan2(normal.x,normal.z)).multiply(pitch.setFromAxisAngle(slopeAxis,slope));
    const color=finish==='brick'?0x9f8571:0xb2aa9c;
    for(const [y,z,size,height,depth,shade] of [
      [-.25,.08,width,.084,.24,.88],[-.135,.125,width+.022,.114,.32,.94],[-.025,.17,width+.034,.077,.4,1.04],
    ]){
      point.copy(center).addScaledVector(normal,z);point.y+=y;
      trim.setMatrixAt(count,transform.compose(point,quat,scale.set(size,height,depth)).premultiply(inverse));
      trim.setColorAt(count++,tint.setHex(color).multiplyScalar(shade));
    }
  }
  trim.count=count;
  panes.count=paneCount;
  if(count){trim.computeBoundingSphere();group.add(trim);}
  else{trim.geometry.dispose();(trim.material as MeshStandardMaterial).dispose();}
  if(paneCount){panes.computeBoundingSphere();group.add(panes);}
  else{panes.geometry.dispose();(panes.material as MeshBasicMaterial).dispose();}
  if(active.length||museum.length)group.add(buildDowntownStorefronts([...active,...museum],inverse));
  if(corridor)group.add(corridor);
  if(banding)group.add(banding);
  if(architecture.children.length)group.add(architecture);
  scene.add(group);framesByTile.set(scene,group);
}
