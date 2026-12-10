// Round three, Package C: the places outside the arts district. Crystal
// Bridges entry (stone sign, lit bollards, an art trail of six original abstract
// sculptures), the Coler trailhead (kiosk, coffee cabin, start ramp, jumps,
// berms, skinnies, rock gardens, tents), Greenway furniture (wayfinding blades,
// mile posts, repair stands, benches, crossing beacons, a mural wall), the Walton
// Blvd strip (fuel canopy, feed store, tire shop, truck lot, chapel, pole signs,
// welcome monument) and Main Street (wider walks, tree grates, planters, racks,
// lamp banners, plaques, a mural).
import {frame,type Frame,type Kit,type Vec3} from './kit';
import type {BuildContext} from './arts';
import {awayFromWalton,beside,coler,greenwayCrossings,greenwayItems,greenwaySpot,mainBlades,mainStreet,museum,walton} from './layout';
import {bench,bikeRack,bollard,boulder,concrete,darkTimber,galv,lightPole,limestone,picnicTable,planter,steel,timber,warm,warmWhite} from './props';

const dirt=0x9c7a52,dirtTop=0xb08a5e,corten=0x8b4a2b,stainless=0xc9ced0;

// ---------------------------------------------------------------------------
// Museum entry and art trail.
export function buildMuseum(k:Kit,c:BuildContext){
  const g=c.ground,s=museum.stone,f=frame(s.x,g(s.x,s.z),s.z,s.yaw);
  k.box('matte',0,.12,0,5.8,.24,1.5,0xa8a090,f);
  k.box('matte',0,.85,0,5.2,1.3,1.0,limestone,f,{top:0xd9d0bc});
  for(let i=0;i<4;i++)k.box('matte',-2.6+i*1.73,.85,.505,.02,1.3,.02,0xb3a991,f);
  k.panelIn(f,c.atlas.cell('museum-stone'),0,.88,.515,4.9,1.22,0,.35);
  {const [bx,,bz]=lp(f,0,0,1.6);k.patch(bx,bz,6.4,1.8,s.yaw,0x4a3a2c,g,.06,3)}
  for(let i=0;i<7;i++){const [x,,z]=lp(f,-2.7+i*.9,0,1.6+((i*5)%3-1)*.25);k.sphere('matte',x,g(x,z)+.25,z,.36+((i*3)%4)*.05,[0x55703f,0x6a7f44,0x4e6a3c][i%3],4,7,.75)}
  for(const sx of [-1.8,1.8]){const [x,,z]=lp(f,sx,0,2.4);k.box('lit',x,g(x,z)+.08,z,.3,.12,.2,0x6c6a64,undefined,{night:warmWhite})}
  // Lit bollards along the entry walks.
  k.at(2,()=>{for(const [x,z] of museum.bollards)bollard(k,x,g(x,z),z)});
  // The art trail: six original abstract pieces on concrete plinths.
  for(const sc of museum.sculptures)k.at(2,()=>sculpture(k,c,sc.x,sc.z,sc.kind));
}

function sculpture(k:Kit,c:BuildContext,x:number,z:number,kind:typeof museum.sculptures[number]['kind']){
  const y=c.ground(x,z);
  k.box('matte',x,y+.25,z,2.2,.5,2.2,0xc2bcb0,undefined,{top:0xcfc9bc});
  const b=y+.5;
  if(kind==='loop'){
    const r=1.55,n=24,at=(i:number):Vec3=>[x+Math.sin(i/n*Math.PI*2)*r*.15,b+r+.1-Math.cos(i/n*Math.PI*2)*r,z+Math.sin(i/n*Math.PI*2)*r];
    for(let i=0;i<n;i++)k.bar('sheen',at(i),at(i+1),.26,stainless,undefined,8);
  }else if(kind==='cairn'){
    let yy=b;
    [[.95,.5],[.8,.45],[.72,.42],[.55,.38],[.46,.34],[.33,.3]].forEach(([r,h],i)=>{
      k.sphere('matte',x+((i*7)%3-1)*.06,yy+h*.5,z+((i*5)%3-1)*.05,r,[0xbfb39b,0xa89c86,0xcfc5ae,0x9e9381][i%4],5,9,h/r*.58);yy+=h*.92;
    });
  }else if(kind==='spheres'){
    k.sphere('sheen',x-.35,b+.7,z+.2,.7,0xdfe4e6,8,14);
    k.sphere('sheen',x+.55,b+.45,z-.35,.45,0xdfe4e6,7,12);
    k.sphere('sheen',x+.2,b+1.62,z-.05,.33,0xdfe4e6,6,12);
  }else if(kind==='arch'){
    const n=14,at=(i:number,o:number):Vec3=>[x+Math.cos(Math.PI*i/n)*(1.1+o),b+Math.sin(Math.PI*i/n)*(2.6+o),z];
    for(const o of [-.12,.12])for(let i=0;i<n;i++)k.bar('matte',at(i,o),at(i+1,o),.18,0x9b7650,undefined,4);
    for(let i=0;i<=n;i+=2)k.bar('matte',at(i,-.14),at(i,.14),.1,0x6b4f35,undefined,4);
  }else if(kind==='blades'){
    for(let i=0;i<4;i++){
      const f=frame(x-.75+i*.5,b,z+((i*3)%4-1.5)*.18,.35+i*.22);
      k.box('matte',0,1.1+i*.35,0,.06,2.2+i*.7,.95-i*.08,corten,f,{pitch:(i%2?.06:-.05)});
    }
  }else{
    // A (2,3) torus knot of painted tube.
    const n=72,at=(i:number):Vec3=>{
      const t=i/n*Math.PI*2,r=.62+.28*Math.cos(3*t);
      return [x+r*Math.cos(2*t),b+1.25+.28*Math.sin(3*t)+r*Math.sin(2*t)*.55,z+r*Math.sin(2*t)];
    };
    for(let i=0;i<n;i++)k.bar('matte',at(i),at(i+1),.17,0xc8352c,undefined,6);
  }
  k.at(3,()=>{
    const px=x+1.4,pz=z+1.3;
    k.box('matte',px,y+.4,pz,.08,.8,.08,steel);
    k.panel(c.atlas.cell('art-plaque'),px,y+.86,pz+.05,.5,.25,0,0,-.5);
  });
}

