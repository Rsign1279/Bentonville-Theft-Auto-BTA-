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

/** `row` is the on-screen detail scale used by the fragment shader (metres, contrast 0..1). */
type Crop = Readonly<{color:readonly [number,number,number]; rowWidth:number; strength:number;
  row:number; contrast:number}>;
const pasture:Crop = {color:[88,113,68],rowWidth:19,strength:2,row:22,contrast:.42};
const maize:Crop = {color:[106,130,75],rowWidth:10.6,strength:17,row:7.5,contrast:.88};
const hay:Crop = {color:[160,147,105],rowWidth:15.4,strength:14,row:10,contrast:.66};
const soil:Crop = {color:[136,110,90],rowWidth:12.8,strength:13,row:8.5,contrast:.90};
const stubble:Crop = {color:[168,151,116],rowWidth:11,strength:14,row:6.5,contrast:.74};
const meadow:Crop = {color:[118,142,88],rowWidth:19,strength:2,row:19,contrast:.5};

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
  [342,-112,104,102,.14,hay], [374,168,113,84,.12,soil],
  [738,173,198,115,-.42,maize], [975,-410,192,145,.36,hay],
  [935,390,204,124,-.17,pasture], [-192,-313,116,103,.08,soil],
] as const;

const hedges = new Map([[1,-1],[3,1],[7,-1],[9,1],[14,1],[16,-1],[19,-1],
  [24,1],[28,-1],[34,-1],[38,1],[40,-1],[41,1],
  [0,1],[2,-1],[5,1],[10,-1],[12,1],[17,-1],[21,1],[25,-1],[29,1],[31,-1],[36,1],[43,-1]]);
/** Crops are re-dressed per farm so neighbouring fields differ in hue and 10-25% in value. */
const dressed=(crop:Crop,index:number):Crop=>
  crop===hay&&index%2===1?stubble:crop===pasture&&index%4===0?meadow:crop;
const farms=holdings.map(([x,z,width,depth,yaw,crop],index)=>({
  x,z,width,depth,crop:dressed(crop,index),cos:Math.cos(yaw),sin:Math.sin(yaw),yaw,index,
  reach:Math.hypot(width,depth)+61,
  curve:(index%3===0?-.00031:.00036)+(index%5-2)*.000055,
  phase:index*2.4,
  hedge:hedges.get(index),
  tone:.72+hash(index,7)*.56,
  tint:(hash(index,13)-.5)*24,
  edge:index%3===1?0:index%5===0?2:1,
}));

type Farm = typeof farms[number];

function bend(farm:Farm,v:number){
  return v*v*farm.curve+Math.sin(v*.010+farm.phase)*5;
}

/** The modeled trees and the softer, filtered hedge beneath them follow the same field edge. */
export function fieldHedgeTrees(){
  const trees:{x:number;z:number;scale:number}[]=[];
  for(const farm of farms){
    if(farm.hedge===undefined)continue;
    const length=farm.depth-19;
    for(let j=0,v=-length;v<length;j++,v+=7+hash(j,farm.x)*6){
      if(hash(j+81,farm.z)<.05)continue;
      const u=(farm.width+3+hash(j+72,farm.x)*3)*farm.hedge-bend(farm,v);
      trees.push({x:farm.x+u*farm.cos-v*farm.sin,z:farm.z+v*farm.cos+u*farm.sin,
        scale:4.2+hash(j+9,farm.z)*3.7});
    }
  }
  return trees;
}

const farmBuildings = [
  {width:26,depth:16,eave:6.5,ridge:11,wall:0xa24737,roof:0x9b3d2e,silo:0xecede4,siloHeight:14.2,gambrel:false},
  {width:38,depth:10,eave:5.4,ridge:8.6,wall:0xa34837,roof:0x8c3b2f,silo:0xe6e8de,siloHeight:12.3,gambrel:false},
  {width:21,depth:15,eave:5.7,ridge:10.5,wall:0xa84835,roof:0x7a3328,silo:0xecede4,siloHeight:13.8,gambrel:true},
  {width:30,depth:19,eave:6.3,ridge:9.7,wall:0x9b5542,roof:0x647173,silo:0xbfc8bf,siloHeight:7.0,gambrel:false},
] as const;

