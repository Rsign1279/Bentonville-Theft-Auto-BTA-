import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import type {Door} from './BentonvilleStream';
import type {ReplicaFacadeSource} from './replicaFacadeJoinery';
import type {ReplicaShellCharts} from './replicaArchitecturalShells';

type Style = 'workshop' | 'brick' | 'market-side';
type Wall = {
  center: Vector3;
  normal: Vector3;
  tangent: Vector3;
  width: number;
  height: number;
  style: Style;
};
type Part = {wall: Wall; x: number; y: number; z: number; width: number; height: number; depth: number; tint: number};

export function corridorStyle(center: Vector3, normal: Vector3, surveyedSiding: boolean): Style | undefined {
  const {x,y,z}=center;
  // The Market service lane has lower, separately surveyed siding buildings.
  if(surveyedSiding){
    if(x>1398&&x<1451&&z>-68&&z<-40&&y>44&&y<46.1&&normal.x<-.22&&(normal.z>.32||normal.x<-.9))
      return 'market-side';
    return;
  }
  // South of 8th, the fronts face the avenue or the older side street.
  if(x>1377&&x<1568&&z>18&&z<82&&y>44&&y<49&&(normal.z<-.86||normal.x<-.92))return 'workshop';
  // The Mid-Central and Northeast 2nd fronts are outside the furnished Main Street shops.
  if(x>475&&x<541&&z>-920&&z<-903&&y>48&&y<60&&normal.z<-.86)return 'brick';
  if(x>583&&x<630&&z>-1030&&z<-999&&y>48&&y<61&&normal.z>.86)return 'brick';
}

/** Read the same complete wall quads as the archived windows. Trim follows
 * their actual angle and extents, with no change to the indexed survey shell. */
function corridorWalls(sources: readonly Mesh[], covered?:ReplicaShellCharts) {
  const result: Wall[] = [];
  const seen=new Set<string>();
  const worldUp=new Vector3(0,1,0);
  for(const mesh of sources){
    const surveyedSiding=mesh.userData.group==='new_shells';
    if(!surveyedSiding&&mesh.userData.group!=='buildings')continue;
    const {index}=mesh.geometry;
    const position=mesh.geometry.getAttribute('position');
    if(!index||!position)continue;
    const corners=Array.from({length:4},()=>new Vector3());
    const center=new Vector3(), normal=new Vector3(), tangent=new Vector3();
    const edge=new Vector3(), diagonal=new Vector3();
    const fitted=covered?.get(mesh);
    for(let i=0;i+5<index.count;i+=6){
      if(fitted?.has(i))continue;
      const ai=index.getX(i),bi=index.getX(i+1),ci=index.getX(i+2);
      const choices=[index.getX(i+3),index.getX(i+4),index.getX(i+5)];
      const extra=choices.filter(id=>id!==ai&&id!==bi&&id!==ci);
      if(extra.length!==1||ai===bi||ai===ci||bi===ci)continue;
      const [a,b,c,d]=corners;
      [ai,bi,ci,extra[0]].forEach((id,at)=>corners[at].fromBufferAttribute(position,id).applyMatrix4(mesh.matrixWorld));
      normal.crossVectors(edge.subVectors(b,a),diagonal.subVectors(c,a)).normalize();
      if(Math.abs(normal.y)>.08||normal.lengthSq()<.95||Math.abs(normal.dot(edge.subVectors(d,a)))>.045)continue;
      center.copy(a).add(b).add(c).add(d).multiplyScalar(.25);
      const style=corridorStyle(center,normal,surveyedSiding);
      if(!style)continue;
      normal.y=0;
      normal.normalize();
      tangent.crossVectors(worldUp,normal);
      const along=corners.map(point=>point.dot(tangent)), heights=corners.map(point=>point.y);
      const minX=Math.min(...along),maxX=Math.max(...along);
      const [low,highBase,lowCap,highCap]=heights.slice().sort((x,y)=>x-y);
      const width=maxX-minX,height=lowCap-highBase;
      if(width<(style==='workshop'?5.4:4.0)||width>53||height<2.8||height>16||
        highBase-low>.07||highCap-lowCap>(style==='workshop'?.14:1.15)||
        along.some(run=>Math.min(run-minX,maxX-run)>.065))continue;
      center.y=highBase+height*.5;
      const key=[center.x,center.y,center.z,width].map(value=>Math.round(value*3)).join(':');
      if(seen.has(key))continue;
      seen.add(key);
      result.push({center:center.clone(),normal:normal.clone(),tangent:tangent.clone(),width,height,style});
    }
  }
  return result.sort((a,b)=>Number(b.style==='market-side')-Number(a.style==='market-side')||
    b.width-a.width||a.center.x-b.center.x||a.center.z-b.center.z).slice(0,30);
}

