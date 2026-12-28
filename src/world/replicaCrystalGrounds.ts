import {detailFunctions} from './surfaceDetail';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping,
  RGBAFormat, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isReplicaWaterSurface } from './replicaWaterOptics';
import { makeReplicaGroundDetail } from './replicaGroundMaterials';

const up = new Vector3(0,1,0);
const riverBasins = new Set(['Water tone 4','Water tone 5','Water tone 6']);
const plantingBeds = [
  {a:[1037.2,-2163.1],b:[1038.6,-2147.6],width:1.28},
  {a:[1039.3,-2144.1],b:[1045.2,-2139.4],width:1.43},
  {a:[1040.9,-2231.1],b:[1052.8,-2223.3],width:1.06},
] as const;
const bedMasks = plantingBeds.map(({a,b,width}) =>
  `museumBed(swardPoint, vec2(${a[0]},${a[1]}), vec2(${b[0]},${b[1]}), ${width})`).join(' + ');

function sampleNoise(x: number, y: number) {
  let n = Math.imul(x, 0x4e51d31b) ^ Math.imul(y, 0x6cd211ef);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function meadowBaseMap() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const tones = [131,149,91];
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const at = (y * size + x) * 4;
    const fibre = sampleNoise(x + Math.floor(y / 5), Math.floor(y / 3)) - .5;
    const grain = sampleNoise(x, y) - .5;
    const patch = sampleNoise(x >> 3, y >> 3) - .5;
    const shading = grain*32 + fibre*38 + patch*14;
    data[at] = tones[0] + shading;
    data[at+1] = tones[1] + shading;
    data[at+2] = tones[2] + shading * .8;
    data[at+3] = 255;
  }
  const map = new DataTexture(data,size,size,RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

const projectedPoint = 'varying vec2 swardPoint;';
const projectedVertex = '#include <begin_vertex>\n swardPoint = (modelMatrix * vec4(position, 1.)).xz;';
const surfaceNoise = `
  float museumHash(vec2 cell) {
    vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float museumVariation(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(museumHash(i),museumHash(i+vec2(1.,0.)),f.x),
      mix(museumHash(i+vec2(0.,1.)),museumHash(i+1.),f.x),f.y);
  }
  float museumBed(vec2 p,vec2 a,vec2 b,float width) {
    vec2 d=b-a;
    float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);
    vec2 center=a+t*d+vec2(-d.y,d.x)*inversesqrt(dot(d,d))*(.31*sin(t*3.14159));
    float sd=length(p-center)-width;
    return 1.-smoothstep(-.24,.32,sd);
  }
`;

function meadowMaterial(detail: {value:number}, bladeMap: {value:DataTexture|null}) {
  const material = new MeshStandardMaterial({
    name:'Museum garden fescue', map:meadowBaseMap(), roughness:.91, emissive:0x5a5038, emissiveIntensity:.16,
  });
  material.customProgramCacheKey = () => detail.value>.5?'replica-museum-mapped-meadow-relief':'replica-museum-mapped-meadow';
  material.addEventListener('dispose',()=>bladeMap.value?.dispose());
  material.onBeforeCompile = shader => {
    const rich=detail.value>.5&&bladeMap.value!==null;
    shader.uniforms.museumGardenDetail = detail;
    if(rich)shader.uniforms.museumBladeMap=bladeMap;
    shader.vertexShader = projectedPoint + '\n' + shader.vertexShader.replace('#include <begin_vertex>',projectedVertex);
    shader.fragmentShader = projectedPoint + '\nuniform float museumGardenDetail;\n' + (rich?'uniform sampler2D museumBladeMap;\n':'') + surfaceNoise + shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 lawn=mat2(.954,.30,-.30,.954)*swardPoint;
        float foot=max(length(dFdx(lawn)),length(dFdy(lawn)));
        vec3 cut=texture2D(map,lawn/2.43).rgb;
        ${rich?'vec2 meadowSlope=vec2(0.); float meadowCavity=1.;':''}
        if(museumGardenDetail > .5) {
          ${rich?`vec2 bladePoint=mat2(.635,-.772,.772,.635)*lawn/1.38;
          vec4 packedBlades=texture2D(museumBladeMap,bladePoint);
          vec3 tuft=mix(vec3(.115,.189,.060),vec3(.326,.399,.137),smoothstep(.22,.79,packedBlades.r));`:
          'vec3 tuft=texture2D(map,mat2(.635,-.772,.772,.635)*lawn/1.38).rgb;'}
          float drainage=museumVariation(swardPoint*.16);
          float coarse=museumVariation(swardPoint*.058);
          float tussock=museumVariation(swardPoint*.51);
          float broad=museumVariation(swardPoint*.021+vec2(7.3,2.1));
          float mixGrain=1.-smoothstep(.035,.31,foot);
          // Warm sun-baked swales, cool shaded hollows and clover or thin patches stay readable from 120 m.
          float dry=smoothstep(.34,.72,.46*coarse+.26*drainage+.14*tussock+.14*broad);
          float shade=smoothstep(.56,.8,1.-.55*broad-.45*coarse);
          vec3 turf=mix(vec3(.150,.270,.085),vec3(.400,.420,.125),dry);
          turf=mix(turf,vec3(.095,.190,.075),shade*.7);
          float clover=smoothstep(.66,.82,museumVariation(swardPoint*.33+vec2(3.1,9.7)));
          turf=mix(turf,vec3(.225,.355,.105),clover*.55);
          float thin=smoothstep(.78,.9,museumVariation(swardPoint*.12+vec2(11.,4.)));
          turf=mix(turf,vec3(.360,.300,.150),thin*.5);
          turf *= .84+.30*drainage+.26*tussock;
          // Mown bands run in two directions, fading between large lawn panels.
          vec2 bandA=mat2(.94,.34,-.34,.94)*swardPoint, bandB=mat2(.34,-.94,.94,.34)*swardPoint;
          float panel=smoothstep(.42,.58,broad);
          float bandPhase=mix(bandA.x,bandB.x,panel)/3.1;
          float mown=abs(fract(bandPhase)-.5)*2.;
          float bandSoft=max(fwidth(bandPhase)*3.,.04);
          turf *= 1.+.2*(smoothstep(.5-bandSoft,.5+bandSoft,mown)-.5);
          // Rank grass beside the museum ponds, darker and rougher than the mown lawn.
          turf *= mix(vec3(1.),vec3(.78,.9,.72),smoothstep(.62,.84,museumVariation(swardPoint*.085+vec2(5.,1.))));
          turf *= mix(vec3(1.),(cut*.52+tuft*.48)/vec3(.227,.301,.106),mixGrain*.62);
          float bed=clamp(${bedMasks},0.,1.);
          float chatter=(museumVariation(swardPoint*3.4)-.5)*min(bed,1.-bed);
          bed=smoothstep(.012,.83,bed+chatter);
          vec3 mulch=mix(vec3(.055,.032,.017),vec3(.169,.097,.056),clamp(tuft.r*1.8+tussock*.24,0.,1.));
          float shadeFromPlanting=1.-.12*bed*smoothstep(.27,.64,museumVariation(swardPoint*1.7));
          ${rich?`float reliefWeight=(1.-smoothstep(.026,.18,foot))*(1.-.87*bed);
          meadowSlope=(packedBlades.gb-.5)*1.68*reliefWeight;
          meadowCavity=mix(1.,packedBlades.a,reliefWeight*.72);
          float paleBladeTip=smoothstep(.53,.85,packedBlades.r);
          turf*=1.+reliefWeight*(.25*paleBladeTip-.24*(1.-packedBlades.a));`:''}
          diffuseColor.rgb*=mix(turf,mulch*shadeFromPlanting,bed);
        } else {
          diffuseColor.rgb*=mix(cut,vec3(.227,.301,.106),smoothstep(.024,.15,foot));
        }`);
    if(rich)shader.fragmentShader=shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 worldSlope=mat2(.837,.546,-.546,.837)*meadowSlope;
        vec3 swardNormal=mat3(viewMatrix)*vec3(-worldSlope.x,0.,-worldSlope.y);
        normal=normalize(normal+swardNormal-dot(normal,swardNormal)*normal);`)
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=meadowCavity;');
  };
  return material;
}

