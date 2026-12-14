import {BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, Vector3} from 'three';
import type {Door} from './BentonvilleStream';

export type HomeEdge={a:Vector3;b:Vector3};

export const homeStyles=[
  {wall:0x955641,trim:0xc6b69b,door:0x493328,roof:0x52433c,finish:1,eave:.25,pitch:.69,hip:.37},
  {wall:0x657c85,trim:0xe2decb,door:0x50372c,roof:0x3c4042,finish:2,eave:.37,pitch:.76,hip:0},
  {wall:0xa99b75,trim:0xeee5ca,door:0x5d5945,roof:0x686858,finish:3,eave:.31,pitch:.57,hip:.23},
  {wall:0xb0beb7,trim:0xede7d7,door:0x744233,roof:0x554941,finish:2,eave:.42,pitch:.80,hip:0},
  {wall:0x8f8c7d,trim:0xc8bfa9,door:0x585143,roof:0x6c756c,finish:4,eave:.28,pitch:.58,hip:.39},
] as const;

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
    const front=walls.find(wall=>{
      const u=offset(wall,x,z);
      return wall.nx*nx+wall.nz*nz>=.90&&u>=.33&&u<=wall.length-.33&&
        Math.abs((x-wall.a.x)*wall.nx+(z-wall.a.z)*wall.nz)<.4;
    });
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
      const count=Math.max(1,Math.min(5,Math.floor(length/2.65)));
      const floors=height>4.85?2:1;
      for(let floor=0;floor<floors;floor++)for(let i=0;i<count;i++){
        const center=length*(i+.58)/(count+.16);
        const halfWidth=Math.min(entrance!==undefined?.57:.52,length/(count*3.4));
        const bottom=y+.76+floor*2.37;
        const window:Aperture={left:center-halfWidth,right:center+halfWidth,bottom,top:Math.min(top-.17,bottom+1.18),kind:'window'};
        if(window.top-window.bottom>.50&&features.every(opening=>window.right+.22<opening.left||window.left-.22>opening.right||window.bottom>.17+opening.top))features.push(window);
      }
      this.pane(wall,0,length,ground,top,.025,style.finish,style.wall);
      this.pane(wall,0,length,ground-.035,ground+.27,.032,4,0x81796e);
      this.pane(wall,0,length,ground+.27,ground+.31,.040,0,style.trim);
      this.pane(wall,0,length,top-.17,top,.043,0,style.trim);
      for(const aperture of features){
        if(aperture.kind!=='door'){
          this.aperture(wall,aperture,style);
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

  private aperture(wall:Wall,feature:Aperture,style:typeof homeStyles[number]){
    const {left,right,bottom,top,kind}=feature;
    this.pane(wall,left-.085,right+.085,bottom-.07,top+.075,.041,0,0x413d34);
    this.pane(wall,left-.045,right+.045,bottom-.025,top+.043,.052,0,style.trim);
    if(kind==='window'){
      this.pane(wall,left+.032,right-.032,bottom+.044,top-.035,.063,5,0x7290a1);
      this.pane(wall,left-.072,right+.072,bottom-.048,bottom+.015,.080,0,style.trim);
      const mid=(left+right)*.5;
      this.pane(wall,mid-.018,mid+.018,bottom+.045,top-.032,.073,0,style.trim);
      this.pane(wall,left+.034,right-.034,bottom+.57,bottom+.598,.073,0,style.trim);
      return;
    }
    if(kind==='garage'){
      this.pane(wall,left+.024,right-.024,bottom+.014,top-.016,.061,0,0x4d514e);
      const height=(top-bottom-.085)/5;
      for(let i=0;i<5;i++){
        const y=bottom+.036+i*height;
        this.pane(wall,left+.058,right-.058,y,y+height-.018,.067,0,style.trim);
      }
      for(let i=0;i<4;i++){
        const x=left+.15+(right-left-.30)*i/4;
        this.pane(wall,x,x+(right-left-.30)*.213,top-.312,top-.168,.074,5,0x45616c);
      }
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
