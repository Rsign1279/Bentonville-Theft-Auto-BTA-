import RAPIER from '@dimforge/rapier3d-compat';
import {
  BoxGeometry, CanvasTexture, Color, Euler, Group, HemisphereLight, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, DoubleSide, DynamicDrawUsage,
  type Scene,
} from 'three';
import { REPLICA_ROOM_ORIGIN } from '../online/mapIdentity';
import type { WaterBody } from '../systems/waterBodies';
import type { Door } from './BentonvilleStream';
import type { OutdoorId, StationId } from './campuses';
import {
  planReplicaRoom, poolContains, poolDepth, poolHalfDepth, poolHalfWidth, poolSurface,
  replicaRoomTemplates, roomGround, roomTemplate, stairLandingZ, stairRise, type RoomBox, type RoomPerson,
  type RoomPlan, type RoomSign,
} from './replicaRoomPlans';
import { WorldMotion } from './worldMotion';

export const replicaRoomOrigin = REPLICA_ROOM_ORIGIN;
type Pose = { x: number; z: number; yaw: number };
type RoomInteraction = { kind: 'exit' } | { kind: 'room'; pose: Pose };
type RoomPortal = Pose & { label: string; radius: number; target: number };
type RoomActivity = { id: StationId | OutdoorId; prompt: string; x: number; z: number };

function roomActivity(plan: RoomPlan): RoomActivity | undefined {
  const w=plan.width*.5, d=plan.depth*.5;
  switch (plan.template) {
    case 'gym': case 'court': return {id:'hoops',prompt:'Take free throws',x:0,z:-d+5.45};
    case 'classroom': return {id:'study',prompt:'Review the classroom notes',x:0,z:-d+2.10};
    case 'lab': return {id:'tinker',prompt:'Build a science demonstration',x:0,z:-d+2.03};
    case 'stacks': case 'reading': return {id:'read',prompt:'Read from the library collection',x:0,z:d-2.7};
    case 'pool': return {id:'board',prompt:'Check the aquatics and community events board',x:-w+.85,z:d-1.45};
    case 'welcome': return {id:'board',prompt:'Check the community events board',x:-.55,z:-d+2.64};
    case 'gallery': case 'exhibit': return {id:'read',prompt:'Browse the exhibition guide',x:0,z:d-2.3};
    case 'discovery': return {id:'tinker',prompt:'Try the hands-on model',x:0,z:d-2.3};
  }
}
const returnToStreet = -1;

const ladders = [-1,1].flatMap(side => [-poolHalfDepth+1.15,poolHalfDepth-1.15].map(z => ({
  rungs: { x: replicaRoomOrigin+side*(poolHalfWidth-.23), z: replicaRoomOrigin+z },
  exit: { x: replicaRoomOrigin+side*(poolHalfWidth+.78), z: replicaRoomOrigin+z, yaw: side*Math.PI*.5 },
  deckHeight: 0,
})));

const indoorPool: WaterBody = {
  id: 'replicaWater', name: 'Community Center Pool', room: 'replica',
  surface: poolSurface, minDepth: poolDepth, maxDepth: poolDepth,
  shape: { kind: 'rect', x: replicaRoomOrigin, z: replicaRoomOrigin, halfWidth: poolHalfWidth, halfDepth: poolHalfDepth },
  ladders,
  exits: [...ladders.map(ladder => ladder.exit), { x: replicaRoomOrigin, z: replicaRoomOrigin+poolHalfDepth+.72, yaw: 0 }],
};

const transform = new Matrix4(), rotation = new Quaternion(), euler = new Euler(0,0,0,'YXZ');
const translation = new Vector3(), scale = new Vector3(), color = new Color();

function matrix(x: number, y: number, z: number, sx: number, sy: number, sz: number, pitch=0, yaw=0, roll=0) {
  return transform.compose(translation.set(x,y,z), rotation.setFromEuler(euler.set(pitch,yaw,roll)), scale.set(sx,sy,sz));
}

