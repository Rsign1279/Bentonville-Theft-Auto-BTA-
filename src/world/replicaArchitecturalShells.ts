import {detailFunctions} from './surfaceDetail';
import {BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3} from 'three';
import type {Door} from './BentonvilleStream';
import {corridorStyle} from './replicaCorridorFacades';
import {downtownDisplayDistance} from './replicaDowntownStorefronts';
import type {ReplicaFacadeSource} from './replicaFacadeJoinery';

type Finish = ReplicaFacadeSource['finish'];
type Wall = {
  mesh:Mesh; chart:number; center:Vector3; tangent:Vector3; normal:Vector3;
  width:number; low:number; top:number; finish:Finish; entries:Door[];
  district?:'square-stone'|'square-siding'; sloped:boolean;
};
export type ReplicaShellCharts = ReadonlyMap<Mesh,ReadonlySet<number>>;
type Material = 0|1|2|3|4|5; // trim, masonry, stone, painted panels, glazing, lap siding
type Plan = {material:Material; body:number; trim:number; frame:number; base:number; pane:number; pitch:number; sash:number; recess:number};

export const architecturalShellCellSize = 124;
export const architecturalShellFaceLimit = 26000;
const chartLimit=280;
const chartGroups=new Set(['buildings','infill']);
const civicDoors=new Set(['school','museum','civic','worship','landmark']);
const random=(seed:number,salt:number)=>{
  const n=Math.sin(seed*12.9898+salt*78.233)*43758.5453;
  return n-Math.floor(n);
};
const cell=(x:number,z:number,size:number)=>`${Math.floor(x/size)}:${Math.floor(z/size)}`;

/** The survey exports indexed wall quads. On the downtown backdrop, the
 * rectangle beneath a sloped eave can also receive cladding; the surveyed
 * triangle above it, roof planes and authored landmark assets stay intact. */
function readWalls(sources:readonly ReplicaFacadeSource[],doors:readonly Door[]){
  const walls:Wall[]=[], doorBins=new Map<string,Door[]>(), seen=new Set<string>();
  const doorCell=16;
  for(const door of doors){
    const [x,,z]=door.point,key=cell(x,z,doorCell),list=doorBins.get(key);
    if(list)list.push(door);else doorBins.set(key,[door]);
  }
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3();
  const ab=new Vector3(),ac=new Vector3(),plane=new Vector3(),center=new Vector3(),tangent=new Vector3();
  const corners=[a,b,c,d];
  for(const {mesh,finish} of sources){
    const lap=mesh.userData.group==='new_shells';
    if((!lap&&!chartGroups.has(mesh.userData.group))||finish==='survey-glass')continue;
    const {index}=mesh.geometry,positions=mesh.geometry.getAttribute('position');
    if(!positions||!index)continue;
    for(let at=0;at+5<index.count;at+=6){
      const i0=index.getX(at),i1=index.getX(at+1),i2=index.getX(at+2);
      if(i0===i1||i0===i2||i1===i2)continue;
      const rest=[index.getX(at+3),index.getX(at+4),index.getX(at+5)].filter(i=>i!==i0&&i!==i1&&i!==i2);
      if(rest.length!==1)continue;
      a.fromBufferAttribute(positions,i0).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(positions,i1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(positions,i2).applyMatrix4(mesh.matrixWorld);
      d.fromBufferAttribute(positions,rest[0]).applyMatrix4(mesh.matrixWorld);
      plane.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a)).normalize();
      if(plane.lengthSq()<.9||Math.abs(plane.y)>.035||Math.abs(plane.dot(ab.subVectors(d,a)))>.034)continue;
      center.copy(a).add(b).add(c).add(d).multiplyScalar(.25);
      plane.y=0;plane.normalize();tangent.set(plane.z,0,-plane.x);
      // Registered survey positions north of the authored Main Street displays.
      // The lap-sided building is admitted separately by its mapped entrance.
      const district=lap?(center.x>592&&center.x<612&&center.z>-965&&center.z<-943?'square-siding':undefined):
        center.x>572&&center.x<619&&center.z>-1004&&center.z<-1002&&plane.z>.98?'square-stone':undefined;
      if(lap&&!district)continue;
      const along=corners.map(point=>point.dot(tangent)),ys=corners.map(point=>point.y).sort((x,y)=>x-y);
      const left=Math.min(...along),right=Math.max(...along),width=right-left;
      const sloped=ys[3]-ys[2]>.08;
      const low=(ys[0]+ys[1])*.5,top=sloped?ys[2]:(ys[2]+ys[3])*.5,height=top-low;
      if(width<(lap?3.4:5.1)||width>116||height<3.15||height>39||ys[1]-ys[0]>.08||
        (sloped&&(!district||ys[3]-ys[2]>2.7))||
        along.some(run=>Math.min(run-left,right-run)>.05))continue;
      center.y=(low+top)*.5;
      if(!district&&(downtownDisplayDistance({center,normal:plane,width,height,ground:false})<35||
        corridorStyle(center,plane,false)||corridorStyle(center,plane,true)))continue;
      const key=[center.x,center.y,center.z,width].map(v=>Math.round(v*4)).join(':');
      if(seen.has(key))continue;
      seen.add(key);
      const entries:Door[]=[];
      for(let x=Math.floor((Math.min(a.x,b.x,c.x,d.x)-2)/doorCell);x<=Math.floor((Math.max(a.x,b.x,c.x,d.x)+2)/doorCell);x++){
        for(let z=Math.floor((Math.min(a.z,b.z,c.z,d.z)-2)/doorCell);z<=Math.floor((Math.max(a.z,b.z,c.z,d.z)+2)/doorCell);z++){
          for(const door of doorBins.get(`${x}:${z}`)??[]){
            const [px,y,pz]=door.point,[nx,nz]=door.normal;
            if(y<low-1.15||y>low+1.8||Math.abs((px-center.x)*plane.x+(pz-center.z)*plane.z)>1.45||
              nx*plane.x+nz*plane.z<.72||Math.abs((px-center.x)*tangent.x+(pz-center.z)*tangent.z)>width*.5+.75)continue;
            entries.push(door);
          }
        }
      }
      walls.push({mesh,chart:at,center:center.clone(),tangent:tangent.clone(),normal:plane.clone(),width,low,top,finish,entries,district,sloped});
    }
  }
  return walls;
}

