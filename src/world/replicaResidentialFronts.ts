import {BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, Vector3} from 'three';
import type {Door} from './BentonvilleStream';
import {skyReflective} from '../core/skyEnvironment';

export type HomeEdge={a:Vector3;b:Vector3};

export const homeStyles=[
  {wall:0x945a49,trim:0xb8a78d,door:0x493328,roof:0x504540,finish:1,eave:.27,pitch:.66,hip:.37,
    windows:'picture',garage:'carriage',cover:'hip',cladding:'masonry'},
  {wall:0x647e89,trim:0xc6c0ae,door:0x50372c,roof:0x373e44,finish:2,eave:.44,pitch:.70,hip:0,
    windows:'craftsman',garage:'sectional',cover:'gable',cladding:'wainscot'},
  {wall:0xa69a78,trim:0xc8bc9f,door:0x3f4842,roof:0x666353,finish:3,eave:.32,pitch:.50,hip:.23,
    windows:'shutters',garage:'vertical',cover:'shed',cladding:'framed'},
  {wall:0xb0bcb4,trim:0xcdc7b8,door:0x744233,roof:0x605048,finish:2,eave:.36,pitch:.67,hip:0,
    windows:'sash',garage:'paneled',cover:'gable',cladding:'banded'},
  {wall:0xab9d89,trim:0xbcb2a0,door:0x545a52,roof:0x545a55,finish:4,eave:.43,pitch:.45,hip:.39,
    windows:'ribbon',garage:'flush',cover:'shed',cladding:'corner'},
] as const;
type BaseStyle=typeof homeStyles[number];
type HomeStyle=Omit<BaseStyle,'wall'|'trim'|'door'|'roof'>&{
  wall:number;trim:number;door:number;roof:number;shutters:boolean;planting:boolean;
  roofForm?:'gable'|'hip'|'saltbox'|'gambrel';
  roofProfile?:Pick<BaseStyle,'eave'|'pitch'|'hip'>;
  frontage?:'picture'|'paired'|'staggered'|'sash';
  porchSpan?:number;pictureSpan?:number;
  cottage?:boolean;
};

type BlockStyle={base:number;wall:number;trim:number;roof:number;door:number;
  roofForm:NonNullable<HomeStyle['roofForm']>;frontage:NonNullable<HomeStyle['frontage']>;porchSpan:number;
  roofProfile?:HomeStyle['roofProfile'];wallFinish?:HomeStyle['finish'];pictureSpan?:number;cottage?:boolean};

// Adjacent houses along NW J and its western cross streets were fitted as
// complete rows. IDs refer only to buildings in the shipped entrance survey.
const blockStyles:readonly BlockStyle[]=[
  {base:0,wall:0x9a5c48,trim:0xe0c9a3,roof:0x587383,door:0x343e46,roofForm:'hip',frontage:'picture',porchSpan:1.36},
  {base:1,wall:0x5a707b,trim:0xe6e1d2,roof:0x8a5f48,door:0x64513b,roofForm:'saltbox',frontage:'paired',porchSpan:1.48},
  {base:2,wall:0xb7a273,trim:0xe4dbbf,roof:0x65806a,door:0x575542,roofForm:'gable',frontage:'staggered',porchSpan:1.26},
  {base:3,wall:0xd2d0bc,trim:0x68695f,roof:0x9a7650,door:0x704638,roofForm:'gambrel',frontage:'sash',porchSpan:1.70},
  {base:4,wall:0x929579,trim:0xe2d9c3,roof:0x4a4f55,door:0x44524c,roofForm:'hip',frontage:'staggered',porchSpan:1.30},
  {base:1,wall:0x9daba0,trim:0xd8d3c3,roof:0x647b92,door:0x69442d,roofForm:'gable',frontage:'picture',porchSpan:1.62},
  {base:0,wall:0x875242,trim:0xd6b893,roof:0x6e8a68,door:0x563e30,roofForm:'gable',frontage:'paired',porchSpan:1.44},
  {base:3,wall:0xc5ac8c,trim:0xf0e3c4,roof:0x4a6480,door:0x473c3a,roofForm:'saltbox',frontage:'sash',porchSpan:1.63},
  {base:2,wall:0x9a5c46,trim:0xd4c6ad,roof:0xa07a58,door:0x46372d,roofForm:'hip',frontage:'staggered',porchSpan:1.26,wallFinish:1,
    roofProfile:{eave:.27,pitch:.66,hip:.37}},
  {base:1,wall:0x64848d,trim:0xd9d5c3,roof:0x7a5a46,door:0x69442d,roofForm:'gable',frontage:'picture',porchSpan:1.62},
  {base:0,wall:0x9a6554,trim:0xe1ca9e,roof:0x3f4a56,door:0x365253,roofForm:'hip',frontage:'picture',porchSpan:1.44,pictureSpan:2.45,
    roofProfile:{eave:.27,pitch:.66,hip:.37},cottage:true},
  {base:2,wall:0x576f83,trim:0xd9cfba,roof:0x8b7a60,door:0x575542,roofForm:'gable',frontage:'staggered',porchSpan:1.26},
];