function orderRooms(door: Door) {
  const floor = door.entry[1];
  const lower: number[] = [], upper: number[] = [], stairs: number[] = [];
  door.rooms.forEach((row,index) => {
    const queue = roomTemplate(row[0]) === 'stairs' ? stairs : row[2] > floor+1.75 ? upper : lower;
    queue.push(index);
  });
  return [...lower,...stairs,...upper];
}

function roomLabel(key: string) {
  return replicaRoomTemplates[roomTemplate(key)][3];
}

function boxBatches(group: Group, geometry: BoxGeometry, boxes: readonly RoomBox[]) {
  const finishes = {
    surface: new MeshStandardMaterial({ color:0xffffff, roughness:.79 }),
    glass: new MeshStandardMaterial({ color:0xffffff, roughness:.28, metalness:.23, emissive:0x456378, emissiveIntensity:.14 }),
    light: new MeshBasicMaterial({ color:0xffffff }),
  };
  for (const [key,material] of Object.entries(finishes)) {
    const entries = boxes.filter(box => box.finish === key);
    if (!entries.length) { material.dispose(); continue; }
    const batch = new InstancedMesh(geometry,material,entries.length);
    batch.name = `Interior ${key}`;
    entries.forEach((box,i) => {
      batch.setMatrixAt(i,matrix(box.x,box.y,box.z,box.w,box.h,box.d,0,box.yaw));
      batch.setColorAt(i,color.set(box.tint));
    });
    batch.receiveShadow = true;
    batch.computeBoundingSphere();
    group.add(batch);
  }
}