function groupWalls(walls:readonly Wall[]){
  const group=walls.map((_,i)=>i), corners=new Map<string,number[]>();
  const root=(i:number)=>{
    while(i!==group[i]){group[i]=group[group[i]];i=group[i];}
    return i;
  };
  for(const [i,wall] of walls.entries())for(const side of [-1,1]){
    const p=wall.center.clone().addScaledVector(wall.tangent,side*wall.width*.5);
    const key=`${Math.round(p.x*12)}:${Math.round(p.z*12)}`;
    const neighbors=corners.get(key)??[];
    for(const j of neighbors){
      const other=walls[j];
      if(other.district===wall.district&&(wall.district==='square-stone'||
        Math.abs(other.top-wall.top)<.52&&Math.abs(other.low-wall.low)<.9&&
        Math.abs(other.tangent.dot(wall.tangent))<.97))group[root(i)]=root(j);
    }
    neighbors.push(i);corners.set(key,neighbors);
  }
  const buildings=new Map<number,Wall[]>();
  for(const [i,wall] of walls.entries()){
    const j=root(i),building=buildings.get(j);
    if(building)building.push(wall);else buildings.set(j,[wall]);
  }
  return buildings.values();
}

const brick=[0x975f46,0x774f44,0x92745d,0xab7454,0x865748,0xb58e6c];
const limestone=[0xc1b496,0xc9c0ad,0xbeb5a3,0xa39b8a,0xa9a49a];
const paint=[0x646e6b,0x8c9292,0x7a796a,0x9b9281,0x748391];
const zinc=[0x819397,0x667675,0x757e87,0x525e62];
const palette=(colors:readonly number[],seed:number,salt:number)=>colors[Math.floor(random(seed,salt)*colors.length)];
function buildingPlan(walls:readonly Wall[],seed:number):Plan|undefined{
  const height=Math.max(...walls.map(w=>w.top-w.low));
  const entries=walls.flatMap(w=>w.entries);
  const district=walls[0].district;
  if(!district&&walls.length===1&&height<6.6&&walls[0].width<9.5)return;
  if(entries.some(door=>door.kind==='home'||civicDoors.has(door.kind)))return;
  if(district==='square-stone')return {
    material:2,body:0xb3a188,trim:0xcbbfa8,frame:0x364141,base:0x77756d,
    pane:.64,pitch:3.7,sash:.63,recess:.19,
  };
  if(district==='square-siding')return {
    material:5,body:0xb9bbae,trim:0xced0c1,frame:0x3b484a,base:0x898b80,
    pane:.54,pitch:3.43,sash:.58,recess:.235,
  };
  const choice=random(seed,2);
  const metal=walls.some(w=>w.finish==='metal');
  const glass=walls.some(w=>w.finish==='glass');
  const shutter=height<6.8&&walls.some(w=>w.width>=16)&&choice>.35;
  const ribbon=height>7.8&&(glass||(!metal&&choice>.77));
  const factory=metal||shutter;
  const material:Material=factory||ribbon?3:choice<.36||walls.some(w=>w.finish==='brick')?1:2;
  const span=ribbon?2.52:factory?4.72:material===1?2.76:3.21;
  return {
    material,body:palette(material===1?brick:material===2?limestone:ribbon?zinc:paint,seed,5),
    trim:palette(material===3?zinc:limestone,seed,6),frame:palette([0x414441,0x49423d,0x34444a,0x62594a],seed,7),
    base:palette([0x656057,0x777065,0x767672,0x514e49],seed,8),
    pane:ribbon?.80:factory?.65:material===1?.50+choice*.25:.52,
    pitch:span*(.88+random(seed,9)*.24),sash:ribbon?.66:factory?.46:material===1?.56:.63,
    recess:ribbon?.096:factory?.128:.143+random(seed,10)*.084,
  };
}

