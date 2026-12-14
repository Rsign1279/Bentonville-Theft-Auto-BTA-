export type Area = Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;
export const extent = {x:3360,z:3260};
export const edgeOf = (x:number,z:number,area:Area) =>
  Math.hypot(Math.max(0,area.minX-x,x-area.maxX),Math.max(0,area.minZ-z,z-area.maxZ));
export const clamp = (value:number) => Math.max(0,Math.min(1,value));

export function feather(a:number,b:number,value:number){
  const t=clamp((value-a)/(b-a));
  return t*t*(3-2*t);
}

function hash(x:number,z:number){
  const n=Math.imul(x,374761393)+Math.imul(z,668265263);
  return ((Math.imul(n^(n>>>13),1274126177)>>>0)%65536)/65535;
}

export function fieldNoise(x:number,z:number,scale:number){
  const u=x/scale,v=z/scale,i=Math.floor(u),j=Math.floor(v);
  const a=feather(0,1,u-i),b=feather(0,1,v-j);
  return (hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b;
}

export const creekAt = (z:number) => -390 + 63*Math.sin(z*.0063) + 112*Math.sin(z*.00176+.18);

export function wooded(x:number,z:number){
  const riparian=(1-feather(20,95,Math.abs(x-creekAt(z))));
  const woodland=feather(.48,.70,fieldNoise(x,z,610)*.73+fieldNoise(x+780,z-190,138)*.27);
  return clamp(woodland*.64+riparian*.80)*feather(240,515,Math.hypot(x*.76,z));
}

type Crop = Readonly<{color:readonly [number,number,number]; rowWidth:number; strength:number}>;
const pasture:Crop = {color:[115,134,86],rowWidth:13,strength:1.5};
const maize:Crop = {color:[134,143,76],rowWidth:6.9,strength:8.5};
const hay:Crop = {color:[143,143,91],rowWidth:11.5,strength:6.2};
const soil:Crop = {color:[149,123,91],rowWidth:8.6,strength:3.8};

// Adjacent farms use individually composed arcs on the terrain. Their grass
// buffers overlap, so the land carries through culverts and boundary curves.
const holdings = [
  [-492,-145,190,188,-.19,hay], [92,-219,217,98,.16,maize],
  [330,-225,80,137,-.28,soil], [585,-223,210,118,-.38,hay],
  [-706,-341,172,117,.38,pasture], [-208,-418,114,156,-.41,maize],
  [108,-456,182,96,.23,hay], [410,-464,127,81,-.19,pasture],
  [614,-506,175,111,.42,maize], [115,-689,241,131,-.51,soil],
  [425,-768,123,109,.31,hay], [-132,-776,93,162,-.62,pasture],
  [-562,-694,258,163,.24,soil], [-900,-646,136,176,.08,hay],
  [733,-822,165,133,-.32,soil], [950,-1041,278,183,-.35,pasture],
  [470,-1156,258,175,-.07,maize], [70,-1127,134,169,.34,hay],
  [-285,-1194,161,128,-.82,hay], [-691,-1172,230,128,.54,soil],
  [-905,-1372,167,161,-.28,maize], [92,-1524,210,133,.38,pasture],
  [498,-1560,219,155,-.48,soil], [876,-1570,129,207,.17,hay],
  [278,246,161,161,-.34,pasture], [568,46,152,101,.41,maize],
  [498,372,178,119,.13,hay], [-330,258,147,136,.09,hay],
  [-616,184,141,129,-.47,soil], [-175,586,251,159,.37,maize],
  [209,734,180,147,-.33,soil], [708,640,238,195,.56,hay],
  [-608,765,286,174,-.39,pasture], [1194,-134,262,189,-.38,maize],
  [1270,-653,259,145,.64,soil], [-1320,-479,255,219,.46,pasture],
  [-1530,-961,233,267,-.14,maize], [1390,-1553,210,204,-.44,hay],
] as const;

const farms=holdings.map(([x,z,width,depth,yaw,crop])=>({
  x,z,width,depth,crop,cos:Math.cos(yaw),sin:Math.sin(yaw),reach:Math.hypot(width,depth)+48,
}));

/** Bake one non-tiling terrain map. Take advantage of the curved sampling
 * grid to reserve texels for near fields while keeping the full flight horizon. */
export const landCoverSize = 1152;
export function bakeLandCover(x:number,z:number,apron:Area,size:number){
  const data=new Uint8Array(size*size*4);
  const cellCoordinate=(cell:number,span:number)=>{
    const normalized=2*(cell+.5)/size-1;
    return normalized*Math.abs(normalized)*span;
  };
  for(let row=0;row<size;row++){
    const dz=cellCoordinate(row,extent.z);
    const streamX=creekAt(dz),rowFarms=farms.filter(farm=>Math.abs(dz-farm.z)<farm.reach);
    for(let col=0;col<size;col++){
      const dx=cellCoordinate(col,extent.x),edge=edgeOf(x+dx,z+dz,apron);
      const drainage=Math.abs(dx-streamX),floodplain=1-feather(17,116,drainage);
      const macro=fieldNoise(dx+747,dz-68,163);
      const relief=fieldNoise(dx-271,dz+490,72);
      const dry=fieldNoise(dx+447,dz+863,322);
      const warp=fieldNoise(dx+637,dz-91,43);
      const zone=feather(17,113,edge);
      const groundTone=(macro-.53)*17+(relief-.50)*10+(dry-.50)*15;
      let red=111+groundTone*.84+dry*10-floodplain*8;
      let green=132+groundTone*.77-dry*5-floodplain*3;
      let blue=82+groundTone*.64+floodplain*4;
      for(const farm of rowFarms){
        const sx=dx-farm.x,sz=dz-farm.z;
        if(Math.abs(sx)>farm.reach)continue;
        const u=sx*farm.cos+sz*farm.sin;
        const v=sz*farm.cos-sx*farm.sin;
        const along=u+(warp-.54)*21+v*v*.00064;
        const across=v+(relief-.53)*18+.13*u;
        const qx=Math.abs(along)-farm.width+23;
        const qz=Math.abs(across)-farm.depth+23;
        const margin=Math.max(qx,qz)+Math.min(Math.max(qx,0),Math.max(qz,0))*.42-23;
        const weight=(1-feather(-24,30,margin))*zone*(1-floodplain*.84);
        if(weight<.002)continue;
        const {color,rowWidth,strength}=farm.crop;
        const band=(along+(warp-.53)*13+.00057*v*v)/rowWidth;
        const rows=(Math.cos(band*Math.PI*2)*.46+.18*Math.cos(2.3*band*Math.PI*2))*strength;
        const tramline=1-feather(.04,.16,Math.abs(band/6-Math.round(band/6)));
        const wear=groundTone*.67+(rows-tramline*strength*.40)*feather(-2,24,-margin);
        red+=(color[0]+wear-red)*weight;
        green+=(color[1]+wear-green)*weight;
        blue+=(color[2]+wear*.61-blue)*weight;
      }
      // Drained ground at the apron grows into the surrounding meadow; the
      // lines along the runway are maintenance bands, fading past the lights.
      const shoulder=(1-feather(16,105,Math.abs(dz+39)))*(1-feather(160,275,Math.abs(dx)));
      const mow=Math.sin((dz+39)*.49+(macro-.5)*2)*3.6*shoulder;
      const lime=(1-zone)*4;
      const canopy=clamp(wooded(dx,dz)*zone*.76);
      const forest=fieldNoise(dx-74,dz+341,22)*16+fieldNoise(dx+74,dz,9)*10;
      const wet=(1-feather(1.3,8.2,drainage))*feather(50,94,edge);
      const fine=(hash(row+19,col-75)-.5)*4.2;
      const i=(row*size+col)*4;
      data[i]=red*(1-canopy)+(52+forest)*canopy + (mow+lime+fine)*(1-canopy)-wet*37;
      data[i+1]=green*(1-canopy)+(78+forest)*canopy + (mow+fine)*(1-canopy)-wet*39;
      data[i+2]=blue*(1-canopy)+(47+forest*.57)*canopy + (mow*.32+fine)*(1-canopy)-wet*17;
      data[i+3]=255;
    }
  }
  return data;
}
