import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, NearestFilter, RGBAFormat, SRGBColorSpace, Vector2,
} from 'three';
import type { Tile } from './BentonvilleStream';
import { replicaNightLighting } from './replicaLighting';
import { replicaTreeAtlas, treeRandom } from './replicaTreeAtlas';

import { bakeLandCover, clamp, creekAt, edgeOf, extent, farmsteads, feather, fieldHedgeTrees, fieldNoise, landCoverSize, wooded,
  type Area } from './replicaAerialLandCover';

type Bounds = Readonly<Tile['bounds']>;

function countrysideMap(data:Uint8Array,size:number){
  const map=new DataTexture(data,size,size,RGBAFormat);
  map.name='Original non-tiling cropland and airfield meadow';
  map.colorSpace=SRGBColorSpace;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=8;
  map.needsUpdate=true;
  return map;
}

/** Per-texel crop-row parameters (angle, width, curve phase, strength), sampled nearest. */
function rowsMap(data:Uint8Array,size:number){
  const map=new DataTexture(data,size,size,RGBAFormat);
  map.name='Original crop row parameters';
  map.magFilter=map.minFilter=NearestFilter;
  map.generateMipmaps=false;
  map.needsUpdate=true;
  return map;
}

function prepareCountrysideTexture(group:Group,x:number,z:number,apron:Area){
  const fallbackSize=128;
  const fallback=countrysideMap(bakeLandCover(x,z,apron,fallbackSize),fallbackSize);
  const rows={value:rowsMap(new Uint8Array(4),1)};
  const material=countrysideMaterial(fallback,x,z,rows);
  const worker=typeof Worker==='function'
    ? new Worker(new URL('./replicaAerialLandCoverWorker.ts',import.meta.url),{type:'module'})
    : undefined;
  const stop=()=>worker?.terminate();
  material.addEventListener('dispose',()=>{
    stop();
    rows.value.dispose();
    material.map?.dispose();
  });
  if(!worker)return material;
  worker.onmessage=(event:MessageEvent<{map:ArrayBuffer;rows:ArrayBuffer}>)=>{
    material.map=countrysideMap(new Uint8Array(event.data.map),landCoverSize);
    rows.value.dispose();
    rows.value=rowsMap(new Uint8Array(event.data.rows),landCoverSize);
    fallback.dispose();
    group.userData.terrainDetailReady=true;
    stop();
  };
  worker.onerror=stop;
  worker.postMessage({x,z,apron});
  return material;
}

