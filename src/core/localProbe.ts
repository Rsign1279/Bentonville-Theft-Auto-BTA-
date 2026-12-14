// Local reflection cube (package E). Loaded with import() only when the
// realism budget has a probe (High and Ultra).
//
// A cube of the city around the driven car (or the camera on foot) is
// re-rendered a face at a time: High one face every second frame at 96 px,
// Ultra one face a frame at 128 px. Each face is drawn into a small 2D target
// and copied into the cube, so no material ever samples the cube while it is
// bound for drawing (the world's paint, glass and water read it every frame).
// The cube keeps a full mip chain for rough lobes. Actors (people, cars,
// particles) are hidden for the faces, so the focus car never fills its own
// reflection, and so are planar reflectors, which would otherwise re-render.
// Faces render inside the frame's light setup, just before the world pass
// (worldPostFX beforeWorld), so no material compiles a second light variant.
import {
  BufferAttribute, BufferGeometry, Camera, CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  Mesh, PerspectiveCamera, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector3,
  WebGLCubeRenderTarget, WebGLRenderTarget,
  type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import type {LocalProbeContext,LocalProbeHook,LocalProbeStats,RealismBudget} from './realismHooks';
import {localProbeMaterials,localProbeUniforms,setLocalProbe} from './skyEnvironment';
import {beforeWorld} from './worldPostFX';

/** Faces in refresh order: the four walls first, then the ground and the sky (+x,-x,+z,-z,-y,+y). */
export const probeFaceOrder=[0,1,4,5,3,2] as const;
/** The capture point moves only once the focus has left this radius (metres). */
export const probeRecentre=2.5;
/** A jump this far (a teleport, a camera cut) refreshes all six faces at once. */
export const probeJump=30;
/** Box-projection volume around the capture point: half-width of a street, sky height. */
const boxHalfWidth=20,boxCeiling=40;
const near=.15;

const copyVertex=/* glsl */`
varying vec2 vUv;
void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const copyFragment=/* glsl */`
uniform sampler2D face;
varying vec2 vUv;
void main(){gl_FragColor=vec4(texture2D(face,vUv).rgb,1.);}`;

export type LocalProbeDetail=LocalProbeStats&Readonly<{
  ready:boolean;faceDraws:number;faceTriangles:number;recentres:number;fullRefreshes:number;materials:number;
  center:readonly [number,number,number];
}>;

export class LocalProbe implements LocalProbeHook {
  private budget:RealismBudget;
  private cube:WebGLCubeRenderTarget|null=null;
  private stagedCube:WebGLCubeRenderTarget|null=null;
  private readonly captureCenter=new Vector3();
  private remainingFaces=0;
  private completedAt=-Infinity;
  private scratch:WebGLRenderTarget|null=null;
  private cameras:CubeCamera|null=null;
  private copy:{scene:Scene;camera:Camera;material:ShaderMaterial}|null=null;
  private readonly center=new Vector3();
  private readonly focus=new Vector3();
  private placed=false;
  private ready=false;
  private next=0;
  private credit=0;
  private pending=0;
  private full=false;
  private readonly hidden:Object3D[]=[];
  private readonly counters={facesRendered:0,faceDraws:0,faceTriangles:0,recentres:0,fullRefreshes:0};
  private readonly capture=(renderer:WebGLRenderer,scene:Scene)=>this.renderFaces(renderer,scene);

  constructor(private readonly context:LocalProbeContext){
    this.budget=context.budget;
    beforeWorld.add(this.capture);
    // ?verify captures read the cube back to check what the city probe sees.
    if(/[?&]verify\b/.test(globalThis.location?.search??''))(globalThis as {__localProbe?:LocalProbe}).__localProbe=this;
  }

  /** The cube once all six faces hold the city, else null (water and paint keep the sky). */
  get texture():Texture|null{return this.ready&&this.cube?this.cube.texture:null}

  /**
   * Called once per frame before the main render with the point to reflect
   * around. Schedules this frame's faces; they render inside the world pass.
   */
  update(renderer:WebGLRenderer,scene:Scene,focus:Readonly<{x:number;y:number;z:number}>){
    const {size,facesPerFrame}=this.budget.probe;
    if(size<=0||facesPerFrame<=0){this.pending=0;return}
    this.ensureTargets(renderer,size);
    this.focus.set(focus.x,focus.y,focus.z);
    if(this.context.staggered){
      this.scheduleStaggered(facesPerFrame);
      return;
    }
    const moved=this.placed?this.focus.distanceTo(this.center):Infinity;
    if(moved>probeJump||!this.ready){
      if(this.ready)this.counters.fullRefreshes++;
      this.place(this.focus);
      this.full=true;
    }else if(moved>probeRecentre){
      // Hysteresis: hold the capture point until the focus leaves its radius,
      // then restart the round so the walls refresh first.
      this.place(this.focus);
      this.next=0;
      this.counters.recentres++;
    }
    this.credit=Math.min(6,this.credit+facesPerFrame);
    this.pending=this.full?6:Math.floor(this.credit);
  }

  private scheduleStaggered(facesPerFrame:number){
    const now=performance.now();
    const cut=this.focus.distanceToSquared(this.captureCenter)>probeJump*probeJump;
    const stale=this.remainingFaces===0&&
      (this.focus.distanceToSquared(this.center)>9*9||now-this.completedAt>7800);
    if(!this.placed||cut||stale){
      this.placed=true;
      this.captureCenter.copy(this.focus);
      this.cameras!.position.copy(this.captureCenter);
      this.cameras!.updateMatrixWorld(true);
      this.remainingFaces=probeFaceOrder.length;
      this.next=0;
      if(this.ready)this.counters.recentres++;
    }
    this.credit=Math.min(1,this.credit+facesPerFrame);
    this.pending=this.remainingFaces>0?Math.floor(this.credit):0;
  }

  private place(at:Vector3){
    this.placed=true;
    this.publishCenter(at);
    if(this.cameras){this.cameras.position.copy(at);this.cameras.updateMatrixWorld(true)}
  }

  private publishCenter(at:Vector3){
    this.center.copy(at);
    const floor=Math.max(.6,at.y-this.context.ground(at.x,at.z,at.y+.5));
    localProbeUniforms.localProbeCenter.value.set(at.x,at.y,at.z,this.ready?1:0);
    localProbeUniforms.localProbeBox.value.set(boxHalfWidth,floor,boxCeiling,Math.log2(this.budget.probe.size)-1);
  }

  private ensureTargets(renderer:WebGLRenderer,size:number){
    if(this.cube&&this.cube.width===size)return;
    this.releaseTargets();
    const type=renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType;
    this.cube=new WebGLCubeRenderTarget(size,{type,format:RGBAFormat,generateMipmaps:true,
      minFilter:LinearMipmapLinearFilter,magFilter:LinearFilter,depthBuffer:false});
    this.cube.texture.name='Local reflection probe';
    if(this.context.staggered)this.stagedCube=this.cube.clone();
    this.scratch=new WebGLRenderTarget(size,size,{type,format:RGBAFormat,generateMipmaps:false,
      minFilter:LinearFilter,magFilter:LinearFilter,depthBuffer:true});
    this.cameras=new CubeCamera(near,this.budget.probe.far,this.cube);
    this.cameras.coordinateSystem=renderer.coordinateSystem;
    this.cameras.updateCoordinateSystem();
    if(!this.copy){
      const geometry=new BufferGeometry();
      geometry.setAttribute('position',new BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
      const material=new ShaderMaterial({name:'Local probe face copy',uniforms:{face:{value:null}},
        vertexShader:copyVertex,fragmentShader:copyFragment,depthTest:false,depthWrite:false,toneMapped:false});
      const mesh=new Mesh(geometry,material);
      mesh.frustumCulled=false;
      const scene=new Scene();
      scene.add(mesh);
      this.copy={scene,camera:new Camera(),material};
    }
    this.copy.material.uniforms.face.value=this.scratch.texture;
    this.next=0;this.credit=0;
  }

  /** Renders the scheduled faces. Runs from WorldPostFX just before the world pass. */
  private renderFaces(renderer:WebGLRenderer,scene:Scene){
    const count=this.pending;
    this.pending=0;
    if(count<=0||!this.cube||!this.scratch||!this.cameras||!this.copy)return;
    const shadowMap=renderer.shadowMap,updateShadows=shadowMap.needsUpdate;
    const autoUpdate=scene.matrixWorldAutoUpdate,info=renderer.info;
    const previousTarget=renderer.getRenderTarget(),previousFace=renderer.getActiveCubeFace(),previousLevel=renderer.getActiveMipmapLevel();
    this.hideFor(scene,true);
    // The world pass right after this updates the shadow maps for the main camera.
    shadowMap.needsUpdate=false;
    let draws=0,triangles=0;
    try{
      for(let i=0;i<count;i++){
        const face=probeFaceOrder[this.next];
        this.next=(this.next+1)%6;
        renderer.setRenderTarget(this.scratch);
        renderer.render(scene,this.cameras.children[face] as PerspectiveCamera);
        draws+=info.render.calls;triangles+=info.render.triangles;
        // World matrices are current after the first face.
        scene.matrixWorldAutoUpdate=false;
        renderer.setRenderTarget(this.stagedCube??this.cube,face);
        renderer.render(this.copy.scene,this.copy.camera);
        this.counters.facesRendered++;
      }
    }finally{
      scene.matrixWorldAutoUpdate=autoUpdate;
      shadowMap.needsUpdate=updateShadows;
      this.hideFor(scene,false);
      renderer.setRenderTarget(previousTarget,previousFace,previousLevel);
    }
    this.counters.faceDraws=Math.round(draws/count);
    this.counters.faceTriangles=Math.round(triangles/count);
    if(this.stagedCube){
      this.credit-=count;
      this.remainingFaces-=count;
      if(this.remainingFaces===0){
        const old=this.cube;
        this.cube=this.stagedCube;
        this.stagedCube=old;
        this.ready=true;
        this.completedAt=performance.now();
        this.publishCenter(this.captureCenter);
        setLocalProbe(this.cube.texture);
      }
      return;
    }
    if(this.full){this.full=false;this.credit=0}
    else this.credit-=count;
    if(!this.ready){
      this.ready=true;
      localProbeUniforms.localProbeCenter.value.w=1;
      // Materials already carry the probe term (WorldPostFX arms and adopts them); this only hands over the cube.
      setLocalProbe(this.cube.texture);
    }
  }

  private hideFor(scene:Scene,hidden:boolean){
    this.context.hideActors(hidden);
    if(hidden){
      // Planar reflectors re-render the scene from whatever camera draws them.
      scene.traverseVisible(object=>{
        if((object as {isReflector?:boolean}).isReflector){object.visible=false;this.hidden.push(object)}
      });
    }else{
      for(const object of this.hidden)object.visible=true;
      this.hidden.length=0;
    }
  }

  setBudget(budget:RealismBudget){
    const before=this.budget.probe;
    this.budget=budget;
    const {size,far}=budget.probe;
    if(size<=0){this.releaseTargets();return}
    if(this.cube&&this.cube.width!==size){this.releaseTargets();return}
    if(this.cameras&&far!==before.far){
      for(const camera of this.cameras.children as PerspectiveCamera[]){camera.far=far;camera.updateProjectionMatrix()}
      this.full=true;
    }
  }

  /** ?verify: the cube render target (null until it exists), for capture diagnostics. */
  get target():WebGLCubeRenderTarget|null{return this.cube}

  stats():LocalProbeDetail{
    const {size,facesPerFrame,far}=this.budget.probe;
    const c=this.center;
    return {size,facesPerFrame,far,ready:this.ready,materials:localProbeMaterials(),center:[c.x,c.y,c.z],...this.counters};
  }

  private releaseTargets(){
    if(this.cube)setLocalProbe(null);
    this.cube?.dispose();this.stagedCube?.dispose();this.scratch?.dispose();
    this.cube=null;this.scratch=null;this.cameras=null;
    this.stagedCube=null;this.remainingFaces=0;
    this.ready=false;this.placed=false;this.full=false;this.pending=0;
  }

  dispose(){
    beforeWorld.delete(this.capture);
    this.releaseTargets();
    if(this.copy){
      this.copy.material.dispose();
      (this.copy.scene.children[0] as Mesh).geometry.dispose();
      this.copy=null;
    }
  }
}

export function createLocalProbe(context:LocalProbeContext):LocalProbeHook{
  return new LocalProbe(context);
}