type Corner = readonly [along:number,y:number,inset:number];
class ShellBatch{
  private readonly positions:number[]=[];
  private readonly colors:number[]=[];
  private readonly uv:number[]=[];
  private readonly surfaces:number[]=[];
  private readonly indices:number[]=[];
  private readonly tint=new Color();

  get faces(){return this.indices.length/3;}

  private quad(wall:Wall,corners:readonly [Corner,Corner,Corner,Corner],material:Material,color:number,shade=1){
    const offset=this.positions.length/3;
    this.tint.setHex(color).multiplyScalar(shade);
    for(const [i,[u,y,d]] of corners.entries()){
      this.positions.push(wall.center.x+wall.tangent.x*u+wall.normal.x*d,y,
        wall.center.z+wall.tangent.z*u+wall.normal.z*d);
      this.colors.push(this.tint.r,this.tint.g,this.tint.b);
      this.uv.push(material===4?(i===1||i===2?1:0):u,material===4?(i>=2?1:0):y);
      this.surfaces.push(material);
    }
    this.indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }

  private panel(w:Wall,l:number,r:number,b:number,t:number,d:number,material:Material,color:number,shade=1){
    if(r-l<.009||t-b<.009)return;
    this.quad(w,[[l,b,d],[r,b,d],[r,t,d],[l,t,d]],material,color,shade);
  }

  private trim(w:Wall,l:number,r:number,b:number,t:number,inner:number,outer:number,color:number){
    this.panel(w,l,r,b,t,outer,0,color);
    this.quad(w,[[l,t,outer],[r,t,outer],[r,t,inner],[l,t,inner]],0,color,1.09);
    this.quad(w,[[l,b,inner],[r,b,inner],[r,b,outer],[l,b,outer]],0,color,.67);
    this.quad(w,[[r,b,outer],[r,b,inner],[r,t,inner],[r,t,outer]],0,color,.81);
    this.quad(w,[[l,b,inner],[l,b,outer],[l,t,outer],[l,t,inner]],0,color,.81);
  }

  private sill(w:Wall,l:number,r:number,y:number,depth:number,color:number){
    this.panel(w,l,r,y-.055,y+.015,depth+.079,0,color);
    this.quad(w,[[l,y+.015,depth+.079],[r,y+.015,depth+.079],[r,y+.015,depth-.012],[l,y+.015,depth-.012]],0,color,1.09);
  }

