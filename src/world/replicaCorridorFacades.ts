import {
  BoxGeometry, CanvasTexture, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
} from 'three';
import type {Door} from './BentonvilleStream';
import type {ReplicaFacadeSource} from './replicaFacadeJoinery';
import type {ReplicaShellCharts} from './replicaArchitecturalShells';
import {patchReplicaPaneOptics} from './replicaGlazing';

type Style = 'workshop' | 'brick' | 'market-side' | 'work-court';
type Wall = {
  center: Vector3;
  normal: Vector3;
  tangent: Vector3;
  width: number;
  height: number;
  style: Style;
};
type Part = {
  wall: Wall; x: number; y: number; z: number; width: number; height: number; depth: number;
  tint?: number; sign?: number; pitch?: number;
};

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
function corridorWalls(sources: readonly Mesh[], covered?:ReplicaShellCharts,workCourt=false) {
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
      const style=workCourt&&surveyedSiding&&center.x>1387.4&&center.x<1404.4&&
        center.z>44.6&&center.z<73.31&&center.y>44.75&&center.y<44.9?'work-court':
        corridorStyle(center,normal,surveyedSiding);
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
  const priority=(style:Style)=>style==='work-court'?2:style==='market-side'?1:0;
  return result.sort((a,b)=>priority(b.style)-priority(a.style)||
    b.width-a.width||a.center.x-b.center.x||a.center.z-b.center.z).slice(0,30);
}

function nearEntrance(wall: Wall, at: number, width: number, doors: readonly Door[]) {
  return doors.some(({width: doorWidth,point:[x,,z]})=>{
    const dx=x-wall.center.x,dz=z-wall.center.z;
    return Math.abs(dx*wall.normal.x+dz*wall.normal.z)<1.1&&
      Math.abs(dx*wall.tangent.x+dz*wall.tangent.z-at)<(width+doorWidth)*.5+.42;
  });
}

const shopPaint = [0x3f5055,0x6b4336,0x4d5648,0x4a4940];
const retailGlass = [0xbab7a4,0x8d9da1,0xa59b86,0xaaa9b1];
const transomGlass = [0xc7b79d,0xa8b7b6,0xbcae8f,0xc2c4c2];
const showcaseBack = [0x8c745c,0x485654,0xa7977d,0x534944];
const tenantSigns = ['FIELD & FRAME','OZARK SUPPLY','J STREET WORKSHOP','CEDAR STUDIO'];
const corridorTrimTarget=680;

function frontageMaterial(hasSigns:boolean) {
  const material=new MeshStandardMaterial({roughness:.72,metalness:.12});
  if(!hasSigns||typeof document==='undefined')return material;
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=128*tenantSigns.length;
  const ink=canvas.getContext('2d');
  if(!ink)return material;
  for(const [index,name] of tenantSigns.entries()){
    const y=index*128;
    ink.fillStyle=['#30494c','#4f4436','#43504e','#394758'][index];
    ink.fillRect(0,y,512,128);
    ink.lineWidth=3;
    ink.strokeStyle='#c3a87e';
    ink.strokeRect(12,y+13,488,102);
    ink.fillStyle='#efe0bc';
    ink.font='bold 46px sans-serif';
    ink.textAlign='center';
    ink.textBaseline='middle';
    ink.fillText(name,256,y+66,454);
  }
  const atlas=new CanvasTexture(canvas);
  atlas.colorSpace=SRGBColorSpace;
  material.map=atlas;
  material.customProgramCacheKey=()=> 'replica-eighth-street-tenant-lettering';
  material.onBeforeCompile=shader=>{
    const varyings='varying float vTenantSign; varying float vTenantSignFront;';
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        attribute float tenantSign;
        ${varyings}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vTenantSign=tenantSign;
        vTenantSignFront=normal.z;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
${varyings}`)
      .replace('#include <map_fragment>',`
        #ifdef USE_MAP
          if(vTenantSign >= 0.0 && vTenantSignFront > .5){
            vec2 signUv=vec2(vMapUv.x,1.0-(vTenantSign+1.0-mix(.022,.978,vMapUv.y))*.25);
            diffuseColor.rgb*=texture2D(map,signUv).rgb;
          }
        #endif`);
  };
  return material;
}
const frontageKits = {
  market: {bay:5.1, sill:.38, width:.88, cap:.64, body:0xa48f76, paint:0x3b585a, frame:0x485955,
    bronze:0xa69070, portico:.74, facade:'shop'},
  studio: {bay:2.78,sill:.90,width:.68,cap:.45,body:0xb0a38e,paint:0x657576,frame:0x6e6e61,
    bronze:0x918472,portico:.32,facade:'studio'},
  service: {bay:4.30,sill:.32,width:.84,cap:.57,body:0xa58e7a,paint:0x65524a,frame:0x5c574e,
    bronze:0x8a7862,portico:.48,facade:'service'},
} as const;

