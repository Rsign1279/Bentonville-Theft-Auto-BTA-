import type {Door} from './BentonvilleStream';

const cellSize=8;
type Candidate={door:Door;order:number};

/** Door anchors are fixed for the lifetime of one navigation tile. Keep the
 * archive's tie order even when two matching doors fall in different cells. */
export class ReplicaDoorIndex {
  private readonly columns=new Map<number,Map<number,Candidate[]>>();
  private readonly ordered:Candidate[];

  constructor(doors:readonly Door[]){
    this.ordered=doors.map((door,order)=>({door,order}));
    for(const candidate of this.ordered){
      const [x,,z]=candidate.door.point;
      const column=Math.floor(x/cellSize),row=Math.floor(z/cellSize);
      let rows=this.columns.get(column);
      if(!rows){rows=new Map();this.columns.set(column,rows);}
      let cell=rows.get(row);
      if(!cell){cell=[];rows.set(row,cell);}
      cell.push(candidate);
    }
  }

  nearby(x:number,y:number,z:number,reach:number){
    let best:Candidate|undefined;
    let nearest=reach;
    const consider=(list:readonly Candidate[])=>{
      for(const candidate of list){
        const {point:[a,h,b],normal:[nx,nz]}=candidate.door;
        const dx=x-a,dz=z-b;
        if(Math.abs(dx)>nearest||Math.abs(dz)>nearest||Math.abs(y-h)>1.2||dx*nx+dz*nz<0)continue;
        const distance=Math.hypot(dx,dz);
        if(distance<nearest||(best&&distance===nearest&&candidate.order<best.order)){
          best=candidate;
          nearest=distance;
        }
      }
    };
    const left=Math.floor((x-reach)/cellSize),right=Math.floor((x+reach)/cellSize);
    const top=Math.floor((z-reach)/cellSize),bottom=Math.floor((z+reach)/cellSize);
    if(reach>cellSize||!Number.isSafeInteger(left)||!Number.isSafeInteger(right)||
      !Number.isSafeInteger(top)||!Number.isSafeInteger(bottom))consider(this.ordered);
    else for(let column=left;column<=right;column++){
      const rows=this.columns.get(column);
      if(!rows)continue;
      for(let row=top;row<=bottom;row++){
        const cell=rows.get(row);
        if(cell)consider(cell);
      }
    }
    return best?.door;
  }
}
