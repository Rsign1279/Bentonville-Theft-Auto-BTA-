import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Quaternion,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export const replicaDressingKinds = [
  'lamp', 'sign', 'hydrant', 'bench', 'bin', 'pole', 'mailbox', 'fence', 'planter', 'bicycle',
  'verge', 'shrub', 'flowerpot', 'bollard', 'trailboard', 'marketbed', 'stonePlanter', 'hedge', 'bikeStand',
  'streetTree', 'utilityBox', 'yardBed', 'cafeSet', 'marketStall', 'cycleShelter', 'patioPlanter', 'yardScreen', 'wayfinding', 'trailStation', 'bannerLamp',
] as const
export type DressingKind = typeof replicaDressingKinds[number]
export type DressingSize = readonly [width:number, depth:number, height:number]
export const replicaDressingSizes: Readonly<Record<DressingKind, DressingSize>> = {
  lamp: [.32,.32,3.75], sign: [.65,.35,1.68], hydrant: [.42,.45,.79], bench: [1.75,.62,.84],
  bin: [.48,.48,.83], pole: [.38,.38,6.8], mailbox: [.32,.43,1.2], fence: [2.3,.18,.98],
  planter: [1.34,.72,.45], bicycle: [1.78,.56,1.12], verge: [3.26,1.26,.72], shrub: [3.2,1.8,.77],
  flowerpot: [.64,.66,.67], bollard: [.24,.24,.84], trailboard: [1.54,.47,1.96], marketbed:[3.23,1.22,.7],
  stonePlanter: [2.86,1.53,.53], hedge: [2.28,.94,.72], bikeStand: [1.92,1.35,1.06],
  streetTree: [1.5,1.5,5.2], utilityBox: [.9,.62,1.18], yardBed:[4.3,1.58,.82],
  cafeSet:[2.75,2.48,2.63], marketStall:[2.87,2.12,2.70], cycleShelter:[3.65,1.88,2.47],
  patioPlanter:[3.18,1.18,.97], yardScreen:[3.46,.51,1.07],
  wayfinding:[.83,.42,2.23], trailStation:[2.80,1.42,2.23], bannerLamp:[1.31,.36,3.94],
}

const dark = 0x2e3535, gray = 0x6b746f, metal = 0xa2a398, timber = 0x81634b
const brass = 0x8e7753, steel = 0x6c655e, brick = 0x92745b, paint = 0xc8c5a7
const lensColor = 0xe6d1a1
type ShapeParts = ReturnType<typeof builder>

function builder(lantern=false){
  const parts: BufferGeometry[] = []
  const put = (geometry:BufferGeometry, color:number) => {
    const c = new Color(color), amount = geometry.getAttribute('position').count
    const colors = new Float32Array(amount * 3)
    for(let i=0; i<amount; i++) c.toArray(colors,i*3)
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
    if(lantern)geometry.setAttribute('fixtureLens',new Float32BufferAttribute(new Float32Array(amount).fill(Number(color===lensColor)),1))
    parts.push(geometry)
  }
  const box = (x:number,y:number,z:number,w:number,h:number,d:number,color:number) =>
    put(new BoxGeometry(w,h,d).translate(x,y,z),color)
  const drum = (x:number,y:number,z:number,base:number,top:number,h:number,color:number,sides=8) =>
    put(new CylinderGeometry(top,base,h,sides).translate(x,y,z),color)
  const bulb = (x:number,y:number,z:number,w:number,h:number,d:number,color:number,segments=7,rows=4) =>
    put(new SphereGeometry(.5,segments,rows).scale(w,h,d).translate(x,y,z),color)
  const bar = (a:readonly [number,number,number],b:readonly [number,number,number],r:number,color:number,sides=6) => {
    const start=new Vector3(...a),end=new Vector3(...b),delta=end.clone().sub(start)
    const rotation=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),delta.clone().normalize())
    const center=start.lerp(end,.5)
    put(new CylinderGeometry(r,r,delta.length(),sides).applyQuaternion(rotation).translate(center.x,center.y,center.z),color)
  }
  return {put,box,drum,bulb,bar,finish:()=>{
    const merged=mergeGeometries(parts)
    for(const part of parts)part.dispose()
    if(!merged)throw new Error('Could not assemble streetscape geometry')
    return merged
  }}
}

function lamp(p:ShapeParts){
  p.drum(0,.04,0,.16,.15,.08,brick)
  p.drum(0,.16,0,.095,.085,.21,dark)
  p.drum(0,1.80,0,.058,.044,3.19,dark)
  p.drum(0,.42,0,.076,.068,.06,steel)
  p.drum(0,3.42,0,.09,.082,.11,gray)
  p.drum(0,3.57,0,.13,.155,.24,lensColor,6)
  p.drum(0,3.74,0,.172,.042,.16,dark,6)
  p.bulb(0,3.86,0,.07,.10,.07,brass)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    p.bar([Math.cos(a)*.119,3.46,Math.sin(a)*.119],[Math.cos(a)*.143,3.68,Math.sin(a)*.143],.011,dark,4)
  }
}

function sign(p:ShapeParts){
  p.box(0,.03,0,.18,.06,.16,brick)
  p.box(0,.84,0,.044,1.68,.052,metal)
  for(const [y,x] of [[1.36,.04],[1.55,-.04]] as const){
    p.box(x,y,0,.52,.164,.036,dark)
    p.box(x,y,.019,.47,.124,.008,0x547367)
    for(const s of [-1,1])p.box(x+s*.207,y,.025,.018,.09,.008,paint)
    p.box(x-.039,y,.025,.165,.019,.006,paint)
    p.bar([x+.055,y-.035,.026],[x+.11,y,.026],.010,paint,4)
    p.bar([x+.055,y+.035,.026],[x+.11,y,.026],.010,paint,4)
  }
}

