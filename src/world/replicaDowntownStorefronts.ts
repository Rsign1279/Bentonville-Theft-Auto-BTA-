import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Quaternion, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import { patchReplicaPaneOptics } from './replicaGlazing';

export type DowntownBay = {
  center: Vector3;
  normal: Vector3;
  width: number;
  height: number;
  ground: boolean;
  museum?: boolean;
};

const shopNames = ['THREAD & FIELD', 'OZARK PAPER', 'CEDAR MERCANTILE', 'MORROW WORKS'];
const storefrontPalettes = [
  { frame: 0x283e3a, lining: 0x8b6149, canopy: 0x244643, brass: 0xb09157 },
  { frame: 0x5d3029, lining: 0xa78265, canopy: 0x713b35, brass: 0xc3a26e },
  { frame: 0x344957, lining: 0x957d65, canopy: 0x334d69, brass: 0xbfa471 },
  { frame: 0x454039, lining: 0xa09681, canopy: 0x546455, brass: 0xcfb487 },
];
const shaft = new Vector3(0, 1, 0);

export function downtownDisplayDistance(bay: DowntownBay) {
  return Math.min(
    Math.hypot(bay.center.x - 553, bay.center.z + 911),
    Math.hypot(bay.center.x - 555, bay.center.z + 956),
  );
}

type Part = { matrix: Matrix4; color: number };
type MeshKind = 'frame' | 'glazing' | 'fabric' | 'lamp' | 'vessel' | 'handle';
type Sign = { matrix: Matrix4; index: number };
type Fit = (x:number,y:number,z:number,w:number,h:number,d:number,color:number,kind?:MeshKind,tilt?:number)=>void;

function shopDisplay(fit:Fit,theme:number,width:number,height:number,seed:number){
  const quietColors=[0xb7956c,0x788273,0x914d3c,0xb8a98a,0x4f676d,0xc6bb9e];
  const heightAt=(ratio:number)=>height*(ratio-.5);
  // An unlit inner wall and shallow timber shelving leave visible space through the pane.
  for(let i=0;i<7;i++){
    const offset=(i/7-.43)*width;
    fit(offset,heightAt(.56),.083,.014,height*.74,.012,0x685749);
  }
  const level=theme===0?.27:.32;
  for(const ratio of [level,.51,.69]){
    fit(0,heightAt(ratio)-.024,.176,width*.82,.046,.233,ratio===level?0x70533f:0x574537);
    fit(0,heightAt(ratio)-.021,.291,width*.82,.021,.019,0x9c7a57);
  }
  for(let i=0;i<7;i++){
    const shuffle=(seed+i*37)%13/12;
    const tint=quietColors[(seed+i*3)%quietColors.length];
    const x=width*(-.357+i*.114);
    const row=i%2===0?level:.51;
    const y=heightAt(row);
    const size=Math.min(.16,width*.089);
    if(theme===0){
      // Multi-layer folded table linens beneath upright canvas swatches.
      for(let layer=0;layer<3+(i%2);layer++){
        fit(x+(layer%2?.009:-.006),y+.021+layer*.036,.231-layer*.008,
          size*(1.18-layer*.04),.029,.159-layer*.017,quietColors[(seed+i+layer)%quietColors.length]);
      }
      fit(x+.01,y+.045,.316,size*.81,.012,.015,tint);
      if(i===1||i===5) {
        // A folded gusset and continuous handle make a canvas tote silhouette.
        const toteHeight=height*.123, toteBottom=heightAt(.69)+.027;
        const toteWidth=size*1.31;
        fit(x,toteBottom+toteHeight*.44,.206,toteWidth,toteHeight*.89,.110,tint);
        fit(x,toteBottom+toteHeight*.85,.263,toteWidth*.88,.032,.023,0xb99a76);
        fit(x,toteBottom+toteHeight*.92,.247,toteWidth*.66,toteHeight*.54,.026,0x9b7852,'handle');
        fit(x,toteBottom+toteHeight*.31,.266,toteWidth*.34,toteHeight*.29,.017,0xc9a983);
      } else {
        fit(x,heightAt(.755),.151,size*.78,.13+shuffle*.039,.028,tint);
        fit(x,heightAt(.755)+.057,.171,size*.78,.010,.014,0xd0be9d);
      }
    }else if(theme===1){
      // Rows of bound volumes with contrasting spines and a separated card display.
      for(let spine=0;spine<3;spine++){
        const offset=x+(spine-1)*size*.28;
        const bookHeight=.098+shuffle*.103+spine*.012;
        fit(offset,y+bookHeight*.5,.219,size*.24,bookHeight,.122,tint);
        fit(offset,y+bookHeight*.49,.285,size*.24,.013,.010,0xcbb991);
        fit(offset,y+bookHeight*.93,.225,size*.194,.009,.088,0xddd4ba);
      }
      fit(x,heightAt(.75),.149,size*.85,.115,.014,0xbaa780,'frame',-.16);
    }else{
      // Ceramic canisters, recessed lids and paper labels in small groups.
      const h=.096+shuffle*.105,d=size*(.65+shuffle*.32);
      fit(x,y+h*.51,.226,d,h,d,tint,'vessel');
      if(i===1||i===4) {
        fit(x,y+h*.997,.226,d*.78,.006,d*.78,0x51473e,'vessel');
        fit(x+d*.52,y+h*.60,.231,d*.55,h*.61,.031,tint,'handle');
      } else {
        fit(x,y+h+.011,.226,d*1.03,.023,d*1.03,theme===2?0xaa9273:0x68584a,'vessel');
        fit(x,y+h*.47,.226+d*.484,d*.58,h*.34,.009,0xcbb991);
      }
      if(i%3!==1)fit(x,heightAt(.74),.151,size*.82,.098,.064,quietColors[(i+2)%quietColors.length]);
    }
  }
  fit(0,heightAt(.88),.146,width*.79,.018,.031,0x998261);
  fit(0,heightAt(.872),.159,width*.73,.008,.016,0xe3bc79,'lamp');
}