  /** Segmented limestone lintels and deep heads meet the jambs without putting
   * the original wall or window plane through the opening. */
  private segmentalHead(w:Wall,left:number,right:number,spring:number,rise:number,
    outer:number,back:number,plan:Plan,shade:number){
    const cap=spring+rise+.20;
    const profile=[.04,.60,.89,1,.89,.60,.04];
    const span=(right-left)/6;
    for(let i=0;i<6;i++){
      const l=left+i*span,r=l+span;
      const a=spring+profile[i]*rise,b=spring+profile[i+1]*rise;
      this.quad(w,[[l,a,outer],[r,b,outer],[r,cap,outer],[l,cap,outer]],plan.material,plan.body,shade);
      this.quad(w,[[l,spring,back],[r,spring,back],[r,b,back],[l,a,back]],0,plan.frame,.57);
      this.quad(w,[[l,a,back],[r,b,back],[r,b,outer],[l,a,outer]],0,plan.trim,.58);
      const joint=.013;
      const slope=(b-a)/span;
      this.quad(w,[[l+joint,a+joint*slope,outer+.068],[r-joint,b-joint*slope,outer+.068],
        [r-joint,b+.125-joint*slope,outer+.068],[l+joint,a+.125+joint*slope,outer+.068]],
      0,plan.trim,i===2||i===3?1.11:.96);
    }
    return cap;
  }

