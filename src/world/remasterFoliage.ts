import * as T from 'three';
import {addDefines} from '../core/skyEnvironment';
import {sunState} from '../core/sunState';
import {installRegionalGrass} from './regionalGrass';
import {makeRegionalBarkMap} from './regionalLeafAtlas';
import {foliageTiles,photographicTile} from './foliageTiles';

export type FoliageQuality = 'performance' | 'balanced' | 'cinematic';

type Species = 'oak' | 'elm' | 'maple' | 'ornamental';

export type CanopyAnchor = {
  readonly id: string;
  readonly species: Species;
  readonly x: number;
  readonly z: number;
  readonly base: number;
  readonly top: number;
  readonly spread: number;
  readonly limb: number;
  readonly tint: number;
  readonly seed: number;
};

export const OZARK_CANOPY_ANCHORS: readonly CanopyAnchor[] = [
  {id:'plaza-nw',species:'oak',x:-25,z:-23,base:4.6,top:17.4,spread:19,limb:4.1,tint:0x566b42,seed:0x21a7},
  {id:'plaza-ne',species:'elm',x:25,z:-23,base:5.0,top:18.3,spread:17.5,limb:4.1,tint:0x658148,seed:0x37c1},
  {id:'plaza-sw',species:'maple',x:-25,z:17.6,base:4.8,top:16.9,spread:16.6,limb:4.1,tint:0x7d9055,seed:0x59d3},
  {id:'plaza-se',species:'elm',x:25,z:17.6,base:5.0,top:18.1,spread:17.2,limb:4.1,tint:0x718a49,seed:0x71e5},
  {id:'north-maple',species:'maple',x:-1,z:-23.6,base:4.6,top:16.6,spread:15.7,limb:4.1,tint:0x789451,seed:0x447c},
  {id:'north-elm',species:'elm',x:12.1,z:-21.4,base:5,top:18.5,spread:16.1,limb:4.1,tint:0x5d7843,seed:0x139f},
  {id:'west-elm',species:'elm',x:-25.8,z:-4,base:5.1,top:18.0,spread:16.5,limb:4.1,tint:0x66874b,seed:0x9779},
  {id:'west-maple',species:'maple',x:-22,z:7.65,base:4.7,top:16.7,spread:16.4,limb:4.1,tint:0x6f8a3c,seed:0x9179},
  {id:'east-oak',species:'oak',x:28.9,z:-9.6,base:4.5,top:17.1,spread:18.8,limb:4.1,tint:0x536d3a,seed:0x44b9},
  {id:'east-maple',species:'maple',x:28.2,z:6.2,base:4.6,top:16.6,spread:16,limb:4.1,tint:0x718d49,seed:0x44fd},
  {id:'south-elm',species:'elm',x:8.2,z:22.0,base:5.2,top:18.4,spread:17,limb:4.1,tint:0x69884c,seed:0x689c},
  {id:'south-maple',species:'maple',x:-8.5,z:21.9,base:4.7,top:17.0,spread:15.7,limb:4.1,tint:0x779348,seed:0x72b3},
  {id:'walk-n',species:'ornamental',x:-24,z:44.8,base:1.3,top:4.5,spread:5.9,limb:1.95,tint:0x748852,seed:0x8a13},
  {id:'walk-c',species:'ornamental',x:.1,z:45.3,base:1.3,top:4.6,spread:6.0,limb:1.95,tint:0x748852,seed:0x8b27},
  {id:'walk-e',species:'ornamental',x:25.9,z:45.1,base:1.3,top:4.5,spread:5.9,limb:1.95,tint:0x748852,seed:0x8c3b},
  {id:'walk-w',species:'ornamental',x:-44,z:24.6,base:1.3,top:4.4,spread:5.8,limb:1.95,tint:0x748852,seed:0x8d4f},
  {id:'walk-nw',species:'ornamental',x:-44,z:-8.4,base:1.3,top:4.5,spread:5.9,limb:1.95,tint:0x748852,seed:0x8e63},
  {id:'walk-se',species:'ornamental',x:44.2,z:-23,base:1.3,top:4.5,spread:5.9,limb:1.95,tint:0x748852,seed:0x8f77},
];

type Form = {lobes:readonly [number,number]; squash:number; waist:number; cards:readonly [number,number,number];
  card:number; cross:number};

const FORM: Record<Species,Form> = {
  oak: {lobes:[12,15],squash:.84,waist:.60,cards:[430,660,900],card:.084,cross:5},
  elm: {lobes:[11,14],squash:.72,waist:.40,cards:[420,650,890],card:.082,cross:5},
  maple: {lobes:[10,13],squash:.80,waist:.70,cards:[430,660,910],card:.084,cross:5},
  ornamental: {lobes:[7,9],squash:.60,waist:.82,cards:[110,170,230],card:.100,cross:5},
};

