import type { ReplicaRoof } from './replicaRoofArt';

export type RoofBox = {
  x:number; y:number; z:number; width:number; height:number; depth:number; angle:number; color:number; rise?:number;
};

type Point = {u:number; v:number; y:number};
type Triangle = {a:Point; b:Point; c:Point; determinant:number};
const directions=[-1,0,1] as const;
const cellSize=8;
const cell=(value:number)=>Math.floor(value/cellSize);

function roofChart(roof:ReplicaRoof) {
  const cos=Math.cos(roof.angle),sin=Math.sin(roof.angle),center=roof.center;
  const points=new Map<number,Point>();
  const chartPoint=(index:number)=>{
    const cached=points.get(index);
    if(cached)return cached;
    const vertex=roof.points[index],x=vertex.x-center.x,z=vertex.z-center.z;
    const point={u:x*cos+z*sin,v:z*cos-x*sin,y:vertex.y};
    points.set(index,point);
    return point;
  };
  const triangles=new Map<string,Triangle[]>();
  for(const {corners:[i,j,k],slope} of roof.faces){
    if(slope<.981)continue;
    const a=chartPoint(i),b=chartPoint(j),c=chartPoint(k);
    const determinant=(b.u-a.u)*(c.v-a.v)-(b.v-a.v)*(c.u-a.u);
    if(Math.abs(determinant)<.02)continue;
    const triangle={a,b,c,determinant};
    for(let u=cell(Math.min(a.u,b.u,c.u));u<=cell(Math.max(a.u,b.u,c.u));u++){
      for(let v=cell(Math.min(a.v,b.v,c.v));v<=cell(Math.max(a.v,b.v,c.v));v++){
        const key=u+':'+v,list=triangles.get(key);
        if(list)list.push(triangle);
        else triangles.set(key,[triangle]);
      }
    }
  }
  const edges=roof.edges.map(({a,b})=>[chartPoint(a),chartPoint(b)] as const);
  return {
    point:(u:number,v:number)=>({x:center.x+u*cos-v*sin,z:center.z+u*sin+v*cos}),
    height(u:number,v:number){
      let top=-Infinity;
      for(const {a,b,c,determinant} of triangles.get(cell(u)+':'+cell(v))??[]){
        const t=((u-a.u)*(c.v-a.v)-(v-a.v)*(c.u-a.u))/determinant;
        const s=((b.u-a.u)*(v-a.v)-(b.v-a.v)*(u-a.u))/determinant;
        if(t>=-1e-5&&s>=-1e-5&&s+t<=1.00001)top=Math.max(top,a.y+t*(b.y-a.y)+s*(c.y-a.y));
      }
      return top;
    },
    edges,
  };
}

/** Reject footprints that cross an outside edge, including a well or shaft. */
function crossesBoundary(a:Point,b:Point,u:number,v:number,halfU:number,halfV:number){
  let from=0,to=1;
  for(const [value,delta,mid,half] of [[a.u,b.u-a.u,u,halfU],[a.v,b.v-a.v,v,halfV]]){
    if(Math.abs(delta)<1e-7){
      if(Math.abs(value-mid)>half)return false;
    }else{
      const t1=(mid-half-value)/delta,t2=(mid+half-value)/delta;
      from=Math.max(from,Math.min(t1,t2));
      to=Math.min(to,Math.max(t1,t2));
      if(from>to)return false;
    }
  }
  return true;
}

function structureBase(chart:ReturnType<typeof roofChart>,u:number,v:number,width:number,depth:number){
  const halfU=width/2+.20,halfV=depth/2+.20;
  let low=Infinity,high=-Infinity;
  for(const x of directions)for(const z of directions){
    const sample=chart.height(u+x*halfU,v+z*halfV);
    if(!Number.isFinite(sample))return undefined;
    low=Math.min(low,sample);high=Math.max(high,sample);
  }
  if(high-low>.65||chart.edges.some(([a,b])=>crossesBoundary(a,b,u,v,halfU,halfV)))return undefined;
  return low;
}

/** A stable 0..1 stream per roof so neighbouring copies of one shell differ. */
function roofRandom(seed:number){
  let state=Math.floor(seed*4294967295)>>>0||0x9e3779b9;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=state;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}

/** Bulkhead wall tones: board-formed concrete, brick, grey panel, stucco, tan block. */
const bulkheadWalls=[0xb9ae98,0x8f5c47,0x9aa1a1,0xcdc7b8,0xa58f73] as const;
/** Mechanical cabinets contrast with the membrane: mid grey on pale roofs, pale on dark roofs. */
export function roofEquipmentTone(roof:Pick<ReplicaRoof,'finish'|'seed'>){
  const pale=roof.finish===3||roof.finish===5&&roof.seed>.6;
  return {
    cabinet:pale?0x848b89:0xd3d5cf,
    lid:pale?0x9aa19e:0xe4e5df,
    fan:0x1f272b,
    pad:pale?0x5c625f:0x7b7f7b,
    duct:pale?0x9ea4a0:0xbfc3bd,
  };
}