  add(w:Wall,plan:Plan,seed:number){
    const {width,low,top,center,tangent,entries}=w;
    const height=top-low,left=-width*.5,right=width*.5,d=plan.recess;
    const stone=w.district==='square-stone', clapboard=w.district==='square-siding';
    const floors=stone?2:height<4.9?1:Math.max(2,Math.min(8,Math.round(height/(3.33+random(seed,11)*.42))));
    const ground=stone?Math.min(4.12,height*.55):height/floors;
    const upper=floors>1?(height-ground)/(floors-1):ground;
    // The surveyed bays break into three separate elevation treatments.
    // The taller west sections have paired windows, while the pair of lower
    // end sections are set out as three narrow sashes and a thick end pier.
    const bays=stone?(center.x>=603?3:2):Math.max(1,Math.min(20,Math.round(width/plan.pitch)));
    const period=width/bays;
    const protectedRun=entries.map(door=>{
      const [x,,z]=door.point,u=(x-center.x)*tangent.x+(z-center.z)*tangent.z;
      const pad=Math.max(.68,door.width*.5)+.32;
      return {left:u-pad,right:u+pad};
    });
    const casing=plan.material===3?.052:.094;
    for(let floor=0;floor<floors;floor++)for(let bay=0;bay<bays;bay++){
      const storey=floor===0?ground:upper;
      const y=floor===0?low:low+ground+upper*(floor-1);
      const l=left+period*bay,r=l+period,ceiling=y+storey;
      // Keep the shell, modeled entry, and approach intact wherever this bay
      // intersects a surveyed doorway. Upper floors continue across the entry.
      if(floor===0&&protectedRun.some(entry=>l<entry.right&&r>entry.left))continue;
      const value=random(seed+bay*13,floor+16),trim=plan.trim;
      const facadeDepth=d+(stone?.105:plan.material===3&&bay%3===1?.033:0);
      const zBack=(plan.material===5?.112:.019)+(bay%2)*.002;
      const arch=stone&&floor===0;
      const sill=y+storey*(arch?.155:floor===0&&floors>1?.183:.178+.055*value);
      const head=Math.min(ceiling-(arch?.68:.33),sill+storey*(arch?.56:plan.sash));
      const shade=.94+value*.12;
      const baseEnd=y+Math.min(.48,storey*.15);
      const hasPane=head-sill>.56&&(floor>0||plan.material!==3||value>.16);
      if(!hasPane){
        this.panel(w,l,r,y,ceiling,facadeDepth,plan.material,plan.body,shade);
        continue;
      }
      const share=arch?.74:clapboard?.45:stone&&center.x>=603?.49:plan.pane;
      const opening=Math.min(period*.90,period*share*(.91+random(seed,bay+22)*.18));
      const q0=(l+r-opening)*.5,q1=q0+opening;
      this.panel(w,l,r,y,floor===0?baseEnd:sill,facadeDepth,plan.material,floor===0?plan.base:plan.body,shade);
      if(floor===0)this.panel(w,l,r,baseEnd,sill,facadeDepth,plan.material,plan.body,shade);
      this.panel(w,l,q0,sill,head,facadeDepth,plan.material,plan.body,shade);
      this.panel(w,q1,r,sill,head,facadeDepth,plan.material,plan.body,shade);
      if(arch){
        const rise=Math.min(.365,opening*.145);
        const cap=this.segmentalHead(w,q0,q1,head,rise,facadeDepth,zBack,plan,shade);
        this.panel(w,l,q0,head,cap,facadeDepth,plan.material,plan.body,shade);
        this.panel(w,q1,r,head,cap,facadeDepth,plan.material,plan.body,shade);
        this.panel(w,l,r,cap,ceiling,facadeDepth,plan.material,plan.body,shade);
      }else{
        this.panel(w,l,r,head,ceiling,facadeDepth,plan.material,plan.body,shade);
        this.quad(w,[[q0,head,zBack],[q1,head,zBack],[q1,head,facadeDepth],[q0,head,facadeDepth]],0,trim,.63);
      }
      this.quad(w,[[q0,sill,facadeDepth],[q0,sill,zBack],[q0,head,zBack],[q0,head,facadeDepth]],0,trim,.66);
      this.quad(w,[[q1,sill,zBack],[q1,sill,facadeDepth],[q1,head,facadeDepth],[q1,head,zBack]],0,trim,.70);
      this.quad(w,[[q0,sill,facadeDepth],[q1,sill,facadeDepth],[q1,sill,zBack],[q0,sill,zBack]],0,trim,.91);
      this.panel(w,q0,q1,sill,head,zBack,4,0xa9b6b8,.87+value*.22);
      const frameDepth=zBack+.058;
      const midpoint=(q0+q1)*.5;
      if(opening>1.06)this.panel(w,midpoint-casing*.3,midpoint+casing*.3,sill,head,frameDepth,0,plan.frame);
      if(plan.material===1||floor===0||stone||clapboard){
        const cross=sill+(head-sill)*.66;
        this.panel(w,q0,q1,cross-casing*.24,cross+casing*.24,frameDepth,0,plan.frame);
      }
      this.sill(w,q0-.053,q1+.053,sill,facadeDepth,trim);
      if(!arch){
        const lintel=plan.material===3?.075:.145;
        this.panel(w,q0-.047,q1+.047,head-.012,head+lintel,facadeDepth+.032,0,trim);
      }
      if(stone||clapboard){
        const jamb=clapboard?.105:.145;
        for(const [x0,x1] of [[q0-jamb,q0],[q1,q1+jamb]]){
          this.trim(w,x0,x1,sill,head,facadeDepth-.009,facadeDepth+.046,trim);
        }
        if(stone&&bay===0)this.trim(w,l,l+.26,y+.14,ceiling-.04,facadeDepth-.009,facadeDepth+.089,0xb0a38c);
        if(clapboard&&floor===0)this.trim(w,l,r,baseEnd-.047,baseEnd+.029,facadeDepth-.009,facadeDepth+.075,0x9b998b);
      }
    }
    for(let floor=1;floor<floors;floor++){
      const y=low+ground+upper*(floor-1);
      if(stone){
        this.trim(w,left,right,y-.093,y+.078,d+.098,d+.204,plan.trim);
        this.trim(w,left,right,y-.175,y-.09,d+.095,d+.153,0x948775);
      }else if(plan.material!==1||floor<=2)this.trim(w,left,right,y-.056,y+.071,d-.037,d+.077,plan.trim);
    }
    // Projected roof profiles carry to middle distance. A thinner, darker
    // undersill offsets the coping so the roof's own surveyed edge stays legible.
    if(stone){
      this.trim(w,left,right,top-.278,top-.12,d+.093,d+.173,0xa39782);
      this.trim(w,left-.011,right+.011,top-.15,top-.059,d+.097,d+.228,plan.trim);
    }else if(!w.sloped){
      const cap=plan.material===1?.29:plan.material===2?.24:.15;
      this.trim(w,left-.024,right+.024,top-cap,top-.036,.008,d+.082,plan.trim);
      this.trim(w,left-.039,right+.039,top-.069,top+.029,.009,d+.133,plan.trim);
    }
  }

  mesh(material:MeshStandardMaterial,inverse:Matrix4){
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uv,2));
    geometry.setAttribute('replicaShellSurface',new Float32BufferAttribute(this.surfaces,1));
    geometry.setIndex(this.indices);
    geometry.applyMatrix4(inverse);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const mesh=new Mesh(geometry,material);
    mesh.name='Surveyed wall skins with architectural bays';
    mesh.receiveShadow=true;
    return mesh;
  }
}