const residentialRows=new Map<number,number>([
  [1262,4],[1263,3],[1264,1],[1265,10],[1266,11],[1267,9],[1268,3],[1269,0],[1270,7],[1271,4],
  [1278,1],[1279,0],[1280,8],[1281,5],[1282,4],[1283,7],
  [4294,2],[4295,1],[4296,0],[4297,5],[4300,4],[4301,3],[4302,6],
  [4303,5],[4304,3],[4305,6],[4306,4],[4307,2],[4308,7],[4309,0],[4310,1],[4311,6],[4312,5],[4319,1],[4320,7],
]);

// Repeated survey shells share five structural types. Paint, roofing, doors
// and shutters are chosen separately so neighbouring copies read as distinct
// homes from the street and from above.
const brickWalls=[0x945a49,0x8a4f3f,0xa0705a,0x7d5546,0xb08a6e,0x9c6650,0x84604f] as const;
const sidingWalls=[0x647e89,0xa69a78,0xb0bcb4,0xab9d89,0xd8d2c0,0x8c9a7c,0x6f7f6a,0xc9b48a,
  0x5d6b78,0xe3dfd2,0x9a7b62,0x7a8f96,0xb7a58f,0xa9b7a0,0x8e6f5e,0xc4c8c2] as const;
const lightTrims=[0xcdc7b8,0xc8bc9f,0xd4cfc2,0xbcb2a0] as const;
const darkTrims=[0x3e3f3c,0x4d4a43,0x5d554a] as const;
const frontDoors=[0x493328,0x50372c,0x3f4842,0x744233,0x2f3d52,0x7a2e2a,0x2f4a3a,0x2a2a2a,0x5a6a70] as const;
const roofings=[0x4a5a68,0x7a5642,0x8a6a52,0x5f7360,0x5d7488,0x3d3a37,0x8f7556,0x6b6f78,0x7a4e3c,0x56685a] as const;
const homeLooks=new Map<number,HomeStyle>();
const lookHash=(id:number,salt:number)=>{
  let v=Math.imul(id+salt*977+13,0x45d9f3b);
  v=Math.imul(v^v>>>16,0x45d9f3b);
  return (v^v>>>16)>>>0;
};
const luminance=(hex:number)=>((hex>>16&255)*.299+(hex>>8&255)*.587+(hex&255)*.114)/255;

/** Stable per-home finishes on top of the shared structural style. */
export function homeStyle(door:Pick<Door,'id'>):HomeStyle{
  const known=homeLooks.get(door.id);
  if(known)return known;
  const design=residentialRows.get(door.id);
  const fitted=design===undefined?undefined:blockStyles[design];
  const base=homeStyles[fitted?.base??door.id%homeStyles.length];
  const pick=<T>(list:readonly T[],salt:number)=>list[lookHash(door.id,salt)%list.length];
  // Keep about one in five on the authored base finish.
  const authored=lookHash(door.id,1)%5===0;
  const wall=authored?base.wall:pick(base.cladding==='masonry'?brickWalls:sidingWalls,2);
  const light=luminance(wall)>.62;
  const trim=authored?base.trim:light&&lookHash(door.id,3)%3===0?pick(darkTrims,4):
    base.cladding==='masonry'?pick([base.trim,0xbcb2a0,0xc8bc9f],4):pick(lightTrims,4);
  const look:HomeStyle={...base,wall,trim,
    door:authored?base.door:pick(frontDoors,5),
    roof:authored?base.roof:pick(roofings,6),
    shutters:base.windows==='shutters'||
      (base.windows!=='picture'&&base.windows!=='ribbon'&&lookHash(door.id,7)%3===0),
    planting:lookHash(door.id,8)%4!==0};
  if(fitted){
    const {wall,trim,roof,door,roofForm,roofProfile,frontage,porchSpan,wallFinish,pictureSpan,cottage}=fitted;
    Object.assign(look,{wall,trim,roof,door,roofForm,roofProfile,frontage,porchSpan,pictureSpan,cottage,
      finish:wallFinish??look.finish,planting:true});
  }
  homeLooks.set(door.id,look);
  return look;
}