function trailboard(p:ShapeParts){
  const green=0x365b51, panel=0xc5cab0, route=0x77875b, creek=0x638f93;
  for(const x of [-.64,.64]){
    p.box(x,.058,0,.24,.116,.26,0x9e9a81);
    p.box(x,.96,0,.106,1.75,.111,green);
    p.drum(x,1.822,0,.07,.072,.027,gray);
  }
  p.box(0,1.31,0,1.29,.99,.088,green);
  p.box(0,1.78,0,1.46,.081,.43,dark);
  p.box(0,1.83,0,1.35,.055,.38,0x77847a);
  for(const side of [-1,1]){
    const z=side*.048;
    p.box(0,1.308,z,1.137,.774,.015,panel);
    p.box(0,1.610,z*1.23,1.12,.139,.012,0x557261);
    // Small physical plaques and a two-tone trail map are readable from both paths.
    for(const [x,w] of [[-.23,.30],[.12,.24],[.35,.12]]){
      p.box(x,1.615,z*1.39,w,.021,.004,0xd7d5ae);
    }
    for(const [x,y,w,h] of [[-.35,1.40,.23,.103],[-.21,1.09,.32,.119],[.13,1.42,.18,.093],
      [.35,1.22,.23,.207],[.025,1.17,.17,.13]])p.box(x,y,z*1.26,w,h,.006,0xa3b18d);
    const line=(coords:readonly (readonly [number,number])[],color:number)=>{
      for(let i=1;i<coords.length;i++)p.bar([...coords[i-1],z*1.4],[...coords[i],z*1.4],.012,color,4);
    };
    line([[-.47,.982],[-.28,1.12],[-.17,1.23],[.06,1.20],[.23,1.31],[.48,1.33]],creek);
    line([[-.43,1.28],[-.26,1.38],[-.13,1.34],[.07,1.37],[.28,1.23],[.42,1.05]],route);
    for(const [x,y] of [[-.43,1.28],[.07,1.37],[.42,1.05]])p.bulb(x,y,z*1.57,.04,.04,.018,0x965b43,5,3);
  }
}

function hydrant(p:ShapeParts){
  const oxide=0x9b4741, hip=0xb55a4b
  p.drum(0,.05,0,.16,.17,.10,oxide,8)
  p.drum(0,.34,0,.111,.103,.59,hip,10)
  p.drum(0,.51,0,.122,.128,.055,oxide,8)
  p.drum(0,.655,0,.124,.082,.11,hip,8)
  p.drum(0,.731,0,.040,.031,.07,dark,6)
  p.bar([-.187,.43,0],[.187,.43,0],.063,oxide,8)
  p.bar([0,.42,.04],[0,.42,.14],.083,oxide,8)
  p.bar([0,.42,.143],[0,.42,.17],.049,metal,6)
}

function bench(p:ShapeParts){
  for(const x of [-.69,.69]){
    p.bar([x,0,-.20],[x,.45,-.15],.033,dark)
    p.bar([x,0,.21],[x,.44,.18],.033,dark)
    p.bar([x,.45,.18],[x,.86,.25],.024,dark)
    p.bar([x,.58,-.13],[x,.59,.22],.025,steel)
  }
  for(let i=0;i<5;i++)p.box(0,.45,(i-2)*.087,1.72,.037,.079,i%2?timber:0x987e5b)
  for(let i=0;i<3;i++)p.box(0,.59+i*.098,.223+i*.009,1.72,.082,.029,i%2?timber:0x987e5b)
}

function bin(p:ShapeParts){
  p.drum(0,.389,0,.196,.217,.74,0x383f3b,9)
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6
    p.bar([Math.cos(a)*.184,.055,Math.sin(a)*.184],[Math.cos(a)*.206,.72,Math.sin(a)*.206],.016,gray)
  }
  p.drum(0,.75,0,.226,.223,.067,dark,10)
  p.drum(0,.799,0,.171,.164,.05,gray)
  p.box(0,.828,0,.20,.013,.132,0x262821)
}

function pole(p:ShapeParts){
  p.drum(0,3.39,0,.159,.095,6.78,0x756557)
  p.drum(0,.24,0,.174,.167,.48,0x6c6153)
  p.box(0,6.45,0,1.43,.10,.102,0x887767)
  for(const x of [-.61,-.30,.30,.61])p.drum(x,6.565,0,.06,.047,.17,0x596667)
  p.bar([-.62,6.44,0],[0,5.96,0],.024,steel)
  p.bar([.62,6.44,0],[0,5.96,0],.024,steel)
  p.drum(.16,5.78,0,.112,.108,.46,gray)
  p.bar([.15,6,0],[.62,6.57,0],.013,dark)
}

function mailbox(p:ShapeParts){
  p.box(0,.445,0,.087,.89,.088,timber)
  p.box(0,.916,0,.31,.035,.412,brass)
  p.box(0,1.02,0,.316,.195,.43,0x53666a)
  p.put(new CylinderGeometry(.158,.158,.432,9,1,false,0,Math.PI)
    .rotateX(Math.PI/2).rotateZ(Math.PI/2).translate(0,1.07,0),0x607477)
  p.box(.169,1.105,-.058,.019,.151,.022,0xa15349)
  p.box(.169,1.179,-.009,.021,.024,.108,0xa15349)
  p.box(0,1.005,-.218,.26,.167,.017,0x435256)
  p.box(0,1.067,-.229,.097,.023,.019,metal)
}

function fence(p:ShapeParts){
  const white=0xb9b5a3
  for(const x of [-1.085,1.085]){
    p.box(x,.476,0,.137,.952,.132,white)
    p.box(x,.971,0,.154,.043,.143,gray)
  }
  for(const h of [.27,.65])p.box(0,h,.014,2.15,.086,.067,white)
  for(let i=-6;i<=6;i++){
    const x=i*.157
    p.box(x,.495,-.038,.069,.72,.051,i%2?white:0xc8c3ae)
    p.bar([x,.826,-.038],[x,.891,-.038],.035,white,4)
  }
}

