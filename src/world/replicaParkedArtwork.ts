import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute, Frustum, Group, InstancedMesh,
  LatheGeometry, LinearFilter, Matrix4, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, RingGeometry, Sphere, Vector2, Vector3,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sunState} from '../core/sunState';
import type {Vehicle} from '../entities/vehicle';
import {bodyStyles,createCompactPickupShell,createCompactVehicleShell,createCurbVehicleShell,createSmoothPickupShell,createSmoothVehicleShell,vehicleFasciaDepth} from '../entities/vehicleShells';
import {cabinGlassFragment,cabinGlassVertex,cabinGlassVertexHeader} from '../vehicles/cabinGlass';
import type {ParkedActor} from './replicaParked';

const streetBodies=['Courier','Wagon','Sprint'] as const;
const variants=[...streetBodies,'GT','Pickup'] as const;
export type ParkedBodyKind=typeof variants[number];
type BodyKind=ParkedBodyKind;
const clusterSide=46;
const closeCurbRange=16,closeCurbHold=19;
export type ParkedAppearance=Pick<ParkedActor,'id'|'x'|'y'|'z'|'yaw'|'color'> &
  Partial<Pick<ParkedActor,'slices'|'model'|'appearanceSeed'>>;
type GroundSupport=(x:number,z:number,ceiling:number)=>number|undefined;

/**
 * Everyday showroom paints with a weighted share, so a street reads as white, silver, black and grey
 * mostly, with blue, red, green, tan and the odd bright car. Deterministic by id; the survey's five
 * paints (white, silver, graphite, blue, red) only seed which family a car belongs to.
 */
export const parkedPaintPalette:readonly (readonly [color:number,weight:number])[]=[
  [0xf2f1ea,15],[0xc9ccce,13],[0x9aa1a6,9],[0x2c3034,12],[0x111316,8],[0x44484d,7],
  [0x23406f,6],[0x4f7fb8,4],[0x8e1f27,6],[0xc23b2b,4],[0x1f4a37,4],[0x5a6d4a,2],
  [0xb69a72,3],[0x6b4a38,2],[0xd7a22a,2],[0xde6a22,1.5],[0x3b8f93,2],[0x6a2a4a,1.5],
];
const paletteTotal=parkedPaintPalette.reduce((sum,[,w])=>sum+w,0);
const hash01=(id:number,salt:number)=>{
  let h=Math.imul((id|0)^Math.imul(salt,0x9e3779b1),0x85ebca6b);
  h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;
  return (h>>>0)/4294967296;
};
export function parkedPaintFor(id:number,surveyColor:number){
  let pick=hash01(id,3)*paletteTotal;
  // About a third keep the surveyed hue's family so the archive is still recognisable.
  if(hash01(id,5)<.34)return surveyColor;
  for(const [color,weight] of parkedPaintPalette){pick-=weight;if(pick<0)return color}
  return parkedPaintPalette[0][0];
}

/** A surveyed prop keeps its archived paint even when the detail proxy replaces it. */
export function parkedAppearancePaint(actor:ParkedAppearance){
  return actor.slices?.length||actor.model ? actor.color : parkedPaintFor(actor.appearanceSeed??actor.id,actor.color);
}

let richArtTier=false;
/** High and Ultra (art tier 2+) get the smoothed hulls, arch liners, sidewalls and glossier glass. */
export function setParkedArtTier(tier:number){richArtTier=tier>=2}