const TAU=Math.PI*2, ATLAS=1024, CELL=256, COLUMNS=4, ROWS=4, INSET=10, BARK=0x725540;
const FINE_ROW=2, NEAR_RANGE=22;
// Cells are [column, coarse row]; the shader adds FINE_ROW for cards inside NEAR_RANGE.
const SQUARE_CELL:Record<Species,readonly [number,number]>={oak:[0,0],elm:[1,0],maple:[2,0],ornamental:[3,0]};
const AUTUMN_CELL:Partial<Record<Species,readonly [number,number]>>={oak:[0,1],elm:[1,1],maple:[2,1]};
const HEDGE_CELL:readonly [number,number]=[3,1];
const UP=new T.Vector3(0,1,0), SIDE=new T.Vector3(1,0,0);
const clamp01=(n:number)=>n<0?0:n>1?1:n;
const smooth=(n:number)=>{const t=clamp01(n);return t*t*(3-2*t)};

function seeded(seed:number){
  let t=seed>>>0;
  return ()=>{
    t+=0x6d2b79f5;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}

const INKS=[
  ['#3c5626','#688746','#a3b973'],
  ['#35521f','#5d7f3d','#94ad60'],
  ['#745324','#a37b39','#d6ae64'],
  ['#72432a','#a66038','#d69964'],
] as const;

function leafPath(c:CanvasRenderingContext2D,length:number,width:number){
  c.beginPath();
  c.moveTo(0,length*.5);
  c.bezierCurveTo(-width*.64,length*.27,-width*.6,-length*.22,0,-length*.5);
  c.bezierCurveTo(width*.6,-length*.22,width*.64,length*.27,0,length*.5);
  c.closePath();
}

const ATLAS_INKS=[0,1,0,1,2,2,3,1,0,1,0,1,2,2,3,1] as const;
const ATLAS_DENSITY=[[12,16],[16,22],[10,14],[14,18],[12,16],[16,22],[10,14],[26,34],
  [30,40],[40,54],[24,32],[30,40],[30,40],[40,54],[24,32],[52,70]] as const;

function leafSheet(){
  const paint=document.createElement('canvas');
  paint.width=ATLAS;paint.height=ATLAS;
  const c=paint.getContext('2d');
  if(!c)throw new Error('Ozark foliage requires a 2D canvas context');
  for(let index=0;index<16;index++){
    const cell=leafCell(index),rng=seeded(0x4a17c3+index*7919);
    const inks=INKS[ATLAS_INKS[index]],[low,high]=ATLAS_DENSITY[index];
    const ox=cell[0]*CELL,oy=cell[1]*CELL;
    for(let twig=0;twig<4;twig++){
      const heading=(twig/4)*TAU+(rng()-.5)*.9-Math.PI/2;
      const reach=CELL*(.30+rng()*.17),cx=ox+CELL/2,cy=oy+CELL/2;
      c.strokeStyle='rgba(92,80,52,.92)';
      c.lineWidth=Math.max(1,CELL*.011);
      c.beginPath();
      c.moveTo(cx,cy+CELL*.04);
      c.lineTo(cx+Math.cos(heading)*reach,cy+Math.sin(heading)*reach);
      c.stroke();
      const leaves=low+Math.round(rng()*(high-low));
      for(let i=0;i<leaves;i++){
        const along=.18+rng()*.86,length=CELL*(.35+rng()*.3);
        const px=cx+Math.cos(heading)*reach*along-(rng()-.5)*CELL*.11;
        const py=cy+Math.sin(heading)*reach*along-(rng()-.5)*CELL*.11;
        c.save();
        c.translate(px,py);
        c.rotate(heading+Math.PI*.5+(rng()-.5)*2.2);
        const shade=c.createLinearGradient(0,length*.5,0,-length*.5);
        shade.addColorStop(0,inks[0]);
        shade.addColorStop(.45,inks[1]);
        shade.addColorStop(1,inks[2]);
        c.fillStyle=shade;
        leafPath(c,length,length*(.34+rng()*.22));
        c.fill();
        c.restore();
      }
    }
  }
  const map=new T.CanvasTexture(paint);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return photographicTile(foliageTiles.canopy,map);
}

function leafCell(index:number):readonly [number,number]{
  return [index%COLUMNS,Math.floor(index/COLUMNS)] as const;
}

const SHEET_MID=new T.Color(0x495738);
const TONE=new Map<number,readonly [number,number,number]>();
function tone(hex:number):readonly [number,number,number]{
  let t=TONE.get(hex);
  if(!t){
    const c=new T.Color(hex);
    t=[Math.min(1.5,Math.max(.6,c.r/SHEET_MID.r)),Math.min(1.5,Math.max(.6,c.g/SHEET_MID.g)),Math.min(1.5,Math.max(.6,c.b/SHEET_MID.b))] as const;
    TONE.set(hex,t);
  }
  return t;
}

type Lobe={x:number;y:number;z:number;r:number};

function buildLobes(form:Form,reach:number,half:number,rng:()=>number):Lobe[]{
  const lobes:Lobe[]=[];
  const count=form.lobes[0]+Math.round(rng()*(form.lobes[1]-form.lobes[0]));
  const at=(nx:number,ny:number,nz:number,nr:number)=>{
    const t=clamp01((ny+1)*.5);
    const width=form.waist+(1-form.waist)*smooth(t/.55)*(1-.34*smooth((t-.72)/.28));
    lobes.push({x:nx*width*reach,y:ny*half,z:nz*width*reach,r:nr*reach});
  };
  at(0,(rng()-.5)*.18,0,.5);
  const bias=form.waist<.6?.12:-.1;
  for(let i=0;i<count;i++){
    const a=(i/count)*TAU+(rng()-.5)*.55;
    const out=.42+rng()*.38;
    at(Math.cos(a)*out,bias+(rng()-.5)*.9,Math.sin(a)*out,.25+rng()*.17);
  }
  const caps=2+((rng()*2)|0);
  for(let i=0;i<caps;i++){
    const a=rng()*TAU,out=rng()*.42;
    at(Math.cos(a)*out,.62+rng()*.3,Math.sin(a)*out,.21+rng()*.13);
  }
  const skirts=form.squash>.8?2:0;
  for(let i=0;i<skirts;i++){
    const a=rng()*TAU,out=.4+rng()*.3;
    at(Math.cos(a)*out,-.62-rng()*.25,Math.sin(a)*out,.26+rng()*.12);
  }
  return lobes;
}

const dir=new T.Vector3(),face=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),cardNormal=new T.Vector3();
const corner=[0,1,2,3].map(()=>new T.Vector3());