function addContactShadows(group: Group, plan: RoomPlan) {
  if (plan.template === 'stairs') return;
  const targets=plan.boxes.filter(box=>box.solid&&box.y>.12&&box.y<1.3&&box.w>.22&&box.d>.22&&box.w<4.4&&box.d<3.7);
  if (!targets.length) return;
  const material=new ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      varying vec2 contact;
      void main(){
        contact=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }`,
    fragmentShader:`
      varying vec2 contact;
      void main(){
        vec2 edge=pow(abs(contact*2.0),vec2(3.6));
        float shade=1.0-smoothstep(.06,1.0,edge.x+edge.y);
        gl_FragColor=vec4(.075,.055,.04,shade*.36);
      }`,
  });
  const shadow=new InstancedMesh(new PlaneGeometry(1,1),material,targets.length);
  targets.forEach((box,index)=>shadow.setMatrixAt(index,
    matrix(box.x,.018,box.z,box.w+.31,box.d+.32,1,-Math.PI*.5,box.yaw)));
  shadow.computeBoundingSphere();
  shadow.renderOrder=1;
  group.add(shadow);
}

function addSigns(group: Group, signs: readonly RoomSign[]) {
  if (typeof document === 'undefined') return;
  for (const sign of signs) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#273539';
    ctx.fillRect(0,0,512,96);
    ctx.fillStyle = '#bd9a65';
    ctx.fillRect(16,18,6,60);
    ctx.fillStyle = '#f8edda';
    ctx.font = '600 36px system-ui';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign.text,40,48,450);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const badge = new Mesh(new PlaneGeometry(sign.width,sign.width*96/512),new MeshBasicMaterial({map}));
    badge.rotation.y = sign.face;
    badge.position.set(sign.x,sign.y,sign.z);
    group.add(badge);
  }
}

class RoomPeople {
  private readonly bodies: InstancedMesh<BoxGeometry,MeshStandardMaterial>;
  private readonly heads: InstancedMesh<SphereGeometry,MeshStandardMaterial>;
  private time = 0;

  constructor(group: Group, geometry: BoxGeometry, private readonly people: readonly RoomPerson[]) {
    this.bodies = new InstancedMesh(geometry,new MeshStandardMaterial({roughness:.94}),people.length*10);
    this.heads = new InstancedMesh(new SphereGeometry(.115,11,8),new MeshStandardMaterial({roughness:.87}),people.length);
    this.bodies.instanceMatrix.setUsage(DynamicDrawUsage);
    this.heads.instanceMatrix.setUsage(DynamicDrawUsage);
    group.add(this.bodies,this.heads);
    this.update(0);
    this.bodies.computeBoundingSphere();
    this.heads.computeBoundingSphere();
  }

  update(dt: number) {
    this.time += dt;
    this.people.forEach((person,i) => {
      const angle = person.face+Math.sin(this.time*.73+i)*.09;
      const c = Math.cos(angle), s = Math.sin(angle);
      const bob = Math.sin(this.time*2.19+i)*.019;
      let index = i*10;
      const part = (x: number,y: number,z: number,w: number,h: number,d: number,tint: number,pitch=0,roll=0) => {
        this.bodies.setMatrixAt(index,matrix(person.x+c*x+s*z,y+bob,person.z-s*x+c*z,w,h,d,pitch,angle,roll));
        this.bodies.setColorAt(index++,color.set(tint));
      };
      part(0,1.175,0,.35,.47,.22,person.shirt);
      part(0,1.425,0,.106,.12,.105,person.skin);
      for (const side of [-1,1]) {
        part(side*.096,.51,0,.145,.82,.17,0x454852);
        part(side*.097,.065,.05,.156,.12,.28,0x323438);
        const stretching = person.activity === 'stretch', reading = person.activity === 'read';
        const raise = stretching ? .2+.09*Math.sin(this.time*1.9+i) : reading ? .11 : 0;
        part(side*(stretching?.30:.21),1.13+raise,reading?.095:.015,.111,.41,.13,person.shirt,reading?-.60:0,stretching?side*1.12:side*.13);
        part(side*(stretching?.50:.23),.91+raise,reading?.23:.025,.09,.15,.098,person.skin,reading?-1.12:0,stretching?side*1.40:side*.10);
      }
      this.heads.setMatrixAt(i,matrix(person.x,1.58+bob,person.z,1,1.21,.97,0,angle));
      this.heads.setColorAt(i,color.set(person.skin));
    });
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    if(this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    if(this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
  }
}

function addPoolSurface(group: Group) {
  const water = new ShaderMaterial({
    side: DoubleSide, transparent:true, depthWrite:false,
    uniforms: {time:{value:0}},
    vertexShader: `
      varying vec2 surface;
      varying vec3 eye;
      void main(){
        surface=position.xy;
        vec4 p=modelViewMatrix*vec4(position,1.0);
        eye=cameraPosition-(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 surface;
      varying vec3 eye;
      uniform float time;
      void main(){
        float waves=sin(surface.x*2.4+sin(surface.y*.83+time*.7)+time*1.12);
        waves+=.49*cos(surface.y*3.1-surface.x*.62-time*.87);
        vec3 normal=normalize(vec3(.10*waves,1.0,.11*cos(surface.y+surface.x+time)));
        float rim=pow(1.0-clamp(abs(dot(normalize(eye),normal)),0.0,1.0),4.0);
        float glint=pow(max(.0,dot(normal,normalize(vec3(.2+.11*sin(time),.93,.3)))),48.0);
        vec3 hue=mix(vec3(.16,.57,.65),vec3(.57,.77,.80),rim);
        gl_FragColor=vec4(hue+glint*.13+waves*.027,.42+rim*.34);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const surface = new Mesh(new PlaneGeometry(poolHalfWidth*2,poolHalfDepth*2),water);
  surface.rotation.x = -Math.PI*.5;
  surface.position.y = poolSurface;
  surface.renderOrder = 3;
  group.add(surface);
  return water.uniforms.time;
}

function makePhysics(plan: RoomPlan) {
  const world = new RAPIER.World({x:0,y:0,z:0});
  for (const box of plan.boxes) {
    if (!box.solid) continue;
    const collider = RAPIER.ColliderDesc.cuboid(box.w*.5,box.h*.5,box.d*.5)
      .setTranslation(replicaRoomOrigin+box.x,box.y,replicaRoomOrigin+box.z)
      .setRotation({x:0,y:Math.sin(box.yaw*.5),z:0,w:Math.cos(box.yaw*.5)});
    world.createCollider(collider);
  }
  if (plan.template === 'stairs') {
    const x = replicaRoomOrigin, z = replicaRoomOrigin;
    const ascentStart = 2.05, ascentEnd = stairLandingZ()+.35;
    const halfHorizontal = (ascentStart-ascentEnd)*.5;
    const slope = Math.atan2(stairRise*.5,halfHorizontal);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.48,.025,halfHorizontal/Math.cos(slope))
      .setTranslation(x,stairRise*.5-.035,z+(ascentStart+ascentEnd)*.5)
      .setRotation({x:Math.sin(slope*.5),y:0,z:0,w:Math.cos(slope*.5)}));
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.48,.035,(ascentEnd+plan.depth*.5)*.5)
      .setTranslation(x,stairRise-.036,z+(ascentEnd-plan.depth*.5)*.5));
  }
  world.step();
  return world;
}

