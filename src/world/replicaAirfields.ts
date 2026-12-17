import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { aircraftFootprint } from '../entities/aircraftModel';
import { Vehicle } from '../entities/vehicle';
import type { FlightPose, FlightWorld } from '../systems/vehicleFlight';
import { xnaReserveStands } from '../entities/aircraftIdentity';
import { replicaNightLighting } from './replicaLighting';

type Stand = readonly [x:number,z:number,yaw:number,id:number,color:number,pilotTaxi?:number];
type Airfield = { id: string; name: string; x: number; z: number; stands: readonly Stand[] };

// The archive stops short of XNA. This separate, compact game airfield uses
// original scenery and a public location marker; its layout is fictional.
export const xnaApron = {
  x: -8240, z: 9180, surfaceY: 38,
  bounds: { minX: -8470, maxX: -8010, minZ: 9060, maxZ: 9300 },
} as const;

// Persisted aircraft keep their original ids. Appended stands have explicit
// identities so adding another airfield cannot move an existing save.
export const replicaAirfields: readonly Airfield[] = [
  { id: 'thaden', name: 'Thaden Field', x: -495, z: 1537,
    stands: [
      [-519,1537,0,2000,0x2e637d],[-495,1537,0,2001,0xb3743c],
      [-515,1520,Math.PI,2007,0xb84238,9],[-484,1520,Math.PI,2008,0x537faa],
      [-555,1542,0,2009,0x7f8e55],
    ] },
  { id: 'sugar-creek', name: 'Sugar Creek Airfield', x: 3598, z: -4574,
    stands: [[3581,-4574,Math.PI,2002,0x9e3e36],[3598,-4574,Math.PI,2003,0x4d7151,8]] },
  { id: 'xna', name: 'XNA Arcade Airfield', x: xnaApron.x, z: xnaApron.z,
    stands: [
      [-8300,9220,-Math.PI/2,2004,0x566d83],[-8275,9238,-Math.PI/2,2005,0xb99149],
      [-8250,9256,-Math.PI/2,2006,0x5a5674],
      ...xnaReserveStands.map(({x,z,yaw,id,color}):Stand=>[xnaApron.x+x,xnaApron.z+z,yaw,id,color,id===2011?9:undefined]),
    ] },
];

type AircraftSlot = { vehicle: Vehicle; stand: Stand; placed: boolean; taxiDistance: number; taxiDelay: number };
const clearance = .055;
const maximumTaxiSpeed = 1.55;
const standRange = 850;
const focusTravel = 64;