// ---------------------------------------------------------------------------
// Coler trailhead.
export function buildColer(k:Kit,c:BuildContext){
  const g=c.ground;
  // Gravel lot with log wheel stops and a post-and-rail edge.
  const lot=coler.lot,lx=(lot.x0+lot.x1)/2,lz=(lot.z0+lot.z1)/2;
  k.patch(lx,lz,lot.x1-lot.x0,lot.z1-lot.z0,0,0xa69a83,g,.045,3);
  k.patch(-986,1018,4,16,0,0xa69a83,g,.045,3);
  k.patch(-990,1004,26,5,.35,0xa69a83,g,.045,3);
  k.at(2,()=>{
    for(let i=0;i<11;i++){const x=lot.x0+1.6+i*3;k.bar('matte',[x-.9,g(x,lot.z0+.8)+.12,lot.z0+.8],[x+.9,g(x,lot.z0+.8)+.12,lot.z0+.8],.24,0x6b5038,undefined,6)}
    for(const z of [lot.z1+.4])for(let x=lot.x0;x<=lot.x1;x+=2.6){
      const y=g(x,z);k.box('matte',x,y+.45,z,.16,.9,.16,darkTimber);
      if(x+2.6<=lot.x1)k.box('matte',x+1.3,y+.7,z,2.6,.12,.1,timber);
    }
  });
  kiosk(k,c);cabin(k,c);startRamp(k,c);
  // Wayfinding blade and the lot's P sign.
  {
    const b=coler.blade,f=frame(b.x,g(b.x,b.z),b.z,b.yaw);
    k.box('matte',0,1.6,0,.2,3.2,.2,0x6b4c32,f);
    k.box('matte',0,2.35,0,.62,1.15,.08,0x5b3f2a,f);
    k.panelIn(f,c.atlas.cell('blade-coler'),0,2.35,.045,.58,1.08,0,.25);
    k.panelIn(f,c.atlas.cell('blade-coler'),0,2.35,-.045,.58,1.08,Math.PI,.25);
    k.box('matte',0,3.0,0,.7,.08,.14,0x4a3524,f);
    const p=coler.lotSign,pf=frame(p.x,g(p.x,p.z),p.z,p.yaw);
    k.box('matte',0,1.2,0,.1,2.4,.1,galv,pf);
    k.box('matte',0,2.1,-.03,.72,.72,.04,0xdfe3e6,pf);
    k.panelIn(pf,c.atlas.cell('lot-p'),0,2.1,.0,.66,.66,0,.3);
  }
  k.at(2,()=>{for(let i=0;i<3;i++){const x=-993+i*1.5;bikeRack(k,x,g(x,1013.5),1013.5,0)}});
  // Trail features in the band beside the loop (never on its centre line).
  const line=[{x:-963,z:965},{x:-1030,z:984},{x:-1100,z:1040}];
  const feat=(i:number,t:number,off:number)=>{const p=beside(line[i],line[i+1],t,off);return {...p,y:g(p.x,p.z)}};
  for(const [t,h] of [[.24,.85],[.4,1.0]] as const)k.at(2,()=>tabletop(k,feat(0,t,5.2),h));
  k.at(2,()=>berm(k,feat(0,.72,5.7)));
  k.at(2,()=>rockGarden(k,feat(0,.56,4.6),3));
  k.at(3,()=>rockGarden(k,feat(1,.45,5.4),10));
  k.at(2,()=>skinny(k,feat(0,.3,-5.0),.6));
  for(const [t,off,h] of [[.25,-5.2,.55],[.6,-5.0,.65]] as const)k.at(2,()=>skinny(k,feat(1,t,off),h));
  // A wayfinding blade where the loop leaves the trailhead, facing riders coming in.
  {
    const p=feat(0,.075,3.3),f=frame(p.x,p.y,p.z,p.yaw+Math.PI);
    k.box('matte',0,1.6,0,.2,3.2,.2,0x6b4c32,f);
    k.box('matte',0,2.35,0,.62,1.15,.08,0x5b3f2a,f);
    k.panelIn(f,c.atlas.cell('blade-coler'),0,2.35,.045,.58,1.08,0,.25);
    k.panelIn(f,c.atlas.cell('blade-coler'),0,2.35,-.045,.58,1.08,Math.PI,.25);
    k.box('matte',0,3.0,0,.7,.08,.14,0x4a3524,f);
  }
  // Tents by the lot.
  k.at(3,()=>{
    [[-1032,1052,0xd9822b],[-1024,1047,0x3f7a5a],[-1033,1040,0x2f6a8f]].forEach(([x,z,col],i)=>{
      const tf=frame(x,g(x,z),z,.4+i*.7+Math.PI/2);
      for(const s of [-1,1])k.box('matte',0,.66,s*.5,2.5,.05,1.55,col,tf,{pitch:-s*.9});
    });
  });
}

function kiosk(k:Kit,c:BuildContext){
  const {x,z,yaw}=coler.kiosk,f=frame(x,c.ground(x,z),z,yaw);
  for(const s of [-1,1])k.box('matte',s*1.55,1.6,0,.26,3.2,.26,darkTimber,f);
  k.box('matte',0,1.55,0,2.9,2.1,.14,0x4a3a2a,f);
  k.panelIn(f,c.atlas.cell('coler-map'),0,1.45,.08,2.6,1.95,0,.25);
  k.panelIn(f,c.atlas.cell('trail-rules'),0,1.55,-.08,1.4,1.4,Math.PI,.1);
  k.box('matte',0,2.85,.02,3.2,.62,.18,0x2f4a3a,f);
  k.panelIn(f,c.atlas.cell('coler-kiosk'),0,2.85,.115,3.0,.6,0,.6);
  for(const s of [-1,1])k.box('matte',0,3.45,s*.48,3.8,.08,1.15,0x5b4636,f,{pitch:-s*.55});
  k.box('matte',0,3.72,0,3.8,.1,.12,0x3e2f22,f);
  k.box('lit',0,3.15,.42,1.6,.06,.12,0x5a5650,f,{night:warmWhite});
  k.patch(x,z,5,4,yaw,0x8f826c,c.ground,.05,3);
}

