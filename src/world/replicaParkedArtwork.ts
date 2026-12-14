import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,
  LatheGeometry, Matrix4, MeshPhysicalMaterial, Vector2, Vector3,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sunState} from '../core/sunState';
import {bodyStyles,createCompactVehicleShell,vehicleFasciaDepth,type VehicleShellKind} from '../entities/vehicleShells';
import type {ParkedActor} from './replicaParked';

const variants=['Courier','Wagon','Sprint'] as const;
type BodyKind=typeof variants[number];
const clusterSide=46;

function surface(geometry:BufferGeometry,style:number){
  const n=geometry.getAttribute('position').count;
  geometry.deleteAttribute('uv');
  geometry.setAttribute('surfaceStyle',new Float32BufferAttribute(new Float32Array(n).fill(style),1));
  return geometry;
}

/** Original CC0 street-car fittings, merged into the curved existing shell. */
export function parkedCarGeometry(kind:VehicleShellKind,detailed=true){
  const style=bodyStyles[kind];
  const {width,length,belt}=style;
  const parts=[createCompactVehicleShell(kind)];
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,s:number,turn=0)=>
    parts.push(surface(new BoxGeometry(w,h,d).rotateY(turn).translate(x,y,z),s));
  const fascia=(x:number,front:boolean)=>vehicleFasciaDepth(kind,x,front);
  const corner=width*.328;
  const center=width*.489;
  box(width*.62,.13,.045,0,belt-.32,fascia(0,true)+.005,4);
  if(detailed)for(let i=-1;i<=1;i++)box(width*.168,.015,.03,i*.34,belt-.31,fascia(i*.34,true)+.029,3);
  box(.29,.095,.023,0,belt-.305,fascia(0,false)-.019,3);
  box(width*.74,.052,.041,0,belt-.334,fascia(0,false)+.003,2);
  for(const side of [-1,1]){
    const turn=side*.13;
    const lensX=side*corner;
    if(detailed)box(.51,.124,.06,lensX,belt-.225,fascia(lensX,true)-.012,4,turn);
    box(.394,.067,.043,lensX,belt-.218,fascia(lensX,true)+.02,5,turn);
    if(detailed)box(.434,.102,.065,lensX,belt-.224,fascia(lensX,false)+.017,4,-turn);
    box(.39,.050,.041,lensX,belt-.203,fascia(lensX,false)-.019,6,-turn);
    if(detailed){
      box(.25,.024,.033,lensX,belt-.247,fascia(lensX,false)-.015,6,-turn);
      box(.066,.041,.043,side*width*.441,belt-.22,fascia(lensX,true)-.031,7,turn);
    }
    box(.23,.107,.19,side*width*.514,belt+.076,style.front+.15,0,side*.11);
    if(detailed){
      box(.164,.07,.021,side*width*.52,belt+.077,style.front+.05,3,side*.11);
      for(const z of [.29,-.62]) box(.027,.027,.129,side*width*.505,belt-.128,z,3);
    }
    // Tread shoulders are bevelled under the slightly recessed hub. Rib/wheel
    // sections remain round when a camera is close to the curb.
    const tread=detailed?[new Vector2(.234,-.115),new Vector2(.292,-.123),new Vector2(.339,-.095),
      new Vector2(.351,-.065),new Vector2(.351,.065),new Vector2(.339,.095),
      new Vector2(.290,.123),new Vector2(.234,.115)]:
      [new Vector2(.241,-.111),new Vector2(.346,-.081),new Vector2(.346,.081),new Vector2(.241,.111)];
    for(const axle of [-length*.306,length*.306]){
      parts.push(surface(new LatheGeometry(tread,detailed?10:7).rotateZ(Math.PI/2).translate(side*center,.351,axle),2));
      parts.push(surface(new CylinderGeometry(.225,.225,.028,detailed?10:7).rotateZ(Math.PI/2)
        .translate(side*(center+.101),.351,axle),detailed?4:3));
      if(!detailed)continue;
      parts.push(surface(new CylinderGeometry(.073,.073,.030,8).rotateZ(Math.PI/2)
        .translate(side*(center+.128),.351,axle),3));
      for(let i=0;i<5;i++){
        const angle=i*2*Math.PI/5;
        const spoke=new BoxGeometry(.018,.154,.042).translate(0,.120,0).rotateX(angle)
          .translate(side*(center+.118),.351,axle);
        parts.push(surface(spoke,3));
      }
      const lip=[new Vector2(.212,-.009),new Vector2(.231,-.007),new Vector2(.241,.006),new Vector2(.235,.015)];
      parts.push(surface(new LatheGeometry(lip,10).rotateZ(side*Math.PI/2)
        .translate(side*(center+.109),.351,axle),3));
    }
  }
  const geometry=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function parkedFinish(){
  const material=new MeshPhysicalMaterial({color:0xffffff,roughness:.33,metalness:.18,
    clearcoat:.68,clearcoatRoughness:.13,envMapIntensity:.55});
  material.name='Replica parked coachwork, glazing and lamps';
  material.customProgramCacheKey=()=> 'replica-parked-finish';
  material.onBeforeCompile=shader=>{
    shader.uniforms.parkedSunDirection=sunState.direction;
    shader.uniforms.parkedSunColor=sunState.color;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float surfaceStyle;
      varying float vParkedFinish;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvParkedFinish = surfaceStyle;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec3 parkedSunDirection;
      uniform vec3 parkedSunColor;
      varying float vParkedFinish;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float parkedGlass = 1.0 - step(.5, abs(vParkedFinish - 1.0));
        float parkedTire = 1.0 - step(.5, abs(vParkedFinish - 2.0));
        float parkedRim = 1.0 - step(.5, abs(vParkedFinish - 3.0));
        float parkedGrille = 1.0 - step(.5, abs(vParkedFinish - 4.0));
        float parkedLens = 1.0 - step(.5, abs(vParkedFinish - 5.0));
        float parkedTail = 1.0 - step(.5, abs(vParkedFinish - 6.0));
        float parkedAmber = 1.0 - step(.5, abs(vParkedFinish - 7.0));
        float parkedPaint = 1.0 - step(.5, abs(vParkedFinish));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.042,.066,.079), parkedGlass);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.053,.058,.059), parkedTire);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.56,.57), parkedRim);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.041,.045,.049), parkedGrille);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.61,.66), parkedLens);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.45,.036,.026), parkedTail);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.56,.26,.055), parkedAmber);
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - .16 * parkedGlass - .18 * parkedLens
          + .51 * parkedTire + .28 * parkedGrille + .14 * parkedRim, .10, .94);
      `)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor = clamp(metalnessFactor + .50 * parkedRim
          - .16 * (parkedGlass + parkedGrille + parkedTire), .0, .7);
      `)
      .replace('#include <opaque_fragment>',`
        // A directional, horizon-weighted highlight still works on renderers
        // that skip PMREM probes. Actual light remains in the PBR light pass.
        vec3 parkedView = normalize(vViewPosition);
        vec3 parkedReflection = inverseTransformDirection(reflect(-parkedView, normal), viewMatrix);
        float parkedSky = smoothstep(-.13, .35, parkedReflection.y);
        float parkedRimLight = pow(1.0 - max(.0, dot(parkedView, normal)), 3.0);
        float parkedSun = pow(max(.0, dot(parkedSunDirection, parkedReflection)), 42.0);
        float parkedDay = smoothstep(-.10,.35,parkedSunDirection.y);
        vec3 parkedSkyLight = mix(vec3(.079,.093,.103),vec3(.28,.42,.59),parkedSky);
        outgoingLight += parkedSkyLight * parkedDay * (parkedGlass*(.30+.30*parkedRimLight) +
          parkedPaint*(.045+.20*parkedRimLight) + parkedRim*.10 + parkedLens*.18);
        outgoingLight += parkedSunColor * parkedSun * parkedDay *
          (.30*parkedPaint + .42*parkedGlass + .16*parkedRim);
        #include <opaque_fragment>
      `);
  };
  return material;
}

