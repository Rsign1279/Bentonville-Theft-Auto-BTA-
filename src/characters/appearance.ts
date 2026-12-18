// Which baked body a person wears and how it is tinted. Pure and deterministic:
// the same key and person always give the same look, so a person who leaves a
// slot and comes back is the same person. No three.js here (unit tested).

/** The fields of one manifest variant that appearance needs. */
export type VariantInfo=Readonly<{
  id:string;roles:readonly string[];sex:string;age:string;height:number;
  /** The baked hair mesh (short02, ponytail01, afro01...). */
  hair?:string;
  /** sRGB hex strings by region name: skin, top, bottom, shoes, hair, outer. */
  tints:Readonly<Record<string,string>>;
}>;

/** What the game knows about the person to dress. Colours are sRGB 0xRRGGBB. */
export type AppearanceRequest=Readonly<{
  seed:number;
  cop?:boolean;
  /** A lead / remote player / companion look. */
  lead?:Readonly<{jacket:number;trousers:number;skin?:number;hair?:number;hairStyle?:string;height?:number;sleeves?:number}>;
  /** A named cast member's palette. */
  palette?:Readonly<{jacket:number;trousers:number;skin:number;hair:number;sleeves?:number}>;
}>;

/** Region order of the material's regionTint uniform. */
export const regionOrder=['skin','top','bottom','shoes','hair','fixed','outer'] as const;

export type Appearance={
  variant:number;
  /**
   * sRGB 0xRRGGBB per region in regionOrder. The fixed region (eyes) takes the iris colour: the atlas keeps
   * sclera and pupils untinted (alpha 128) and tints only the grey iris texels (alpha 255) with it.
   */
  tints:number[];
  /** Uniform rig scale applied to the variant's true size. */
  scale:number;
  /** Ambient pedestrians may wear the replica street finishes, even on a shared lead body. */
  civilian:boolean;
  /** 0..3 idle clip choice and 0..1 time offset, for crowd variety. */
  idle:number;idleOffset:number;
  /**
   * Small stride personality (multiplier around 1). Rig.drive no longer scales the stride by it: a
   * stride other than the clip's own made each planted foot slide by the difference (up to 4%).
   */
  stride:number;
};

/** 32-bit integer hash (lowbias32). */
export function hash32(x:number){
  x=(x>>>0)^(x>>>16);x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;
  return x>>>0;
}
/** FNV-1a of a string. */
export function hashString(s:string){
  let h=0x811c9dc5;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)}
  return h>>>0;
}
const unit=(seed:number,salt:number)=>hash32(seed^Math.imul(salt,0x9e3779b9))/4294967296;

export const hexColor=(hex:string)=>parseInt(hex.replace('#',''),16)>>>0;

