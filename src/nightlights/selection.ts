// Round three, Package B: which lamps to draw and which to make solid. Pure (no three.js)
// so tools/night-lights.test.mjs can check caps, ranges and the solid pool.

export type Placed=Readonly<{x:number;z:number}>;

/** A coarse grid over placed things for range queries. */
export class LampGrid<P extends Placed>{
  private readonly cells=new Map<string,number[]>();
  constructor(readonly items:readonly P[],readonly cell=64){
    items.forEach((p,i)=>{
      const key=`${Math.floor(p.x/cell)}:${Math.floor(p.z/cell)}`;
      const list=this.cells.get(key);if(list)list.push(i);else this.cells.set(key,[i]);
    });
  }
  /** Indices within `range` of x,z, nearest first, that pass `keep`, at most `cap`. */
  nearest(x:number,z:number,range:number,cap:number,keep?:(p:P,i:number)=>boolean){
    if(cap<=0||range<=0)return [] as number[];
    const found:{i:number;d:number}[]=[];
    const c=this.cell,r2=range*range;
    for(let i=Math.floor((x-range)/c);i<=Math.floor((x+range)/c);i++)for(let j=Math.floor((z-range)/c);j<=Math.floor((z+range)/c);j++){
      for(const index of this.cells.get(`${i}:${j}`)??[]){
        const p=this.items[index],d=(p.x-x)**2+(p.z-z)**2;
        if(d<=r2&&(!keep||keep(p,index)))found.push({i:index,d});
      }
    }
    found.sort((a,b)=>a.d-b.d||a.i-b.i);
    return found.slice(0,cap).map(f=>f.i);
  }
}

/** Draw budget per tier: poles drawn, how far, and the extra ground pools. */
export function poleBudget(tier:number,lightPoles:number,lightPools:number){
  if(tier<=0)return {poles:0,range:0,pools:0,solids:0};
  return {poles:lightPoles,range:tier>=3?460:tier>=2?380:300,pools:lightPools,solids:tier>=1?40:0};
}

/**
 * Keeps a pool of solid poles around the player: recomputed only after the player
 * has moved `step` metres, so solids are not churned every frame. Returns the
 * indices that should be solid now, or null when nothing changed.
 */
export class SolidPool{
  private anchorX=Infinity;private anchorZ=Infinity;
  current=new Set<number>();
  constructor(private readonly grid:LampGrid<Placed>,private readonly range=150,private readonly step=20){}
  update(x:number,z:number,cap:number){
    if(cap<=0){
      if(!this.current.size)return null;
      this.current=new Set();this.anchorX=Infinity;
      return this.current;
    }
    if((x-this.anchorX)**2+(z-this.anchorZ)**2<this.step*this.step)return null;
    this.anchorX=x;this.anchorZ=z;
    this.current=new Set(this.grid.nearest(x,z,this.range,cap));
    return this.current;
  }
  reset(){this.anchorX=Infinity;this.anchorZ=Infinity;this.current=new Set()}
}
