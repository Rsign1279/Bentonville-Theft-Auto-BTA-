type Patch = {x:number;z:number;hx:number;hz:number;cos:number;sin:number;top:number;round:boolean};
const CELL=32;
const key=(x:number,z:number)=>x*16384+z;

/** Height of the visible road, pavement or ground under a pedestrian's foot. */
export class WalkableSurface {
  private readonly cells=new Map<number,Patch[]>();

  add(x:number,z:number,width:number,depth:number,top:number,yaw=0,round=false) {
    const hx=width/2,hz=depth/2;
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const extentX=Math.abs(cos)*hx+Math.abs(sin)*hz;
    const extentZ=Math.abs(sin)*hx+Math.abs(cos)*hz;
    const patch={x,z,hx,hz,cos,sin,top,round};
    for(let i=Math.floor((x-extentX)/CELL);i<=Math.floor((x+extentX)/CELL);i++){
      for(let j=Math.floor((z-extentZ)/CELL);j<=Math.floor((z+extentZ)/CELL);j++){
        const index=key(i,j);
        const cell=this.cells.get(index);
        if(cell)cell.push(patch);
        else this.cells.set(index,[patch]);
      }
    }
  }

  height(x:number,z:number,ceiling=Infinity) {
    // Interiors have their own floor at scene y=0 outside the city grid.
    if(x>6000&&z>6000)return 0;
    let ground=-.09;
    const cell=this.cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)));
    if(!cell)return ground;
    for(const p of cell){
      if(p.top<=ground||p.top>ceiling)continue;
      const dx=x-p.x,dz=z-p.z;
      const u=(dx*p.cos-dz*p.sin)/p.hx;
      const v=(dx*p.sin+dz*p.cos)/p.hz;
      if(p.round?u*u+v*v<=1:Math.abs(u)<=1&&Math.abs(v)<=1)ground=p.top;
    }
    return ground;
  }
}
