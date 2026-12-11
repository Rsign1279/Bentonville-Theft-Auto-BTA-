// Round three, Package C: the arts district. The Momentary gets its glass
// tower with a lit top room, a steel forecourt canopy, a gravel visitor lot, a
// lawn stage ("the Green") under festoon lights, bike racks and a mast sign. The
// 8th Street Market gets a covered patio, three food trucks with original names,
// string lights and a "MARKET DISTRICT" arch.
import {frame,type Kit} from './kit';
import type {Atlas} from './atlas';
import {market,momentary} from './layout';
import {bikeRack,concrete,galv,lightPole,picnicTable,steel,timber,umbrellaTable,warm,warmWhite,type GroundAt} from './props';

export type BuildContext=Readonly<{ground:GroundAt;atlas:Atlas;light(x:number,z:number,h:number,color:number):void}>;

const glass=0x8fb0c2,glassLit=0xffd391,frameDark=0x3b4045;

export function buildMomentary(k:Kit,c:BuildContext){
  const g=c.ground,m=momentary,{x:tx,z:tz,w:tw,h:th}=m.tower,y0=g(tx,tz);
  // --- Tower: podium, curtain wall, steel exoskeleton, lit top room, crown sign.
  k.box('matte',tx,y0+.3,tz,tw+.8,.6,tw+.8,0x9c978d);
  const core=17.2,room=3.4;
  k.box('sheen',tx,y0+.6+(core-.6)/2,tz,tw-.4,core-.6,tw-.4,glass);
  const half=tw/2;
  for(const face of [0,1,2,3]){
    const f=frame(tx,y0,tz,face*Math.PI/2);
    for(let i=0;i<=5;i++)k.box('matte',-half+i*tw/5,core/2+.3,half-.12,.2,core-.6,.26,frameDark,f);
    for(let y=3.8;y<core;y+=3.3)k.box('matte',0,y,half-.1,tw,.34,.3,frameDark,f);
    // Diagonal bracing on every face, one X per two floors.
    k.at(2,()=>{for(let y=.8;y+6.6<=core+.2;y+=6.6){
      k.bar('matte',[-half+.1,y,half+.05],[half-.1,y+6.6,half+.05],.22,0x6c7378,f,4);
      k.bar('matte',[half-.1,y,half+.05],[-half+.1,y+6.6,half+.05],.22,0x6c7378,f,4);
    }});
    // Top room glazing (lit at night) behind slim mullions.
    k.box('lit',0,core+room/2,half-.25,tw-.7,room-.2,.08,0x6b8592,f,{night:glassLit});
    for(let i=0;i<=6;i++)k.box('matte',-half+.35+i*(tw-.7)/6,core+room/2,half-.17,.12,room,.12,frameDark,f);
  }
  // Corner light strips (steel by day) and two lit stair landings per face, so the tower reads at night.
  for(const sx of [-1,1])for(const sz of [-1,1])k.box('lit',tx+sx*(half+.06),y0+.6+(core-.6)/2,tz+sz*(half+.06),.12,core-.6,.12,0x7d848a,undefined,{night:0xffe2b0});
  for(const face of [0,1,2,3]){
    const f=frame(tx,y0,tz,face*Math.PI/2);
    for(const [fy,fx] of [[5.5,-2.2],[12.1,2.2]] as const)k.box('lit',fx,fy,half-.16,1.6,2.4,.04,0x4f6878,f,{night:0xc99a5c});
  }
  k.box('matte',tx,y0+core+.1,tz,tw,.25,tw,frameDark);
  k.box('lit',tx,y0+core+room/2,tz,tw-.9,room-.3,tw-.9,0x3d4a50,undefined,{night:0xf2b56a});
  k.box('matte',tx,y0+core+room+.25,tz,tw+.5,.5,tw+.5,0x2b2e30);
  const crownY=y0+core+room+1.25,cell=c.atlas.cell('momentary-wall');
  k.box('matte',tx,crownY,tz,tw+.3,1.5,tw+.3,0x1f2224);
  // Crown sign on the south and west faces, lit at night.
  k.panel(cell,tx,crownY,tz+(tw+.3)/2+.02,8,1.25,0,1);
  k.panel(cell,tx-(tw+.3)/2-.02,crownY,tz,8,1.25,-Math.PI/2,1);
  k.cyl('matte',tx+2.6,y0+core+room+2,tz-2.6,.06,4.2,steel,undefined,5);
  k.bulb(tx+2.6,y0+core+room+6.3,tz-2.6,.12,0x8a2a22,0xff4a3a);

  // --- Forecourt paving and the steel canopy on six columns.
  const cn=m.canopy,cx=(cn.x0+cn.x1)/2,cz=(cn.z0+cn.z1)/2,cw=cn.x1-cn.x0,cd=cn.z1-cn.z0;
  k.patch(cx,cz+1,cw+2,cd+6,0,0xbdb7ab,g,.05,3);
  k.patch(tx,tz,tw+4,tw+4,0,0xb0aa9e,g,.05,3);
  for(const x of [cn.x0+.4,cx,cn.x1-.4])for(const z of [cn.z0+.4,cn.z1-.4]){
    const y=g(x,z);k.cyl('matte',x,y,z,.18,cn.h,steel,undefined,10);k.box('matte',x,y+.1,z,.6,.2,.6,0x8d887e);
  }
  const yc=g(cx,cz)+cn.h;
  for(const z of [cn.z0+.4,cn.z1-.4])k.box('matte',cx,yc+.25,z,cw+.6,.5,.35,steel);
  for(const x of [cn.x0+.4,cx,cn.x1-.4])k.box('matte',x,yc+.25,cz,.35,.5,cd,steel);
  k.box('matte',cx,yc+.62,cz,cw+1.6,.24,cd+1.6,0x3b3f42,undefined,{top:0x55595b});
  k.at(2,()=>{for(let x=cn.x0+1.3;x<cn.x1-.6;x+=1.3)k.box('matte',x,yc+.02,cz,.12,.3,cd,0x6b5440)});
  for(let x=cn.x0+2;x<cn.x1-1;x+=3.9)for(let z=cn.z0+2.5;z<cn.z1-1;z+=4.3)k.box('lit',x,yc-.06,z,.36,.08,.36,0xa7a296,undefined,{night:warmWhite});
  c.light(cx,cz-3,cn.h,warm);c.light(cx,cz+5,cn.h,warm);
  // Bike racks at the forecourt edge, with a small sign.
  k.at(2,()=>{
    for(let i=0;i<4;i++){const x=399.8+i*1.4;bikeRack(k,x,g(x,486.4),486.4,0)}
    const y=g(398,486.4);k.cyl('matte',398,y,486.4,.05,1.9,steel,undefined,5);
    k.panel(c.atlas.cell('bike-parking'),398,y+1.75,486.45,.9,.3,0,.2);
  });

  // --- Gravel visitor lot with stall paint and a lot entrance off the street.
  const lot=m.lot,lx=(lot.x0+lot.x1)/2,lz=(lot.z0+lot.z1)/2;
  k.patch(lx,lz,lot.x1-lot.x0,lot.z1-lot.z0,0,0xb9a98d,g,.045,3);
  k.patch(380.6,509,2.4,10,0,0xa79a82,g,.045,3);
  for(let i=0;i<=10;i++){
    const z=lot.z0+1+i*2.6;
    for(const [a,b] of [[383,388.6],[404.4,410]])k.patch((a+b)/2,z,b-a,.12,0,0xe9e4d6,g,.06,6);
  }
  k.at(3,()=>{for(let i=0;i<10;i++){const z=lot.z0+2.3+i*2.6;for(const x of [383.4,409.6])k.box('matte',x,g(x,z)+.08,z,.18,.14,1.6,0xa9a396)}});
  // Timber post-and-rail edge along the lot's north and south sides.
  k.at(2,()=>{for(const z of [lot.z0-.3,lot.z1+.3])for(let x=lot.x0+.5;x<=lot.x1;x+=2.4){
    const y=g(x,z);k.box('matte',x,y+.4,z,.14,.8,.14,timber);
    if(x+2.4<=lot.x1)k.box('matte',x+1.2,y+.62,z,2.4,.1,.08,timber);
  }});

  // --- Mast sign: a steel pylon with a lit two-sided panel.
  const {x:mx,z:mz}=m.mast,my=g(mx,mz);
  k.cyl('matte',mx,my,mz,.22,10.5,steel,undefined,10);
  k.box('matte',mx,my+.15,mz,.9,.3,.9,0x8d887e);
  k.box('matte',mx,my+8.3,mz,5.0,1.4,.36,0x1a1b1d);
  for(const s of [-1,1])k.panel(c.atlas.cell('momentary-mast'),mx,my+8.3,mz+s*.19,4.7,1.08,s>0?0:Math.PI,1);
  k.box('lit',mx,my+7.48,mz,4.6,.08,.3,0x8a857a,undefined,{night:warmWhite});
  k.box('matte',mx,my+9.15,mz,5.2,.18,.5,steel);

  // --- Light field: slender dark poles with frosted tips, glowing amber, white and teal at night.
  for(const p of m.field){
    const y=g(p.x,p.z);
    k.cyl('matte',p.x,y,p.z,.035,p.h,0x2a2c2e,undefined,5);
    k.bulb(p.x,y+p.h+.12,p.z,.17,0xe9e6dc,[0xffb35a,0xfff1d8,0x7fe3d8][p.tone]);
  }

  // --- The Green: lawn stage with a shed roof, back wall sign, speakers and lights.
  buildGreen(k,c);
}