function pathMaterial() {
  const material = new MeshStandardMaterial({
    name:'Museum honed limestone paving', map:makeReplicaGroundDetail('concrete'), roughness:.88, emissive:0x534a3e, emissiveIntensity:.12,
  });
  material.customProgramCacheKey = () => 'replica-museum-path-honed-limestone';
  material.onBeforeCompile = shader => {
    shader.vertexShader = projectedPoint + '\n' + shader.vertexShader.replace('#include <begin_vertex>',projectedVertex);
    shader.fragmentShader = projectedPoint + '\n' + surfaceNoise + shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 local=mat2(.984,.179,-.179,.984)*swardPoint;
        vec4 limestone=texture2D(map,local/1.63);
        float weather=museumVariation(local*.39);
        float course=local.y/.51;
        float row=floor(course);
        float stagger=museumHash(vec2(row, 7.))*.54;
        float along=local.x+stagger;
        float setIndex=floor(along/2.65);
        float breakA=.61+.22*museumHash(vec2(setIndex,row+9.));
        float breakB=1.43+.31*museumHash(vec2(setIndex,row-14.));
        float unit=mod(along,2.65);
        float stone=unit<breakA ? unit/breakA : unit<breakB ?
          1.+(unit-breakA)/(breakB-breakA) : 2.+(unit-breakB)/(2.65-breakB);
        vec2 slab=vec2(stone,course);
        // Integrate the mortar and the honed shoulder separately so the
        // irregular joints stay narrow and the individual stones retain relief.
        vec2 inner=fract(slab);
        vec2 stoneSize=vec2(unit<breakA ? breakA : unit<breakB ? breakB-breakA : 2.65-breakB,.51);
        vec2 fringe=min(inner,1.-inner)*stoneSize;
        vec2 width=fwidth(local);
        float foot=max(width.x,width.y);
        float closeFace=1.-smoothstep(.035,.15,foot);
        float visibleJoint=1.-smoothstep(.046,.27,foot);
        float chip=museumVariation(local*19.5);
        vec2 mortar=vec2(.007,.009)+vec2(.010,.012)*smoothstep(.59,.89,chip);
        vec2 block=smoothstep(mortar,mortar+min(width*.78,.064)+.009,fringe);
        float edge=min(block.x,block.y);
        vec2 shoulder=smoothstep(mortar+.008,mortar+.028+min(width,.04),fringe);
        float dress=edge-min(shoulder.x,shoulder.y);
        float shade=museumHash(vec2(setIndex*3.+floor(stone),row));
        vec3 face=mix(vec3(.266,.267,.245),vec3(.486,.451,.384),.74*shade+.26*weather);
        float damp=smoothstep(.54,.89,museumVariation(local*.14+vec2(3.,-8.)));
        float coastSpeckle=museumVariation(mat2(.97,.24,-.24,.97)*local*vec2(19.,28.));
        face*=mix(1.,.76+.32*limestone.r+.19*coastSpeckle,closeFace)*(1.-damp*.16);
        diffuseColor.rgb*=mix(face*vec3(.55,.59,.62),face,1.-(1.-edge)*visibleJoint)+face*dress*.23*closeFace;
        vec2 edging=(block-shoulder)*sign(.5-inner);
        vec2 limestoneSlope=((limestone.gb-.5)*1.18+edging*.13)*closeFace;
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 rockSlope=mat2(.984,-.179,.179,.984)*limestoneSlope;
        vec3 stoneNormal=mat3(viewMatrix)*vec3(-rockSlope.x,0.,-rockSlope.y);
        normal=normalize(normal+stoneNormal-dot(stoneNormal,normal)*normal);
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+(.54-limestone.r)*.18*closeFace-damp*.13,.64,.96);`);
  };
  return material;
}

type Face = [Vector3,Vector3,Vector3];

function surfaceFaces(mesh: Mesh) {
  const {geometry} = mesh;
  const position = geometry.getAttribute('position'), index = geometry.index;
  const points = Array.from({length:position.count},(_,i) =>
    new Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
  const faces: Face[] = [];
  for (let i=0, count=index?.count ?? points.length; i+2<count; i+=3) {
    faces.push([points[index?.getX(i) ?? i],points[index?.getX(i+1) ?? i+1],points[index?.getX(i+2) ?? i+2]]);
  }
  return faces;
}

function terrainHeight(faces: Face[], x: number,z: number) {
  let result: number|undefined;
  for (const [a,b,c] of faces) {
    const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z;
    const area=bx*cz-bz*cx;
    if (Math.abs(area)<.00001) continue;
    const u=((x-a.x)*cz-(z-a.z)*cx)/area, v=(bx*(z-a.z)-bz*(x-a.x))/area;
    if (u<0 || v<0 || u+v>1) continue;
    const height=a.y+(b.y-a.y)*u+(c.y-a.y)*v;
    result=result===undefined ? height : Math.max(height,result);
  }
  return result;
}

function gardenPath(source: Mesh) {
  const first = new Vector3(), second = new Vector3(), normal = new Vector3();
  return surfaceFaces(source).filter(([a,b,c]) => {
    const x=(a.x+b.x+c.x)/3, y=(a.y+b.y+c.y)/3, z=(a.z+b.z+c.z)/3;
    if (x<1025 || x>1096 || z< -2241 || z> -2118 || y>9.6 || y<3.15) return false;
    return normal.crossVectors(first.subVectors(b,a),second.subVectors(c,a)).normalize().y>.81;
  });
}

function refacePaths(faces: Face[]) {
  if (!faces.length) return;
  const points: number[] = [];
  for (const face of faces) for (const point of face) points.push(point.x,point.y+.027,point.z);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(points),3));
  // The map shader projects in world space. The uv attribute keeps the standard map define active.
  geometry.setAttribute('uv',new BufferAttribute(new Float32Array(faces.length*6),2));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry,pathMaterial());
  mesh.name = 'Limestone finish on mapped Crystal Bridges paths';
  mesh.receiveShadow = true;
  return mesh;
}

function plantedStems(plant:'sedge'|'coneflower'|'coreopsis', distant=false) {
  const positions:number[] = [], colors:number[] = [];
  const bloom=plant!=='sedge', coreopsis=plant==='coreopsis';
  const makeTriangle = (a:Vector3,b:Vector3,c:Vector3, tint:Color, brightness:readonly [number,number,number]) => {
    for(const [j,vertex] of [a,b,c].entries()) {
      positions.push(vertex.x,vertex.y,vertex.z);
      const gain=brightness[j];
      colors.push(tint.r*gain,tint.g*gain,tint.b*gain);
    }
  };
  const origin=new Vector3(), stalk=new Color(0x758b4f), leaf=new Color(0x8dab66);
  const petalTint=new Color(coreopsis?0xf0ba40:0xe6acc6), discTint=new Color(coreopsis?0x9a6226:0x9a5530);
  const sides=bloom?(distant||coreopsis?3:5):(distant?7:11);
  for(let i=0;i<sides;i++) {
    const yaw=i*2.39996, variation=sampleNoise(i,8);
    const direction=new Vector3(Math.cos(yaw),0,Math.sin(yaw));
    const cross=new Vector3(-direction.z,0,direction.x);
    const height=.30+.39*variation, reach=(bloom?.11:.27)+(i%4)*.05;
    const width=(bloom?.013:.039)*(1-.27*variation);
    const foot=origin.clone().addScaledVector(direction,.021);
    const shoulder=direction.clone().multiplyScalar(reach*.27).setY(height*.47);
    const elbow=direction.clone().multiplyScalar(reach*.64).setY(height*.79);
    const tip=direction.clone().multiplyScalar(reach).setY(height*(bloom?1:.99));
    const a=shoulder.clone().addScaledVector(cross,width);
    const b=shoulder.clone().addScaledVector(cross,-width);
    const c=elbow.clone().addScaledVector(cross,width*.62);
    const d=elbow.clone().addScaledVector(cross,-width*.62);
    makeTriangle(foot,b,a,stalk,[.64,.93,1.15]);
    makeTriangle(a,b,c,leaf,[1.15,.87,1.21]);
    makeTriangle(b,d,c,leaf,[.87,.93,1.21]);
    makeTriangle(c,d,tip,leaf,[1.21,.93,1.30]);
    if(!bloom) continue;
    for(const side of [-1,1]) {
      const base=shoulder.clone().lerp(elbow,.22+side*.14);
      const end=base.clone().addScaledVector(cross,.105*side).addScaledVector(direction,.068).addScaledVector(up,.061);
      const ridge=base.clone().lerp(end,.43).addScaledVector(up,.029);
      const near=base.clone().lerp(end,.43).addScaledVector(direction,-.031);
      const far=base.clone().lerp(end,.43).addScaledVector(direction,.039);
      makeTriangle(base,ridge,near,leaf,[.66,1.13,.80]);
      makeTriangle(near,ridge,end,leaf,[.80,1.13,1.20]);
      makeTriangle(base,far,ridge,leaf,[.66,.93,1.13]);
      makeTriangle(ridge,far,end,leaf,[1.13,.93,1.20]);
    }
    const center=tip.clone().addScaledVector(up,coreopsis?.014:.037);
    const petals=coreopsis?8:distant?7:9, turn=Math.PI*2/petals;
    for(let petal=0;petal<petals;petal++) {
      const angle=yaw+petal*turn;
      const along=new Vector3(Math.cos(angle),0,Math.sin(angle));
      const side=new Vector3(-along.z,0,along.x);
      const radius=(coreopsis?.062:.077)+(petal%3)*.011;
      const root=tip.clone().addScaledVector(along,.023);
      const outer=tip.clone().addScaledVector(along,radius).addScaledVector(up,coreopsis?.008:-.034);
      const left=tip.clone().addScaledVector(along,.066).addScaledVector(side,.021).addScaledVector(up,coreopsis?.004:-.017);
      const right=tip.clone().addScaledVector(along,.062).addScaledVector(side,-.019).addScaledVector(up,coreopsis?.005:-.015);
      makeTriangle(root,left,outer,petalTint,[.63,.99,1.23]);
      makeTriangle(root,outer,right,petalTint,[.63,1.23,.85]);
      const next=tip.clone().addScaledVector(new Vector3(Math.cos(angle+turn),0,Math.sin(angle+turn)),.023);
      makeTriangle(root,next,center,discTint,[.81,1,1.37]);
    }
  }
  return coloredGroundGeometry(positions,colors);
}

function coloredGroundGeometry(positions:number[],colors:number[]) {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(positions),3));
  geometry.setAttribute('color',new BufferAttribute(Float32Array.from(colors),3));
  geometry.computeVertexNormals();
  return geometry;
}

function limestoneGeometry(seed:number) {
  const positions:number[] = [], colors:number[] = [];
  const indices:number[] = [], tint=new Color();
  const perimeter=8;
  const layers=[[-.40,.72,.64],[-.14,1,.78],[.11,1.01,.61],[.24,.92,.91],[.59,.61,1.04]] as const;
  const points=Array.from({length:perimeter},(_,i)=>{
    const theta=(i+(sampleNoise(i,seed)-.5)*.30)*Math.PI*2/perimeter;
    return {x:Math.cos(theta),z:Math.sin(theta),chip:.84+.28*sampleNoise(i,seed+23)};
  });
  for(const [tier,[height,radius,tone]] of layers.entries()) {
    for(const [i,p] of points.entries()) {
      const chipped=p.chip*(.92+.14*sampleNoise(i,tier+seed));
      const localY=height+.105*p.x-.067*p.z+.075*(sampleNoise(i,seed+29)-.5);
      positions.push(p.x*radius*chipped+height*.19,localY,p.z*radius*chipped-height*.1);
      const shade=tone*(.90+.19*sampleNoise(tier*perimeter+i,seed+7));
      tint.setRGB(shade,shade*.965,shade*.91).toArray(colors,colors.length);
      if(tier) {
        const a=(tier-1)*perimeter+i,b=(tier-1)*perimeter+(i+1)%perimeter,c=a+perimeter,d=b+perimeter;
        indices.push(a,c,b,b,c,d);
      }
    }
  }
  const top=positions.length/3, edge=top-perimeter;
  positions.push(.12,layers.at(-1)![0]+.031,-.07);
  colors.push(1.09,1.05,.99);
  for(let i=0;i<perimeter;i++) indices.push(top,edge+(i+1)%perimeter,edge+i);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(positions),3));
  geometry.setAttribute('color',new BufferAttribute(Float32Array.from(colors),3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function limestoneMaterial() {
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.93});
  material.customProgramCacheKey=()=> 'replica-museum-bedded-limestone';
  const coords='varying vec3 stoneLocal; varying vec3 stoneSite;';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>\n${coords}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        stoneLocal=position;
        vec4 stoneInstance=vec4(position,1.);
        #ifdef USE_INSTANCING
          stoneInstance=instanceMatrix*stoneInstance;
        #endif
        stoneSite=(modelMatrix*stoneInstance).xyz;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      ${coords}
      ${detailFunctions}
      float limestoneHash(vec2 cell) {
        vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float limestoneGrain(vec2 p) {
        vec2 id=floor(p), w=smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(limestoneHash(id),limestoneHash(id+vec2(1.,0.)),w.x),
          mix(limestoneHash(id+vec2(0.,1.)),limestoneHash(id+vec2(1.,1.)),w.x),w.y);
      }`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        normal=detailBump(normal,-vViewPosition,(limestoneGrain(rockSurface*11.)*.02+grit*.005-.024*weatheredSeam)
          *(1.-smoothstep(.03,.11,surfaceFoot)));`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        // Tops bleach and polish under frost and runoff; lichen stays dull.
        float frosted=smoothstep(.6,.92,dot(normalize(vNormal),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)))
          *smoothstep(.45,.75,sediment);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.54,.55),frosted*.3);
        roughnessFactor=clamp(.9+.08*lichen-.2*frosted+.1*(grit-.5),.6,1.);`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 rockSurface=vec2(stoneSite.x+stoneSite.y*.37,stoneSite.z-stoneSite.y*.23);
        float surfaceFoot=max(length(dFdx(rockSurface)),length(dFdy(rockSurface)));
        float sediment=limestoneGrain(rockSurface*5.7);
        float grit=mix(limestoneGrain(rockSurface*43.),.5,smoothstep(.026,.10,surfaceFoot));
        float surfaceBend=limestoneGrain(stoneLocal.xz*2.4)*.28;
        float bedding=(stoneLocal.y+surfaceBend)*4.7;
        float seam=abs(fract(bedding-.14)-.5);
        float seamRead=1.-smoothstep(.024,.13,surfaceFoot);
        float weatheredSeam=(1.-smoothstep(.009,.039,seam))*seamRead;
        float lichen=smoothstep(.69,.84,sediment)*(1.-smoothstep(.10,.26,surfaceFoot));
        diffuseColor.rgb*=.72+.26*sediment+.19*grit-.22*weatheredSeam;
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.78,.91,.67),lichen*.59);
      `);
  };
  return material;
}

function fernGeometry() {
  const vertices:number[]=[], colors:number[]=[];
  const olive=new Color(0x88a757), dark=new Color(0x547639), tint=new Color();
  for(let frond=0;frond<7;frond++) {
    const yaw=frond*2.39996;
    const forward=new Vector3(Math.cos(yaw),0,Math.sin(yaw));
    const across=new Vector3(-forward.z,0,forward.x);
    const length=.38+sampleNoise(frond,251)*.29;
    const height=.22+sampleNoise(frond,317)*.23;
    const at=(t:number)=>forward.clone().multiplyScalar(length*t).setY(height*Math.sin(t*1.86));
    const push=(a:Vector3,b:Vector3,c:Vector3,variation:number)=>{
      tint.copy(dark).lerp(olive,variation);
      for(const [index,p] of [a,b,c].entries()) {
        vertices.push(p.x,p.y,p.z);
        const tone=index===2?.82:1;
        colors.push(tint.r*tone,tint.g*tone,tint.b*tone);
      }
    };
    for(let pair=0;pair<6;pair++) {
      const t=.22+.122*pair, base=at(t), next=at(t+.11);
      const left=base.clone().addScaledVector(across,.009), right=base.clone().addScaledVector(across,-.009);
      push(left,right,next,.91);
      for(const hand of [-1,1]) {
        const scale=(1-t)*.15;
        const tip=base.clone().addScaledVector(across,scale*hand).addScaledVector(forward,.064).addScaledVector(up,.006);
        const ridge=base.clone().lerp(tip,.45).addScaledVector(up,.016);
        const front=ridge.clone().addScaledVector(forward,.023).addScaledVector(up,-.018);
        const back=ridge.clone().addScaledVector(forward,-.017).addScaledVector(up,-.015);
        const shade=.42+.45*sampleNoise(frond*6+pair,207+hand);
        push(base,ridge,front,shade);
        push(front,ridge,tip,shade+.06);
        push(base,back,ridge,shade-.13);
        push(ridge,back,tip,shade-.09);
      }
    }
  }
  return coloredGroundGeometry(vertices,colors);
}

function gardenPlantings(faces: Face[], paths: Face[]) {
  if (!faces.length) return;
  const material = new MeshStandardMaterial({color:0xffffff,vertexColors:true,side:DoubleSide,roughness:.94});
  const grasses = new InstancedMesh(plantedStems('sedge'),material,175);
  grasses.name = 'Native tufted lawn edge groundcover';
  const flowers = new InstancedMesh(plantedStems('coneflower'),material,35);
  flowers.name = 'Purple coneflower in mapped lawn planting beds';
  const ferns = new InstancedMesh(fernGeometry(),material,45);
  ferns.name = 'Christmas fern along the museum planting beds';
  const coreopsis = new InstancedMesh(plantedStems('coreopsis'),material,17);
  coreopsis.name = 'Gold coreopsis in mapped lawn planting beds';
  const pos = new Vector3(), size = new Vector3(), rotation = new Quaternion(), matrix = new Matrix4(), tint=new Color();
  const plantBatches=[grasses,flowers,ferns,coreopsis];
  const counts = [0,0,0,0];
  for (const [bedIndex,{a:[ax,az],b:[bx,bz],width}] of plantingBeds.entries()) {
    const length=Math.hypot(bx-ax,bz-az);
    const nx=(az-bz)/length,nz=(bx-ax)/length;
    for (let i=0, steps=Math.ceil(length/.16);i<steps;i++) {
      const seed=sampleNoise(i,bedIndex+73), across=sampleNoise(i,bedIndex+933), spread=(across-.5)*width*1.76;
      const t=(i+.5)/steps, bend=spread+.31*Math.sin(t*Math.PI);
      const x=ax+(bx-ax)*t+nx*bend,z=az+(bz-az)*t+nz*bend;
      const y=terrainHeight(faces,x,z), walkway=terrainHeight(paths,x,z);
      if (y===undefined || (walkway!==undefined && walkway>=y-.02)) continue;
      const slot=seed>.77 ? (across>.63?3:1) : seed>.54 ? 2 : 0, plants=plantBatches[slot];
      if (counts[slot]>=plants.count) continue;
      const variation=.66+seed*.62;
      pos.set(x,y-.025,z);
      rotation.setFromAxisAngle(up,seed*Math.PI*2);
      size.set(variation*1.2,slot===3?.68+seed*.6:.83+seed*.73,variation);
      plants.setMatrixAt(counts[slot],matrix.compose(pos,rotation,size));
      plants.setColorAt(counts[slot]++,tint.setHex(slot===1 ? 0xffeeef : slot===2 ? 0xb5c792 : slot===3 ? 0xffefb9 : seed < .43 ? 0xc0c696 : 0xa0b779));
    }
  }
  const group = new Group();
  for (const [i,plant] of plantBatches.entries()) {
    plant.count=counts[i];
    plant.receiveShadow=true;
    if(plant.count) plant.computeBoundingSphere();
    group.add(plant);
  }
  return group;
}

/** Boundary edges of the surveyed path triangles, used to give walks a visible curb line. */
export function pathEdgeStrips(paths: Face[], width=.17) {
  const positions:number[]=[], colors:number[]=[];
  const dir=new Vector3(), tint=new Color();
  for(const {a,b,inner} of shoreEdges(paths)) {
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<.3) continue;
    dir.set(b.x-a.x,0,b.z-a.z).divideScalar(length);
    let nx=-dir.z,nz=dir.x;
    if((inner.x-a.x)*nx+(inner.z-a.z)*nz>0){nx=-nx;nz=-nz;}
    const shade=.8+.35*sampleNoise(Math.floor(a.x*1.3),Math.floor(a.z*1.3));
    tint.setHex(0xcfc7b2).multiplyScalar(shade);
    const y=.035;
    const q=[[a.x,a.y,a.z],[b.x,b.y,b.z],[b.x+nx*width,b.y,b.z+nz*width],[a.x+nx*width,a.y,a.z+nz*width]];
    for(const i of [0,1,2,0,2,3]){
      positions.push(q[i][0],q[i][1]+y,q[i][2]);
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  return {positions,colors};
}

function benchGeometry() {
  const part=(w:number,h:number,d:number,x:number,y:number,z:number,rgb:number[])=>{
    const indexed=new BoxGeometry(w,h,d),g=indexed.toNonIndexed();
    indexed.dispose();
    g.translate(x,y,z);
    g.setAttribute('color',new BufferAttribute(Float32Array.from({length:g.getAttribute('position').count*3},(_,i)=>rgb[i%3]),3));
    return g;
  };
  const steel=[.095,.103,.107];
  const components:BufferGeometry[]=[];
  for(let board=0;board<5;board++) {
    const gain=.89+sampleNoise(board,14)*.22;
    components.push(part(1.90,.061,.087,0,.465,.093*(board-2),[.37*gain,.20*gain,.102*gain]));
  }
  for(let board=0;board<4;board++) {
    const gain=.90+sampleNoise(board,21)*.21;
    components.push(part(1.90,.071,.047,0,.625+.082*board,-.208-(.011*board),[.39*gain,.223*gain,.122*gain]));
  }
  for(const side of [-1,1]) {
    const x=side*.77;
    components.push(part(.08,.048,.5,x,.044,-.021,steel),part(.06,.367,.07,x,.252,.146,steel),
      part(.057,.875,.072,x,.475,-.213,steel),part(.066,.056,.51,x,.416,-.015,steel),
      part(.06,.055,.38,x,.643,-.032,steel),part(.05,.19,.045,x,.55,.14,steel));
  }
  const geometry=mergeGeometries(components)!;
  components.forEach(component=>component.dispose());
  return geometry;
}

function pickLawnSpots(lawn: Face[], paths: Face[], count: number, seedBase: number, bounds=[1025,1096,-2241,-2118]) {
  const spots:{x:number;z:number;seed:number}[]=[];
  for(let i=0;i<count*14 && spots.length<count;i++) {
    const u=sampleNoise(i,seedBase), v=sampleNoise(i+9157,seedBase+5);
    const x=bounds[0]+u*(bounds[1]-bounds[0]), z=bounds[2]+v*(bounds[3]-bounds[2]);
    const y=terrainHeight(lawn,x,z);
    if(y===undefined || y>9.6 || y<3.15) continue;
    const walk=terrainHeight(paths,x,z);
    if(walk!==undefined && walk>=y-.05) continue;
    // Keep spots clear of nearby path centre-lines.
    if([[.9,0],[-.9,0],[0,.9],[0,-.9]].some(([ox,oz])=>terrainHeight(paths,x+ox,z+oz)!==undefined)) continue;
    spots.push({x,z,seed:sampleNoise(i,seedBase+11)});
  }
  return spots;
}

function lawnFurniture(lawn: Face[], paths: Face[]) {
  const group=new Group();
  const matrix=new Matrix4(),pos=new Vector3(),size=new Vector3(),rotation=new Quaternion(),tint=new Color();
  const boulderSpots=pickLawnSpots(lawn,paths,70,401);
  const boulders=new InstancedMesh(limestoneGeometry(105),limestoneMaterial(),boulderSpots.length*2);
  boulders.name='Limestone boulders scattered on the museum lawn';
  let n=0;
  for(const {x,z,seed} of boulderSpots) {
    const r=.45+seed*.7;
    for(let j=0;j<(seed>.45?2:1);j++) {
      const rr=j?r*.55:r, ox=j?r*.95:0;
      const zOffset=j?r*.3:0;
      const footing=terrainHeight(lawn,x+ox,z+zOffset);
      if(footing===undefined || terrainHeight(paths,x+ox,z+zOffset)!==undefined) continue;
      pos.set(x+ox,footing+rr*.17,z+zOffset);
      rotation.setFromAxisAngle(up,seed*7+j);
      size.set(rr*1.36,rr*.94,rr);
      boulders.setMatrixAt(n,matrix.compose(pos,rotation,size));
      boulders.setColorAt(n++,tint.setHex(seed>.5?0xbdb199:0x8d8272).multiplyScalar(.9+seed*.2));
    }
  }
  boulders.count=n;
  // Grass and flower clumps clustered around a handful of centres, enlarged to read from a distance.
  const centres=pickLawnSpots(lawn,paths,16,977);
  const clumpGrass=new InstancedMesh(plantedStems('sedge',true),new MeshStandardMaterial({color:0xffffff,vertexColors:true,side:DoubleSide,roughness:.94}),centres.length*12);
  clumpGrass.name='Ornamental grass clumps on the museum lawn';
  const clumpBloom=new InstancedMesh(plantedStems('coneflower',true),clumpGrass.material,centres.length*5);
  clumpBloom.name='Perennial colour clumps on the museum lawn';
  let g=0,b=0;
  for(const {x,z,seed} of centres) for(let i=0;i<14;i++) {
    const k=sampleNoise(i,Math.floor(seed*1e4)), a=k*Math.PI*2, d=Math.sqrt(sampleNoise(i+40,Math.floor(seed*1e4)))*1.6;
    const px=x+Math.cos(a)*d, pz=z+Math.sin(a)*d;
    const py=terrainHeight(lawn,px,pz);
    if(py===undefined || terrainHeight(paths,px,pz)!==undefined) continue;
    const bloom=i%3===0, mesh=bloom?clumpBloom:clumpGrass;
    const slot=bloom?b:g;
    if(slot>=mesh.count) continue;
    pos.set(px,py-.02,pz);
    rotation.setFromAxisAngle(up,k*9);
    const s=1.10+k*.88;
    size.set(s,s*(1.1+k*.5),s);
    mesh.setMatrixAt(slot,matrix.compose(pos,rotation,size));
    mesh.setColorAt(slot,tint.setHex(bloom ? [0xffeed9,0xf6cfa8,0xf2cfec][Math.min(2,Math.floor(k*3))] : k<.4 ? 0xd0c995 : 0xb9c588));
    if(bloom) b++; else g++;
  }
  clumpGrass.count=g; clumpBloom.count=b;
  for(const mesh of [boulders,clumpGrass,clumpBloom]) {
    mesh.receiveShadow=true;
    if(mesh.count) mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

function pathFurniture(paths: Face[], lawn: Face[]) {
  const group=new Group();
  const strip=pathEdgeStrips(paths);
  if(strip.positions.length) {
    const geo=new BufferGeometry();
    geo.setAttribute('position',new BufferAttribute(Float32Array.from(strip.positions),3));
    geo.setAttribute('color',new BufferAttribute(Float32Array.from(strip.colors),3));
    geo.computeVertexNormals();
    const edge=new Mesh(geo,new MeshStandardMaterial({vertexColors:true,roughness:.9,side:DoubleSide,polygonOffset:true,polygonOffsetFactor:-.6,polygonOffsetUnits:-1}));
    edge.name='Limestone curb lines along the museum walks';
    edge.receiveShadow=true;
    group.add(edge);
  }
  // A few timber benches facing the long straight path edges.
  const benches=new InstancedMesh(benchGeometry(),new MeshStandardMaterial({vertexColors:true,roughness:.8}),8);
  benches.name='Park benches beside the museum walks';
  const matrix=new Matrix4(),pos=new Vector3(),rotation=new Quaternion(),size=new Vector3(1,1,1);
  let n=0;
  const used:Vector3[]=[];
  for(const {a,b,inner} of shoreEdges(paths)) {
    if(n>=benches.count) break;
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<3.5) continue;
    const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2;
    if(sampleNoise(Math.floor(mx),Math.floor(mz))>.12) continue;
    if(used.some(p=>Math.hypot(p.x-mx,p.z-mz)<14)) continue;
    let nx=-(b.z-a.z)/length,nz=(b.x-a.x)/length;
    if((inner.x-a.x)*nx+(inner.z-a.z)*nz>0){nx=-nx;nz=-nz;}
    const px=mx+nx*.7,pz=mz+nz*.7,py=terrainHeight(lawn,px,pz);
    if(py===undefined || terrainHeight(paths,px,pz)!==undefined) continue;
    pos.set(px,py,pz);
    rotation.setFromAxisAngle(up,Math.atan2(-nx,-nz));
    benches.setMatrixAt(n++,matrix.compose(pos,rotation,size));
    used.push(pos.clone());
  }
  benches.count=n;
  benches.castShadow=benches.receiveShadow=true;
  if(n) {benches.computeBoundingSphere(); group.add(benches);}
  return group;
}

function shoreEdges(faces: Face[]) {
  const edges = new Map<string,{a:Vector3;b:Vector3;inner:Vector3;count:number}>();
  const key = (p:Vector3) => Math.round(p.x*40)+':'+Math.round(p.z*40);
  for(const face of faces) for(let i=0;i<3;i++) {
    const a=face[i], b=face[(i+1)%3], ka=key(a),kb=key(b);
    const id=ka<kb ? ka+' '+kb : kb+' '+ka;
    const found=edges.get(id);
    if(found) found.count++;
    else edges.set(id,{a,b,inner:face[(i+2)%3],count:1});
  }
  return [...edges.values()].filter(({count})=>count===1);
}

function shoreline(source: Mesh) {
  const stones = new InstancedMesh(limestoneGeometry(647),limestoneMaterial(),520);
  stones.name = 'Limestone and river gravel at the museum waterline';
  const reeds = new InstancedMesh(plantedStems('sedge',true), new MeshStandardMaterial({
    roughness:.94,side:DoubleSide,vertexColors:true,
  }),360);
  reeds.name = 'Short sedge pockets at the museum waterline';
  const gravelVertices:number[] = [], gravelColors:number[] = [];
  const matrix = new Matrix4(), pos=new Vector3(), size=new Vector3(), rotation=new Quaternion(), color=new Color();
  const coast=new Vector3(), inner=new Vector3(), sample=new Vector3(), dx=new Vector3();
  let stoneCount=0, reedCount=0;
  function gravelVertex(point: Vector3, tint: number, seed:number) {
    gravelVertices.push(point.x,point.y+.027,point.z);
    color.setHex(tint).multiplyScalar(.82+seed*.32).toArray(gravelColors,gravelColors.length);
  }
  for (const {a,b,inner:c} of shoreEdges(surfaceFaces(source))) {
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if (length<.68) continue;
    dx.subVectors(b,a);
    const cross=((c.x-a.x)*dx.z-(c.z-a.z)*dx.x)/length;
    if(Math.abs(cross)<.14) continue;
    const segments=Math.max(1,Math.ceil(length/.95));
    for(let i=0;i<segments;i++) {
      const t0=i/segments,t1=(i+1)/segments;
      sample.lerpVectors(a,b,(t0+t1)*.5);
      // Use only campus water near the museums, and leave crossings and narrow connectors open.
      if(sample.z< -2189 || sample.z> -1911 || sample.x<974 || sample.x>1084) continue;
      if((sample.z< -2176 && sample.x>1045 && sample.x<1071) ||
         (sample.z> -2153 && sample.z< -2117 && sample.x>1045 && sample.x<1064)) continue;
      const seed=sampleNoise(Math.floor(sample.x*1.95),Math.floor(sample.z*1.95));
      const patches=sampleNoise(Math.floor(sample.x/5),Math.floor(sample.z/6));
      if (patches<.09 || seed<.06) continue;
      const inland=Math.min(.46,(.65+patches*1.16)/Math.abs(cross));
      coast.lerpVectors(a,b,t0+.07/segments); inner.copy(coast).lerp(c,inland);
      gravelVertex(coast,0x4f4739,seed);
      gravelVertex(inner,0xc4b79a,seed*.6);
      coast.lerpVectors(a,b,t1-.07/segments); inner.copy(coast).lerp(c,inland*.75);
      gravelVertex(inner,0xb8ab8c,patches);
      gravelVertex(coast,0x4f4739,patches);
      // Two triangles share the outer start and inner end.
      for (const data of [gravelVertices,gravelColors]) {
        const base=data.length-12;
        data.push(data[base],data[base+1],data[base+2],data[base+6],data[base+7],data[base+8]);
      }
      const radius=.4+seed*(patches>.53 ? 1.05 : .55);
      const landward=Math.min(.18,.44/Math.abs(cross));
      pos.copy(sample).lerp(c,landward*(.42+seed*.58));
      pos.y+=.09;
      rotation.setFromAxisAngle(up,seed*Math.PI*2);
      size.set(radius*1.32,radius*(.70+patches*.31),radius*.90);
      if(stoneCount<stones.count) {
        stones.setMatrixAt(stoneCount,matrix.compose(pos,rotation,size));
        stones.setColorAt(stoneCount++,color.setHex(seed>.52 ? 0xb1a48c : 0x857968).multiplyScalar(.83+patches*.24));
      }
      // Riprap clusters: two smaller companions tumbled beside the main boulder.
      if(patches>.4) for(let j=0;j<2 && stoneCount<stones.count;j++) {
        const k=sampleNoise(Math.floor(sample.x*7.1)+j,Math.floor(sample.z*7.1)), r=radius*(.38+k*.3);
        const along=(j?1:-1)*(radius*.9+r)/length;
        pos.copy(sample).addScaledVector(dx,along).lerp(c,landward*(.3+k*.7));
        pos.y+=.05+r*.2;
        rotation.setFromAxisAngle(up,k*6.1);
        size.set(r*1.3,r*(.6+k*.3),r*.95);
        stones.setMatrixAt(stoneCount,matrix.compose(pos,rotation,size));
        stones.setColorAt(stoneCount++,color.setHex(k>.5 ? 0xc2b69c : 0x756a5a).multiplyScalar(.85+k*.25));
      }
      if(patches>.46 && seed>.36 && reedCount+2<=reeds.count) for(let j=0;j<2;j++) {
        pos.copy(sample).lerp(c,landward*(.24+j*.35));
        pos.y+=.10;
        rotation.setFromAxisAngle(up,j+seed*6.2);
        size.set(1.5+seed*.9,2.3+patches*1.5,1.5);
        reeds.setMatrixAt(reedCount,matrix.compose(pos,rotation,size));
        reeds.setColorAt(reedCount++,color.setHex(j===0 ? 0x6f8a4c : seed>.6 ? 0xb59a58 : 0x9ea46c));
      }
    }
  }
  let gravel: Mesh|undefined;
  if (gravelVertices.length) {
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new BufferAttribute(Float32Array.from(gravelVertices),3));
    geometry.setAttribute('color',new BufferAttribute(Float32Array.from(gravelColors),3));
    geometry.computeVertexNormals();
    gravel=new Mesh(geometry,new MeshStandardMaterial({
      vertexColors:true,roughness:1,side:DoubleSide,polygonOffset:true,polygonOffsetFactor:-.4,polygonOffsetUnits:-1,
    }));
    gravel.name='Irregular gravel shelves along the mapped museum basins';
    gravel.receiveShadow=true;
  }
  stones.count=stoneCount;
  reeds.count=reedCount;
  const group = new Group();
  for (const mesh of [stones,reeds]) {
    mesh.receiveShadow=true;
    if(mesh.count) mesh.computeBoundingSphere();
    group.add(mesh);
  }
  if(gravel) group.add(gravel);
  return group;
}

/** Retain the fitted lawn, paths and water polygons while adding readable finishes. */
export function registerReplicaCrystalGrounds(scene:Group, accents:Group) {
  const detail={value:0}, water:Mesh[]=[], lawns:Mesh[]=[], walks:Mesh[]=[];
  const bladeMap:{value:DataTexture|null}={value:null};
  const unused = new Set<MeshStandardMaterial>();
  let grass:MeshStandardMaterial|undefined;
  scene.traverse(object=>{
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const name=object.material.name;
    if(isReplicaWaterSurface(object) && riverBasins.has(name)) water.push(object);
    if(object.userData.group!=='campus') return;
    if(name==='crystal · Planted embankment') {
      unused.add(object.material);
      object.material=grass ??= meadowMaterial(detail,bladeMap);
      lawns.push(object);
    }
    if(name==='crystal · Gallery concrete'||name==='crystal · Ozark limestone') walks.push(object);
  });
  scene.traverse(object=>{if(object instanceof Mesh && object.material instanceof MeshStandardMaterial) unused.delete(object.material)});
  for(const material of unused) material.dispose();
  // Capture the surveyed path triangles before scenery batching moves or disposes their source meshes.
  const paths=walks.flatMap(gardenPath);
  let prepared=false;
  return (detailed:boolean) => {
    const level=detailed ? 1 : 0;
    if(level!==detail.value&&grass){
      if(detailed&&!bladeMap.value){
        bladeMap.value=makeReplicaGroundDetail('grass',256);
        bladeMap.value.anisotropy=4;
      }
      grass.needsUpdate=true;
    }
    detail.value=level;
    if(detailed && !prepared) {
      prepared=true;
      for(const source of water) accents.add(shoreline(source));
      const path=refacePaths(paths);
      if(path) accents.add(path);
      const lawnFaces=lawns.flatMap(surfaceFaces);
      const beds=gardenPlantings(lawnFaces,paths);
      if(beds) accents.add(beds);
      if(lawnFaces.length) {
        accents.add(lawnFurniture(lawnFaces,paths));
        if(paths.length) accents.add(pathFurniture(paths,lawnFaces));
      }
    }
    accents.visible=detailed;
  };
}
