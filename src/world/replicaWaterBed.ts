import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,ShaderMaterial} from 'three';
import type { Water, XYZ } from './BentonvilleStream';

const darkGravel=new Color(0x4e6152);
const lightSand=new Color(0x8d886b);

type BankEdge = { a: XYZ; b: XYZ; depth: number; uses: number };
function vertexKey([x,,z]:XYZ) { return `${Math.round(x*1000)},${Math.round(z*1000)}`; }
function seam(a:XYZ,b:XYZ,origin:[number,number],size:number) {
  const x=(a[0]-origin[0])/size, z=(a[2]-origin[1])/size;
  return Math.abs(x-Math.round(x))<.000002&&Math.abs(a[0]-b[0])<.003||
    Math.abs(z-Math.round(z))<.000002&&Math.abs(a[2]-b[2])<.003;
}

/** The archive records the survey surface and water depth separately. Use both
 * for the underwater view while keeping the shore's original exterior mesh. */
export function buildReplicaWaterBed(waters: readonly Water[], origin:[number,number], size:number) {
  const positions: number[] = [], colors: number[] = [], ceilingPositions: number[] = [];
  const banks=new Map<string,BankEdge>();
  const color=new Color();
  const vertex=(p:XYZ,depth:number)=> {
    const [x,y,z]=p;
    positions.push(x,y-depth,z);
    const shade=.5+.19*Math.sin(x*.093+z*.064)+.16*Math.cos(z*.227-x*.132);
    color.copy(darkGravel).lerp(lightSand,shade);
    colors.push(color.r,color.g,color.b);
  };
  for(const volume of waters){
    if(volume.interior!==undefined||volume.depth<.28)continue;
    const [a,b,c]=volume.top;
    const cross=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(Math.abs(cross)<1e-8)continue;
    for(const p of cross>0?[a,b,c]:[a,c,b]){
      vertex(p,volume.depth);
      ceilingPositions.push(p[0],p[1]-.115,p[2]);
    }
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      if(seam(p,q,origin,size))continue;
      const x=vertexKey(p),z=vertexKey(q),key=x<z?x+';'+z:z+';'+x;
      const edge=banks.get(key);
      if(edge)edge.uses++;
      else banks.set(key,{a:p,b:q,depth:volume.depth,uses:1});
    }
  }
  if(!positions.length)return;
  for(const {a,b,depth,uses} of banks.values()){
    if(uses!==1)continue;
    vertex(a,depth);vertex(b,depth);vertex(b,.026);
    vertex(a,depth);vertex(b,.026);vertex(a,.026);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const bed=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.93,side:DoubleSide}));
  bed.name='Replica underwater bed and banks';
  const skinGeometry=new BufferGeometry();
  skinGeometry.setAttribute('position',new Float32BufferAttribute(ceilingPositions,3));
  skinGeometry.computeBoundingSphere();
  const skin=new ShaderMaterial({
    side:DoubleSide,
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 surfacePoint;
      varying vec3 eye;
      void main(){
        surfacePoint=position.xz;
        vec4 p=modelViewMatrix*vec4(position,1.0);
        eye=p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 surfacePoint;
      varying vec3 eye;
      uniform float time;
      void main(){
        vec2 p=surfacePoint*.57;
        float rays=sin(p.x+time*.63+sin(p.y-time*.74));
        rays+=cos(p.y*.73+p.x*.51+time*.52);
        float rim=smoothstep(.04,.64,abs(normalize(eye).y));
        float shimmer=pow(max(0.0,(rays+2.0)*.25),3.0);
        vec3 water=mix(vec3(.037,.103,.119),vec3(.103,.235,.249),rim)+vec3(.043,.081,.084)*shimmer;
        gl_FragColor=vec4(water,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ceiling=new Mesh(skinGeometry,skin);
  ceiling.name='Replica water surface from below';
  ceiling.onBeforeRender=()=>{skin.uniforms.time.value=performance.now()*.001;};
  const root=new Group();
  root.name='Replica submerged water geometry';
  root.add(bed,ceiling);
  root.visible=false;
  return root;
}