function cabin(k:Kit,c:BuildContext){
  const {x,z,yaw}=coler.cabin,y=c.ground(x,z),f=frame(x,y,z,yaw),W=7.6,D=5.6,wall=3.1;
  k.box('matte',0,.25,0,W+.3,.5,D+.3,0x7d7466,f);
  // Log walls: stacked rounded courses.
  for(let i=0;i<9;i++){
    const yy=.5+i*.29+.14,col=i%2?0x7a5638:0x6e4d32;
    k.box('matte',0,yy,D/2,W,.28,.22,col,f);k.box('matte',0,yy,-D/2,W,.28,.22,col,f);
    k.box('matte',W/2,yy,0,.22,.28,D,col,f);k.box('matte',-W/2,yy,0,.22,.28,D,col,f);
  }
  k.box('matte',0,wall/2+.25,0,W-.3,wall-.5,D-.3,0x5e4630,f);
  // Gable roof along the cabin's length, with a porch roof over the front deck.
  const roofY=wall+.55,rise=1.4;
  for(const s of [-1,1])k.box('matte',0,roofY+rise/2,s*(D/4+.2),W+1,.16,D/2+1.2,0x3d4a3e,f,{pitch:-s*Math.atan2(rise,D/2+.4)});
  for(const s of [-1,1]){
    const a=lp(f,s*W/2,roofY-.1,-D/2),b=lp(f,s*W/2,roofY-.1,D/2),t=lp(f,s*W/2,roofY+rise,0);
    k.quad('matte',a,b,t,t,0x6e4d32);k.quad('matte',b,a,t,t,0x6e4d32);
  }
  k.box('matte',0,.32,D/2+1.2,W,.14,2.4,0x6b5038,f);
  for(const sx of [-1,1])k.box('matte',sx*(W/2-.2),1.5,D/2+2.3,.2,2.6,.2,darkTimber,f);
  k.box('matte',0,2.86,D/2+1.3,W+.4,.12,2.7,0x3d4a3e,f,{pitch:-.18});
  // Windows (lit at night), door, sign and menu.
  for(const sx of [-2.4,2.4])k.box('lit',sx,1.75,D/2+.13,1.5,1.0,.05,0x2f3a3a,f,{night:0xffc987});
  k.box('matte',0,1.25,D/2+.13,1.0,2.0,.06,0x3a2a1e,f);
  k.panelIn(f,c.atlas.cell('creekside-coffee'),0,2.42,D/2+2.43,3.6,.9,0,.8);
  k.box('matte',0,2.42,D/2+2.39,3.8,1.0,.06,0x3a2a20,f);
  k.at(2,()=>{
    picnicTable(k,...wp(f,-2.2,0,D/2+4.2),yaw);picnicTable(k,...wp(f,2.3,0,D/2+4.4),yaw+.2);
    k.box('matte',2.6,1.7,D/2+.2,.08,2.2,.08,steel,f);
    k.cyl('matte',...wp(f,W/2-.8,roofY+.4,-D/4),.1,1.6,0x2a2a2a,undefined,6);
  });
  k.patch(...pz(f,0,D/2+4),W+3,5,yaw,0x9b8e78,c.ground,.05,3);
}
function lp(f:Frame,x:number,y:number,z:number):Vec3{const s=Math.sin(f.yaw),c=Math.cos(f.yaw);return [f.x+x*c+z*s,f.y+y,f.z-x*s+z*c]}
function wp(f:Frame,x:number,y:number,z:number):[number,number,number]{const [a,b,c]=lp(f,x,y,z);return [a,b,c]}
function pz(f:Frame,x:number,z:number):[number,number]{const [a,,c]=lp(f,x,0,z);return [a,c]}

function startRamp(k:Kit,c:BuildContext){
  const {x,z,yaw}=coler.ramp,f=frame(x,c.ground(x,z),z,yaw);
  // Platform at the back (local -z), ramp running down to local +z.
  k.box('matte',0,2.3,-2.0,1.8,.14,1.6,0x8a6a48,f);
  for(const sx of [-.8,.8])for(const sz of [-2.7,-1.3])k.box('matte',sx,1.15,sz,.16,2.3,.16,darkTimber,f);
  for(const sx of [-.85,.85])k.box('matte',sx,2.8,-2.0,.08,1.0,1.6,darkTimber,f);
  k.box('matte',0,2.8,-2.75,1.8,1.0,.08,darkTimber,f);
  k.panelIn(f,c.atlas.cell('start-ramp'),0,2.95,-2.7,1.6,.4,0,.2);
  const len=Math.hypot(4,2.3),pitch=Math.atan2(2.3,4);
  k.box('matte',0,1.15,.75,1.6,.12,len,0xa17c52,f,{pitch:-pitch});
  for(let i=1;i<5;i++)k.box('matte',0,2.3-i*.46+.08,-1.2+i*.8,1.6,.04,.08,0x6b4f35,f);
  for(const sx of [-.7,.7])k.box('matte',sx,.55,.4,.12,1.1,.12,darkTimber,f);
}

function tabletop(k:Kit,p:{x:number;z:number;y:number;yaw:number},h:number){
  const f=frame(p.x,p.y,p.z,p.yaw);
  k.box('matte',0,h/2,0,2.0,h,1.4,dirt,f,{top:dirtTop});
  k.box('matte',0,h/2-.05,-1.15,2.0,.2,1.6,dirt,f,{pitch:Math.atan2(h,1.5),top:dirtTop});
  k.box('matte',0,h/2-.05,1.25,2.0,.2,1.9,dirt,f,{pitch:-Math.atan2(h,1.9),top:dirtTop});
  k.box('matte',0,h*.42,0,2.2,h*.84,3.6,0x7a5d40,f);
}
function berm(k:Kit,p:{x:number;z:number;y:number;yaw:number}){
  const f=frame(p.x,p.y,p.z,p.yaw+Math.PI/2);
  k.box('matte',0,.45,0,5.4,.2,1.8,dirtTop,f,{pitch:-.55});
  k.box('matte',0,.35,.35,5.4,.7,1.0,dirt,f);
}
function rockGarden(k:Kit,p:{x:number;z:number;y:number},seed:number){
  for(let i=0;i<9;i++){
    const a=i*2.4+seed,r=.45+((i*seed)%5)*.12,d=.3+((i*3)%4)*.3;
    boulder(k,p.x+Math.cos(a)*d,p.y,p.z+Math.sin(a)*d,r,i+seed,[0xa59d8d,0x8f8879,0xb5ad9b][i%3]);
  }
}
function skinny(k:Kit,p:{x:number;z:number;y:number;yaw:number},h:number){
  const f=frame(p.x,p.y,p.z,p.yaw);
  k.box('matte',0,h,0,.32,.08,4.4,0x9b7650,f);
  for(const z of [-2,-.7,.7,2])k.box('matte',0,h/2,z,.12,h,.12,darkTimber,f);
  for(const s of [-1,1])k.box('matte',0,h/2-.05,s*2.6,.3,.06,1.0,0x8a6a48,f,{pitch:s*Math.atan2(h,1)});
}

