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

const placement=[
  [.11,.21],[-.19,-.19],[.20,-.19],[-.22,.14],[0,0],[.32,.06],[-.32,-.06],
  [.05,-.31],[-.09,.31],[.28,.27],[-.28,-.28],
] as const;

/** A service core, roof monitor or plant array is fitted only to supported roof.
 * These render-only assemblies all join the tile's existing equipment batch. */
export function planReplicaRoofStructures(roof:ReplicaRoof, compact=false):RoofBox[]{
  if(roof.area<(compact?105:130)||roof.slope<.945||roof.width<8||roof.depth<7)return [];
  const boxes:RoofBox[]=[];
  const chart=roofChart(roof);
  const extent=Math.min(roof.width,roof.depth), span=Math.sqrt(roof.area);
  const design=roof.market?2:Math.floor(roof.seed*11.19)%3;
  const count=compact?1:roof.market?4:roof.area>1150?3:roof.area>410?2:1;
  const installed:{u:number;v:number;w:number;d:number}[]=[];
  for(let i=0;i<placement.length&&installed.length<count;i++){
    const [du,dv]=placement[(i+(roof.seed>.5?2:0))%placement.length];
    const u=du*Math.min(roof.width,span*1.35),v=dv*Math.min(roof.depth,span*1.35);
    const style=roof.market?2:(design+installed.length)%3;
    const scale=i<6?1:.73;
    const width=Math.min(compact?7.8:style===1?14:style===0?11:9,span*(style===1?.32:.24),extent*.51)*scale;
    const depth=Math.min(compact?3.1:style===0?6.5:4.4,extent*(style===0?.35:.26))*scale;
    if(installed.some(other=>Math.abs(u-other.u)<(width+other.w)*.5+1.2&&Math.abs(v-other.v)<(depth+other.d)*.5+.8))continue;
    const y=structureBase(chart,u,v,width,depth);
    if(y===undefined)continue;
    installed.push({u,v,w:width,d:depth});
    const add=(along:number,across:number,bottom:number,w:number,h:number,d:number,color:number,rise?:number)=>{
      boxes.push({...chart.point(u+along,v+across),y:y+bottom+h/2,width:w,height:h,depth:d,
        angle:roof.angle,color,...(rise===undefined?{}:{rise})});
    };
    const tint=roof.seed>.66?0x9c745f:roof.seed>.26?0xa2a29a:0x7d8b88;
    add(0,0,-.045,width,.37,depth,0x545a56);
    if(compact){
      const glass=style===2?0x486e81:0x879895;
      add(0,0,.21,width*.92,.31,depth*.85,tint);
      if(style===1){
        for(const x of [-.265,.265])add(width*x,0,.46,width*.39,.17,depth*.79,0xb5c0b9,.49);
      }else{
        for(const x of [-.23,.23])add(width*x,0,.42,width*.46,.14,depth*.82,glass,-x*1.1);
      }
    }else if(style===0){
      // A stepped mechanical room and a compact secondary lift bulkhead.
      const h=1.16+roof.seed*.65;
      add(-width*.09,0,.19,width*.76,h,depth*.86,tint);
      add(-width*.09,0,.19+h,width*.81,.20,depth*.90,0xc7c4b3);
      add(width*.348,0,.18,width*.26,h*.54,depth*.65,0x79817d);
      add(width*.348,0,.21+h*.54,width*.28,.13,depth*.71,0xaaafa5);
      add(-width*.25,depth*.443,.55,width*.25,h*.56,depth*.047,0x35434a);
      add(width*.10,depth*.443,.55,width*.19,h*.40,depth*.047,0x40515a);
      for(const x of [-.32,-.08,.15]){
        add(width*x,0,.39+h,width*.15,.32,depth*.25,0x818c88);
        add(width*x,0,.71+h,width*.18,.095,depth*.29,0xc1c8be);
      }
    }else if(style===1){
      // A long clerestory monitor. Warm metal framing separates deep glass panels.
      const rise=.44;
      add(0,0,.16,width*.94,.83,depth*.86,0x9a9a88);
      for(const side of [-1,1]){
        add(0,side*depth*.447,.52,width*.89,.68,depth*.045,0x365362,rise*.89);
        for(const x of [-.42,-.28,-.14,0,.14,.28,.42]){
          add(width*x,side*depth*.473,.48+rise*x,.10,.77,depth*.026,0xa9acaa);
        }
      }
      add(0,0,1.17,width,.15,depth,0x83989a,rise);
    }else{
      // One grouped circuit reads more clearly from flight height than scattered small boxes.
      // Pads, curb, main trunks, fan cowls, grilles and connecting duct use coordinated colors.
      const from=roof.market?[-.31,0,.31]:[-.24,.24];
      const ductHeight=roof.market?.49:.38;
      add(0,depth*.32,.22,width*.91,ductHeight,depth*.26,0x909b97);
      for(const x of from){
        const caseWidth=width*(roof.market?.25:.37);
        add(width*x,-depth*.12,.19,caseWidth,.91,depth*.64,tint);
        add(width*x,-depth*.12,1.10,caseWidth*1.05,.12,depth*.67,0xc6c9ba);
        add(width*x,-depth*.12,1.22,caseWidth*.68,.06,depth*.46,0x35424a);
        for(const grille of [-.15,.15])add(width*x+caseWidth*grille,-depth*.12,1.28,
          caseWidth*.06,.04,depth*.41,0x798888);
      }
    }
  }
  return boxes;
}
