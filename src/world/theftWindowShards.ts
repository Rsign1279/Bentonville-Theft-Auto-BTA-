import {BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, type Scene} from 'three';

const shardCount=18;
const life=.72;

/** A single recycled draw for the brief, original stylized safety-glass burst. */
export class TheftWindowShards {
  private readonly positions=new Float32Array(shardCount*9);
  private readonly vertices=new BufferAttribute(this.positions,3).setUsage(DynamicDrawUsage);
  private readonly material=new MeshBasicMaterial({color:0xb6dfe9,transparent:true,opacity:.88,depthWrite:false,side:DoubleSide});
  private readonly mesh=new Mesh(new BufferGeometry().setAttribute('position',this.vertices),this.material);
  private age=life;
  private dx=0;
  private dz=0;

  constructor(scene: Scene){
    this.mesh.visible=false;
    this.mesh.frustumCulled=false;
    scene.add(this.mesh);
  }

  show(x:number,y:number,z:number,dx:number,dz:number){
    this.dx=dx;this.dz=dz;
    this.mesh.position.set(x,y,z);
    this.age=0;
    this.mesh.visible=true;
    this.step(0);
  }

  step(dt:number){
    if(!this.mesh.visible)return;
    this.age+=dt;
    if(this.age>=life){this.mesh.visible=false;return;}
    const t=this.age;
    this.material.opacity=.91*(1-(t/life)**2);
    for(let index=0;index<shardCount;index++){
      const phase=index*2.39996,offset=index*9;
      const scale=.019+(index%5)*.008;
      const forward=t*(.42+(index%7)*.18);
      const twist=Math.sin(phase)*(.08+t*.72);
      const x=this.dx*forward+this.dz*twist,z=this.dz*forward-this.dx*twist;
      const y=Math.cos(phase)*.17+(.4+(index%4)*.2)*t-2.4*t*t;
      this.positions.set([x-scale,y-scale,z,x+scale,y,z+scale*.8,x,y+scale,z-scale],offset);
    }
    this.vertices.needsUpdate=true;
  }
}