function buildGreen(k:Kit,c:BuildContext){
  const g=c.ground,s=momentary.stage,y0=g(s.x,s.z),front=s.x-s.w/2,back=s.x+s.w/2;
  k.box('matte',s.x,y0+s.h/2,s.z,s.w,s.h,s.d,0x4a3a2e,undefined,{top:0x6e5640});
  k.box('matte',front-.6,y0+.2,s.z,1.2,.4,s.d*.5,0x5b4a3c);
  for(const z of [s.z-s.d/2+.2,s.z+s.d/2-.2])for(const x of [front+.2,back-.2]){
    k.cyl('matte',x,y0+s.h,z,.12,(x<s.x?5.4:4.6),steel,undefined,8);
  }
  // Shed roof sloping to the back (frame turned so pitch tilts along world x).
  const rf=frame(s.x,y0+s.h,s.z,Math.PI/2);
  k.box('matte',0,4.95,0,s.d+1.2,.22,s.w+1.4,0x2d3133,rf,{pitch:-Math.atan2(.8,s.w),top:0x8a8e8c});
  k.box('matte',back-.05,y0+s.h+2.2,s.z,.25,4.4,s.d,0x252a2c);
  k.panel(c.atlas.cell('the-green'),back-.2,y0+s.h+3.2,s.z,4.6,1.44,-Math.PI/2,.8);
  for(const z of [s.z-s.d/2+.7,s.z+s.d/2-.7]){
    k.box('matte',front+.6,y0+s.h+.9,z,.8,1.8,.9,0x151617);
    k.at(2,()=>k.box('matte',front+.6,y0+s.h+2.1,z,.6,.6,.7,0x1c1d1e));
  }
  k.box('matte',front+.3,y0+s.h+4.75,s.z,.2,.2,s.d,steel);
  for(let i=0;i<6;i++){const z=s.z-s.d/2+1.4+i*(s.d-2.8)/5;k.box('lit',front+.3,y0+s.h+4.5,z,.3,.3,.3,0x45423d,undefined,{night:0xffd8a8})}
  c.light(front-1.5,s.z,5.5,warmWhite);
  // Festoon grid on poles around the lawn.
  const xs=[490,503,516],zs=[446,471,496],top=6.2;
  for(const x of xs)for(const z of zs){
    if(x===516&&z===471)continue;
    const y=g(x,z);k.cyl('matte',x,y,z,.11,top,0x3a2f25,undefined,6);
  }
  const pole=(x:number,z:number):[number,number,number]=>[x,g(x,z)+top-.15,z];
  for(const z of zs)for(let i=0;i+1<xs.length;i++){
    if(z===471&&i===1)continue;
    k.festoon(pole(xs[i],z),pole(xs[i+1],z),.6);
  }
  for(const x of xs.slice(0,2))for(let j=0;j+1<zs.length;j++)k.festoon(pole(x,zs[j]),pole(x,zs[j+1]),1.2);
  k.festoon(pole(490,446),pole(503,471),1.1);k.festoon(pole(503,471),pole(490,496),1.1);
  // Lawn furniture.
  k.at(2,()=>{
    for(let i=0;i<5;i++){const x=494+(i%3)*6,z=452+Math.floor(i/3)*7+((i%2)*2);picnicTable(k,x,g(x,z),z,.3*i)}
  });
  k.at(3,()=>{
    // Low lawn chairs facing the stage.
    for(let i=0;i<10;i++){
      const x=496+(i%5)*1.8+((i*7)%3)*.3,z=476+Math.floor(i/5)*3.2+((i*5)%4)*.4,y=g(x,z),col=[0x2f6a8f,0xe1652f,0xf2c14e,0x4d9078][i%4];
      const f=frame(x,y,z,Math.PI/2+((i*3)%5-2)*.08);
      k.box('matte',0,.25,0,.55,.05,.5,col,f,{pitch:.15});k.box('matte',0,.48,-.25,.55,.45,.05,col,f,{pitch:-.35});
    }
  });
}