// ---------------------------------------------------------------------------
// Greenway furniture.
export function buildGreenway(k:Kit,c:BuildContext){
  const g=c.ground;
  // Zebra bands where the trail crosses a street: bars along the street, spaced across it.
  for(const x of greenwayCrossings){
    const nx=-x.uz,nz=x.ux,across=x.tx*nx+x.tz*nz,yaw=Math.atan2(x.ux,x.uz);
    if(Math.abs(across)<.35)continue;
    for(let s=-x.width/2+.55;s<=x.width/2-.5;s+=1.05){
      const t=s/across,px=x.x+x.tx*t,pz=x.z+x.tz*t;
      k.patch(px,pz,.5,4.2,yaw,0xe9e4d6,g,.035,6);
    }
  }
  for(const [i,t,off,kind,cell] of greenwayItems){
    const p=greenwaySpot(i,t,off),y=g(p.x,p.z),face=p.yaw+Math.sign(off)*Math.PI/2;
    if(kind==='blade'){
      const f=frame(p.x,y,p.z,p.yaw+Math.PI);
      k.box('matte',0,1.6,0,.2,3.2,.2,0x6b4c32,f);
      k.box('matte',0,2.35,0,.62,1.15,.08,0x5b3f2a,f);
      k.panelIn(f,c.atlas.cell(cell!),0,2.35,.045,.58,1.08,0,.25);
      k.panelIn(f,c.atlas.cell(cell!),0,2.35,-.045,.58,1.08,Math.PI,.25);
      k.box('matte',0,3.0,0,.7,.08,.14,0x4a3524,f);
    }else if(kind==='bench'){
      k.at(2,()=>{bench(k,p.x,y,p.z,face);k.patch(p.x,p.z,2.6,1.6,face,0xa49a88,g,.05,3)});
    }else if(kind==='repair'){
      k.at(2,()=>{
        const f=frame(p.x,y,p.z,face);
        k.box('matte',0,.04,0,.5,.08,.5,steel,f);
        k.box('sheen',0,.75,0,.1,1.5,.1,0x2f6a8f,f);
        k.bar('sheen',[0,1.4,0],[0,1.5,.55],.06,galv,f,5);
        k.box('sheen',.3,.45,.1,.12,.9,.12,0xc8352c,f);
        k.panelIn(f,c.atlas.cell('bike-fix'),0,1.05,.06,.6,.2,0,0);
        k.patch(p.x,p.z,2,2,face,0xa49a88,g,.05,3);
      });
    }else if(kind==='mile'){
      const f=frame(p.x,y,p.z,face);
      k.box('matte',0,.55,0,.3,1.1,.3,0x5b3f2a,f,{top:0x4a3524});
      k.panelIn(f,c.atlas.cell(cell!),0,.72,.155,.26,.7,0,.1);
      k.panelIn(f,c.atlas.cell(cell!),0,.72,-.155,.26,.7,Math.PI,.1);
    }else if(kind==='beacon'){
      // Faces riders approaching the crossing on this side.
      const toward=off>0?p.yaw+Math.PI:p.yaw,f=frame(p.x,y,p.z,toward);
      k.cyl('matte',p.x,y,p.z,.07,3.3,0x8d9294,undefined,8);
      k.box('matte',0,2.2,.09,.06,.06,.06,0x8d9294,f);
      k.panelIn(f,c.atlas.cell('trail-xing'),0,2.15,.13,.72,.72,0,.15);
      k.box('matte',0,3.0,.08,.9,.16,.12,0x1d1f20,f);
      for(const s of [-1,1]){
        k.box('matte',s*.32,3.0,.16,.26,.26,.12,0x1d1f20,f);
        k.box('blink',s*.32,3.0,.23,.2,.2,.04,0xffb12a,f);
      }
      k.box('matte',0,1.05,.08,.14,.22,.12,0xe9c41a,f);
    }else if(kind==='mural'){
      const f=frame(p.x,y,p.z,face+Math.PI);
      // The wall stands with its painted face toward the trail.
      k.box('matte',0,1.7,0,9,3.4,.32,0xb4ab9c,f);
      k.box('matte',0,3.48,0,9.3,.16,.44,0xc9c1b2,f);
      k.box('matte',0,.12,0,9.2,.24,.5,0x9a917f,f);
      k.panelIn(f,c.atlas.cell(cell!),0,1.82,-.165,8.7,3.25,Math.PI,0);
      k.panelIn(f,c.atlas.cell('mural-hills'),0,1.82,.165,8.7,3.25,0,0);
    }
  }
}