function shellMaterial(night:{value:number}){
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.02});
  material.customProgramCacheKey=()=> 'replica-surveyed-shells';
  material.onBeforeCompile=shader=>{
    const varyings=`
      varying vec3 vShellWorld;
      varying vec3 vShellNormal;
      varying vec2 vShellUV;
      varying float vShellSurface;`;
    shader.uniforms.replicaShellNight=night;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>\n${varyings}
        attribute float replicaShellSurface;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vShellWorld=(modelMatrix*vec4(position,1.0)).xyz;
        vShellNormal=normalize(mat3(modelMatrix)*normal);
        vShellUV=uv;
        vShellSurface=replicaShellSurface;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>\n${varyings}
        uniform float replicaShellNight;
        ${detailFunctions}
        float shellHash(vec2 p){return fract(sin(dot(p,vec2(43.81,101.77)))*15243.769);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float facadeGlass=step(3.5,vShellSurface)*(1.0-step(4.5,vShellSurface));
        vec2 grain=vShellUV;
        // Height in metres and roughness of the coursed finish, read after the normal.
        float shellHeight=0.0;
        float shellRough=-1.0;
        if (vShellSurface>.5&&vShellSurface<3.5) {
          bool brick=vShellSurface<1.5;
          bool stone=vShellSurface>=1.5&&vShellSurface<2.5;
          vec2 courses=brick?vec2(.242,.078):stone?vec2(.84,.31):vec2(.23,6.2);
          vec2 masonry=grain/courses;
          vec2 footprint=fwidth(masonry);
          masonry.x+=brick?.5*mod(floor(masonry.y),2.0):stone?.33*mod(floor(masonry.y),3.0):0.0;
          vec2 edge=.5-abs(fract(masonry)-.5);
          vec2 joints=1.0-smoothstep(vec2(.019,.046),vec2(.043,.091)+footprint,edge);
          float filtr=1.0-smoothstep(.22,.96,max(footprint.x,footprint.y));
          float mortar=(brick||stone?max(joints.x,joints.y):joints.x)*filtr;
          float block=shellHash(floor(masonry))-.5;
          float rib=smoothstep(.02,.13,fract(masonry.x))-.3*smoothstep(.66,.94,fract(masonry.x));
          float surface=brick?.27:stone?.14:.08;
          float broad=sin(grain.x*.67+grain.y*.21)*sin(grain.x*.29-grain.y*.76);
          diffuseColor.rgb*=1.0+block*surface*filtr+broad*.048+rib*.14*filtr*float(!brick&&!stone);
          vec3 seam=brick?vec3(.214,.176,.134):stone?vec3(.152,.141,.124):diffuseColor.rgb*.52;
          diffuseColor.rgb=mix(diffuseColor.rgb,seam,mortar*.68);
          float pit=detailNoise(vec3(grain*46.0,1.0));
          float nearGrain=1.0-smoothstep(.08,.4,max(footprint.x,footprint.y));
          diffuseColor.rgb*=1.0+(pit-.5)*.13*nearGrain;
          shellRough=mix(brick?.72+.24*(block+.5):stone?.76+.2*(block+.5):.66+.12*(block+.5),brick||stone?.97:.86,mortar);
          shellHeight=(brick||stone?-.007:-.012)*mortar+(pit-.5)*.002*nearGrain;
        }
        if(vShellSurface>4.5) {
          float reveal=fract(grain.y/.168);
          float course=(1.0-smoothstep(.01,.25+fwidth(grain.y)/.168,reveal))*.22;
          float grainTint=sin(grain.x*12.1+grain.y*43.0)*sin(grain.x*21.35-grain.y*71.6);
          diffuseColor.rgb*=.97-course+.027*grainTint;
        }
        float glassLamp=0.0;
        if(facadeGlass>.5) {
          vec3 normal=normalize(vShellNormal);
          vec3 view=normalize(cameraPosition-vShellWorld);
          float angle=max(.12,dot(view,normal));
          vec3 reflection=reflect(-view,normal);
          float sky=smoothstep(-.2,.68,reflection.y);
          float forest=smoothstep(-.13,.12,reflection.y+sin(reflection.x*15.1+reflection.z*8.7)*.048)
            *(1.0-smoothstep(.03,.31,reflection.y));
          float cloud=smoothstep(.38,.77,cos(dot(reflection,vec3(13.0,7.3,5.7)))*sin(reflection.z*11.1+reflection.y*6.2));
          vec3 mirror=mix(vec3(.069,.072,.056),vec3(.211,.292,.354),sky);
          mirror=mix(mirror,vec3(.082,.115,.089),forest*.55);
          mirror+=vec3(.120,.126,.130)*cloud*sky*.61;
          vec3 tangent=normalize(cross(vec3(0.0,1.0,0.0),normal));
          vec2 room=vShellUV-vec2(dot(view,tangent),view.y)*.061/angle;
          float curtain=smoothstep(.46,.62,room.x+sin(room.y*1.7)*.025);
          float lower=smoothstep(.06,.35,room.y);
          glassLamp=step(.67,shellHash(floor(vShellWorld.xz*.81)+floor(vShellWorld.y*.67)))*lower;
          vec3 inside=mix(vec3(.027,.024,.019),vec3(.099,.079,.057),lower);
          inside+=curtain*vec3(.044,.039,.030);
          float reflectivity=.30+.54*pow(1.0-angle,2.0);
          vec2 sashEdge=min(vShellUV,1.0-vShellUV);
          float sash=1.0-smoothstep(.025,.057,min(sashEdge.x,sashEdge.y));
          diffuseColor.rgb*=mix(mix(inside,mirror*(1.0-replicaShellNight*.63),reflectivity),vec3(.032,.034,.032),sash);
        }`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        if(shellRough>0.0) roughnessFactor=shellRough;
        roughnessFactor=mix(roughnessFactor,.22,facadeGlass);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        if(shellRough>0.0) normal=detailBump(normal,-vViewPosition,shellHeight);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=glassLamp*replicaShellNight*vec3(.21,.118,.045);`);
  };
  return material;
}