function workshopKit({x,z}:Vector3) {
  // Three distinct envelopes around the surveyed 8th Street and Southeast H
  // Street frontages. Each wall and every entry is still registered to GLB.
  if(x<1429&&z<43)return frontageKits.market;
  if(x<1470||x>1539)return frontageKits.studio;
  return frontageKits.service;
}

/** One trim and one glazing draw per affected tile. The surveyed metal bays
 * borrow the deep frame for visible furnishings; brick fronts keep their fitted windows. */
export function buildReplicaCorridorFacades(scene: Group, sources: readonly ReplicaFacadeSource[], doors: readonly Door[],
  covered?:ReplicaShellCharts, night={value:0}) {
  const registered=sources.map(source=>source.mesh);
  // Start with a mapped Market door to skip the detached siding scan elsewhere.
  const marketSide=doors.some(({point:[x,,z]})=>x>1400&&x<1422&&z>-70&&z<-54);
  const workCourt=doors.some(({key})=>key==='w912506766');
  if(marketSide||workCourt){
    scene.traverse(object=>{
      if(object instanceof Mesh&&object.userData.group==='new_shells'&&!Array.isArray(object.material)&&
        (marketSide&&/^(Painted lap siding|Running bond brick)$/.test(object.material.name)||
          workCourt&&object.material.name==='Folded metal siding')&&!registered.includes(object))registered.push(object);
    });
  }
  const walls=corridorWalls(registered,covered,workCourt);
  if(!walls.length)return;
  const trim:Part[]=[],secondary:Part[]=[],glass:Part[]=[];
  const addressedBlocks=new Set<number>();
  for(const wall of walls){
    const {width,height,style,center}=wall;
    const seed=Math.abs(Math.round(center.x*13+center.z*3));
    const pick=(colors:readonly number[])=>colors[seed%colors.length];
    const kit=workshopKit(center);
    const trimColor=style==='workshop'?kit.body:0xc4b29a;
    const paint=style==='workshop'?kit.paint:pick(shopPaint);
    const base=-height*.5, cap=height*.5;
    const part=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,sign?:number,pitch?:number)=>trim.push({
      wall,x,y,z,width:w,height:h,depth:d,tint,sign,pitch,
    });
    const smallPart=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,pitch?:number)=>secondary.push({
      wall,x,y,z,width:w,height:h,depth:d,tint,pitch,
    });
    if(style==='work-court'){
      // The hipped workshop keeps its surveyed glazing. A clear break beneath
      // the sashes separates the folded steel wall from its masonry foundation.
      const skirtHeight=Math.min(1.07,height*.33),span=width*.5;
      const splitAtDoor=doors.filter(({point:[x,,z]})=>{
        const dx=x-center.x,dz=z-center.z;
        return Math.abs(dx*wall.normal.x+dz*wall.normal.z)<.8&&Math.abs(dx*wall.tangent.x+dz*wall.tangent.z)<span;
      }).map(({point:[x,,z],width})=>({
        u:(x-center.x)*wall.tangent.x+(z-center.z)*wall.tangent.z,pad:width*.5+.52,
      })).sort((a,b)=>a.u-b.u);
      const skirt=(from:number,to:number)=>{
        if(to-from<.25)return;
        const u=(from+to)*.5,w=to-from;
        part(u,base+skirtHeight*.49,.043,w,skirtHeight*.98,.107,0x967e6b);
        part(u,base+skirtHeight,.093,w,.080,.199,0xbca991);
      };
      let from=-span;
      for(const {u,pad} of splitAtDoor){
        skirt(from,Math.max(-span,u-pad));
        from=Math.max(from,Math.min(span,u+pad));
      }
      skirt(from,span);
      part(0,cap-.111,.199,width+.056,.174,.410,0x5d6761);
      part(0,cap-.209,.169,width,.052,.329,0xc1b8a0);
      for(const side of [-1,1]){
        const u=side*(span-.23);
        const point=wall.center.clone().addScaledVector(wall.tangent,side*span);
        // The short north and south charts break at intermediate roof vertices.
        // Reserve the vertical leaders for actual footprint corners.
        if(point.x>1394&&point.x<1398||nearEntrance(wall,u,.40,doors))continue;
        part(u,base+height*.48,.125,.291,height*.94,.224,0x746b5e);
      }
      continue;
    }
    part(0,cap-.095,.16,width+.10,.17,.39,trimColor);
    part(0,cap-.29,.071,width,.19,.22,paint);
    if(style==='market-side'){
      const bays=Math.ceil(width/4.75),pitch=width/bays;
      for(let i=0;i<bays;i++){
        const x=-width*.5+(i+.5)*pitch;
        const span=pitch*.89;
        const canopy=[0x465b55,0x6e5642,0x576264][(i+seed)%3];
        // The rain cover is wall-mounted above the original walk.
        part(x,cap-.227,.47,span,.092,.98,canopy,undefined,.163);
        part(x,cap-.298,.945,span,.153,.081,trimColor);
        for(const side of [-1,1]){
          part(x+side*span*.394,cap-.312,.386,.086,.088,.73,canopy,undefined,.163);
        }
        if(!nearEntrance(wall,x,span,doors))smallPart(x,base+.62,.064,span,.23,.19,paint);
      }
      continue;
    }
    if(style==='brick'){
      const shopHeight=Math.min(cap-.55,base+3.17);
      const bays=Math.max(1,Math.round(width/4.5));
      const pitch=width/bays;
      part(0,shopHeight+.17,.066,width,.17,.21,trimColor);
      if(height>6.45){
        part(0,cap-.43,.119,width+.07,.13,.27,0xa49b88);
        smallPart(0,cap-.355,.161,width+.10,.052,.35,trimColor);
        smallPart(0,shopHeight+.33,.109,width,.090,.25,0x8e7c66);
        // Buttresses mark the joints of adjoining surveyed shop houses. They
        // stay outside the glazing rows and stop at the existing shop cornice.
        for(const side of [-1,1]){
          const u=side*(width*.5-.18);
          part(u,(cap+shopHeight)*.5,.111,.36,cap-shopHeight-.63,.23,0x9e8873);
          smallPart(u,cap-.595,.133,.46,.21,.273,trimColor);
        }
      }
      for(let i=0;i<bays;i++){
        const x=-width*.5+(i+.5)*pitch;
        if((i+seed)%5===0)continue;
        const size=pitch*.86, depth=(i+seed)%3===0?.74:.52;
        part(x,shopHeight,depth*.48,size,.112,depth,paint,undefined,.145);
        part(x,shopHeight-depth*.067,depth*.964,size,.126,.055,0x7e7464);
        if(nearEntrance(wall,x,size,doors))continue;
        part(x,base+.20,.105,size,.23,.28,trimColor);
      }
      continue;
    }
    const count=Math.max(1,Math.round(width/kit.bay)),pitch=width/count;
    const glassBottom=base+kit.sill;
    const glassTop=cap-kit.cap;
    const glassHeight=glassTop-glassBottom;
    if(glassHeight<1.1)continue;
    if(kit.facade==='shop') {
      // One fascia across each storefront, with full-height masonry breaks.
      // Rain covers stay above the standing capsule and original entrance.
      part(0,cap-.36,.086,width,.41,.19,paint);
      if(height>3.8){
        for(let bay=0;bay<count;bay++){
          const x=-width*.5+(bay+.5)*pitch,span=pitch*.94;
          const shade=[0x405951,0x54666b,0x6d5a49][(seed+Math.floor(bay/2))%3];
          part(x,cap-.518,.554,span,.101,1.14,shade,undefined,.166);
          part(x,cap-.629,1.106,span,.141,.081,shade);
          smallPart(x,cap-.693,1.141,span,.035,.048,0xa79c87);
          for(const side of [-1,1]){
            const u=x+side*span*.427;
            part(u,cap-.641,.369,.087,.109,.68,paint,undefined,.166);
          }
        }
      }
      if(center.x>1387&&center.x<1424&&center.z>20&&center.z<39){
        // Heavy pilasters break the long flat-roof garage into separate shops.
        // An upper band carries the enclosure across the surveyed entrance.
        for(let i=1;i<count;i++){
          const u=-width*.5+i*pitch;
          if(nearEntrance(wall,u,.42,doors))continue;
          part(u,base+1.37,.057,.42,2.74,.164,0x917260);
        }
        part(0,cap-.199,.182,width+.04,.079,.381,0xb0ac94);
      }
    }else if(kit.facade==='studio') {
      part(0,cap-.31,.087,width,.19,.21,trimColor);
      part(0,base+.23,.074,width,.38,.19,0x8c8073);
    }
    const addressBlock=Math.floor((center.x-1377)/38);
    if(kit.facade!=='service'&&cap-base>3.08&&!addressedBlocks.has(addressBlock)&&addressedBlocks.size<4) {
      addressedBlocks.add(addressBlock);
      const plaque=Math.min(width*.56,kit.facade==='shop'?3.84:2.68);
      part(0,cap-.326,.212,plaque+.13,.292,.092,0xb3a489);
      part(0,cap-.326,.266,plaque,.231,.034,0xffffff,Math.abs(addressBlock)%tenantSigns.length);
    }
    for(let i=0;i<count;i++){
      const x=-width*.5+(i+.5)*pitch;
      const span=pitch*kit.width;
      const frame=kit.facade==='shop'?0x758171:kit.frame;
      if(nearEntrance(wall,x,span,doors))continue;
      const serviceBay=kit.facade==='service'&&i%3!==2;
      const centerY=(glassBottom+glassTop)*.5;
      const suite=(seed+i)%4;
      if(serviceBay) {
        part(x,centerY,.096,span+.18,glassHeight+.12,.21,paint);
        for(let panel=0;panel<5;panel++){
          const center=glassBottom+(panel+.5)*glassHeight/5;
          part(x,center,.201,span-.07,glassHeight/5-.025,.068,panel%2?0x786859:0x827463);
        }
      }else{
        const transomHeight=Math.min(.43,glassHeight*.24);
        const viewTop=glassTop-transomHeight;
        const viewHeight=viewTop-glassBottom;
        // Dark lining at the jambs and a separate rear face keep the shadow
        // cavity readable behind the glass, especially from across the road.
        part(x,centerY,.051,span+.18,glassHeight+.12,.09,0x343c38);
        part(x,glassBottom+viewHeight*.49,.108,span*.91,viewHeight*.98,.021,showcaseBack[suite]);
        for(const side of [-1,1])part(x+span*side*.43,glassBottom+viewHeight*.45,.149,span*.061,viewHeight*.86,.08,0x48453a);
        part(x,glassTop-transomHeight*.49,.128,span*.87,transomHeight*.88,.043,suite%2?0x827b6f:0x9d886a);
        if(suite===3){
          // Closed studio, with the inside screen stopping short of both jambs.
          part(x,glassBottom+viewHeight*.63,.145,span*.73,viewHeight*.69,.039,0x7b7468);
          for(let slat=0;slat<5;slat++){
            const y=glassBottom+viewHeight*(.325+.127*slat);
            smallPart(x,y,.170,span*.72,viewHeight*.035,.021,slat%2?0x9b8a71:0x655d52);
          }
        }else{
          // Small case openings across the broad shopfronts. Each display
          // has a different arrangement, and the sill stays clear of the door.
          const side=suite===1?-1:1;
          const podium=glassBottom+viewHeight*(suite===2?.29:.21);
          const w=span*(suite===1?.55:.65);
          part(x+span*.073*side,podium,.173,w,.082,.125,suite===1?0xa58d6e:0x8d6d50);
          part(x+span*.073*side,glassBottom+(podium-glassBottom)*.43,.138,w*.93,(podium-glassBottom)*.83,.048,0x594b42);
          for(let object=0;object<3;object++){
            const height=viewHeight*(.12+(object+suite)%3*.069);
            const offset=(object-1)*w*.282*side;
            const hue=[0xbc9f78,0x78694f,0x73847b,0xc1ae8d][(object+suite)%4];
            part(x+span*.073*side+offset,podium+height*.5+.039,.178,w*(.112+object*.029),height,.068,hue);
          }
          if(suite===2)smallPart(x-span*.265,glassBottom+viewHeight*.577,.158,span*.175,viewHeight*.22,.032,0xc3b298);
        }
        glass.push({wall,x,y:glassBottom+(glassHeight-transomHeight)*.5,z:.218,
          width:span-.053,height:glassHeight-transomHeight-.025,depth:.045,tint:retailGlass[suite]});
        glass.push({wall,x,y:glassTop-transomHeight*.5,z:.222,
          width:span-.053,height:transomHeight-.025,depth:.052,tint:transomGlass[suite]});
        part(x,glassTop-transomHeight,.281,span,.076,.104,frame);
        part(x,glassTop-.01,.179,span+.08,.089,.18,0xa89b83);
        if(kit.facade==='shop') {
          const lowerRail=glassBottom+Math.max(.39,glassHeight*.24);
          part(x,lowerRail,.273,span,.051,.068,0x53645b);
        }
        // Full storefronts use a metal rail and asymmetric display framing;
        // workshop transoms are wide and studios split a pair of smaller lights.
        const mullion=kit.facade==='shop'?(suite===1?.22:-.14):0;
        part(x+span*mullion,centerY,.259,.068,glassHeight,.095,frame);
        if(kit.facade==='shop'&&suite===0)part(x-span*.26,centerY,.253,.056,glassHeight,.085,frame);
        if(kit.facade==='shop')part(x,glassBottom+.12,.249,span-.08,.21,.082,kit.bronze);
      }
      for(const side of [-1,1]){
        part(x+side*(span*.5+.045),centerY,.137,.125,glassHeight+.19,.29,frame);
        if(kit.facade==='shop')part(x+side*(span*.5+.08),centerY,.064,.19,glassHeight+.40,.153,trimColor);
      }
      part(x,glassBottom-.047,.16,span+.19,.115,.34,trimColor);
      part(x,glassTop+.041,.12,span+.18,.106,.28,trimColor);
      if(kit.facade!=='shop'&&!serviceBay&&glassTop-base>2.6){
        part(x,glassTop+.15,kit.portico*.44,span+.23,.115,kit.portico,paint);
        part(x,glassTop+.15,kit.portico*.94,span+.21,.073,.071,frame);
      }
    }
  }
  const group=new Group(), inverse=scene.matrixWorld.clone().invert();
  group.name='Survey frontage metal bays and brick street cornices';
  const origin=new Vector3(), scale=new Vector3(), axis=new Vector3(0,1,0), crossbar=new Vector3(1,0,0);
  const transform=new Matrix4(), rotation=new Quaternion(), tilt=new Quaternion(), color=new Color();
  function batch(parts: Part[], material: MeshStandardMaterial | MeshBasicMaterial, name: string) {
    const pane=material instanceof MeshBasicMaterial;
    const mesh=new InstancedMesh(pane?new PlaneGeometry():new BoxGeometry(),material,parts.length);
    if(material instanceof MeshStandardMaterial&&material.map){
      mesh.geometry.setAttribute('tenantSign',
        new InstancedBufferAttribute(Float32Array.from(parts,part=>part.sign??-1),1));
    }
    mesh.name=name;
    for(const [i,{wall,x,y,z,width,height,depth,tint,pitch}] of parts.entries()){
      // Keep the visible glass at the old outward face, recessed behind
      // the rails. The single plane supplies a stable basis for reflection.
      origin.copy(wall.center).addScaledVector(wall.tangent,x).addScaledVector(wall.normal,pane?z+depth*.5:z);
      origin.y+=y;
      rotation.setFromAxisAngle(axis,Math.atan2(wall.normal.x,wall.normal.z));
      if(pitch)rotation.multiply(tilt.setFromAxisAngle(crossbar,pitch));
      mesh.setMatrixAt(i,transform.compose(origin,rotation,scale.set(width,height,depth)).premultiply(inverse));
      if(tint!==undefined)mesh.setColorAt(i,color.setHex(tint));
    }
    mesh.receiveShadow=!pane;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  // Retain the assembled storefront, its stock and its glazing before spending
  // the remainder on narrow drip edges and display slats across distant blocks.
  const proximity=({wall:{center}}:Part)=>Math.min(
    Math.hypot(center.x-1406,center.z-21),Math.hypot(center.x-1409,center.z+52));
  secondary.sort((a,b)=>proximity(a)-proximity(b));
  trim.push(...secondary.slice(0,Math.max(0,corridorTrimTarget-trim.length)));
  batch(trim,frontageMaterial(trim.some(part=>part.sign!==undefined)),'Corridor sills, steel awnings and masonry courses');
  if(glass.length)batch(glass,patchReplicaPaneOptics(new MeshBasicMaterial({transparent:true,depthWrite:false}),night,'retail'),
    'Modulated glass on 8th Street');
  return group;
}
