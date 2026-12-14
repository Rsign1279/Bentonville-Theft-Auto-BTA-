/** Original room studies for the template names in the replica's entrance export. */
export const replicaRoomTemplates = {
  classroom: [9, 10, 3.35, 'Classroom'], hall: [6, 18, 3.6, 'Locker hall'],
  gym: [26, 36, 8.2, 'Gymnasium'], cafeteria: [15, 14, 4.1, 'Cafeteria'],
  stacks: [14, 14, 3.8, 'School library'], office: [9, 8, 3.1, 'Front office'],
  lab: [11, 11, 3.5, 'Science lab'], welcome: [11, 10, 3.6, 'Welcome desk'],
  pool: [21, 29, 6.5, 'Aquatics'], court: [19, 30, 7, 'Gym courts'],
  fitness: [12, 12, 3.6, 'Fitness room'], studio: [10, 9, 3.3, 'Activity studio'],
  reading: [13, 12, 4.4, 'Reading room'], cafe: [7, 8, 3.2, 'Coffee bar'],
  shop: [6, 7, 3, 'Shop floor'], gallery: [12, 13, 4.9, 'Art gallery'],
  exhibit: [8, 9, 3.3, 'Exhibit hall'], garage: [5, 6, 3, 'Garage'],
  hangar: [19, 22, 6, 'Hangar'], market: [12, 12, 4.4, 'Market hall'],
  work: [7, 8, 3, 'Office'], workshop: [8, 9, 3.5, 'Workshop'],
  discovery: [12, 11, 4.5, 'Discovery lab'], living: [5.6, 5.6, 2.7, 'Living room'],
  kitchen: [4.4, 4.8, 2.7, 'Kitchen'], bedroom: [4.2, 4.8, 2.7, 'Bedroom'],
  loft: [3.8, 4.4, 2.5, 'Loft'], nook: [2.8, 3, 2.3, 'Study'],
  shed: [2.6, 3, 2.3, 'Tool room'], micro: [1.6, 1.8, 2.1, 'Reading nook'],
  sanctuary: [6.4, 7.4, 3.7, 'Assembly room'], dining: [5.6, 5.6, 2.9, 'Dining room'],
  freight: [6.4, 7.4, 3.7, 'Warehouse'], mail: [3.8, 4.4, 2.7, 'Apartment lobby'],
  stairs: [3.4, 6.6, 5.61, 'Stair hall'],
} as const;

export type ReplicaRoomTemplate = keyof typeof replicaRoomTemplates;
export type RoomBox = {x: number; y: number; z: number; w: number; h: number; d: number; tint: number; yaw: number; solid: boolean; finish: 'surface'|'glass'|'light'};
export type RoomPerson = {x: number; z: number; face: number; shirt: number; skin: number; activity: 'read'|'stand'|'stretch'};
export type RoomSign = {x: number; y: number; z: number; text: string; width: number; face: number};

export const poolHalfWidth = 8.4;
export const poolHalfDepth = 11.43;
export const poolSurface = .062;
export const poolDepth = 2.15;
export const stairRise = 3.06;
const stairCount = 18, tread = .255, stairStart = 2.05;
const wallThickness = .14;
const wood = 0xa47c55, darkWood = 0x654733, maple = 0xceab7e;
const steel = 0x657382, metal = 0xa8b6bd, white = 0xe7e4db, dark = 0x25313a;
const stone = 0x8f8d87, tile = 0xceccc3, blue = 0x325c7e, glass = 0x95b6c9;
const colors = [0x98584d, 0x4f6c84, 0x7c976e, 0xb89156, 0x6e6082, 0x9fada5];

export function roomTemplate(key: string): ReplicaRoomTemplate {
  const base = key.startsWith('west-') ? key.slice(5) : key;
  return Object.hasOwn(replicaRoomTemplates, base) ? base as ReplicaRoomTemplate : 'micro';
}

export function poolContains(x: number, z: number) {
  return Math.abs(x) < poolHalfWidth && Math.abs(z) < poolHalfDepth;
}

export function stairLandingZ() {
  return stairStart - stairCount*tread - .35;
}