// ---------------------------------------------------------------------------
// Walton Blvd / US-71B strip.
export function buildWalton(k:Kit,c:BuildContext){
  const g=c.ground;
  fuelStation(k,c);feedStore(k,c);tireShop(k,c);truckCorral(k,c);chapel(k,c);storage(k,c);
  for(const [x,z,cell] of walton.poles)poleSign(k,c,x,z,cell);
  // Welcome monument (city name only).
  const m=walton.monument,f=frame(m.x,g(m.x,m.z),m.z,m.yaw);
  k.box('matte',0,.2,0,7.0,.4,1.8,0xa59d8d,f);
  k.box('matte',0,1.35,0,6.4,1.9,1.1,0xc9bfa8,f,{top:0xd8cfba});
  for(const s of [-1,1])k.box('matte',s*3.35,1.5,0,.6,2.6,1.3,0xb3a68c,f,{top:0xc4b8a0});
  k.panelIn(f,c.atlas.cell('welcome'),0,1.36,.56,6.0,1.875,0,.45);
  k.patch(m.x,m.z,8.4,3.4,m.yaw,0x4a3a2c,g,.055,3);
  for(let i=0;i<9;i++){const [x,,z]=lp(f,-3.6+i*.9,0,1.35+((i%2)*.3));k.sphere('matte',x,g(x,z)+.22,z,.32,[0xc8352c,0xe7a1b0,0x5d7a42,0xf2c14e][i%4],4,7,.8)}
  for(const s of [-1,1]){const [x,,z]=lp(f,s*2,0,1.7);k.box('lit',x,g(x,z)+.08,z,.3,.12,.2,0x6c6a64,undefined,{night:warmWhite})}
}

function poleSign(k:Kit,c:BuildContext,x:number,z:number,cell:string){
  const y=c.ground(x,z),fuel=cell==='ozark-fuel';
  k.cyl('matte',x,y,z,.24,9,0x5d6366,undefined,10);
  k.box('matte',x,y+.2,z,1,.4,1,0x8d887e);
  const top=fuel?8.2:7.6,f=frame(x,y,z,Math.PI/2);
  k.box('matte',0,top,0,4.2,1.25,.4,0x1d1f20,f);
  for(const s of [-1,1])k.panelIn(f,c.atlas.cell(cell),0,top,s*.21,4.0,1.0,s>0?0:Math.PI,1);
  if(fuel){
    k.box('matte',0,6.3,0,2.2,2.6,.36,0x1d1f20,f);
    for(const s of [-1,1])k.panelIn(f,c.atlas.cell('fuel-prices'),0,6.3,s*.19,2.0,2.5,s>0?0:Math.PI,.9);
  }
  k.box('matte',0,top+.72,0,4.4,.14,.5,0x5d6366,f);
}

function fuelStation(k:Kit,c:BuildContext){
  const g=c.ground,s=walton.fuel,y=g(s.x,s.z),dir=awayFromWalton(s.x);
  // Forecourt from the kerb (x -369 west, -351 east) out past the kiosk.
  const kerb=dir<0?-369:-351,far=s.x+dir*15,fx=(kerb+far)/2;
  k.patch(fx,s.z+.5,Math.abs(far-kerb),25,0,0x9b9a95,g,.05,4);
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=s.x+sx*5.2,z=s.z+sz*3.4;
    k.box('matte',x,y+s.h/2,z,.45,s.h,.45,0xe8e6e0);
    k.box('matte',x,y+.5,z,.6,1,.6,0x1e4a3c);
  }
  // Canopy roof: white fascia with a green band, lit underside.
  const top=y+s.h;
  k.box('matte',s.x,top+.45,s.z,s.w,.9,s.d,0xf2f0ea,undefined,{top:0xd8d6d0});
  k.box('matte',s.x,top+.2,s.z,s.w+.04,.22,s.d+.04,0x1e4a3c);
  k.box('lit',s.x,top-.02,s.z,s.w-.6,.04,s.d-.6,0xd9d8d2,undefined,{night:0xfff4dc});
  k.panel(c.atlas.cell('ozark-fuel'),s.x-dir*(s.w/2+.03),top+.55,s.z,3.4,.85,-dir*Math.PI/2,1);
  k.panel(c.atlas.cell('ozark-fuel'),s.x,top+.55,s.z+s.d/2+.03,3.4,.85,0,1);
  k.panel(c.atlas.cell('ozark-fuel'),s.x,top+.55,s.z-s.d/2-.03,3.4,.85,Math.PI,1);
  c.light(s.x-2.6,s.z,s.h,0xfff1d6);c.light(s.x+2.6,s.z,s.h,0xfff1d6);
  // Pump islands with two pumps each and yellow guard posts.
  for(const sx of [-1,1]){
    const x=s.x+sx*2.6;
    k.box('matte',x,y+.1,s.z,1.2,.2,4.4,0xb9b4a8);
    for(const sz of [-1,1]){
      const z=s.z+sz*1.05,f=frame(x,y+.2,z,Math.PI/2);
      k.box('sheen',0,.75,0,.55,1.5,.9,0xe8e6e0,f);
      k.box('matte',0,1.15,0,.57,.4,.92,0x1e4a3c,f);
      k.box('lit',0,1.05,.46,.3,.22,.02,0x283432,f,{night:0x9fe0c8});
      k.box('lit',0,1.05,-.46,.3,.22,.02,0x283432,f,{night:0x9fe0c8});
      k.box('matte',.32,.9,0,.08,.5,.08,0x1d1f20,f);
    }
    for(const sz of [-1,1])k.cyl('matte',x,y+.2,s.z+sz*2.05,.09,.95,0xf0c419,undefined,6);
  }
  // Kiosk shop with a glass front toward the pumps.
  // Kiosk shop behind the pumps, glass front toward them (toward Walton).
  const kx=s.x+dir*11,kz=s.z+1,fr=kx-dir*3;
  k.box('matte',kx,y+1.8,kz,6,3.6,8,0xd9d2c3);
  k.box('matte',kx,y+3.75,kz,6.4,.3,8.4,0x1e4a3c);
  k.box('lit',fr-dir*.02,y+1.5,kz,.06,2.2,6,0x3a4a50,undefined,{night:0xfff0cf});
  for(let i=0;i<5;i++)k.box('matte',fr-dir*.06,y+1.5,kz-3+i*1.5,.06,2.3,.08,0x2a2c2d);
  k.box('matte',fr-dir*.08,y+3.1,kz,.08,.6,5.6,0x1e4a3c);
  k.panel(c.atlas.cell('ozark-fuel'),fr-dir*.13,y+3.1,kz,2.3,.58,-dir*Math.PI/2,1);
  k.at(2,()=>{
    k.box('matte',fr-dir*.6,y+.5,kz+3.4,.9,1,.7,0x2f5aa8);
    k.box('matte',fr-dir*.6,y+.6,kz-3.3,.7,1.2,.7,0xd9d8d2);
  });
}