/** Dark half-round wheel-arch liner (both windings, so it shows from outside the cut-out). */
function archLiner(side:number,center:number,axle:number){
  const R=.405,steps=10,x0=side*(center-.32),x1=side*(center-.02);
  const pos:number[]=[],idx:number[]=[];
  for(let i=0;i<=steps;i++){
    const a=Math.PI*i/steps,y=.352+R*Math.sin(a),z=axle+R*Math.cos(a);
    pos.push(x0,y,z,x1,y,z);
  }
  for(let i=0;i<steps;i++){
    const a=i*2;
    idx.push(a,a+1,a+2,a+1,a+3,a+2,a,a+2,a+1,a+1,a+2,a+3);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return surface(g,9);
}

function shapeFor(kind:BodyKind){return bodyStyles[kind==='Pickup'?'Wagon':kind]}

export function parkedKindFor(id:number):BodyKind{
  const body=streetBodies[(id*7+Math.floor(id/9))%streetBodies.length];
  // Keep most of the original mix. Replace a consistent share of wagons and
  // sports saloons with short-cab utility trucks and lower two-door cars.
  if(body==='Wagon'&&id%4===0)return 'Pickup';
  if(body==='Sprint'&&id%4===1)return 'GT';
  return body;
}

export const parkedModelFor=(actor:ParkedAppearance)=>actor.model??parkedKindFor(actor.appearanceSeed??actor.id);

const leasedBodies=new WeakMap<Vehicle,BodyKind>();

/** The active lease can reuse the stationary body without changing its chassis. */
export function setParkedVehicleBody(vehicle:Vehicle,id?:number,model?:BodyKind){
  if(id===undefined)leasedBodies.delete(vehicle);
  else leasedBodies.set(vehicle,model??parkedKindFor(id));
}

export const parkedVehicleBody=(vehicle:Vehicle)=>leasedBodies.get(vehicle);

type DetailedShell = {
  build:()=>BufferGeometry; geometry?:BufferGeometry;
  buildClose?:()=>BufferGeometry; close?:BufferGeometry;
};
const detailedShells=new Map<BodyKind,DetailedShell>();

/** The lazy vehicle asset loader lends its existing authored models to nearby parked cars. */
export function registerDetailedParkedShell(kind:BodyKind,build:()=>BufferGeometry,buildClose?:()=>BufferGeometry){
  const entry:DetailedShell={build,buildClose};
  detailedShells.set(kind,entry);
  return ()=>{
    if(detailedShells.get(kind)===entry)detailedShells.delete(kind);
    entry.geometry?.dispose();
    entry.close?.dispose();
  };
}

function addFinish(geometry:BufferGeometry){
  const n=geometry.getAttribute('position').count;
  const finish=new Uint8Array(n*2);
  for(let i=0;i<n;i++)finish[i*2]=1;
  geometry.setAttribute('surfaceFinish',new BufferAttribute(finish,2));
  return geometry;
}

function surface(geometry:BufferGeometry,style:number){
  const n=geometry.getAttribute('position').count;
  geometry.deleteAttribute('uv');
  geometry.setAttribute('surfaceStyle',new Float32BufferAttribute(new Float32Array(n).fill(style),1));
  return addFinish(geometry);
}

function wheelSpoke(gauge:number){
  const geometry=new BufferGeometry();
  geometry.setIndex([0,1,3,0,3,2,0,4,1,1,4,5,2,3,4,3,5,4,0,2,4,1,5,3]);
  geometry.setAttribute('position',new Float32BufferAttribute([
    .011,.071,-.021,.011,.071,.017,.002,.224,gauge-.012,.002,.224,gauge+.012,
    -.017,.157,-.016,-.017,.146,.018,
  ],3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Original CC0 street-car fittings, merged into the curved existing shell. */
export function parkedCarGeometry(kind:BodyKind,detailed=true,rich=false){
  const pickup=kind==='Pickup';
  const style=shapeFor(kind);
  const {width,length,belt}=style;
  const parts=[addFinish(rich?(pickup?createSmoothPickupShell():createSmoothVehicleShell(pickup?'Wagon':kind)):
    pickup?createCompactPickupShell(detailed):
    detailed?createCurbVehicleShell(kind):createCompactVehicleShell(kind))];
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,s:number,turn=0)=>
    parts.push(surface(new BoxGeometry(w,h,d).rotateY(turn).translate(x,y,z),s));
  const fascia=(x:number,front:boolean)=>vehicleFasciaDepth(pickup?'Wagon':kind,x,front);
  const corner=width*.328;
  const center=width*.489;
  box(width*.62,.13,.045,0,belt-.32,fascia(0,true)+.005,4);
  if(detailed)for(let i=-1;i<=1;i++)box(width*.168,.015,.03,i*.34,belt-.31,fascia(i*.34,true)+.029,3);
  box(.30,.105,.023,0,belt-.305,fascia(0,false)-.019,4);
  if(detailed)box(.253,.070,.013,0,belt-.306,fascia(0,false)-.035,3);
  box(width*.74,.052,.041,0,belt-.334,fascia(0,false)+.003,2);
  if(pickup){
    // The lower-polygon model carries a dark ribbed load bed between raised
    // painted sides, so it remains identifiable from along the road or above.
    parts.push(surface(new PlaneGeometry(width*.69,1.30).rotateX(-Math.PI/2).translate(0,belt+.056,-1.425),8));
    for(const side of [-1,1])box(.098,.15,1.39,side*width*.374,belt+.066,-1.44,0);
    box(width*.805,.139,.079,0,belt+.071,-2.14,0);
    if(detailed)for(const x of [-.49,-.29,-.10,.10,.29,.49])box(.031,.007,1.235,x,belt+.061,-1.44,2);
  }
  // Bumper valances: a dark lower fascia front and rear reads as a separate bumper bar under the
  // painted body, and a body-coloured lip breaks the rear profile (spoiler / hatch / ducktail).
  box(width*.80,.115,.075,0,belt-.50,fascia(0,true)-.012,8);
  box(width*.84,.125,.085,0,belt-.49,fascia(0,false)+.004,8);
  if(!pickup)box(.62,.032,.02,0,belt-.02,style.deck+.02,6);
  if(kind==='Sprint'||kind==='GT')box(width*.64,.04,.20,0,belt+(kind==='GT'?.075:.055),style.deck+.10,0);
  if(kind==='Wagon'||kind==='Courier')box(width*.58,.045,.16,0,style.roof-.075,style.rear+.07,0);
  if(pickup){
    // Tailgate: a dark handle recess, a stamped midline and a chrome step bumper under it.
    box(.30,.045,.03,0,belt+.07,-2.20,9);
    box(width*.70,.014,.012,0,belt+.02,-2.185,9);
    box(width*.80,.085,.105,0,belt-.30,-2.20,3);
  }
  for(const side of [-1,1]){
    const turn=side*.13;
    const lensX=side*corner;
    if(detailed)box(.51,.124,.06,lensX,belt-.225,fascia(lensX,true)-.012,4,turn);
    box(.394,.067,.043,lensX,belt-.218,fascia(lensX,true)+.02,5,turn);
    if(detailed)box(.434,.102,.065,lensX,belt-.224,fascia(lensX,false)+.017,4,-turn);
    box(.39,.050,.041,lensX,belt-.203,fascia(lensX,false)-.019,6,-turn);
    if(detailed){
      box(.25,.024,.033,lensX,belt-.247,fascia(lensX,false)-.015,6,-turn);
      box(.066,.041,.043,side*width*.441,belt-.22,fascia(lensX,true)-.031,7,turn);
    }
    box(.19,.091,.155,side*width*.501,belt+.076,style.front+.15,0,side*.20);
    // Dark door pulls and a roof rail read as short bold lines on the paint at street distance.
    for(const z of pickup?[.5]:[.5,-.3])box(.05,.045,.17,side*width*.481,belt-.19,z,9);
    if(kind==='Wagon')box(.06,.065,1.55,side*width*.36,style.roof+.02,-.55,3);
    if(detailed){
      box(.139,.064,.021,side*width*.505,belt+.077,style.front+.069,3,side*.20);
      box(.016,.018,.139,side*width*.505,belt-.084,.29,3);
      box(.016,.018,.139,side*width*.505,belt-.084,-.68,3);
    }
    // Tread shoulders are bevelled under the slightly recessed hub. Rib/wheel
    // sections remain round when a camera is close to the curb.
    const tread=detailed?[new Vector2(.234,-.112),new Vector2(.326,-.119),new Vector2(.351,-.074),
      new Vector2(.351,.074),new Vector2(.326,.119),new Vector2(.234,.112)]:
      [new Vector2(.241,-.111),new Vector2(.346,-.081),new Vector2(.346,.081),new Vector2(.241,.111)];
    for(const axle of [-length*.306,length*.306]){
      if(rich){
        parts.push(archLiner(side,center,axle));
        parts.push(surface(new RingGeometry(.245,.316,detailed?16:10).rotateY(side*Math.PI/2)
          .translate(side*(center+.1215),.352,axle),13));
      }
      parts.push(surface(new LatheGeometry(tread,detailed?12:rich?9:7).rotateZ(Math.PI/2).translate(side*center,.352,axle),2));
      parts.push(surface(new CylinderGeometry(.225,.225,.028,detailed?10:rich?9:7).rotateZ(Math.PI/2)
        .translate(side*(center+.101),.351,axle),detailed?4:3));
      if(!detailed)continue;
      parts.push(surface(new CylinderGeometry(.073,.073,.030,8).rotateZ(Math.PI/2)
        .translate(side*(center+.128),.351,axle),3));
      for(let i=0;i<5;i++){
        const angle=i*2*Math.PI/5;
        const spoke=wheelSpoke((kind==='Courier'?.037:kind==='Wagon'?-.024:.018)*side)
          .rotateY(side<0?Math.PI:0).rotateX(angle).translate(side*(center+.118),.351,axle);
        parts.push(surface(spoke,3));
      }
      const lip=[new Vector2(.212,-.009),new Vector2(.231,-.007),new Vector2(.241,.006),new Vector2(.235,.015)];
      parts.push(surface(new LatheGeometry(lip,12).rotateZ(side*Math.PI/2)
        .translate(side*(center+.109),.351,axle),3));
    }
  }
  const geometry=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function parkedFinish(rich=false){
  const material=new MeshPhysicalMaterial({color:0xffffff,roughness:.33,metalness:.18,
    clearcoat:.68,clearcoatRoughness:.13,envMapIntensity:.55});
  material.name='Replica parked coachwork, glazing and lamps';
  material.customProgramCacheKey=()=> rich?'replica-parked-finish-v11-cabin':'replica-parked-finish-v7';
  material.onBeforeCompile=shader=>{
    shader.uniforms.parkedSunDirection=sunState.direction;
    shader.uniforms.parkedSunColor=sunState.color;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float surfaceStyle;
      attribute vec2 surfaceFinish;
      varying float vParkedFinish;
      varying vec2 vParkedSurface;
      varying vec3 vParkedLocal;
      ${rich?cabinGlassVertexHeader:''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vParkedFinish = surfaceStyle;
        vParkedSurface = surfaceFinish;
        vParkedLocal = position;
        ${rich?cabinGlassVertex:''}`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec3 parkedSunDirection;
      uniform vec3 parkedSunColor;
      varying float vParkedFinish;
      varying vec2 vParkedSurface;
      varying vec3 vParkedLocal;
      ${rich?cabinGlassFragment:''}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float parkedGlass = 1.0 - step(.5, abs(vParkedFinish - 1.0));
        float parkedTire = 1.0 - step(.5, abs(vParkedFinish - 2.0));
        float parkedRim = 1.0 - step(.5, abs(vParkedFinish - 3.0));
        float parkedGrille = 1.0 - step(.5, abs(vParkedFinish - 4.0));
        float parkedLens = 1.0 - step(.5, abs(vParkedFinish - 5.0));
        float parkedTail = 1.0 - step(.5, abs(vParkedFinish - 6.0));
        float parkedAmber = 1.0 - step(.5, abs(vParkedFinish - 7.0));
        float parkedTrim = 1.0 - step(.5, abs(vParkedFinish - 8.0));
        float parkedGap = 1.0 - step(.5, abs(vParkedFinish - 9.0));
        float parkedPlate = 1.0 - step(.5, abs(vParkedFinish - 10.0));
        float parkedMirror = 1.0 - step(.5, abs(vParkedFinish - 11.0));
        float parkedAccent = 1.0 - step(.5, abs(vParkedFinish - 12.0));
        float parkedRotor = 1.0 - step(.5, abs(vParkedFinish - 13.0));
        float parkedPaint = 1.0 - step(.5, abs(vParkedFinish));
        float parkedSide = smoothstep(.78,.94,abs(vParkedLocal.x));
        float parkedDoorHeight = smoothstep(.42,.53,vParkedLocal.y)*(1.0-smoothstep(.91,.99,vParkedLocal.y));
        float parkedPanel = min(abs(vParkedLocal.z + .15), min(
          abs(vParkedLocal.z - (.68 + .05*sin(vParkedLocal.y*8.0))),
          abs(vParkedLocal.z + (1.02 - .07*sin(vParkedLocal.y*10.0)))));
        float parkedJoint = (1.0-smoothstep(.004,.016,parkedPanel))*parkedSide*parkedPaint*parkedDoorHeight*(1.0-vParkedSurface.y);
        float parkedRocker = (1.0-smoothstep(.012,.052,abs(vParkedLocal.y-.435)))*parkedSide;
        vec2 parkedGrillePattern = abs(fract(vParkedLocal.xy * vec2(29.0,37.0))-.5);
        float parkedMesh = smoothstep(.15,.31,max(parkedGrillePattern.x,parkedGrillePattern.y));
        float parkedLampCells = sin(vParkedLocal.x*98.0)*sin(vParkedLocal.y*58.0);
        // Wheel wells: the cut-out and a flare band round it go near-black so every tyre sits in a
        // visible dark arch, and tinted glass varies car to car by hashing the instance paint.
        float parkedArch = length(vec2(abs(vParkedLocal.z) - 1.345, vParkedLocal.y - .352));
        float parkedWell = (1.0 - smoothstep(.43,.50,parkedArch)) * smoothstep(.45,.62,abs(vParkedLocal.x)) * parkedPaint;
        float parkedFlare = (1.0 - smoothstep(.50,.60,parkedArch)) * parkedSide * parkedPaint;
        diffuseColor.rgb *= (1.0 - .47*parkedJoint - .13*parkedRocker*parkedPaint) * (1.0 - .62*parkedFlare);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012,.012,.014), parkedWell);
        #ifdef USE_INSTANCING_COLOR
          float parkedStyleHash = fract(dot(vColor.rgb, vec3(3.91,5.27,11.3)) * 7.0);
        #else
          float parkedStyleHash = .0;
        #endif
        // Contrast roof on a minority of cars, dark lower cladding on another group, and a hood/trunk
        // value step so the paint is not one flat colour across every panel.
        float parkedRoofTop = smoothstep(1.28,1.36,vParkedLocal.y) * parkedPaint * step(.80, parkedStyleHash);
        float parkedCladding = (1.0 - smoothstep(.50,.58,vParkedLocal.y)) * parkedPaint * step(.45,parkedStyleHash) * step(parkedStyleHash,.60);
        float parkedDeckTone = smoothstep(.2,.9,abs(vParkedLocal.z)) * (1.0 - smoothstep(.82,.98,vParkedLocal.y)) * parkedPaint;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.025,.027,.03), max(parkedRoofTop, parkedCladding*.85));
        diffuseColor.rgb *= 1.0 + .07 * parkedDeckTone * (1.0 - parkedRoofTop);
        #ifdef USE_INSTANCING_COLOR
          float parkedTintHash = fract(dot(vColor.rgb, vec3(7.13,13.37,3.71)) * 3.0);
        #else
          float parkedTintHash = .5;
        #endif
        vec3 glassTint = mix(vec3(.021,.032,.038),vec3(.011,.018,.022),vParkedSurface.y);
        glassTint *= mix(.55, 1.9, parkedTintHash) * mix(vec3(1.0), vec3(.7,1.0,1.25), step(.7, parkedTintHash));
        diffuseColor.rgb = mix(diffuseColor.rgb, glassTint, parkedGlass);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.028,.031,.035), parkedTire);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.56,.57), parkedRim);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.037,.041,.047)*(.53+.47*parkedMesh), parkedGrille);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.61,.66)*(.88+.12*parkedLampCells), parkedLens);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.45,.036,.026)*(.88+.12*parkedLampCells), parkedTail);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.56,.26,.055), parkedAmber);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.034,.036,.039), parkedTrim);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.011,.012,.014), parkedGap);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.55,.53), parkedPlate);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26,.35,.40), parkedMirror);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.080,.085,.091), parkedRotor);
        diffuseColor.rgb *= (1.0-.34*parkedAccent) * mix(.50,1.0,vParkedSurface.x);
        ${rich?`
        // Broad panel shading survives distance. Fine sidewall ribs blend out
        // before they can shimmer along a row of wheels.
        float parkedRib = abs(fract(vParkedLocal.x*42.0)-.5);
        float parkedRubberDetail = (1.0-smoothstep(.08,.28,fwidth(vParkedLocal.x)*42.0))
          *smoothstep(.74,.93,abs(vParkedLocal.x));
        diffuseColor.rgb *= 1.0 - .20*parkedPaint*(1.0-smoothstep(.34,.68,vParkedLocal.y));
        diffuseColor.rgb *= 1.0 - .16*parkedTire*parkedRubberDetail*smoothstep(.24,.42,parkedRib);
        `:''}
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - .16 * parkedGlass - .18 * parkedLens
          - .19 * parkedMirror + .51 * parkedTire + .28 * parkedGrille + .14 * parkedRim
          + .37 * (parkedTrim + parkedRotor), .10, .94);
      `)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor = clamp(metalnessFactor + .50 * parkedRim
          - .16 * (parkedGlass + parkedGrille + parkedTire), .0, .7);
      `)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= parkedPaint + parkedAccent + parkedGlass + .30*parkedRim +
            .22*(parkedLens + parkedTail + parkedMirror);
        #endif
        ${rich?`
        // The same flake, wash swirls and low scuffing as driven cars.
        if (parkedPaint > .5) {
          float parkedFoot = max(length(dFdx(vParkedLocal)), length(dFdy(vParkedLocal)));
          float flakeNear = 1.0 - smoothstep(.004,.014,parkedFoot);
          float flake = fract(sin(dot(floor(vParkedLocal/.006),vec3(127.1,311.7,74.7)))*43758.5453) - .5;
          material.diffuseColor *= 1.0 + flake*.12*flakeNear;
          material.roughness = clamp(material.roughness + flake*.14*flakeNear,.06,1.0);
          float swirl = abs(fract(dot(vParkedLocal,vec3(61.0,47.0,23.0))
            + sin(vParkedLocal.z*9.0+vParkedLocal.y*13.0)*1.7) - .5);
          float scratch = (1.0-smoothstep(.0,.09,swirl)) * (1.0-smoothstep(.006,.026,parkedFoot))
            * smoothstep(.1,.8,sin(vParkedLocal.x*17.0+vParkedLocal.y*5.0)*sin(vParkedLocal.z*13.0-vParkedLocal.y*19.0));
          #ifdef USE_CLEARCOAT
            material.clearcoatRoughness = clamp(material.clearcoatRoughness + scratch*.2
              + .09*smoothstep(.75,.3,vParkedLocal.y),.0,1.0);
          #endif
        }`:''}
      `)
      .replace('#include <opaque_fragment>',`
        // A directional, horizon-weighted highlight still works on renderers
        // that skip PMREM probes. Actual light remains in the PBR light pass.
        vec3 parkedView = normalize(vViewPosition);
        vec3 parkedReflection = inverseTransformDirection(reflect(-parkedView, normal), viewMatrix);
        float parkedSky = smoothstep(-.13, .35, parkedReflection.y);
        float parkedRimLight = pow(1.0 - max(.0, dot(parkedView, normal)), 3.0);
        float parkedSun = pow(max(.0, dot(parkedSunDirection, parkedReflection)), 42.0);
        float parkedDay = smoothstep(-.10,.35,parkedSunDirection.y);
        float parkedSkyBand = 1.0-smoothstep(.014,.077,abs(parkedReflection.y-.11));
        vec3 parkedSkyLight = mix(vec3(.071,.081,.076),vec3(.26,.36,.46),parkedSky);
        // A cabin-facing ray has less sky in it than a grazing ray along the
        // gasket. On the authored glass this leaves room for the live probe.
        float parkedGlassSky = mix(1.0,.31+.43*parkedRimLight,vParkedSurface.y);
        float parkedCloud = smoothstep(.26,.70,
          sin(dot(parkedReflection,vec3(2.9,4.1,1.4)))*sin(dot(parkedReflection,vec3(4.0,2.2,-3.1))))
          *smoothstep(.06,.47,parkedReflection.y);
        outgoingLight += parkedSkyLight * parkedDay * (parkedGlass*parkedGlassSky*(.28+.36*parkedRimLight) +
          parkedPaint*(.049+.23*parkedRimLight) + parkedRim*.10 + parkedLens*.18);
        outgoingLight += parkedCloud*parkedDay*vec3(.33,.37,.40)*(.24*parkedGlass*parkedGlassSky+.032*parkedPaint);
        outgoingLight += vec3(.27,.32,.35)*parkedSkyBand*parkedDay*(.12*parkedGlass*parkedGlassSky+.069*parkedPaint);
        outgoingLight += parkedSunColor * parkedSun * parkedDay *
          (.30*parkedPaint + .42*parkedGlass*parkedGlassSky + .16*parkedRim);
        ${rich?`
        // Roadside trees are a lower, muted band in the reflection while
        // curved panes and paint can pick up the brighter upper sky.
        float parkedCanopy = smoothstep(-.20,.04,parkedReflection.y)
          * (1.0-smoothstep(.10,.29,parkedReflection.y));
        float parkedShoulder = exp(-pow((vParkedLocal.y-.80)/.055,2.0))
          * smoothstep(.55,.9,abs(vParkedLocal.x));
        outgoingLight *= 1.0 - parkedCanopy*parkedDay*(.18*parkedGlass+.09*parkedPaint);
        outgoingLight += parkedSkyLight*parkedDay*(parkedPaint*(.11*parkedShoulder+.08*parkedRimLight)
          + parkedGlass*parkedGlassSky*.18*parkedSky*parkedRimLight);
        if (parkedGlass > .5) {
          vec3 seatFabric = mix(vec3(.071,.078,.085),vec3(.24,.174,.122),parkedTintHash);
          vec3 cabin = cabinThroughGlass(seatFabric);
          float transmission = (1.0 - .83 * parkedRimLight) * (.65 + .35 * parkedDay);
          outgoingLight = mix(outgoingLight, cabin + outgoingLight*.59, transmission);
        }
        `:''}
        outgoingLight *= mix(1.0,.72+.20*parkedRimLight,parkedGlass*vParkedSurface.y);
        #include <opaque_fragment>
      `);
  };
  return material;
}

function contactShadows(count:number){
  const size=48, data=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){
    const x=Math.abs((i%size+.5)/size*2-1),z=Math.abs((Math.floor(i/size)+.5)/size*2-1);
    const body=Math.max(0,1-(x/.87)**4-(z/.92)**5)**2;
    const tires=Math.max(0,1-((x-.75)/.19)**2-((z-.543)/.16)**2)**2.2;
    data.fill(Math.round(Math.min(1,body*.52+tires*.62)*255),i*4,i*4+4);
  }
  const map=new DataTexture(data,size,size);
  map.minFilter=map.magFilter=LinearFilter;
  map.needsUpdate=true;
  const material=new MeshBasicMaterial({color:0x252421,alphaMap:map,opacity:.58,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const mesh=new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),material,count);
  mesh.name='Parked vehicle underbody shade';
  mesh.count=0;
  return mesh;
}

// Geometry is immutable across blocks. Paint, pose and leases remain per
// instance. Release the buffers only when the last resident owner leaves.
type ShellSet = {key:string; near?:BufferGeometry; medium:BufferGeometry; owners:number};
const shells = new Map<string,ShellSet>();
function acquireShells(kind:BodyKind, rich:boolean) {
  const key=kind+Number(rich);
  let set=shells.get(key);
  if(!set){
    set={key,medium:parkedCarGeometry(kind,false,rich),owners:0};
    shells.set(key,set);
  }
  set.owners++;
  return set;
}

type Cluster={
  mesh:InstancedMesh; actors:readonly ParkedAppearance[]; kind:BodyKind;
  compact:ShellSet; center:Vector3;
};

export function parkedGroundPose(actor:ParkedAppearance,width:number,length:number,support:GroundSupport){
  const {x,y,z,yaw}=actor,sin=Math.sin(yaw),cos=Math.cos(yaw);
  const track=width*.47,base=length*.306;
  const height=(a:number,b:number)=>support(x+cos*a+sin*b,z-sin*a+cos*b,y+.24)??NaN;
  const heights=[height(-track,-base),height(track,-base),height(-track,base),height(track,base)];
  // A few archive car bodies were registered above pavement by about 28 cm.
  // Accept that vertical correction while rejecting another deck or steep curb.
  if(heights.some(value=>!Number.isFinite(value)||value<y-.40||value>y+.24)||
    Math.max(...heights)-Math.min(...heights)>.37)return;
  const [leftBack,rightBack,leftFront,rightFront]=heights;
  const outward=new Vector3(cos,(rightBack+rightFront-leftBack-leftFront)/(4*track),-sin).normalize();
  const ahead=new Vector3(sin,(leftFront+rightFront-leftBack-rightBack)/(4*base),cos).normalize();
  const up=ahead.clone().cross(outward).normalize();
  ahead.crossVectors(outward,up);
  return new Matrix4().makeBasis(outward,up,ahead)
    .setPosition(x,heights.reduce((sum,value)=>sum+value,0)*.25-.004,z);
}

/** One instanced draw per body variant and small curb-side cluster. */
export class ReplicaParkedArtwork<T extends ParkedAppearance=ParkedActor> {
  readonly root=new Group();
  private readonly clusters:Cluster[]=[];
  private readonly compactSets=new Map<BodyKind,ShellSet>();
  private readonly finish=parkedFinish();
  private richFinish?:MeshPhysicalMaterial;
  private readonly richSets=new Map<BodyKind,ShellSet>();
  private readonly matrix=new Matrix4();
  private readonly tint=new Color();
  private readonly scale=new Vector3();
  private readonly curbBounds=new Sphere(new Vector3(),2.25);
  private readonly shadows: ReturnType<typeof contactShadows>;
  private readonly grounded=new Map<number,Matrix4>();
  private absent?:Pick<ReadonlySet<number>,'has'>;
  private closeActor?:ParkedAppearance;
  private closeMesh?:InstancedMesh;

  constructor(readonly actors:readonly T[],support?:GroundSupport){
    this.root.name='Parked car artwork';
    const buckets=new Map<string,{actors:ParkedAppearance[];kind:BodyKind}>();
    for(const actor of actors){
      if(support){
        const seed=actor.appearanceSeed??actor.id;
        const pose=parkedGroundPose(actor,1.72+(seed%5)*.026,4.12+(seed%4)*.062,support);
        if(pose)this.grounded.set(actor.id,pose);
      }
      const kind=parkedModelFor(actor);
      const key=`${kind}:${Math.floor(actor.x/clusterSide)}:${Math.floor(actor.z/clusterSide)}`;
      const bucket=buckets.get(key)??{actors:[],kind};
      bucket.actors.push(actor);
      buckets.set(key,bucket);
    }
    for(const kind of variants){
      const sets=[...buckets.values()].filter(bucket=>bucket.kind===kind);
      if(!sets.length)continue;
      const set=acquireShells(kind,false);
      this.compactSets.set(kind,set);
      for(const {actors} of sets){
        const mesh=new InstancedMesh(set.medium,this.finish,actors.length);
        const center=new Vector3();
        for(const actor of actors){center.x+=actor.x;center.y+=actor.y;center.z+=actor.z;}
        center.multiplyScalar(1/actors.length);
        mesh.name=`Parked ${kind}`;
        mesh.matrixAutoUpdate=false;
        // Ground shade is unchanged and the small parked props do not add
        // hundreds of instances to an aerial cascade shadow pass.
        mesh.receiveShadow=true;
        this.root.add(mesh);
        this.clusters.push({actors,kind,mesh,compact:set,center});
      }
    }
    this.shadows=contactShadows(actors.length);
    this.root.add(new Group().add(this.shadows));
  }

  update(absent:Pick<ReadonlySet<number>,'has'>,visible:boolean){
    this.absent=absent;
    this.root.visible=visible;
    if(!visible)return;
    if(this.closeActor&&absent.has(this.closeActor.id))this.closeActor=undefined;
    if(this.closeMesh)this.closeMesh.count=0;
    this.shadows.count=0;
    for(const {mesh,actors,kind} of this.clusters){
      const shape=shapeFor(kind);
      let count=0;
      for(const actor of actors){
        if(absent.has(actor.id))continue;
        const seed=actor.appearanceSeed??actor.id;
        const length=actor.model?shape.length:4.12+(seed%4)*.062;
        const height=actor.model?1:((kind==='Wagon'||kind==='Pickup')?.98:1.01)*(.95+(seed*13%7)*.0167);
        const width=actor.model?shape.width:1.72+(seed%5)*.026;
        const parked=this.grounded.get(actor.id);
        if(parked)this.matrix.copy(parked);
        else this.matrix.makeRotationY(actor.yaw).setPosition(actor.x,actor.y-.014,actor.z);
        const y=this.matrix.elements[13];
        this.matrix.scale(this.scale.set(width/shape.width,height,length/shape.length));
        const close=actor===this.closeActor&&this.closeMesh;
        const body=close||mesh;
        const index=close?0:count++;
        if(close)close.count=1;
        body.setMatrixAt(index,this.matrix);
        this.tint.setHex(parkedAppearancePaint(actor));
        body.setColorAt(index,this.tint);
        if(parked)this.matrix.copy(parked);
        else this.matrix.makeRotationY(actor.yaw);
        this.matrix.scale(this.scale.set(width*1.29,1,length*1.126))
          .setPosition(actor.x,y+.030,actor.z);
        this.shadows.setMatrixAt(this.shadows.count++,this.matrix);
      }
      mesh.count=count;
      mesh.visible=count>0;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      if(count>0)mesh.computeBoundingSphere();
    }
    if(this.closeMesh){
      const mesh=this.closeMesh;
      mesh.visible=mesh.count>0;
      if(mesh.visible){
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        mesh.computeBoundingSphere();
      }
    }
    this.shadows.visible=this.shadows.count>0;
    this.shadows.instanceMatrix.needsUpdate=true;
    if(this.shadows.count)this.shadows.computeBoundingSphere();
  }

  private richSet(kind:BodyKind){
    let set=this.richSets.get(kind);
    if(!set){
      set=acquireShells(kind,true);
      this.richSets.set(kind,set);
    }
    return set;
  }

  /** One nearby car per resident tile can use the detailed body and glazing. */
  private showCloseCurb(x:number,y:number,z:number,material:MeshPhysicalMaterial,rich:boolean,frustum?:Frustum){
    const absent=this.absent;
    if(!absent)return;
    let nearest:ParkedAppearance|undefined,nearestDistance=closeCurbRange**2;
    let heldDistance=Infinity;
    if(rich){
      for(const actor of this.actors){
        const dy=y-actor.y;
        if(Math.abs(dy)>6||absent.has(actor.id))continue;
        const distance=(x-actor.x)**2+dy**2+(z-actor.z)**2;
        if(distance>=closeCurbHold**2||
          !detailedShells.get(parkedModelFor(actor))?.buildClose)continue;
        this.curbBounds.center.set(actor.x,actor.y+.79,actor.z);
        if(frustum&&!frustum.intersectsSphere(this.curbBounds))continue;
        if(actor===this.closeActor)heldDistance=distance;
        if(distance<nearestDistance){
          nearest=actor;
          nearestDistance=distance;
        }
      }
      if(this.closeActor&&heldDistance<closeCurbHold**2&&(!nearest||heldDistance<=nearestDistance*1.22))
        nearest=this.closeActor;
    }
    const entry=nearest&&detailedShells.get(parkedModelFor(nearest));
    if(nearest===this.closeActor&&(!nearest||entry?.close===this.closeMesh?.geometry))return;
    this.closeActor=nearest;
    if(entry){
      const geometry=entry.close??=entry.buildClose!();
      const mesh=this.closeMesh??=new InstancedMesh(geometry,material,1);
      if(!mesh.parent){
        mesh.name='Closest curbside car';
        mesh.receiveShadow=true;
        mesh.matrixAutoUpdate=false;
        this.root.add(mesh);
      }
      mesh.geometry=geometry;
    }
    // Move only the selected car out of the curb batch. Its color, chassis
    // transform and single contact shadow are written through the same path.
    this.update(absent,true);
  }

  view(x:number,y:number,z:number,frustum?:Frustum){
    if(!this.root.visible)return;
    const rich=richArtTier;
    const material=rich?(this.richFinish??=parkedFinish(true)):this.finish;
    const center=this.shadows.boundingSphere?.center;
    this.shadows.visible=this.shadows.count>0&&!!center&&Math.abs(y-center.y)<36;
    this.showCloseCurb(x,y,z,material,rich,frustum);
    for(const cluster of this.clusters){
      const {mesh,actors,kind,center}=cluster;
      const set=rich?this.richSet(kind):cluster.compact;
      if(mesh.material!==material)mesh.material=material;
      const dx=x-center.x,dy=y-center.y,dz=z-center.z;
      const entry=detailedShells.get(kind),rangeSquared=dx*dx+dy*dy+dz*dz;
      // Cars along the nearest part of the block receive the actual body,
      // wheels and trim. Flyovers and farther streets use the compact shells.
      const hold=entry?.geometry===mesh.geometry;
      const detailLimit=rich?(hold?67:55):(hold?36:31);
      const nearLimit=mesh.geometry===set.near?(rich?80:60):(rich?70:52);
      const detailSquared=detailLimit*detailLimit;
      const close=entry&&Math.abs(dy)<24&&(rangeSquared<detailSquared||(rangeSquared<(rich?82:48)**2&&
        actors.some(actor=>(x-actor.x)**2+(y-actor.y)**2+(z-actor.z)**2<detailSquared)));
      const selected=entry&&close?
        (entry.geometry??=entry.build()):rangeSquared<nearLimit*nearLimit?
          (set.near??=parkedCarGeometry(kind,true,rich)):set.medium;
      if(mesh.geometry!==selected)mesh.geometry=selected;
    }
  }

  dispose(){
    this.root.removeFromParent();
    this.closeMesh?.dispose();
    for(const {mesh} of this.clusters)mesh.dispose();
    for(const sets of [this.compactSets,this.richSets]){
      for(const set of sets.values()){
        if(--set.owners)continue;
        shells.delete(set.key);
        set.near?.dispose();
        set.medium.dispose();
      }
      sets.clear();
    }
    this.finish.dispose();
    this.richFinish?.dispose();
    this.shadows.dispose();
    this.shadows.geometry.dispose();
    this.shadows.material.alphaMap?.dispose();
    this.shadows.material.dispose();
  }
}
