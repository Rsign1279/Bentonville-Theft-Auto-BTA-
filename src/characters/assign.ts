// Which people own the skinned rigs this frame. Pure (unit tested).
//
// Every draw records a candidate. A candidate whose key owns a slot draws on
// its rig at once; the others draw as primitives. finish() then ranks the
// frame's candidates and hands out slots for the next frame, with hysteresis
// so people near a boundary do not flicker between rig and primitive.

export type SlotKey=number|string|object;
/** 0 the player, 1 named people (remote players, companions, cops), 2 everyone else. */
export type SlotClass=0|1|2;

export type AssignLimits=Readonly<{
  slots:number;
  lod0:number;lod0Range:number;
  lod1Range:number;
}>;

/** Slots held by current owners win against newcomers within this margin. */
export const hysteresis=.15;
const classWeight=[0,.6,1] as const;
/** Out-of-view people still get spare rigs, after everyone in view. */
const offscreenWeight=3;

type Candidate={key:SlotKey;distance:number;cls:SlotClass;inView:boolean;score:number;data:unknown};

export type SlotChange=Readonly<{slot:number;key:SlotKey;lod:0|1;data:unknown;fresh:boolean}>;

export class SlotAssigner {
  private owner:(SlotKey|null)[]=[];
  private lods:(0|1)[]=[];
  private readonly slotOf=new Map<SlotKey,number>();
  private readonly seen=new Map<SlotKey,Candidate>();
  private readonly pool:Candidate[]=[];
  private count=0;
  /** Slots claimed by a draw this frame. */
  readonly claimed=new Set<number>();

  private limits:AssignLimits;
  constructor(limits:AssignLimits){this.limits=limits;this.resize(limits.slots)}

  setLimits(limits:AssignLimits){
    this.limits=limits;
    if(limits.slots!==this.owner.length)this.resize(limits.slots);
  }
  private resize(slots:number){
    for(let i=slots;i<this.owner.length;i++){const key=this.owner[i];if(key!==null)this.slotOf.delete(key)}
    this.owner.length=Math.min(this.owner.length,slots);this.lods.length=this.owner.length;
    while(this.owner.length<slots){this.owner.push(null);this.lods.push(1)}
  }

  get slots(){return this.owner.length}
  ownerOf(slot:number){return this.owner[slot]}
  lodOf(slot:number){return this.lods[slot]}
  slotFor(key:SlotKey){return this.slotOf.get(key)}

  begin(){this.seen.clear();this.claimed.clear();this.count=0}

  /**
   * Records a draw. Returns the slot the key owns, or -1 to draw a primitive.
   * A second claim of the same key in one frame also returns -1.
   */
  claim(key:SlotKey,distance:number,cls:SlotClass,inView:boolean,data?:unknown){
    if(this.seen.has(key))return -1;
    const c=this.pool[this.count]??(this.pool[this.count]={key,distance,cls,inView,score:0,data});
    this.count++;
    c.key=key;c.distance=distance;c.cls=cls;c.inView=inView;c.data=data;
    this.seen.set(key,c);
    const slot=this.slotOf.get(key);
    if(slot===undefined)return -1;
    this.claimed.add(slot);
    return slot;
  }

  /** Ranks this frame's candidates and returns the slots whose owner or LOD changes. */
  finish():SlotChange[]{
    const {slots,lod0,lod0Range,lod1Range}=this.limits;
    const ranked:Candidate[]=[];
    for(let i=0;i<this.count;i++){
      const c=this.pool[i],owned=this.slotOf.has(c.key);
      const range=lod1Range*(owned?1+hysteresis*.5:1);
      if(c.cls!==0&&c.distance>range)continue;
      // The player (and anyone mid-ragdoll) always keeps a rig.
      c.score=c.cls===0?-1/(1+c.distance):c.distance*classWeight[c.cls]*(c.inView?1:offscreenWeight)*(owned?1-hysteresis:1);
      ranked.push(c);
    }
    ranked.sort((a,b)=>a.score-b.score);
    if(ranked.length>slots)ranked.length=slots;
    const winners=new Set<SlotKey>(ranked.map(c=>c.key));
    // Release slots whose owner lost or was not drawn this frame.
    for(let s=0;s<this.owner.length;s++){
      const key=this.owner[s];
      if(key!==null&&!winners.has(key)){this.slotOf.delete(key);this.owner[s]=null}
    }
    // Nearest owners get LOD0, current LOD0 holders first within the margin.
    const near=ranked.filter(c=>{
      const held=this.slotOf.has(c.key)&&this.lods[this.slotOf.get(c.key)!]===0;
      return c.distance<=lod0Range*(held?1+hysteresis:1);
    }).sort((a,b)=>{
      const ha=this.lodHeld(a.key)?1-hysteresis:1,hb=this.lodHeld(b.key)?1-hysteresis:1;
      return a.distance*classWeight[a.cls]*ha-b.distance*classWeight[b.cls]*hb;
    });
    const lod0Keys=new Set<SlotKey>(near.slice(0,lod0).map(c=>c.key));
    const changes:SlotChange[]=[];
    for(const c of ranked){
      const lod:0|1=lod0Keys.has(c.key)?0:1;
      let slot=this.slotOf.get(c.key),fresh=false;
      if(slot===undefined){
        slot=this.owner.indexOf(null);
        if(slot<0)continue;
        this.owner[slot]=c.key;this.slotOf.set(c.key,slot);fresh=true;
      }
      if(fresh||this.lods[slot]!==lod){
        this.lods[slot]=lod;
        changes.push({slot,key:c.key,lod,data:c.data,fresh});
      }
    }
    for(let i=0;i<this.count;i++)this.pool[i].data=undefined;
    return changes;
  }

  private lodHeld(key:SlotKey){
    const slot=this.slotOf.get(key);
    return slot!==undefined&&this.lods[slot]===0;
  }

  /** Drops every owner (budget change, dispose). */
  clear(){this.owner.fill(null);this.slotOf.clear();this.seen.clear();this.claimed.clear();this.count=0}
}