/** Batches the rich shell replacements spatially, while retaining the original
 * building and exact collision meshes as the lower quality/eviction path. */
export function buildReplicaArchitecturalShells(scene:Group,group:Group,sources:readonly ReplicaFacadeSource[],
  doors:readonly Door[],night:{value:number}):ReplicaShellCharts {
  const byCell=new Map<string,{batch:ShellBatch; faces:number}>();
  const used=new Map<Mesh,Set<number>>();
  let faces=0,charts=0;
  const registeredSiding:ReplicaFacadeSource[]=[];
  if(doors.some(door=>door.key==='AGIO1577001'&&door.kind==='generic'))scene.traverse(object=>{
    if(object instanceof Mesh&&object.userData.group==='new_shells'&&!Array.isArray(object.material)&&
      object.material.name==='Painted lap siding')
      registeredSiding.push({mesh:object,finish:'siding'});
  });
  const buildings=Array.from(groupWalls(readWalls([...sources,...registeredSiding],doors)));
  const priority=(walls:readonly Wall[])=>walls[0].district?800:
    Math.max(...walls.map(w=>Math.min(540,w.width*(w.top-w.low))));
  buildings.sort((a,b)=>priority(b)-priority(a));
  for(const walls of buildings){
    if(charts>=chartLimit||faces>=architecturalShellFaceLimit-350)break;
    const x=walls.reduce((sum,w)=>sum+w.center.x,0)/walls.length;
    const z=walls.reduce((sum,w)=>sum+w.center.z,0)/walls.length;
    const seed=Math.round(x*3.77+z*7.13);
    const plan=buildingPlan(walls,seed);
    if(!plan)continue;
    const key=cell(x,z,architecturalShellCellSize);
    const current=byCell.get(key)??{batch:new ShellBatch(),faces:0};
    if(current.faces>=3000)continue;
    for(const wall of walls){
      const width=wall.width,height=wall.top-wall.low;
      const estimate=wall.district==='square-stone'?(wall.center.x>=603?3:2)*172+56:
        (wall.district==='square-siding'?63:44)*Math.ceil(width/plan.pitch)*Math.ceil(height/3.25)+100;
      if(charts>=chartLimit||current.faces+estimate>6100||faces+estimate>architecturalShellFaceLimit)continue;
      const before=current.batch.faces;
      current.batch.add(wall,plan,seed);
      const count=current.batch.faces-before;
      if(!count)continue;
      current.faces+=count;faces+=count;charts++;
      const marks=used.get(wall.mesh)??new Set<number>();
      marks.add(wall.chart);used.set(wall.mesh,marks);
    }
    if(current.faces)byCell.set(key,current);
  }
  if(used.size){
    const material=shellMaterial(night),inverse=scene.matrixWorld.clone().invert();
    for(const {batch} of byCell.values())group.add(batch.mesh(material,inverse));
  }
  return used;
}