type TreePart={indices:number[];first:number;vertices:number};
const treeOrder=OZARK_CANOPY_ANCHORS.map((tree,i)=>({i,angle:Math.atan2(tree.z,tree.x)}))
  .sort((a,b)=>a.angle-b.angle).map(({i})=>i);

function spatialTreeGeometry(geometry:T.BufferGeometry,parts:TreePart[],padding:number,extra?:TreePart){
  const trees=treeOrder.map(i=>parts[i]);
  if(extra)trees.push(extra);
  const repeat=Math.floor(trees.length/2);
  const starts=[0],indices:number[]=[];
  for(const tree of [...trees,...trees.slice(0,repeat)]){
    for(const index of tree.indices)indices.push(index);
    starts.push(indices.length);
  }
  geometry.setIndex(indices);
  geometry.setDrawRange(0,starts[trees.length]);
  geometry.computeBoundingSphere();
  if(geometry.boundingSphere)geometry.boundingSphere.radius+=padding;

  const point=new T.Vector3(),position=geometry.getAttribute('position');
  const bounds=trees.map(({first,vertices})=>{
    const box=new T.Box3();
    for(let i=first;i<first+vertices;i++)box.expandByPoint(point.fromBufferAttribute(position,i));
    return box.expandByScalar(padding);
  });
  return {geometry,starts,bounds};
}

function installTreeRanges(mesh:T.Mesh,{geometry,starts,bounds}:ReturnType<typeof spatialTreeGeometry>){
  const projection=new T.Matrix4(),frustum=new T.Frustum(),treeCount=bounds.length;
  const repeat=starts.length-1-treeCount;
  const selectSpan=(camera:T.Camera)=>{
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(projection);
    let first=-1,last=-1,wrapStart=0,wrapCount=Infinity;
    for(let i=0;i<treeCount;i++){
      if(!frustum.intersectsBox(bounds[i]))continue;
      if(first<0)first=i;
      if(last>=0&&last<repeat){
        // This gap can be skipped by drawing through the resident copy at the seam.
        const span=starts[treeCount+last+1]-starts[i];
        if(span<wrapCount){wrapStart=starts[i];wrapCount=span;}
      }
      last=i;
    }
    const start=first<0?0:starts[first];
    const count=first<0?0:starts[last+1]-start;
    if(wrapCount<count)geometry.setDrawRange(wrapStart,wrapCount);
    else geometry.setDrawRange(start,count);
  };
  mesh.onBeforeRender=(_renderer,_scene,camera)=>selectSpan(camera);
  mesh.onBeforeShadow=(_renderer,_object,_camera,shadowCamera)=>selectSpan(shadowCamera);
}

const quadU=[1,-1,-1,1],quadV=[1,1,-1,-1];

