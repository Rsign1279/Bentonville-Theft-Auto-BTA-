// Pure selection helpers for street life (no three.js, so tools/streetlife.test.mjs can bundle them).

export type XZ=Readonly<{x:number;z:number}>;

/** A uniform grid over static points, for "everything within r of here" queries. */
export class PointGrid<P extends XZ> {
  private readonly cells=new Map<string,P[]>();
  constructor(points:readonly P[],private readonly size=64){
    for(const p of points){
      const key=`${Math.floor(p.x/size)}:${Math.floor(p.z/size)}`;
      const cell=this.cells.get(key);
      if(cell)cell.push(p);else this.cells.set(key,[p]);
    }
  }
  /** Calls visit for every point within range of x,z, with its squared distance. */
  near(x:number,z:number,range:number,visit:(p:P,distanceSq:number)=>void){
    const s=this.size,r2=range*range;
    for(let i=Math.floor((x-range)/s);i<=Math.floor((x+range)/s);i++)for(let j=Math.floor((z-range)/s);j<=Math.floor((z+range)/s);j++){
      for(const p of this.cells.get(`${i}:${j}`)??[]){
        const d=(p.x-x)**2+(p.z-z)**2;
        if(d<=r2)visit(p,d);
      }
    }
  }
}

/**
 * Picks at most cap points to draw: everything within `near` metres first (so
 * what the player can touch is always shown and solid), then the rest by
 * distance, where a point outside the view cone counts as 2.5 times farther and
 * a point drawn last frame as 15 % nearer (no flicker at the edge of the cap).
 * view is the camera's horizontal forward unit vector, or null for "all around".
 */
export function pickParked<P extends XZ>(grid:PointGrid<P>,eye:XZ,view:XZ|null,cap:number,range:number,near:number,
  previous:ReadonlySet<P>,out:P[]){
  out.length=0;
  if(cap<=0||range<=0)return out;
  const scored:{p:P;score:number}[]=[];
  grid.near(eye.x,eye.z,range,(p,d2)=>{
    const d=Math.sqrt(d2);
    let score=d;
    if(d>near){
      if(view&&d>6){
        const ahead=((p.x-eye.x)*view.x+(p.z-eye.z)*view.z)/d;
        if(ahead<.35)score*=2.5;
      }
      score+=near;
    }
    if(previous.has(p))score*=.85;
    scored.push({p,score});
  });
  scored.sort((a,b)=>a.score-b.score);
  for(let i=0;i<scored.length&&out.length<cap;i++)out.push(scored[i].p);
  return out;
}

/** A seeded paint and body pick for a parked car. Colours follow the usual US street mix (white, black, greys first). */
export const parkedPaints:readonly Readonly<{hex:number;weight:number}>[]=[
  {hex:0xe6e7e3,weight:20},{hex:0xf1efe8,weight:4},{hex:0x15171a,weight:17},{hex:0x585e63,weight:15},
  {hex:0xa6aaad,weight:12},{hex:0x1f3553,weight:7},{hex:0x8a1c1d,weight:8},{hex:0xb4a387,weight:4},
  {hex:0x2f4a3b,weight:3},{hex:0x4a3a2d,weight:3},{hex:0x2e5d9c,weight:4},{hex:0xa9532a,weight:3},
];

export function weighted<T>(items:readonly T[],weight:(t:T)=>number,u:number){
  let total=0;for(const t of items)total+=weight(t);
  let at=u*total;
  for(const t of items){at-=weight(t);if(at<0)return t}
  return items[items.length-1];
}

/** Share of each body for parked cars; a pickup body, once the manifest has one, takes 45 %. */
export function bodyWeights(kinds:readonly string[]){
  const base:Record<string,number>={Courier:32,Wagon:34,Sprint:22,GT:12};
  const pickup=kinds.find(k=>/pickup/i.test(k));
  const rest=kinds.filter(k=>k!==pickup&&base[k]!==undefined);
  const restTotal=rest.reduce((s,k)=>s+base[k],0)||1;
  const out:Record<string,number>={};
  for(const k of rest)out[k]=base[k]/restTotal*(pickup?.55:1);
  if(pickup)out[pickup]=.45;
  return out;
}
