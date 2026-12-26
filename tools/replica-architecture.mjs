import { Color, ShapeUtils, Vector2, Vector3 } from 'three';
import { fittedArchitectureKit, kitWallFloors, ordinaryArchitectureProfile, ordinarySurveyHotel } from './replica-architectural-kits.mjs';
import { emitMarketWall, isMarketBlockSite } from './replica-market-block.mjs';
import { emitPromenadeCourt, promenadeWindow } from './replica-promenade-block.mjs';
import { commercialWindow, emitCommercialCourt, emitCommercialRoof } from './replica-commercial-blocks.mjs';
import { emitSquareCorridorWall, squareCorridorStyle } from './replica-square-corridor.mjs';

const civic = new Set(['school','civic','bhs','bcc','west','discovery','exhibit','reading','gallery','market']);
const facadeGroups = new Set(['buildings','infill']);
const facadeMaterials = /^(Facade and footing|Infill walls)$/;
const roofMaterials = /^(Ortho |Roof seam sheet|Survey roof)/;
const p = (x,y,z) => new Vector3(x,y,z);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
export const architectureUvRange=192;

export function buildingRandom(seed,salt) {
  let hash = Math.imul(seed ^ (salt * 0x9e3779b1),0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 15),0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

function inRing(x,z,ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}

function ringDistance(x,z,ring) {
  let best=Infinity;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j],dx=c-a,dz=d-b;
    const length=dx*dx+dz*dz;
    if(length<.00001)continue;
    const along=clamp(((x-a)*dx+(z-b)*dz)/length,0,1);
    best=Math.min(best,(x-a-dx*along)**2+(z-b-dz*along)**2);
  }
  return Math.sqrt(best);
}

/** World-space indexing of the pinned exporter registry. Only the authored
 * envelope is rendered; registry footprints classify faces and protect doors. */
export function indexBuildingSurvey(records) {
  const side=48,cells=new Map();
  const key=(x,z)=>Math.floor(x/side)+':'+Math.floor(z/side);
  for(const record of records) {
    if(!record.rings[0]?.length)continue;
    let loX=Infinity,hiX=-Infinity,loZ=Infinity,hiZ=-Infinity;
    for(const [x,z] of record.rings[0]) {
      loX=Math.min(loX,x);hiX=Math.max(hiX,x);loZ=Math.min(loZ,z);hiZ=Math.max(hiZ,z);
    }
    const site={...record,loX,loZ,hiX,hiZ,protected:!facadeGroups.has(record.layer)||
      (civic.has(record.kind)&&!ordinarySurveyHotel(record))||
      /^(school|college|university|church|hospital|public|museum)$/.test(record.type)};
    for(let x=Math.floor((loX-4)/side);x<=Math.floor((hiX+4)/side);x++)
      for(let z=Math.floor((loZ-4)/side);z<=Math.floor((hiZ+4)/side);z++) {
        const id=x+':'+z,cell=cells.get(id);
        if(cell)cell.push(site);else cells.set(id,[site]);
      }
  }
  return (point,roof,far)=>{
    let score=Infinity,best;
    const {x,y,z}=point,tolerance=far?3.1:.76;
    for(const site of cells.get(key(x,z))??[]) {
      if(x<site.loX-tolerance||x>site.hiX+tolerance||z<site.loZ-tolerance||z>site.hiZ+tolerance||
        y<site.base-(far?5:1.5)||y>site.top+(far?7:1.6))continue;
      const inside=inRing(x,z,site.rings[0])&&!site.rings.slice(1).some(ring=>inRing(x,z,ring));
      const edge=roof&&inside?0:Math.min(...site.rings.map(ring=>ringDistance(x,z,ring)));
      if(edge>tolerance)continue;
      const cost=edge+.003*Math.abs(y-(roof?site.top:(site.base+site.top)/2))+site.area*.000002;
      if(cost<score){score=cost;best=site;}
    }
    return best;
  };
}

const palette = {
  brick:[0x94543d,0xa46149,0x814936,0x9b5546,0x72503f,0xa16e52,0xab7855],
  stone:[0xa2957e,0xb5aa91,0x9c927f,0xb6a48b,0xa89c8d,0x827e73,0xc1b49d],
  siding:[0x8e9484,0xa6a69a,0xc2bba6,0x7c8a82,0xa2a692,0xa3a8a3,0x8d9081,0x8f877e,0xa39887,0x6f817d],
  steel:[0x91a39f,0x989784,0x778785,0xa4a395,0x8d9496,0x777f73,0xa79c88,0x8498a0],
  wood:[0x736052,0x645145,0x7e6b58,0x686052],
  trim:[0xaaa698,0x9b988a,0xb8ad98,0x9c9b8e,0xb2ad9d],
  dark:[0x495552,0x454945,0x475253,0x594b41,0x434946],
  shingle:[0x454a49,0x655a51,0x6a6864,0x5d5d53,0x6d5a4d,0x586269],
  standing:[0x465966,0x687579,0x687771,0x796b58,0x536364,0x6d7474],
  membrane:[0x9a998e,0x767c79,0xa49d8c,0x656865,0x9d9d95,0x858c88,0x80746b,0xa2a496,0x656f72],
};
const pick=(list,choice)=>list[Math.floor(clamp(choice,0,.999999)*list.length)];