function planter(p:ShapeParts){
  p.box(0,.094,0,1.32,.188,.72,0x9d8066)
  p.box(0,.204,0,1.26,.052,.68,brick)
  p.box(0,.234,0,1.13,.035,.56,0x514638)
  for(let i=0;i<15;i++){
    const x=((i%5)-2)*.215+Math.cos(i*1.61)*.035, z=(Math.floor(i/5)-1)*.16+Math.sin(i*1.27)*.025
    const h=.29+Math.sin(i*1.1)**2*.19
    p.bulb(x,h-.04,z,.27,.24,.26,i%3===1?0x657b46:0x475d3a)
    if(i%2!==0)continue
    const flower=i%8===0?0xc69d65:i%3===0?0xdbbd7e:0xb9877f
    for(let k=0;k<5;k++){
      const a=k*Math.PI*2/5
      p.bulb(x+Math.cos(a)*.037,h+.104,z+Math.sin(a)*.037,.066,.042,.066,flower,5,3)
    }
    p.bulb(x,h+.12,z,.043,.035,.043,brass,5,3)
  }
}

/** Thin, bent blades stand out from the soil and leave openings between stems. */
function blade(p:ShapeParts,x:number,y:number,z:number,a:number,height:number,width:number,bend:number,color:number){
  const ex=Math.cos(a),ez=Math.sin(a),ux=-ez*width,uz=ex*width;
  const geometry=new BufferGeometry();
  geometry.setIndex([0,1,2,1,3,2,2,3,4,0,2,1,1,2,3,2,4,3]);
  geometry.setAttribute('position',new Float32BufferAttribute([
    x-ux,y,z-uz,x+ux,y,z+uz,
    x+ex*bend*.24-ux*.69,y+height*.65,z+ez*bend*.24-uz*.69,
    x+ex*bend*.24+ux*.69,y+height*.62,z+ez*bend*.24+uz*.69,
    x+ex*bend,y+height,z+ez*bend,
  ],3));
  geometry.setAttribute('uv',new Float32BufferAttribute([0,0,1,0,0,.6,1,.6,.5,1],2));
  // Explicit blade normals retain sunlight when the second side reverses the face.
  geometry.setAttribute('normal',new Float32BufferAttribute([
    ex,.48,ez,ex,.48,ez,ex,.52,ez,ex,.52,ez,ex,.70,ez,
  ],3));
  p.put(geometry,color);
}

function clump(p:ShapeParts,x:number,y:number,z:number,seed:number,scale:number){
  const hues=[0x65713f,0x767b42,0x4b6535,0x365638,0x92915b] as const;
  for(let i=0;i<11;i++){
    const a=seed*1.63+i*2.399;
    const spread=.052+.022*Math.cos(seed+i*3.17);
    blade(p,x+Math.cos(a)*spread,y,z+Math.sin(a)*spread,a,
      (.18+.32*Math.sin(i*1.97+seed)**2)*scale,.013+.010*Math.sin(seed+i)**2,
      (.10+.16*Math.sin(i*2.33)**2)*scale,hues[(i+seed)%hues.length]);
  }
  if(seed%3!==0)return;
  for(let i=0;i<3;i++){
    const a=i*2.399+seed,dx=Math.cos(a)*(.055+i*.033),dz=Math.sin(a)*(.055+i*.033),h=y+(.49+i*.019)*scale;
    p.bar([x,y+.04,z],[x+dx,h,z+dz],.006,0x666446,4);
    for(let k=0;k<4;k++){
      const turn=k*Math.PI*.5+a, shade=seed%2?0xc19d63:0xb7a78b;
      blade(p,x+dx,h-.012,z+dz,turn,.039,.012,.052,shade);
    }
    p.bulb(x+dx,h+.014,z+dz,.033,.026,.032,0x987141,5,3);
  }
}

function verge(p:ShapeParts){
  // Break the edge into return-grown offshoots and let the terrain show between them.
  for(let i=0;i<15;i++){
    const a=i*2.399, r=Math.sqrt(i/15);
    const x=Math.cos(a)*r*1.56, z=Math.sin(a)*r*.54;
    const scale=.44+.46*(1-.57*r)+.2*Math.sin(i*1.87)**2;
    clump(p,x,.01,z,i,scale);
    if(i%2===0){
      p.put(new SphereGeometry(.5,6,3).scale(.147,.034,.094).rotateY(a)
        .translate(x+.105,.017,z-.042),i%4===0?0x827463:0x716756);
    }
  }
}

function marketbed(p:ShapeParts){
  // A shallow oval of dark mulch, limestone cobbles and native flowers.
  p.put(new CylinderGeometry(.50,.50,.043,20).scale(3.03,1,1.08).translate(0,.022,0),0x594832);
  for(let i=0;i<18;i++){
    const turn=i*2*Math.PI/18, radius=1+.043*Math.sin(i*1.94);
    p.bulb(Math.cos(turn)*1.48*radius,.024,Math.sin(turn)*.52*radius,.17,.073,.13,
      [0x9d9581,0xbab09a,0x847c67][i%3],6,3);
  }
  const petalColors=[0xc9ab51,0x9b7545,0xcbbb74,0xa68b9a,0xb597a4];
  for(let i=0;i<10;i++){
    const turn=i*2.399, radius=Math.sqrt(i/10);
    const x=Math.cos(turn)*1.29*radius,z=Math.sin(turn)*.45*radius;
    const height=.29+.25*Math.sin(i*4.137)**2;
    const leaning=.06+.06*Math.sin(i*3.37)**2,u=Math.cos(turn)*leaning,v=Math.sin(turn)*leaning;
    p.bar([x,.047,z],[x+u,height,z+v],.008,0x59643a,4);
    for(let leaf=0;leaf<4;leaf++){
      const t=.19+.14*leaf, heading=turn+leaf*2.399;
      blade(p,x+u*t,.047+(height-.047)*t,z+v*t,heading,.034,.021,.113,[0x49613a,0x68734b][leaf%2]);
    }
    for(let petal=0;petal<7;petal++){
      blade(p,x+u,height-.012,z+v,turn+petal*2*Math.PI/7,.011,.018,.057,petalColors[i%petalColors.length]);
    }
    p.bulb(x+u,height+.011,z+v,.044,.034,.043,0x785831,5,3);
  }
  for(let i=0;i<4;i++){
    clump(p,-1.05+i*.69,.05,i%2?.30:-.27,i+9,.48);
  }
}