export function buildMarket(k:Kit,c:BuildContext){
  const g=c.ground,p=market.pergola,px=(p.x0+p.x1)/2,pz=(p.z0+p.z1)/2,pw=p.x1-p.x0,pd=p.z1-p.z0;
  // Patio paving from the market front to the trucks, and the arch path to the kerb.
  k.patch(px+1,533.5,pw+6,13,0,0xb5aa98,g,.05,3);
  k.patch(market.arch.x,549.5,6,10,0,0xb2a793,g,.05,3);
  k.patch(466,548.6,34,7.4,0,0x8f8a80,g,.045,3);
  // Pergola posts, beams, rafters and a standing-seam roof.
  const y0=g(px,pz),h=p.h;
  for(let x=p.x0;x<=p.x1+.01;x+=7.5)for(const z of [p.z0+.3,p.z1-.3]){
    const y=g(x,z);k.cyl('matte',x,y,z,.13,h,steel,undefined,8);k.box('matte',x,y+.12,z,.45,.24,.45,0x8d887e);
  }
  for(const z of [p.z0+.3,p.z1-.3])k.box('matte',px,y0+h+.2,z,pw+.8,.4,.22,steel);
  for(let x=p.x0+.6;x<p.x1;x+=1.25)k.box('matte',x,y0+h+.48,pz,.1,.16,pd+.6,timber);
  k.box('sheen',px,y0+h+.62,pz,pw+1.4,.1,pd+1.6,0x7f878a);
  k.at(2,()=>{for(let x=p.x0-.5;x<p.x1+.6;x+=.7)k.box('sheen',x,y0+h+.7,pz,.05,.05,pd+1.6,0x9aa3a6)});
  for(let x=p.x0+3.75;x<p.x1;x+=7.5)k.box('lit',x,y0+h+.33,pz,.4,.1,.4,0xa59f92,undefined,{night:warmWhite});
  c.light(px-15,pz,h,warm);c.light(px+15,pz,h,warm);
  // String lights along the pergola front and out over the truck court.
  const front=p.z1-.3,hang=h+.05;
  for(let x=p.x0;x+7.5<=p.x1+.01;x+=7.5)k.festoon([x,g(x,front)+hang,front],[x+7.5,g(x+7.5,front)+hang,front],.35,.9);
  for(const lx of [460.5,471.5]){
    const ly=lightPole(k,lx,g(lx,552),552,6,Math.PI);
    void ly;
    for(const x of [lx-7.5+(lx===460.5?0:3.5),lx+4])k.festoon([lx,g(lx,552)+5.7,552],[x,g(x,front)+hang,front],.7,.9);
  }
  // Tables under the pergola and umbrella tables on the east lawn.
  k.at(2,()=>{
    for(let i=0;i<8;i++){const x=422+i*7.5;picnicTable(k,x,g(x,539),539,0)}
    for(let i=0;i<4;i++){const x=487+(i%2)*8,z=536+Math.floor(i/2)*8;umbrellaTable(k,x,g(x,z),z,.4,[0xb4436c,0x2f6a8f,0xf2c14e,0x4d9078][i])}
    const y=g(419,544.2);k.box('matte',419,y+.5,544.2,.1,1,.1,steel);
    k.panel(c.atlas.cell('patio'),419,y+1.25,544.27,1.5,.375,0,.3);
  });
  // Three food trucks, serving side to the patio.
  const liveries={tacos:0xe1652f,dogs:0x2f6a8f,crepes:0xe7a1b0} as const;
  for(const t of market.trucks)foodTruck(k,c,t.x,t.z,t.id,liveries[t.id]);
  // MARKET DISTRICT arch over the path from 8th Street.
  const a=market.arch,ay=g(a.x,a.z);
  for(const s of [-1,1]){
    const x=a.x+s*a.span/2;
    k.cyl('matte',x,ay,a.z,.25,a.h,0x2e3b34,undefined,10);
    k.box('matte',x,ay+.3,a.z,.8,.6,.8,0x8d887e);
    k.box('lit',x,ay+a.h+.15,a.z,.42,.3,.42,0x9a948a,undefined,{night:warmWhite});
  }
  k.box('matte',a.x,ay+a.h-.55,a.z,a.span+.8,1.35,.4,0x2e3b34);
  for(const s of [-1,1])k.panel(c.atlas.cell('market-arch'),a.x,ay+a.h-.55,a.z+s*.21,a.span-.1,1.15,s>0?0:Math.PI,1);
  const arc=(t:number):[number,number,number]=>[a.x-a.span/2+a.span*t,ay+a.h+.15+Math.sin(Math.PI*t)*1.1,a.z];
  for(let i=0;i<10;i++)k.bar('matte',arc(i/10),arc((i+1)/10),.12,0x2e3b34,undefined,5);
  k.at(2,()=>{for(let i=1;i<10;i++){const [x,y,z]=arc(i/10);k.bar('matte',[x,ay+a.h+.15,z],[x,y,z],.05,0x2e3b34,undefined,4)}});
}