function planFor(site,cell,source,far) {
  const seed=site?.id ?? (Math.imul(Math.round(cell.x/4),1836311903)^Math.round(cell.z/4));
  const use=site?.kind ?? '',type=site?.type ?? '';
  const height=site?site.eave-site.base:0, area=site?.area??0;
  const choice=buildingRandom(seed,1),finish=buildingRandom(seed,2);
  let form='service',body='steel',roof='standing',bay=4.35,width=.48,glass=.45;
  if(use==='home'||/house|detached|residential/.test(type)||(height>0&&height<7.2&&area<250&&use==='generic')) {
    form=choice<.48?'craftsman':choice<.80?'ranch':'colonial';
    body=form==='ranch'||(form==='colonial'&&finish<.4)?'brick':'siding';
    roof=finish>.89?'standing':'shingle';
    bay=form==='ranch'?2.98:3.08;width=form==='craftsman'?.46:.50;glass=.5;
  }else if(use==='shop'||use==='cafe'||/retail|commercial|restaurant/.test(type)) {
    form='store';body=choice<.64?'brick':'stone'; roof=choice<.83?'membrane':'standing';
    bay=3.42;width=.61;glass=.57;
  }else if(/workshop|garage|shed|hangar/.test(use)||/industrial|warehouse|garage|hangar/.test(type)) {
    form=choice<.53?'workshop':'service'; body=choice<.22?'brick':'steel';
    roof=choice<.33?'membrane':'standing';
  }else if(height>8.2||area>950||/apartments|office|hotel/.test(type)) {
    form=choice<.33?'offices':choice<.73?'masonry':'warehouse';
    body=form==='offices'?'steel':form==='masonry'?'brick':'stone'; roof=choice<.86?'membrane':'standing';
    bay=form==='offices'?3.4:3.15;width=form==='offices'?.79:.57;glass=form==='offices'?.62:.51;
  }else if(site) {
    form=choice<.36?'masonry':choice<.69?'service':'workshop';
    body=form==='masonry'?'brick':choice<.51?'stone':'steel';
    roof=choice<.50?'membrane':'standing';
    bay=form==='masonry'?3.2:3.8;
  }else {
    body=source.r>source.g*1.32?'brick':choice<.28?'stone':choice<.56?'siding':'steel';
    form=body==='brick'||body==='stone'?'masonry':body==='siding'?'craftsman':'service';
    roof=choice<.46?'membrane':choice<.73?'standing':'shingle';
    bay=form==='masonry'?3.2:3.72;
  }
  if(site?.roof==='flat'&&roof==='shingle')roof=finish<.57?'membrane':'standing';
  if(site?.roof==='gable'&&roof==='membrane')roof='shingle';
  const material=body==='brick'?'brick':body==='siding'||body==='steel'?'siding':'flat';
  const plan={
    seed,form,bay:bay*(.94+.12*buildingRandom(seed,6)),width,glass,body,material,roof,
    bodyColor:pick(palette[body],finish),roofColor:pick(palette[roof],buildingRandom(seed,3)),
    trim:pick(palette.trim,buildingRandom(seed,4)),frames:pick(palette.dark,buildingRandom(seed,5)),
    floor:form==='store'||form==='offices'?3.55:form==='service'||form==='workshop'?4.65:3.05,
    inset:far?.055:form==='store'||form==='masonry'?.19:.135,
  };
  const kit=fittedArchitectureKit(site);
  if(!kit)return plan;
  return {...plan,...kit,kit,material:kit.body==='brick'?'brick':kit.body==='stone'?'flat':'siding'};
}

export class ArchitectureGeometry {
  constructor(far) {
    this.far=far;this.cells=new Map();
    this.sourceFaces=0;this.glazed=0;this.protectedFaces=0;this.retainedFaces=0;
    this.families=new Map();this.sites=new Set();this.roofWells=new Set();this.kitSites=new Set();
    this.kitWallSites=new Set();this.profileSites=new Set();this.primaryFaces=new Map();
    this.roofCourts=new Map();this.downtownWallFaces=new Map();
    this.faces=0;this.maximumAdds=far?9000:31500;
    this.extraFaces=0;
    this.kitFaces=0;
    this.blockFaces=0;
    this.downtownFaces=0;
  }

  use(site,plan,sourceFaces) {
    this.sourceFaces+=sourceFaces;
    if(site?.protected)this.protectedFaces+=sourceFaces;
    if(site)this.sites.add(site.id);
    if(plan.kit)this.kitSites.add(plan.kit.id);
    this.families.set(plan.form,(this.families.get(plan.form)??0)+sourceFaces);
  }

  emit(points,style,hex,shade=1,uv,normal,colors) {
    const first=points[0],size=this.far?1536:640;
    const key=Math.floor(first.x/size)+':'+Math.floor(first.z/size);
    let cell=this.cells.get(key);
    if(!cell){cell={origin:[Math.round(first.x),Math.round(first.y),Math.round(first.z)],surfaces:new Map()};this.cells.set(key,cell);}
    let group=cell.surfaces.get(style);
    if(!group){group={position:[],normal:[],color:[],uv:[],index:[]};cell.surfaces.set(style,group);}
    const offset=group.position.length/3;
    const [ox,oy,oz]=cell.origin;
    const n=normal??points[1].clone().sub(first).cross(points[2].clone().sub(first)).normalize();
    if(n.lengthSq()<.9)return;
    const color=new Color(hex).multiplyScalar(shade);
    const texture=uv??points.map(point=>[point.x*.11,point.z*.11]);
    // UVs repeat. Removing the whole-tile part within each polygon lets the
    // archive store the coordinates at fixed precision without moving a seam.
    const [startU,startV]=texture[0];
    const span=Math.max(...texture.map(([u,v])=>Math.max(Math.abs(u-startU),Math.abs(v-startV))));
    const scale=span>architectureUvRange-2?Math.ceil(span/(architectureUvRange-2)):1;
    const u0=Math.floor(startU/scale),v0=Math.floor(startV/scale);
    points.forEach((point,i)=>{
      group.position.push(point.x-ox,point.y-oy,point.z-oz);
      group.normal.push(n.x,n.y,n.z);
      const tint=colors?.[i]??color;
      group.color.push(
        Math.round(clamp(tint.r,0,1)*255),Math.round(clamp(tint.g,0,1)*255),Math.round(clamp(tint.b,0,1)*255));
      group.uv.push(texture[i][0]/scale-u0,texture[i][1]/scale-v0);
    });
    for(let i=1;i+1<points.length;i++)group.index.push(offset,offset+i,offset+i+1);
    this.faces+=points.length-2;
  }
}

function average(points) {
  const center=p(0,0,0);
  for(const point of points)center.add(point);
  return center.multiplyScalar(1/points.length);
}

function normalOf([a,b,c]) {return b.clone().sub(a).cross(c.clone().sub(a)).normalize();}

/** A planar envelope chart with two vertical jamb edges. Irregular source
 * triangles remain individual faces, with their source shape and new finish. */
export function readWallChart(points,normal) {
  if(points.length!==4||Math.abs(normal.y)>.035)return;
  const tangent=p(normal.z,0,-normal.x),center=average(points);
  if(Math.abs(points[3].clone().sub(points[0]).dot(normal))>.045)return;
  normal.y=0;normal.normalize();tangent.normalize();
  const along=points.map(point=>({point,run:point.clone().sub(center).dot(tangent)}));
  along.sort((a,b)=>a.run-b.run);
  const l=(along[0].run+along[1].run)*.5,r=(along[2].run+along[3].run)*.5;
  if(r-l<1.85||r-l>162||along[1].run-along[0].run>.075||along[3].run-along[2].run>.075)return;
  const left=along.slice(0,2).sort((a,b)=>a.point.y-b.point.y);
  const right=along.slice(2).sort((a,b)=>a.point.y-b.point.y);
  const low=Math.max(left[0].point.y,right[0].point.y),top=Math.min(left[1].point.y,right[1].point.y);
  if(top-low<2.1)return;
  return {center,tangent,normal,l,r,low,top,left:left.map(v=>v.point),right:right.map(v=>v.point)};
}

