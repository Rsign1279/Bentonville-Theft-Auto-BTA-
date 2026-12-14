import {BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, Vector3} from 'three';
import type {Door} from './BentonvilleStream';

export type HomeEdge={a:Vector3;b:Vector3};

export const homeStyles=[
  {wall:0x945a49,trim:0xb8a78d,door:0x493328,roof:0x504540,finish:1,eave:.27,pitch:.66,hip:.37,
    windows:'picture',garage:'carriage',cover:'hip',cladding:'masonry'},
  {wall:0x647e89,trim:0xe4dfce,door:0x50372c,roof:0x373e44,finish:2,eave:.44,pitch:.70,hip:0,
    windows:'craftsman',garage:'sectional',cover:'gable',cladding:'wainscot'},
  {wall:0xa69a78,trim:0xe3d8b9,door:0x3f4842,roof:0x666353,finish:3,eave:.32,pitch:.50,hip:.23,
    windows:'shutters',garage:'vertical',cover:'shed',cladding:'framed'},
  {wall:0xb0bcb4,trim:0xe9e4d6,door:0x744233,roof:0x605048,finish:2,eave:.36,pitch:.67,hip:0,
    windows:'sash',garage:'paneled',cover:'gable',cladding:'banded'},
  {wall:0xab9d89,trim:0xd1c6b4,door:0x545a52,roof:0x545a55,finish:4,eave:.43,pitch:.45,hip:.39,
    windows:'ribbon',garage:'flush',cover:'shed',cladding:'corner'},
] as const;
type HomeStyle=typeof homeStyles[number];

type Wall={a:Vector3;tx:number;tz:number;nx:number;nz:number;length:number};
type Aperture={left:number;right:number;bottom:number;top:number;kind:'door'|'garage'|'window'};
type Garage={x:number;z:number;nx:number;nz:number};
const garageByDoor=new WeakMap<Door,Garage>();
export const residentialGarage=(door:Door)=>garageByDoor.get(door);
const finishCount=6;
const textureCell=64;
let surfacePixels:Uint8Array<ArrayBuffer>|undefined;