export class ReplicaAircraftFleet {
  private readonly slots: AircraftSlot[];
  private readonly nearbyStands: AircraftSlot[] = [];
  private readonly activePilots = new Set<AircraftSlot>();
  private focusX = Infinity;
  private focusZ = Infinity;
  private readonly from:FlightPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
  private readonly next:FlightPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};

  constructor(traffic: Vehicle[]) {
    this.slots = replicaAirfields.flatMap(field => field.stands).sort((a,b)=>a[3]-b[3]).map(stand => {
      const vehicle = new Vehicle(stand[3]);
      vehicle.kind = 'Plane';
      return { vehicle, stand, placed: false, taxiDistance: 0, taxiDelay: 0 };
    });
    traffic.push(...this.slots.map(slot => slot.vehicle));
  }

  find(id:number) { return this.slots.find(slot=>slot.vehicle.id===id)?.vehicle; }

  /** A claim can arrive before the field loads. Prevent a later stand from making a clone. */
  suppress(id:number) {
    const slot=this.slots.find(slot=>slot.vehicle.id===id);
    if(!slot)return false;
    const {vehicle}=slot;
    vehicle.active=vehicle.traffic=vehicle.occupied=vehicle.airborne=false;
    vehicle.speed=vehicle.vx=vehicle.vz=0;
    slot.placed=true;
    this.activePilots.delete(slot);
    return true;
  }

  releaseSuppressed(id:number) {
    const slot=this.slots.find(slot=>slot.vehicle.id===id);
    if(slot&&!slot.vehicle.active)slot.placed=false;
  }

  reset() {
    this.activePilots.clear();
    for (const slot of this.slots) {
      slot.vehicle.active = slot.vehicle.traffic = slot.vehicle.occupied = slot.vehicle.airborne = false;
      slot.placed = false;
    }
  }

  /** Only install stands against resident collision. Moved planes stay moved. */
  refresh(world: FlightWorld, focus?:Readonly<{x:number;z:number}>) {
    if (focus && (focus.x-this.focusX)**2+(focus.z-this.focusZ)**2>=focusTravel**2) {
      this.focusX=focus.x;this.focusZ=focus.z;
      this.nearbyStands.length=0;
      for (const slot of this.slots) {
        const [x,z]=slot.stand;
        // The extra reach guarantees the same candidates until we refresh the list.
        if ((x-focus.x)**2+(z-focus.z)**2<=(standRange+focusTravel)**2) this.nearbyStands.push(slot);
      }
    }
    for (const slot of focus ? this.nearbyStands : this.slots) {
      if (slot.placed) continue;
      const [x,z,yaw,,color,pilotTaxi]=slot.stand;
      // Every stand within the aircraft draw distance still becomes physical.
      if(focus&&(x-focus.x)**2+(z-focus.z)**2>standRange**2)continue;
      const aircraft=this.place(slot,x,z,yaw,color,world);
      if(aircraft&&pilotTaxi){
        aircraft.traffic=true;
        aircraft.streetOccupants=1;
        slot.taxiDistance=pilotTaxi;
        slot.taxiDelay=1.05;
        this.activePilots.add(slot);
      }
    }
  }

  /** Pilots roll a short surveyed apron lead at walking speed and wait at its end. */
  taxi(dt:number,world:FlightWorld,focus:Readonly<{x:number;z:number}>,reserved?:(vehicle:Vehicle)=>boolean){
    if(!this.activePilots.size)return;
    for(const slot of this.activePilots){
      const {vehicle}=slot;
      if(vehicle.takenFromStreet||slot.taxiDistance<=0){this.activePilots.delete(slot);continue}
      if(!vehicle.active||!vehicle.traffic||vehicle.occupied||vehicle.stealReserved||
        reserved?.(vehicle))continue;
      if((vehicle.x-focus.x)**2+(vehicle.z-focus.z)**2>42**2){
        vehicle.speed=vehicle.vx=vehicle.vz=0;
        continue;
      }
      slot.taxiDelay=Math.max(0,slot.taxiDelay-dt);
      if(slot.taxiDelay>0)continue;
      this.taxiStep(slot,dt,world);
    }
  }

  private taxiStep(slot:AircraftSlot,dt:number,world:FlightWorld){
    const {vehicle}=slot,{x,z,yaw,bodyHeight:y}=vehicle;
    const speed=Math.min(maximumTaxiSpeed,vehicle.speed+2.6*dt,Math.sqrt(slot.taxiDistance*5.2));
    const advance=Math.min(slot.taxiDistance,speed*dt);
    const dx=Math.sin(yaw),dz=Math.cos(yaw),nx=x+dx*advance,nz=z+dz*advance;
    const floor=world.loaded(nx,nz)?world.groundAt(nx,nz,y+.46):undefined;
    if(floor===undefined||Math.abs(floor+clearance-y)>.22||world.landable?.(nx,nz,floor)===false){
      vehicle.speed=vehicle.vx=vehicle.vz=0;
      return;
    }
    Object.assign(this.from,{x,y,z,yaw});
    Object.assign(this.next,{x:nx,y:floor+clearance,z:nz,yaw});
    if(world.sweep(vehicle,this.from,this.next)){
      vehicle.speed=vehicle.vx=vehicle.vz=0;
      return;
    }
    vehicle.x=nx;vehicle.z=nz;vehicle.bodyHeight=this.next.y;
    slot.taxiDistance=Math.max(0,slot.taxiDistance-advance);
    vehicle.speed=slot.taxiDistance>0?speed:0;
    vehicle.vx=dx*vehicle.speed;vehicle.vz=dz*vehicle.speed;
    vehicle.odometer+=advance;
  }

  /** Restore a saved aircraft in its existing fleet slot instead of cloning it. */
  restore(x: number, z: number, yaw: number, color: number, world: FlightWorld, id?: number) {
    const slot=this.slots.find(slot=>slot.vehicle.id===id)??this.slots.find(slot=>slot.stand[4]===color);
    if (!slot) return;
    const aircraft = this.place(slot, x, z, yaw, color, world);
    if (aircraft) aircraft.takenFromStreet = true;
    return aircraft;
  }

  private place(slot: AircraftSlot, x: number, z: number, yaw: number, color: number, world: FlightWorld) {
    if (!world.loaded(x, z)) return;
    const floor = world.groundAt(x, z, 200);
    if (floor === undefined || world.landable?.(x, z, floor) === false) return;
    const pose = { x, y: floor + clearance, z, yaw, pitch: 0, roll: 0 };
    const { vehicle } = slot;
    if (world.sweep(vehicle, pose, pose)) return;
    vehicle.place('Plane', x, z, yaw);
    vehicle.bodyHeight = pose.y;
    vehicle.color = color;
    slot.placed = true;
    return vehicle;
  }
}