function hatch(batch,wall,plan,site,far) {
  const {l,r,low,top,normal,tangent,center,left,right}=wall,width=r-l,height=top-low;
  const authored=plan.kit;
  if(authored?.market){
    emitMarketWall(batch,wall,plan,site);
    batch.kitWallSites.add(site.id);
    return true;
  }
  const corridor=squareCorridorStyle(authored,center,normal);
  if(corridor){
    emitSquareCorridorWall(batch,wall,plan,site,corridor);
    batch.kitWallSites.add(site.id);
    return true;
  }
  const kit=authored??(far?undefined:ordinaryArchitectureProfile(site,plan.form));
  const downtown=authored?.relief;
  const downtownKey=downtown?authored.id:0;
  const downtownUsed=batch.downtownWallFaces.get(downtownKey)??0;
  const surveyedHotel=authored?.style==='hotel';
  const surveyedDeck=authored?.style==='deck';
  // New district fits have their own allowance. Their processing order must
  // not claim the previously fitted Crystal Bridges or residential walls.
  // The keyed hotel is a taller single envelope with over thirty verified
  // wall charts. It needs its own allowance to finish the final elevation.
  const downtownLimit=surveyedHotel?(far?2700:8500):surveyedDeck?(far?1650:2500):(far?1030:1400);
  const budgetExceeded=downtown?downtownUsed>downtownLimit:
    authored?.authoredBlock?batch.blockFaces>(far?5600:9500):
      authored?batch.kitFaces>8200:batch.extraFaces>batch.maximumAdds;
  if(width<(authored?1.85:2.18)||site?.protected||budgetExceeded)return false;
  if(!far&&authored?.primaryFaces) {
    // These two neighboring blocks share one budget. Reserve each documented
    // public elevation separately so a large back wall cannot starve its neighbor.
    const faces=batch.primaryFaces.get(authored.id)??0;
    if((normal.x>-.34&&normal.z>-.34)||center.z<(authored.primaryMinZ??-Infinity)||
      faces>=authored.primaryFaces)return false;
  }
  if(kit&&!authored)batch.profileSites.add(site.id);
  const beforeKit=batch.faces;
  const position=(x,y,d=0)=>p(center.x+tangent.x*x+normal.x*d,y,center.z+tangent.z*x+normal.z*d);
  const wallUV=(x,y,material)=>material==='brick'?[x/1.936,y/.624]:material==='siding'?[x/3.84,y/1.248]:[x*.8,y*.8];
  const flat=(a,b,y0,y1,d,style,color,shade=1)=>{
    if(b-a<.024||y1-y0<.044)return;
    const corners=[[a,y0],[b,y0],[b,y1],[a,y1]];
    batch.emit(corners.map(([x,y])=>position(x,y,d)),style,color,shade,
      corners.map(([x,y])=>wallUV(x,y,style)),normal);
  };
  const surface=(a,b,c,d,color,shade=1)=>batch.emit([a,b,c,d],'flat',color,shade);
  // Preserve the complete outer shell, including the original slanted bases
  // and caps on surveyed terrain. Insets always move toward the solid hull.
  const topStrip=[position(l,top),position(r,top),right[1],left[1]];
  const bottomStrip=[left[0],right[0],position(r,low),position(l,low)];
  for(const quad of [topStrip,bottomStrip]) {
    if(Math.abs(quad[0].y-quad[3].y)+Math.abs(quad[1].y-quad[2].y)<.009)continue;
    if(Math.abs(quad[0].y-quad[3].y)<.009||Math.abs(quad[1].y-quad[2].y)<.009) {
      const face=quad.filter((v,i)=>i!==3||v.distanceTo(quad[0])>.009)
        .filter((v,i)=>i!==2||v.distanceTo(quad[1])>.009);
      if(face.length===3)batch.emit(face,plan.material,plan.bodyColor,.98,
        face.map(v=>wallUV(v.clone().sub(center).dot(tangent),v.y,plan.material)),normal);
    }else batch.emit(quad,plan.material,plan.bodyColor,.98,
      quad.map(v=>wallUV(v.clone().sub(center).dot(tangent),v.y,plan.material)),normal);
  }
  const floors=clamp(Math.round(height/plan.floor),1,far?4:8);
  const storey=kit?plan.floor:height/floors;
  const capSize=kit?Math.min(kit.coping,height*.095):0;
  const cladTop=top-capSize;
  if(capSize>.06) {
    const seam=Math.min(downtown?.135:.077,capSize*.25);
    flat(l,r,cladTop,cladTop+seam,-.027,'flat',plan.frames,.78);
    if(downtown&&!far&&capSize>.23) {
      const middle=cladTop+capSize*.78;
      flat(l,r,cladTop+seam,middle,-.048,'flat',plan.trim,.86);
      flat(l,r,middle,top,0,'flat',plan.trim,1.0);
      surface(position(l,middle,-.048),position(r,middle,-.048),
        position(r,middle),position(l,middle),plan.frames,.86);
    }else flat(l,r,cladTop+seam,top,0,'flat',plan.trim,.90);
    surface(position(l,cladTop+seam,-.027),position(r,cladTop+seam,-.027),
      position(r,cladTop+seam),position(l,cladTop+seam),plan.trim,.61);
  }
  const spans=kit?kitWallFloors(low,cladTop,site.base,storey,authored?.groundHeight):
    Array.from({length:floors},(_,level)=>{
      const y=low+storey*level;
      return {level,y,cap:y+storey};
    });
  const count=clamp(Math.round(width/plan.bay/(far?1.32:1)),1,far?12:22),cell=width/count;
  const [ex,ey,ez]=site?.door??[0,-1e4,0], [nx,nz]=site?.normal??[0,0];
  const doorRun=(ex-center.x)*tangent.x+(ez-center.z)*tangent.z;
  const doorOnWall=ey>=low-1.4&&ey<=low+2.1&&nx*normal.x+nz*normal.z>.70&&
    Math.abs((ex-center.x)*normal.x+(ez-center.z)*normal.z)<1.4;
  const doorPad=Math.max(.72,(site?.width??1.3)/2)+.28;
  const recess=plan.inset;
  const mainRun=Math.abs(normal.x)>.5;
  for(const {level:floor,y:datum,cap:rawCap} of spans)for(let bay=0;bay<count;bay++) {
    const a=l+cell*bay,b=a+cell,y=kit?Math.max(low,datum):datum,cap=kit?Math.min(cladTop,rawCap):rawCap;
    const station=Math.round((mainRun?center.z+tangent.z*(a+b)*.5:center.x+tangent.x*(a+b)*.5)/plan.bay);
    const tone=downtown?buildingRandom(plan.seed+station,19*floor):buildingRandom(plan.seed+29*bay,Math.floor(a*7)+19*floor);
    const story=rawCap-datum;
    const storefront=floor===0&&(plan.form==='store'||kit?.style==='display'||kit?.style==='hotel');
    const loading=!authored&&floor===0&&(plan.form==='workshop'||plan.form==='service')&&tone<.25&&cell>3;
    const family=plan.form==='offices'||kit?.style==='ribbon',vintage=plan.form==='masonry'||plan.form==='colonial'||kit?.style==='sash';
    const stoneBase=surveyedHotel&&floor<=0;
    const baseBody=floor===0&&kit?.baseBody;
    const style=stoneBase||baseBody==='stone'?'flat':baseBody==='brick'?'brick':plan.material;
    const color=stoneBase?plan.trim:baseBody?kit.baseBodyColor:plan.bodyColor;
    const articulated=authored?.authoredBlock&&count>=3;
    const fixedBay=authored?.promenade?promenadeWindow(authored.promenade,station,floor):
      authored?.commercialBays?commercialWindow(authored.commercialBays,station,floor):undefined;
    const enclosure=fixedBay??(downtown?downtownBay(downtown,station,floor):
      articulated?blockBay(authored.style,bay,count,floor,tone):{width:1,offset:0});
    const paneWidth=Math.min(cell-.28,cell*(storefront?.79:loading?.71:plan.width)*(.91+.16*tone)*enclosure.width);
    const room=Math.max(0,(cell-paneWidth-.28)*.5);
    const paneCenter=(a+b)*.5+room*enclosure.offset, q0=paneCenter-paneWidth*.5,q1=paneCenter+paneWidth*.5;
    const sillLine=fixedBay?.sill??(storefront?.105:loading?.015:family?(kit ? .19 : .146):kit?.style==='clerestory'?.48:!kit&&plan.form==='warehouse'?.45:.242);
    const base=datum+story*sillLine;
    const sill=Math.max(y,base);
    const head=Math.min(cap-.23,base+story*(fixedBay?.height??(storefront?.70:loading?.71:plan.glass)));
    const doorFloor=doorOnWall&&y<ey+2.68&&cap>ey-.13&&a<doorRun+doorPad&&b>doorRun-doorPad;
    const cutDepthLimit=surveyedHotel?8400:surveyedDeck?1950:970;
    const thin=far||(!authored&&batch.extraFaces>batch.maximumAdds*.82)||
      (downtown&&downtownUsed+batch.faces-beforeKit>cutDepthLimit);
    if(kit?.style==='deck') {
      deckBay({a,b,y,cap,datum,doorFloor,kit,thin,tone,flat,surface,position});
      continue;
    }
    const addMullion=!thin&&!loading&&(storefront||paneWidth>1.47||vintage);
    const before=batch.faces;
    if(doorFloor||head-sill<(kit?.50:.55)||paneWidth<(kit?.70:.72)||(!kit&&plan.form==='service'&&!loading&&tone>.53)){
      if(articulated&&!doorFloor&&cell>1.45&&cap-y>.4&&!(far&&kit.compactFarWall)) {
        const groove=y+Math.min(.40,(cap-y)*.20);
        flat(a,b,y,groove,0,style,color,.93+tone*.11);
        flat(a,b,groove,groove+.08,0,'flat',plan.trim,.74);
        flat(a,b,groove+.08,cap,0,style,color,.93+tone*.11);
      }else flat(a,b,y,cap,0,style,color,.93+tone*.11);
      continue;
    }
    const glassTone=kit?.glassTone??(storefront?0x4d686d:family?0x67808b:tone>.56?0x657878:0x506465);
    if(far&&kit?.compactFarWall) {
      // Keep the measured shell and separate panes in the aerial silhouette.
      // At this distance a sill, jamb returns and individual sash bars collapse
      // to the same pixels, so the aperture only needs four wall rectangles.
      flat(a,b,y,sill,0,style,color,.91+tone*.09);
      flat(a,b,head,cap,0,style,color,1.02);
      flat(a,q0,sill,head,0,style,color,.95+tone*.08);
      flat(q1,b,sill,head,0,style,color,.95+tone*.08);
      const bottom=new Color(glassTone).multiplyScalar(.66);
      const top=new Color(glassTone).multiplyScalar(.97+tone*.26);
      batch.emit([position(q0,sill),position(q1,sill),position(q1,head),position(q0,head)],
        'far-glass',glassTone,1,undefined,normal,[bottom,bottom,top,top]);
      batch.glazed++;
      continue;
    }
    const baseBand=floor===0&&(kit?sill-y>.31:!thin&&sill-y>.46);
    const bottom=baseBand?y+Math.min(kit?.plinth??.34,(sill-y)*(kit?.68:.59)):y;
    if(baseBand)flat(a,b,y,bottom,0,'flat',stoneBase?plan.bodyColor:plan.frames,kit?1.06:1.22);
    const sillDepth=downtown&&!thin&&!loading?Math.min(.12,(sill-bottom)*.32):0;
    const sillEnd=downtown==='iron'?.15:.10;
    if(sillDepth>.045) {
      const apron=sill-sillDepth;
      const leftSill=Math.max(a,q0-sillEnd),rightSill=Math.min(b,q1+sillEnd);
      flat(a,b,bottom,apron,0,style,color,.94+tone*.12);
      flat(a,leftSill,apron,sill,0,style,color,.95+tone*.10);
      flat(rightSill,b,apron,sill,0,style,color,.95+tone*.10);
      flat(leftSill,rightSill,apron,sill-.043,-.04,'flat',plan.frames,.94);
      flat(leftSill,rightSill,sill-.043,sill,0,'flat',plan.trim,1.04);
      surface(position(leftSill,sill-.043,-.04),position(rightSill,sill-.043,-.04),
        position(rightSill,sill-.043),position(leftSill,sill-.043),plan.trim,.83);
    }else flat(a,b,bottom,sill,0,style,color,.93+tone*.12);
    // A weathered fascia or limestone lintel reads across the building block.
    const header=kit?Math.min(kit.lintel,cap-head):!thin&&(vintage||storefront)&&cap-head>.32?.16:0;
    flat(a,b,head+header,cap,0,style,color,1.01);
    if(downtown==='stack'){
      const edge=Math.min(.075,header*.36);
      flat(a,b,head,head+edge,0,'flat',plan.trim,1.03);
      flat(a,b,head+edge,head+header,0,style,color,1);
    } else if(downtown==='paired'||downtown==='stair'||downtown==='workbay'){
      // Sash surrounds stop at masonry piers. The exposed service floors
      // keep their continuous sill instead of an identical lintel on every bay.
      const insetHeader=Math.min(.12,(q0-a)*.52,(b-q1)*.52);
      flat(a,q0-insetHeader,head,head+header,0,style,color);
      flat(q1+insetHeader,b,head,head+header,0,style,color);
      flat(q0-insetHeader,q1+insetHeader,head,head+header,0,'flat',plan.trim,.94);
    } else flat(kit?a:q0,kit?b:q1,head,head+header,0,'flat',plan.trim,.92);
    const hotelPier=surveyedHotel&&floor>0&&enclosure.width>.6;
    const jambShade=hotelPier?(enclosure.offset>0?.81:1.13):1;
    const casing=surveyedHotel&&Math.min(q0-a,b-q1)>.13?.13:0;
    flat(a,q0-casing,sill,kit?head:head+header,0,style,color,(.95+tone*.09)*jambShade);
    flat(q1+casing,b,sill,kit?head:head+header,0,style,color,(.97+tone*.06)*jambShade);
    if(casing) {
      flat(q0-casing,q0,sill,head,0,'flat',plan.trim,.91);
      flat(q1,q1+casing,sill,head,0,'flat',plan.trim,.83);
    }
    const arch=kit?.style==='arcade'&&head-sill>.9&&(authored||tone>.49)?Math.min(.31,paneWidth*.19):0;
    const shoulder=head-arch;
    const crown=arch?[[q0,shoulder],[q0+arch,head],[q1-arch,head],[q1,shoulder]]:[[q0,head],[q1,head]];
    if(arch){
      batch.emit([position(q0,shoulder),position(q0+arch,head),position(q0,head)],'flat',plan.trim,.86,undefined,normal);
      batch.emit([position(q1-arch,head),position(q1,shoulder),position(q1,head)],'flat',plan.trim,.86,undefined,normal);
    }
    if(!thin) {
      surface(position(q0,sill,0),position(q0,sill,-recess),position(q0,shoulder,-recess),position(q0,shoulder,0),plan.trim,.71);
      surface(position(q1,sill,-recess),position(q1,sill,0),position(q1,shoulder,0),position(q1,shoulder,-recess),plan.trim,.61);
      surface(position(q0,sill,0),position(q1,sill,0),position(q1,sill,-recess),position(q0,sill,-recess),plan.trim,.92);
      for(let i=1;i<crown.length;i++){
        const [px,py]=crown[i-1],[qx,qy]=crown[i];
        surface(position(px,py,-recess),position(qx,qy,-recess),position(qx,qy),position(px,py),plan.frames,.74);
      }
    }
    const inset=thin?0:recess;
    if(loading) {
      flat(q0,q1,sill,head,-inset,'siding',plan.frames,1.14);
    }else{
      const corners=[[q0,sill],[q1,sill],...crown.slice().reverse()];
      const neighbors=corners.map(([x,y])=>position(x,y,-inset));
      const bottomColor=new Color(glassTone).multiplyScalar(kit?.style==='ribbon'?.66:storefront?.54:.64);
      const topColor=new Color(glassTone).multiplyScalar(kit?.style==='arcade'?1.14:tone>.52?1.27:1.16);
      batch.emit(neighbors,far?'far-glass':'glass',glassTone,1,undefined,normal,
        neighbors.map((_,i)=>i<2?bottomColor:topColor));
      batch.glazed++;
    }
    if(addMullion||downtown&&far&&(storefront||paneWidth>2.2)){
      const sash=vintage?.036:.027;
      const regularMullions=hotelPier&&paneWidth>2.1?[.34,.66]:
        (articulated||downtown==='iron'||downtown==='terracotta')&&storefront&&paneWidth>2.2?[.30,.68]:[.50];
      const mullions=fixedBay&&!far?fixedBay.bars:regularMullions;
      const barWidth=hotelPier?.068:far?.052:downtown==='iron'?.062:sash;
      for(const across of mullions){
        const x=q0+paneWidth*across;
        flat(x-barWidth,x+barWidth,sill,head,-inset+.018,'flat',plan.frames,.73);
      }
      const rail=sill+(head-sill)*(family?.80:.58);
      if(vintage||storefront)flat(q0,q1,rail-.026,rail+.026,-inset+.018,'flat',plan.frames,.82);
    }
    if(!authored)batch.extraFaces+=batch.faces-before-2;
  }
  if(authored){
    const faces=batch.faces-beforeKit;
    if(downtown){
      batch.downtownFaces+=faces;
      batch.downtownWallFaces.set(downtownKey,downtownUsed+faces);
    }
    else if(authored.authoredBlock)batch.blockFaces+=faces;
    else batch.kitFaces+=faces;
    batch.kitWallSites.add(authored.id);
    if(!far&&authored.primaryFaces)batch.primaryFaces.set(authored.id,(batch.primaryFaces.get(authored.id)??0)+faces);
  }
  else if(capSize>.06)batch.extraFaces+=6;
  return true;
}