function feedStore(k:Kit,c:BuildContext){
  const s=walton.feed,y=c.ground(s.x,s.z),f=frame(s.x,y,s.z,Math.PI/2),W=s.d,D=s.w,wall=4.4;
  // local x along the frontage (world z), local +z faces Walton (world +x).
  k.patch(s.x+4.5,s.z,6,s.d+4,0,0x9f9886,c.ground,.05,3);
  k.box('matte',0,wall/2,0,W,wall,D,0x8f3a2a,f);
  for(let i=0;i<Math.floor(W/.6);i++)k.box('matte',-W/2+.3+i*.6,wall/2,D/2+.02,.06,wall,.04,0x7c3224,f);
  const rise=2.0;
  for(const sd of [-1,1])k.box('matte',0,wall+rise/2,sd*D/4,W+.6,.14,D/2+.8,0x8c9294,f,{pitch:-sd*Math.atan2(rise,D/2)});
  for(const sx of [-1,1]){
    const a=lp(f,sx*W/2,wall,-D/2),b=lp(f,sx*W/2,wall,D/2),t=lp(f,sx*W/2,wall+rise,0);
    k.quad('matte',a,b,t,t,0x8f3a2a);k.quad('matte',b,a,t,t,0x8f3a2a);
  }
  // Big sliding door, side door, loading dock and a porch roof.
  k.box('matte',-1.5,1.7,D/2+.06,4.2,3.4,.08,0xe9e2d0,f);
  for(const d of [-1,1])k.bar('matte',[-1.5-2.0*d,.2,D/2+.11],[-1.5+2.0*d,3.3,D/2+.11],.08,0xb7b0a0,f,4);
  k.box('matte',-1.5,1.6,D/2+.04,3.8,3.2,.04,0x2a2420,f);
  k.box('matte',5.5,1.2,D/2+.06,1.0,2.2,.06,0xe9e2d0,f);
  k.box('matte',-1.5,.55,D/2+1.2,6.5,1.1,2.4,0x9a948a,f);
  k.box('matte',0,3.6,D/2+1.6,W,.12,3.4,0x8c9294,f,{pitch:-.12});
  for(const sx of [-W/2+.4,-1.5,W/2-.4])k.box('matte',sx,1.8,D/2+3.1,.16,3.6,.16,darkTimber,f);
  k.box('matte',0,wall+.65,D/2+.25,9.4,1.65,.12,0x5a2618,f);
  k.panelIn(f,c.atlas.cell('feed-seed'),0,wall+.65,D/2+.32,9.0,1.6,0,.7);
  // Painted wall sign on both gable ends (seen up and down the boulevard).
  for(const e of [-1,1])k.panelIn(f,c.atlas.cell('feed-seed'),e*(W/2+.03),2.55,0,D*.82,D*.82*.1875,e*Math.PI/2,.2);
  k.box('lit',3,3.2,D/2+.1,.4,.2,.3,0x7a756a,f,{night:warmWhite});
  c.light(s.x+8,s.z,4,warm);
  k.at(2,()=>{
    // Pallets of feed sacks and a stack of round bales by the dock.
    for(let i=0;i<3;i++){
      const px=2.5+i*1.4;
      k.box('matte',px,.08,D/2+1.0,1.2,.16,1.0,0x9b7650,f);
      for(let j=0;j<3;j++)k.box('matte',px,.28+j*.22,D/2+1.0,1.05,.2,.85,[0xe8dcc0,0xd9c9a3,0xcbb98f][(i+j)%3],f);
    }
    for(const [bx,bz] of [[-W/2-1.6,1.2],[-W/2-1.6,-.4],[-W/2-1.6,.4]] as const)k.bar('matte',lp(f,bx,.75,bz-.75),lp(f,bx,.75,bz+.75),1.5,0xc9a85f,undefined,10);
  });
}

function storage(k:Kit,c:BuildContext){
  const s=walton.storage,y=c.ground(s.x,s.z),dir=awayFromWalton(s.x),f=frame(s.x,y,s.z,-dir*Math.PI/2),W=s.d,D=s.w,h=s.h;
  // local x along the frontage, local +z toward Walton.
  k.patch(s.x-dir*(D/2+3),s.z,6,W+2,0,0x8f8e8a,c.ground,.05,3);
  k.box('matte',0,h/2,0,W,h,D,0xd8d4ca,f);
  k.box('matte',0,h+.18,0,W+.4,.36,D+.4,0x24343c,f);
  const n=6,bay=W/n;
  for(let i=0;i<n;i++){
    const u=-W/2+bay*(i+.5);
    k.box('matte',u,1.3,D/2+.03,bay-.7,2.6,.06,0x2f7f86,f);
    k.at(2,()=>{for(let j=1;j<9;j++)k.box('matte',u,j*.29,D/2+.07,bay-.72,.025,.02,0x256a70,f)});
    k.box('matte',u,2.75,D/2+.04,bay-.5,.12,.08,0xc9c5bb,f);
    k.at(2,()=>k.box('lit',u,3.0,D/2+.14,.3,.1,.2,0x7a756a,f,{night:warmWhite}));
  }
  for(let i=0;i<=n;i++)k.box('matte',-W/2+bay*i,h/2,D/2+.05,.18,h,.1,0xbdb8ad,f);
  // Sign band on the north end, facing up the boulevard.
  const e=-dir;// local x sign of the north end
  k.box('matte',e*(W/2+.06),h-.2,0,.1,1.25,D-1,0x24343c,f);
  k.panelIn(f,c.atlas.cell('storage'),e*(W/2+.12),h-.2,0,D-1.3,(D-1.3)*.208,e*Math.PI/2,.8);
  k.box('matte',0,h-.25,D/2+.05,W*.5,.9,.08,0x24343c,f);
  k.panelIn(f,c.atlas.cell('storage'),0,h-.25,D/2+.1,W*.48,W*.48*.208,0,.8);
}