/** Each yard has a modest operating layout. Some have grain bins and others a stock pond. */
export function farmsteads(){
  return farms.filter(farm=>farm.index%4===3).map((farm,index)=>{
    const prototype=index%farmBuildings.length;
    const u=(farm.width+37)*(farm.index%8<4?1:-1),v=(farm.depth*.45)*(farm.index%3-1);
    const yaw=farm.yaw+(index%3===0?Math.PI*.5:index%3===1?.26:-.13);
    return {x:farm.x+u*farm.cos-v*farm.sin,z:farm.z+v*farm.cos+u*farm.sin,yaw,cos:Math.cos(yaw),sin:Math.sin(yaw),
      pond:prototype===2||(prototype===3&&index%3===1),silos:[2,2,2,0][prototype],building:farmBuildings[prototype]};
  });
}
const farmyardLayouts=farmsteads();

/** Bake one non-tiling terrain map. Take advantage of the curved sampling
 * grid to reserve texels for near fields while keeping the full flight horizon. */
export const landCoverSize = 1152;
export function bakeLandCover(x:number,z:number,apron:Area,size:number,rows?:Uint8Array){
  const yards=farmyardLayouts.filter(yard=>edgeOf(x+yard.x,z+yard.z,apron)>75);
  const data=new Uint8Array(size*size*4);
  const cellCoordinate=(cell:number,span:number)=>{
    const normalized=2*(cell+.5)/size-1;
    return normalized*Math.abs(normalized)*span;
  };
  const columns=Float64Array.from({length:size},(_,col)=>cellCoordinate(col,extent.x));
  for(let row=0;row<size;row++){
    const dz=cellCoordinate(row,extent.z);
    const streamX=creekAt(dz),rowFarms=farms.filter(farm=>Math.abs(dz-farm.z)<farm.reach);
    const rowYards=yards.filter(stead=>Math.abs(dz-stead.z)<=70);
    const runwayAxis=Math.abs(dz+39);
    for(let col=0;col<size;col++){
      const dx=columns[col],edge=edgeOf(x+dx,z+dz,apron);
      const drainage=Math.abs(dx-streamX),floodplain=1-feather(17,116,drainage);
      const macro=fieldNoise(dx+747,dz-68,163);
      const relief=fieldNoise(dx-271,dz+490,72);
      const dry=fieldNoise(dx+447,dz+863,322);
      const warp=fieldNoise(dx+637,dz-91,43);
      const zone=feather(22,87,edge);
      const groundTone=(macro-.53)*14+(relief-.50)*11+(dry-.50)*13;
      // Pass 25: pasture and hay-meadow character. Soft irregular patches of
      // cut, long and sun-cured grass and slow cattle-trail/soil bleed break the
      // flat green between the fields. Baked once; no per-frame work.
      const sward=fieldNoise(dx+1913,dz-707,29)*.58+fieldNoise(dx-311,dz+123,9.5)*.42;
      const cured=feather(.56,.80,fieldNoise(dx+2203,dz+419,57))*(1-floodplain);
      const longGrass=feather(.58,.74,sward)*(1-cured);
      const bareSoil=feather(.80,.93,fieldNoise(dx-917,dz+1301,17))*feather(.50,.66,dry);
      let red=111+groundTone*.84+dry*10-floodplain*8+(sward-.5)*13*zone+cured*11*zone+bareSoil*12*zone-longGrass*8*zone;
      let green=132+groundTone*.77-dry*5-floodplain*3+(sward-.5)*10*zone+cured*5*zone-bareSoil*3*zone-longGrass*3*zone;
      let blue=82+groundTone*.64+floodplain*4+(sward-.5)*-3*zone-cured*4*zone-bareSoil*5*zone-longGrass*7*zone;
      let fieldHedge=0,rowWeight=0,rowCode=0,rowShape=0,rowPhase=0,rowAmp=0;
      for(const farm of rowFarms){
        const sx=dx-farm.x,sz=dz-farm.z;
        if(Math.abs(sx)>farm.reach)continue;
        const u=sx*farm.cos+sz*farm.sin;
        const v=sz*farm.cos-sx*farm.sin;
        // Exclude points outside the widest possible curve and verge before evaluating crop waves.
        if(Math.abs(u)>farm.width+v*v*Math.abs(farm.curve)+24||
          Math.abs(v)>farm.depth+Math.abs(u)*.065+17)continue;
        const along=u+bend(farm,v);
        const across=v+(relief-.53)*12+u*.065;
        const radius=24;
        const qx=Math.abs(along)-farm.width+radius;
        const qz=Math.abs(across)-farm.depth+radius;
        const margin=Math.max(qx,qz)+Math.min(Math.max(qx,0),Math.max(qz,0))*.41-radius;
        const fallow=(1-floodplain*.90)*zone;
        if(farm.hedge!==undefined&&Math.abs(across)<farm.depth+5){
          const distance=Math.abs(along-farm.hedge*(farm.width+5));
          const strip=(1-feather(4,15,distance))*(1-feather(farm.depth-17,farm.depth+5,Math.abs(across)));
          fieldHedge=Math.max(fieldHedge,strip*fallow);
        }
        const weight=(1-feather(-7,11,margin))*fallow;
        if(weight<.002)continue;
        const {color,rowWidth,strength}=farm.crop;
        const {tone,tint}=farm;
        const band=(along+(warp-.53)*5+3.5*Math.sin(v*.008+farm.phase))/rowWidth;
        const row=feather(.12,.87,.5+.5*Math.cos(band*Math.PI*2))-.46;
        const beds=Math.sin(band*Math.PI*.67)*.20;
        const grouped=band/5;
        const tramline=1-feather(.024,.089,Math.abs(grouped-Math.round(grouped)));
        const headland=feather(9,24,-margin);
        const rows=(row*.96+beds-tramline*.46)*strength;
        // Drainage and sun exposure affect the whole planting. Keep large
        // changes gradual across rows and stronger near the damp verge.
        const damp=floodplain*.31+(1-dry)*.43+relief*.26;
        const moisture=(damp-.50)*13;
        const wear=groundTone*.55+(warp-.5)*7+rows*headland*1.12;
        // Tractor turning strips separate the planted rows from their grass margins.
        const turning=4*feather(3,11,-margin)*(1-headland);
        // Boundary: a dark hedge/fence line, a pale farm lane, or a cool drainage ditch.
        const seam=1-feather(2.6,6.8,Math.abs(margin-1));
        const lane=farm.edge===2?seam:0,ditch=farm.edge===1?seam*feather(-.2,.5,Math.sin(v*.021+farm.phase)):0;
        const line=(farm.edge===0?0:seam)*fallow;
        const drop=1-.30*line*(farm.edge===1?1:.3)-.38*ditch*fallow;
        red+=((color[0]*tone+tint*.8+wear*(tone*.7)+turning-moisture)*drop+lane*40*fallow-red)*weight;
        green+=((color[1]*tone+tint*.2+wear*(tone*.7)-turning*.8-moisture*.42)*drop+lane*32*fallow-ditch*4-green)*weight;
        blue+=((color[2]*tone-tint*.9+wear*.63*tone+turning*.32+moisture*.38)*drop+lane*20*fallow+ditch*5-blue)*weight;
        const mask=weight*feather(5,17,-margin);
        if(mask>rowWeight){
          rowWeight=mask;
          const angle=((farm.yaw%Math.PI)+Math.PI)%Math.PI;
          rowCode=Math.round(angle/Math.PI*255);
          rowShape=Math.round((farm.crop.row-4)/24*255);
          rowPhase=Math.round(hash(farm.index,31)*255);
          rowAmp=farm.crop.contrast*mask;
        }
      }
      // Drained ground at the apron grows into the surrounding meadow; the
      // lines along the runway are maintenance bands, fading past the lights.
      const trimmed=(1-feather(47,77,runwayAxis))*(1-feather(196,240,Math.abs(dx)));
      // Alternate mower passes along the runway, with a drier rim and a
      // darker, uneven drainage swale between the turf and planted fields.
      const mow=trimmed?(feather(-.48,.48,Math.cos((dz+39)*.68+.18*Math.sin(dx*.054)))-.44)*10*trimmed:0;
      const swale=Math.abs(dx)<231&&runwayAxis<69
        ?(1-feather(2,10,Math.abs(runwayAxis-54-4.5*Math.sin(dx*.033))))*
          (1-feather(156,231,Math.abs(dx)))*feather(.17,.68,macro)
        :0;
      const dryShoulder=(1-feather(1.4,7.7,Math.abs(runwayAxis-18.5)))*(1-feather(199,221,Math.abs(dx)));
      const lime=(1-zone)*4;
      // Pass 25: apron and runway verges. A pale gravel-and-dirt shoulder runs
      // along the paved edge and frays into weedy, darker unmown turf, so the
      // concrete no longer cuts straight into the meadow.
      const shoulderWidth=5.8+(warp-.5)*5;
      const shoulder=(1-feather(.4,shoulderWidth,edge))*feather(-.5,.9,edge)*(1-floodplain);
      const fringe=feather(shoulderWidth-1,shoulderWidth+3.5,edge)*(1-feather(11,20,edge))*(.4+.6*fieldNoise(dx+311,dz-97,6.5));
      red+=((156+(warp-.5)*20-red)*shoulder*.62)-fringe*7;
      green+=((139+(warp-.5)*16-green)*shoulder*.62)-fringe*3;
      blue+=((104+(warp-.5)*12-blue)*shoulder*.62)-fringe*7;
      const canopy=clamp(wooded(dx,dz)*zone*.76+fieldHedge*.70);
      const forest=canopy?fieldNoise(dx-74,dz+341,22)*16+fieldNoise(dx+74,dz,9)*10:0;
      const wet=(1-feather(1.3,8.2,drainage))*feather(50,94,edge);
      const fine=(hash(row+19,col-75)-.5)*4.2+(fieldNoise(dx+51,dz+17,3.4)-.5)*8.5+(fieldNoise(dx-9,dz+93,13)-.5)*7;
      let yard=0,pond=0,pondDepth=0,pondBank=0,barn=0;
      for(const stead of rowYards){
        const ex=dx-stead.x,ez=dz-stead.z;
        if(Math.abs(ex)>70)continue;
        const a=ex*stead.cos+ez*stead.sin,b=ez*stead.cos-ex*stead.sin;
        const {width,depth}=stead.building;
        const pad=Math.max(Math.abs(a-3)-Math.max(width*.60,26),Math.abs(b-1)-depth*.84-8);
        const lane=(1-feather(2.7,5.3,Math.abs(a-11-5*Math.sin(b*.072))))*feather(12,24,-b)*(1-feather(57,67,-b));
        yard=Math.max(yard,1-feather(.8,7.8,pad),lane*.86);
        barn=Math.max(barn,Math.abs(a+6)<width*.5&&Math.abs(b)<depth*.5?1:0);
        if(stead.pond){
          const pa=a+27,pb=b-35;
          const shoreline=Math.hypot(pa*.86+.026*pb*pb,pb)-13.3 + 1.06*Math.sin(pa*.22)-.61*Math.sin(pb*.43);
          const water=1-feather(-.95,1.12,shoreline);
          if (water>pond) {
            pond=water;
            pondDepth=1-feather(-7.0,-1.85,shoreline);
          }
          pondBank=Math.max(pondBank,feather(-2.6,.20,shoreline)*(1-feather(.65,3.8,shoreline)));
        }
      }
      const yardMix=yard*(1-barn)*(1-canopy)*zone,pondMix=pond*zone;
      const gravel=groundTone*.32+(warp-.50)*11;
      red+=(168+gravel-red)*yardMix*.81;green+=(152+gravel-green)*yardMix*.81;blue+=(123+gravel-blue)*yardMix*.81;
      const bankMix=pondBank*(1-canopy)*zone*(.55+.25*relief);
      red+=(127-red)*bankMix;green+=(118-green)*bankMix;blue+=(79-blue)*bankMix;
      red+=(108-47*pondDepth-red)*pondMix;green+=(116-34*pondDepth-green)*pondMix;blue+=(81-12*pondDepth-blue)*pondMix;
      const i=(row*size+col)*4;
      if(rows){
        rows[i]=rowCode;rows[i+1]=rowShape;rows[i+2]=rowPhase;
        rows[i+3]=Math.round(clamp(rowAmp*(1-canopy)*(1-barn)*(1-Math.max(yard,pond,pondBank)))*255);
      }
      let outR=red*(1-canopy)+(52+forest)*canopy + (mow+lime+fine+dryShoulder*8-swale*12)*(1-canopy)-wet*37;
      let outG=green*(1-canopy)+(78+forest)*canopy + (mow+fine+dryShoulder*3-swale*9)*(1-canopy)-wet*39;
      let outB=blue*(1-canopy)+(47+forest*.57)*canopy + (mow*.32+fine+dryShoulder*1-swale*3)*(1-canopy)-wet*17;
      // Pass 26: richer, crisper field colour. Saturation and value contrast are
      // stretched about the mean so crops, pasture and verges read apart at flight height.
      {
        const luma=outR*.30+outG*.59+outB*.11,k=1-pondMix*.9;
        outR=118+(luma+(outR-luma)*(1+.20*k)-118)*(1+.13*k);
        outG=118+(luma+(outG-luma)*(1+.20*k)-118)*(1+.13*k);
        outB=118+(luma+(outB-luma)*(1+.20*k)-118)*(1+.13*k);
      }
      data[i]=outR;data[i+1]=outG;data[i+2]=outB;
      // This atlas is sampled manually by opaque terrain. Its alpha carries
      // pond coverage times depth for the small view-dependent sky tint.
      data[i+3]=Math.round(pondMix*(.24+.76*pondDepth)*255);
    }
  }
  return data;
}