function shrub(p:ShapeParts){
  const shades=[0x566638,0x424c2e,0x61754a,0x6f7b40,0x48593a] as const;
  // Irregular branches and broad leaves join the grass clumps into a low planting bed.
  for(let stem=0;stem<6;stem++){
    const a=stem*2.399, radius=Math.sqrt(stem/6);
    const x=Math.cos(a)*radius*1.31,z=Math.sin(a)*radius*.64;
    const height=.34+.24*Math.sin(stem*2.87+.5)**2;
    const size=.72+.26*Math.sin(stem*.81)**2;
    for(let spray=0;spray<4;spray++){
      const b=spray*2.399+a, rise=height*(.52+.48*Math.sin(b)**2);
      const u=Math.cos(b),v=Math.sin(b),run=(.18+.08*Math.sin(b*3.1)**2)*size;
      p.bar([x,.012,z],[x+u*run,rise,z+v*run],.009,0x615741,4);
      for(let leaf=0;leaf<5;leaf++){
        const t=.31+leaf*.157,angle=b+(leaf%2?1.04:-1.24);
        blade(p,x+u*run*t,rise*t,z+v*run*t,angle,.037+.054*Math.sin(angle)**2,.042*size,.14*size,
          shades[(stem+leaf+spray)%shades.length]);
      }
      if((stem+spray)%6===0){
        const px=x+u*run,py=rise+.024,pz=z+v*run;
        for(let flower=0;flower<5;flower++){
          const angle=flower*2*Math.PI/5;
          blade(p,px,py,pz,angle,.014,.017,.048,0xc7ae87);
        }
        p.bulb(px,py+.015,pz,.043,.039,.043,0x92764a,5,3);
      }
    }
  }
  for(let i=0;i<6;i++){
    const a=i*2.399+.9;
    clump(p,Math.cos(a)*(1.01+.17*Math.sin(i*1.4)),.006,Math.sin(a)*.615,i+3,.43);
  }
}

function flowerpot(p:ShapeParts){
  p.drum(0,.225,0,.202,.303,.45,0x69574a,12);
  p.drum(0,.453,0,.301,.307,.034,0x806451,12);
  p.drum(0,.472,0,.265,.262,.018,0x4b4233,10);
  for(let i=0;i<4;i++){
    const a=i*2.399;
    clump(p,Math.cos(a)*.113,.478,Math.sin(a)*.113,i+1,.43);
  }
}

function bollard(p:ShapeParts){
  p.drum(0,.02,0,.117,.116,.04,steel,10);
  p.drum(0,.42,0,.071,.071,.79,dark,10);
  p.drum(0,.728,0,.072,.072,.026,0xaea995,10);
  p.drum(0,.816,0,.071,.052,.065,dark,10);
}

function bicycle(p:ShapeParts){
  for(const x of [-.62,.62]){
    p.put(new TorusGeometry(.31,.027,5,14).translate(x,.338,0),0x292c2a)
    p.put(new TorusGeometry(.285,.014,4,14).translate(x,.338,0),metal)
    p.bar([x,.338,-.046],[x,.338,.046],.027,steel)
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7
      p.bar([x,.338,0],[x+Math.cos(a)*.279,.338+Math.sin(a)*.279,0],.006,metal,4)
    }
  }
  const frame=0x44716f, rear=[-.62,.338,0] as const, seat=[-.24,.73,0] as const
  const crank=[-.10,.329,0] as const, fork=[.415,.735,0] as const
  p.bar(rear,seat,.019,frame);p.bar(rear,crank,.018,frame);p.bar(seat,crank,.023,frame)
  p.bar(seat,fork,.020,frame);p.bar(crank,fork,.023,frame)
  for(const z of [-.043,.043])p.bar([.415,.735,z],[.62,.338,z],.024,frame)
  p.bar([-.24,.73,0],[-.286,.914,0],.019,steel)
  p.box(-.318,.931,0,.22,.06,.12,dark)
  p.bar(fork,[.372,1.007,0],.024,steel)
  p.bar([.374,1.013,-.27],[.374,1.013,.27],.022,dark)
  p.bar([-.10,.329,-.11],[-.1,.329,.11],.020,metal)
  p.box(-.10,.329,.15,.131,.025,.076,dark)
}