function signTexture() {
  if(typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  const rowHeight = 128;
  canvas.height = rowHeight * shopNames.length;
  const context = canvas.getContext('2d');
  if(!context) return;
  const color = new Color();
  for(const [i, title] of shopNames.entries()) {
    const y = rowHeight * i;
    context.fillStyle = color.setHex(storefrontPalettes[i].frame).getStyle();
    context.fillRect(0, y, canvas.width, rowHeight);
    context.strokeStyle = '#a98e64';
    context.lineWidth = 2.4;
    context.strokeRect(12, y + 10, 488, rowHeight - 20);
    context.fillStyle = '#f0e3c8';
    context.font = 'bold 39px Georgia, serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(title, 256, y + 63, 453);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  return texture;
}

/** The lettering faces share one draw. The plaques behind them have solid backing. */
function signsMesh(signs: readonly Sign[]) {
  if(!signs.length) return;
  const texture = signTexture();
  if(!texture) return;
  const positions: number[] = [];
  const uv: number[] = [];
  const normals: number[] = [];
  const point = new Vector3();
  const normal = new Vector3();
  for(const {matrix, index} of signs) {
    const upper = 1 - index / shopNames.length - .008;
    const lower = 1 - (index + 1) / shopNames.length + .008;
    normal.set(0, 0, 1).transformDirection(matrix);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      point.set(u - .5, v - .5, 0).applyMatrix4(matrix);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      uv.push(u, lower + (upper - lower) * v);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  const signsBatch = new Mesh(geometry, new MeshStandardMaterial({ map: texture, roughness: .76 }));
  signsBatch.name = 'Painted lettering on raised shop plaques';
  return signsBatch;
}

/** Build cosmetic display bays behind recessed glass mounted on their surveyed walls. */
export function buildDowntownStorefronts(bays: readonly DowntownBay[], inverse: Matrix4, night={value:0}) {
  const parts: Record<MeshKind, Part[]> = { frame: [], glazing: [], fabric: [], lamp: [], vessel: [], handle: [] };
  const signs: Sign[] = [];
  const coordinate = new Vector3(), scale = new Vector3(), across = new Vector3();
  const heading = new Quaternion(), pitch = new Quaternion(), attitude = new Quaternion();
  const acrossAxis = new Vector3(1, 0, 0);
  const signBlocks = new Set<string>();

  for(const bay of bays) {
    const {center, normal, width, height, ground, museum} = bay;
    heading.setFromAxisAngle(shaft, Math.atan2(normal.x, normal.z));
    across.set(normal.z, 0, -normal.x);
    const block = Math.floor(center.dot(across) / 4.5);
    const seed = Math.abs(Math.floor(center.x * 17 + center.z * 11 + center.y * 7));
    const theme = Math.abs(block) % storefrontPalettes.length;
    const palette = storefrontPalettes[theme];
    const frame = museum ? (ground ? 0x423734 : 0xc3bfa9) : palette.frame;
    const halfWidth = width / 2, halfHeight = height / 2;
    const lining = museum ? (ground ? 0xa38366 : 0x8c8173) : palette.lining;
    const lip = ground ? .47 : .285;
    const face = ground ? .403 : .236;
    const back = .055;
    const edge = ground ? .086 : .064;
    const tint = museum ? (ground ? 0xa49583 : 0x60594e) : 0xc0ad98;
    const matrix = (x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) => {
      coordinate.copy(center).addScaledVector(across, x).addScaledVector(normal, z);
      coordinate.y += y;
      pitch.setFromAxisAngle(acrossAxis, tilt);
      attitude.multiplyQuaternions(heading, pitch);
      return new Matrix4().compose(coordinate, attitude, scale.set(w,h,d)).premultiply(inverse);
    };
    const fit = (x: number, y: number, z: number, w: number, h: number, d: number, color: number,
      kind: MeshKind = 'frame', tilt = 0) => {
      parts[kind].push({ matrix: matrix(x,y,z,w,h,d,tilt), color });
    };

    // The floor, back and returns are visible through the pane from moving sightlines.
    fit(0,0,back,width+.025,height+.025,.028,tint);
    fit(0,-halfHeight+.023,(lip+back)/2,width+edge,.065,lip-back+.055,0x6c5140);
    fit(0,halfHeight-edge*.45,(lip+back)/2,width+edge,edge,lip-back+.06,0x50483e);
    for(const side of [-1,1]) {
      fit(side*halfWidth,0,(lip+back)/2,edge,height+edge,lip-back+.052,lining);
      fit(side*halfWidth,0,lip*.87,edge*1.04,height+edge,.132,frame);
    }
    fit(0,halfHeight,lip*.90,width+edge*2.3,edge*1.18,.16,frame);
    fit(0,-halfHeight,lip*.90,width+edge*2.45,edge*.92,.19,frame);
    fit(0,-halfHeight-.052,lip*.70,width+edge*2.8,.077,.27,lining);
    fit(0,halfHeight+.053,lip*.72,width+edge*2.6,.072,.26,lining);
    fit(0,0,face,width-edge*.8,height-edge*.65,1,0xa4c1c9,'glazing');
    fit(0,0,lip*.856,edge*.53,height,edge*1.04,frame);
    fit(0,halfHeight*.48,lip*.856,width,edge*.58,edge*.96,frame);
    if(width>2.55) for(const side of [-1,1])
      fit(side*halfWidth*.56,0,lip*.856,edge*.37,height,edge*.89,frame);

    if(ground) {
      if(museum) {
        const level = -halfHeight + height * (.24 + (seed % 3) * .066);
        fit(-halfWidth*.34,level-.044,.184,width*.50,.09,.228,0x58473a);
        fit(-halfWidth*.34,level-.19,.18,width*.44,.28,.187,0x816444);
        fit(halfWidth*.53,-halfHeight+height*.46,.123,width*.39,.055,.102,0x73604b);
        fit(halfWidth*.53,-halfHeight+height*.68,.12,width*.39,.045,.09,0x7d6654);
        const merchandise = [0xbca380,0x73816c,0x8f5750,0xb7ae97,0x60808b];
        for(let column=0;column<5;column++) {
          const x = -halfWidth*.70 + column*width*.086;
          const size = .05 + ((seed + column*3) % 5) * .018;
          const displayColor=merchandise[(seed+column) % merchandise.length];
          if(column===0||column===3){
            fit(x,level+size*.80,.188,size*1.10,size*1.54,size,displayColor,'vessel');
            fit(x,level+size*1.54,.188,size*.78,.023,size*.78,0x5d5141,'vessel');
            fit(x+size*.47,level+size,.203,size*.72,size*.93,.029,displayColor,'handle');
          } else {
            fit(x,level+size,.183+(column%2)*.041,size*.86,size*1.83,.084,displayColor);
            fit(x,level+.019,.22,size*1.05,.037,.111,0xa99268);
          }
        }
        for(let column=0;column<4;column++) {
          const x = halfWidth*.22 + column*width*.087;
          const y = -halfHeight+height*(column % 2 ? .51 : .72);
          fit(x,y,.121,.061,.08+column*.025,.077,merchandise[(theme+column) % merchandise.length]);
        }
      } else {
        shopDisplay(fit,theme,width,height,seed);
      }
      fit(-halfWidth*.36,halfHeight-edge*.62,.19,.29,.055,.18,palette.brass);
      fit(-halfWidth*.36,halfHeight-.13,.19,.18,.105,.126,0xf0d093,'lamp');
      fit(halfWidth*.44,halfHeight-edge*.62,.19,.26,.042,.18,palette.brass);
      fit(halfWidth*.44,halfHeight-.13,.19,.17,.100,.12,0xf1d6aa,'lamp');

      const blockKey = [Math.round(normal.x*10),Math.round(normal.z*10),Math.round(center.dot(normal)*.5),block].join(':');
      if(!museum && !signBlocks.has(blockKey)) {
        signBlocks.add(blockKey);
        const head = halfHeight + Math.max(.38, 2.72 - height * .79);
        fit(0,head+.13,lip*.65,width+edge*2,.35,.135,frame);
        signs.push({ matrix:matrix(0,head+.13,lip*.65+.071,width+edge*1.84,.326,1), index:theme });
        fit(0,head-.22,lip+.36,width+edge*3,.085,.87,palette.canopy,'fabric',.28);
        fit(0,head-.36,lip+.776,width+edge*3,.135,.038,palette.canopy,'fabric');
        for(const side of [-1,1]) {
          fit(side*halfWidth*.86,head-.2,lip+.35,.028,.032,.89,0x584f44,'frame',.28);
          fit(side*halfWidth*.86,head-.36,lip+.37,.034,.035,.78,0x584f44,'frame',-.22);
        }
      }
    } else {
      const screen = museum ? 0x7b7065 : seed % 2 ? 0x9b9081 : 0x766e5d;
      for(let pleat=0;pleat<5;pleat++){
        const x=halfWidth*.29 + pleat*width*.068;
        fit(x,halfHeight*.08,.123+(pleat%2)*.025,width*.073,height*.70,.032,screen);
      }
      fit(-halfWidth*.24,-halfHeight*.59,.16,width*.48,.071,.133,0xa28669);
      fit(-halfWidth*.5,-halfHeight*.48,.158,.11,.19,.10,0x827251);
      fit(-halfWidth*.5,-halfHeight*.31,.155,.18,.21,.16,0x525d41);
    }
  }

  const group = new Group();
  group.name = 'Dimensional downtown displays';
  const color = new Color();
  const batches = [
    ['frame','Storefront joinery and display fittings',new BoxGeometry(),
      new MeshStandardMaterial({roughness:.73,metalness:.025})],
    ['glazing','Clear recessed storefront glazing',new PlaneGeometry(),
      patchReplicaPaneOptics(new MeshStandardMaterial({color:0xcbdde0,roughness:.22,metalness:.025,
        transparent:true,opacity:.19,depthWrite:false,envMapIntensity:.42}),night,'display')],
    ['fabric','Projected fabric awnings',new BoxGeometry(),
      new MeshStandardMaterial({roughness:.96})],
    ['lamp','Display pendant diffusers',new BoxGeometry(),
      new MeshStandardMaterial({roughness:.87,emissive:0xffd481,emissiveIntensity:.68})],
    ['vessel','Turned ceramic and lidded display containers',new CylinderGeometry(.46,.5,1,9),
      new MeshStandardMaterial({roughness:.53})],
    ['handle','Modeled ceramic and canvas handles',new TorusGeometry(.36,.10,5,12),
      new MeshStandardMaterial({roughness:.66})],
  ] as const;
  const fabric = batches[2][3];
  fabric.customProgramCacheKey = () => 'replica-awning-seams';
  fabric.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 storefrontCanvasUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nstorefrontCanvasUv=uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 storefrontCanvasUv;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float seam=1.0-smoothstep(.015,.074+fwidth(storefrontCanvasUv.x)*10.,abs(fract(storefrontCanvasUv.x*10.)-.5));',
        'float bound=1.0-smoothstep(.003,.038,min(storefrontCanvasUv.y,1.-storefrontCanvasUv.y));',
        'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.379,.258),max(seam*.52,bound*.54));',
      ].join('\n'));
  };
  for(const [kind,name,geometry,material] of batches) {
    if(!parts[kind].length) { geometry.dispose(); material.dispose(); continue; }
    const mesh = new InstancedMesh(geometry, material, parts[kind].length);
    mesh.name = name;
    mesh.receiveShadow = kind !== 'lamp';
    mesh.castShadow = kind === 'fabric';
    for(const [i,{matrix,color:hex}] of parts[kind].entries()) {
      mesh.setMatrixAt(i, matrix);
      if(kind !== 'glazing') mesh.setColorAt(i,color.setHex(hex));
    }
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const signage = signsMesh(signs);
  if(signage) group.add(signage);
  return group;
}
