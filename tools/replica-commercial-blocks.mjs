// Finishes and envelope cuts for the commercial blocks that frame the
// Square, SE 8th and the east side of the Northwest J neighborhood. Volume
// IDs and source keys refer to the pinned survey, including the adjoining
// office and retail roofs. Floor support and door anchors come from it too.
const palettes = {
  limestone: [[.39, 0xa3a096], [.77, 0x88877f], [1, 0x9a9585]],
  slate: [[.26, 0x4d6268], [.74, 0x65767a], [1, 0x505a5e]],
  zinc: [[.30, 0x879194], [.81, 0x697c80], [1, 0x7b8a87]],
  gravel: [[.35, 0xa59c8a], [.71, 0x8c8270], [1, 0xa7a396]],
  green: [[.27, 0x5b7470], [.65, 0x6b8070], [1, 0x606a65]],
  rubber: [[.31, 0x5e6562], [.63, 0x747972], [1, 0x606660]],
  brick: [[.37, 0x735a4c], [.68, 0x8a6f5d], [1, 0x775f53]],
};

// Retain the existing specialized Square, Promenade and Market elevations.
// The revised profiles also shape their rear and side elevations when those
// faces use the general survey wall baker.
const existing = new Map([
  [2542, ['w533179978', 'zinc', 'service racks', 'paired', 3]],
  [2551, ['w799259120', 'rubber', 'cooling terrace', 'display', 2]],
  [2552, ['w799259121', 'slate', '', 'office', 1]],
  [2735, ['w912573718', 'green', 'workshop monitors', 'stalls', 2]],
  [2891, ['w1427720556', 'slate', 'cooling terrace', 'office', 2]],
  [2966, ['MS023113010_124720', 'limestone', 'workshop monitors', 'display', 3]],
  [5529, ['w495337681', 'rubber', 'service racks', 'paired', 2]],
  [5530, ['w495337682', 'green', 'cooling terrace', 'stalls', 2]],
  [5531, ['w896842915', 'zinc', '', 'paired', 1]],
  [5581, ['w912506767', 'slate', 'workshop monitors', 'display', 2]],
]);