function stonePlanter(p:ShapeParts){
  const buff=[0xa5a090,0xa49a84,0xb4a78c,0x978c7b,0xb4ad9e];
  p.box(0,.062,0,2.79,.124,1.38,0x858071);
  p.box(0,.217,0,2.64,.12,1.19,0x473729);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++){
      const x=-1.15+i*.458;
      p.box(x,.225,side*.64,.445,.23,.19,buff[(i+(side>0?1:0))%buff.length]);
    }
    for(let i=0;i<3;i++)p.box(side*1.32,.225,-.385+i*.387,.19,.23,.376,buff[(i+2)%buff.length]);
  }
  const leaves=[0x3f633e,0x50743e,0x567747,0x638453,0x426c43];
  const flowers=[0xb75a51,0xd08f59,0xd7bf69,0xc098a3,0x938aaa];
  for(let i=0;i<8;i++){
    const a=i*2.399,x=1.11*Math.cos(a)*Math.sqrt(i/8),z=.49*Math.sin(a)*Math.sqrt(i/8);
    const y=.52+.22*Math.sin(i*1.45)**2;
    p.bar([x,.253,z],[x+.06,y,z+.02],.012,0x4f6239,4);
    for(let leaf=0;leaf<8;leaf++){
      const angle=a+leaf*2.399,reach=.026+(leaf%3)*.021;
      blade(p,x+Math.cos(angle)*reach,.29+(leaf%4)*.053,z+Math.sin(angle)*reach,angle,
        .075+.048*Math.sin(angle)**2,.031+.013*(leaf%2),.14+.028*(leaf%3),leaves[(i+leaf+1)%leaves.length]);
    }
    for(let k=0;k<6;k++){
      const angle=k*Math.PI/3+a;
      p.bulb(x+.06+Math.cos(angle)*.052,y,z+.02+Math.sin(angle)*.052,.085,.043,.078,
        flowers[i%flowers.length],5,3);
    }
    p.bulb(x+.06,y+.021,z+.02,.058,.045,.056,0x8f643e,6,3);
  }
}

function hedge(p:ShapeParts){
  const greens=[0x4b5936,0x556747,0x657854,0x718253,0x39492e,0x7a803f];
  for(let i=0;i<9;i++){
    const x=-.90+i*.222, a=i*2.399;
    p.bulb(x,.32+.05*Math.sin(a),.08*Math.cos(a),.53,.55,.76,greens[i%greens.length],7,5);
    for(let k=0;k<10;k++){
      const turn=k*2.399+a, reach=.24+.091*Math.sin(k*1.43)**2, y=.27+.30*(1-k/12);
      blade(p,x+Math.cos(turn)*reach,y,Math.sin(turn)*reach,turn,.055,.04,.13,greens[(i+2*k)%greens.length]);
    }
  }
}

type BedShrub = readonly [x:number, z:number, width:number, height:number];

function yardLeaves(p:ShapeParts,shrubs:readonly BedShrub[]){
  const palette=[0x35462b,0x435936,0x516541,0x5c704b,0x697d52,0x778659,0x727844];
  const batches=palette.map(color=>({color,positions:[] as number[],indices:[] as number[]}));

  for(const [plant,[x,z,width,height]] of shrubs.entries()){
    for(let spray=0;spray<11;spray++){
      const angle=plant*1.39+spray*2.399;
      const reach=width*(.20+.22*Math.sin(spray*1.94+plant)**2);
      const rise=height*(.60+.34*Math.cos(spray*2.17+plant)**2);
      const dx=Math.cos(angle)*reach,dz=Math.sin(angle)*reach*.77;
      if(spray%6===0)p.bar([x,.05,z],[x+dx*.78,rise*.80,z+dz*.78],.009,0x514a35,4);

      for(let leaf=0;leaf<5;leaf++){
        const along=.31+leaf*.145,turn=angle+(leaf%2?-1:1)*(.68+.18*Math.sin(spray+leaf));
        const ux=Math.cos(turn),uz=Math.sin(turn);
        const px=x+dx*along,pz=z+dz*along;
        const y=.028+rise*(.38+.62*along)+.030*Math.sin(plant+leaf*2.3);
        const length=.135+.067*Math.sin(spray*1.8+leaf)**2;
        const halfWidth=.032+.015*Math.sin(plant+leaf*1.17+spray)**2;
        const tilt=.019+.037*Math.cos(spray+leaf*.37);
        const tipX=px+ux*length,tipZ=pz+uz*length;
        const midX=px+ux*length*.49,midZ=pz+uz*length*.49,midY=y+tilt*.52;
        const shade=(plant*5+spray*2+leaf+(leaf>2?1:0))%palette.length;
        const {positions,indices}=batches[shade],first=positions.length/3;
        // A short folded leaf has a raised midrib and an underside.
        positions.push(px,y,pz,
          midX+uz*halfWidth,midY,midZ-ux*halfWidth,
          tipX,y+tilt,tipZ,
          midX-uz*halfWidth,midY,midZ+ux*halfWidth,
          midX,midY+.013,midZ,midX,midY-.006,midZ);
        for(let edge=0;edge<4;edge++){
          const a=first+edge,b=first+(edge+1)%4;
          indices.push(b,a,first+4,a,b,first+5);
        }
      }
    }
  }
  for(const {positions,indices,color} of batches){
    const geometry=new BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(new Float32Array(positions.length/3*2),2));
    geometry.computeVertexNormals();
    p.put(geometry,color);
  }
}

function yardBed(p:ShapeParts){
  p.put(new CylinderGeometry(.50,.50,.034,16).scale(4.20,1,1.43).translate(0,.018,0),0x65513c)
  yardLeaves(p,[[-1.17,-.11,.93,.70],[-.49,.12,.92,.79],[.34,-.16,.99,.63],[1.12,.11,.85,.56]]);
  // Buff limestone at the outer ends leaves the middle bed edge informal.
  for(const side of [-1,1])for(let i=0;i<3;i++){
    p.bulb(side*(1.38+i*.18),.044,-.43+i*.11,.25,.13,.19,i%2?0x938776:0xafa18c,6,3)
  }
}

function bikeStand(p:ShapeParts){
  for(const z of [-.36,.3,.57]){
    for(const x of [-.27,.27])p.drum(x,.018,z,.075,.075,.036,gray);
    p.bar([-.27,.025,z],[-.27,.57,z],.025,dark);
    p.bar([.27,.025,z],[.27,.57,z],.025,dark);
    for(let i=0;i<7;i++){
      const a=i*Math.PI/7,b=(i+1)*Math.PI/7;
      p.bar([-.27*Math.cos(a),.57+.27*Math.sin(a),z],
        [-.27*Math.cos(b),.57+.27*Math.sin(b),z],.025,dark,5);
    }
  }
  bicycle(p);
}