type Primitive = readonly [x: number, y: number, z: number, width: number, height: number, length: number];
type AirfieldFinish = 'mown verge' | 'runway asphalt' | 'apron concrete';

function finishApron(material:MeshStandardMaterial,finish:AirfieldFinish){
  const regions={
    'mown verge':`float stripes=.96+.077*cos(p.x*.38+sin(p.y*.041)*.27);
      float dryGrass=(1.0-smoothstep(13.3,22.0,abs(p.y+39.0)))*.47;
      float erosion=smoothstep(.36,.77,grade)*smoothstep(.38,.70,aged);
      diffuseColor.rgb*=stripes*(.78+.28*grade+.19*wear+.19*aged);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.30,1.05,.72),dryGrass*.45+erosion*.20);`,
    'runway asphalt':`float y=p.y+39.0;
      float track=abs(abs(y)-2.64+.19*sin(p.x*.092));
      float rubber=1.0-smoothstep(.60,2.88,track);
      float touchdown=smoothstep(24.0,105.0,abs(p.x))*(1.0-smoothstep(155.0,192.0,abs(p.x)));
      float aggregate=.79+.20*grade+.19*wear;
      float crown=.90+.17*smoothstep(3.6,12.1,abs(y));
      float transverse=airfieldJoint(p.x+.24*sin(p.y*.68),24.1,.093);
      float longitudinal=airfieldJoint(y+1.7,4.8,.051);
      float paveTurn=smoothstep(.11,.41,abs(fract((p.x+34.)/72.)-.5));
      float repair=.13*airfieldHash(vec2(floor((p.x+34.)/72.),floor((y+1.)/8.7)))*paveTurn;
      float shoulder=smoothstep(13.8,15.1,abs(y));
      float brokenEdge=1.0-smoothstep(.12,.43+pixel*.3,abs(abs(y)-15.1-.12*aged));
      float seams=max(transverse,longitudinal);
      // Pass 33: discrete touchdown skid patches (dark rubber smears) in both touchdown zones, fading out as pixels grow.
      float skidZone=smoothstep(30.0,55.0,abs(p.x))*(1.0-smoothstep(125.0,170.0,abs(p.x)))*(1.0-smoothstep(5.0,9.0,abs(y)));
      float skidCell=airfieldHash(vec2(floor(p.x/7.0),floor((y+.6*sin(p.x*.2))/2.4)));
      float skid=smoothstep(.56,.86,skidCell)*skidZone*(1.0-smoothstep(.35,1.3,pixel));
      float skidMean=skidZone*.17*smoothstep(.35,1.3,pixel);
      diffuseColor.rgb*=crown*(aggregate+repair)*(1.0-rubber*touchdown*(.20+.47*aged))*(1.0-.34*seams)*(1.0-.36*skid-.30*skidMean);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.123,.117,.100)*(.91+.22*grade+.17*wear),shoulder);
      diffuseColor.rgb*=1.0-.22*brokenEdge;
      // Integrate the original 34 cm white edges over the pixel footprint.
      // A distant diagonal line otherwise turns into a string of white dots.
      float edgePosition=abs(abs(y)-13.1);
      float halfPixel=max(.020,fwidth(y)*.50);
      float paintWidth=max(0.0,min(.31,edgePosition+halfPixel)-max(-.31,edgePosition-halfPixel));
      float edgePaint=paintWidth/(2.0*halfPixel)*(1.0-smoothstep(189.25,189.75,abs(p.x)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.84,.77),edgePaint);`,
    'apron concrete':`vec2 slabs=(p+vec2(1.4,3.1))/vec2(6.2,7.5);
      vec2 slab=floor(slabs);
      float variation=airfieldHash(slab);
      float joint=max(airfieldJoint(p.x+1.4,6.2,.135),airfieldJoint(p.y+3.1,7.5,.123));
      float connector=(1.0-smoothstep(26.0,31.0,p.y))*(1.0-smoothstep(5.0,8.0,abs(p.x+111.0)));
      float taxiWear=max(connector,(1.0-smoothstep(2.2,5.8,abs(p.x+111.0+sin(p.y*.22)*1.6)))*.4);
      vec2 stainCenter=vec2(airfieldHash(slab+7.0),airfieldHash(slab.yx-4.0))*.48+.26;
      vec2 stain=(fract(slabs)-stainCenter)*vec2(1.95,2.9);
      float oil=(1.0-smoothstep(.06,.43,length(stain)))*smoothstep(.37,.94,variation);
      float earlyConcrete=(1.0-smoothstep(-38.0,-36.0,p.x))*(1.0-smoothstep(62.0,65.0,p.y));
      float terminalSection=smoothstep(33.0,35.0,p.x)*smoothstep(35.0,37.0,p.y);
      float asphaltEdge=max(abs(p.x-52.0)-11.0,abs(p.y-55.0)-16.0);
      float utilityRepair=1.0-smoothstep(-.14,.14+pixel*.72,asphaltEdge);
      float slabWear=.86+.055*variation+.13*grade+.15*wear+.10*aged;
      float replaced=step(.925,variation);
      vec3 firstSlabs=vec3(1.07,.99,.89);
      vec3 secondSlabs=vec3(.91,.98,1.02);
      vec3 concrete=diffuseColor.rgb*mix(secondSlabs,firstSlabs,earlyConcrete);
      concrete*=mix(vec3(1.0),vec3(.90,.94,.91),terminalSection*.84);
      concrete*=slabWear*(1.0-.43*joint-.22*taxiWear-.25*oil);
      concrete*=mix(vec3(1.0),vec3(1.06,1.04,1.02),replaced);
      float taxilane=(1.0-smoothstep(1.4,5.2,abs(p.y-28.0+.9*sin(p.x*.05))))*(1.0-smoothstep(36.0,52.0,p.x))*smoothstep(-118.0,-104.0,p.x);
      float tireTracks=taxilane*(.5+.5*sin(p.y*2.1))*.10;
      concrete*=1.0-tireTracks;
      float farJoint=max(airfieldJoint(p.x+1.4,24.8,.30+pixel*.55),airfieldJoint(p.y+3.1,30.0,.30+pixel*.55))*smoothstep(.12,1.6,pixel);
      concrete*=1.0-.20*farJoint;
      float edgeSeal=1.0-smoothstep(.12,.22+pixel*.5,abs(asphaltEdge));
      vec3 repair=vec3(.12,.127,.120)*(.84+.18*wear+.17*grade);
      diffuseColor.rgb=mix(concrete,repair,utilityRepair*.74)*(1.0-edgeSeal*.24);`,
  };
  material.customProgramCacheKey=()=>`replica-xna-finish-v7:${finish}`;
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec2 vAirfieldPosition;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vAirfieldPosition=(modelMatrix*instanceMatrix*vec4(transformed,1.0)).xz-vec2(${xnaApron.x.toFixed(1)},${xnaApron.z.toFixed(1)});`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec2 vAirfieldPosition;
        float airfieldHash(vec2 p){
          vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float airfieldJoint(float p,float span,float width){
          float edge=abs(fract(p/span+.5)-.5)*span;
          float pixel=max(.01,fwidth(p));
          return (1.0-smoothstep(width,width+pixel,edge))*min(1.0,width/pixel);
        }`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 p=vAirfieldPosition;
        float pixel=max(fwidth(p.x),fwidth(p.y));
        float grade=.5+.29*sin(p.x*.071+p.y*.083)+.18*sin(p.x*.137-p.y*.034);
        float wear=mix(.5,airfieldHash(floor(p*3.4)),1.0-smoothstep(.10,.49,pixel));
        float aged=.5+.27*sin(p.x*.42+p.y*.32)+.21*cos(p.x*.69-p.y*.48);
        ${regions[finish]}`);
  };
}

function shadeRunwayLamps(material:MeshStandardMaterial,surfaceY:number){
  material.customProgramCacheKey=()=> 'replica-xna-edge-light-twilight-v2';
  material.onBeforeCompile=shader=>{
    shader.uniforms.xnaRunwayNight=replicaNightLighting;
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform float xnaRunwayNight;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float fromAir=smoothstep(42.0,155.0,cameraPosition.y-${surfaceY.toFixed(2)});
        diffuseColor.rgb*=1.0-.05*fromAir*(1.0-xnaRunwayNight);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance*=mix(1.55,1.0,xnaRunwayNight);`);
  };
}