// The survey encloses these decks as solids. Render continuous horizontal
// slab bands with an inset rear panel and recessed rails inside that envelope.
function deckBay({a,b,y,cap,datum,doorFloor,kit,thin,tone,flat,surface,position}) {
  const sill=Math.max(y,datum+kit.deckSlab);
  const head=Math.min(cap-.15,datum+kit.deckSlab+kit.floor*kit.deckOpen);
  const side=(b-a)*(1-kit.width)*.5;
  const l=a+side,r=b-side;
  const concrete=kit.body==='brick'?'brick':'flat';
  if(doorFloor||head-sill<.55||r-l<1.4) {
    flat(a,b,y,cap,0,concrete,kit.bodyColor,.94+tone*.12);
    return;
  }
  flat(a,b,y,sill,0,'flat',kit.trim,.86);
  flat(a,b,head,cap,0,'flat',kit.trim,.99);
  flat(a,l,sill,head,0,concrete,kit.bodyColor,1.04);
  flat(r,b,sill,head,0,concrete,kit.bodyColor,.94);
  const depth=-kit.inset;
  if(thin) {
    flat(l,r,sill,sill+.30,0,'flat',kit.frames,.83);
    flat(l,r,sill+.30,sill+.39,0,'flat',kit.trim,.67);
    flat(l,r,sill+.39,head,0,'flat',kit.frames,.77+.12*tone);
    return;
  }
  flat(l,r,sill,head,depth,'flat',kit.frames,.77+.12*tone);
  surface(position(l,sill),position(l,sill,depth),position(l,head,depth),position(l,head),kit.bodyColor,.75);
  surface(position(r,sill,depth),position(r,sill),position(r,head),position(r,head,depth),kit.bodyColor,.66);
  surface(position(l,sill,depth),position(l,sill),position(r,sill),position(r,sill,depth),kit.trim,.96);
  surface(position(l,head),position(l,head,depth),position(r,head,depth),position(r,head),kit.trim,.58);
  flat(l,r,sill+.30,sill+.39,depth*.39,'flat',kit.trim,.67);
}