export function roomGround(template: ReplicaRoomTemplate, x: number, z: number) {
  if (template === 'pool' && poolContains(x, z)) return poolSurface - poolDepth;
  if (template === 'stairs' && Math.abs(x) < 1.48 && z < stairStart) {
    return Math.min(stairRise, Math.ceil((stairStart-z)/tread)*stairRise/stairCount);
  }
  return 0;
}

export interface RoomPlan {
  width: number;
  depth: number;
  height: number;
  template: ReplicaRoomTemplate;
  title: string;
  accent: number;
  boxes: RoomBox[];
  people: RoomPerson[];
  signs: RoomSign[];
}

export function planReplicaRoom(key: string, seed: number, west: boolean): RoomPlan {
  const template = roomTemplate(key);
  const [width, depth, height, title] = replicaRoomTemplates[template];
  const w = width*.5, d = depth*.5;
  const boxes: RoomBox[] = [], signs: RoomSign[] = [], people: RoomPerson[] = [];
  const civic = ['classroom','hall','gym','cafeteria','stacks','office','lab','welcome','pool','court','fitness','studio'].includes(template);
  const accent = west ? 0x36566e : civic ? 0x8d5d38 : colors[Math.abs(seed)%colors.length];
  const industrial = ['garage','hangar','workshop','shed','freight'].includes(template);
  const hardwood = ['living','bedroom','nook','micro','loft','dining','sanctuary','studio','gym','court','gallery','reading'].includes(template);
  const box = (x: number, y: number, z: number, bw: number, bh: number, bd: number, tint: number,
    solid = false, yaw = 0, finish: RoomBox['finish'] = 'surface') => {
    boxes.push({x,y,z,w:bw,h:bh,d:bd,tint,yaw,solid,finish});
  };
  const solid = (x: number, bottom: number, z: number, bw: number, bh: number, bd: number, tint: number) =>
    box(x,bottom+bh*.5,z,bw,bh,bd,tint,true);
  const floor = (x: number, y: number, z: number, bw: number, bd: number, tint: number) =>
    box(x,y-.09,z,bw,.18,bd,tint,true);
  const sign = (text: string, x: number, y: number, z: number, size: number, face = 0) => signs.push({text,x,y,z,width:size,face});
  const led = (x: number, y: number, z: number, bw: number, bd: number, tint = 0xffe7be) =>
    box(x,y,z,bw,.035,bd,tint,false,0,'light');
  const person = (x: number, z: number, face: number, activity: RoomPerson['activity'], variant = 0) =>
    people.push({x,z,face,activity,shirt:colors[(Math.abs(seed)+variant)%colors.length],skin:[0x84563b,0xc89872,0x66462e,0x9e704d][variant%4]});

  function desk(x: number, z: number, bw = 1.14, bd = .63, bh = .77, tint = maple) {
    solid(x,bh-.10,z,bw,.10,bd,tint);
    for (const dx of [-1,1]) for (const dz of [-1,1])
      box(x+dx*(bw*.5-.10),bh*.48,z+dz*(bd*.5-.08),.055,bh*.96,.055,steel);
  }
  function chair(x: number, z: number, tint = accent, side = 1) {
    solid(x,.42,z,.44,.1,.44,tint);
    box(x,.67,z+side*.18,.43,.36,.09,tint,true);
    for (const dx of [-1,1]) for (const dz of [-1,1]) box(x+dx*.16,.21,z+dz*.16,.04,.42,.04,steel);
  }
  function book(x: number, y: number, z: number, tint = accent) { box(x,y,z,.20,.025,.27,tint); }
  function bench(x: number, z: number, bw = 1.8, tint = wood) {
    solid(x,.43,z,bw,.12,.44,tint);
    for (const side of [-1,1]) box(x+side*(bw*.5-.13),.24,z,.12,.48,.32,metal);
  }
  function rack(x: number, z: number, bw = 1.48, bd = .39, filled = true, levels = 4) {
    const top = .29+levels*.35;
    solid(x,0,z,bw,top,bd,wood);
    // Dark inset reads as shelf recess. Add individual books and stock in both directions.
    for (const side of [-1,1]) for (let row = 0; row < levels; row++) {
      const y = .31+row*.35;
      box(x,y,z+side*bd*.5,bw-.08,.29,.014,darkWood);
      box(x,y-.16,z+side*bd*.53,bw,.045,.045,maple);
      if (filled) for (let column = 0; column < Math.floor(bw/.105)-1; column++) {
        const h = .14 + ((row*17+column*13+seed)%10+10)%10*.012;
        box(x-bw*.5+.098+column*.105,y-.14+h*.5,z+side*bd*.535,.081,h,.027,colors[(column+row)%colors.length]);
      }
    }
  }
  function counter(x: number, z: number, bw: number, bd = .65, tint = wood) {
    solid(x,0,z,bw,.92,bd,tint);
    box(x,.935,z,bw+.12,.09,bd+.10,maple);
    for (let n = 1; n < Math.ceil(bw/.48); n++) box(x-bw*.5+bw*n/Math.ceil(bw/.48),.43,z+bd*.51,.012,.77,.015,darkWood);
  }
  function planter(x: number, z: number, size = .35) {
    solid(x,0,z,size,.32,size,0x998577);
    box(x,.46,z,.045,.34,.045,0x4b6b3f);
    for (let p = 0; p < 5; p++) {
      const a = p*2.4;
      box(x+Math.cos(a)*size*.25,.61+p*.045,z+Math.sin(a)*size*.25,.16,.07,.25,p%2?0x527847:0x728856,false,a);
    }
  }
  function windowStrip(onEast: boolean, z: number, bw: number, wh = 1.35, top = 2.65) {
    const side = onEast ? 1 : -1;
    const x = side*(w-.04);
    box(x,top-wh*.5,z,.045,wh,bw,glass,false,0,'glass');
    for (const edge of [-1,1]) {
      box(x-side*.03,top-wh*.5+edge*wh*.5,z,.09,.055,bw+.07,white);
      box(x-side*.03,top-wh*.5,z+edge*bw*.5,.09,wh,.06,white);
    }
    for (let i = 1; i < Math.ceil(bw/.9); i++)
      box(x-side*.03,top-wh*.5,z-bw*.5+bw*i/Math.ceil(bw/.9),.08,wh,.044,steel);
  }

  function wallDetails() {
    const wallColor = industrial ? 0xc0bbb0 : 0xe4dfd1;
    for (const side of [-1,1]) {
      solid(side*(w+wallThickness*.5),-.17,0,wallThickness,height+.17,depth+wallThickness,wallColor);
      solid(0,-.17,side*(d+wallThickness*.5),width+wallThickness,height+.17,wallThickness,wallColor);
      box(side*(w-.017),.095,0,.04,.19,depth,accent);
      box(0,.095,side*(d-.017),width,.19,.04,accent);
      if (template === 'pool' || template === 'gym' || template === 'court' || template === 'hangar') {
        box(side*(w-.021),2.12,0,.04,.26,depth,accent);
        for (let z = -d+3; z < d-2; z += 4.3) windowStrip(side === 1,z,2.9,1.55,height-1.05);
      } else if (width > 3.5 && !industrial && template !== 'stairs') {
        windowStrip(side === 1,-depth*.24, Math.min(3, depth*.32), Math.min(1.04,height*.36),height-.38);
      }
    }
    solid(0,height,0,width+.25,.14,depth+.25,0xefeee7);
    const longitudinal = Math.max(1,Math.floor(depth/4.9));
    const across = Math.max(1,Math.floor(width/6));
    for (let row = 0; row < longitudinal; row++) for (let i = 0; i < across; i++) {
      const x = -w+width*(i+1)/(across+1), z = -d+depth*(row+1)/(longitudinal+1);
      box(x,height-.13,z,Math.min(width*.65,1.35),.17,.36,steel);
      led(x,height-.232,z,Math.min(width*.58,1.24),.29);
    }
    if (template !== 'stairs') sign(title,0,height-.5,d-.017,Math.min(width*.75,2.5),Math.PI);
  }

  function floorDetails() {
    if (template === 'pool') {
      const side = w-poolHalfWidth, end = d-poolHalfDepth;
      for (const s of [-1,1]) {
        floor(s*(poolHalfWidth+side*.5),0,0,side,depth,tile);
        floor(0,0,s*(poolHalfDepth+end*.5),poolHalfWidth*2,end,tile);
        const bottom = poolSurface-poolDepth;
        solid(s*(poolHalfWidth+.08),bottom,0,.16,-bottom,poolHalfDepth*2,0x78a7ac);
        solid(0,bottom,s*(poolHalfDepth+.08),poolHalfWidth*2,-bottom,.16,0x78a7ac);
      }
      floor(0,poolSurface-poolDepth,0,poolHalfWidth*2,poolHalfDepth*2,0x99c5c4);
      return;
    }
    floor(0,0,0,width,depth,hardwood ? maple : industrial ? stone : tile);
    const interval = hardwood ? .28 : industrial ? 2.1 : .82;
    for (let x = -w+interval; x < w; x += interval)
      box(x,.002,0,hardwood?.008:.012,.004,depth,hardwood?0xa78663:0xaaa69d);
    if (!hardwood) for (let z = -d+interval; z < d; z += interval)
      box(0,.002,z,width,.004,.012,0xaaa69d);
    if (hardwood) for(let i=0; i<Math.floor(width/interval); i++){
      const x=-w+interval*(i+.5);
      box(x,.006,0,interval*.65,.005,depth, i%4===0 ? 0xc6a477 : 0xc9a77c);
      for(let z=-d+((i*13+seed)%9+9)%9*.16;z<d-.2;z+=1.5) box(x,.01,z,interval,.004,.008,0xa78663);
    }
  }

  wallDetails();
  floorDetails();

  switch (template) {
    case 'classroom':
    case 'lab': {
      const lab = template === 'lab';
      const board = west ? 0xe1e4df : 0x405447;
      box(0,1.65,-d+.09,Math.min(width*.75,6),1.18,.115,steel);
      box(0,1.65,-d+.17,Math.min(width*.73,5.86),1.06,.025,board);
      box(.22,1.86,-d+.197,1.25,.022,.019,west?steel:white);
      box(-.3,1.56,-d+.197,2.29,.022,.022,west?steel:white);
      desk(-w+1.6,-d+1.3,1.8,.73,.78,darkWood);
      book(-w+1.3,.85,-d+1.3);
      for(let row=0;row<3;row++) for(const side of [-1,1]) for(let i=1;i<=(lab?1:2);i++){
        const z=-d+3.25+row*(lab?1.9:1.69), x=side*(i*1.23+.1);
        desk(x,z,lab?2.24:1.06,lab?.9:.61,.76,lab?dark:maple);
        chair(x,z+.63);
        book(x-.22,.825,z+.10,accent);
        if(lab) {
          box(x+.61,.821,z-.19,.45,.035,.33,metal);
          box(x+.61,.885,z-.32,.04,.15,.05,metal);
        }
      }
      rack(w-1.22,-d+.33,2.08,.46,true,3);
      person(-w+1.6,-d+.72,0,'stand');
      person(1.3,-d+2.1,Math.PI,'read',1);
      break;
    }
    case 'hall':
      for(const side of [-1,1]) for(let z=-d+.65;z<d-1.55;z+=.425){
        const x=side*(w-.20);
        solid(x,0,z,.40,1.84,.412,accent);
        box(x-side*.213,1.02,z+.14,.025,.12,.035,metal);
        for(let i=0;i<3;i++) box(x-side*.212,1.60+i*.045,z,.019,.013,.22,dark);
      }
      sign(west?'WEST HIGH • LEARNING WING':'TIGERS • LEARNING WING',0,2.7,-d+.023,2.7);
      person(-1.3,-3,1.57,'stand');
      person(1.2,1,-1.57,'stand',1);
      break;
    case 'gym':
    case 'court': {
      const courtW=width-8.3, courtD=depth-6.5;
      for(const side of [-1,1]){
        box(side*courtW*.5,.012,0,.07,.02,courtD,white);
        box(0,.012,side*courtD*.5,courtW,.02,.07,white);
        box(0,.014,side*(courtD*.5-2.2),4.6,.024,.065,accent);
        for(const edge of [-1,1]) box(edge*2.3,.014,side*(courtD*.5-1.1),.065,.024,2.2,accent);
        const end=side*(courtD*.5-.85);
        solid(0,0,end+side*.32,.22,3.3,.22,steel);
        box(0,3.46,end,1.82,1.05,.08,white);
        box(0,3.04,end-side*.32,.42,.06,.43,0xb97139);
        for(let level=0;level<4;level++){
          const x=side*(courtW*.5+1.05+level*.64);
          solid(x,0,-1.3,.61,.43+level*.35,courtD*.69,steel);
          box(x,.46+level*.35,-1.3,.62,.10,courtD*.69,west?blue:maple);
        }
      }
      box(0,.012,0,courtW,.02,.07,white);
      for(let p=0;p<28;p++){
        const a=p*Math.PI/14;
        box(1.84*Math.cos(a),.012,1.84*Math.sin(a),.435,.02,.045,accent,false,-a-Math.PI*.5);
      }
      sign(west?'WEST HIGH • GYM':template==='court'?'COMMUNITY COURTS':'TIGERS • GYM',0,height-1.45,-d+.019,4.5);
      person(-2,-2,.85,'stretch',3);
      person(2.3,2,-1.5,'stretch',1);
      break;
    }
    case 'pool':
      for(let i=-2;i<=2;i++) for(let z=-poolHalfDepth+.28;z<poolHalfDepth-.12;z+=.30)
        box(i*2.8,poolSurface+.016,z,.062,.036,.26,i%2?0xd8e4cf:0x5b8293);
      for(const side of [-1,1]){
        for(const z of [-poolHalfDepth+1.15,poolHalfDepth-1.15]) {
          for(const dz of [-.25,.25]){
            box(side*(poolHalfWidth+.11),.38,z+dz,.055,.94,.055,metal);
            box(side*(poolHalfWidth-.11),-.31,z+dz,.055,.72,.055,metal);
            box(side*poolHalfWidth,.82,z+dz,.28,.055,.055,metal);
          }
          for(let i=0;i<4;i++) box(side*(poolHalfWidth-.10),.02-i*.26,z,.08,.05,.54,metal);
        }
        for(let z=-7;z<=7;z+=4.7){
          solid(side*(w-.55),0,z,.43,.52,1.8,steel);
          box(side*(w-.55),.56,z,.47,.13,1.86,maple);
        }
        for(let i=-4;i<=4;i++){
          led(side*poolHalfWidth,-.55,i*2.2,.035,.30,0xa5e0ed);
          box(side*(poolHalfWidth-.045),-.59,i*2.2,.05,.07,.41,metal);
        }
        bench(4.4,side*(d-.85),2);
      }
      solid(w-.75,0,-3,.79,1.26,.79,steel);
      box(w-.75,1.29,-3,.88,.16,.87,0xdce1df);
      person(-w+.82,-3,1.57,'stand',2);
      const bottom=poolSurface-poolDepth;
      for(let x=-8;x<poolHalfWidth;x+=.48) box(x,bottom+.01,0,.014,.013,poolHalfDepth*2,0x78a7ac);
      for(let z=-11;z<poolHalfDepth;z+=.48) box(0,bottom+.01,z,poolHalfWidth*2,.014,.014,0x78a7ac);
      for(let lane=-2;lane<=2;lane++) {
        const x=lane*2.8;
        box(x,bottom+.018,0,.27,.016,poolHalfDepth*1.7,0x254a60);
        for(const side of [-1,1]) box(x,bottom+.018,side*poolHalfDepth*.85,1,.016,.27,0x254a60);
      }
      for(const side of [-1,1]){
        box(0,.015,side*(poolHalfDepth+.06),poolHalfWidth*2,.037,.12,white);
        box(side*(poolHalfWidth+.06),.015,0,.12,.037,poolHalfDepth*2,white);
        box(0,2.85,side*6.02,poolHalfWidth*2,.018,.022,steel);
        for(let i=-10;i<=10;i++){
          const x=i*.77,z=side*6.02;
          box(x,2.83,z,.29,.045,.037,i%2?accent:blue);
          box(x,2.78,z,.22,.052,.036,i%2?accent:blue);
          box(x,2.73,z,.14,.055,.036,i%2?accent:blue);
          box(x,2.68,z,.07,.055,.036,i%2?accent:blue);
        }
      }
      sign('LAP LANES',0,3.9,-d+.021,3);
      break;
    case 'cafeteria':
    case 'cafe':
    case 'dining': {
      const big = template === 'cafeteria';
      counter(0,-d+.98,width*.76,.79,accent);
      for(let x=-w*.58;x<w*.56;x+=.58) box(x,1.035,-d+1.08,.19,.115,.21,white);
      sign(template==='cafe'?'COFFEE • TEA • BAKERY':big?'LUNCH SERVICE':'FRESH FROM THE KITCHEN',0,2.0,-d+.019,width*.82);
      for(let row=0;row<(big?3:2);row++) for(const side of [-1,1]){
        const x=side*(big?width*.23:width*.25), z=-d+2.65+row*(big?2.84:1.43);
        desk(x,z,big?2.65:1.05,big?.99:.68,.76);
        chair(x,z+.74,accent,1);
        if(big) chair(x-.77,z+.74,accent,1);
        if(big) chair(x,z-.74,accent,-1);
        box(x,.81,z,.13,.075,.14,white);
      }
      person(-w*.43,-d+.39,0,'stand');
      if(big) person(w-.86,-1,-1.57,'stand',2);
      led(0,height-.65,0,.8,.48);
      break;
    }
    case 'stacks':
    case 'reading':
      counter(-w+1.55,d-1.45,2.18,.65,accent);
      for(let row=0;row<3;row++) for(const side of [-1,1]) for(let i=1;i<=2;i++)
        rack(side*i*(w*.31),-d+1.77+row*2.05,1.62,.46);
      for(const side of [-1,1]){
        desk(side*w*.41,d-3.38,1.78,.76,.77);
        chair(side*w*.41,d-2.66);
        book(side*w*.41,.838,d-3.38);
      }
      person(-w+1.5,d-.92,Math.PI,'stand');
      person(1.3,d-1.92,Math.PI,'read',1);
      sign('READ • STUDY • EXPLORE',0,2.55,-d+.022,3.5);
      break;
    case 'office':
    case 'work':
    case 'welcome':
      counter(-w*.30,-d+1.75,w*.86,.75,accent);
      for(let x=-w*.5;x<w*.18;x+=1.25){
        box(x,1.05,-d+1.77,.20,.025,.19,dark);
        box(x,1.24,-d+1.77,.43,.26,.07,steel);
      }
      for(let x=-w+1;x<w-1;x+=1.18) chair(x,d-1.10,accent,-1);
      if(template==='welcome') {
        bench(w-.95,.25,1.45);
        sign('AQUATICS • COURTS • PROGRAMS',0,2.72,-d+.021,4.5);
      }
      rack(w*.57,-d+.4,w*.58,.55,false,3);
      planter(w-.49,d-1.34);
      person(-w*.3,-d+.96,0,'stand');
      break;
    case 'fitness':
    case 'studio':
      for(let i=0;i<4;i++){
        const z=-d+1.75+i*2.21;
        if(template==='fitness'){
          solid(-w+1.4,0,z,1.19,.16,1.8,dark);
          box(-w+1.4,1.05,z-.57,1.04,.23,.29,steel,true);
          for(const dx of [-1,1]) box(-w+1.4+dx*.47,.64,z-.54,.11,1.22,.14,steel,true);
          bench(w-1.6,z,1.71,accent);
          box(w-1.6,.87,z,.055,.055,1.37,steel);
          for(const q of [-1,1]) box(w-1.6,.87,z+q*.61,.23,.28,.10,dark);
        }else{
          box(-1.8,.022,z,1.23,.035,1.48,blue);
          box(1.5,.022,z,1.23,.035,1.48,accent);
        }
      }
      box(0,1.67,-d+.03,width*.72,1.72,.027,glass,false,0,'glass');
      if(template==='studio'){
        bench(-w+.98,d-2.0,1.51,wood);
        counter(w-.99,-d+.65,1.42,.49,accent);
        for(let i=0;i<4;i++) box(w-1.4+i*.21,1.066,-d+.65,.175,.17,.35,colors[i]);
        planter(w-.57,d-1.96,.47);
      }
      person(0,-1,0,'stretch',1);
      person(0,1.45,Math.PI,'stretch',2);
      break;
    case 'shop':
    case 'market':
      counter(w*.42,-d+1.23,w*.94,.69,accent);
      for(let row=0;row<(template==='market'?4:2);row++) for(const side of [-1,1])
        rack(side*w*.54,-d+2.32+row*1.5,w*.68,.62,true,3);
      box(w*.42,1.12,-d+1.24,.36,.29,.30,dark);
      sign(template==='market'?'LOCAL GOODS':'TODAY’S STOCK',-w*.42,2.2,-d+.019,w*.85);
      person(w*.38,-d+.53,0,'stand',3);
      break;
    case 'gallery':
    case 'exhibit':
    case 'discovery': {
      const discovery = template==='discovery';
      for(const side of [-1,1]) for(let i=0;i<3;i++){
        const x=side*w*.56, z=-d+1.64+i*2.31;
        solid(x,0,z,.85,discovery?.69:1.03,.86,white);
        box(x,discovery?.866:1.18,z,.38,.35,.39,colors[(i+2)%colors.length],false,i);
        box(x,discovery?.966:1.34,z,.23,.25,.28,colors[(i+3)%colors.length],false,-i);
        if(template==='gallery') {
          box(side*(w-.08),1.79,z,.15,1.22,1.28,darkWood);
          box(side*(w-.176),1.79,z,.05,1.08,1.14,white);
          for(let k=0;k<4;k++) box(side*(w-.214),1.45+k*.208,z+(k%2?.22:-.13),.04,.16,.68,colors[(i+k)%colors.length]);
        }
        led(x,height-.16,z,.7,.23);
      }
      bench(0,.25,1.65);
      person(-.98,-1.65,-.85,'read',2);
      break;
    }
    case 'garage':
    case 'hangar':
    case 'workshop':
    case 'shed':
    case 'freight': {
      const large=template==='hangar';
      counter(0,-d+.59,width*.77,.53,steel);
      for(let x=-w*.61;x<w*.58;x+=.34) {
        box(x,1.53,-d+.139,.031,.37+.13*Math.sin(x*3),.065,metal);
        box(x,1.39,-d+.15,.085,.075,.074,accent);
      }
      box(0,1.52,-d+.075,width*.76,1.01,.10,dark);
      for(const side of [-1,1]) for(let z=-d+1.68;z<d-1.25;z+=large?3.82:1.73){
        solid(side*(w-.42),0,z,.66,.48,large?2.12:.62,wood);
        box(side*(w-.42),.51,z,.69,.1,large?2.15:.65,accent);
        if(template==='freight') solid(side*(w-.42),.55,z,.58,.55,.59,darkWood);
      }
      if(large){
        solid(0,.38,-1.3,1.09,1.41,6.6,0xd4d8d4);
        box(0,1.92,-.35,1.17,.65,1.23,glass,false,0,'glass');
        box(0,1.09,-.24,9.39,.19,1.26,white,true);
        box(0,.97,-4.24,3.18,.16,.77,white,true);
        box(0,1.70,-4.19,.15,1.37,.89,accent,true);
        box(0,1.20,2.07,1.52,.07,.09,metal);
      }
      if(width>3.5) {
        sign(large?'MAINTENANCE • KEEP AISLE CLEAR':'TOOLS • STORAGE',0,height-.62,-d+.02,width*.62);
        person(-w+1.11,-d+1.49,.8,'stand',3);
      }
      break;
    }
    case 'kitchen':
      counter(0,-d+.39,width*.93,.67,0x9aab9c);
      box(-.39,.981,-d+.42,.51,.015,.40,steel);
      box(-.42,1.079,-d+.59,.042,.20,.045,metal);
      box(-.42,1.18,-d+.52,.042,.04,.14,metal);
      solid(w-.35,0,-1.0,.67,1.84,.72,white);
      box(w-.67,1.22,-1.28,.075,.40,.028,steel);
      desk(0,.29,1.16,.74,.75);
      chair(0,.93);
      box(-.19,.797,.28,.36,.036,.26,white);
      break;
    case 'bedroom':
    case 'loft':
      solid(-w+.78,0,-d+1.32,1.36,.48,2.23,darkWood);
      box(-w+.78,.512,-d+1.32,1.34,.15,2.22,white);
      box(-w+.78,.60,-d+1.58,1.36,.08,1.76,accent);
      box(-w+.78,.65,-d+.48,1.14,.13,.39,white);
      solid(-w+.78,0,-d+.22,1.41,1.04,.10,wood);
      counter(w-.66,-d+.41,1.14,.63,wood);
      box(w-.66,1.04,-d+.37,.27,.26,.27,accent);
      book(.03,.044,1.12,accent);
      break;
    case 'living':
      solid(0,0,-d+.63,2.66,.56,.94,accent);
      box(0,.79,-d+.27,2.66,.61,.23,accent,true);
      for(const side of [-1,1]) box(side*1.19,.64,-d+.64,.29,.33,.87,accent,true);
      desk(0,-.39,1.35,.79,.49);
      book(.31,.56,-.4,blue);
      box(0,.014,-.42,2.29,.021,1.54,0x9d8d76);
      counter(-w+.69,.86,.96,.61,darkWood);
      box(-w+.69,1.32,.68,.8,.52,.07,dark);
      planter(w-.46,-d+.47,.31);
      break;
    case 'nook':
    case 'micro':
      if(template==='micro'){
        desk(0,-d+.27,1.26,.5,.71);
        book(-.27,.79,-d+.30,blue);
        box(0,1.33,-d+.27,1.32,.065,.32,wood);
        for(let i=0;i<9;i++) box(i*.103-.41,1.50,-d+.21,.08,.29-.044*(i%3),.21,colors[i%colors.length]);
      }else{
        desk(0,-d+.43,width*.82,.57,.75);
        chair(0,-d+1.05);
        book(-.23,.83,-d+.46,accent);
        box(0,1.51,-d+.21,width*.8,.068,.25,wood);
        for(let i=0;i<13;i++) box(i*.115-.64,1.665,-d+.19,.09,.245-.043*(i%3),.22,colors[i%colors.length]);
      }
      break;
    case 'sanctuary':
      solid(0,0,-d+.75,width*.67,.17,1.45,wood);
      solid(0,.17,-d+.78,.8,1.06,.5,darkWood);
      box(0,1.279,-d+.78,.96,.095,.59,maple);
      for(let row=0;row<3;row++) for(const side of [-1,1]){
        const x=side*w*.57,z=-d+2.55+row*1.12;
        bench(x,z,width*.34,wood);
        box(x,.77,z+.19,width*.34,.42,.09,darkWood,true);
      }
      sign('COMMUNITY ASSEMBLY',0,2.85,-d+.019,2.8);
      break;
    case 'mail':
      for(let row=0;row<4;row++) for(let i=0;i<8;i++){
        const x=i*.31-1.08,y=.51+row*.27;
        box(x,y,-d+.16,.292,.25,.29,steel,true);
        box(x+.044,y,-d+.32,.09,.023,.023,metal);
      }
      bench(0,-d+.82,1.46);
      planter(-w+.33,d-.37,.31);
      sign('RESIDENT MAIL',0,1.85,-d+.023,2.2);
      break;
    case 'stairs': {
      const stepHeight=stairRise/stairCount;
      // Each riser has solid geometry. The center climb follows a continuous Rapier ramp.
      for(let i=0;i<stairCount;i++){
        const hh=stepHeight*(i+1), z=stairStart-(i+.5)*tread;
        box(0,hh*.5,z,2.96,hh,tread,wood);
        box(0,hh+.012,z+tread*.42,2.96,.024,.047,accent);
        for(const side of [-1,1]) {
          const x=side*1.49;
          if(i%3===0) box(x,hh+.44,z,.05,.87,.05,steel);
          box(x,hh+.88,z,.065,.07,tread+.024,metal);
        }
      }
      box(0,stairRise*.5,(stairStart-stairCount*tread-d)*.5,2.96,stairRise,d+stairStart-stairCount*tread,wood);
      for(const side of [-1,1]) solid(side*1.555,0,-.55,.10,stairRise+.93,5.22,0x947a64);
      sign('UPPER FLOOR',0,stairRise+1.67,-d+.022,1.8);
      break;
    }
  }

  return {width,depth,height,template,title,accent,boxes,people,signs};
}