function countrysideMaterial(map:DataTexture,x:number,z:number,rows:{value:DataTexture}){
  const material=new MeshLambertMaterial({map});
  material.customProgramCacheKey=()=> 'replica-continuous-airfield-meadow-v8';
  material.onBeforeCompile=shader=>{
    shader.uniforms.countrysideOrigin={value:new Vector2(x,z)};
    shader.uniforms.countryRows=rows;
    shader.uniforms.countryNight=replicaNightLighting;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vCountrysideMeters;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vCountrysideMeters=(modelMatrix*vec4(transformed,1.0)).xyz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 vCountrysideMeters;
        uniform vec2 countrysideOrigin;
        uniform sampler2D countryRows;
        uniform float countryNight;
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
      .replace('#include <map_fragment>',`
        vec2 p=vCountrysideMeters.xz-countrysideOrigin;
        vec2 ratio=p/vec2(${extent.x.toFixed(1)},${extent.z.toFixed(1)});
        vec2 coordinate=clamp(ratio,-1.0,1.0);
        vec2 uv=.5+.5*sign(coordinate)*sqrt(abs(coordinate));
        vec4 mappedCover=texture2D(map,uv);
        vec3 fieldColor=mappedCover.rgb;
        float pixel=max(fwidth(p.x),fwidth(p.y));
        // Crop rows are evaluated per fragment in world space so they never tile, and fade by
        // their own screen-space frequency so distant fields keep their value, not moire.
        vec4 rowData=texture2D(countryRows,uv);
        float rowAngle=rowData.r*3.14159265;
        vec2 rowNormal=vec2(cos(rowAngle),sin(rowAngle));
        float rowAlong=dot(p,vec2(-rowNormal.y,rowNormal.x));
        float rowPhase=rowData.b*6.2832;
        float rowBand=(dot(p,rowNormal)+9.0*sin(rowAlong*.0072+rowPhase)+2.5*sin(rowAlong*.029+rowPhase*1.7))
          /(4.0+rowData.g*24.0);
        float rowVisible=1.0-smoothstep(.17,.46,fwidth(rowBand));
        float rowWave=cos(6.2832*rowBand);
        float rowLight=smoothstep(-.13,.90,rowWave)*.20;
        float rowFurrow=smoothstep(.18,.94,-rowWave)*.23;
        float tramline=1.0-smoothstep(.021,.087,abs(fract(rowBand/5.0+.5)-.5));
        float stubble=countryCover(vec2(rowAlong*.64,rowBand*.26));
        float standingCrop=(rowLight-rowFurrow)*(.74+.47*stubble)-.15*tramline;
        fieldColor*=1.0+rowData.a*rowVisible*standingCrop;
        float flightGrain=mix(.5,countryCover(p*.165),1.0-smoothstep(2.1,9.2,pixel));
        float grassGrain=mix(.5,countryGrain(floor(p*5.0)),1.0-smoothstep(.09,.49,pixel));
        float pasture=smoothstep(.021,.082,fieldColor.g-fieldColor.r);
        fieldColor*= (.87+.22*flightGrain+.10*grassGrain);
        fieldColor += vec3(.010,.012,.006)*pasture*(flightGrain-.35);
        if(mappedCover.a>.010){
          // Small stock ponds are olive in shallow water. Their deep centers
          // pick up a muted sky reflection as the sightline approaches level.
          vec3 eye=normalize(cameraPosition-vCountrysideMeters);
          vec3 surfaceNormal=normalize(vec3(.043*sin(dot(p,vec2(.71,.28))),1.0,
            .034*cos(dot(p,vec2(-.32,.88)))));
          float facing=1.0-clamp(dot(surfaceNormal,eye),0.0,1.0);
          float reflectance=.020+.98*pow(facing,5.0);
          vec3 reflection=mix(vec3(.305,.392,.437),vec3(.018,.027,.044),countryNight);
          fieldColor=mix(fieldColor,reflection,mappedCover.a*(.077+.69*reflectance));
        }

        // Past the illustrated fields the same mesh continues under the streamed city.
        // World-space woodland and haze avoid stretching the atlas edge into the horizon.
        float outside=smoothstep(.91,1.12,max(abs(ratio.x),abs(ratio.y)));
        if(outside>.001){
          float county=countryCover(p*.0014);
          float woodlandDetail=countryCover(p*.0078+22.31);
          float woods=smoothstep(.42,.63,county*.77+woodlandDetail*.23);
          vec3 distant=mix(vec3(.132,.180,.075),vec3(.035,.071,.033),woods);
          distant*=.86+.25*woodlandDetail;
          fieldColor=mix(fieldColor,distant,outside);
        }
        diffuseColor.rgb*=fieldColor;`);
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
  const horizon=9000;
  const fringe=archiveBounds.map(bounds=>({area:footprint(bounds),floor:bounds[1]-.9}))
    .filter(({area})=>edgeOf(x,z,area)<horizon*Math.SQRT2+320);
  const height=(gx:number,gz:number)=>{
    const dx=gx-x,dz=gz-z, edge=edgeOf(gx,gz,apron);
    const ridge=Math.sin(dx*.0031+Math.sin(dz*.00248)*1.41)*Math.cos(dz*.00315);
    const swell=Math.cos(dx*.00161-dz*.00223+.6)*.68+Math.sin(dz*.0048+dx*.0028)*.32;
    const creek=(1-feather(17,152,Math.abs(dx-creekAt(dz))))*8.6;
    const distance=Math.max(Math.abs(dx)/extent.x,Math.abs(dz)/extent.z);
    const far=feather(.91,1.5,distance);
    const horizonRidges=29*fieldNoise(dx,dz,900)+14*fieldNoise(dx+2580,dz-225,340)-27;
    const y=ground-.082+feather(32,350,edge)*(7.8+ridge*15.7+swell*10.7-creek)*(1-far)+far*horizonRidges;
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
  const interior=64,outer=4,cells=interior+outer*2;
  const offset=(index:number,span:number)=>{
    if(index<outer)return -span-(horizon-span)*((outer-index)/outer)**1.7;
    if(index>outer+interior)return span+(horizon-span)*((index-outer-interior)/outer)**1.7;
    return -span+(index-outer)*(2*span/interior);
  };
  for(let row=0;row<=cells;row++)for(let col=0;col<=cells;col++){
    const gx=x+offset(col,extent.x),gz=z+offset(row,extent.z);
    positions.push(gx,height(gx,gz),gz);
    uv.push(col/cells,row/cells);
  }
  for(let row=0;row<cells;row++)for(let col=0;col<cells;col++){
    const a=row*(cells+1)+col,b=a+cells+1;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  group.add(new Mesh(geometry(positions,indices,uv),prepareCountrysideTexture(group,x,z,apron)));

  const meshHeight=(gx:number,gz:number)=>{
    const u=outer+clamp((gx-x+extent.x)/(2*extent.x))*interior;
    const v=outer+clamp((gz-z+extent.z)/(2*extent.z))*interior;
    const row=Math.min(Math.floor(v),cells-1),col=Math.min(Math.floor(u),cells-1);
    const a=(row*(cells+1)+col)*3+1,b=a+(cells+1)*3,fx=u-col,fz=v-row;
    const ya=positions[a],yb=positions[b],yc=positions[a+3],yd=positions[b+3];
    return fx+fz<=1 ? ya+(yc-ya)*fx+(yb-ya)*fz : yd+(yb-yd)*(1-fx)+(yc-yd)*(1-fz);
  };
  const verge=0x818366, gravel=0xa49d85, asphalt=0x555958, stripe=0xd1b16b;
  const roadFaces:number[]=[],roadPoints:number[]=[],roadColors:number[]=[];
  const pushRoad=(gx:number,gz:number,offset:number,color:Color)=>{
    roadPoints.push(gx,meshHeight(gx,gz)+offset,gz);
    color.toArray(roadColors,roadColors.length);
  };
  const roads=[{span:3050,width:6.8,color:asphalt,apronMargin:34,station:(_gx:number,gz:number)=>gz-z,
    point:(s:number)=>[x+475+Math.sin(s*.00213)*123+s*.21,z+s] as const},
  {span:3130,width:5.1,color:gravel,apronMargin:34,station:(gx:number)=>gx-x,
    point:(s:number)=>[x+s,z-470+Math.sin(s*.00179+.4)*154+s*.17] as const},
  {span:350,width:7.5,color:asphalt,apronMargin:0,station:(gx:number)=>(gx-x-230)/.8-350,
    point:(s:number)=>[x+230+(s+350)*.8,z-22+Math.sin((s+350)*.0061)*(s+350)*.15] as const},
  {span:462,width:2.9,color:gravel,apronMargin:55,station:(_gx:number,gz:number)=>gz-z+579,
    point:(s:number)=>[x+creekAt(s-579)-62+33*Math.sin(s*.011),z+s-579] as const},
  {span:350,width:3.2,color:gravel,apronMargin:49,station:(gx:number)=>gx-x+570,
    point:(s:number)=>[x+s-570,z-320+s*.25+37*Math.sin(s*.0055)] as const}];
  const clearFarmEdge=(gx:number,gz:number,padding:number)=>edgeOf(gx,gz,apron)>padding&&!inArchive(gx,gz,padding*.35);
  const fenceRuns=[{road:0,start:-1480,end:260,side:-1},{road:1,start:-680,end:1470,side:-1},
    {road:3,start:-290,end:312,side:1},{road:4,start:-325,end:268,side:1}];
  const fenceInk=new Color(0x696451),postInk=new Color(0x806c4b);
  const roadOffset=(point:(station:number)=>readonly [number,number],station:number,offset:number)=>{
    const [x0,z0]=point(station-1),[x1,z1]=point(station+1),[cx,cz]=point(station);
    const length=Math.hypot(x1-x0,z1-z0);
    return [cx+(z0-z1)*offset/length,cz+(x1-x0)*offset/length] as const;
  };
  const fencePoint=(road:number,s:number,side:number,extra=0)=>
    roadOffset(roads[road].point,s,side*(roads[road].width*.5+7.3+extra));
  const fenceQuad=(ax:number,az:number,bx:number,bz:number,bottom:number,top:number,color:Color)=>{
    const face=roadPoints.length/3;
    pushRoad(ax,az,bottom,color);pushRoad(bx,bz,bottom,color);
    pushRoad(ax,az,top,color);pushRoad(bx,bz,top,color);
    roadFaces.push(face,face+1,face+2,face+1,face+3,face+2);
  };
  for(const {span,width,color,apronMargin,point} of roads){
    const lanes=[{wide:width+(width>4?3.4:1.5),ink:new Color(verge),y:.15,dash:false},
      {wide:width,ink:new Color(color),y:.25,dash:false}];
    if(color===asphalt)lanes.push({wide:.18,ink:new Color(stripe),y:.29,dash:true});
    for(let s=-span;s<span;s+=12){
      const end=Math.min(span,s+12);
      const [ax,az]=point(s),[bx,bz]=point(end);
      if(inArchive(ax,az,8)||inArchive(bx,bz,8)||edgeOf(ax,az,apron)<apronMargin||
         edgeOf(bx,bz,apron)<apronMargin)continue;
      for(const {wide,ink,y,dash} of lanes){
        if(dash&&Math.floor((s+span)/12)%2)continue;
        const start=roadPoints.length/3,half=wide*.5;
        for(const station of [s,end])for(const offset of [-half,half]){
          const [px,pz]=roadOffset(point,station,offset);
          pushRoad(px,pz,y,ink);
        }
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
  // Match the graded yards with field sheds, livestock barns and storage bins.
  // Facades, ends and roof skins share the existing road draw.
  const wall=new Color(),roof=new Color(),silo=new Color(),cap=new Color(0x698084),door=new Color(0x4e554c);
  const board=new Color(0xc1b19b),shedRoof=new Color(),shedWall=new Color(),roofShade=new Color();
  const yards=farmsteads();
  for(const {x:fx,z:fz,cos:c,sin:s,silos,building} of yards){
    const gx=x+fx,gz=z+fz;
    if(!clearFarmEdge(gx,gz,75))continue;
    const base=meshHeight(gx,gz);
    wall.setHex(building.wall);roof.setHex(building.roof);silo.setHex(building.silo);
    const at=(a:number,b:number,up:number)=>{
      roadPoints.push(gx+a*c-b*s,base+up,gz+a*s+b*c);
    };
    const face=(corners:readonly (readonly [number,number,number])[],color:Color)=>{
      const first=roadPoints.length/3;
      for(const [a,b,up] of corners){at(a,b,up);color.toArray(roadColors,roadColors.length);}
      roadFaces.push(first,first+1,first+2);
      if(corners.length===4)roadFaces.push(first,first+2,first+3);
    };
    const {width,depth,eave,ridge,gambrel}=building;
    const x0=-6-width*.5,x1=-6+width*.5,z0=-depth*.5,z1=-z0;
    const eaveBreak=gambrel?depth*.31:0,breakHeight=gambrel?eave+(ridge-eave)*.76:ridge;
    face([[x0,z0,0],[x1,z0,0],[x1,z0,eave],[x0,z0,eave]],wall);
    face([[x1,z1,0],[x0,z1,0],[x0,z1,eave],[x1,z1,eave]],wall);
    for(const edge of [x0,x1]){
      face([[edge,z0,0],[edge,z1,0],[edge,z1,eave],[edge,z0,eave]],wall);
      if (gambrel) {
        face([[edge,z0,eave],[edge,z1,eave],[edge,eaveBreak,breakHeight],[edge,-eaveBreak,breakHeight]],wall);
        face([[edge,-eaveBreak,breakHeight],[edge,eaveBreak,breakHeight],[edge,0,ridge]],wall);
      }else face([[edge,z0,eave],[edge,z1,eave],[edge,0,ridge]],wall);
      const outward=edge===x0?edge-.03:edge+.03;
      face([[outward,z0*.58,0],[outward,z1*.58,0],[outward,z1*.58,eave*.76],[outward,z0*.58,eave*.76]],door);
    }
    const west=x0-.49,east=x1+.49,verge=z1+.38;
    face([[west,-verge,eave-.12],[east,-verge,eave-.12],[east,-eaveBreak,breakHeight],[west,-eaveBreak,breakHeight]],roof);
    face([[west,verge,eave-.12],[west,eaveBreak,breakHeight],[east,eaveBreak,breakHeight],[east,verge,eave-.12]],roof);
    if (gambrel) {
      face([[west,-eaveBreak,breakHeight],[east,-eaveBreak,breakHeight],[east,0,ridge],[west,0,ridge]],roof);
      face([[west,eaveBreak,breakHeight],[west,0,ridge],[east,0,ridge],[east,eaveBreak,breakHeight]],roof);
    }
    const apronSide=z1+.035;
    for(const light of [x0+width*.24,x0+width*.57,x0+width*.81]){
      face([[light-1,apronSide,eave*.60],[light+1,apronSide,eave*.60],
        [light+1,apronSide,eave*.84],[light-1,apronSide,eave*.84]],door);
    }
    face([[x0,z0-.035,eave*.91],[x1,z0-.035,eave*.91],[x1,z0-.035,eave],[x0,z0-.035,eave]],board);
    // Equipment storage on the opposite side of the gravel court gives the
    // old farm lanes a destination and a second roofline beyond the barns.
    const ax=silos?x1+1.6:3, bx=ax+(gambrel?9.6:12.8);
    const az=z1+3.2, bz=az+(gambrel?5.7:7.4), mid=(az+bz)*.5;
    const shedEave=gambrel?3.2:3.8, shedRidge=shedEave+1.53;
    const shedBase=meshHeight(gx+(ax+bx)*.5*c-mid*s,gz+(ax+bx)*.5*s+mid*c)-base;
    shedWall.setHex(gambrel?0x9d856f:silos?0xa6a092:0x9a644b);
    shedRoof.setHex(gambrel?0x8c9583:silos?0x656e70:0x928779);
    roofShade.copy(shedRoof).multiplyScalar(.81);
    face([[ax,az,shedBase],[bx,az,shedBase],[bx,az,shedBase+shedEave],[ax,az,shedBase+shedEave]],shedWall);
    face([[bx,bz,shedBase],[ax,bz,shedBase],[ax,bz,shedBase+shedEave],[bx,bz,shedBase+shedEave]],shedWall);
    for(const side of [ax,bx]){
      face([[side,az,shedBase],[side,bz,shedBase],[side,bz,shedBase+shedEave],[side,az,shedBase+shedEave]],shedWall);
      face([[side,az,shedBase+shedEave],[side,bz,shedBase+shedEave],[side,mid,shedBase+shedRidge]],shedWall);
    }
    face([[ax-.25,az-.26,shedBase+shedEave],[bx+.25,az-.26,shedBase+shedEave],
      [bx+.25,mid,shedBase+shedRidge],[ax-.25,mid,shedBase+shedRidge]],shedRoof);
    face([[bx+.25,bz+.26,shedBase+shedEave],[ax-.25,bz+.26,shedBase+shedEave],
      [ax-.25,mid,shedBase+shedRidge],[bx+.25,mid,shedBase+shedRidge]],roofShade);
    for(let k=0;k<silos;k++){
      const a=x1+6.1+k*8.4,b=k%2?5:-4,r=3.38+k*.28,top=building.siloHeight*(1+k*.095),sides=8;
      for(let j=0;j<sides;j++){
        const t0=j/sides*Math.PI*2,t1=(j+1)/sides*Math.PI*2;
        const p0=[a+Math.cos(t0)*r,b+Math.sin(t0)*r] as const,p1=[a+Math.cos(t1)*r,b+Math.sin(t1)*r] as const;
        face([[p0[0],p0[1],0],[p1[0],p1[1],0],[p1[0],p1[1],top],[p0[0],p0[1],top]],silo);
        face([[p0[0],p0[1],top],[p1[0],p1[1],top],[a,b,top+2.38]],cap);
      }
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
  const plant=(gx:number,gz:number,scale:number,variant=random)=>{
    if(treeFaces.length+18>woodlandBudget*3||!clearFarmEdge(gx,gz,75))return;
    if(roads.some(({point,width,span,station})=>{
      const s=station(gx,gz);
      if(Math.abs(s)>span)return false;
      const [rx,rz]=point(s);
      return Math.hypot(gx-rx,gz-rz)<width*.5+6.5;
    }))return;
    const species=Math.floor(variant()*5),angle=variant()*Math.PI;
    scale*=.8+((Math.imul(Math.round(gx*7.3),73856093)^Math.imul(Math.round(gz*7.3),19349663))>>>0)%1000/1000*.5;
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
  for(let vz=-1645;vz<960;vz+=14+random()*6){
    if(fieldNoise(vz,-928,86)<.27)continue;
    const drift=(random()-.5)*34;
    plant(x+creekAt(vz)+drift,z+vz,4+random()*3.5);
    if(random()>.46)plant(x+creekAt(vz)-drift,z+vz+6,4.7+random()*4.3);
  }
  const rowVariants=treeRandom(89921);
  for(const tree of fieldHedgeTrees())plant(x+tree.x,z+tree.z,tree.scale,rowVariants);
  const windbreakVariants=treeRandom(71341);
  for(const {x:fx,z:fz,cos:c,sin:s,building:{width}} of yards){
    for(const [n,b] of [-26,-16,-4,10,21].entries()){
      const a=-23-width*.5+Math.sin(n*2.7+fx)*2.5;
      plant(x+fx+a*c-b*s,z+fz+a*s+b*c,3.8+windbreakVariants()*2.4,windbreakVariants);
    }
  }
  for(let dz=-extent.z+39;dz<extent.z;dz+=52)for(let dx=-extent.x+39;dx<extent.x;dx+=52){
    const cover=wooded(dx,dz);
    const hedge=Math.abs(dx-creekAt(dz))<34&&fieldNoise(dx-711,dz,115)>.47;
    if(cover<.23+random()*.45&&!hedge)continue;
    const spread=hedge?10:42;
    plant(x+dx+(random()-.5)*spread,z+dz+(random()-.5)*spread,4+random()*6.9);
  }
  const woodland=new Mesh(geometry(treePosition,treeFaces,treeUvs),new MeshLambertMaterial({
    color:0xd0d2b1,map:replicaTreeAtlas(1),side:DoubleSide,alphaTest:.40,
  }));
  woodland.name='Original airfield hedgerows and woods';
  group.add(woodland);
  return group;
}