// The bays read as stair ends, shop groups and narrow service panels instead
// of a uniform punched grid. Every return and aperture remains within its bay.
function blockBay(style,bay,count,level,variation) {
  const end=bay===0||bay===count-1;
  const stair=bay%5===3;
  if(style==='ribbon')return {width:end?.74:stair?.58:1.12,offset:stair?.36:0};
  if(style==='clerestory')return {width:stair?.42:end?.62:1.04,offset:0};
  if(style==='display')return {width:end?.72:level===0?1.08:bay%3===1?.63:.96,offset:end?(bay===0?.30:-.30):0};
  if(style==='arcade')return {width:end?.72:1.06,offset:0};
  return {width:bay%3===1?.76:.91,offset:(variation-.5)*.92};
}

function downtownBay(relief,station,level) {
  const unit=((station%6)+6)%6;
  if(relief==='hotel')return {width:unit===0||unit===5?.49:level===0?1.23:unit===3?.80:1.19,
    offset:unit===0?.36:unit===5?-.36:0};
  if(relief==='paired')return {width:level===0?(unit%3===2?.70:1.17):(unit%3===2?.58:.95),
    offset:unit%3===0?.36:unit%3===1?-.36:0};
  if(relief==='stair')return {width:unit===0?.48:level===0?(unit===3?.74:1.12):unit===3?.64:1.20,
    offset:unit===0?.31:unit===3?-.20:0};
  if(relief==='workbay')return {width:unit===4?.45:unit===1?1.11:.86,offset:unit===4?.38:0};
  if(relief==='iron')return {width:level===0?(unit===5?.69:1.15):(unit%3===2?.72:1.04),offset:unit===5?.33:0};
  if(relief==='terracotta')return {width:unit===0||unit===5?.67:level===0?1.10:.91,offset:unit===0?.23:unit===5?-.23:0};
  if(relief==='gallery')return {width:unit%3===2?.62:1.16,offset:unit%3===1?-.23:unit%3===0?.23:0};
  return {width:unit%2===0?.84:1.13,offset:unit%2===0?-.28:.16};
}