type CardBuffers={position:number[];normal:number[];uv:number[];color:number[];wind:number[];cell:number[];centre:number[]};

/** Smaller cards, more of them per cluster: no card dominates an arm's-length view. */
function canopyGeometries(){
  const buffers:CardBuffers={position:[],normal:[],uv:[],color:[],wind:[],cell:[],centre:[]};
  const {position,normal,uv,color,wind,cell,centre}=buffers;
  const trees:TreePart[][]=[];

  OZARK_CANOPY_ANCHORS.forEach((tree,index)=>{
    const first=position.length/3;
    const parts:TreePart[]=[0,1,2].map(()=>({indices:[],first,vertices:0}));
    trees.push(parts);
    const form=FORM[tree.species],rng=seeded(tree.seed+index*7919);
    const reach=tree.spread*.5,foot=tree.base,tip=tree.top;
    const centerY=(foot+tip)*.5,half=(tip-foot)*.5;
    const lobes=buildLobes(form,reach,half,rng);
    for(const lobe of lobes){lobe.x+=tree.x;lobe.z+=tree.z;lobe.y+=centerY}
    const t=tone(tree.tint),jitter=1+(rng()-.5)*.06,sway=.9+rng()*.5;
    const heightK=Math.min(1.5,Math.max(.4,(tree.top-tree.base)/7.8));
    const autumn=rng()<(tree.species==='maple'?.82:.09);
    const cell0=autumn?AUTUMN_CELL[tree.species]??SQUARE_CELL[tree.species]:SQUARE_CELL[tree.species];
    const clusters=Math.floor(form.cards[2]/form.cross);
    const tierQuads=[0,0,0];
    let total=0;
    for(const lobe of lobes)total+=lobe.r*lobe.r;

    for(let i=0;i<clusters;i++){
      let pick=rng()*total,lobe=lobes[0];
      for(const candidate of lobes){
        pick-=candidate.r*candidate.r;
        if(pick<=0){lobe=candidate;break}
      }
      const tilt=rng()*2-1,spin=rng()*TAU,ring=Math.sqrt(1-tilt*tilt);
      dir.set(Math.cos(spin)*ring,tilt,Math.sin(spin)*ring);
      const inner=rng()<.18,shell=inner?.38+rng()*.42:.98+rng()*.26;
      const drop=lobe.r*form.squash*.9;
      let px=lobe.x+dir.x*lobe.r*shell;
      let py=lobe.y+dir.y*drop*shell;
      let pz=lobe.z+dir.z*lobe.r*shell;

      face.set(dir.x,dir.y*.85,dir.z).lerp(UP,.1+rng()*.16).normalize();
      u.crossVectors(Math.abs(face.y)>.9?SIDE:UP,face).normalize();
      v.crossVectors(face,u);
      const detail=rng()<.38;
      const size=tree.spread*form.card*(detail?.50+rng()*.2:.72+rng()*.46)*(inner?.82:1);
      const halfCard=size*.5;
      const skirt=foot+halfCard*1.05,rim=tip-halfCard*.30;
      py=py<skirt?skirt+(py-skirt)*.15:py>rim?rim+(py-rim)*.3:py;
      const offX=px-tree.x,offZ=pz-tree.z,offD=Math.hypot(offX,offZ),limit=reach-halfCard*.55;
      if(offD>limit){const k=limit/offD;px=tree.x+offX*k;pz=tree.z+offZ*k}

      const baseRoll=rng()*TAU;
      const radial=clamp01(Math.hypot(px-tree.x,pz-tree.z)/reach);
      const heightAt=clamp01((py-foot)/(tip-foot));
      const exposure=clamp01(.34*radial+.7*heightAt+.24*(shell-.4));
      const depth=(inner?.54:.60)+.40*Math.pow(exposure,1.15);
      const phase=rng(),flutter=rng();
      const flex=(.4+.8*radial*(.55+.45*heightAt))*sway*heightK*(inner?.55:1);
      const scatter=halfCard*1.45;

      for(let c=0;c<form.cross;c++){
        const quad=i*form.cross+c;
        // Cards fan unevenly about the cluster normal so no viewing heading sees only edges.
        const roll=baseRoll+(c*rng()*.9+c)*Math.PI/form.cross+(rng()-.5)*.85,halfFace=(rng()-.5)*.34;
        const cr=Math.cos(roll),sr=Math.sin(roll);
        const ux=u.x*cr+v.x*sr,uy=u.y*cr+v.y*sr,uz=u.z*cr+v.z*sr;
        const vx=v.x*cr-u.x*sr,vy=v.y*cr-u.y*sr,vz=v.z*cr-u.z*sr;
        const cardCentreX=px+(rng()-.5)*scatter+face.x*face.y*halfFace;
        const cardCentreY=py+(rng()-.5)*scatter*.8;
        const cardCentreZ=pz+(rng()-.5)*scatter+face.z*face.y*halfFace;
        const cardHalf=halfCard*(.78+rng()*.3);
        const slip=.06+rng()*.3;
        const tintJitter=.94+rng()*.12;
        const windowScale=.90+rng()*.10;
        const windowU=rng()*(1-windowScale),windowV=rng()*(1-windowScale);
        const flipU=rng()<.5,flipV=rng()<.5;
        const cardDepth=depth*tintJitter*(.9+.12*rng());
        // Light the card as part of a rounded crown, not by its own random facing,
        // so a canopy reads as one lit mass with a shaded underside.
        cardNormal.set(cardCentreX-tree.x,cardCentreY-centerY+.35*reach,cardCentreZ-tree.z).normalize()
          .multiplyScalar(.65).addScaledVector(face,.35).normalize();
        const first=position.length/3;
        for(let o=0;o<4;o++){
          const cu=quadU[o]*cardHalf,cv=quadV[o]*cardHalf*1.18;
          position.push(
            cardCentreX+ux*cu+vx*cv+face.x*slip,
            cardCentreY+uy*cu+vy*cv+face.y*slip,
            cardCentreZ+uz*cu+vz*cv+face.z*slip,
          );
          normal.push(cardNormal.x,cardNormal.y,cardNormal.z);
          const localU=(flipU?1:0)+(flipU?-1:1)*(quadU[o]+1)/2;
          const localV=(flipV?1:0)+(flipV?-1:1)*(quadV[o]+1)/2;
          uv.push(windowU+windowScale*localU,windowV+windowScale*localV);
          cell.push(cell0[0],cell0[1]);
          centre.push(cardCentreX,cardCentreZ);
          const k=cardDepth*(.86+.3*Math.max(0,face.y))*jitter*1.10;
          color.push(t[0]*k,t[1]*k,t[2]*k);
          const tip=.78+.28*quadV[o];
          wind.push(phase,flex*tip*(c===0?1:.9),flutter+(o&1)*.02);
        }
        for(let tier=0;tier<3;tier++){
          if(quad<form.cards[tier]){
            parts[tier].indices.push(first,first+1,first+2,first,first+2,first+3);
            tierQuads[tier]++;
          }
        }
      }
    }
    parts.forEach((part,tier)=>{part.vertices=tierQuads[tier]*4});
  });

  const hedges=hedgeCards(buffers);
  const attributes={
    position:new T.Float32BufferAttribute(position,3),
    normal:new T.Float32BufferAttribute(normal,3),
    uv:new T.Float32BufferAttribute(uv,2),
    color:new T.Float32BufferAttribute(color,3),
    aWind:new T.Float32BufferAttribute(wind,3),
    aCell:new T.Float32BufferAttribute(cell,2),
    aCentre:new T.Float32BufferAttribute(centre,2),
  };
  return [0,1,2].map(tier=>{
    const geometry=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(attributes))geometry.setAttribute(name,attribute);
    geometry.name=`ozark-canopy-${tier}`;
    // Include the maximum vertex displacement from the wind program and the shrubs.
    return spatialTreeGeometry(geometry,trees.map(parts=>parts[tier]),.36,hedges[tier]);
  });
}