// Everyday clothing colours (sRGB): muted, the way real street clothing photographs.
const tops=[0xe8e6e0,0xa7a9ab,0x1f1f22,0x2c4f6e,0x8fb3cf,0x7a2836,0xc49a3a,0x5d6670,0x2e5a3a,0xc8b89a,0xa83232,0x2f6f73,0xc98a9a,0x6b6b3a,0x3c4b5e,0xd8d2c4,0x4a3f5c,0x9a5b3a,0xd9a441,0x3f8c8a,0xb9532f,0x6c7fb0,0x8a2f4d,0x7da07a,0xe7c9bd,0x394a2f,0xe28a3a,0x9a8fc0,0xf0ece0,0x55606e,0x1d3a5c,0xd05a3c,0x4f8f5f,0xe2c34a,0x6a2c5a,0x2a7f9a,0xc7d3dc,0x8c1f2e];
const bottoms=[0x3a5478,0x6f86a6,0x2f4466,0xa08f6a,0x1c1d22,0x5a5d62,0x5a4636,0x232c44,0x8d7c5a,0x4b4a46,0xc2b28a,0x5b6a45,0x6e2f3a,0x2f3b40,0x4a7f86,0xa89f94,0x8f4f2f,0x24324f,0x7b8a62,0xd0c4a8,0x3b3b3f,0x50627a];
const outers=[0xa0825a,0x5c5f3e,0x6e4f32,0x3a3d42,0x8a7350,0x2c3446,0x5a2a2e,0x7d7468,0xc99a2e,0x2f7f7a,0xa8502f,0x24472f,0x30425f,0x7a3043,0xb9a6c9,0x1f5f8a,0xd4553a,0xe0b84a,0x7fa98a,0x4d3b6e];
const shoes=[0x2a1f17,0x151515,0xd9d6cf,0x3a2a20,0x55504a,0x1c1612,0x6a4a30,0xa34a3a,0x4a6a8a,0xe5e1d6];
// Natural skin tones (sRGB) from deep to light; the atlas carries the detail. The deepest sit a little
// above measured albedo so faces keep their features in shade under the game's tone mapping.
const skinTones=[0x573626,0x65402d,0x724834,0x8d5a40,0x9c6c50,0xa8765a,0xb98a6e,0xc4977c,0xcfa083,0xd8aa8c];
// Iris albedo (sRGB): the atlas iris is neutral grey at half brightness, so this is the iris's mean colour.
/** The look of every person no palette pick reaches (leads, cast palettes): the round-five baked brown. */
export const defaultEyeColor=0x452c17;
/** Eye colours with their share of the street (deep skin tones draw from the browns only). */
export const eyeColors:readonly (readonly [color:number,weight:number])[]=[
  [defaultEyeColor,.42],[0x5a3a1e,.2],[0x6e5a30,.1],[0x7a5228,.05],[0x56663a,.06],[0x546e88,.12],[0x6c777e,.05],
];
const hairs=[0x0e0a08,0x140e0b,0x2a1d14,0x3a2a1c,0x4f3824,0x6a4a2c,0x8a5a32,0x9c9894,0x1b1715,0xb48a4c,0x8a3a22];

const luma=(c:number)=>(c>>16&255)*.3+(c>>8&255)*.59+(c&255)*.11;

/** Moves a game palette colour a little toward a muted real-world fabric value. */
export function mute(color:number,amount=.22){
  const r=color>>16&255,g=color>>8&255,b=color&255;
  const grey=(r*.3+g*.59+b*.11);
  const f=(c:number)=>Math.max(0,Math.min(255,Math.round(c+(grey-c)*amount)));
  return f(r)<<16|f(g)<<8|f(b);
}

/** A weighted, seeded iris colour; light eyes only with the lighter half of the skin tones. */
export function eyeColorFor(seed:number,skin:number){
  const light=skinTones.indexOf(skin)>=skinTones.length/2;
  const list=light?eyeColors:eyeColors.slice(0,2);
  let pick=unit(seed,41)*list.reduce((sum,[,w])=>sum+w,0);
  for(const [color,weight] of list){pick-=weight;if(pick<0)return color}
  return list[list.length-1][0];
}

function pickVariant(request:AppearanceRequest,variants:readonly VariantInfo[]){
  const ids=(role:string)=>variants.map((v,i)=>v.roles.includes(role)?i:-1).filter(i=>i>=0);
  if(request.cop){
    const police=ids('police');
    if(police.length)return police[request.seed%police.length];
  }
  if(request.lead){
    const style=request.lead.hairStyle;
    // Rounded curls wear the baked afro body (its top and trousers take the lead's colours);
    // the lead bodies only carry a short cut and a ponytail.
    if(style==='curly'){
      const curls=variants.findIndex(v=>v.sex==='male'&&/afro/.test(v.hair??''));
      if(curls>=0)return curls;
    }
    const female=style==='long'||style==='tied';
    const leads=ids('lead').filter(i=>(variants[i].sex==='female')===female);
    if(leads.length)return leads[0];
  }
  const civilians=ids('civilian');
  const pool=civilians.length?civilians:variants.map((_,i)=>i);
  // Ankle-length trench coats flare wide in a stride; keep them an occasional sight, not a sixth of the street each.
  const weights=pool.map(i=>/coat/.test(variants[i].id)?.35:1);
  let pick=hash32(request.seed)/4294967296*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<pool.length;i++){pick-=weights[i];if(pick<0)return pool[i]}
  return pool[pool.length-1];
}