type Footprint = {u:number; v:number; w:number; d:number};

/** Supported rectangles are tried over a roof-aligned lattice in a per-roof order.
 * Each accepted footprint stays above a single level surveyed surface, inside the
 * outside edge and clear of wells, earlier units and a service aisle around them. */
function roofLayout(roof:ReplicaRoof){
  const chart=roofChart(roof);
  let left=Infinity,right=-Infinity,front=Infinity,back=-Infinity;
  for(const [a,b] of chart.edges)for(const p of [a,b]){
    left=Math.min(left,p.u);right=Math.max(right,p.u);front=Math.min(front,p.v);back=Math.max(back,p.v);
  }
  const installed:Footprint[]=[];
  const clear=(u:number,v:number,w:number,d:number,gap:number)=>!installed.some(other=>
    Math.abs(u-other.u)<(w+other.w)*.5+gap&&Math.abs(v-other.v)<(d+other.d)*.5+gap);
  return {
    chart,left,right,front,back,installed,
    /** Returns the supporting roof height, or undefined if the footprint does not fit. */
    fit(u:number,v:number,w:number,d:number,gap=1.1){
      if(!clear(u,v,w,d,gap))return undefined;
      const y=structureBase(chart,u,v,w,d);
      if(y===undefined)return undefined;
      installed.push({u,v,w,d});
      return y;
    },
    /** Lattice candidates from the given fractional band, shuffled by the roof seed. */
    candidates(random:()=>number,steps=7,inset=.12){
      const list:{u:number;v:number;key:number}[]=[];
      for(let i=0;i<steps;i++)for(let j=0;j<steps;j++){
        const fu=inset+(1-2*inset)*(i+.5)/steps,fv=inset+(1-2*inset)*(j+.5)/steps;
        list.push({u:left+(right-left)*fu,v:front+(back-front)*fv,key:random()});
      }
      return list.sort((a,b)=>a.key-b.key);
    },
  };
}

/** Rooftop plant sized to read from flight height (100-150 m): stair and lift
 * bulkheads 2.6-4.4 m tall, rows of 2.4-3.4 m condensing units with dark fan
 * decks, skylight bands and, on the largest roofs, a glazed monitor. Every
 * render-only box joins the tile's existing equipment batch. */
