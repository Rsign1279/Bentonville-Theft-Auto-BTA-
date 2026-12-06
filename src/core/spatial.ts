import {clamp} from './time';

export interface Box {x:number;z:number;w:number;d:number}
type Contact = {x:number;z:number;hit:boolean;nx:number;nz:number};
const SKIN = 0.0005;

// Resolve a circle against an axis-aligned box in the box's local coordinates.
export function circleBox(x:number,z:number,r:number,halfWidth:number,halfDepth:number,out:Contact) {
  const dx = x - clamp(x,-halfWidth,halfWidth);
  const dz = z - clamp(z,-halfDepth,halfDepth);
  const distanceSquared = dx*dx + dz*dz;
  out.hit = distanceSquared < r*r;
  if (!out.hit) return false;

  let depth: number;
  if (distanceSquared > 0) {
    const distance = Math.sqrt(distanceSquared);
    out.nx = dx/distance;
    out.nz = dz/distance;
    depth = r-distance;
  } else {
    const side = halfWidth-Math.abs(x);
    const end = halfDepth-Math.abs(z);
    out.nx = side < end ? (x >= 0 ? 1 : -1) : 0;
    out.nz = side < end ? 0 : (z >= 0 ? 1 : -1);
    depth = Math.min(side,end)+r;
  }
  out.x = x+out.nx*(depth+SKIN);
  out.z = z+out.nz*(depth+SKIN);
  return true;
}

export class SpatialHash {
  private cells=new Map<number,Box[]>(); private result={x:0,z:0,hit:false,nx:0,nz:0};
  private castNormalX=0; private castNormalZ=0;
  private overlap:Contact={x:0,z:0,hit:false,nx:0,nz:0};
  private key(i:number,j:number){return (i+8192)*16384+j+8192}
  constructor(boxes:Box[]){for(const b of boxes) for(let i=Math.floor((b.x-b.w/2)/32);i<=Math.floor((b.x+b.w/2)/32);i++)for(let j=Math.floor((b.z-b.d/2)/32);j<=Math.floor((b.z+b.d/2)/32);j++){
    const k=this.key(i,j);let bucket=this.cells.get(k);if(!bucket)this.cells.set(k,bucket=[]);bucket.push(b);
  }}
  resolve(x:number,z:number,r:number){
    const q=this.result;q.x=x;q.z=z;q.hit=false;q.nx=q.nz=0;
    for(let i=Math.floor((x-r)/32);i<=Math.floor((x+r)/32);i++)for(let j=Math.floor((z-r)/32);j<=Math.floor((z+r)/32);j++){
      const bucket=this.cells.get(this.key(i,j));if(!bucket)continue;
      for(let k=0;k<bucket.length;k++){const b=bucket[k],dx=q.x-b.x,dz=q.z-b.z,px=b.w/2+r-Math.abs(dx),pz=b.d/2+r-Math.abs(dz);
        if(px<=0||pz<=0)continue;
        if(px<pz){q.nx=dx>=0?1:-1;q.x+=q.nx*px}else{q.nz=dz>=0?1:-1;q.z+=q.nz*pz}q.hit=true;
      }
    }return q;
  }
  castCircle(x:number,z:number,destX:number,destZ:number,r:number) {
    const dx=destX-x,dz=destZ-z;
    const lengthSquared=dx*dx+dz*dz;
    const minI=Math.floor((Math.min(x,destX)-r)/32),maxI=Math.floor((Math.max(x,destX)+r)/32);
    const minJ=Math.floor((Math.min(z,destZ)-r)/32),maxJ=Math.floor((Math.max(z,destZ)+r)/32);
    let nearest=1;
    this.castNormalX=this.castNormalZ=0;

    for(let i=minI;i<=maxI;i++)for(let j=minJ;j<=maxJ;j++){
      const bucket=this.cells.get(this.key(i,j));
      if(!bucket) continue;
      for(const box of bucket){
        const hx=box.w/2,hz=box.d/2,bx=x-box.x,bz=z-box.z;
        if(Math.min(bx,bx+dx)>hx+r||Math.max(bx,bx+dx)<-hx-r||
           Math.min(bz,bz+dz)>hz+r||Math.max(bz,bz+dz)<-hz-r) continue;
        if(circleBox(bx,bz,r,hx,hz,this.overlap)){
          this.castNormalX=this.overlap.nx;this.castNormalZ=this.overlap.nz;
          return 0;
        }
        if(lengthSquared===0) continue;

        if(dx!==0){
          const nx=-Math.sign(dx);
          const t=(nx*(hx+r)-bx)/dx;
          if(t>=0&&t<nearest&&Math.abs(bz+dz*t)<=hz){
            nearest=t;this.castNormalX=nx;this.castNormalZ=0;
          }
        }
        if(dz!==0){
          const nz=-Math.sign(dz);
          const t=(nz*(hz+r)-bz)/dz;
          if(t>=0&&t<nearest&&Math.abs(bx+dx*t)<=hx){
            nearest=t;this.castNormalX=0;this.castNormalZ=nz;
          }
        }

        // The four circular corner arcs complete the swept disc's contact surface.
        for(let sx=-1;sx<=1;sx+=2)for(let sz=-1;sz<=1;sz+=2){
          const ox=bx-sx*hx,oz=bz-sz*hz;
          const approach=ox*dx+oz*dz;
          if(approach>=0) continue;
          const discriminant=approach*approach-lengthSquared*(ox*ox+oz*oz-r*r);
          if(discriminant<=0) continue;
          const t=(-approach-Math.sqrt(discriminant))/lengthSquared;
          if(t<0||t>=nearest) continue;
          const hitX=ox+dx*t,hitZ=oz+dz*t;
          if(hitX*sx<0||hitZ*sz<0) continue;
          nearest=t;this.castNormalX=hitX/r;this.castNormalZ=hitZ/r;
        }
      }
    }
    return nearest;
  }