/** Runtime room assets exist for the occupied room only. World-space IDs and return
 * poses remain on the streamed exterior so existing saves and entrances keep working. */
export class ReplicaInteriors {
  active: Door | null = null;
  outside: Pose | null = null;
  roomIndex = 0;
  private order: number[] = [];
  private room: RoomPlan | null = null;
  private group: Group | null = null;
  private world: RAPIER.World | null = null;
  private motion: WorldMotion | null = null;
  private portals: RoomPortal[] = [];
  private activity: RoomActivity | undefined;
  private occupants: RoomPeople | null = null;
  private waveTime: { value: number } | null = null;

  constructor(private readonly scene: Scene) {}

  get label() { return this.room?.title ?? ''; }
  get poolBody() { return this.room?.template === 'pool' ? indoorPool : undefined; }

  open(door: Door, outside: Pose): Pose {
    this.close();
    this.active = door;
    this.outside = {...outside};
    this.order = orderRooms(door);
    return this.show(this.order[0] ?? 0);
  }

  close(): Pose | null {
    const outside = this.outside;
    this.release();
    this.active = null;
    this.outside = null;
    this.order = [];
    this.roomIndex = 0;
    return outside;
  }

  private release() {
    if (this.group) {
      this.scene.remove(this.group);
      const geometries = new Set<BoxGeometry | PlaneGeometry | SphereGeometry>();
      this.group.traverse(node => {
        if (node instanceof Mesh) {
          geometries.add(node.geometry);
          const material = node.material;
          if (material instanceof MeshBasicMaterial) material.map?.dispose();
          material.dispose();
        }
        if (node instanceof PointLight) node.dispose();
        if (node instanceof InstancedMesh) node.dispose();
      });
      geometries.forEach(geometry => geometry.dispose());
      this.group = null;
    }
    this.world?.free();
    this.world = this.motion = this.room = this.occupants = this.waveTime = null;
    this.portals = [];
    this.activity = undefined;
  }

