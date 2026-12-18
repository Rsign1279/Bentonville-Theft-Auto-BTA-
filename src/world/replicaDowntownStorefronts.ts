import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial,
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
  { frame: 0x1f3a36, lining: 0x8b6149, canopy: 0x1f6b5c, brass: 0xc2a15a },
  { frame: 0x4c241f, lining: 0xa78265, canopy: 0xa23a2c, brass: 0xd0ad72 },
  { frame: 0x2a4150, lining: 0x957d65, canopy: 0x2a5f9a, brass: 0xcfb478 },
  { frame: 0x3b3630, lining: 0xa09681, canopy: 0xc08a2c, brass: 0xdcc08a },
];
const shaft = new Vector3(0, 1, 0);

export function downtownDisplayDistance(bay: DowntownBay) {
  return Math.min(
    Math.hypot(bay.center.x - 553, bay.center.z + 911),
    Math.hypot(bay.center.x - 555, bay.center.z + 956),
  );
}

type Part = { matrix: Matrix4; color: number; fill: number };
type MeshKind = 'frame' | 'glazing' | 'fabric' | 'lamp' | 'vessel' | 'handle';
type Sign = { matrix: Matrix4; index: number };
type Fit = (x:number,y:number,z:number,w:number,h:number,d:number,color:number,kind?:MeshKind,tilt?:number)=>void;

const displayColors=[0xa44534,0xd2ab6d,0x4d6f66,0x415f76,0xd8c7a5,0x8b645c,0x8e9670];
const displayWalls=[0xa38a6f,0x697c72,0xb4a28a,0x747c80];

