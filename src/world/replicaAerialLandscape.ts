import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, RGBAFormat, SRGBColorSpace,
} from 'three';
import type { Tile } from './BentonvilleStream';
import { replicaTreeAtlas, treeRandom } from './replicaTreeAtlas';

type Area = Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;
type Bounds = Readonly<Tile['bounds']>;
const extent = {x:3360,z:3260};
const edgeOf = (x:number,z:number,area:Area) =>
  Math.hypot(Math.max(0,area.minX-x,x-area.maxX),Math.max(0,area.minZ-z,z-area.maxZ));
const clamp = (value:number) => Math.max(0,Math.min(1,value));

function feather(a:number,b:number,value:number){
  const t=clamp((value-a)/(b-a));
  return t*t*(3-2*t);
}

function hash(x:number,z:number){
  const n=Math.imul(x,374761393)+Math.imul(z,668265263);
  return ((Math.imul(n^(n>>>13),1274126177)>>>0)%65536)/65535;
}

function fieldNoise(x:number,z:number,scale:number){
  const u=x/scale,v=z/scale,i=Math.floor(u),j=Math.floor(v);
  const a=feather(0,1,u-i),b=feather(0,1,v-j);
  return (hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b;
}

function wooded(x:number,z:number){
  const runoff=Math.abs(x+160+Math.cos((z+280)*.0022)*230);
  return feather(.49,.69,fieldNoise(x,z,610)*.73+fieldNoise(x+780,z-190,138)*.27)
    *feather(98,350,Math.hypot(x*.68,z))
    +.75*(1-feather(39,130,runoff))*feather(390,790,Math.abs(z));
}

const fieldSeed=[
  {color:[111,124,79],crop:.10}, {color:[112,133,74],crop:.67},
  {color:[144,123,86],crop:.47}, {color:[87,112,68],crop:.08},
  {color:[132,115,81],crop:.60}, {color:[131,148,86],crop:.30},
];
const scaleU=246,scaleV=281;
const boundary=(cell:number)=>cell*scaleV+(hash(cell,63)-.5)*73;
const alignU=(column:number,row:number)=>column*scaleU+(hash(column+5,row+10)-.5)*93;
const fieldAt=(i:number,j:number)=>fieldSeed[Math.min(fieldSeed.length-1,Math.floor(hash(i+19,j+14)*fieldSeed.length))];

/** Neighboring farms follow long, curved access boundaries with staggered cross fences. */
function fieldCoordinates(x:number,z:number){
  const u=x*.969+z*.246+Math.sin(z*.0031)*29;
  const v=z*.969-x*.246+Math.sin(x*.0034)*34;
  let j=Math.floor(v/scaleV);
  if(v<boundary(j))j--;
  if(v>=boundary(j+1))j++;
  let i=Math.floor(u/scaleU);
  if(u<alignU(i,j))i--;
  if(u>=alignU(i+1,j))i++;
  const left=u-alignU(i,j),right=alignU(i+1,j)-u;
  const bottom=v-boundary(j),top=boundary(j+1)-v;
  const across=left<right?left:right,along=bottom<top?bottom:top;
  const iSide=i+(left<right?-1:1),jSide=j+(bottom<top?-1:1);
  return {u,v,i,j,across,along,iSide,jSide,boundary:Math.min(across,along)};
}

/** Cropland, pasture, windbreaks and gullies around the fictional XNA apron. */
function landCover(x:number,z:number,apron:Area){
  const size=1536, data=new Uint8Array(size*size*4);
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const dx=(col/(size-1)*2-1)*extent.x,dz=(row/(size-1)*2-1)*extent.z;
    const edge=edgeOf(x+dx,z+dz,apron);
    const cell=fieldCoordinates(dx,dz),field=fieldAt(cell.i,cell.j);
    const hedges=fieldNoise(dx+497,dz,109);
    const boundaryDrift=(hedges-.51)*14;
    const acrossBlend=(1-feather(0,27+boundaryDrift,cell.across))*.5;
    const alongBlend=(1-feather(0,28+boundaryDrift,cell.along))*.5;
    const side=fieldAt(cell.iSide,cell.j), end=fieldAt(cell.i,cell.jSide), corner=fieldAt(cell.iSide,cell.jSide);
    const tint=(i:0|1|2)=>(1-alongBlend)*((1-acrossBlend)*field.color[i]+acrossBlend*side.color[i])
      +alongBlend*((1-acrossBlend)*end.color[i]+acrossBlend*corner.color[i]);
    const windbreak=(1-feather(2.4,10.8+boundaryDrift,cell.boundary))*feather(.33,.75,hedges);
    const turfBelt=1-feather(2,13.5+boundaryDrift,cell.boundary);
    // The ground atlas represents visible bands of planted rows and machinery tramlines.
    const stripeWidth=10.3+hash(cell.i+121,cell.j)*4.8;
    const heading=(hash(cell.i,cell.j+12)-.5)*.58;
    const furrowPosition=(cell.u+cell.v*heading+Math.sin(cell.v*.0143)*2.8)/stripeWidth;
    const fieldRows=feather(8+boundaryDrift,32+boundaryDrift,cell.boundary);
    const rowAmplitude=(.53+hedges*.47)*field.crop*18;
    const rows=Math.cos(furrowPosition*Math.PI*2)*rowAmplitude*fieldRows;
    const wheelLines=(1-feather(.035,.13,Math.abs(furrowPosition*.25-Math.round(furrowPosition*.25))))*field.crop*11*fieldRows;
    const macro=(fieldNoise(dx-330,dz+800,123)-.5)*28+(hedges-.5)*8;
    const damp=1-feather(28,140,Math.abs(dx+160+Math.cos((dz+280)*.0022)*230));
    const fine=(hash(row,col)-.5)*7.8;
    const forest=clamp(wooded(dx,dz)*1.2)*feather(92,330,edge);
    const tone=macro+rows-wheelLines+fine-damp*8;
    const canopy=fieldNoise(dx+245,dz,26)*22+hash(row+85,col-91)*17;
    const plants=clamp(forest+windbreak*(1-feather(.18,.7,forest)));
    const i=(row*size+col)*4;
    const red=tint(0)+tone-turfBelt*7;
    const green=tint(1)+tone+turfBelt*8;
    const blue=tint(2)+tone*.62-turfBelt*3;
    const apronTransition=1-feather(0,88,edge);
    data[i]=(red*(1-plants)+(42+canopy)*plants)*(1-apronTransition)+(117+.26*macro)*apronTransition;
    data[i+1]=(green*(1-plants)+(67+canopy)*plants)*(1-apronTransition)+(131+.29*macro)*apronTransition;
    data[i+2]=(blue*(1-plants)+(43+canopy*.58)*plants)*(1-apronTransition)+(78+.18*macro)*apronTransition;
    data[i+3]=255;
  }
  const map=new DataTexture(data,size,size,RGBAFormat);
  map.name='Original airfield landcover';
  map.colorSpace=SRGBColorSpace;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

function countrysideMaterial(map:DataTexture){
  const material=new MeshLambertMaterial({map});
  material.customProgramCacheKey=()=> 'replica-countryside-world-grain-v1';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec2 vCountrysideMeters;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vCountrysideMeters=(modelMatrix*vec4(transformed,1.0)).xz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec2 vCountrysideMeters;
        float countryGrain(vec2 cell){
          vec3 q=fract(cell.xyx*vec3(.1031,.1137,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float countryCover(vec2 p){
          vec2 cell=floor(p),f=fract(p);
          f=f*f*(3.0-2.0*f);
          return mix(mix(countryGrain(cell),countryGrain(cell+vec2(1.0,0.0)),f.x),
            mix(countryGrain(cell+vec2(0.0,1.0)),countryGrain(cell+vec2(1.0,1.0)),f.x),f.y);
        }`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 p=vCountrysideMeters;
        float pixel=max(fwidth(p.x),fwidth(p.y));
        float flightGrain=mix(.5,countryCover(p*.26),1.0-smoothstep(2.2,8.5,pixel));
        float grassGrain=mix(.5,countryGrain(floor(p*5.0)),1.0-smoothstep(.09,.49,pixel));
        float pasture=smoothstep(.021,.082,diffuseColor.g-diffuseColor.r);
        diffuseColor.rgb*= (.88+.20*flightGrain+.14*grassGrain);
        diffuseColor.rgb += vec3(.009,.011,.004)*pasture*(flightGrain-.35);`);
  };
  return material;
}

function geometry(positions:number[],indices:number[],uv?:number[],colors?:number[]){
  const result = new BufferGeometry();
  result.setAttribute('position',new Float32BufferAttribute(positions,3));
  if(uv)result.setAttribute('uv',new Float32BufferAttribute(uv,2));
  if(colors)result.setAttribute('color',new Float32BufferAttribute(colors,3));
  result.setIndex(indices);
  result.computeVertexNormals();
  result.computeBoundingSphere();
  return result;
}

function footprint(bounds:Bounds):Area{
  return {minX:bounds[0],minZ:bounds[2],maxX:bounds[3],maxZ:bounds[5]};
}

/** Original visual-only countryside extends from the apron into the streamed horizon. */
export function buildArcadeAirfieldLandscape(x:number,z:number,ground:number,apron:Area,
  archiveBounds:readonly Bounds[]=[]){
  const group=new Group();
  group.name='Original arcade airfield countryside';
  const fringe=archiveBounds.map(bounds=>({area:footprint(bounds),floor:bounds[1]-.9}))
    .filter(({area})=>edgeOf(x,z,area)<Math.hypot(extent.x,extent.z)+320);
  const height=(gx:number,gz:number)=>{
    const dx=gx-x,dz=gz-z, edge=edgeOf(gx,gz,apron);
    const ridge=Math.sin(dx*.0031+Math.sin(dz*.00248)*1.41)*Math.cos(dz*.00315);
    const swell=Math.cos(dx*.00161-dz*.00223+.6)*.68+Math.sin(dz*.0048+dx*.0028)*.32;
    const creek=(1-feather(19,192,Math.abs(dx+160+Math.cos((dz+280)*.0022)*230)))*8.6;
    const y=ground-.14+feather(26,315,edge)*(7.8+ridge*15.7+swell*10.7-creek);
    let level=y;
    for(const {area,floor} of fringe){
      const clearance=edgeOf(gx,gz,area);
      if(clearance>289)continue;
      level=Math.min(level,y+(Math.min(y,floor)-y)*(1-feather(0,289,clearance)));
    }
    return level;
  };
  const inArchive=(gx:number,gz:number,guard=0)=>fringe.some(({area})=>edgeOf(gx,gz,area)<=guard);

  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const cells=72,stepX=extent.x*2/cells,stepZ=extent.z*2/cells;
  for(let row=0;row<=cells;row++)for(let col=0;col<=cells;col++){
    const gx=x-extent.x+col*stepX,gz=z-extent.z+row*stepZ;
    positions.push(gx,height(gx,gz),gz);
    uv.push(col/cells,row/cells);
  }
  for(let row=0;row<cells;row++)for(let col=0;col<cells;col++){
    const a=row*(cells+1)+col,b=a+cells+1;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  group.add(new Mesh(geometry(positions,indices,uv),countrysideMaterial(landCover(x,z,apron))));

  const meshHeight=(gx:number,gz:number)=>{
    const u=clamp((gx-x+extent.x)/(2*extent.x))*cells;
    const v=clamp((gz-z+extent.z)/(2*extent.z))*cells;
    const row=Math.min(Math.floor(v),cells-1),col=Math.min(Math.floor(u),cells-1);
    const a=(row*(cells+1)+col)*3+1,b=a+(cells+1)*3,fx=u-col,fz=v-row;
    const ya=positions[a],yb=positions[b],yc=positions[a+3],yd=positions[b+3];
    return fx+fz<=1 ? ya+(yc-ya)*fx+(yb-ya)*fz : yd+(yb-yd)*(1-fx)+(yc-yd)*(1-fz);
  };
  const verge=0x888c67, gravel=0x9d9a86, asphalt=0x535652, stripe=0xc8ac63;
  const roadFaces:number[]=[],roadPoints:number[]=[],roadColors:number[]=[];
  const pushRoad=(gx:number,gz:number,offset:number,color:Color)=>{
    roadPoints.push(gx,meshHeight(gx,gz)+offset,gz);
    color.toArray(roadColors,roadColors.length);
  };
  const roads=[{span:3050,width:6.8,color:asphalt,apronMargin:34,
    point:(s:number)=>[x+475+Math.sin(s*.00213)*123+s*.21,z+s] as const},
  {span:3130,width:5.1,color:gravel,apronMargin:34,
    point:(s:number)=>[x+s,z-470+Math.sin(s*.00179+.4)*154+s*.17] as const},
  {span:350,width:7.5,color:asphalt,apronMargin:0,
    point:(s:number)=>[x+230+(s+350)*.8,z-22+Math.sin((s+350)*.0061)*(s+350)*.15] as const}];
  const clearFarmEdge=(gx:number,gz:number,padding:number)=>edgeOf(gx,gz,apron)>padding&&!inArchive(gx,gz,padding*.35);
  const fenceRuns=[{road:0,start:-1480,end:260,side:-1},{road:1,start:-680,end:1470,side:-1}];
  const fenceInk=new Color(0x696451),postInk=new Color(0x806c4b);
  const fencePoint=(road:number,s:number,side:number,extra=0)=>{
    const [ax,az]=roads[road].point(s),[bx,bz]=roads[road].point(s+10);
    const distance=Math.hypot(bx-ax,bz-az),margin=roads[road].width*.5+9.1+extra;
    return [ax+(az-bz)/distance*side*margin,az+(bx-ax)/distance*side*margin] as const;
  };
  const fenceQuad=(ax:number,az:number,bx:number,bz:number,bottom:number,top:number,color:Color)=>{
    const face=roadPoints.length/3;
    pushRoad(ax,az,bottom,color);pushRoad(bx,bz,bottom,color);
    pushRoad(ax,az,top,color);pushRoad(bx,bz,top,color);
    roadFaces.push(face,face+1,face+2,face+1,face+3,face+2);
  };
  for(const {span,width,color,apronMargin,point} of roads){
    const lanes=[{lane:0,wide:width+4.2,ink:new Color(verge),y:.64,dash:false},
      {lane:0,wide:width,ink:new Color(color),y:.75,dash:false}];
    if(color===asphalt)lanes.push({lane:0,wide:.18,ink:new Color(stripe),y:.82,dash:true});
    for(let s=-span;s<span;s+=12){
      const [ax,az]=point(s),[bx,bz]=point(s+12);
      if(inArchive(ax,az,8)||inArchive(bx,bz,8)||edgeOf(ax,az,apron)<apronMargin)continue;
      const distance=Math.hypot(bx-ax,bz-az);
      const nx=(az-bz)/distance,nz=(bx-ax)/distance;
      for(const {lane,wide,ink,y,dash} of lanes){
        if(dash&&Math.floor((s+span)/12)%2)continue;
        const start=roadPoints.length/3,l=lane-wide*.5,r=lane+wide*.5;
        pushRoad(ax+nx*l,az+nz*l,y,ink);
        pushRoad(ax+nx*r,az+nz*r,y,ink);
        pushRoad(bx+nx*l,bz+nz*l,y,ink);
        pushRoad(bx+nx*r,bz+nz*r,y,ink);
        roadFaces.push(start,start+1,start+2,start+1,start+3,start+2);
      }
    }
  }
  for(const {road,start,end,side} of fenceRuns){
    for(let s=start;s<end;s+=15){
      if(Math.floor((s-start)/15)%31===12)continue;
      const [ax,az]=fencePoint(road,s,side),[bx,bz]=fencePoint(road,s+15,side);
      if(!clearFarmEdge(ax,az,38)||!clearFarmEdge(bx,bz,38))continue;
      fenceQuad(ax-.136,az-.136,ax+.136,az+.136,.09,1.64,postInk);
      fenceQuad(ax,az,bx,bz,.72,.80,fenceInk);
      fenceQuad(ax,az,bx,bz,1.27,1.34,fenceInk);
    }
  }
  const road=new Mesh(geometry(roadPoints,roadFaces,undefined,roadColors),new MeshLambertMaterial({vertexColors:true,side:DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3}));
  road.name='Illustrative airfield roads and field fences';
  group.add(road);

  const treePosition:number[]=[],treeUvs:number[]=[],treeFaces:number[]=[];
  const woodlandBudget=Math.min(10_800,25_500-(indices.length+roadFaces.length)/3);
  const random=treeRandom(414139),card=(ox:number,oy:number,oz:number,scale:number,species:number,angle:number,horizontal:boolean)=>{
    const a=treePosition.length/3,c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
    if(horizontal){
      const y=oy+scale*1.38;
      treePosition.push(ox-c+s,y,oz-s-c,ox+c+s,y,oz+s-c,ox+c-s,y,oz+s+c,ox-c-s,y,oz-s+c);
    }else{
      treePosition.push(ox-c,oy,oz-s,ox+c,oy,oz+s,ox+c,oy+scale*2.26,oz+s,ox-c,oy+scale*2.26,oz-s);
    }
    const row=horizontal?2:1;
    const u0=(species+.02)/8,u1=(species+.98)/8,v0=(row+.018)/4,v1=(row+.982)/4;
    treeUvs.push(u0,v0,u1,v0,u1,v1,u0,v1);
    treeFaces.push(a,a+1,a+2,a,a+2,a+3);
  };
  const plant=(gx:number,gz:number,scale:number)=>{
    if(treeFaces.length+18>woodlandBudget*3||!clearFarmEdge(gx,gz,75))return;
    if(roads.some(({point,width,span},i)=>{
      const s=i===0?gz-z:i===1?gx-x:(gx-x-230)/.8-350;
      if(Math.abs(s)>span)return false;
      const [rx,rz]=point(s);
      return Math.hypot(gx-rx,gz-rz)<width*.5+6.5;
    }))return;
    const species=Math.floor(random()*5),angle=random()*Math.PI;
    const y=meshHeight(gx,gz);
    card(gx,y,gz,scale,species,angle,false);
    card(gx,y,gz,scale,species,angle+Math.PI*.5,false);
    card(gx,y,gz,scale,species,angle,true);
  };
  for(const {road,start,end,side} of fenceRuns){
    for(let s=start+15;s<end;s+=21){
      if(fieldNoise(s,road+2,92)<.36||random()<.16)continue;
      const [gx,gz]=fencePoint(road,s,side,5+random()*8);
      plant(gx,gz,3.4+random()*3.8);
    }
  }
  // Aerial canopies follow irregular fence-side rows well outside the clear zone.
  for(let s=-325;s<330;s+=17){
    if(random()<.17)continue;
    const [gx,gz]=roads[2].point(s);
    plant(gx+(random()-.5)*9,gz+11+random()*7,3.5+random()*3.7);
  }
  for(let dz=-extent.z+39;dz<extent.z;dz+=52)for(let dx=-extent.x+39;dx<extent.x;dx+=52){
    const cover=wooded(dx,dz),field=fieldCoordinates(dx,dz);
    const hedge=field.boundary<17&&fieldNoise(dx-711,dz,115)>.57;
    if(cover<.23+random()*.45&&!hedge)continue;
    const spread=hedge?10:42;
    plant(x+dx+(random()-.5)*spread,z+dz+(random()-.5)*spread,4+random()*6.9);
  }
  const woodland=new Mesh(geometry(treePosition,treeFaces,treeUvs),new MeshLambertMaterial({
    color:0xd0d2b1,map:replicaTreeAtlas(),side:DoubleSide,alphaTest:.40,
  }));
  woodland.name='Original airfield hedgerows and woods';
  group.add(woodland);
  return group;
}