function fillTriangle(batch,points,normal,plan,site,colors,roof) {
  if(normal.lengthSq()<.90)return;
  if(site?.protected&&colors&&batch.far) {
    batch.emit(points,'flat',0xffffff,1,undefined,normal,colors);
    return;
  }
  if(roof) {
    const style=plan.roof==='shingle'?'shingle':plan.roof==='standing'?'metal-roof':'flat-roof';
    const rotation=site?roofAngle(site):0;
    const cos=Math.cos(rotation),sin=Math.sin(rotation),u=plan.roof==='shingle'?.70:plan.roof==='standing'?.33:.11;
    const tint=normal.y>.95?1:.90+.10*normal.y;
    const along=plan.kit?.roofTreatment==='service bands'?u*.54:u;
    const project=({x,z})=>[(x*cos+z*sin)*u,(z*cos-x*sin)*along];
    const context={style:batch.far?'far-roof':style,color:plan.roofColor,tint,project};
    if(!roofWell(batch,points,normal,site,plan,context,cos,sin)&&
      !(plan.kit?.roofFields&&emitCommercialRoof(batch,points,normal,site,plan.kit.roofFields,context,cos,sin))){
      const grain=plan.kit?.relief?points.map(v=>{
        const weathered=.94+.038*Math.sin(v.x*.047+v.z*.071)+.026*Math.cos(v.x*.19-v.z*.065);
        return new Color(context.color).multiplyScalar(context.tint*weathered);
      }):undefined;
      batch.emit(points,context.style,context.color,context.tint,points.map(project),normal,grain);
    }
  }else {
    const dx=normal.z,dz=-normal.x,offset=buildingRandom(plan.seed,18);
    const rhythm=plan.bay*(plan.form==='offices'?1.12:1);
    const reference=site?.base??0;
    const UV=points.map(({x,y,z})=>[(x*dx+z*dz)/rhythm+offset,(y-reference)/plan.floor]);
    const shade=normal.y<-.45?.82:.96;
    const style=Math.abs(normal.y)<.115?'window-wall':batch.far?'flat':plan.material;
    batch.emit(points,style,plan.bodyColor,shade,UV,normal);
  }
}

const roofDirections=new WeakMap();
function roofAngle(site) {
  if(roofDirections.has(site))return roofDirections.get(site);
  const ring=site.rings[0];
  let longest=0,rotation=0;
  for(let i=1;i<ring.length;i++) {
    const dx=ring[i][0]-ring[i-1][0],dz=ring[i][1]-ring[i-1][1],length=dx*dx+dz*dz;
    if(length>longest){longest=length;rotation=Math.atan2(dz,dx);}
  }
  roofDirections.set(site,rotation);
  return rotation;
}

/** Cut a real recessed equipment or daylight well into one verified flat facet.
 * Its corners stay inside that individual survey triangle, and every inset
 * surface stays at or below its original collision plane. */