/** Young ornamental street tree in an iron grate: reads as a tall rounded crown at mid distance. */
function streetTree(p:ShapeParts){
  const iron=0x33373a, bark=0x5b4a3b, greens=[0x4a6a3a,0x58783f,0x3f5e37,0x67834a,0x4d6f40]
  p.box(0,.03,0,1.2,.06,1.2,0x7d7a70)
  p.box(0,.065,0,1.04,.03,1.04,iron)
  for(let i=-2;i<=2;i++){
    p.box(i*.2,.085,0,.035,.02,1.04,0x24282a)
    p.box(0,.085,i*.2,1.04,.02,.035,0x24282a)
  }
  p.drum(0,1.5,0,.09,.12,2.9,bark,6)
  p.bar([0,2.2,0],[.45,3.2,.1],.045,bark,5)
  p.bar([0,2.4,0],[-.4,3.4,-.2],.045,bark,5)
  const crown=[[0,3.9,0,1.55,1.35],[.55,3.45,.15,1.15,.95],[-.55,3.5,-.2,1.2,.95],[.1,4.55,-.1,1.05,.8],
    [-.1,3.4,.55,1.0,.8],[.15,3.55,-.55,1.0,.8],[.7,4.2,-.3,.9,.7],[-.7,4.15,.3,.9,.7]] as const
  for(const [i,[x,y,z,w,h]] of crown.entries())p.bulb(x,y,z,w,h,w*.95,greens[i%greens.length],8,6)
}

function utilityBox(p:ShapeParts){
  p.box(0,.05,0,.82,.1,.5,0x7e7c72)
  p.box(0,.62,0,.7,1.08,.4,0x4c5c4f)
  p.box(0,1.19,0,.76,.06,.46,0x3b473d)
  for(const x of [-.17,.17])p.box(x,.6,.205,.3,.86,.012,0x56685a)
  p.box(0,.62,.212,.02,.86,.01,0x2b332d)
  p.box(0,.99,.215,.12,.04,.012,0x9aa296)
}

function canvas(p:ShapeParts, points:readonly (readonly [number,number,number])[],color:number){
  const g=new BufferGeometry()
  const n=points.length,indices:number[]=[]
  for(let i=1;i+1<n;i++)indices.push(0,i,i+1,n,n+i+1,n+i)
  g.setAttribute('position',new Float32BufferAttribute([...points,...points].flat(),3))
  g.setAttribute('uv',new Float32BufferAttribute(new Float32Array(n*4),2))
  g.setIndex(indices)
  g.computeVertexNormals()
  p.put(g,color)
}

function cafeSet(p:ShapeParts){
  const warm=0xb79b7d, iron=0x37413c, teak=0x866c50
  p.drum(0,.041,0,.25,.23,.082,0x6e6252)
  p.drum(0,1.19,0,.022,.019,2.36,iron,6)
  p.drum(0,.727,0,.51,.51,.055,teak,12)
  p.drum(0,.754,0,.492,.492,.009,0xa18967,12)
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,b=a+Math.PI/4
    const edge=(θ:number,y:number,r:number): [number,number,number]=>[Math.cos(θ)*r,y,Math.sin(θ)*r]
    const cloth=i%2?0xcfc0a1:warm
    canvas(p,[[0,2.595,0],edge(a,2.48,.44),edge(a,2.18,1.24),edge(b,2.18,1.24),edge(b,2.48,.44)],cloth)
    canvas(p,[edge(a,2.18,1.24),edge(a,2.095,1.24),edge(b,2.095,1.24),edge(b,2.18,1.24)],cloth)
    p.bar([0,2.48,0],edge(a,2.177,1.24),.008,0x61604d,4)
  }
  p.drum(0,2.612,0,.035,.023,.034,iron,6)
  for(const side of [-1,1]){
    const x=side*.93
    for(const z of [-.18,.18]){
      p.bar([x-side*.19,0,z],[x-side*.16,.45,z*.89],.015,iron,4)
      p.bar([x+side*.19,0,z],[x+side*.17,.83,z*.94],.015,iron,4)
      p.bar([x-side*.17,.44,z],[x+side*.17,.44,z],.017,iron,4)
    }
    for(let j=-1;j<=1;j++)p.box(x,.455,j*.117,.36,.025,.102,teak)
    for(const y of [.63,.735,.82])p.box(x+side*.173,y,0,.028,.064,.35,teak)
  }
  p.drum(.236,.82,-.138,.036,.046,.117,0xe2d9c3,7)
  p.drum(.236,.881,-.138,.044,.044,.009,0xf2ede0,7)
  p.box(-.24,.782,.19,.13,.027,.146,0x46554c)
}