export const commercialBlockKits = [
  {id:366,key:'w912511794',style:'clerestory',body:'steel',bodyColor:0x817b71,trim:0xa9a69a,
    frames:0x414d4c,glassTone:0x557077,roof:'standing',roofColor:0x65777a,bay:4.68,floor:3.81,groundHeight:4.34,
    width:.76,glass:.38,plinth:.49,lintel:.22,coping:.35,inset:.26,finish:'zinc',court:'service racks',bays:'paired'},
  {id:368,key:'w912511798',style:'ribbon',body:'brick',bodyColor:0x90634d,trim:0xbbae93,
    frames:0x475153,glassTone:0x536c75,roof:'membrane',roofColor:0x7b7b70,bay:4.14,floor:3.36,groundHeight:4.15,
    width:.80,glass:.51,plinth:.45,lintel:.23,coping:.42,inset:.34,finish:'gravel',court:'cooling terrace',bays:'office'},
  {id:369,key:'w912511799',style:'ribbon',body:'stone',bodyColor:0xaea58e,trim:0xb9b4a2,
    frames:0x414e50,glassTone:0x5a747c,roof:'membrane',roofColor:0x696d64,bay:4.52,floor:3.52,groundHeight:4.51,
    width:.88,glass:.55,plinth:.50,lintel:.25,coping:.48,inset:.37,finish:'rubber',court:'workshop monitors',bays:'office'},
  {id:371,key:'w912511802',style:'display',body:'brick',bodyColor:0x91665a,trim:0xbdaf99,
    frames:0x535747,glassTone:0x587070,roof:'membrane',roofColor:0x8d7666,bay:3.86,floor:3.36,groundHeight:3.94,
    width:.74,glass:.56,plinth:.44,lintel:.22,coping:.36,inset:.29,finish:'brick',court:'cooling terrace',bays:'stalls'},
  {id:1151,key:'w1161492131',style:'display',body:'stone',bodyColor:0xb4a995,trim:0xc1b7a8,
    frames:0x4d5750,glassTone:0x586f71,roof:'membrane',roofColor:0x989588,bay:5.31,floor:3.37,groundHeight:4.77,
    width:.72,glass:.62,plinth:.46,lintel:.22,coping:.44,inset:.32,finish:'limestone',court:'cooling terrace',bays:'display'},
  {id:1158,key:'w1161692842',style:'display',body:'brick',bodyColor:0x975d4e,trim:0xad9b81,
    frames:0x465952,glassTone:0x597672,roof:'standing',roofColor:0x687f72,bay:3.88,floor:3.11,groundHeight:3.84,
    width:.79,glass:.58,plinth:.37,lintel:.20,coping:.31,inset:.29,finish:'green',court:'workshop monitors',bays:'stalls'},
  {id:1160,key:'w1161692845',style:'display',body:'siding',bodyColor:0x8c9a8d,trim:0xb1ab93,
    frames:0x455553,glassTone:0x547078,roof:'standing',roofColor:0x687b80,bay:4.16,floor:3.22,groundHeight:4.17,
    width:.72,glass:.59,plinth:.41,lintel:.19,coping:.32,inset:.25,finish:'zinc',court:'service racks',bays:'paired'},
  {id:1161,key:'w1161692846',style:'display',body:'brick',bodyColor:0x926956,trim:0xbaab99,
    frames:0x4d5550,glassTone:0x5a7578,roof:'membrane',roofColor:0x8b8679,bay:4.38,floor:3.34,groundHeight:3.73,
    width:.76,glass:.61,plinth:.38,lintel:.23,coping:.38,inset:.29,finish:'gravel',court:'cooling terrace',bays:'display'},
  {id:1162,key:'w1161692848',style:'display',body:'stone',bodyColor:0xa5a38f,trim:0xbbb29c,
    frames:0x495657,glassTone:0x526f76,roof:'membrane',roofColor:0x70756d,bay:4.81,floor:3.26,groundHeight:3.87,
    width:.80,glass:.52,plinth:.44,lintel:.18,coping:.37,inset:.29,finish:'rubber',court:'workshop monitors',bays:'stalls'},
  {id:1163,key:'w1161692849',style:'clerestory',body:'steel',bodyColor:0x88958e,trim:0xb4b097,
    frames:0x4b5855,glassTone:0x597178,roof:'standing',roofColor:0x65777b,bay:4.65,floor:3.52,groundHeight:4.41,
    width:.79,glass:.37,plinth:.54,lintel:.20,coping:.34,inset:.27,finish:'slate',court:'service racks',bays:'paired'},
  {id:1601,key:'w211193676',style:'arcade',body:'stone',bodyColor:0xaeaa98,trim:0xc0b59c,
    frames:0x4d5a54,glassTone:0x58737c,roof:'membrane',roofColor:0x969184,bay:6.22,floor:3.36,groundHeight:4.40,
    width:.76,glass:.51,plinth:.48,lintel:.24,coping:.40,inset:.30,finish:'gravel',court:'cooling terrace',bays:'display'},
  {id:1602,key:'w211193677',style:'display',body:'brick',bodyColor:0x986d58,trim:0xb7a98e,
    frames:0x495652,glassTone:0x577176,roof:'standing',roofColor:0x6c7d7a,bay:6.55,floor:3.50,groundHeight:4.64,
    width:.77,glass:.54,plinth:.48,lintel:.25,coping:.45,inset:.34,finish:'green',court:'workshop monitors',bays:'paired'},
].map(kit=>({ ...kit, region:'Commercial approaches', authoredBlock:true,
  compactFarWall:true, relief:kit.bays==='office'?'stair':'paired', roofCourts:3 }));

export function commercialBlockKit(kit) {
  const previous=existing.get(kit.id);
  const treatment=previous?.[0]===kit.key?previous:undefined;
  if(!treatment&&!kit.finish)return kit;
  const [,finish,court,bays,roofCourts]=treatment??[kit.key,kit.finish,kit.court,kit.bays,kit.roofCourts];
  return {...kit,roofCourts,commercialBays:bays,commercialCourt:court,roofFields:palettes[finish]};
}

// Station numbers are anchored in survey coordinates. Intermittent masonry
// piers and ganged storefronts continue across the holes in the exporter
// wall charts, which otherwise restart a visual repeat at every seam.
export function commercialWindow(kind,station,floor) {
  const phase=((station%7)+7)%7;
  if(kind==='paired')return {width:phase===2?.38:phase>4?.93:1.09,offset:phase===2?-.32:0,
    sill:floor===0?.39:.28,height:floor===0?.39:.49,bars:phase>4?[.43,.75]:[.51]};
  if(kind==='office')return {width:phase===1||phase===5?.50:1.08,offset:phase===1?-.31:phase===5?.31:0,
    sill:floor===0?.155:.24,height:floor===0?.64:.56,bars:[.22,.51,.79]};
  if(kind==='stalls')return {width:phase===3?.49:phase===6?.80:1.12,offset:phase===3?.24:0,
    sill:floor===0?.135:.28,height:floor===0?.62:.45,bars:phase<3?[.36,.72]:[.48]};
  return {width:phase===3||phase===6?.57:1.10,offset:phase===3?-.28:phase===6?.25:0,
    sill:floor===0?.103:.27,height:floor===0?.69:.46,bars:phase>4?[.28,.60,.80]:[.31,.67]};
}

