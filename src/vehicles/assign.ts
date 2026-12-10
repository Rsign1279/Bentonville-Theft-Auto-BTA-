// Which vehicles get a glb body this frame, and at which level of detail.
// Pure bookkeeping, no three.js, so it runs under node --test.
//
// draw() has to answer at once, but the fair answer (nearest N) needs every
// candidate of the frame. So request() answers from the ranking made at the
// end of the previous frame, lets a newcomer take a slot that nobody holds,
// and finish() ranks this frame's candidates for the next one. A vehicle keeps
// its level until a rival is clearly nearer (hysteresis), so cars do not pop
// between levels at a boundary.

export type LodCaps=Readonly<{lod0:number;lod0Range:number;lod1:number;lod1Range:number}>;
/** -1: primitive body; 0 or 1: glb level of detail. */
export type LodChoice=-1|0|1;

/** Held vehicles count as this much nearer when ranked. */
export const lodHysteresis=.15;
/** A held level survives until the vehicle is this much past the level's range. */
export const rangeSlack=1.1;

type Candidate={id:number;distance:number;priority:number;drawn:LodChoice};

export class LodAssigner {
  private caps:LodCaps={lod0:0,lod0Range:0,lod1:0,lod1Range:0};
  private assigned=new Map<number,0|1>();
  private next=new Map<number,0|1>();
  private candidates:Candidate[]=[];
  private pool:Candidate[]=[];
  private used=[0,0];
  /** Slots held from last frame by vehicles not drawn yet this frame. */
  private reserved=[0,0];
  private seen=new Set<number>();

  setCaps(caps:LodCaps){
    this.caps={lod0:Math.max(0,caps.lod0|0),lod0Range:caps.lod0Range,lod1:Math.max(0,caps.lod1|0),lod1Range:caps.lod1Range};
    this.assigned.clear();
  }

  begin(){
    this.used[0]=this.used[1]=0;
    this.reserved[0]=this.reserved[1]=0;
    for(const lod of this.assigned.values())this.reserved[lod]++;
    this.candidates.length=0;
    this.seen.clear();
  }

  private cap(lod:0|1){return lod===0?this.caps.lod0:this.caps.lod1}
  private range(lod:0|1){return lod===0?this.caps.lod0Range:this.caps.lod1Range}
  private free(lod:0|1){return this.cap(lod)-this.used[lod]-this.reserved[lod]}

  /**
   * Called once per vehicle per frame. `priority` 0 ranks first (the driven
   * car), larger values rank behind at equal distance. `ready` false records
   * the candidate without drawing (assets still loading).
   */
  request(id:number,distance:number,priority=1,ready=true):LodChoice{
    if(this.seen.has(id))return -1;
    this.seen.add(id);
    const held=this.assigned.get(id);
    if(held!==undefined)this.reserved[held]--;
    let choice:LodChoice=-1;
    if(ready){
      if(held!==undefined){
        if(distance<=this.range(held)*rangeSlack)choice=held;
        else if(held===0&&distance<=this.caps.lod1Range*rangeSlack&&this.free(1)>0)choice=1;
        // A held car that moved inside the finer range keeps its slot until finish() promotes it.
      }else{
        if(distance<=this.caps.lod0Range&&this.free(0)>0)choice=0;
        else if(distance<=this.caps.lod1Range&&this.free(1)>0)choice=1;
      }
      if(choice!==-1)this.used[choice]++;
    }
    const candidate=this.pool[this.candidates.length]??={id:0,distance:0,priority:0,drawn:-1};
    candidate.id=id;candidate.distance=distance;candidate.priority=priority;candidate.drawn=choice;
    this.candidates.push(candidate);
    return choice;
  }

  /** Ranks this frame's candidates into next frame's levels: LOD0 first, then LOD1 from the rest. */
  finish(){
    this.next.clear();
    const byPriority=(a:Candidate,b:Candidate)=>a.priority-b.priority;
    const ranked=this.candidates.sort((a,b)=>byPriority(a,b)||this.score(a,0)-this.score(b,0)||a.id-b.id);
    let lod0=0;
    for(const c of ranked){
      if(lod0>=this.caps.lod0)break;
      if(c.distance<=this.caps.lod0Range*(c.drawn===0?rangeSlack:1)){this.next.set(c.id,0);lod0++}
    }
    ranked.sort((a,b)=>byPriority(a,b)||this.score(a,1)-this.score(b,1)||a.id-b.id);
    let lod1=0;
    for(const c of ranked){
      if(lod1>=this.caps.lod1)break;
      if(this.next.has(c.id))continue;
      if(c.distance<=this.caps.lod1Range*(c.drawn!==-1?rangeSlack:1)){this.next.set(c.id,1);lod1++}
    }
    const swap=this.assigned;this.assigned=this.next;this.next=swap;
  }

  /** Held cars count as nearer for the level they hold (LOD1 counts LOD0 holders too). */
  private score(c:Candidate,lod:0|1){
    const held=lod===0?c.drawn===0:c.drawn!==-1;
    return held?c.distance*(1-lodHysteresis):c.distance;
  }

  /** The level a vehicle holds for the next frame (after finish()). */
  held(id:number):LodChoice{return this.assigned.get(id)??-1}
  counts(){return {lod0:this.used[0],lod1:this.used[1]}}
}

/**
 * Round three: which street Wagons wear the Pickup body, and which pickups
 * carry the tailgate bike pad. Pure functions of the vehicle id, so a car
 * keeps its body for as long as it lives. Pickups are the commonest local
 * vehicle, so most street Wagons are pickups.
 */
const idHash=(id:number,salt:number)=>{
  let h=Math.imul((id|0)^salt,0x9e3779b1);
  h^=h>>>15;h=Math.imul(h,0x85ebca6b);h^=h>>>13;
  return (h>>>0)/4294967296;
};
export const pickupShare=.65;
export const bikePadShare=.3;
export const pickupFor=(id:number)=>idHash(id,0x51c3)<pickupShare;
export const bikePadFor=(id:number)=>idHash(id,0x2b7d)<bikePadShare;