function marketStall(p:ShapeParts){
  const frame=0x65513e, counter=0x7f6247
  for(const x of [-1.29,1.29])for(const z of [-.89,.89]){
    p.box(x,.047,z,.21,.093,.20,0x77736a)
    p.box(x,1.061,z,.052,2.02,.058,frame)
  }
  for(const z of [-.89,.89])p.box(0,2.055,z,2.64,.067,.052,frame)
  for(let i=0;i<8;i++){
    const a=-1.43+i*.356,b=a+.356,cloth=i%2?0x9a7a64:0xe5cfaa
    canvas(p,[[a,2.09,-1.05],[a,2.68,0],[b,2.68,0],[b,2.09,-1.05]],cloth)
    canvas(p,[[a,2.68,0],[a,2.09,1.05],[b,2.09,1.05],[b,2.68,0]],cloth)
    for(const side of [-1,1])canvas(p,[[a,2.09,side*1.05],[a,1.975,side*1.05],[b,1.975,side*1.05],[b,2.09,side*1.05]],cloth)
  }
  for(const x of [-1.1,1.1])p.box(x,.445,.46,.084,.88,.91,frame)
  p.box(0,.903,.46,2.46,.091,.86,counter)
  for(const [i,x] of [-.83,-.26,.32,.87].entries()){
    p.box(x,.985,.43,.49,.102,.53,0x74563b)
    p.box(x,1.064,.70,.51,.14,.022,counter)
    p.box(x,1.064,.165,.51,.14,.022,counter)
    for(const side of [-1,1])p.box(x+side*.245,1.057,.432,.025,.139,.51,counter)
    const shades=[0x96704b,0xba8543,0x667242,0x8b5342]
    for(let j=0;j<6;j++){
      const a=j*2.399963+i,r=.064+j*.024
      p.bulb(x+Math.sin(a)*r,1.075+(j%2)*.021,.417+Math.cos(a)*r,.122,.107,.115,shades[i],6,3)
    }
  }
  // Retain open sides so the frames and crates stay legible from the road.
  for(let i=0;i<8;i++)p.box(0,.205+i*.077,.87,2.29,.065,.048,i%2?0x776248:0x896d51)
  p.box(-.69,.29,-.62,.71,.37,.50,0x88725a)
  p.box(-.69,.492,-.62,.72,.047,.49,counter)
}

function cycleShelter(p:ShapeParts){
  const frame=0x49534d, rubber=0x30312f, alloy=0x8e9490
  for(const x of [-1.64,1.64])for(const z of [-.73,.73]){
    const y=2.14+(z>.0?.2:0)
    p.box(x,.042,z,.16,.081,.18,0x77786c)
    p.box(x,y*.5,z,.064,y,.068,frame)
  }
  for(let j=0;j<5;j++){
    const x=-1.44+.72*j
    p.put(new BoxGeometry(.716,.034,1.88).rotateX(-.126).translate(x,2.25,0),j%2?0xa5aaa0:0x949e93)
    p.put(new BoxGeometry(.028,.053,1.86).rotateX(-.126).translate(x-.38,2.266,0),0x535e56)
  }
  p.bar([-1.66,1.28,.725],[1.66,1.28,.725],.022,frame,5)
  for(const [i,x] of [-1.09,.14,1.30].entries()){
    const z=i%2?.02:-.04,c=[0x687d71,0x964c41,0x485c6d][i]
    const r=.318
    for(const q of [-.6,.60]){
      p.put(new TorusGeometry(r,.021,3,12).rotateY(Math.PI/2).translate(x,.348,z+q),rubber)
      p.put(new TorusGeometry(r-.031,.008,3,10).rotateY(Math.PI/2).translate(x,.348,z+q),alloy)
      for(let j=0;j<3;j++){
        const a=j*Math.PI*2/3+.33
        p.bar([x,.348,z+q],[x,.348+Math.sin(a)*.279,z+q+Math.cos(a)*.279],.0035,alloy,3)
      }
    }
    const hub=[x,.35,z+.6] as const, crank=[x,.337,z-.063] as const,
      head=[x,.715,z+.389] as const, seat=[x,.714,z-.302] as const, back=[x,.35,z-.6] as const
    for(const [a,b] of [[hub,head],[head,crank],[crank,seat],[seat,head],[seat,back],[back,crank]] as const)p.bar(a,b,.017,c,5)
    p.bar(seat,[x,.794,z-.327],.013,alloy,4)
    p.box(x,.801,z-.335,.127,.022,.178,rubber)
    p.bar(head,[x,.887,z+.419],.012,alloy,4)
    p.bar([x-.154,.887,z+.419],[x+.154,.887,z+.419],.013,rubber,4)
    p.bar([x-.23,.09,z+.63],[x-.23,.54,z+.63],.022,frame)
  }
}

function patioPlanter(p:ShapeParts){
  const buff=0xaaa08b
  p.box(0,.167,0,3.13,.329,1.13,0x827a68)
  for(const side of [-1,1]){
    p.box(0,.356,side*.49,3.15,.094,.147,buff)
    p.box(side*1.5,.356,0,.16,.094,1.11,buff)
  }
  p.box(0,.304,0,2.88,.073,.83,0x58493a)
  const hues=[0x4a6042,0x4f6960,0x696f54,0x526547]
  for(let i=0;i<9;i++){
    const x=-1.263+i*.318,z=Math.cos(i*2.31)*.12,scale=.55+(i%3)*.105
    p.bulb(x,.44,z,scale*.54,scale*.32,scale*.6,hues[i%hues.length],6,3)
    for(let j=0;j<9;j++){
      const a=i*1.604+j*2.4,r=.03+(j%3)*.055
      blade(p,x+Math.cos(a)*r,.366+(j%2)*.16,z+Math.sin(a)*r,a,.27+(i*j%5)*.034,.021,.16,hues[(i+j)%hues.length])
    }
    if(i%3===1)for(let j=0;j<3;j++){
      const x1=x+.06*(j-1),z1=z+(j-1)*.064,h=.8+(j%2)*.066
      p.bar([x1,.44,z1],[x1,h,z1],.004,0x66744e,4)
      p.bulb(x1,h,z1,.046,.044,.045,i%2?0xc7ac88:0xa58194,5,3)
    }
  }
}