/** The square's planted beds carry cutout shrub cards instead of solid crowns. */
const SQUARE_BEDS:readonly [number,number,number,number][]=[
  [41.75,-19,1.5,6.2],[41.75,-3.5,1.5,6.2],[41.75,12,1.5,6.2],
  [50.7,-19.5,1.2,6.2],[50.7,-4,1.2,6.2],[50.5,14,1.2,6.2],
  [-16,-14.8,6.8,2.6],[16,-14.8,6.8,2.6],[-16,15.1,6.8,2.6],[16,15.1,6.8,2.6],
  [-12.3,21.2,6.6,1.9],[12.3,21.2,6.6,1.9],
];

function hedgeCards({position,normal,uv,color,wind,cell,centre}:CardBuffers){
  const parts:TreePart[]=[0,1,2].map(()=>({indices:[],first:position.length/3,vertices:0}));
  const quadQuads=[0,0,0];
  const plant=(x:number,z:number,size:number,seed:number)=>{
    const rng=seeded(seed),yaw=rng()*TAU,height=size*(.78+rng()*.16),base=.17;
    const tint=new T.Color([0x4c6b34,0x54703a,0x5d7a41][(seed>>>3)%3]).multiplyScalar(.86+rng()*.24);
    const phase=rng();
    for(let c=0;c<5;c++){
      const roll=yaw+c*Math.PI/5+(rng()-.5)*.2,lean=(rng()-.5)*.22;
      const ax=Math.cos(roll),az=Math.sin(roll);
      const nx=-az,ny=lean,nz=ax,length=Math.hypot(nx,ny,nz);
      const fnx=nx/length,fny=ny/length,fnz=nz/length;
      const half=size*(c===0?.34:.26+rng()*.07),tall=height*(c===0?1:.78+rng()*.14);
      const cx=x+rng()*.12,cz=z+rng()*.12,cy=base+tall*.5;
      const windowScale=.92+rng()*.08,windowU=rng()*(1-windowScale),windowV=rng()*(1-windowScale);
      const shade=.94+rng()*.12;
      const first=position.length/3;
      for(let o=0;o<4;o++){
        const du=quadU[o]*half,dv=quadV[o]*tall*.5;
        position.push(cx+ax*du,cy+dv,cz+az*du);
        normal.push(fnx,fny,fnz);
        uv.push(windowU+windowScale*(quadU[o]+1)/2,windowV+windowScale*(quadV[o]+1)/2);
        cell.push(HEDGE_CELL[0],HEDGE_CELL[1]);
        centre.push(cx,cz);
        const k=shade*(.92+.16*(quadV[o]+1)*.5);
        color.push(tint.r*k,tint.g*k,tint.b*k);
        wind.push(phase,.16*size*(.6+.5*quadV[o]),(quadU[o]+1)*.5);
      }
      for(let tier=0;tier<3;tier++){
        parts[tier].indices.push(first,first+1,first+2,first,first+2,first+3);
        quadQuads[tier]++;
      }
    }
  };
  let seed=0x2b17;
  for(const [x,z,w,d] of SQUARE_BEDS){
    const points:[number,number,number][]=w>3?[[x-w/2+.40,z,1.35],[x+w/2-.40,z,1.35]]:[[x,z-d/2+.40,1.15],[x,z+d/2-.40,1.15]];
    for(const [px,pz,size] of points)plant(px,pz,size*.72,seed+=0x2691);
    if(w===6.8)for(const sx of [-1,1])for(const sz of [-1,1])plant(x+sx*8.7,z+sz*7.5,1.55,seed+=0x2f4b);
  }
  parts.forEach((part,tier)=>{part.vertices=quadQuads[tier]*4});
  return parts;
}

