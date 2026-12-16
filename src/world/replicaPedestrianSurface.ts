import {InstancedMesh,Mesh,Vector3,type Object3D} from 'three';
import type {BentonvilleStream} from './BentonvilleStream';
import {replicaGroundKind} from './replicaGroundMaterials';

type Triangle={
  x:number; y:number; z:number;
  bx:number; by:number; bz:number;
  cx:number; cy:number; cz:number;
  inverseArea:number;
};
type PavementCells=Map<number,Triangle[]>;

const cellSize=8;
const cellAt=(x:number,z:number)=>Math.imul(x,0x9e3779b1)^z;
const edge=.0001;
const maximumRise=.32;

function addPaving(cells:PavementCells,mesh:Mesh){
  const {geometry}=mesh, positions=geometry.getAttribute('position'), indices=geometry.index;
  if(!positions)return;
  mesh.updateWorldMatrix(true,false);
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3();
  const end=Math.min((indices??positions).count,geometry.drawRange.start+geometry.drawRange.count);
  for(let i=geometry.drawRange.start;i+2<end;i+=3){
    a.fromBufferAttribute(positions,indices?.getX(i)??i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(positions,indices?.getX(i+1)??i+1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(positions,indices?.getX(i+2)??i+2).applyMatrix4(mesh.matrixWorld);
    const minX=Math.floor((Math.min(a.x,b.x,c.x)-edge)/cellSize),maxX=Math.floor((Math.max(a.x,b.x,c.x)+edge)/cellSize);
    const minZ=Math.floor((Math.min(a.z,b.z,c.z)-edge)/cellSize),maxZ=Math.floor((Math.max(a.z,b.z,c.z)+edge)/cellSize);
    b.sub(a);c.sub(a);normal.crossVectors(b,c);
    // Slabs and graded sidewalks, not the vertical edges or underside of a curb.
    if(normal.y<=edge||normal.y<normal.length()*.68)continue;
    const triangle={x:a.x,y:a.y,z:a.z,bx:b.x,by:b.y,bz:b.z,cx:c.x,cy:c.y,cz:c.z,inverseArea:-1/normal.y};
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
      const key=cellAt(x,z);
      const existing=cells.get(key);
      if(existing)existing.push(triangle);
      else cells.set(key,[triangle]);
    }
  }
}

function sample(cells:PavementCells|undefined,x:number,z:number,ground:number){
  const bucket=cells?.get(cellAt(Math.floor(x/cellSize),Math.floor(z/cellSize)));
  if(!bucket)return;
  let best:number|undefined;
  for(const t of bucket){
    const dx=x-t.x,dz=z-t.z;
    const u=(dx*t.cz-dz*t.cx)*t.inverseArea,v=(t.bx*dz-t.bz*dx)*t.inverseArea;
    if(u< -edge||v< -edge||u+v>1+edge)continue;
    const y=t.y+u*t.by+v*t.cy;
    // A surface on a different deck, or buried well under physical ground, cannot ground this foot.
    if(y<ground-.035||y>ground+maximumRise)continue;
    if(best===undefined||y>best)best=y;
  }
  return best;
}

/** Visual ground for detailed pedestrians. Archive collision and movement stay authoritative. */
export class ReplicaPedestrianSurface {
  private readonly index=new WeakMap<Object3D,PavementCells>();

  height(stream:Pick<BentonvilleStream,'manifest'|'tiles'>|null,apron:Mesh|undefined,x:number,z:number,ground:number){
    if(!stream||!Number.isFinite(x+z+ground))return;
    const {origin:[left,top],size}=stream.manifest;
    const tile=stream.tiles.get(`${Math.floor((x-left)/size)}_${Math.floor((z-top)/size)}`);
    const street=tile?.lod==='near'?sample(this.cells(tile.scene),x,z,ground):undefined;
    const extension=apron?.visible?sample(this.cells(apron),x,z,ground):undefined;
    return street===undefined?extension:extension===undefined?street:Math.max(street,extension);
  }

  private cells(root:Object3D){
    const cached=this.index.get(root);
    if(cached)return cached;
    const index:PavementCells=new Map();
    if(root instanceof Mesh)addPaving(index,root);
    else root.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node instanceof InstancedMesh||Array.isArray(node.material)||!node.material.visible)return;
      const kind=replicaGroundKind(node.userData.group??'',node.material.name);
      const museumWalk=node.name==='Limestone finish on mapped Crystal Bridges paths';
      if(kind==='concrete'||node.material.name==='Replica concrete'||museumWalk)addPaving(index,node);
    });
    this.index.set(root,index);
    return index;
  }
}