const roofRanges=new WeakMap();

function slice(points,coord,limit,sign) {
  if(!Number.isFinite(limit))return points;
  const result=[];
  for(let i=0;i<points.length;i++) {
    const a=points[i],b=points[(i+1)%points.length];
    const da=(coord(a)-limit)*sign,db=(coord(b)-limit)*sign;
    if(da>=0)result.push(a);
    if(da*db<0)result.push(a.clone().lerp(b,da/(da-db)));
  }
  return result;
}

// Clip the existing triangles rather than laying a second coplanar cap over
// them. The waterproofing zones therefore preserve the roof envelope and
// do not incur overdraw, extra materials, or a second draw call for patches.
export function emitCommercialRoof(batch,points,normal,site,fields,roof,cos,sin) {
  const coord=({x,z})=>z*cos-x*sin;
  let range=roofRanges.get(site);
  if(!range) {
    const along=site.rings[0].map(([x,z])=>coord({x,z}));
    range=[Math.min(...along),Math.max(...along)];
    roofRanges.set(site,range);
  }
  const [start,end]=range;
  const step=end-start;
  if(step<2)return false;
  let lower=-Infinity;
  for(let i=0;i<fields.length;i++) {
    const [fraction,color]=fields[i];
    const upper=i===fields.length-1?Infinity:start+step*fraction;
    const clipped=slice(slice(points,coord,lower,1),coord,upper,-1);
    if(clipped.length>=3)batch.emit(clipped,roof.style,color,roof.tint,clipped.map(roof.project),normal);
    lower=upper;
  }
  return true;
}

// Screened plant racks, glazed roof monitors and horizontal cooling units
// use the existing roof well. All visible forms sit below its surveyed rim.
export function emitCommercialCourt(batch,kind,plan,rect,project,w,d) {
  const slab=(l,r,b,t,elevation,color,shade=1)=>batch.emit(rect(l,r,b,t,elevation),'flat',color,shade);
  const block=(l,r,b,t,crown,color)=>{
    const a=rect(l,r,b,t,crown),foot=rect(l,r,b,t,.548);
    batch.emit(a,'flat',color,.98);
    for(const [i,j] of [[0,1],[1,2],[2,3],[3,0]])batch.emit([a[j],a[i],foot[i],foot[j]],'flat',plan.frames,i%2?.87:.70);
  };
  if(kind==='workshop monitors') {
    const wide=w>4.6;
    const pods=batch.far?2:wide?4:3;
    for(let i=0;i<pods;i++) {
      const l=(2*i/pods-1)*w+.19,r=(2*(i+1)/pods-1)*w-.19;
      if(r-l<.4)continue;
      const a=project(l,-d*.73,.475),b=project(r,-d*.73,.475);
      const c=project(r,-d*.24,.069),q=project(l,-d*.24,.069);
      const e=project(l,d*.67,.456),f=project(r,d*.67,.456);
      batch.emit([b,a,q,c],'flat',plan.trim,.88);
      batch.emit([c,q,e,f],batch.far?'far-glass':'glass',plan.glassTone,.94);
      batch.emit([a,e,q],'flat',plan.frames,.74);
      batch.emit([f,b,c],'flat',plan.frames,.82);
    }
    return;
  }
  slab(-w+.09,w-.09,-d*.19,d*.20,.537,kind==='cooling terrace'?0x9a9787:0x9b907e,.88);
  if(kind==='service racks') {
    for(const side of [-1,1]) {
      const row=side*d*.56;
      const l=side<0?-w*.84:-w*.62,r=side<0?w*.45:w*.83;
      block(l,r,row-d*.16,row+d*.16,.12,side<0?0x959a92:0x737f7e);
      for(let i=0;i<3;i++) {
        const x=l+(r-l)*(.20+.27*i);
        slab(x-.063,x+.063,row-d*.13,row+d*.13,.112,0x555e5b,.79);
      }
    }
    return;
  }
  const count=batch.far?2:4;
  for(let i=0;i<count;i++) {
    const l=w*(i*1.43/count-.84),r=l+w*.89/count;
    const z=(i%2===0?-.55:.57)*d;
    block(l,r,z-d*.24,z+d*.24,.165+i*.01,0xa2a39b);
    slab(l+.10,r-.10,z-d*.10,z+d*.10,.154+i*.01,0x53605d,.91);
  }
}