const BARK_LINEAR=new T.Color(BARK);

function barkGeometry(software=false){
  const position:number[]=[],normal:number[]=[],color:number[]=[],indices:number[]=[],uv:number[]=[];
  const trees:TreePart[]=[];
  const rings=software?2:3,sides=software?4:5;
  const axis=new T.Vector3(),mid=new T.Vector3(),pu=new T.Vector3(),pv=new T.Vector3(),ringPos:number[]=[];

  const limb=(a:T.Vector3,b:T.Vector3,control:T.Vector3,r0:number,r1:number,shade:number)=>{
    axis.subVectors(b,a);
    const controlNormal=Math.abs(axis.x)>Math.abs(axis.z)?new T.Vector3(0,0,1):new T.Vector3(1,0,0);
    pu.crossVectors(axis,controlNormal).normalize();
    pv.crossVectors(axis,pu).normalize();
    for(let i=0;i<rings;i++){
      const s=i/(rings-1),is=1-s;
      mid.set(
        is*is*a.x+2*is*s*control.x+s*s*b.x,
        is*is*a.y+2*is*s*control.y+s*s*b.y,
        is*is*a.z+2*is*s*control.z+s*s*b.z,
      );
      const radius=r0+(r1-r0)*s;
      ringPos.length=0;
      for(let j=0;j<sides;j++){
        const ang=j*TAU/sides,c=Math.cos(ang),sn=Math.sin(ang);
        ringPos.push(mid.x+(pu.x*c+pv.x*sn)*radius,mid.y+(pu.y*c+pv.y*sn)*radius,mid.z+(pu.z*c+pv.z*sn)*radius);
      }
      for(let j=0;j<sides;j++){
        indices.push(position.length/3);
        position.push(ringPos[j*3],ringPos[j*3+1],ringPos[j*3+2]);
        const ang=j*TAU/sides;
        normal.push((pu.x*Math.cos(ang)+pv.x*Math.sin(ang)),(pu.y*Math.cos(ang)+pv.y*Math.sin(ang)),(pu.z*Math.cos(ang)+pv.z*Math.sin(ang)));
        // The bark tile wraps once around the limb and repeats along its length.
        uv.push(j/sides*1.4,s);
        color.push(BARK_LINEAR.r*shade,BARK_LINEAR.g*shade,BARK_LINEAR.b*shade);
      }
    }
    const ringStart=(position.length/3)-(rings*sides);
    for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
      const a0=ringStart+i*sides+j,a1=ringStart+i*sides+(j+1)%sides,a2=a1+sides,a3=a0+sides;
      indices.push(a0,a1,a2,a0,a2,a3);
    }
  };

  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  OZARK_CANOPY_ANCHORS.forEach((tree,index)=>{
    const first=position.length/3,start=indices.length;
    const form=FORM[tree.species],rng=seeded(tree.seed+index*7919);
    const reach=tree.spread*.5,centerY=(tree.base+tree.top)*.5,half=(tree.top-tree.base)*.5;
    const lobes=buildLobes(form,reach,half,rng);
    const scale=tree.species==='ornamental'?.42:1;
    const tipY=tree.base+(tree.top-tree.base)*.62;
    a.set(tree.x,tree.limb,tree.z);
    b.set(tree.x+(rng()-.5)*.5,tipY,tree.z+(rng()-.5)*.5);
    c.set((a.x+b.x)*.5+(rng()-.5)*.3,(a.y+b.y)*.5,(a.z+b.z)*.5+(rng()-.5)*.3);
    limb(a,b,c,.16*scale,.085*scale,.93);
    const sorted=[...lobes].sort((m,n)=>n.r-m.r).slice(0,software?2:tree.species==='ornamental'?3:6);
    sorted.forEach((lobe,i)=>{
      const t=.28+.6*(i/Math.max(1,sorted.length-1));
      const is=1-t;
      a.set(
        tree.x+(b.x-tree.x)*t,
        is*is* tree.limb+2*is*t*c.y+t*t*b.y,
        tree.z+(b.z-tree.z)*t,
      );
      b.set(tree.x+lobe.x*.82,centerY+lobe.y,tree.z+lobe.z*.82);
      c.set((a.x+b.x)*.5,(a.y+b.y)*.5-.12,(a.z+b.z)*.5);
      limb(a,b,c,.075*scale,.024*scale,.88+rng()*.1);
    });
    trees.push({first,indices:indices.slice(start),vertices:position.length/3-first});
  });

  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.name='ozark-canopy-limb';
  return spatialTreeGeometry(geometry,trees,.015);
}