/** A separate window arrangement for each trade, in the existing shallow reveal. */
function shopDisplay(fit:Fit,theme:number,width:number,height:number,seed:number){
  const level=(ratio:number)=>height*(ratio-.5);
  const mirror=seed%2===0?1:-1;
  const board=(x:number,y:number,w:number,depth=.253)=>{
    const span=w*width;
    fit(x*width,level(y)-.024,depth-.045,span,.047,.245,0x77553e);
    fit(x*width,level(y)-.019,depth+.083,span,.019,.021,0xa98560);
    fit(x*width,level(y)-.038,depth+.076,span*.98,.013,.021,0x4e382b);
  };
  // Each unit is backed in stained wood or painted plaster. Physical shelf
  // edges separate the openings from the wainscot below.
  fit(0,level(.50),.075,width*.95,height*.94,.027,displayWalls[theme]);
  fit(0,level(.14),.107,width*.94,height*.23,.030,0x66554a);
  fit(0,level(.251),.128,width*.94,.039,.056,0x947d64);
  for(const x of [-.30,0,.30]){
    fit(x*width,level(.136),.135,width*.27,height*.185,.038,0x81705e);
    fit(x*width,level(.137),.160,width*.234,height*.151,.017,0x716050);
    fit(x*width,level(.214),.161,width*.229,.014,.017,0xa49075);
  }
  for(const x of [-.39,.377])fit(x*width,level(.52),.108,width*.029,height*.74,.044,0x685749);
  fit(0,level(.876),.151,width*.86,.022,.044,0x7d664c);
  fit(0,level(.867),.170,width*.79,.012,.020,0xecd4a3,'lamp');

  if(theme===0){
    // Textile studio: hemmed swatches and totes on a brass rail, folded linens below.
    const railY=level(.716);
    fit(0,railY,.19,width*.76,.019,.018,0xad8b52);
    for(let i=0;i<4;i++){
      const x=width*(-.293+i*.175)*mirror;
      const drop=height*(.17+.03*((seed+i*3)%4));
      const w=width*(i===1?.138:.106);
      const tint=displayColors[(seed+i*2)%displayColors.length];
      fit(x,railY-.018,.197,w*.52,.063,.024,0xb39a72,'handle');
      fit(x,railY-.046-drop*.5,.209,w,drop,.026,tint,'fabric',.11*(i%2-.5));
      const stripe=displayColors[(seed+i+3)%displayColors.length];
      for(const band of [.76,.81,.87]){
        fit(x,railY-.046-drop*band,.226,w*.95,drop*.027,.008,stripe,'fabric');
      }
      fit(x,railY-.041-drop,.224,w,.019,.014,0xc2a477);
      fit(x+w*.31,railY-.046-drop*.5,.226,.009,drop*.94,.008,0xaa7d5d);
    }
    board(-.116*mirror,.289,.54);board(.27*mirror,.33,.27);
    for(let i=0;i<4;i++){
      const x=width*(-.304+i*.139)*mirror;
      const y=level(i===3?.33:.289);
      for(let layer=0;layer<4;layer++){
        fit(x+.004*(layer%2),y+.018+layer*.026,.239-layer*.007,width*(.127-.008*layer),.024,.150-layer*.012,
          displayColors[(seed+i+layer*2)%displayColors.length]);
        fit(x+.004*(layer%2),y+.015+layer*.026,.315-layer*.012,width*(.108-.008*layer),.009,.005,
          displayColors[(seed+i+layer*2+3)%displayColors.length]);
      }
    }
  }else if(theme===1){
    // Paper shop: upright books on one side, larger face-out sketchbooks on easels.
    board(-.137*mirror,.385,.53);board(-.137*mirror,.608,.53,.213);board(.278*mirror,.302,.267);
    for(const row of [.385,.608])for(let i=0;i<8;i++){
      const x=width*(-.367+i*.0607)*mirror;
      const h=height*(.087+((seed+i*7)%7)*.011);
      const w=width*(.039+(i%3)*.006);
      const z=row>.5?.205:.247;
      const y=level(row);
      const cover=displayColors[(seed+i*3+(row>.5?2:0))%displayColors.length];
      fit(x,y+h*.5,z,w,h,.129,cover);
      fit(x,y+h*.86,z+.067,w*.88,.012,.009,0xb49c72);
      fit(x,y+h-.01,z,w*.77,.010,.102,0xd6c6a3);
    }
    const y=level(.302);
    fit(.283*width*mirror,y+height*.121,.198,width*.206,height*.242,.022,0xa5523f,'frame',-.18);
    fit(.283*width*mirror,y+height*.143,.218,width*.168,height*.146,.010,0xd1b889,'frame',-.18);
    fit(.282*width*mirror,y+height*.143,.228,width*.131,.015,.009,0x58675d,'frame',-.18);
  }else{
    // Housewares and workshop: fewer, larger silhouettes on separate stepped plinths.
    const ratios=theme===2?[.347,.416,.29]:[.408,.297,.452];
    for(let i=0;i<ratios.length;i++){
      const x=(-.292+i*.294)*mirror,y=level(ratios[i]);
      const colour=displayColors[(theme+i*2)%displayColors.length];
      const h=height*(i===1?.202:.151),d=Math.min(width*.157,i===2?.155:.205);
      fit(x*width,y-.028,.210,width*.258,.055,.239,0x947052);
      fit(x*width,y-.047,.178,width*.215,.079,.179,0x604b3d);
      fit(x*width,y+h*.43,.225,d,h*.86,d,colour,'vessel');
      fit(x*width,y+h*.905,.225,d*(i===0?.74:.90),h*.13,d*(i===0?.74:.90),0xc3aa80,'vessel');
      fit(x*width,y+h*.50,.226+d*.49,d*.56,h*.209,.010,0xd7c39c);
      if(i===0||theme===2&&i===2)fit(x*width+d*.49,y+h*.60,.227,d*.55,h*.66,.025,colour,'handle');
      else fit(x*width,y+h*.986,.225,d*.31,h*.075,d*.31,0x876f50,'vessel');
    }
    board((theme===2?.14:-.15)*mirror,.667,.43,.206);
    for(let i=0;i<3;i++){
      const x=width*((theme===2?-.015:-.303)+i*.146)*mirror;
      fit(x,level(.667)+height*.052,.201,.105,height*.104,.102,displayColors[4+i%2],'vessel');
      fit(x,level(.667)+height*.082,.202,.101,.014,.097,0x846447,'vessel');
    }
  }
}