export function buildXnaApron(): Group {
  const group = new Group();
  group.name = 'Original XNA arcade airfield';
  const { x, z, surfaceY: y, bounds } = xnaApron;
  const geometry = new BoxGeometry();
  const matrix = new Matrix4();
  const fill = (color: number, pieces: readonly Primitive[], emissive = 0x000000, depth = 0, finish?:AirfieldFinish) => {
    // Use constant depth units to order paint above pavement without
    // pulling the sloped camera projection forward into parked planes.
    const material = new MeshStandardMaterial({ color, roughness: .93, emissive, emissiveIntensity: .35,
      polygonOffset:depth!==0,polygonOffsetUnits:depth });
    if(finish)finishApron(material,finish);
    const mesh = new InstancedMesh(geometry, material, pieces.length);
    for (const [index, [px, py, pz, width, height, length]] of pieces.entries()) {
      matrix.makeScale(width, height, length).setPosition(px, py, pz);
      mesh.setMatrixAt(index, matrix);
    }
    mesh.receiveShadow = true;
    group.add(mesh);
    return material;
  };

  // The continuous countryside mesh covers this lower fallback when it
  // streams in. The collision plane and playable runway stay at surfaceY.
  fill(0x75834e, [[x, y - 3.36, z, bounds.maxX - bounds.minX, 6, bounds.maxZ - bounds.minZ]],0,0,'mown verge');
  fill(0x535755, [[x, y + .004, z - 39, 401, .008, 35.8]],0,-4,'runway asphalt');
  fill(0x92958e, [[x - 29, y + .004, z + 57, 190, .008, 93], [x - 112, y + .004, z - 1, 18, .008, 45]],0,-4,'apron concrete');
  const white: Primitive[] = [], amber: Primitive[] = [], lamps: Primitive[] = [];
  for (let i = -9; i <= 9; i++) {
    if(Math.abs(i)<=8)white.push([x + i * 19, y + .012, z - 39, 8.2, .008, .44]);
    for (const side of [-1, 1]) lamps.push([x + i * 20, y + .027, z - 39 + side * 15.4, .34, .06, .34]);
  }
  for (const side of [-1, 1]) {
    for (const end of [-1,1]) {
      white.push([x+end*120, y+.012, z-39+side*6.2, 8.3, .008, 1.21]);
      white.push([x+end*72, y+.012, z-39+side*6.2, 4.3, .008, .53]);
      for(let bar=0;bar<4;bar++)
        white.push([x+end*185, y+.012, z-39+side*(2.5+bar*2.7), 10.1, .008, 1.01]);
    }
  }
  for (const [sx,sz,,id] of replicaAirfields[2].stands) {
    if(id>=xnaReserveStands[0].id)continue; // These stands have their own markings.
    amber.push([sx, y + .012, sz, aircraftFootprint.length + 3, .008, .2]);
    for (const offset of [-1, 1]) {
      amber.push([sx + 6, y + .012, sz + offset * 6.4, 4, .008, .2]);
      amber.push([sx + 8, y + .012, sz + offset * 4.4, .2, .008, 4]);
    }
  }
  // Pass 32: taxiway centerlines (runway connector and apron taxilane) and runway threshold numerals, in the existing paint draws.
  amber.push([x-112, y+.012, z+3.5, .42, .008, 49]);
  amber.push([x-58, y+.012, z+28, 108, .008, .42]);
  amber.push([x-112, y+.012, z-19.4, 14, .008, .3]);
  amber.push([x-112, y+.012, z-18.6, 14, .008, .3]);
  // Seven-segment numerals: "09" at the west end, "27" at the east end (glyph up points toward the runway centre).
  const segments: Record<string, string> = {'0':'abcdef','9':'abcdfg','2':'abdeg','7':'abc'};
  const numeral = (digit: string, end: -1 | 1, centre: number) => {
    const height = 10, width = 4.4, stroke = .9, mid = height / 2;
    const box = (u: number, v: number, uSpan: number, vSpan: number) =>
      white.push([x + end * (160 - v), y + .012, z - 39 - end * (centre + u), vSpan, .008, uSpan]);
    const seg = segments[digit];
    const upright = height / 2 - stroke / 2;
    if (seg.includes('a')) box(0, height - stroke / 2, width, stroke);
    if (seg.includes('d')) box(0, stroke / 2, width, stroke);
    if (seg.includes('g')) box(0, mid, width, stroke);
    if (seg.includes('f')) box(-width / 2 + stroke / 2, mid + height / 4, stroke, upright);
    if (seg.includes('b')) box(width / 2 - stroke / 2, mid + height / 4, stroke, upright);
    if (seg.includes('e')) box(-width / 2 + stroke / 2, mid - height / 4, stroke, upright);
    if (seg.includes('c')) box(width / 2 - stroke / 2, mid - height / 4, stroke, upright);
  };
  numeral('0', -1, -3.4); numeral('9', -1, 3.4);
  numeral('2', 1, -3.4); numeral('7', 1, 3.4);
  fill(0xdedbd1, white,0,-8);
  fill(0xe2b13c, amber,0,-8);
  const runwayLamps=fill(0xb4cad0, lamps, 0x7cc6dc);
  runwayLamps.name='XNA runway edge lights';
  shadeRunwayLamps(runwayLamps,y);
  return group;
}