function surfaces(){
  const width=finishCount*textureCell;
  if(!surfacePixels){
    surfacePixels=new Uint8Array(width*textureCell*4);
    for(let y=0;y<textureCell;y++)for(let x=0;x<textureCell;x++)for(let kind=0;kind<finishCount;kind++){
      const hash=Math.imul(x+161,683957)^Math.imul(y+3,7136491);
      const fleck=((hash>>>7)&31)-15;
      const joint=y%16;
      const head=(x+(Math.floor(y/16)%2)*16)%32;
      const grain=6*Math.sin(x*.38+y*.028)+4*Math.cos(x*.16+y*.016);
      const value=[240,
        joint<2||head<2?164:225+fleck*.64+6*Math.sin(Math.floor(y/16)+Math.floor(x/32)*3),
        joint<2?164:231+fleck*.25+(joint===2?15:4*Math.sin(y*.7)),
        x%16<2?172:227+grain+fleck*.28,
        229+fleck*.58,
        143+83*y/(textureCell-1)+Math.max(0,Math.sin((x-y*.45)*.23))*15,
      ][kind];
      const i=(y*width+x+kind*textureCell)*4;
      surfacePixels.set([value,value,value,255],i);
    }
  }
  const map=new DataTexture(surfacePixels,width,textureCell,RGBAFormat);
  map.colorSpace=SRGBColorSpace;
  map.minFilter=LinearMipmapLinearFilter;
  map.magFilter=LinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  const result=new MeshStandardMaterial({map,vertexColors:true,roughness:.77,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  result.customProgramCacheKey=()=> 'replica-residential-fronts-v3';
  result.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float homeFinish; varying float vHomeFinish; varying vec2 vHomeSurface;`)
      .replace('#include <uv_vertex>',`#include <uv_vertex>
      vHomeFinish = homeFinish; vHomeSurface = uv;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying float vHomeFinish; varying vec2 vHomeSurface;`)
      .replace('#include <map_fragment>',`float houseBrick = 1.0 - step(.25,abs(vHomeFinish-1.0));
        vec2 houseScale = mix(vec2(1.07,1.55),vec2(2.27,3.22),houseBrick);
        vec2 houseUV = vHomeSurface * houseScale;
        vec2 houseLocal = mix(fract(houseUV),fract(vHomeSurface),step(4.5,vHomeFinish));
        vec2 houseTile = vec2((vHomeFinish + .035 + .93 * houseLocal.x)/${finishCount}.,.035+.93*houseLocal.y);
        vec3 houseGrain = textureGrad(map,houseTile,dFdx(houseUV)*vec2(.93/${finishCount}.,.93),
          dFdy(houseUV)*vec2(.93/${finishCount}.,.93)).rgb;
        diffuseColor.rgb *= mix(vec3(.89),houseGrain,1.0-smoothstep(.11,.64,length(fwidth(houseUV))));`);
  };
  return result;
}

function asWall({a,b}:HomeEdge):Wall{
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  return {a,length,tx:dx/length,tz:dz/length,nx:-dz/length,nz:dx/length};
}

const offset=(wall:Wall,x:number,z:number)=>(x-wall.a.x)*wall.tx+(z-wall.a.z)*wall.tz;
const detachedFronts=new WeakMap<Group, Group>();

function wallTint(style:HomeStyle,id:number){
  const variation=((Math.imul(id+17,7310429)>>>9)&15)/15;
  return new Color(style.wall).multiplyScalar(.87+variation*.24).getHex();
}

export function setResidentialDetail(scene:Group,enabled:boolean){
  const mesh=detachedFronts.get(scene);
  if(mesh)mesh.visible=enabled;
}

/** A shared draw for street-facing cladding and trim fitted to the actual shell edges. */
export class ResidentialFronts {
  private positions:number[]=[];
  private colors:number[]=[];
  private uvs:number[]=[];
  private finishes:number[]=[];
  private indices:number[]=[];
  private tint=new Color();

  private pane(wall:Wall,start:number,end:number,bottom:number,top:number,depth:number,finish:number,color:number){
    if(end-start<.025||top-bottom<.025)return;
    const id=this.positions.length/3;
    this.tint.set(color);
    for(const [u,y] of [[start,bottom],[end,bottom],[end,top],[start,top]]){
      this.positions.push(wall.a.x+wall.tx*u+wall.nx*depth,y,wall.a.z+wall.tz*u+wall.nz*depth);
      this.colors.push(this.tint.r,this.tint.g,this.tint.b);
      this.uvs.push(finish===5?(u-start)/(end-start)*.98+.01:u,finish===5?(y-bottom)/(top-bottom)*.98+.01:y);
      this.finishes.push(finish);
    }
    this.indices.push(id,id+1,id+2,id,id+2,id+3);
  }

  home(edges:readonly HomeEdge[],roof:number,door:Door){
    const [x,y,z]=door.point,[nx,nz]=door.normal;
    const walls=edges.map(asWall).filter(({length})=>length>=2.8);
    const front=walls.filter(wall=>{
      const u=offset(wall,x,z);
      return wall.nx*nx+wall.nz*nz>=.89&&u>=.33&&u<=wall.length-.33&&
        Math.abs((x-wall.a.x)*wall.nx+(z-wall.a.z)*wall.nz)<.47;
    }).sort((a,b)=>
      Math.abs((x-a.a.x)*a.nx+(z-a.a.z)*a.nz)-Math.abs((x-b.a.x)*b.nx+(z-b.a.z)*b.nz))[0];
    if(!front)return false;
    const style=homeStyles[door.id%homeStyles.length];
    const wallSet=walls.length<=8?walls:[front,...walls.filter(wall=>wall!==front&&wall.length>=5).slice(0,4)];
    const ground=y-.03;
    const height=roof-y;
    const top=roof-.022;
    for(const wall of wallSet){
      const {length}=wall;
      const features:Aperture[]=[];
      const entrance=wall===front?offset(wall,x,z):undefined;
      const half=Math.max(.45,Math.min(.78,door.width*.5));
      if(entrance!==undefined){
        features.push({left:entrance-half,right:entrance+half,bottom:ground,top:y+2.145,kind:'door'});
        const side=entrance>=length/2?-1:1;
        const position=entrance+side*(half+1.95);
        if(length>=6.8&&position-1.31>.22&&position+1.31<length-.22){
          features.push({left:position-1.31,right:position+1.31,bottom:ground,top:y+2.23,kind:'garage'});
          garageByDoor.set(door,{x:wall.a.x+wall.tx*position,z:wall.a.z+wall.tz*position,nx:wall.nx,nz:wall.nz});
        }
      }
      const wide=style.windows==='picture'||style.windows==='ribbon';
      const street=wall===front;
      const count=Math.max(1,Math.min(5,Math.floor(length/(street&&wide?3.65:2.65))));
      const floors=height>4.85?2:1;
      for(let floor=0;floor<floors;floor++)for(let i=0;i<count;i++){
        const center=length*(i+.58)/(count+.16);
        const picture=street&&wide&&floor===0;
        const halfWidth=Math.min(picture?1.08:style.windows==='sash'?.44:.57,length/(count*3.3));
        const windowHeight=style.windows==='sash'?1.40:style.windows==='ribbon'?1.02:1.23;
        const bottom=y+(style.windows==='ribbon'?.96:.76)+floor*2.37;
        const window:Aperture={left:center-halfWidth,right:center+halfWidth,bottom,top:Math.min(top-.17,bottom+windowHeight),kind:'window'};
        if(window.top-window.bottom>.50&&features.every(opening=>window.right+.22<opening.left||window.left-.22>opening.right||window.bottom>.17+opening.top))features.push(window);
      }
      this.clad(wall,ground,top,style,door.id);
      for(const aperture of features){
        if(aperture.kind!=='door'){
          this.aperture(wall,aperture,style,street&&features.some(opening=>opening.kind!=='window'&&
            (Math.abs(aperture.left-opening.right)<.42||Math.abs(aperture.right-opening.left)<.42)));
          continue;
        }
        // The archive already puts the solid painted joinery in front of
        // the wall. Mount the new entry face against that door plane.
        const fitted=(x-wall.a.x)*wall.nx+(z-wall.a.z)*wall.nz+.119;
        const jamb=wall.a.clone().add(new Vector3(wall.nx*fitted,0,wall.nz*fitted));
        this.aperture({...wall,a:jamb},aperture,style);
      }
    }
    return true;
  }

  private clad(wall:Wall,ground:number,top:number,style:HomeStyle,id:number){
    const {length}=wall;
    const tint=wallTint(style,id);
    this.pane(wall,0,length,ground,top,.025,style.finish,tint);
    this.pane(wall,0,length,ground-.035,ground+.27,.032,4,0x7d776d);
    this.pane(wall,0,length,ground+.27,ground+.31,.040,0,style.trim);
    this.pane(wall,0,length,top-.166,top,.043,0,style.trim);
    if(style.cladding==='wainscot'){
      this.pane(wall,0,length,ground+.31,ground+.76,.032,1,0x9b8271);
      this.pane(wall,0,length,ground+.745,ground+.785,.042,0,0xb1a498);
    }
    if(style.cladding==='banded'&&top-ground>4.5){
      this.pane(wall,0,length,ground+2.6,top-.166,.032,3,tint);
      this.pane(wall,0,length,ground+2.53,ground+2.62,.047,0,style.trim);
    }
    if(style.cladding==='framed'||style.cladding==='banded'||style.cladding==='corner'){
      const width=style.cladding==='corner'?.14:.10;
      for(const x of [0,length-width])this.pane(wall,x,x+width,ground+.31,top-.15,.043,0,style.trim);
    }
  }

  private aperture(wall:Wall,feature:Aperture,style:HomeStyle,tight=false){
    const {left,right,bottom,top,kind}=feature;
    this.pane(wall,left-.085,right+.085,bottom-.07,top+.075,.041,0,0x413d34);
    this.pane(wall,left-.045,right+.045,bottom-.025,top+.043,.052,0,style.trim);
    if(kind==='window'){
      this.window(wall,feature,style,tight);
      return;
    }
    if(kind==='garage'){
      this.garage(wall,feature,style);
      return;
    }
    this.pane(wall,left+.04,right-.04,bottom+.033,top-.032,.064,3,style.door);
    this.pane(wall,left+.115,right-.115,top-.88,top-.18,.072,5,0x627986);
    const mid=(left+right)*.5;
    this.pane(wall,mid-.019,mid+.019,top-.86,top-.20,.078,0,style.door);
    this.pane(wall,left-.074,left+.046,bottom+.012,top+.069,.085,0,style.trim);
    this.pane(wall,right-.046,right+.074,bottom+.012,top+.069,.085,0,style.trim);
    this.pane(wall,left-.074,right+.074,top-.035,top+.068,.086,0,style.trim);
    this.pane(wall,left-.098,right+.098,bottom-.025,bottom+.05,.096,4,0x8e8982);
    this.tint.set(style.door).multiplyScalar(.62);
    const inset=this.tint.getHex();
    for(const [a,b] of [[left+.12,mid-.035],[mid+.035,right-.12]]){
      this.pane(wall,a,b,bottom+.19,bottom+.87,.075,0,inset);
      this.pane(wall,a+.022,b-.022,bottom+.22,bottom+.84,.079,3,style.door);
    }
    this.pane(wall,right-.18,right-.11,bottom+.99,bottom+1.047,.089,0,0xbba570);
  }

  private window(wall:Wall,{left,right,bottom,top}:Aperture,style:HomeStyle,tight:boolean){
    this.pane(wall,left+.035,right-.035,bottom+.04,top-.035,.063,5,0x6c8490);
    this.pane(wall,left-.078,right+.078,bottom-.048,bottom+.015,.080,0,style.trim);
    const width=right-left;
    const mullions=width>1.42||style.windows==='craftsman'?2:style.windows==='sash'?0:1;
    const base=style.windows==='craftsman'?top-.44:bottom+.045;
    for(let i=1;i<=mullions;i++){
      const x=left+(right-left)*i/(mullions+1);
      this.pane(wall,x-.018,x+.018,base,top-.03,.073,0,style.trim);
    }
    if(style.windows!=='ribbon'){
      const y=style.windows==='craftsman'?top-.44:bottom+(top-bottom)*.48;
      this.pane(wall,left+.035,right-.035,y-.015,y+.015,.074,0,style.trim);
    }
    if(style.windows==='shutters'&&!tight&&left>.28&&right<wall.length-.28){
      for(const [a,b] of [[left-.24,left-.065],[right+.065,right+.24]]){
        this.pane(wall,a,b,bottom+.02,top-.025,.068,3,style.door);
        this.pane(wall,a,b,bottom+.37,bottom+.408,.074,0,style.door);
      }
    }
    if(style.cladding==='masonry'){
      this.pane(wall,left-.070,right+.070,top+.052,top+.14,.059,4,0xb0a08c);
    }
  }

  private garage(wall:Wall,{left,right,bottom,top}:Aperture,style:HomeStyle){
    const carriage=style.garage==='carriage'||style.garage==='vertical';
    const width=right-left;
    this.pane(wall,left+.024,right-.024,bottom+.014,top-.016,.061,0,0x4d514e);
    if(carriage){
      const center=(left+right)*.5;
      const brickCottage=style.garage==='carriage';
      const finish=brickCottage?0x826b55:0x797566;
      for(const [a,b] of [[left+.055,center-.015],[center+.015,right-.055]]){
        this.pane(wall,a,b,bottom+.039,top-.039,.068,3,finish);
        this.pane(wall,a+.080,b-.080,bottom+.15,top-.12,.071,3,brickCottage?0x735b46:style.door);
        this.pane(wall,a+.13,b-.13,top-.46,top-.23,.075,5,0x56717a);
        this.pane(wall,a+.078,b-.078,bottom+.67,bottom+.711,.079,0,finish);
      }
      for(const x of [center-.093,center+.065])this.pane(wall,x,x+.032,bottom+.94,bottom+1.043,.080,0,0xa39373);
      return;
    }
    const rows=style.garage==='flush'?3:4;
    const rail=style.garage==='flush'?0x717976:style.trim;
    const height=(top-bottom-.085)/rows;
    for(let i=0;i<rows;i++){
      const y=bottom+.036+i*height;
      this.pane(wall,left+.054,right-.054,y,y+height-.018,.067,0,rail);
      if(style.garage==='paneled')for(const side of [.11,.56]){
        const x=left+side*width;
        this.pane(wall,x,x+width*.33,y+.08,y+height-.12,.071,2,0xb4b0a0);
      }
    }
    if(style.garage==='sectional')for(let i=0;i<4;i++){
      const x=left+.15+(width-.30)*i/4;
      this.pane(wall,x,x+(width-.30)*.213,top-.325,top-.165,.074,5,0x45616c);
    }
  }

  mount(scene:Group){
    if(!this.positions.length)return;
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uvs,2));
    geometry.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    geometry.setAttribute('homeFinish',new Float32BufferAttribute(this.finishes,1));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.applyMatrix4(scene.matrixWorld.clone().invert());
    geometry.computeBoundingSphere();
    const mesh=new Mesh(geometry,surfaces());
    mesh.receiveShadow=true;
    mesh.name='Residential facade architecture';
    const layer=new Group();
    layer.add(mesh);
    scene.add(layer);
    detachedFronts.set(scene,layer);
  }
}