/** Warm bounced display light stays on the furnishings, leaving the glass and exterior trim unlit. */
function addDisplayFill(material:MeshStandardMaterial, night:{value:number}) {
  material.customProgramCacheKey=()=> 'replica-storefront-display-fill';
  material.onBeforeCompile=shader=>{
    shader.uniforms.storefrontDisplayNight=night;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute float storefrontFill;\nvarying float vStorefrontFill;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvStorefrontFill=storefrontFill;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform float storefrontDisplayNight;\nvarying float vStorefrontFill;')
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.0,.83,.63)*vStorefrontFill*(.85+.65*storefrontDisplayNight);`);
  };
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
    context.strokeStyle = '#d6b779';
    context.lineWidth = 4;
    context.strokeRect(12, y + 10, 488, rowHeight - 20);
    context.fillStyle = '#f7e9c4';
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
      kind: MeshKind = 'frame', tilt = 0, fill = 0) => {
      parts[kind].push({ matrix: matrix(x,y,z,w,h,d,tilt), color, fill });
    };

    // The floor, back and returns are visible through the pane from moving sightlines.
    fit(0,0,back,width+.025,height+.025,.028,tint,'frame',0,museum && ground ? .075 : 0);
    fit(0,-halfHeight+.023,(lip+back)/2,width+edge,.065,lip-back+.055,0x786353);
    fit(0,halfHeight-edge*.45,(lip+back)/2,width+edge,edge,lip-back+.06,0x50483e);
    for(const side of [-1,1]) {
      fit(side*halfWidth,0,(lip+back)/2,edge,height+edge,lip-back+.052,lining);
      fit(side*halfWidth,0,lip*.86,edge*1.04,height+edge,.115,frame);
      fit(side*(halfWidth-edge*.43),0,face+.012,edge*.26,height,.048,lining);
      fit(side*(halfWidth-edge*.25),0,lip*.976,edge*.19,height+edge,.022,lining);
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
      fit(0,-halfHeight-.017,lip*.978,width+edge*1.76,.025,.029,lining);
      fit(0,halfHeight-edge*.47,face+.013,width,.023,.044,lining);
      if(museum) {
        // Keep the tiled room and display objects readable in the late sun.
        // Use the same per-instance bounced light as the other shop displays.
        const furnish:Fit=(x,y,z,w,h,d,color,kind='frame',tilt=0)=>fit(x,y,z,w,h,d,color,kind,tilt,.21);
        const level = -halfHeight + height * (.24 + (seed % 3) * .066);
        furnish(-halfWidth*.32,level-.03,.201,width*.51,.057,.297,0x946b49);
        furnish(-halfWidth*.32,level-height*.136,.167,width*.46,height*.266,.213,0x5c4134);
        // A varnished cabinet and ceramic service on the counter have readable
        // silhouettes through the day reflection. The right side is a wall rack.
        for(let door=0;door<3;door++){
          const x=width*(-.312+door*.15);
          furnish(x,level-height*.139,.276,width*.138,height*.195,.024,0x795439);
          furnish(x,level-height*.071,.297,width*.071,.014,.025,0xb29369);
        }
        for(const [i,x] of [-.302,-.163,.018].entries()){
          const size=Math.min(width*.10,i===0?.178:.148);
          const h=height*(i===0?.179:.116);
          const color=[0xd9c6a4,0x546e70,0xb17653][i];
          furnish(x*width,level+.014,.246,size*1.15,.026,size*1.15,0xa88965,'vessel');
          furnish(x*width,level+.031+h*.5,.248,size,h,size,color,'vessel');
          furnish(x*width,level+.03+h,.248,size*.82,.012,size*.82,0x6c5942,'vessel');
          furnish(x*width+size*.53,level+.033+h*.51,.251,size*.63,h*.69,.031,color,'handle');
        }
        fit(halfWidth*.53,-halfHeight+height*.52,.103,width*.40,height*.65,.027,0x4f6059,'frame',0,.075);
        for(const shelf of [.37,.56,.746]){
          const y=-halfHeight+height*shelf;
          furnish(halfWidth*.53,y-.017,.157,width*.41,.040,.153,0x9d7852);
          for(let column=0;column<3;column++){
            const x=width*(.144+column*.104);
            const h=height*(.074+((seed+column*3)%4)*.01);
            furnish(x,y+h*.5,.16,.101,h,.073,displayColors[(column+theme)%displayColors.length]);
            furnish(x,y+h*.54,.202,.078,h*.57,.012,0xcfbd91);
          }
        }
      } else {
        shopDisplay((x,y,z,w,h,d,color,kind,tilt)=>fit(x,y,z,w,h,d,color,kind,tilt,.23),theme,width,height,seed);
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
      patchReplicaPaneOptics(new MeshStandardMaterial({color:0xcbdde0,roughness:.34,metalness:.025,
        transparent:true,opacity:.19,depthWrite:false,envMapIntensity:.30}),night,'display')],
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
  fabric.customProgramCacheKey = () => 'replica-awning-stripes';
  fabric.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 storefrontCanvasUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nstorefrontCanvasUv=uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 storefrontCanvasUv;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float seam=1.0-smoothstep(.015,.074+fwidth(storefrontCanvasUv.x)*10.,abs(fract(storefrontCanvasUv.x*10.)-.5));',
        'float bound=1.0-smoothstep(.003,.038,min(storefrontCanvasUv.y,1.-storefrontCanvasUv.y));',
        'float stripe=step(.5,fract(storefrontCanvasUv.x*5.));',
        'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.80,.64),stripe*.58*smoothstep(.04,.14,storefrontCanvasUv.y));',
        'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.24,.16),max(seam*.46,bound*.58));',
      ].join('\n'));
  };
  for(const [kind,name,geometry,material] of batches) {
    if(!parts[kind].length) { geometry.dispose(); material.dispose(); continue; }
    if(kind==='frame'||kind==='vessel'||kind==='handle') {
      addDisplayFill(material,night);
      geometry.setAttribute('storefrontFill',new InstancedBufferAttribute(Float32Array.from(parts[kind],part=>part.fill),1));
    }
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