type Cluster={
  mesh:InstancedMesh; actors:readonly ParkedActor[]; kind:BodyKind;
  near:BufferGeometry; medium:BufferGeometry; center:Vector3;
};

/** One instanced draw per body variant and small curb-side cluster. */
export class ReplicaParkedArtwork {
  readonly root=new Group();
  private readonly clusters:Cluster[]=[];
  private readonly geometries:BufferGeometry[]=[];
  private readonly finish=parkedFinish();
  private readonly matrix=new Matrix4();
  private readonly tint=new Color();
  private readonly scale=new Vector3();

  constructor(readonly actors:readonly ParkedActor[]){
    this.root.name='Parked car artwork';
    const buckets=new Map<string,{actors:ParkedActor[];kind:BodyKind}>();
    for(const actor of actors){
      const kind=variants[(actor.id*7+Math.floor(actor.id/9))%variants.length];
      const key=`${kind}:${Math.floor(actor.x/clusterSide)}:${Math.floor(actor.z/clusterSide)}`;
      const bucket=buckets.get(key)??{actors:[],kind};
      bucket.actors.push(actor);
      buckets.set(key,bucket);
    }
    for(const kind of variants){
      const sets=[...buckets.values()].filter(bucket=>bucket.kind===kind);
      if(!sets.length)continue;
      const near=parkedCarGeometry(kind);
      const medium=parkedCarGeometry(kind,false);
      this.geometries.push(near,medium);
      for(const {actors} of sets){
        const mesh=new InstancedMesh(medium,this.finish,actors.length);
        const center=new Vector3();
        for(const actor of actors){center.x+=actor.x;center.y+=actor.y;center.z+=actor.z;}
        center.multiplyScalar(1/actors.length);
        mesh.name=`Parked ${kind}`;
        mesh.matrixAutoUpdate=false;
        // Ground shade is unchanged and the small parked props do not add
        // hundreds of instances to an aerial cascade shadow pass.
        mesh.receiveShadow=true;
        this.root.add(mesh);
        this.clusters.push({actors,kind,mesh,near,medium,center});
      }
    }
  }