function tireShop(k:Kit,c:BuildContext){
  const s=walton.tire,y=c.ground(s.x,s.z),dir=awayFromWalton(s.x),f=frame(s.x,y,s.z,-dir*Math.PI/2),W=s.d,D=s.w,h=s.h;
  k.patch(s.x-dir*(D/2+4),s.z,8,s.d+3,0,0x8f8e8a,c.ground,.05,3);
  k.box('matte',0,h/2,0,W,h,D,0xd3cfc4,f);
  k.box('matte',0,h+.25,0,W+.3,.5,D+.3,0x1c2a3a,f);
  for(const bx of [-3.6,.6]){
    k.box('matte',bx,1.9,D/2+.03,3.4,3.6,.06,0x202326,f);
    k.box('matte',bx,3.55,D/2+.05,3.5,.3,.08,0x9aa1a3,f);
    k.box('lit',bx,3.9,D/2+.2,1.2,.12,.3,0x6f6a60,f,{night:warmWhite});
  }
  k.box('lit',4.9,1.6,D/2+.04,2.4,1.6,.04,0x30404a,f,{night:0xffe9c4});
  k.box('matte',4.9,1.05,D/2+.06,1.0,2.1,.05,0x1c2a3a,f);
  k.box('matte',0,h-.6,D/2+.12,W-1,1.2,.14,0x1c2a3a,f);
  k.panelIn(f,c.atlas.cell('hilltop-tire'),0,h-.6,D/2+.2,4.6,1.15,0,.9);
  k.at(2,()=>{
    for(const [tx,tz,n] of [[-6.4,1.4,5],[-6.4,2.4,4],[7.4,1.2,6],[7.4,2.2,3]] as const){
      const [wx,,wz]=lp(f,tx,0,D/2+tz);
      for(let i=0;i<n;i++)k.cyl('matte',wx,y+i*.23,wz,.36,.22,0x1b1c1d,undefined,10,.36);
    }
  });
}

function truckCorral(k:Kit,c:BuildContext){
  const g=c.ground,r=walton.corral,cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2;
  k.patch(cx,cz,r.x1-r.x0+2,r.z1-r.z0+2,0,0x7d7c79,g,.05,4);
  for(let i=0;i<=8;i++){const z=r.z0+1+i*4.9;k.patch(r.x0+4,z,7,.12,0,0xe9e4d6,g,.06,6);k.patch(r.x1-4,z,7,.12,0,0xe9e4d6,g,.06,6)}
  // Pennant strings on four light poles.
  const poles:[number,number][]=[[r.x0-.4,r.z0-.8],[r.x1+.2,r.z0-.8],[r.x1+.2,r.z1+.8],[r.x0-.4,r.z1+.8]];
  for(const [x,z] of poles)lightPole(k,x,g(x,z),z,7,Math.atan2(cx-x,cz-z));
  k.at(2,()=>{
    const cell=c.atlas.cell('pennants');
    for(let i=0;i<4;i++){
      const [ax,az]=poles[i],[bx,bz]=poles[(i+1)%4],len=Math.hypot(bx-ax,bz-az),n=Math.ceil(len/4),yaw=Math.atan2(bx-ax,bz-az)-Math.PI/2;
      for(let j=0;j<n;j++){
        const t=(j+.5)/n,sag=Math.sin(Math.PI*t)*.9,x=ax+(bx-ax)*t,z=az+(bz-az)*t;
        k.panel(cell,x,g(x,z)+6.3-sag,z,len/n,.5,yaw,0);
      }
      k.bar('matte',[ax,g(ax,az)+6.6,az],[bx,g(bx,bz)+6.6,bz],.02,0x2a2826,undefined,3);
    }
  });
  // Office trailer with the lot sign on its roof.
  const ox=-318,oz=224,oy=g(ox,oz),f=frame(ox,oy,oz,Math.PI);
  k.box('matte',0,1.75,0,7,2.7,5,0xe9e6dc,f);
  k.box('matte',0,.25,0,7.2,.5,5.2,0x555a5c,f);
  k.box('lit',-1.5,1.9,2.52,2.2,1.0,.04,0x34444c,f,{night:0xffe9c4});
  k.box('matte',2,1.45,2.52,.9,2.0,.04,0x8a2a22,f);
  k.box('matte',2,.4,3.2,1.6,.15,1.2,0x9a948a,f);
  for(const s of [-1,1])k.box('matte',s*3,3.6,0,.12,1.2,.12,steel,f);
  k.box('matte',0,4.6,0,7.2,1.5,.2,0xf4f1e8,f);
  k.panelIn(f,c.atlas.cell('truck-corral'),0,4.6,.11,7.0,1.32,0,.9);
  k.panelIn(f,c.atlas.cell('truck-corral'),0,4.6,-.11,7.0,1.32,Math.PI,.9);
}

