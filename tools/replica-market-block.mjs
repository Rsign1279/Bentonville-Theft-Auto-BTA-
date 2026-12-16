import { Vector3 } from 'three';

// Addresses on the south side of SE 8th Street. The survey supplies all
// corners, heights, roof planes and door anchors. Finishes are original.
export const marketBlockKits = [
  {id:5581,key:'w912506767',market:'commons',body:'brick',bodyColor:0xa36b54,
    trim:0xc1af92,frames:0x394641,glassTone:0x93a69c,roof:'standing',roofColor:0x51747a,
    floor:4.45,bay:4.85,width:.78,glass:.64,plinth:.48,lintel:.25,coping:.32,inset:.50,
    groundHeight:4.45,roofTreatment:'truss lights',roofCourts:2},
  {id:5528,key:'w495337680',market:'studio',body:'siding',bodyColor:0x75877d,
    trim:0xc3b497,frames:0x3b4c4b,glassTone:0xa8b9b3,roof:'shingle',roofColor:0x5d6366,
    floor:4.24,bay:3.48,width:.71,glass:.53,plinth:.39,lintel:.19,coping:.22,inset:.36,
    groundHeight:4.24,roofTreatment:'long lights'},
  {id:5529,key:'w495337681',market:'service',body:'brick',bodyColor:0x8c5c47,
    trim:0xc0ab8d,frames:0x565e59,glassTone:0x9da79c,roof:'membrane',roofColor:0x777a76,
    floor:3.32,bay:4.86,width:.66,glass:.53,plinth:.42,lintel:.18,coping:.26,inset:.40,
    groundHeight:3.32,roofTreatment:'service bands'},
  {id:5530,key:'w495337682',market:'market',body:'stone',bodyColor:0xb4a38a,
    trim:0xa08b70,frames:0x455b60,glassTone:0xa4b9ba,roof:'standing',roofColor:0x5d7777,
    floor:3.22,bay:4.27,width:.76,glass:.54,plinth:.42,lintel:.22,coping:.34,inset:.43,
    groundHeight:3.84,roofTreatment:'service bands',roofCourts:2},
].map(kit=>({...kit,style:'display',region:kit.id===5581?'8th Street':'8th Street blocks',authoredBlock:true}));

const marketKeys = new Map(marketBlockKits.map(({id,key})=>[id,key]));
export const isMarketBlockSite = site => site?.layer==='buildings'&&typeof site.key==='string'&&marketKeys.get(site.id)===site.key;

const tenancy = [
  {face:0x3e554e,interior:0x464b40,upper:0x342e24,stock:0xba986a},
  {face:0x644a3d,interior:0x6d5242,upper:0x574436,stock:0xc3a27a},
  {face:0x465c67,interior:0x38474b,upper:0x28383e,stock:0x728d8d},
  {face:0x675745,interior:0x585346,upper:0x453c31,stock:0xb4a576},
];
const commonsBays = [
  {width:.83,sill:.04,pier:.96,transom:.20},
  {width:.69,sill:.13,pier:1.06,transom:.27},
  {width:.77,sill:-.01,pier:.92,transom:.23},
  {width:.72,sill:.08,pier:1.02,transom:.19},
];
const commonsShades = [
  {projection:.72,drop:.16,fascia:.14,color:0x4b6761},
  {projection:.84,drop:.18,fascia:.16,color:0x5e6b73},
  {projection:.95,drop:.20,fascia:.18,color:0x796353},
  {projection:.78,drop:.16,fascia:.15,color:0x546157},
];

/** Stock wall triangles are retired by sourceCuts. The front plane is still
 * the original survey face and the display cases and jambs retreat inside it.
 * Visual door separations leave the collision and room doorway untouched. */
