import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

/** Bake the same indexed rooftop details that are already part of the shipped
 * ordinary high-detail world. The old visual meshes and collider data stay
 * independent of the static replacement export. */
export async function loadRoofBake() {
  const {outputFiles:[bundle]}=await build({
    entryPoints:[fileURLToPath(new URL('../src/world/replicaRoofArt.ts',import.meta.url))],
    bundle:true,platform:'node',format:'esm',write:false,
    plugins:[{name:'shared-geometry-types',setup(esbuild){
      esbuild.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
    }}],
  });
  return import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
}

const frac=value=>value-Math.floor(value);
function roofHash(x,y) {
  const a=frac(x*.1031),b=frac(y*.1031);
  const c=a*(b+33.33)+b*(a+33.33)+a*(a+33.33);
  return frac((a+b+2*c)*(a+c));
}

function crop(points,axis,edge,direction) {
  if(!points.length)return points;
  const piece=[];
  let previous=points.at(-1);
  for(const current of points) {
    const da=(previous[axis]-edge)*direction,db=(current[axis]-edge)*direction;
    if((da<0)!==(db<0)) {
      const t=da/(da-db);
      piece.push(previous.map((value,i)=>value+(current[i]-value)*t));
    }
    if(db>=0)piece.push(current);
    previous=current;
  }
  return piece;
}

/** Reproduce the original material's large solar fields and skylight banks as
 * shallow roof detailing. Individual panels follow each verified roof facet
 * and cannot span the survey outline or a courtyard. */
function bakeRoofPanels(batch,roof) {
  if(roof.preserve||roof.finish<2||roof.finish>4||roof.slope<=.955||roof.area<145)return 0;
  const {angle,center,seed}=roof,cos=Math.cos(angle),sin=Math.sin(angle);
  const local=point=>{
    const x=point.x-center.x,z=point.z-center.z;
    return [x*cos+z*sin,z*cos-x*sin,point.y];
  };
  const boundary=roof.edges.flatMap(({a,b})=>[local(roof.points[a]),local(roof.points[b])]);
  const left=Math.min(...boundary.map(([x])=>x)),right=Math.max(...boundary.map(([x])=>x));
  const front=Math.min(...boundary.map(([,z])=>z)),back=Math.max(...boundary.map(([,z])=>z));
  if(roof.area<=(right-left)*(back-front)*.79)return 0;
  const faces=roof.faces.filter(face=>face.slope>.977).map(face=>face.corners.map(id=>local(roof.points[id])));
  const cells=(sizeX,sizeZ,phase,visit)=>{
    for(let i=Math.floor(left/sizeX+phase);i<=Math.floor(right/sizeX+phase);i++){
      for(let j=Math.floor(front/sizeZ+phase);j<=Math.floor(back/sizeZ+phase);j++){
        visit(i,j,(i+.5-phase)*sizeX,(j+.5-phase)*sizeZ);
      }
    }
  };
  const area=[];
  const paint=(l,r,b,t,color)=>{
    l=Math.max(l,left+1.9);r=Math.min(r,right-1.9);
    b=Math.max(b,front+1.9);t=Math.min(t,back-1.9);
    if(r-l<.4||t-b<.32)return;
    for(const face of faces) {
      const shape=crop(crop(crop(crop(face,0,l,1),0,r,-1),1,b,1),1,t,-1);
      if(shape.length<3)continue;
      const points=shape.map(([u,v,y])=>new Vector3(center.x+u*cos-v*sin,y+.037,center.z+u*sin+v*cos));
      batch.emit(points,'roof-plant',color);
    }
  };
  let arrays=0;
  cells(23,17,seed*5,(i,j,x,z)=>{
    if(roofHash(i+seed*71,j+seed*71)<.86||arrays>=7)return;
    if(x<left-4||x>right+4||z<front-2||z>back+2)return;
    const start=batch.faces;
    for(let row=-2;row<=2;row++){
      const v=z+row*1.84;
      paint(x-7.55,x+7.55,v-.53,v+.53,0x344e71);
      paint(x-7.55,x+7.55,v+.53,v+.65,0x8398a1);
    }
    if(batch.faces>start){area.push([x,z]);arrays++;}
  });
  let skylights=0;
  cells(9.5,7,seed*13,(i,j,x,z)=>{
    if(roofHash(i+seed*43+7,j+seed*43+7)<.88||skylights>=12||
      area.some(([a,b])=>Math.abs(x-a)<8.4&&Math.abs(z-b)<4.8))return;
    const start=batch.faces;
    paint(x-1.54,x-1.32,z-.88,z+.88,0x7d8786);
    paint(x+1.32,x+1.54,z-.88,z+.88,0x7d8786);
    paint(x-1.32,x+1.32,z-.88,z-.68,0x7d8786);
    paint(x-1.32,x+1.32,z+.68,z+.88,0x7d8786);
    paint(x-1.32,x+1.32,z-.68,z+.68,0x5a7684);
    if(batch.faces>start)skylights++;
  });
  return arrays;
}

export function bakeArchivedRooftops(report,document,accessor,doors,roofsModule) {
  const {batch,sourceNodes}=report;
  const {describeReplicaRoofs,showRoofEquipment}=roofsModule;
  const roofs=[];
  for(const id of sourceNodes) {
    const node=document.nodes[id],group=node.extras.group;
    if(group!=='buildings'&&group!=='infill')continue;
    const [primitive]=document.meshes[node.mesh].primitives;
    const material=document.materials[primitive.material];
    if(!/^(Ortho |Roof seam sheet|Survey roof)/.test(material.name))continue;
    const geometry=new BufferGeometry()
      .setAttribute('position',new BufferAttribute(accessor(primitive.attributes.POSITION),3))
      .setIndex(new BufferAttribute(accessor(primitive.indices),1));
    const mesh=new Mesh(geometry,new MeshStandardMaterial());
    mesh.userData.group=group;
    roofs.push(...describeReplicaRoofs(mesh,false));
  }
  const scene=new Group();
  showRoofEquipment(scene,true,roofs,doors);
  let fixtures=0;
  for(const {geometry} of scene.children) {
    const {position,color}=geometry.attributes,index=geometry.index;
    for(let at=0;at+2<index.count;at+=3) {
      const ids=[index.getX(at),index.getX(at+1),index.getX(at+2)];
      batch.emit(ids.map(id=>new Vector3().fromBufferAttribute(position,id)),'roof-plant',0xffffff,1,undefined,
        undefined,ids.map(id=>new Color(color.getX(id),color.getY(id),color.getZ(id))));
      fixtures++;
    }
  }
  const panels=roofs.reduce((count,roof)=>count+bakeRoofPanels(batch,roof),0);
  return {fixtures,panels};
}
