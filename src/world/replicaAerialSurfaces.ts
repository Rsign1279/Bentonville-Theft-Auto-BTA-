import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import type { MapBounds, MapRoad } from '../ui/replicaMapView';
import { mappedParking } from './replicaMappedParkingData';
import { mappedParkingAisles } from './replicaParkingAislesData';

type PaintSegment = { ax:number; az:number; bx:number; bz:number; width:number };
const atlasResolution=512;

const sectionWidth={highway:15.5,street:7.2,trail:2.8} as const;

function surfaceAt(road:MapRoad,bounds:MapBounds):PaintSegment|undefined {
  const {a,b}=road, width=sectionWidth[road.kind];
  const margin=width*.5+3;
  if(Math.max(a.x,b.x)<bounds.minX-margin||Math.min(a.x,b.x)>bounds.maxX+margin||
      Math.max(a.z,b.z)<bounds.minZ-margin||Math.min(a.z,b.z)>bounds.maxZ+margin)return;
  return {ax:a.x,az:a.z,bx:b.x,bz:b.z,width};
}

/** Makes a local classification mask, with transparent pixels outside known features. */
export function atlasSurfaceMask(bounds:MapBounds,roads:readonly MapRoad[],near=false){
  if(typeof document==='undefined')return;
  const segments=roads.map(road=>surfaceAt(road,bounds)).filter((paint):paint is PaintSegment=>!!paint);
  const lots=mappedParking.filter(([, , ring])=>
    !ring.every(([x])=>x<bounds.minX)&&!ring.every(([x])=>x>bounds.maxX)&&
    !ring.every(([, z])=>z<bounds.minZ)&&!ring.every(([, z])=>z>bounds.maxZ));
  const aisles=near?mappedParkingAisles.filter(([,line])=>
    !line.every(([x])=>x<bounds.minX-10)&&!line.every(([x])=>x>bounds.maxX+10)&&
    !line.every(([,z])=>z<bounds.minZ-10)&&!line.every(([,z])=>z>bounds.maxZ+10)):[];
  if(!segments.length&&!lots.length&&!aisles.length)return;
  const scaleX=atlasResolution/(bounds.maxX-bounds.minX),scaleZ=atlasResolution/(bounds.maxZ-bounds.minZ);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=atlasResolution;
  const layer=canvas.getContext('2d');
  if(!layer)return;
  layer.setTransform(scaleX,0,0,scaleZ,-bounds.minX*scaleX,-bounds.minZ*scaleZ);
  layer.lineJoin=layer.lineCap='round';

  for(const [,type,ring] of lots){
    const path=new Path2D();
    path.moveTo(...ring[0]);
    for(const point of ring.slice(1))path.lineTo(...point);
    path.closePath();
    layer.fillStyle=type==='gravel'?'#0000ff':'#ff2400';
    layer.fill(path);
    if(type!=='surface')continue;
    // Stall markings are an illustration within the mapped parking boundary.
    let longest=0,heading=0;
    for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i], [nx,nz]=ring[(i+1)%ring.length];
      const length=Math.hypot(nx-x,nz-z);
      if(length<=longest)continue;
      longest=length;
      heading=Math.atan2(nz-z,nx-x);
    }
    const [x,z]=ring[0],c=Math.cos(heading),s=Math.sin(heading);
    const points=ring.map(([px,pz])=>[(px-x)*c+(pz-z)*s,(pz-z)*c-(px-x)*s]);
    const left=Math.min(...points.map(([u])=>u)),right=Math.max(...points.map(([u])=>u));
    const top=Math.min(...points.map(([,v])=>v)),bottom=Math.max(...points.map(([,v])=>v));
    layer.save();
    layer.clip(path);
    layer.translate(x,z);
    layer.rotate(heading);
    layer.strokeStyle='#ff24ff';
    layer.lineWidth=.45;
    layer.beginPath();
    for(let v=top+2;v+4.6<bottom-2;v+=14.5){
      for(let u=left+1;u<right-1;u+=2.7){
        layer.moveTo(u,v);
        layer.lineTo(u,v+4.6);
      }
    }
    layer.stroke();
    layer.restore();
  }

  const stroke=(road:PaintSegment,width:number,color:string)=>{
    layer.strokeStyle=color;
    layer.lineWidth=width;
    layer.beginPath();
    layer.moveTo(road.ax,road.az);
    layer.lineTo(road.bx,road.bz);
    layer.stroke();
  };
  for(const [,line] of aisles){
    for(let i=1;i<line.length;i++){
      const [ax,az]=line[i-1],[bx,bz]=line[i],length=Math.hypot(bx-ax,bz-az),width=15.4;
      if(length<1)continue;
      stroke({ax,az,bx,bz,width},width,'#ff9900');
      stroke({ax,az,bx,bz,width},6.2,'#ff4400');
      const vx=(bx-ax)/length,vz=(bz-az)/length;
      for(let along=1.9;along<length-1.3;along+=2.75){
        const x=ax+vx*along,z=az+vz*along;
        for(const side of [-1,1]){
          stroke({ax:x-vz*3.65*side,az:z+vx*3.65*side,
            bx:x-vz*7.25*side,bz:z+vx*7.25*side,width},.36,'#ff99ff');
        }
      }
    }
  }
  // Draw skirts before the shared intersection so crossings never accumulate shoulders.
  for(const road of segments)if(road.width>3)stroke(road,road.width+2.9,'#00ff00');
  for(const road of segments)stroke(road,road.width,road.width<=3?'#0000ff':'#ff0000');
  for(const road of segments){
    if(road.width<10||Math.hypot(road.bx-road.ax,road.bz-road.az)<14)continue;
    layer.setLineDash([6,8]);
    stroke(road,.43,'#ff88a0');
    layer.setLineDash([]);
  }
  const mask=new CanvasTexture(canvas);
  mask.name='Local replica aerial surface classes';
  mask.flipY=false;
  mask.minFilter=LinearMipmapLinearFilter;
  mask.magFilter=LinearFilter;
  mask.anisotropy=4;
  return mask;
}