function roofWell(batch,points,normal,site,plan,roof,cos,sin) {
  if(normal.y<.99||!site||site.protected||site.kind==='home'||site.roof!=='flat'||site.area<97)return false;
  const courts=batch.roofCourts.get(site.id)??0;
  if(courts>=(plan.kit?.roofCourts??1))return false;
  const [a,b,c]=points;
  const ab=a.distanceTo(b),bc=b.distanceTo(c),ca=c.distanceTo(a),perimeter=ab+bc+ca;
  const radius=b.clone().sub(a).cross(c.clone().sub(a)).length()/perimeter;
  if(radius<(batch.far?3.9:2.65))return false;
  const center=a.clone().multiplyScalar(bc).addScaledVector(b,ca).addScaledVector(c,ab).divideScalar(perimeter);
  const treatment=plan.kit?.commercialCourt||plan.kit?.roofTreatment;
  const parking=treatment==='parking court';
  const choice=treatment==='long lights'?.35:treatment==='service deck'?.67:buildingRandom(plan.seed,110);
  const halfW=Math.min(radius*(treatment ? .78 : .72),treatment?8.4:6.8),halfD=Math.min(radius*.49,4.0);
  const project=(x,z,inset=0)=>{
    const dx=x*cos-z*sin,dz=x*sin+z*cos;
    return p(center.x+dx,center.y-(normal.x*dx+normal.z*dz)/normal.y-inset,center.z+dz);
  };
  const rect=(l,r,b,t,y)=>[project(l,b,y),project(l,t,y),project(r,t,y),project(r,b,y)];
  const hole=rect(-halfW,halfW,-halfD,halfD,0);
  const boundary=points.map(v=>new Vector2(v.x,v.z)),hollow=hole.map(v=>new Vector2(v.x,v.z));
  const faces=ShapeUtils.triangulateShape(boundary,[hollow]);
  if(faces.length!==7)return false;
  const source=[...points,...hole],before=batch.faces;
  for(const face of faces) {
    const tri=face.map(index=>source[index]);
    if(normalOf(tri).y<0)tri.reverse();
    if(!(plan.kit?.roofFields&&emitCommercialRoof(batch,tri,normal,site,plan.kit.roofFields,roof,cos,sin)))
      batch.emit(tri,roof.style,roof.color,roof.tint,tri.map(roof.project),normal);
  }
  batch.roofWells.add(site.id);
  batch.roofCourts.set(site.id,courts+1);
  const deep=plan.kit?.authoredBlock;
  const serviceBands=treatment==='service bands';
  const trussLights=treatment==='truss lights';
  const bottom=rect(-halfW,halfW,-halfD,halfD,parking?.34:deep?.56:.27);
  batch.emit(bottom,'flat',parking?0x636660:choice<.57?0x555a56:0x414e50);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    batch.emit([hole[i],hole[j],bottom[j],bottom[i]],'flat',0x73786b,.79);
  }
  if(plan.kit?.promenade) {
    emitPromenadeCourt(batch,treatment,plan,rect,project,halfW,halfD);
  }else if(plan.kit?.commercialCourt) {
    emitCommercialCourt(batch,plan.kit.commercialCourt,plan,rect,project,halfW,halfD);
  }else if(parking) {
    // Keep stalls and wear in the recess so the original roof plane and
    // collision still delimit the surface. A painted rail reads at far LOD.
    const stripe=batch.far?.16:.10;
    const spacing=halfW>5?2.48:Math.max(.86,halfW*.54);
    for(let x=-halfW+.32;x<halfW-.32;x+=spacing) {
      batch.emit(rect(x,x+stripe,-halfD+.15,-halfD*.19,.329),'flat',0xbcb7a2);
      if(halfD>1.65)batch.emit(rect(x,x+stripe,halfD*.19,halfD-.15,.329),'flat',0xbcb7a2,.88);
    }
    const laneWidth=Math.min(.13,halfD*.11);
    batch.emit(rect(-halfW+.20,halfW-.20,-laneWidth,laneWidth,.328),'flat',0x8d8166);
  }else if(serviceBands){
    const long=Math.min(halfW-.18,7.4),walk=Math.min(.42,halfD*.26);
    const deck=(halfD-walk)*.86;
    batch.emit(rect(-long,long,walk,walk+deck,.522),'flat',plan.trim,.82);
    batch.emit(rect(-long,long,-walk-deck,-walk,.526),'flat',plan.roofColor,.91);
    for(const [offset,tone] of [[-walk-deck*.42,.76],[walk+deck*.23,.81]]) {
      const run=long*(offset>0?.76:.91);
      batch.emit(rect(-run,run,offset-.095,offset+.095,.510),'flat',plan.frames,tone);
    }
    if(!batch.far)for(let i=0;i<3;i++){
      const l=long*(i*.53-.82),r=l+long*.25;
      const y=.23,z=walk+deck*.56;
      const slab=rect(l,r,z-deck*.24,z+deck*.24,y);
      batch.emit(slab,'flat',plan.trim,.88);
      for(const [a,b] of [[0,1],[1,2],[2,3],[3,0]]) {
        const floor=slab[a].clone().add(p(0,-.27,0)),end=slab[b].clone().add(p(0,-.27,0));
        batch.emit([slab[b],slab[a],floor,end],'flat',plan.frames,.95);
      }
    }
  }else if(trussLights){
    const count=batch.far?2:3;
    for(let i=0;i<count;i++){
      const l=(2*i/count-1)*halfW+.28,r=(2*(i+1)/count-1)*halfW-.28;
      if(r-l<.38)continue;
      const ridge=(i%2===0?-.22:.16)*halfD;
      const a=project(l,-halfD*.76,.43),b=project(r,-halfD*.76,.43);
      const c=project(r,ridge,.071),d=project(l,ridge,.071);
      const e=project(l,halfD*.78,.44),f=project(r,halfD*.78,.44);
      batch.emit([b,a,d,c],'flat',plan.trim,.88);
      batch.emit([c,d,e,f],batch.far?'far-glass':'glass',0x577984,.92);
      batch.emit([a,e,d],'flat',plan.frames,.76);
      batch.emit([f,b,c],'flat',plan.frames,.89);
    }
  }else if(deep&&!batch.far&&choice<.48){
    // Raised daylight monitors and north-light faces are built inside the
    // recessed court, below the verified roof collision surface.
    const count=halfW>4?4:3;
    for(let i=0;i<count;i++){
      const l=(2*i/count-1)*halfW+.18,r=(2*(i+1)/count-1)*halfW-.18;
      if(r-l<.38)continue;
      const south=-halfD*.72,ridge=south+halfD*.53,north=halfD*.72;
      const a=project(l,south,.34),b=project(r,south,.34),c=project(r,ridge,.055),d=project(l,ridge,.055);
      const e=project(l,north,.31),f=project(r,north,.31);
      batch.emit([b,a,d,c],'flat',plan.trim,.85);
      batch.emit([c,d,e,f],'glass',0x57777d,.86+i*.06);
      batch.emit([a,e,d],'flat',plan.frames,.60);
      batch.emit([f,b,c],'flat',plan.frames,.78);
    }
  }else if(choice<.48) {
    const count=halfW>3?4:2;
    for(let i=0;i<count;i++) {
      const l=(i/count*2-1)*halfW+.13,r=((i+1)/count*2-1)*halfW-.13;
      batch.emit(rect(l,r,-halfD+.19,halfD-.19,.073),'flat',0xa4a597,.78+.12*i/count);
      batch.emit(rect(l+.075,r-.075,-halfD+.26,halfD-.26,.065),'far-glass',choice>.27?0x476971:0x385a6e);
    }
  }else {
    const count=halfW>4?3:2,depth=halfD*.66;
    for(let i=0;i<count;i++) {
      const l=(i/count*2-1)*halfW+.22,r=((i+1)/count*2-1)*halfW-.22;
      batch.emit(rect(l,r,-depth,depth,.065),'flat',0x8a9391);
      for(const step of [-.36,.36])
        batch.emit(rect(l+.13,r-.13,step*depth-.077,step*depth+.077,.057),'flat',0x4b5b5e);
    }
  }
  batch.extraFaces+=batch.faces-before-1;
  return true;
}