/** Dresses one person. `variants` is the manifest's variant list. */
export function appearanceFor(request:AppearanceRequest,variants:readonly VariantInfo[]):Appearance{
  const variant=pickVariant(request,variants);
  const info=variants[variant];
  const seed=request.seed;
  const base=(region:string,fallback:number)=>info.tints[region]?hexColor(info.tints[region]):fallback;
  const tints=regionOrder.map(r=>r==='fixed'?defaultEyeColor:base(r,0x808080));
  const choose=<T,>(list:readonly T[],salt:number)=>list[Math.floor(unit(seed,salt)*list.length)%list.length];
  const lead=request.lead,palette=request.palette;
  if(request.cop){
    // Uniform stays the officer's own; only skin and hair vary.
    tints[0]=choose(skinTones,1);tints[4]=choose(hairs,5);
    tints[5]=eyeColorFor(seed,tints[0]);
  }else if(lead){
    tints[1]=mute(lead.jacket,.12);tints[2]=mute(lead.trousers,.12);
    if(lead.skin!==undefined)tints[0]=lead.skin;
    if(lead.hair!==undefined)tints[4]=lead.hair;
    if(lead.sleeves!==undefined)tints[6]=mute(lead.sleeves,.12);
  }else if(palette){
    tints[1]=mute(palette.jacket);tints[2]=mute(palette.trousers);tints[0]=palette.skin;tints[4]=palette.hair;
    if(palette.sleeves!==undefined)tints[6]=mute(palette.sleeves);
  }else{
    // Street people: the variant's authored outfit about a third of the time, otherwise re-coloured.
    if(unit(seed,11)>.12)tints[1]=choose(tops,2);
    if(unit(seed,12)>.22)tints[2]=choose(bottoms,3);
    if(unit(seed,13)>.30)tints[6]=choose(outers,4);
    if(unit(seed,14)>.6)tints[3]=choose(shoes,6);
    // Keep top and trousers apart in value so the torso/leg split reads at distance.
    if(Math.abs(luma(tints[1])-luma(tints[2]))<52)tints[1]=luma(tints[2])>110?0x1f1f22:0xe8e6e0;
    tints[0]=choose(skinTones,1);
    tints[5]=eyeColorFor(seed,tints[0]);
    const old=info.age==='old';
    if(!old)tints[4]=choose(hairs.filter((_,i)=>i!==7),5);
  }
  // Real heights, gently drawn toward the middle so nobody reads as a child or a giant.
  let target=Math.max(1.56,Math.min(1.9,info.height));
  if(lead)target=(info.sex==='female'?1.68:1.8)*Math.max(.85,Math.min(1.15,lead.height??1));
  target*=1+(unit(seed,21)-.5)*.09;
  return {
    variant,tints,scale:target/info.height,civilian:!request.cop&&!lead&&!palette,
    idle:Math.floor(unit(seed,31)*3)%3,idleOffset:unit(seed,32),
    stride:1+(unit(seed,33)-.5)*.16,
  };
}

/** A stable numeric seed for a person. Object keys use what the person carries. */
export function seedFor(key:number|string|object,person:Readonly<{variant:number;cop?:boolean;hero?:boolean}>){
  if(typeof key==='number')return hash32(Math.floor(key)+0x51ed27);
  if(typeof key==='string')return hashString(key);
  return hash32(person.variant*2654435761+(person.cop?0x1000:0)+(person.hero?0x2000:0));
}