function chapel(k:Kit,c:BuildContext){
  const s=walton.chapel,y=c.ground(s.x,s.z),f=frame(s.x,y,s.z,-Math.PI/2),W=s.w,L=s.d,wall=4.2;
  // local z runs along the nave (world -x is the front, toward Walton).
  const nave=frame(s.x,y,s.z,0);
  k.box('matte',0,.3,0,W+.4,.6,L+.4,0xa59d8d,nave);
  k.box('matte',0,wall/2+.6,0,W,wall,L,0xf4f2ec,nave);
  for(let i=0;i<14;i++)k.box('matte',0,.8+i*.3,0,W+.03,.03,L+.03,0xdedbd2,nave);
  const rise=3.6;
  for(const sd of [-1,1]){
    const rf=frame(s.x,y,s.z,Math.PI/2);
    k.box('matte',0,wall+.6+rise/2,sd*W/4,L+.8,.18,W/2+.9,0x4a4f55,rf,{pitch:-sd*Math.atan2(rise,W/2)});
  }
  for(const sz of [-1,1])k.quad('matte',lp(nave,-W/2,wall+.6,sz*L/2),lp(nave,W/2,wall+.6,sz*L/2),lp(nave,0,wall+.6+rise,sz*L/2),lp(nave,0,wall+.6+rise,sz*L/2),0xf4f2ec);
  for(const sz of [-1,1])k.quad('matte',lp(nave,W/2,wall+.6,sz*L/2),lp(nave,-W/2,wall+.6,sz*L/2),lp(nave,0,wall+.6+rise,sz*L/2),lp(nave,0,wall+.6+rise,sz*L/2),0xf4f2ec);
  // Tall windows on both long sides.
  for(const sx of [-1,1])for(let i=0;i<4;i++)k.box('lit',sx*(W/2+.02),2.9,-L/2+3+i*3.7,.04,2.4,1.0,0x2e3a46,nave,{night:0xffd79a});
  // Steeple over the front door.
  const tz=-L/2+1.4;
  k.box('matte',0,6.5,tz,2.6,4.6,2.6,0xf4f2ec,frame(s.x,y,s.z,0));
  k.box('matte',0,9.3,tz,2.0,1.6,2.0,0xf4f2ec,frame(s.x,y,s.z,0));
  for(const sx of [-1,1])k.box('matte',sx*1.01,9.3,tz,.04,1.0,.5,0x2a2c2e,frame(s.x,y,s.z,0));
  const [sx,,sz2]=lp(nave,0,0,tz);
  k.cyl('matte',sx,y+10.1,sz2,1.25,5.4,0xf4f2ec,undefined,4,.02);
  k.bar('matte',[sx,y+15.4,sz2],[sx,y+16.6,sz2],.1,0xc9a85f,undefined,4);
  k.bar('matte',[sx,y+16.2,sz2-.35],[sx,y+16.2,sz2+.35],.1,0xc9a85f,undefined,4);
  void f;
  // Front door and the lawn sign.
  const [dx,,dz]=lp(nave,0,0,-L/2-.03);
  k.box('matte',dx,y+1.9,dz,1.8,2.6,.06,0x6b3a2a);
  k.box('matte',dx,y+.35,dz-1.1,3.2,.7,2.2,0xa59d8d);
  const sgx=-350.5,sgz=-96,sy=c.ground(sgx,sgz);
  k.box('matte',sgx,sy+.45,sgz,.5,.9,3.4,0x8a7f6c);
  k.box('matte',sgx,sy+1.35,sgz,.3,1.2,3.2,0xf2efe6);
  k.panel(c.atlas.cell('chapel'),sgx-.16,sy+1.35,sgz,3.0,.94,-Math.PI/2,.6);
  k.panel(c.atlas.cell('chapel'),sgx+.16,sy+1.35,sgz,3.0,.94,Math.PI/2,.6);
  k.patch(s.x-12,s.z+0,12,3,0,0xb9b4a8,c.ground,.05,3);
}

// ---------------------------------------------------------------------------
// Main Street beyond the Square.
/** Downtown globe lamps on Main Street south of the Square (city.ts lamp rule). */
export const mainStreetLamps:readonly [number,number][]=[[28.7,56],[43.3,88],[28.7,123],[28.7,186],[43.3,218]];

export function buildMainStreet(k:Kit,c:BuildContext){
  const g=c.ground;
  // Wider walks past the downtown paving (z 245..520), both sides.
  for(const {side,z0,z1} of mainStreet.walks){
    const x=36+side*9.05;
    k.patch(x,(z0+z1)/2,2.5,z1-z0,0,0xc6baa4,g,.06,4);
    for(let z=z0+2;z<z1;z+=6)k.patch(x,z,2.5,.06,0,0x9f9682,g,.065,4);
  }
  // Tree grates (A plants the trees).
  for(const gr of mainStreet.grates){
    k.patch(gr.x,gr.z,1.6,1.6,0,0x55585a,g,.075,2);
    k.patch(gr.x,gr.z,1.1,1.1,0,0x5c4630,g,.08,2);
  }
  for(const p of mainStreet.planters)k.at(2,()=>planter(k,p.x,g(p.x,p.z),p.z));
  for(const r of mainStreet.racks)k.at(2,()=>bikeRack(k,r.x,g(r.x,r.z),r.z,0));
  for(const q of mainStreet.plaques)k.at(2,()=>{
    const y=g(q.x,q.z),toward=q.x>36?-Math.PI/2:Math.PI/2;
    k.box('matte',q.x,y+.55,q.z,.12,1.1,.12,steel);
    k.panel(c.atlas.cell('historic'),q.x+(q.x>36?-.08:.08),y+1.15,q.z,.75,.56,toward,.2,-.35);
  });
  // Banner pairs on the existing globe lamps.
  mainStreetLamps.forEach(([x,z],i)=>{
    const y=g(x,z),toward=x>36?-1:1,cell=c.atlas.cell(i%2?'banner-blue':'banner-green');
    k.bar('matte',[x,y+4.15,z],[x+toward*.85,y+4.15,z],.05,0x1d2220,undefined,4);
    k.bar('matte',[x,y+2.75,z],[x+toward*.85,y+2.75,z],.05,0x1d2220,undefined,4);
    k.panel(cell,x+toward*.46,y+3.45,z,.55,1.32,0,0);
    k.panel(cell,x+toward*.46,y+3.45,z,.55,1.32,Math.PI,0);
  });
  // Green street-name blades: MAIN ST along Main Street, the cross street across it.
  for(const b of mainBlades){
    const y=g(b.x,b.z);
    k.cyl('matte',b.x,y,b.z,.055,3.35,0x5d6366,undefined,6);
    k.box('matte',b.x,y+3.38,b.z,.14,.06,.14,0x5d6366);
    for(const [cell,h,along] of [[`street-main`,3.05,true],[`street-${b.cross}`,3.3,false]] as const){
      const yaw=along?Math.PI/2:0;
      k.box('matte',b.x,y+h,b.z,along?.03:1.16,.25,along?1.16:.03,0x1f6a45);
      for(const sd of [-1,1])k.panel(c.atlas.cell(cell),b.x+(along?sd*.02:0),y+h,b.z+(along?0:sd*.02),1.12,.245,yaw+(sd>0?0:Math.PI),.15);
    }
  }
  // Mural on the blank north side wall facing Main Street.
  const m=mainStreet.mural,my=g(m.x,m.z);
  k.panel(c.atlas.cell('mural-hills'),m.x,my+m.y+m.h/2,m.z,m.w,m.h*1.0,m.yaw,0);
  void concrete;void warm;void timber;
}