  update(absent:ReadonlyMap<number,unknown>,visible:boolean){
    this.root.visible=visible;
    if(!visible)return;
    for(const {mesh,actors,kind} of this.clusters){
      const shape=bodyStyles[kind];
      let count=0;
      for(const actor of actors){
        if(absent.has(actor.id))continue;
        const length=4.12+(actor.id%4)*.062;
        const height=kind==='Wagon'?.98:1.01;
        const width=1.72+(actor.id%5)*.026;
        this.matrix.makeRotationY(actor.yaw).scale(this.scale.set(width/shape.width,height,length/shape.length))
          .setPosition(actor.x,actor.y-.014,actor.z);
        mesh.setMatrixAt(count,this.matrix);
        this.tint.setHex(actor.color);
        mesh.setColorAt(count,this.tint);
        count++;
      }
      mesh.count=count;
      mesh.visible=count>0;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      if(count>0)mesh.computeBoundingSphere();
    }
  }

  view(x:number,y:number,z:number){
    if(!this.root.visible)return;
    for(const {mesh,center,near,medium} of this.clusters){
      const dx=x-center.x,dy=y-center.y,dz=z-center.z;
      const limit=mesh.geometry===near?48:40;
      const selected=dx*dx+dy*dy+dz*dz<limit*limit?near:medium;
      if(mesh.geometry!==selected)mesh.geometry=selected;
    }
  }

  dispose(){
    this.root.removeFromParent();
    for(const {mesh} of this.clusters)mesh.dispose();
    for(const geometry of this.geometries)geometry.dispose();
    this.finish.dispose();
  }
}