  private show(index: number, fromUpper = false): Pose {
    this.release();
    const door = this.active!;
    const row = door.rooms[index];
    const west = door.id === 17412 || door.name?.includes('West High') === true;
    const room = planReplicaRoom(row?.[0] ?? 'micro',door.id,west);
    this.roomIndex = index;
    this.room = room;
    const group = new Group();
    group.name = `Replica interior ${door.id}: ${room.title}`;
    group.position.set(replicaRoomOrigin,0,replicaRoomOrigin);
    const geometry = new BoxGeometry(1,1,1);
    this.world = makePhysics(room);
    const motion = this.motion = new WorldMotion(this.world);
    const locate = (x: number,z: number,yaw: number) => {
      for (const [dx,dz] of [[0,0],[.28,0],[-.28,0],[0,.36],[0,-.36],[.50,0],[-.50,0],[0,-.68],[0,.62]]) {
        const u = x+dx, v = z+dz;
        const y = roomGround(room.template,u,v);
        if (Math.abs(u) <= room.width*.5-.34 && Math.abs(v) <= room.depth*.5-.34 &&
          (room.template !== 'pool' || !poolContains(u,v)) &&
          motion.canStand(replicaRoomOrigin+u,y,replicaRoomOrigin+v)) return { x:u,z:v,yaw };
      }
      return {x,z,yaw};
    };

    const d = room.depth*.5, w = room.width*.5;
    const narrow = w < 1.25;
    const position = this.order.indexOf(index);
    const previous = this.order[position-1];
    const next = this.order[position+1];
    const portals: RoomPortal[] = [];
    const addPortal = (x: number,z: number,y: number,target: number,label: string,radius: number) => {
      const spot = locate(x,z,Math.PI);
      portals.push({x:spot.x+replicaRoomOrigin,z:spot.z+replicaRoomOrigin,yaw:Math.PI,label,radius,target});
      const panelWidth = Math.min(.85,w*.57);
      const panelY = Math.min(room.height-.26,y+1.93);
      room.boxes.push({x,y:y+.84,z:z>.2?d-.045:-d+.045,w:panelWidth,h:1.67,d:.048,tint:0x52645b,yaw:0,solid:false,finish:'surface'});
      room.boxes.push({x:x+.27*panelWidth,y:y+.92,z:z>.2?d-.084:-d+.084,w:.096,h:.042,d:.033,tint:0xcdab70,yaw:0,solid:false,finish:'light'});
      room.signs.push({x,y:panelY,z:z>.2?d-.08:-d+.08,text:label,width:Math.min(w*.82,1.54),face:z>.2?Math.PI:0});
    };
    addPortal(0,d-.55,0,returnToStreet,'Return to the street',narrow?.36:.73);
    if (previous !== undefined) addPortal(narrow?0:-w*.68,narrow?-.12:d-.59,0,
      previous,roomLabel(door.rooms[previous][0]),narrow?.32:.70);
    if (next !== undefined) {
      const stairs = room.template === 'stairs';
      addPortal(stairs?0:narrow?0:w*.68,stairs?stairLandingZ():narrow?-d+.40:d-.59,stairs?stairRise:0,
        next,roomLabel(door.rooms[next][0]),narrow?.32:.73);
    }
    this.portals = portals;
    const activity=roomActivity(room);
    if(activity){
      const spot=locate(activity.x,activity.z,Math.PI);
      this.activity={...activity,x:spot.x+replicaRoomOrigin,z:spot.z+replicaRoomOrigin};
      room.boxes.push({x:spot.x,y:.021,z:spot.z,w:.50,h:.018,d:.50,tint:0xc79d6a,yaw:Math.PI*.25,solid:false,finish:'surface'});
      room.boxes.push({x:spot.x,y:.028,z:spot.z,w:.30,h:.019,d:.30,tint:room.accent,yaw:Math.PI*.25,solid:false,finish:'surface'});
    }

    boxBatches(group,geometry,room.boxes);
    addContactShadows(group,room);
    addSigns(group,room.signs);
    if (room.people.length) this.occupants = new RoomPeople(group,geometry,room.people);
    if (room.template === 'pool') this.waveTime = addPoolSurface(group);
    group.add(new HemisphereLight(0xeef3ff,0xb5a58d,1.0));
    const lamp = new PointLight(0xffedce,Math.min(55,w*d*.85),Math.max(7,w+d),1.8);
    lamp.position.set(0,room.height-.52,0); group.add(lamp);
    this.scene.add(group);
    this.group = group;
    const pose = locate(0,fromUpper?stairLandingZ()+.23:d-.60,fromUpper?0:Math.PI);
    return {x:replicaRoomOrigin+pose.x,z:replicaRoomOrigin+pose.z,yaw:pose.yaw};
  }