function nearEntrance(wall: Wall, at: number, width: number, doors: readonly Door[]) {
  return doors.some(({width: doorWidth,point:[x,,z]})=>{
    const dx=x-wall.center.x,dz=z-wall.center.z;
    return Math.abs(dx*wall.normal.x+dz*wall.normal.z)<1.1&&
      Math.abs(dx*wall.tangent.x+dz*wall.tangent.z-at)<(width+doorWidth)*.5+.42;
  });
}

const factoryFinishes = [0x385052,0x504f45,0x5b3f30,0x445565,0x48504a];
const shopPaint = [0x3f5055,0x6b4336,0x4d5648,0x4a4940];
const workshopMasonry = [0xa29279,0x86817a,0x9b8676,0x93988e];
const workshopGlass = [0x42565a,0x4e5b5c,0x445252,0x4e5c64];

/** One trim and one glazing draw per affected tile. Wide metal bays are
 * opaque-backed while older brick fronts keep the existing fitted windows. */
export function buildReplicaCorridorFacades(scene: Group, sources: readonly ReplicaFacadeSource[], doors: readonly Door[],
  covered?:ReplicaShellCharts) {
  const registered=sources.map(source=>source.mesh);
  // Start with a mapped Market door to skip the detached siding scan elsewhere.
  if(doors.some(({point:[x,,z]})=>x>1400&&x<1422&&z>-70&&z<-54)){
    scene.traverse(object=>{
      if(object instanceof Mesh&&object.userData.group==='new_shells'&&!Array.isArray(object.material)&&
        /^(Painted lap siding|Running bond brick)$/.test(object.material.name)&&!registered.includes(object))registered.push(object);
    });
  }
  const walls=corridorWalls(registered,covered);
  if(!walls.length)return;
  const trim:Part[]=[],glass:Part[]=[];
  for(const wall of walls){
    const {width,height,style,center}=wall;
    const seed=Math.abs(Math.round(center.x*13+center.z*3));
    const pick=(colors:readonly number[])=>colors[seed%colors.length];
    const trimColor=style==='workshop'?pick(workshopMasonry):0xc4b29a;
    const paint=style==='workshop'?pick(factoryFinishes):pick(shopPaint);
    const base=-height*.5, cap=height*.5;
    const part=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number)=>trim.push({
      wall,x,y,z,width:w,height:h,depth:d,tint,
    });
    part(0,cap-.095,.16,width+.10,.17,.39,trimColor);
    part(0,cap-.29,.071,width,.19,.22,paint);
    if(style==='market-side'){
      const bays=Math.ceil(width/4.75),pitch=width/bays;
      for(let i=0;i<bays;i++){
        const x=-width*.5+(i+.5)*pitch;
        const span=pitch*.89;
        const canopy=[0x465b55,0x6e5642,0x576264][(i+seed)%3];
        // The rain cover is wall-mounted above the original walk.
        part(x,cap-.154,.47,span,.11,.98,canopy);
        part(x,cap-.141,.965,span,.137,.104,trimColor);
        part(x,cap-.226,.493,span*.92,.056,.81,0x6b6454);
        for(const side of [-1,1]){
          part(x+side*span*.397,cap-.339,.278,.073,.32,.43,canopy);
          part(x+side*span*.394,cap-.20,.439,.068,.067,.84,canopy);
        }
        if(!nearEntrance(wall,x,span,doors))part(x,base+.62,.064,span,.23,.19,paint);
      }
      continue;
    }
    if(style==='brick'){
      const shopHeight=Math.min(cap-.55,base+3.17);
      const bays=Math.max(1,Math.round(width/4.5));
      const pitch=width/bays;
      part(0,shopHeight+.17,.066,width,.17,.21,trimColor);
      for(let i=0;i<bays;i++){
        const x=-width*.5+(i+.5)*pitch;
        if((i+seed)%5===0)continue;
        const size=pitch*.86, depth=(i+seed)%3===0?.56:.38;
        part(x,shopHeight,depth*.47,size,.18,depth,paint);
        if(nearEntrance(wall,x,size,doors))continue;
        part(x,base+.20,.105,size,.23,.28,trimColor);
      }
      continue;
    }
    const count=Math.round(width/3.65), pitch=width/count;
    const glassBottom=base+.92;
    const glassHeight=Math.min(2.24,height-1.65);
    const glassCenter=glassBottom+glassHeight*.5;
    for(let i=0;i<count;i++){
      const x=-width*.5+(i+.5)*pitch, span=pitch*.79;
      if(nearEntrance(wall,x,span,doors))continue;
      const suite=Math.floor((i+seed%3)/3);
      const tint=workshopGlass[(suite+seed)%workshopGlass.length];
      const awning=factoryFinishes[(suite+seed)%factoryFinishes.length];
      const frame=(suite+seed)%3===0?0x65584d:(suite+seed)%3===1?0x69716a:0x505e60;
      const serviceBay=(i+seed)%7===0;
      part(x,glassBottom+.21,.084,span,.51,.22,awning);
      part(x,glassCenter,.098,span+.26,glassHeight+.12,.26,serviceBay?paint:0x36403b);
      if(serviceBay){
        // A closed metal loading panel sits inside the previous opaque bay.
        // Its shallow horizontal seams are visible without another material.
        for(let panel=1;panel<=4;panel++){
          part(x,glassBottom+panel*glassHeight/5,.235,span-.09,.055,.045,frame);
        }
      }else glass.push({wall,x,y:glassCenter,z:.247,width:span-.02,height:glassHeight-.10,depth:.046,tint});
      for(const flank of [-1,1])
        part(x+flank*(span*.5+.052),glassCenter,.16,.17,glassHeight+.23,.32,frame);
      part(x,glassBottom-.035,.17,span+.26,.13,.39,trimColor);
      part(x,glassBottom+glassHeight+.04,.14,span+.22,.14,.31,trimColor);
      if(!serviceBay){
        part(x,glassCenter+.28,.274,span,.065,.09,paint);
        part(x,glassCenter,.274,.085,glassHeight,.09,paint);
      }
      // Break the long industrial fascia into as-built awnings and solid piers.
      if((suite+seed)%3!==2&&!serviceBay&&cap-glassBottom-glassHeight>.35){
        const projection=(suite+seed)%3===0?.72:.44;
        part(x,glassBottom+glassHeight+.25,projection*.44,span+.33,.17,projection,awning);
        part(x,glassBottom+glassHeight+.245,projection*.94,span+.31,.09,.067,frame);
      }
    }
  }
  const group=new Group(), inverse=scene.matrixWorld.clone().invert();
  group.name='Survey frontage metal bays and brick street cornices';
  const origin=new Vector3(), scale=new Vector3(), axis=new Vector3(0,1,0);
  const transform=new Matrix4(), rotation=new Quaternion(), color=new Color();
  function batch(parts: Part[], material: MeshStandardMaterial, name: string) {
    const mesh=new InstancedMesh(new BoxGeometry(),material,parts.length);
    mesh.name=name;
    for(const [i,{wall,x,y,z,width,height,depth,tint}] of parts.entries()){
      origin.copy(wall.center).addScaledVector(wall.tangent,x).addScaledVector(wall.normal,z);
      origin.y+=y;
      rotation.setFromAxisAngle(axis,Math.atan2(wall.normal.x,wall.normal.z));
      mesh.setMatrixAt(i,transform.compose(origin,rotation,scale.set(width,height,depth)).premultiply(inverse));
      mesh.setColorAt(i,color.setHex(tint));
    }
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  batch(trim,new MeshStandardMaterial({roughness:.72,metalness:.12}),'Corridor sills, steel awnings and masonry courses');
  if(glass.length)batch(glass,new MeshStandardMaterial({roughness:.26,metalness:.34,envMapIntensity:.65}),
    'Modulated glass on 8th Street');
  return group;
}