function installSoftwareCanopies(scene:T.Scene){
  // Opaque crowns avoid alpha-tested layers and leaf wind shaders on CPU rasterizers.
  const crowns=OZARK_CANOPY_ANCHORS.flatMap((tree,index)=>{
    const rng=seeded(tree.seed+index*7919),form=FORM[tree.species];
    const height=tree.top-tree.base;
    const lobes=buildLobes(form,tree.spread*.5,height*.5,rng);
    const color=new T.Color(tree.species==='maple'?0xa86238:tree.tint);
    return lobes.sort((a,b)=>b.r-a.r).slice(0,tree.species==='ornamental'?5:9)
      .map(lobe=>({tree,lobe,height,squash:form.squash,yaw:rng()*TAU,color:color.clone().multiplyScalar(.78+.45*rng())}));
  });
  const leaves=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial(),crowns.length);
  const stamp=new T.Object3D();
  crowns.forEach(({tree,lobe,height,squash,yaw,color},index)=>{
    stamp.position.set(tree.x+lobe.x,tree.base+height*.5+lobe.y,tree.z+lobe.z);
    stamp.rotation.y=yaw;
    stamp.scale.set(lobe.r*1.13,lobe.r*squash*1.10,lobe.r*1.13);
    stamp.updateMatrix();
    leaves.setMatrixAt(index,stamp.matrix);
    leaves.setColorAt(index,color);
  });
  leaves.name='Bentonville low-detail tree crowns';
  leaves.computeBoundingSphere();
  const branchRanges=barkGeometry(true);
  const bark=new T.Mesh(branchRanges.geometry,new T.MeshLambertMaterial({vertexColors:true}));
  installTreeRanges(bark,branchRanges);
  bark.name='Bentonville low-detail branches';
  scene.add(leaves,bark);
  return () => {};
}