/** Existing street-specific fit-outs and the historic downtown window bays
 * are built on these exact chart positions at load time. Their indexes, UVs,
 * and original materials remain available for that registered work. */
export function hasAuthoredFrontage({x,y,z},normal) {
  const mainStreet=Math.hypot(x-553,z+911)<35||Math.hypot(x-555,z+956)<35;
  const squareBackdrop=x>572&&x<619&&z>-1004&&z<-1002&&normal.z>.98;
  const squareSide=x>475&&x<541&&z>-920&&z<-903&&y>48&&y<60&&normal.z<-.86;
  const northeast=x>583&&x<630&&z>-1030&&z<-999&&y>48&&y<61&&normal.z>.86;
  const market=x>1377&&x<1568&&z>18&&z<82&&y>44&&y<49&&(normal.z<-.86||normal.x<-.92);
  return mainStreet||squareBackdrop||squareSide||northeast||market;
}

function keepWall(center,normal,site) {
  return site?.protected||Math.abs(normal.y)>.12||
    (!isMarketBlockSite(site)&&!squareCorridorStyle(fittedArchitectureKit(site),center,normal)&&hasAuthoredFrontage(center,normal));
}

/** Replace complete mesh nodes in the deployed tile. No source node is marked
 * until every primitive has been accepted and each face is emitted or reserved
 * for a protected original. The optional cut list retains only original faces. */
export function buildArchitectureGeometry(document,accessor,survey,far) {
  const batch=new ArchitectureGeometry(far),sourceNodes=[],sourceCuts={};
  const groupKey=far?'skyline':null;
  const point=(v,i)=>p(v[i*3],v[i*3+1],v[i*3+2]);
  for(const [id,node] of (document.nodes??[]).entries()) {
    const layer=node.extras?.group;
    if((groupKey?layer!==groupKey:!facadeGroups.has(layer))||node.mesh===undefined||
      node.matrix||node.translation||node.rotation||node.scale||node.children?.length)continue;
    const primitives=document.meshes[node.mesh].primitives;
    if(primitives.length!==1||primitives.some(({material,attributes,indices,mode=4})=>{
      const label=document.materials[material]?.name??'';
      return indices===undefined||attributes.POSITION===undefined||mode!==4||
        (far?label!=='Roof and wall tones':!facadeMaterials.test(label)&&!roofMaterials.test(label));
    }))continue;
    const before=batch.faces;
    const retained=[];
    const keep=(offset,count)=>{
      for(let face=0;face<count;face++)retained.push(offset/3+face);
      batch.retainedFaces+=count;
    };
    for(const {indices,attributes,material} of primitives) {
      const vertices=accessor(attributes.POSITION),faces=accessor(indices);
      const oldColor=attributes.COLOR_0!==undefined?accessor(attributes.COLOR_0):null;
      const components=attributes.COLOR_0!==undefined?document.accessors[attributes.COLOR_0].type==='VEC4'?4:3:0;
      const old=document.materials[material];
      const body=new Color(...(old.pbrMetallicRoughness?.baseColorFactor??[.62,.56,.49]).slice(0,3));
      const paint=(i)=>oldColor?new Color(
        oldColor[i*components],oldColor[i*components+1],oldColor[i*components+2]):body;
      const isRoof=roofMaterials.test(old.name),paired=far||facadeMaterials.test(old.name);
      let at=0;
      while(at+2<faces.length) {
        const indices=[faces[at],faces[at+1],faces[at+2]],tri=indices.map(i=>point(vertices,i));
        const normal=normalOf(tri),roof=isRoof||(far&&normal.y>.29);
        const center=average(tri);
        const site=survey(center,roof,far),plan=planFor(site,center,body,far);
        // The original trim readers walk paired chart triangles. Preserve
        // a whole pair when either member needs its authored visual treatment.
        if(!far&&!roof&&at%6===0&&at+5<faces.length) {
          const pair=[faces[at+3],faces[at+4],faces[at+5]];
          const next=pair.map(i=>point(vertices,i));
          const otherCenter=average(next),otherNormal=normalOf(next);
          if(keepWall(center,normal,site)||keepWall(otherCenter,otherNormal,survey(otherCenter,false,false))) {
            keep(at,2);
            at+=6;
            continue;
          }
        }
        if(paired&&!roof&&(far||at%6===0)&&at+5<faces.length&&Math.abs(normal.y)<.035) {
          const second=[faces[at+3],faces[at+4],faces[at+5]];
          const unmatched=second.filter(i=>!indices.includes(i));
          if(unmatched.length===1) {
            const chart=readWallChart([...tri,point(vertices,unmatched[0])],normal.clone());
            if(chart) {
              const matched=survey(chart.center,false,far)??site;
              const variant=matched===site?plan:planFor(matched,chart.center,body,far);
              if(!far&&keepWall(chart.center,normal,matched)){
                keep(at,2);
                at+=6;
                continue;
              }
              if(hatch(batch,chart,variant,matched,far)) {
                batch.use(matched,variant,2);
                at+=6;
                continue;
              }
            }
          }
        }
        if(!far&&!roof&&at+3===faces.length&&keepWall(center,normal,site)) {
          keep(at,1);
          at+=3;
          continue;
        }
        batch.use(site,plan,1);
        fillTriangle(batch,tri,normal,plan,site,indices.map(paint),roof);
        at+=3;
      }
    }
    if(batch.faces>before){
      sourceNodes.push(id);
      if(retained.length)sourceCuts[id]=retained;
    }
  }
  return {batch,sourceNodes,sourceCuts};
}