function yardScreen(p:ShapeParts){
  const stone=0xa39784
  p.box(0,.14,0,3.34,.28,.43,0x8b806f)
  for(const side of [-1,1])p.box(side*1.53,.406,0,.36,.81,.42,stone)
  for(const x of [-1.53,1.53])p.box(x,.827,0,.413,.059,.47,0xb6ab95)
  p.box(0,.30,0,3.37,.056,.44,stone)
  for(const y of [.47,.86])p.box(0,y,0,2.83,.063,.043,0x564e45)
  for(let i=0;i<20;i++){
    const x=-1.327+i*.14,y=.588+Math.sin(i*.8)*.017
    p.box(x,y,.012,.076,.626,.038,i%3?0x7b6d5c:0x887666)
    for(const top of [.47,.862])p.box(x,top,.033,.013,.011,.006,0x564f48)
  }
}

function wayfinding(p:ShapeParts){
  const green=0x334f50, white=0xdad8c1, muted=0xb0b7a6
  p.box(0,.043,0,.34,.085,.35,0x9e9688)
  p.drum(0,.26,0,.069,.057,.38,dark)
  p.drum(0,1.08,0,.038,.037,1.89,green)
  p.box(0,1.636,0,.78,1.12,.097,green)
  p.box(0,2.207,0,.829,.046,.131,dark)
  for(const side of [-1,1]){
    const z=side*.049
    p.box(0,1.816,z,.643,.61,.018,0x577369)
    p.box(0,1.414,z,.643,.145,.018,0x6b8175)
    p.box(0,1.289,z,.643,.078,.018,0x5e786b)
    // Compact map and accessible walking arrows on both approaches.
    for(const [x,y,w,h] of [[-.18,1.765,.18,.16],[.13,1.96,.24,.087],[.16,1.77,.124,.13],[-.14,2.03,.20,.065]]){
      p.box(x,y,z*1.25,w,h,.009,muted)
    }
    p.bar([-.24,1.67,z*1.36],[.06,1.83,z*1.36],.012,white,4)
    p.bar([.06,1.83,z*1.36],[.22,1.91,z*1.36],.012,white,4)
    for(const x of [-.20,.18]){
      p.bulb(x,1.415,z*1.38,.050,.050,.012,white,6,4)
      p.box(x,1.369,z*1.36,.02,.037,.008,white)
    }
    p.box(.05,1.29,z*1.36,.21,.017,.008,white)
    p.bar([.15,1.29,z*1.36],[.103,1.315,z*1.36],.010,white,4)
    p.bar([.15,1.29,z*1.36],[.103,1.265,z*1.36],.010,white,4)
  }
}

function trailStation(p:ShapeParts){
  const frame=0x425955, foot=0x8e8274, aluminum=0xa0a5a0
  for(const x of [-1.28,.16]){
    p.box(x,.057,-.48,.23,.112,.23,foot)
    p.box(x,.95,-.48,.087,1.88,.1,frame)
  }
  p.box(-.56,1.530,-.483,1.46,.71,.085,frame)
  p.box(-.56,1.535,-.433,1.31,.57,.024,0xbbc3a6)
  p.box(-.56,1.785,-.415,1.26,.095,.015,0x59786a)
  p.box(-.56,1.925,-.49,1.58,.055,.31,0x5a6e64)
  p.box(-.56,1.490,-.412,.97,.071,.015,0xabb58d)
  for(const [a,b] of [[[ -1.11,1.41],[ -.71,1.61]],[[ -.71,1.61],[ -.40,1.46]],[[ -.40,1.46],[ -.06,1.59]]] as const){
    p.bar([...a,-.399],[...b,-.399],.012,0x778a61,4)
  }
  p.box(.85,.623,-.128,.438,1.244,.494,0x535a53)
  p.box(.85,1.249,-.123,.47,.038,.526,aluminum)
  p.box(.85,1.270,-.091,.236,.028,.167,dark)
  // Short repair stand and attached pump on the edge of the turnout.
  p.drum(1.22,.04,.47,.11,.086,.08,foot,6)
  p.bar([1.22,.055,.47],[1.22,1.38,.47],.025,frame)
  p.bar([1.22,1.38,.47],[.94,1.39,.47],.022,frame)
  p.bar([1.22,1.36,.47],[1.03,.95,.47],.008,aluminum,4)
  p.bar([1.03,.95,.47],[1.15,.61,.47],.007,aluminum,4)
  p.box(-.57,.50,.434,1.38,.083,.47,0x827557)
  for(const x of [-1.09,-.06])p.box(x,.244,.356,.09,.488,.46,frame)
}

function bannerLamp(p:ShapeParts){
  lamp(p)
  p.bar([.02,3.04,0],[.65,3.04,0],.018,dark)
  p.bar([.02,2.27,0],[.64,2.27,0],.014,dark)
  canvas(p,[[.07,3.025,0],[.621,3.025,0],[.606,2.425,.038],[.331,2.303,.043],[.093,2.425,.024]],0x456f68)
  for(const side of [-1,1]){
    const z=side*.013
    p.box(.341,2.935,z,.31,.022,.010,0xc7b894)
    p.box(.341,2.534,z+.022,.31,.022,.010,0xc7b894)
    p.bar([.225,2.625,z+.024],[.351,2.838,z+.009],.012,0xe0d4ae,4)
    p.bar([.351,2.838,z+.009],[.48,2.625,z+.024],.012,0xe0d4ae,4)
    p.bar([.216,2.626,z+.024],[.491,2.626,z+.024],.011,0xe0d4ae,4)
  }
}

const make:Readonly<Record<DressingKind,(parts:ShapeParts)=>void>> = {
  lamp,sign,hydrant,bench,bin,pole,mailbox,fence,planter,bicycle,verge,shrub,flowerpot,bollard,trailboard,marketbed,
  stonePlanter,hedge,bikeStand,streetTree,utilityBox,yardBed,cafeSet,marketStall,cycleShelter,patioPlanter,yardScreen,
  wayfinding,trailStation,bannerLamp,
}

export function replicaFurnitureGeometry(kind:DressingKind){
  const parts=builder(kind==='lamp'||kind==='bannerLamp')
  make[kind](parts)
  return parts.finish()
}