export function installOzarkFoliage(scene:T.Scene,software=false):(dt:number,quality:FoliageQuality,camera?:T.Camera,outdoor?:boolean)=>void{
  if(software)return installSoftwareCanopies(scene);
  const grass=installRegionalGrass(scene);
  const atlas=leafSheet();
  // Alpha-tested cards only: no blended foliage means cheap depth and sorting.
  const material=new T.MeshStandardMaterial({
    map:atlas,
    vertexColors:true,
    alphaTest:.42,
    alphaToCoverage:true,
    side:T.DoubleSide,
    roughness:.84,
    metalness:0,
    envMapIntensity:0,
  });
  material.name='ozark-canopy-leaves';
  // The canopy is authored without sky reflection; keep it that way under the shared probe.
  addDefines(material,{SKY_REFLECT:'0.0'});

  const simpleLeaves=new T.MeshLambertMaterial({
    map:atlas,
    vertexColors:true,
    alphaTest:.42,
    side:T.DoubleSide,
  });
  simpleLeaves.name='bentonville-canopy-leaves-performance';

  const clock={uTime:{value:0},uWind:{value:1},uEye:{value:new T.Vector3()}};
  const declare=(shader:T.WebGLProgramParametersWithUniforms)=>{
    shader.uniforms.uEye=clock.uEye;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform float uTime;
uniform float uWind;
uniform vec3 uEye;
attribute vec3 aWind;
attribute vec2 aCell;
attribute vec2 aCentre;`);
  };
  const wind=(shader:T.WebGLProgramParametersWithUniforms)=>{
    shader.uniforms.uTime=clock.uTime;
    shader.uniforms.uWind=clock.uWind;
    declare(shader);
    // Cards inside the near range sample the dense spray row, distant cards the coarse one.
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
vMapUv = vec2(
  (aCell.x + uv.x) / ${COLUMNS.toFixed(1)},
  1.0 - (aCell.y + ${FINE_ROW.toFixed(1)} * (1.0 - step(${NEAR_RANGE.toFixed(1)}, distance(uEye.xz, aCentre))) + uv.y) / ${ROWS.toFixed(1)}
);`);
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
{
  float travel=position.x*0.052+position.z*0.041;
  float gust=0.60+0.40*sin(uTime*0.71+travel);
  float wave=sin(uTime*1.21+travel*1.9+position.y*0.18);
  float branch=sin(uTime*0.57+aWind.x*3.1);
  float flutter=sin(uTime*3.4+aWind.z*37.0+position.y*1.2);
  float amp=aWind.y*uWind*(0.062*gust+0.034*wave+0.015*branch+0.007*flutter);
  transformed.x+=amp*0.87;
  transformed.z+=amp*0.49;
  transformed.y+=aWind.y*uWind*(0.022*wave*gust+0.006*flutter);
}`);
  };
  material.onBeforeCompile=shader=>{
    wind(shader);
    shader.uniforms.sunDirection=sunState.direction;
    shader.uniforms.sunColor=sunState.color;
    shader.fragmentShader='uniform vec3 sunDirection, sunColor;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
{
  vec3 sunView = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
  float leafGlint = pow(max(dot(normal, normalize(geometryViewDir + sunView)), 0.0), 46.0) * smoothstep(-0.02, 0.10, sunDirection.y);
  reflectedLight.directSpecular += sunColor * sunColor * leafGlint * 2.6;
  // Sunlight through thin leaves when the crown is between the eye and the sun.
  float through = pow(max(dot(-normalize(geometryViewDir), sunView), 0.0), 5.0) * smoothstep(-0.02, 0.10, sunDirection.y);
  reflectedLight.directDiffuse += diffuseColor.rgb * sunColor * vec3(0.62, 0.80, 0.22) * through * 0.45;
}`);
  };
  simpleLeaves.onBeforeCompile=wind;

  const depthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:atlas,alphaTest:.42,side:T.DoubleSide});
  depthMaterial.onBeforeCompile=wind;

  const barkMaterial=new T.MeshLambertMaterial({map:makeRegionalBarkMap(),vertexColors:true});
  barkMaterial.name='ozark-canopy-bark';
  const branchRanges=barkGeometry();
  const bark=new T.Mesh(branchRanges.geometry,barkMaterial);
  installTreeRanges(bark,branchRanges);
  bark.name='ozark-canopy-limbs';
  bark.castShadow=true;
  bark.receiveShadow=true;
  scene.add(bark);

  const meshes=canopyGeometries().map((ranges,i)=>{
    const mesh=new T.Mesh(ranges.geometry,i===0?simpleLeaves:material);
    mesh.name=`ozark-canopy-mesh-${i}`;
    mesh.castShadow=true;
    mesh.receiveShadow=false;
    mesh.customDepthMaterial=depthMaterial;
    mesh.visible=false;
    installTreeRanges(mesh,ranges);
    scene.add(mesh);
    return mesh;
  });

  let active=-1,time=0;
  const api=(dt:number,quality:FoliageQuality,camera?:T.Camera,outdoor=true)=>{
    time=(time+(dt>0&&dt<.5?dt:0))%3600;
    clock.uTime.value=time;
    clock.uWind.value=.80+.26*Math.sin(time*.21);
    if(camera)clock.uEye.value.copy(camera.position);
    grass?.(time,camera,outdoor,quality==='performance'?0:quality==='cinematic'?104:76);
    const next=quality==='performance'?0:quality==='cinematic'?2:1;
    if(next===active)return;
    active=next;
    meshes.forEach((mesh,i)=>{mesh.visible=i===next});
  };
  api(0,'balanced');
  return api;
}