export function planReplicaRoofStructures(roof:ReplicaRoof, compact=false):RoofBox[]{
  if(roof.area<(compact?105:130)||roof.slope<.945||roof.width<8||roof.depth<7)return [];
  const boxes:RoofBox[]=[];
  const layout=roofLayout(roof);
  const {chart}=layout;
  const random=roofRandom(roof.seed);
  const tone=roofEquipmentTone(roof);
  const add=(u:number,v:number,y:number,bottom:number,w:number,h:number,d:number,color:number,rise?:number)=>{
    boxes.push({...chart.point(u,v),y:y+bottom+h/2,width:w,height:h,depth:d,angle:roof.angle,color,
      ...(rise===undefined?{}:{rise})});
  };
  // One packaged unit: curb, cabinet with a paler lid and one or two dark fan decks.
  const unit=(u:number,v:number,y:number,w:number,d:number,h:number)=>{
    add(u,v,y,-.04,w+.34,.20,d+.34,tone.pad);
    add(u,v,y,.16,w,h,d,tone.cabinet);
    const fans=w>2.3?2:1;
    for(let k=0;k<fans;k++){
      const along=fans===1?0:(k-.5)*w*.48;
      add(u+along,v,y,.16+h,Math.min(w*.40,1.25),.09,d*.70,tone.fan);
    }
  };
  const area=roof.area,span=Math.sqrt(area);
  const width=layout.right-layout.left,depth=layout.back-layout.front;
  if(compact){
    // A rooftop unit pair or a stair hatch keeps mid-sized roofs from reading as bare slabs.
    const hatch=random()<.3;
    for(const {u,v} of layout.candidates(random,5,.2)){
      if(hatch){
        const w=2.6,d=2.3,h=2.3+random()*.5;
        const y=layout.fit(u,v,w+.4,d+.4);
        if(y===undefined)continue;
        add(u,v,y,-.04,w,h,d,bulkheadWalls[Math.floor(random()*bulkheadWalls.length)]);
        add(u,v,y,h-.04,w+.30,.18,d+.30,0x3f4442);
        add(u,v+d*.5,y,.10,.95,1.95,.08,0x2c3134);
        break;
      }
      const w=2.2+random()*.6,d=1.35+random()*.3,h=1.05+random()*.35;
      const count=area>170?2:1;
      const rowW=count*w+(count-1)*.9;
      const y=layout.fit(u,v,rowW+.5,d+.5);
      if(y===undefined)continue;
      for(let k=0;k<count;k++)unit(u-rowW/2+w/2+k*(w+.9),v,y,w,d,h);
      break;
    }
    return boxes;
  }
  const pick=random();
  // 1. A stair or lift bulkhead: the strongest silhouette on a commercial roof.
  const penthouses=area>1500?2:area>260?1:0;
  let placed=0;
  for(const {u,v} of layout.candidates(random,6,.16)){
    if(placed>=penthouses)break;
    const w=Math.min(Math.max(span*.13,3.6),7.6,width*.45)*(placed?.65:1);
    const d=Math.min(w*(.62+random()*.25),depth*.42);
    const h=(placed?3.6:2.6)+random()*.8;
    if(d<2.2)break;
    const y=layout.fit(u,v,w+.6,d+.6,1.6);
    if(y===undefined)continue;
    const wall=bulkheadWalls[Math.floor(random()*bulkheadWalls.length)];
    add(u,v,y,-.04,w,h,d,wall);
    add(u,v,y,h-.06,w+.36,.24,d+.36,0x3d4140);
    // Door and louvre on opposite faces, a vent stack on top.
    add(u-w*.22,v+d*.5+.03,y,.10,1.0,2.05,.08,0x283035);
    add(u+w*.18,v-d*.5-.03,y,h*.45,w*.36,h*.30,.08,0x4c5558);
    add(u+w*.30,v,y,h+.18,.42,.75,.42,0x6f7573);
    placed++;
  }
  // 2. A condenser row or block, sized and counted from the roof area.
  const units=Math.max(1,Math.min(compact?1:8,Math.round(area/210)));
  const unitW=2.4+random()*1.0,unitD=1.45+random()*.45,unitH=1.15+random()*.55;
  const columns=Math.min(units,area>900?4:3),rows=Math.ceil(units/columns);
  const gap=.95;
  const blockW=columns*unitW+(columns-1)*gap,blockD=rows*unitD+(rows-1)*gap;
  let block=false;
  for(const {u,v} of layout.candidates(random,7,.14)){
    const y=layout.fit(u,v,blockW+.6,blockD+.6);
    if(y===undefined)continue;
    for(let r=0;r<rows;r++)for(let c=0;c<columns&&r*columns+c<units;c++){
      unit(u-blockW/2+unitW/2+c*(unitW+gap),v-blockD/2+unitD/2+r*(unitD+gap),y,unitW,unitD,unitH*(1-.08*((r+c)%2)));
    }
    // A supply duct runs from the block across the roof.
    if(units>2)add(u,v+blockD/2+.75,y,.16,blockW*.86,.62,.62,tone.duct);
    block=true;
    break;
  }
  if(!block){
    // Irregular roofs: scatter single units wherever a footprint fits.
    let scattered=0;
    for(const {u,v} of layout.candidates(random,7,.12)){
      if(scattered>=Math.min(units,4))break;
      const y=layout.fit(u,v,unitW+.5,unitD+.5);
      if(y===undefined)continue;
      unit(u,v,y,unitW,unitD,unitH);
      scattered++;
    }
  }
  // 3. Daylight: a glazed monitor on the largest roofs, else a band of curbed skylights.
  if(area>1600&&pick<.34){
    const w=Math.min(span*.42,width*.55,22),d=Math.min(4.6,depth*.22);
    for(const {u,v} of layout.candidates(random,5,.25)){
      const y=layout.fit(u,v,w+.6,d+.6,1.4);
      if(y===undefined)continue;
      const rise=.5;
      add(u,v,y,.0,w,.95,d,0x9b9a8a);
      for(const side of [-1,1])add(u,v+side*d*.47,y,.55,w*.96,.72,d*.06,0x2b4655,rise*.9);
      add(u,v,y,1.20,w+.2,.16,d+.2,0x7f9496,rise);
      break;
    }
  }else if(area>420&&pick<.78){
    const lights=Math.max(2,Math.min(7,Math.round(span/9)));
    const w=1.9+random()*.7,d=1.25+random()*.35,pitch=w+1.25;
    const bandW=lights*pitch-1.25;
    for(const {u,v} of layout.candidates(random,6,.18)){
      const y=layout.fit(u,v,bandW+.5,d+.5);
      if(y===undefined)continue;
      for(let k=0;k<lights;k++){
        const x=u-bandW/2+w/2+k*pitch;
        add(x,v,y,-.04,w+.24,.42,d+.24,0xd9dad3);
        add(x,v,y,.38,w-.06,.12,d-.06,0x274452,.22);
      }
      break;
    }
  }
  // 4. Roof hatches and vent caps: small pale blocks that dot an otherwise empty slab.
  if(area>300){
    const wanted=Math.min(6,2+Math.floor(area/700));
    let vents=0;
    for(const {u,v} of layout.candidates(random,8,.1)){
      if(vents>=wanted)break;
      const w=.9+random()*.5,d=w*(.8+random()*.4),h=.55+random()*.5;
      const y=layout.fit(u,v,w+.3,d+.3,.8);
      if(y===undefined)continue;
      add(u,v,y,-.02,w,h,d,vents%2?0xd5d3c8:0x9aa09c);
      add(u,v,y,h-.04,w+.14,.1,d+.14,0x3b4240);
      vents++;
    }
  }
  return boxes;
}