function foodTruck(k:Kit,c:BuildContext,x:number,z:number,id:'tacos'|'dogs'|'crepes',paint:number){
  const y=c.ground(x,z),f=frame(x,y,z,Math.PI);
  // local +z faces north (the patio), local +x points west (the cab end).
  for(const wx of [-2.2,2.3])for(const s of [-1,1])k.bar('matte',[wx,.46,s*1.02],[wx,.46,s*1.3],.92,0x1b1c1d,f,10);
  k.box('matte',0,.62,0,6.6,.3,2.1,0x2a2c2d,f);
  k.box('sheen',-.55,1.95,0,5.4,2.5,2.45,paint,f);
  k.box('sheen',-.55,3.22,0,5.4,.06,2.45,0xdedbd2,f);
  k.box('sheen',2.75,1.45,0,1.7,1.65,2.3,paint,f);
  k.box('sheen',3.15,2.0,0,.85,.75,2.2,0x1f2a30,f,{pitch:0});
  k.box('sheen',3.62,1.0,0,.08,.5,2.0,0xc9cdcf,f);
  for(const s of [-1,1])k.box('lit',3.62,1.18,s*.85,.06,.16,.3,0xd9d2bd,f,{night:0xfff0d0});
  // Serving window, counter and awning.
  k.box('matte',-1.4,2.05,1.215,2.6,1.05,.04,0x1c1712,f);
  k.box('lit',-1.4,2.05,1.2,2.4,.9,.02,0x3b3128,f,{night:0xffc98a});
  k.box('matte',-1.4,1.48,1.42,2.8,.08,.42,0xc9cdcf,f);
  k.box('matte',-1.4,2.6,1.75,3.0,.06,1.15,0xf4efe2,f,{pitch:.38});
  k.panelIn(f,c.atlas.cell(`truck-${id}`),-.55,2.0,-1.235,5.1,1.7,Math.PI,.35);
  k.panelIn(f,c.atlas.cell(`truck-${id}`),-1.4,2.93,1.236,1.65,.55,0,.35);
  k.panelIn(f,c.atlas.cell(`menu-${id}`),.65,2.0,1.24,.78,.98,0,.7);
  k.at(2,()=>{k.box('matte',-1.6,3.45,0,1.1,.42,.9,0xbfc3c4,f)});
  // A-frame chalk board on the ground in front.
  k.at(2,()=>{
    const bx=-1.4,bz=2.9;
    for(const s of [-1,1]){
      k.box('matte',bx,.5,bz+s*.18,.62,1.0,.04,0x4a3a2c,f,{pitch:-s*.18});
    }
    k.panelIn(f,c.atlas.cell(`menu-${id}`),bx,.52,bz+.21,.5,.62,0,.3,-.18);
  });
  void concrete;void galv;
}