type Wall={a:Vector3;tx:number;tz:number;nx:number;nz:number;length:number};
type Aperture={left:number;right:number;bottom:number;top:number;kind:'door'|'garage'|'window'};
type Garage={x:number;z:number;nx:number;nz:number};
const garageByDoor=new WeakMap<Door,Garage>();
export const residentialGarage=(door:Door)=>garageByDoor.get(door);
const finishCount=7;
const textureCell=64;
const faceDepth=.126;
const jambDepth=faceDepth+.045;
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
        joint<2||head<2?156:225+fleck*.64+13*Math.sin(Math.floor(y/16)+Math.floor(x/32)*3),
        joint<2?149:231+fleck*.25+(joint===2?16:4*Math.sin(y*.7)),
        x%16<2?172:227+grain+fleck*.28,
        229+fleck*.58,
        143+83*y/(textureCell-1)+Math.max(0,Math.sin((x-y*.45)*.23))*15,
        joint<2||head<2?181+fleck*.2:222+fleck*.66+7*Math.cos(.46*x+.21*y),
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
  result.customProgramCacheKey=()=> 'replica-residential-fronts-v6';
  result.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float homeFinish; varying float vHomeFinish; varying vec2 vHomeSurface;`)
      .replace('#include <uv_vertex>',`#include <uv_vertex>
      vHomeFinish = homeFinish; vHomeSurface = uv;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying float vHomeFinish; varying vec2 vHomeSurface;`)
      .replace('#include <map_fragment>',`float cottageBrick = step(5.5,vHomeFinish);
        float houseBrick = max(cottageBrick, 1.0 - step(.25,abs(vHomeFinish-1.0)));
        vec2 houseScale = mix(vec2(1.07,1.55),vec2(2.27,3.22),houseBrick);
        vec2 houseUV = vHomeSurface * houseScale;
        vec2 houseLocal = mix(fract(houseUV),fract(vHomeSurface),step(4.5,vHomeFinish)*(1.0-cottageBrick));
        vec2 houseTile = vec2((vHomeFinish + .035 + .93 * houseLocal.x)/${finishCount}.,.035+.93*houseLocal.y);
        vec3 houseGrain = textureGrad(map,houseTile,dFdx(houseUV)*vec2(.93/${finishCount}.,.93),
          dFdy(houseUV)*vec2(.93/${finishCount}.,.93)).rgb;
        float houseReliefWeight=1.0-smoothstep(.12,.76,length(fwidth(houseUV)));
        diffuseColor.rgb *= mix(vec3(.89),houseGrain,houseReliefWeight);
        if (cottageBrick > .5) {
          // Vary each full brick independently of the mortar map, and break
          // up the repeating samples with slow colour changes across the wall.
          vec2 masonry = houseUV * vec2(2.0,4.0);
          float row = floor(masonry.y);
          vec2 unit = vec2(floor(masonry.x+mod(row,2.0)*.5),row);
          float fired = fract(sin(dot(unit,vec2(34.72,79.28)))*43758.5453);
          vec3 clay = mix(vec3(.83,.78,.72),vec3(1.15,1.14,1.09),fired);
          float field = sin(vHomeSurface.x*1.57+vHomeSurface.y*.44)*cos(vHomeSurface.y*2.9-vHomeSurface.x*.22);
          diffuseColor.rgb *= mix(vec3(1.),clay,houseReliefWeight*.82) * (1.0+.095*field);
        }
        // Filter the surface relief along with the paint at street distance.
        float lap=fract(vHomeSurface.y/.181);
        float seam=fract(vHomeSurface.x/.29);
        float edgeLap=smoothstep(.02,.18,lap)-smoothstep(.82,1.0,lap);
        float batten=smoothstep(.01,.10,seam)-smoothstep(.15,.23,seam);
        float houseRelief=((houseGrain.r-.62)*(.028+.016*cottageBrick)*houseBrick
          +(edgeLap*.48+lap*.52)*.019*(1.0-step(.25,abs(vHomeFinish-2.0)))
          +batten*.015*(1.0-step(.25,abs(vHomeFinish-3.0))))*houseReliefWeight;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 houseDx=dFdx(-vViewPosition),houseDy=dFdy(-vViewPosition);
        vec3 houseAcross=cross(houseDy,normal),houseUp=cross(normal,houseDx);
        float houseArea=dot(houseDx,houseAcross);
        vec3 houseGradient=sign(houseArea)*(dFdx(houseRelief)*houseAcross+dFdy(houseRelief)*houseUp);
        normal=normalize(max(abs(houseArea),1e-8)*normal-houseGradient);`);
  };
  return result;
}

function smokedGlass(){
  const material=new MeshStandardMaterial({vertexColors:true,color:0xdbe5e5,roughness:.22,metalness:.36,
    envMapIntensity:.72});
  // The opaque backing belongs to the original house shell. Double glazing
  // reflects the street here, with soft room and curtain shapes in the base.
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute float homeGlazing; varying float vRoomStyle; varying vec2 vRoomWindow;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvRoomWindow=uv; vRoomStyle=homeGlazing;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying float vRoomStyle; varying vec2 vRoomWindow;')
      .replace('#include <color_fragment>',`#include <color_fragment>
      float sill = smoothstep(.08,.25,vRoomWindow.y);
      float gathers = .79+.14*cos(vRoomWindow.x*56.0);
      float drape = 1.0-smoothstep(.10,.22,min(vRoomWindow.x,1.0-vRoomWindow.x));
      diffuseColor.rgb *= mix(.50,.96,sill);
      diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.24,1.06,.81)*gathers,drape*.68);
      if(vRoomStyle>.5){
        // Pale linen and a recessed top blind sit behind the reflective pane.
        vec2 inside = vRoomWindow + clamp(normalize(vViewPosition).xy*.11,vec2(-.08),vec2(.08));
        float edge = min(inside.x,1.0-inside.x);
        float fabric = 1.0-smoothstep(.12,.22,edge + .018*cos(inside.y*6.8));
        float pleat = .76+.12*cos(inside.x*97.0)+.06*sin(inside.x*37.0);
        float valance = smoothstep(.82,.95,inside.y);
        float depth = mix(.76,1.0,smoothstep(.10,.54,inside.y));
        vec3 daylight = diffuseColor.rgb*vec3(.92,1.17,1.21)*depth;
        vec3 linen = mix(vec3(.14,.133,.104),vec3(.38,.337,.245),depth) * pleat;
        diffuseColor.rgb = mix(daylight,linen,max(fabric*.82,valance*.68));
      }
    `);
  };
  material.customProgramCacheKey=()=> 'replica-residential-glass-v2';
  return skyReflective(material);
}

function asWall({a,b}:HomeEdge):Wall{
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  return {a,length,tx:dx/length,tz:dz/length,nx:-dz/length,nz:dx/length};
}

const offset=(wall:Wall,x:number,z:number)=>(x-wall.a.x)*wall.tx+(z-wall.a.z)*wall.tz;
const detachedFronts=new WeakMap<Group, Group>();
const faceBatch=()=>({positions:[] as number[],colors:[] as number[],uvs:[] as number[],indices:[] as number[]});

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
  private readonly siding=faceBatch();
  private finishes:number[]=[];
  private readonly glazing=faceBatch();
  private glazingStyles:number[]=[];
  private tint=new Color();

  private face(wall:Wall,points:readonly [number,number,number][],finish:number,color:number,window=false,glazingStyle=0){
    const {positions,colors,uvs,indices}=window?this.glazing:this.siding;
    const id=positions.length/3;
    this.tint.set(color);
    for(let i=0;i<points.length;i++){
      const [u,y,depth]=points[i];
      positions.push(wall.a.x+wall.tx*u+wall.nx*depth,y,wall.a.z+wall.tz*u+wall.nz*depth);
      colors.push(this.tint.r,this.tint.g,this.tint.b);
      if(window||finish===5)uvs.push(i===1||i===2 ? .99:.01,i>=2 ? .99:.01);
      else uvs.push(u,y);
      if(window)this.glazingStyles.push(glazingStyle);
      else this.finishes.push(finish);
    }
    indices.push(id,id+1,id+2,id,id+2,id+3);
  }

  private pane(wall:Wall,start:number,end:number,bottom:number,top:number,depth:number,finish:number,color:number){
    if(end-start<.025||top-bottom<.025)return;
    this.face(wall,[[start,bottom,depth],[end,bottom,depth],[end,top,depth],[start,top,depth]],finish,color);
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
    const style=homeStyle(door);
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
        if(style.pictureSpan&&height>2.65){
          // Fit the picture window to the largest solid bay alongside the
          // porch and garage. Equal-size bays can put it through both openings.
          let start=.23,largest=0,center=0;
          for(const {left,right} of [...features,{left:length-.23,right:length}].sort((a,b)=>a.left-b.left)){
            const span=left-.28-start;
            if(span>largest){largest=span;center=start+span*.5;}
            start=right+.28;
          }
          const width=Math.min(style.pictureSpan,largest);
          if(width>=1.8)features.push({left:center-width*.5,right:center+width*.5,bottom:y+.77,top:y+1.95,kind:'window'});
        }
      }
      const wide=style.windows==='picture'||style.windows==='ribbon';
      const street=wall===front;
      const count=Math.max(1,Math.min(5,Math.floor(length/(street&&wide?3.65:2.65))));
      const floors=height>4.85?2:1;
      for(let floor=0;floor<floors;floor++)for(let i=0;i<count;i++){
        const rhythm=street?style.frontage:undefined;
        const shift=rhythm==='paired'?(i%2===0?.13:-.13):rhythm==='staggered'?(i%2===floor%2?-.12:.09):0;
        const center=length*(i+.58+shift)/(count+.16);
        const picture=street&&floor===0&&(rhythm==='picture'||(wide&&!rhythm));
        const halfWidth=Math.min(picture?1.22:rhythm==='sash'||style.windows==='sash'?.42:.58,length/(count*(picture?2.7:3.3)));
        const windowHeight=rhythm==='sash'||style.windows==='sash'?1.40:style.windows==='ribbon'?1.02:1.23;
        const bottom=y+(style.windows==='ribbon'?.96:.76)+floor*2.37+(rhythm==='staggered'&&(i+floor)%2?.25:0);
        const window:Aperture={left:center-halfWidth,right:center+halfWidth,bottom,top:Math.min(top-.17,bottom+windowHeight),kind:'window'};
        if(window.top-window.bottom>.50&&features.every(opening=>window.right+.22<opening.left||window.left-.22>opening.right||window.bottom>.17+opening.top))features.push(window);
      }
      this.clad(wall,ground,top,style,door.id,features);
      if(street)this.downspout(wall,ground,top,features,style,door.id);
      if(street&&style.planting)this.planting(wall,ground,features,door.id,style.cottage??false);
      if(street)this.yard(wall,ground,features,door.id,style.cottage??false);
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

  private clad(wall:Wall,ground:number,top:number,style:HomeStyle,id:number,features:readonly Aperture[]){
    const {length}=wall;
    const tint=wallTint(style,id);
    const brickRanch=id===1280;
    const foundation=brickRanch?.53:style.cladding==='masonry'?.44:.35;
    const courses=[{y:ground+foundation,edge:ground+foundation-.066,finish:brickRanch?1:4,
      color:brickRanch?0x776653:0x897c69},
      ...(style.cladding==='wainscot'?[{y:ground+.96,edge:ground+.86,finish:1,color:id===1267?0x9c6650:0xa08976}]:[]),
      ...(id===1268&&top-ground>4.5?[{y:ground+2.24,edge:ground+2.17,finish:1,color:0x96614c}]:[]),
      ...(style.cladding==='banded'&&top-ground>4.5?[{y:ground+2.62,edge:ground+2.55,finish:style.finish,color:tint}]:[]),
      {y:top,edge:top-.166,finish:style.cottage?6:style.cladding==='banded'&&top-ground>4.5?3:style.finish,color:tint}];
    // Course edges are actual siding, cap and foundation edges. Cut through
    // the cladding at the openings, leaving each original collision shell.
    const cuts=[ground-.035,...courses.flatMap(course=>[course.edge,course.y]),
      ...features.flatMap(({bottom,top})=>[bottom,top])].sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
      const low=cuts[i-1],high=cuts[i];
      if(high-low<.012)continue;
      const mid=(low+high)*.5;
      const course=courses.find(({y})=>mid<y);
      if(!course)continue;
      const trim=mid>=course.edge;
      const openings=features.filter(({bottom,top})=>mid>bottom&&mid<top).sort((a,b)=>a.left-b.left);
      const depth=trim?faceDepth+.046:faceDepth;
      let start=0;
      for(const {left,right} of openings){
        this.pane(wall,start,left,low,high,depth,trim?0:course.finish,trim?style.trim:course.color);
        start=right;
      }
      this.pane(wall,start,length,low,high,depth,trim?0:course.finish,trim?style.trim:course.color);
    }
    if(style.cladding==='framed'||style.cladding==='banded'||style.cladding==='corner'){
      const width=style.cladding==='corner'?.19:.13;
      for(const x of [0,length-width])this.pane(wall,x,x+width,ground+.31,top-.15,jambDepth+.018,0,style.trim);
    }
  }

  /** Fit the drain against a clear end of the front wall. */
  private downspout(wall:Wall,ground:number,top:number,features:readonly Aperture[],style:HomeStyle,id:number){
    const edges=[.24,wall.length-.24];
    if(lookHash(id,11)%2)edges.reverse();
    const u=edges.find(at=>features.every(({left,right})=>at+.16<left||at-.16>right));
    if(u===undefined)return;
    const painted=style.cladding==='masonry'?0x7d776d:style.trim;
    this.block(wall,u-.047,u+.047,ground+.27,top-.09,faceDepth+.018,faceDepth+.112,painted);
    this.block(wall,u-.056,u+.056,ground+.265,ground+.37,faceDepth+.08,faceDepth+.23,painted);
    for(const y of [ground+.82,(ground+top)*.5+.29,top-.35]){
      this.block(wall,u-.068,u+.068,y-.037,y+.037,faceDepth+.007,faceDepth+.119,0x79776b);
    }
  }

  /** Foundation beds: mulch strip and a bumpy row of evergreen shrubs along
   * the street wall, clear of the entry, porch posts and garage apron. They
   * share the facade draw and stay below the window sills. */
  private planting(wall:Wall,ground:number,features:readonly Aperture[],id:number,cottage:boolean){
    const {length}=wall;
    const blocked=features.filter(({kind})=>kind!=='window')
      .map(({left,right,kind})=>kind==='door'?[left-1.35,right+1.35]:[left-.55,right+.55]);
    const sill=Math.min(...features.filter(({kind})=>kind==='window').map(({bottom})=>bottom),ground+1.1);
    const runs:[number,number][]=[];
    let start=.35;
    for(const [left,right] of blocked.sort((a,b)=>a[0]-b[0])){
      if(left-start>1.1)runs.push([start,left]);
      start=Math.max(start,right);
    }
    if(length-.35-start>1.1)runs.push([start,length-.35]);
    const greens=[0x3a5530,0x46653a,0x2f4a2b,0x56703f,0x3f5d3d];
    for(const [from,to] of runs){
      const bed=1.05+(lookHash(id,11)%3)*.12;
      if(cottage){
        this.cottageBed(wall,ground,from,to,bed,id);
        continue;
      }
      // Dark mulch reads as a bed line at street distance.
      this.face(wall,[[from-.05,ground+.035,faceDepth],[from-.05,ground+.035,bed+.12],
        [to+.05,ground+.035,bed+.12],[to+.05,ground+.035,faceDepth]],4,0x4a3b2e);
      const count=Math.max(1,Math.round((to-from)/1.05));
      const pitch=(to-from)/count;
      for(let i=0;i<count;i++){
        const seed=lookHash(id*31+i,12);
        const a=from+i*pitch+.04,b=from+(i+1)*pitch-.04;
        const height=Math.min(sill-.05-ground,.52+(seed%5)*.07);
        if(height<.3)continue;
        const y0=ground-.3,y1=ground+height,shoulder=ground+height*.58;
        const front=bed-.06*(seed%3),back=faceDepth+.02;
        const color=greens[seed%greens.length];
        const inset=Math.min(.16,(b-a)*.18);
        // Lower skirt, rounded upper shoulder, top and both ends.
        this.face(wall,[[a,y0,front],[b,y0,front],[b,shoulder,front],[a,shoulder,front]],4,color);
        this.face(wall,[[a,shoulder,front],[b,shoulder,front],[b-inset,y1,front-.28],[a+inset,y1,front-.28]],4,color);
        this.face(wall,[[a+inset,y1,front-.28],[b-inset,y1,front-.28],[b-inset,y1,back],[a+inset,y1,back]],4,color);
        for(const [edge,lip] of [[a,inset],[b,-inset]] as const){
          const outline:[number,number,number][]=[[edge,y0,back],[edge,y0,front],[edge,shoulder,front],[edge+lip,y1,front-.28],[edge+lip,y1,back]];
          // Two quads keep the end cap as indexed faces in the shared batch.
          const pts=edge===a?outline:outline.slice().reverse();
          this.face(wall,[pts[0],pts[1],pts[2],pts[4]],4,color);
          this.face(wall,[pts[2],pts[3],pts[4],pts[4]],4,color);
        }
      }
    }
  }

  private cottageBed(wall:Wall,ground:number,from:number,to:number,depth:number,id:number){
    const lip=Math.min(.24,(to-from)*.17),soil=ground+.046;
    this.face(wall,[[from,soil,faceDepth],[from+lip,soil,depth],[to-lip,soil,depth],[to,soil,faceDepth]],4,0x58402d);
    for(let i=0;i<Math.floor((to-from-.12)/.26);i++){
      const x=from+.13+i*.26,edge=depth-.19*Math.max(0,1-(x-from)/.32,1-(to-x)/.32);
      this.block(wall,x-.12,x+.12,soil-.07,soil+.10,edge-.08,edge+.045,[0x8c7f68,0xa1947b,0x766b56][i%3]);
    }
    const clusters=Math.max(2,Math.ceil((to-from)/.62));
    for(let i=0;i<clusters;i++){
      const roll=lookHash(id*31+i,51);
      const u=from+(to-from)*(i+.49)/clusters,d=.44+(roll%9)*.046;
      const radius=Math.min(.31,(to-from)/(clusters*2)),plant=.32+(roll%13)*.027;
      const bloom=[0xe0d5b5,0xe8c284,0xba91a1][roll%3];
      for(let blade=0;blade<9;blade++){
        const theta=blade*2.39996+roll%31/10;
        const cx=Math.cos(theta),cz=Math.sin(theta);
        const reach=radius*(.72+blade%4*.09);
        const head: [number,number,number]=[u+reach*cx,soil+plant*(.66+blade%3*.16),d+reach*cz];
        const base: [number,number,number]=[u,soil,d];
        const shoulder: [number,number,number]=[u+reach*cx*.6,head[1]-.066,d+reach*cz*.6];
        const midrib: [number,number,number]=[shoulder[0],shoulder[1]+.035,shoulder[2]];
        const width=.048+blade%3*.014;
        this.face(wall,[base,[shoulder[0]-width*cz,shoulder[1],shoulder[2]+width*cx],head,midrib],
          0,[0x355b35,0x48713b,0x668549][blade%3]);
        this.face(wall,[base,midrib,head,[shoulder[0]+width*cz,shoulder[1],shoulder[2]-width*cx]],
          0,[0x507348,0x628745,0x749150][blade%3]);
        if(blade%3===0&&i%3!==1){
          for(let floret=0;floret<3;floret++){
            const x=head[0]+(floret-1)*.042,z=head[2]+(floret===1?.034:-.013),y=head[1]+.025;
            this.face(wall,[[x-.038,y,z],[x,y-.022,z+.04],[x+.040,y+.013,z],[x,y+.039,z-.026]],0,bloom);
          }
        }
      }
    }
  }

  /** Axis-aligned box in wall space (u along the wall, d outward). Back and
   * bottom faces are never visible, so only four faces are emitted. */
  private block(wall:Wall,u0:number,u1:number,y0:number,y1:number,d0:number,d1:number,color:number){
    this.face(wall,[[u0,y0,d1],[u1,y0,d1],[u1,y1,d1],[u0,y1,d1]],0,color);
    this.face(wall,[[u0,y1,d1],[u1,y1,d1],[u1,y1,d0],[u0,y1,d0]],0,color);
    this.tint.set(color).multiplyScalar(.82);
    const side=this.tint.getHex();
    this.face(wall,[[u1,y0,d0],[u1,y1,d0],[u1,y1,d1],[u1,y0,d1]],0,side);
    this.face(wall,[[u0,y0,d1],[u0,y1,d1],[u0,y1,d0],[u0,y0,d0]],0,side);
  }

  /** Yard objects that read from the street at 20-120 m: porch lamp, wheelie
   * bins, a basketball hoop and one large lawn object per home. They are baked
   * into the facade batch so they cost no extra draws. */
  private yard(wall:Wall,ground:number,features:readonly Aperture[],id:number,cottage:boolean){
    const {length}=wall;
    const door=features.find(({kind})=>kind==='door');
    if(!door)return;
    const garage=features.find(({kind})=>kind==='garage');
    const roll=(salt:number)=>lookHash(id,30+salt);
    const low=ground-.3;
    // Warm porch lamp beside the door on the open side.
    const lampSide=garage&&garage.left>door.right?-1:1;
    const lampU=lampSide>0?door.right+.34:door.left-.34;
    this.block(wall,lampU-.08,lampU+.08,ground+1.72,ground+2.08,faceDepth+.01,faceDepth+.15,cottage?0xd9be82:0xf1d595);
    this.block(wall,lampU-.1,lampU+.1,ground+2.08,ground+2.13,faceDepth+.01,faceDepth+.17,0x2c2a28);
    if(cottage){
      const metal=0x403b30;
      this.block(wall,lampU-.09,lampU+.09,ground+1.68,ground+1.74,faceDepth+.01,faceDepth+.17,metal);
      for(const u of [lampU-.056,lampU+.056]){
        this.block(wall,u-.012,u+.012,ground+1.73,ground+2.08,faceDepth+.141,faceDepth+.171,metal);
      }
    }
    const taken:[number,number][]=[[door.left-1.5,door.right+1.5]];
    if(garage)taken.push([garage.left-.5,garage.right+(garage.left>door.right?2.1:.5)]);
    const runs:[number,number][]=[];
    let start=.4;
    for(const [from,to] of taken.sort((a,b)=>a[0]-b[0])){
      if(from-start>.9)runs.push([start,from]);
      start=Math.max(start,to);
    }
    if(length-.4-start>.9)runs.push([start,length-.4]);
    // Roll-out bins stand at the garage corner or the end of the wall.
    const binColors=[0x2f5d3a,0x2d4f7a,0x3b3d3f,0x5a2f2a];
    const run=runs.find(([a,b])=>b-a>=1.3);
    if(!cottage&&run&&roll(1)%4!==0){
      const fromRight=garage?garage.left>door.right:roll(2)%2===0;
      const count=roll(3)%2+1;
      for(let i=0;i<count;i++){
        const u=fromRight?run[1]-.3-i*.66:run[0]+.3+i*.66;
        const c=i===0?binColors[roll(4)%binColors.length]:0x2d5f93;
        this.block(wall,u-.28,u+.28,low,ground+.98,faceDepth+.28,faceDepth+.88,c);
        this.block(wall,u-.31,u+.31,ground+.98,ground+1.06,faceDepth+.24,faceDepth+.92,0x1e2022);
      }
    }
    // Basketball hoop at the drive edge, board facing the street.
    if(garage&&roll(5)%3===0){
      const u=garage.left>door.right?garage.right+.55:garage.left-.55;
      const d=faceDepth+4.3;
      this.block(wall,u-.07,u+.07,low,ground+3.15,d-.07,d+.07,0x3b3f44);
      this.block(wall,u-.55,u+.55,ground+2.75,ground+3.58,d+.07,d+.12,0xe9ebea);
      this.block(wall,u-.2,u+.2,ground+2.98,ground+3.03,d-.38,d+.07,0xd8571e);
    }
    // One bold lawn object on the widest open run.
    if(cottage)return;
    const open=runs.filter(([a,b])=>b-a>=3.1).sort((a,b)=>b[1]-b[0]-(a[1]-a[0]))[0];
    const kind=roll(6)%7;
    if(!open||kind>=5)return;
    const middle=(open[0]+open[1])*.5,d=faceDepth+3.6+roll(7)%3*.55;
    if(kind===0){
      // Trampoline: dark mat, blue pad ring and short legs.
      const h=1.4;
      this.block(wall,middle-h+.2,middle+h-.2,low,ground+.5,d-h+.2,d+h-.2,0x202326);
      this.block(wall,middle-h,middle+h,ground+.5,ground+.6,d-h,d+h,0x17191b);
      for(const [a,b,c,e] of [[-h,h,-h,-h+.28],[-h,h,h-.28,h],[-h,-h+.28,-h,h],[h-.28,h,-h,h]])
        this.block(wall,middle+a,middle+b,ground+.6,ground+.72,d+c,d+e,0x2e58a6);
    }else if(kind===1){
      // Inflatable wading pool.
      this.block(wall,middle-1.0,middle+1.0,low,ground+.34,d-1.0,d+1.0,[0xd9564a,0x3d9bd6,0xe8c64a][roll(8)%3]);
      this.block(wall,middle-.8,middle+.8,ground+.30,ground+.37,d-.8,d+.8,0x7fcbea);
    }else if(kind===2){
      // Swing set: two frames, top beam and two seats.
      const wood=[0x9c4a32,0x6f4a2e,0x2f6a58][roll(8)%3];
      for(const u of [middle-1.5,middle+1.5])for(const z of [-.62,.62])
        this.block(wall,u-.06,u+.06,low,ground+2.2,d+z-.06,d+z+.06,wood);
      this.block(wall,middle-1.6,middle+1.6,ground+2.1,ground+2.24,d-.07,d+.07,wood);
      for(const u of [middle-.6,middle+.6]){
        this.block(wall,u-.02,u+.02,ground+.5,ground+2.1,d-.02,d+.02,0x30343a);
        this.block(wall,u-.22,u+.22,ground+.42,ground+.5,d-.1,d+.1,0xd2b04a);
      }
    }else if(kind===3){
      // Cut flower bed with mulch and bright blooms.
      this.block(wall,middle-1.4,middle+1.4,low,ground+.16,d-.7,d+.7,0x4a3b2e);
      const blooms=[0xd24a5e,0xe8c23c,0x8c5bb4,0xf0eae0,0xe27a3a];
      for(let i=0;i<9;i++){
        const seed=roll(10+i),u=middle-1.15+(i%5)*.58+(seed%5)*.03,z=(i<5?-.3:.27)+(seed%7-3)*.03;
        this.block(wall,u-.2,u+.2,ground+.1,ground+.46+(seed%3)*.07,d+z-.2,d+z+.2,blooms[seed%blooms.length]);
      }
    }else{
      // Patio set: table, benches and a grill.
      this.block(wall,middle-.8,middle+.8,ground+.7,ground+.78,d-.45,d+.45,0x8a6a4a);
      for(const z of [-.5,.5])this.block(wall,middle-.8,middle+.8,ground+.4,ground+.46,d+z-.12,d+z+.12,0x7a5b3f);
      this.block(wall,middle-.58,middle-.5,low,ground+.7,d-.05,d+.05,0x33363a);
      this.block(wall,middle+.5,middle+.58,low,ground+.7,d-.05,d+.05,0x33363a);
      this.block(wall,middle+1.2,middle+1.75,ground+.62,ground+1.06,d-.3,d+.3,0x1f2123);
      this.block(wall,middle+1.4,middle+1.55,low,ground+.62,d-.05,d+.05,0x3a3a3a);
    }
  }

  private reveal(wall:Wall,{left,right,bottom,top}:Aperture,style:HomeStyle,inner:number){
    const outer=jambDepth;
    const corner=style.cladding==='masonry'?0x947967:style.trim;
    this.face(wall,[[left,bottom,outer],[left,bottom,inner],[left,top,inner],[left,top,outer]],4,corner);
    this.face(wall,[[right,bottom,inner],[right,bottom,outer],[right,top,outer],[right,top,inner]],4,corner);
    this.face(wall,[[left,bottom,outer],[right,bottom,outer],[right,bottom,inner],[left,bottom,inner]],4,style.trim);
    this.face(wall,[[left,top,inner],[right,top,inner],[right,top,outer],[left,top,outer]],4,corner);
    this.pane(wall,left-.070,left+.018,bottom-.038,top+.045,outer,0,style.trim);
    this.pane(wall,right-.018,right+.070,bottom-.038,top+.045,outer,0,style.trim);
    this.pane(wall,left-.026,right+.026,top-.012,top+.084,outer+.011,4,style.trim);
    this.pane(wall,left-.106,right+.106,bottom-.062,bottom+.014,outer+.022,4,style.trim);
  }

  private aperture(wall:Wall,feature:Aperture,style:HomeStyle,tight=false){
    const {left,right,bottom,top,kind}=feature;
    if(kind==='window'){
      this.window(wall,feature,style,tight);
      return;
    }
    if(kind==='garage'){
      this.reveal(wall,feature,style,.064);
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
    const glass=.040;
    this.reveal(wall,{left,right,bottom,top,kind:'window'},style,glass);
    this.block(wall,left-.116,right+.116,bottom-.069,bottom-.012,jambDepth-.022,jambDepth+.078,style.trim);
    this.face(wall,[[left,bottom,glass],[right,bottom,glass],[right,top,glass],[left,top,glass]],
      0,style.cottage?0x82989b:0x526970,true,style.cottage?1:0);
    this.pane(wall,left+.015,left+.052,bottom+.024,top-.024,.061,0,0x736e66);
    this.pane(wall,right-.052,right-.015,bottom+.024,top-.024,.061,0,0x736e66);
    this.pane(wall,left+.046,right-.046,top-.075,top-.027,.059,0,0x8e887b);
    const width=right-left;
    const picture=!!style.cottage&&width>=1.8;
    const mullions=width>1.42||style.windows==='craftsman'?2:style.windows==='sash'?0:1;
    const base=style.windows==='craftsman'?top-.44:bottom+.045;
    for(let i=1;i<=mullions;i++){
      const x=left+width*(picture?(i===1?.21:.79):i/(mullions+1));
      const bar=picture?.024:.018;
      this.pane(wall,x-bar,x+bar,base,top-.03,.073,0,style.trim);
    }
    if(style.windows!=='ribbon'){
      const y=style.windows==='craftsman'?top-.44:bottom+(top-bottom)*.48;
      if(picture){
        this.pane(wall,left+.035,left+width*.21,y-.015,y+.015,.074,0,style.trim);
        this.pane(wall,right-width*.21,right-.035,y-.015,y+.015,.074,0,style.trim);
      }else this.pane(wall,left+.035,right-.035,y-.015,y+.015,.074,0,style.trim);
    }
    if(style.shutters&&!tight&&left>.28&&right<wall.length-.28){
      for(const [a,b] of [[left-.24,left-.065],[right+.065,right+.24]]){
        this.pane(wall,a,b,bottom+.02,top-.025,faceDepth+.02,3,style.door);
        this.pane(wall,a,b,bottom+.37,bottom+.408,jambDepth-.005,0,style.door);
      }
    }
    if(style.cladding==='masonry'){
      this.pane(wall,left-.070,right+.070,top+.075,top+.172,jambDepth-.010,4,0xb0a08c);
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
    const {positions,uvs,colors,indices}=this.siding;
    if(!positions.length)return;
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    geometry.setAttribute('homeFinish',new Float32BufferAttribute(this.finishes,1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.applyMatrix4(scene.matrixWorld.clone().invert());
    geometry.computeBoundingSphere();
    const mesh=new Mesh(geometry,surfaces());
    mesh.receiveShadow=true;
    mesh.name='Residential facade architecture';
    const layer=new Group();
    layer.add(mesh);
    if(this.glazing.positions.length){
      const glass=new BufferGeometry();
      glass.setAttribute('position',new Float32BufferAttribute(this.glazing.positions,3));
      glass.setAttribute('color',new Float32BufferAttribute(this.glazing.colors,3));
      glass.setAttribute('homeGlazing',new Float32BufferAttribute(this.glazingStyles,1));
      glass.setAttribute('uv',new Float32BufferAttribute(this.glazing.uvs,2));
      glass.setIndex(this.glazing.indices);
      glass.computeVertexNormals();
      glass.applyMatrix4(scene.matrixWorld.clone().invert());
      glass.computeBoundingSphere();
      const glazed=new Mesh(glass,smokedGlass());
      glazed.name='Recessed residential glass';
      glazed.receiveShadow=true;
      layer.add(glazed);
    }
    scene.add(layer);
    detachedFronts.set(scene,layer);
    return layer;
  }
}
