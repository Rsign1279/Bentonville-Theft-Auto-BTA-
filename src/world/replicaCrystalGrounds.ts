import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, IcosahedronGeometry, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping,
  RGBAFormat, SRGBColorSpace, Vector3,
} from 'three';
import { isReplicaWaterSurface } from './replicaWaterOptics';

const up = new Vector3(0,1,0);
const riverBasins = new Set(['Water tone 4','Water tone 5','Water tone 6']);
const plantingBeds = [
  {a:[1037.2,-2163.1],b:[1038.6,-2147.6],width:1.12},
  {a:[1039.3,-2144.1],b:[1045.2,-2139.4],width:1.28},
  {a:[1040.9,-2231.1],b:[1052.8,-2223.3],width:1.06},
] as const;
const bedMasks = plantingBeds.map(({a,b,width}) =>
  `museumBed(swardPoint, vec2(${a[0]},${a[1]}), vec2(${b[0]},${b[1]}), ${width})`).join(' + ');

function sampleNoise(x: number, y: number) {
  let n = Math.imul(x, 0x4e51d31b) ^ Math.imul(y, 0x6cd211ef);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function groundMap(kind:'meadow'|'stone') {
  const size = 256, data = new Uint8Array(size * size * 4);
  const tones = kind==='meadow' ? [131,149,91] : [180,167,143];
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

function meadowMaterial(detail: {value:number}) {
  const material = new MeshStandardMaterial({
    name:'Museum garden fescue', map:groundMap('meadow'), roughness:.91, emissive:0x524637, emissiveIntensity:.13,
  });
  material.customProgramCacheKey = () => 'replica-museum-mapped-meadow';
  material.onBeforeCompile = shader => {
    shader.uniforms.museumGardenDetail = detail;
    shader.vertexShader = projectedPoint + '\n' + shader.vertexShader.replace('#include <begin_vertex>',projectedVertex);
    shader.fragmentShader = projectedPoint + '\nuniform float museumGardenDetail;\n' + surfaceNoise + shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 lawn=mat2(.954,.30,-.30,.954)*swardPoint;
        float foot=max(length(dFdx(lawn)),length(dFdy(lawn)));
        vec3 cut=texture2D(map,lawn/2.43).rgb;
        if(museumGardenDetail > .5) {
          vec3 tuft=texture2D(map,mat2(.635,-.772,.772,.635)*lawn/1.38).rgb;
          float drainage=museumVariation(swardPoint*.16);
          float coarse=museumVariation(swardPoint*.058);
          float tussock=museumVariation(swardPoint*.51);
          float mixGrain=1.-smoothstep(.035,.31,foot);
          float dry=smoothstep(.37,.75,.51*coarse+.29*drainage+.20*tussock);
          vec3 turf=mix(vec3(.118,.217,.071),vec3(.290,.328,.104), dry);
          turf *= .76+.37*drainage+.31*tussock;
          turf *= mix(vec3(1.),(cut*.52+tuft*.48)/vec3(.227,.301,.106),mixGrain*.72);
          float bed=clamp(${bedMasks},0.,1.);
          vec3 mulch=mix(vec3(.112,.073,.039),vec3(.217,.143,.076),tuft.r*2.);
          diffuseColor.rgb*=mix(turf,mulch,bed);
        } else {
          diffuseColor.rgb*=mix(cut,vec3(.227,.301,.106),smoothstep(.024,.15,foot));
        }`);
  };
  return material;
}

function pathMaterial() {
  const material = new MeshStandardMaterial({
    name:'Museum honed limestone paving', map:groundMap('stone'), roughness:.88, emissive:0x534a3e, emissiveIntensity:.12,
  });
  material.customProgramCacheKey = () => 'replica-museum-path-paving';
  material.onBeforeCompile = shader => {
    shader.vertexShader = projectedPoint + '\n' + shader.vertexShader.replace('#include <begin_vertex>',projectedVertex);
    shader.fragmentShader = projectedPoint + '\n' + surfaceNoise + shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 local=mat2(.984,.179,-.179,.984)*swardPoint;
        float weather=museumVariation(local*.39);
        vec2 slab=local/vec2(1.12,.67);
        slab.x+=mod(floor(slab.y),2.)*.5;
        vec2 fringe=min(fract(slab),1.-fract(slab));
        vec2 width=fwidth(slab);
        float gap=min(smoothstep(.015,.028+width.x,fringe.x),smoothstep(.018,.036+width.y,fringe.y));
        float tone=.78+.19*museumHash(floor(slab))+.19*weather;
        vec3 face=texture2D(map,local/2.11).rgb*vec3(1.10,1.05,.99);
        diffuseColor.rgb*=face*tone*mix(.52,1.,max(gap,smoothstep(.06,.22,max(width.x,width.y))));
      `);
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

function plantedStems(bloom:boolean) {
  const positions:number[] = [], colors:number[] = [];
  for (let i=0; i<(bloom ? 5:8); i++) {
    const theta=i*2.39996, ux=Math.cos(theta), uz=Math.sin(theta);
    const height=.37+.31*sampleNoise(i,8), reach=.16+(i%3)*.082;
    const thickness=bloom ? .026 : .054;
    positions.push(0,0,0, ux*.56*reach-uz*thickness,height*.53,uz*.56*reach+ux*thickness,
      ux*reach,height,uz*reach, 0,0,0, ux*reach,height,uz*reach,
      ux*.56*reach+uz*thickness,height*.53,uz*.56*reach-ux*thickness);
    const palette=[.41,.66,.81,.41,.81,.61];
    for(const shade of palette) colors.push(shade*.53,shade,shade*.43);
    if(!bloom) continue;
    const headX=ux*reach, headZ=uz*reach;
    for (let petal=0;petal<6;petal++) {
      const angle=petal*Math.PI/3, radius=.054;
      positions.push(headX,height-.003,headZ,
        headX+Math.cos(angle)*radius,height+.012,headZ+Math.sin(angle)*radius,
        headX+Math.cos(angle+.74)*radius,height+.018,headZ+Math.sin(angle+.74)*radius);
      colors.push(.68,.30,.09,1,.87,.62,.91,.64,.34);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new BufferAttribute(Float32Array.from(positions),3));
  geo.setAttribute('color',new BufferAttribute(Float32Array.from(colors),3));
  geo.computeVertexNormals();
  return geo;
}

function gardenPlantings(faces: Face[], paths: Face[]) {
  if (!faces.length) return;
  const material = new MeshStandardMaterial({color:0xffffff,vertexColors:true,side:DoubleSide,roughness:.94});
  const grasses = new InstancedMesh(plantedStems(false),material,110);
  grasses.name = 'Native tufted lawn edge groundcover';
  const flowers = new InstancedMesh(plantedStems(true),material,38);
  flowers.name = 'Gold coreopsis in mapped lawn planting beds';
  const pos = new Vector3(), size = new Vector3(), rotation = new Quaternion(), matrix = new Matrix4(), tint=new Color();
  const caps = [grasses.count,flowers.count], counts = [0,0];
  for (const [bedIndex,{a:[ax,az],b:[bx,bz],width}] of plantingBeds.entries()) {
    const length=Math.hypot(bx-ax,bz-az);
    const nx=(az-bz)/length,nz=(bx-ax)/length;
    for (let i=0, steps=Math.ceil(length/.28);i<steps;i++) {
      const seed=sampleNoise(i,bedIndex+73), spread=(seed-.5)*width*1.7;
      const t=(i+.5)/steps, bend=spread+.31*Math.sin(t*Math.PI);
      const x=ax+(bx-ax)*t+nx*bend,z=az+(bz-az)*t+nz*bend;
      const y=terrainHeight(faces,x,z), walkway=terrainHeight(paths,x,z);
      if (y===undefined || (walkway!==undefined && walkway>=y-.02)) continue;
      const slot=seed>.78 ? 1 : 0, plants=slot ? flowers : grasses;
      if (counts[slot]>=caps[slot]) continue;
      const variation=.49+seed*.72;
      pos.set(x,y-.025,z);
      rotation.setFromAxisAngle(up,seed*Math.PI*2);
      size.set(variation*1.22,.65+seed*.62,variation);
      plants.setMatrixAt(counts[slot],matrix.compose(pos,rotation,size));
      plants.setColorAt(counts[slot]++,tint.setHex(slot ? 0xe5c987 : seed < .43 ? 0x9eaf6e : 0x6d8e52));
    }
  }
  const group = new Group();
  for (const [i,plant] of [grasses,flowers].entries()) {
    plant.count=counts[i];
    plant.receiveShadow=true;
    if(plant.count) plant.computeBoundingSphere();
    group.add(plant);
  }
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
  const stones = new InstancedMesh(new IcosahedronGeometry(1,0), new MeshStandardMaterial({roughness:.92,flatShading:true}),220);
  stones.name = 'Limestone and river gravel at the museum waterline';
  const reeds = new InstancedMesh(plantedStems(false), new MeshStandardMaterial({
    roughness:.94,side:DoubleSide,vertexColors:true,
  }),142);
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
    const segments=Math.max(1,Math.ceil(length/1.27));
    for(let i=0;i<segments;i++) {
      const t0=i/segments,t1=(i+1)/segments;
      sample.lerpVectors(a,b,(t0+t1)*.5);
      // Use only campus water near the museums, and leave crossings and narrow connectors open.
      if(sample.z< -2189 || sample.z> -1911 || sample.x<974 || sample.x>1084) continue;
      if((sample.z< -2176 && sample.x>1045 && sample.x<1071) ||
         (sample.z> -2153 && sample.z< -2117 && sample.x>1045 && sample.x<1064)) continue;
      const seed=sampleNoise(Math.floor(sample.x*1.95),Math.floor(sample.z*1.95));
      const patches=sampleNoise(Math.floor(sample.x/5),Math.floor(sample.z/6));
      if (patches<.19 || seed<.15) continue;
      const inland=Math.min(.46,(.65+patches*1.16)/Math.abs(cross));
      coast.lerpVectors(a,b,t0+.07/segments); inner.copy(coast).lerp(c,inland);
      gravelVertex(coast,0x9c8e72,seed);
      gravelVertex(inner,0x5a5442,seed*.6);
      coast.lerpVectors(a,b,t1-.07/segments); inner.copy(coast).lerp(c,inland*.75);
      gravelVertex(inner,0x625541,patches);
      gravelVertex(coast,0x92846a,patches);
      // Two triangles share the outer start and inner end.
      for (const data of [gravelVertices,gravelColors]) {
        const base=data.length-12;
        data.push(data[base],data[base+1],data[base+2],data[base+6],data[base+7],data[base+8]);
      }
      const radius=.28+seed*(patches>.53 ? .73 : .42);
      const landward=Math.min(.18,.44/Math.abs(cross));
      pos.copy(sample).lerp(c,landward*(.42+seed*.58));
      pos.y+=.09;
      rotation.setFromAxisAngle(up,seed*Math.PI*2);
      size.set(radius*1.32,radius*(.52+patches*.35),radius*.90);
      if(stoneCount<stones.count) {
        stones.setMatrixAt(stoneCount,matrix.compose(pos,rotation,size));
        stones.setColorAt(stoneCount++,color.setHex(seed>.52 ? 0xb1a48c : 0x857968).multiplyScalar(.83+patches*.24));
      }
      if(patches>.46 && seed>.36 && reedCount+2<=reeds.count) for(let j=0;j<2;j++) {
        pos.copy(sample).lerp(c,landward*(.24+j*.35));
        pos.y+=.10;
        rotation.setFromAxisAngle(up,j+seed*6.2);
        size.set(.9+seed*.64,1.05+patches*.46,1.05);
        reeds.setMatrixAt(reedCount,matrix.compose(pos,rotation,size));
        reeds.setColorAt(reedCount++,color.setHex(j===0 ? 0x819760 : 0x9ea46c));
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
  const unused = new Set<MeshStandardMaterial>();
  let grass:MeshStandardMaterial|undefined;
  scene.traverse(object=>{
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const name=object.material.name;
    if(isReplicaWaterSurface(object) && riverBasins.has(name)) water.push(object);
    if(object.userData.group!=='campus') return;
    if(name==='crystal · Planted embankment') {
      unused.add(object.material);
      object.material=grass ??= meadowMaterial(detail);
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
    detail.value=detailed ? 1 : 0;
    if(detailed && !prepared) {
      prepared=true;
      for(const source of water) accents.add(shoreline(source));
      const path=refacePaths(paths);
      if(path) accents.add(path);
      const beds=gardenPlantings(lawns.flatMap(surfaceFaces),paths);
      if(beds) accents.add(beds);
    }
    accents.visible=detailed;
  };
}