  moveCircle(x:number,z:number,destX:number,destZ:number,r:number) {
    const q=this.result;
    q.x=x;q.z=z;q.hit=false;q.nx=q.nz=0;
    // A moving object or a restored pose can start in contact. Recover before sweeping.
    for(let pass=0;pass<3;pass++){
      let resolved=false;
      for(let i=Math.floor((q.x-r)/32);i<=Math.floor((q.x+r)/32);i++)
      for(let j=Math.floor((q.z-r)/32);j<=Math.floor((q.z+r)/32);j++){
        const bucket=this.cells.get(this.key(i,j));
        if(!bucket) continue;
        for(const box of bucket){
          if(!circleBox(q.x-box.x,q.z-box.z,r,box.w/2,box.d/2,this.overlap)) continue;
          q.x=box.x+this.overlap.x;q.z=box.z+this.overlap.z;
          q.nx=this.overlap.nx;q.nz=this.overlap.nz;q.hit=resolved=true;
        }
      }
      if(!resolved) break;
    }

    let dx=destX-x,dz=destZ-z;
    for(let pass=0;pass<3;pass++){
      const distance=Math.hypot(dx,dz);
      if(distance===0) break;
      const t=this.castCircle(q.x,q.z,q.x+dx,q.z+dz,r);
      if(t===1){q.x+=dx;q.z+=dz;break}
      const advance=Math.max(0,t-SKIN/distance);
      q.x+=dx*advance;q.z+=dz*advance;
      q.nx=this.castNormalX;q.nz=this.castNormalZ;q.hit=true;
      const inward=Math.min(0,dx*q.nx+dz*q.nz);
      dx=(dx-inward*q.nx)*(1-t);
      dz=(dz-inward*q.nz)*(1-t);
    }
    return q;
  }

  occluded(x:number,z:number,tx:number,tz:number){const d=Math.hypot(tx-x,tz-z),n=Math.ceil(d/3);for(let i=1;i<n;i++){const px=x+(tx-x)*i/n,pz=z+(tz-z)*i/n;if(this.resolve(px,pz,.04).hit)return true}return false}
}