  private nearby(x: number,z: number) {
    if (!this.active) return;
    let closest: RoomPortal | undefined;
    let distance = Infinity;
    for (const portal of this.portals) {
      const candidate = Math.hypot(x-portal.x,z-portal.z);
      if (candidate <= portal.radius && candidate < distance) { closest = portal; distance = candidate; }
    }
    return closest;
  }

  prompt(x: number,z: number) { return this.nearby(x,z)?.label; }

  activityAt(x: number,z: number): Readonly<{ id: StationId | OutdoorId; prompt: string; where: string }> | undefined {
    const activity=this.activity;
    if (!activity||!this.active||Math.hypot(x-activity.x,z-activity.z)>1.05||this.nearby(x,z)) return;
    return {id:activity.id,prompt:activity.prompt,where:this.active.name??this.label};
  }

  interact(x: number,z: number): RoomInteraction | undefined {
    const portal = this.nearby(x,z);
    if (!portal) return;
    if (portal.target === returnToStreet) return {kind:'exit'};
    const fromUpper = this.active!.rooms[this.roomIndex][2] > this.active!.entry[1]+1.75 &&
      roomTemplate(this.active!.rooms[portal.target][0]) === 'stairs';
    return {kind:'room',pose:this.show(portal.target,fromUpper)};
  }

  groundAt(x: number,z: number) { return this.room ? roomGround(this.room.template,x-replicaRoomOrigin,z-replicaRoomOrigin) : 0; }

  canStand(x: number,z: number) {
    return this.motion?.canStand(x,this.groundAt(x,z),z) ?? false;
  }

  move(x: number,z: number,endX: number,endZ: number,jumpHeight=0,previousJumpHeight=jumpHeight) {
    if (!this.motion) return {x:endX,z:endZ,jumpHeight,hitHead:false};
    const y = this.groundAt(x,z), destination = this.groundAt(endX,endZ);
    // Do not drop the capsule along a slanted sweep as it crosses the lip into water.
    const enterBasin = this.room?.template === 'pool' && destination < y;
    const targetY = (enterBasin?y:destination)+jumpHeight;
    const motion = this.motion.moveActor(x,y+previousJumpHeight,z,endX,targetY,endZ);
    const ground = this.groundAt(motion.x,motion.z);
    return {x:motion.x,z:motion.z,jumpHeight:Math.max(0,motion.y-ground),
      hitHead:jumpHeight>previousJumpHeight&&motion.blocked&&motion.y<targetY-.024};
  }

  cameraFraction(x: number,y: number,z: number,endX: number,endY: number,endZ: number) {
    return this.motion?.cameraFraction(x,y,z,endX,endY,endZ) ?? 1;
  }

  swimFraction(x: number,y: number,z: number,endX: number,endY: number,endZ: number) {
    return this.motion?.swimFraction(x,y,z,endX,endY,endZ,[]) ?? 1;
  }

  poolAt(x: number,z: number) {
    if (!this.poolBody || !this.active) return;
    const u = x-replicaRoomOrigin, v = z-replicaRoomOrigin;
    if (!poolContains(u,v)) return;
    const [,ex,ey,ez,yaw] = this.active.rooms[this.roomIndex];
    const r = yaw-Math.PI, s = Math.sin(r), c = Math.cos(r);
    const localZ = v-(this.room!.depth*.5-.48);
    return {x:ex+c*u+s*localZ,z:ez-s*u+c*localZ,buildingId:this.active.id,offsetY:-ey};
  }

  update(dt: number) {
    this.occupants?.update(dt);
    if (this.waveTime) this.waveTime.value += dt;
  }
}