export function emitMarketWall(batch,wall,plan,site) {
  const {center,tangent,normal,l,r,low,top,left,right}=wall;
  const at=(u,y,d=0)=>new Vector3(center.x+tangent.x*u+normal.x*d,y,center.z+tangent.z*u+normal.z*d);
  const maps=(u,y,style)=>style==='brick'?[u/1.936,y/.624]:style==='siding'?[u/3.84,y/1.248]:[u*.8,y*.8];
  const facade=(a,b,bottom,upper,d,material,color,shade=1)=>{
    if(b-a<.02||upper-bottom<.025)return;
    const points=[[a,bottom],[b,bottom],[b,upper],[a,upper]];
    batch.emit(points.map(([u,y])=>at(u,y,d)),material,color,shade,points.map(([u,y])=>maps(u,y,material)),normal);
  };
  const masonry=(a,b,y,t,shade)=>facade(a,b,y,t,0,plan.material,plan.bodyColor,shade);
  const surface=(vertices,color,shade=1)=>batch.emit(vertices,'flat',color,shade);
  // Fill the narrow surveyed wedges on uneven ground without lifting the wall.
  const triangle=(a,b,c)=>{
    if(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()<1e-7)return;
    batch.emit([a,b,c],plan.material,plan.bodyColor,1,[a,b,c].map(p=>maps(p.clone().sub(center).dot(tangent),p.y,plan.material)),normal);
  };
  for(const [a,b,c,d] of [[left[0],right[0],at(r,low),at(l,low)],[at(l,top),at(r,top),right[1],left[1]]]){
    triangle(a,b,c);triangle(a,c,d);
  }

  const width=r-l,cap=Math.min(top,site.base+plan.groundHeight),height=cap-low;
  if(height<1.05){masonry(l,r,low,top,1);return;}
  const [ex,ey,ez]=site.door,[nx,nz]=site.normal;
  const doorRun=(ex-center.x)*tangent.x+(ez-center.z)*tangent.z;
  const doorOnWall=nx*normal.x+nz*normal.z>.7&&Math.abs((ex-center.x)*normal.x+(ez-center.z)*normal.z)<1.4;
  // Keep the occupied entrance distinct and centered in the surrounding row.
  const doorHalf=site.width*.5+.22;
  const doorFits=doorOnWall&&doorRun-doorHalf>l+.11&&doorRun+doorHalf<r-.11&&ey+1.9<cap;
  const widths=doorFits?[[l,doorRun-doorHalf],[doorRun+doorHalf,r]]:[[l,r]];
  const commons=plan.market==='commons';
  const detailedCommons=commons&&!batch.far;
  if(doorFits){
    const a=doorRun-doorHalf,b=doorRun+doorHalf,y=Math.max(low,ey),head=Math.min(cap-.18,y+2.50);
    masonry(a,b,low,y,1);masonry(a,b,head,cap,1);
    facade(a,b,y,head,-.09,'glass',0x586e70,1.12);
    facade(a+.09,b-.09,y,Math.min(y+.28,head),-.058,'flat',plan.frames,.94);
    for(const u of [a+.057,doorRun,b-.057])facade(u-.026,u+.026,y,head,-.056,'flat',plan.frames,.91);
    facade(a,b,head-.117,head,-.014,'flat',plan.trim);
  }

  for(const [start,end] of widths) {
    const length=end-start;
    const bays=Math.max(1,Math.round(length/(plan.bay*(batch.far?1.4:1))));
    const period=length/bays;
    for(let i=0;i<bays;i++) {
      const a=start+i*period,b=a+period,index=Math.floor((a-l)/plan.bay);
      const colors=tenancy[(index+site.id)%tenancy.length];
      const commonsBay=detailedCommons?commonsBays[index%commonsBays.length]:undefined;
      const isService=plan.market==='service'&&index%2===0;
      // The commons reads as several tenants behind the original piers. The
      // sightlines pick out alternating broad and narrow displays from 8th.
      const nominalWidth=Math.min(period-.33,period*(isService?.83:plan.width));
      const openWidth=commonsBay&&nominalWidth>=.7?
        Math.max(.7,Math.min(period-.33,period*commonsBay.width)):nominalWidth;
      const q0=(a+b-openWidth)*.5,q1=q0+openWidth;
      const sill=low+(isService?.13:Math.min(.78,Math.max(.31,height*.17)))+(commonsBay?.sill??0);
      const header=cap-(commons?.98:.57);
      if(openWidth<.7||header-sill<.70){masonry(a,b,low,cap,1);continue;}
      const pierLight=commonsBay?.pier??1;
      masonry(a,b,low,sill,1);masonry(a,q0,sill,header,1.04*pierLight);masonry(q1,b,sill,header,.94*pierLight);
      masonry(a,b,header+.23,cap,1);
      facade(q0,q1,header,header+.23,-.018,'flat',plan.trim,1.05);
      facade(a,q0,header,header+.23,.0,plan.material,plan.bodyColor);
      facade(q1,b,header,header+.23,.0,plan.material,plan.bodyColor);
      if(batch.far){
        facade(q0,q1,sill,header,0,'far-glass',isService?0x77776a:0x557178,1.05);
        batch.glazed++;
        continue;
      }

      const d=-plan.inset;
      surface([at(q0,sill),at(q0,sill,d),at(q0,header,d),at(q0,header)],plan.trim,.60);
      surface([at(q1,sill,d),at(q1,sill),at(q1,header),at(q1,header,d)],plan.trim,.43);
      surface([at(q0,sill),at(q1,sill),at(q1,sill,d),at(q0,sill,d)],plan.trim,1.10);
      surface([at(q0,header,d),at(q1,header,d),at(q1,header),at(q0,header)],plan.frames,.74);
      if(isService){
        facade(q0,q1,sill,header,d,'siding',0x857d6c,1.11);
      }else{
        const transom=header-(header-sill)*(commonsBay?.transom??.22);
        facade(q0,q1,sill,transom,d,'flat',colors.interior);
        facade(q0,q1,transom,header,d,'flat',colors.upper);
        if(index%3!==1)facade(q0+openWidth*.23,q1-openWidth*.18,transom-.11,transom-.055,
          d+.075,'flat',index%3===0?0xe2b479:0xbd9c72);
        const lo=sill+(header-sill)*.24,hi=sill+(header-sill)*.50;
        // Store fittings and warm shelves are actual surfaces behind the glass.
        for(const shelf of [lo,hi]) {
          facade(q0+.12,q1-.12,shelf-(detailedCommons?.058:.039),shelf,d+.19,'flat',0xa08666,1.13);
          surface([at(q0+.12,shelf,d+.19),at(q1-.12,shelf,d+.19),at(q1-.12,shelf,d),at(q0+.12,shelf,d)],0x947657);
        }
        for(let item=0;item<4;item++){
          const u=q0+openWidth*(.15+.20*item),base=item%2?hi:lo;
          const right=u+openWidth*.105, top=base+(header-sill)*(.09+(i+item)%3*.026);
          const tint=item%2?colors.stock:colors.face;
          facade(u,right,base,top,d+.16,'flat',tint,1.22);
          surface([at(u,top,d+.16),at(right,top,d+.16),at(right,top,d+.06),at(u,top,d+.06)],tint,1.35);
          surface([at(right,base,d+.16),at(right,base,d+.06),at(right,top,d+.06),at(right,top,d+.16)],tint,.81);
        }
        facade(q0,q1,sill,header,-.13,'display-glass',detailedCommons?0x87a19e:plan.glassTone,.80+index%3*.08);
        batch.glazed++;
        const asymmetry=[.47,.58,.50,.43][index%4];
        const halfStile=detailedCommons?.060:.042;
        for(const u of [q0+openWidth*asymmetry,q0+.049,q1-.049]){
          facade(Math.max(q0,u-halfStile),Math.min(q1,u+halfStile),sill,header,-.087,'flat',colors.face,1.05);
        }
        const transomRail=detailedCommons?.061:.044;
        facade(q0,q1,transom-transomRail,transom+transomRail,-.078,'flat',colors.face,1.06);
        facade(q0,q1,sill,sill+(detailedCommons?.086:.069),-.079,'flat',colors.face,1.02);
      }
      // Folding metal rain cover follows the whole storefront, while the
      // sill and masonry piers remain inside the perimeter. No columns are
      // placed in the public approach.
      if(commons&&low+3.24<cap&&header+.35>site.door[1]+2.47&&normal.z<-.82){
        const y=header+.35, outer=y-.25, projection=.92;
        surface([at(a+.035,outer,projection),at(b-.035,outer,projection),at(b-.035,y,0),at(a+.035,y,0)],colors.face,1.12);
        facade(a+.035,b-.035,outer-.103,outer,projection,'flat',colors.face,.99);
        surface([at(a+.035,y-.073,0),at(b-.035,y-.073,0),at(b-.035,outer-.103,projection),
          at(a+.035,outer-.103,projection)],0x8f836c,.73);
      }else if(detailedCommons&&normal.x<-.90&&(!doorOnWall||doorFits)){
        // The west wall fronts Southeast H. Its separate metal shades leave
        // the piers exposed and keep the public approach clear of posts.
        const shade=commonsShades[(i+Math.floor(start-l))%commonsShades.length];
        const left=Math.max(a+.09,q0-.12),right=Math.min(b-.09,q1+.12);
        const clearance=Math.max(low,ey)+2.55;
        const wallTop=Math.max(header+.51,clearance+shade.drop+shade.fascia);
        if(right-left>.50&&wallTop<=cap-.16){
          const frontTop=wallTop-shade.drop,frontBase=frontTop-shade.fascia;
          const {projection,color}=shade;
          surface([at(left,frontTop,projection),at(right,frontTop,projection),at(right,wallTop),at(left,wallTop)],color,1.12);
          facade(left,right,frontBase,frontTop,projection,'flat',color,1.05);
          surface([at(left,wallTop-.072),at(right,wallTop-.072),at(right,frontBase,projection),
            at(left,frontBase,projection)],0x75685a,.71);
        }
      }
    }
  }
  if(top-cap>.19){
    // Broad, dark transoms read above the ground-floor glazing at the taller
    // corner shop. Other volumes carry their own original low profiles.
    const band=Math.min(.51,(top-cap)*.31),base=cap+(top-cap)*.33;
    masonry(l,r,cap,base,.98);masonry(l,r,base+band,top,1.06);
    facade(l+.13,r-.13,base,base+band,0,'flat',plan.frames,.92);
    facade(l,r,top-.15,top,.011,'flat',plan.trim);
  }else facade(l,r,top-.13,top,.011,'flat',plan.trim);
}
