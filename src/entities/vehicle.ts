import {Input} from '../core/input';
import {clamp,angleDelta} from '../core/time';
import {SpatialHash} from '../core/spatial';
import type {Models} from './models';
import {drawBike,drawBikeSilhouette} from './bike';
import {drawAircraft} from './aircraftModel';
import {drawTransitBus,transitBusHalfLength,transitBusHalfWidth} from './transitBus';
import {bodyStyles,vehicleFasciaDepth,vehicleShellKinds,type VehicleShellKind} from './vehicleShells';
export {bodyStyles} from './vehicleShells';
// Indices 0-6 are the original fleet (story and tests pin some of them); later entries add everyday
// fleet colours: pearl white, graphite, silver, deep red, navy, forest and charcoal blue.
export const paints=[0xe8aa50,0x2c777c,0x9c5042,0x607766,0xe1dac3,0x546587,0xc68059,
  0xe9ebea,0x2d3033,0xa7acae,0x7b1f27,0x1f2e4d,0x2f4a3a,0x4a5560];
export const types=['Courier','Wagon','Sprint','GT'] as const;
export interface VehiclePose {
  alpha?: number;
  odometer?: number;
  x: number;
  z: number;
  yaw: number;
  bodyHeight: number;
  pitch: number;
  roll: number;
}

const sides = [-1, 1] as const;
type BodyStyle = {readonly [K in keyof typeof bodyStyles.Courier]: number};
type DecalSurface = {decalSurface?(kind: string): {halfWidth: number; roof: number} | undefined};
/** Decals keep their primitive boxes on a glb body, moved onto its paint surface. */
function glbDecalStyle(bodies: object, kind: string, style: BodyStyle): BodyStyle {
  const surface = (bodies as DecalSurface).decalSurface?.(kind);
  return surface && surface.halfWidth > 0 ? {...style, width: surface.halfWidth * 2 - .002, roof: surface.roof - .06} : style;
}
const isRefinedShell=(kind:string):kind is VehicleShellKind=>kind==='Pickup'||vehicleShellKinds.some(candidate=>candidate===kind);

// Order matches the decal presets after Plain. Coordinates are local to each surface.
const decalParts = [
  [
    {u: -.043, v: .05, w: .61, h: .055, angle: .12, tint: 0xedf4e8},
    {u: .038, v: -.049, w: .53, h: .048, angle: .12, tint: 0x2c5053},
  ],
  [
    {u: -.122, v: 0, w: .30, h: .067, angle: .62, tint: 0xf6eccb},
    {u: .123, v: -.011, w: .30, h: .067, angle: -.55, tint: 0x376452},
  ],
  [
    {u: 0, v: 0, w: .269, h: .269, angle: Math.PI / 4, tint: 0x383752},
    {u: 0, v: 0, w: .168, h: .168, angle: Math.PI / 4, tint: 0xffdc75},
  ],
] as const;

const gravity = 9.81;
const rotation = 2 * Math.PI;
const blend = (from: number, to: number, alpha: number) => from + (to - from) * alpha;
const blendSpin = (from: number, to: number, alpha: number) => from + angleDelta(from, to) * alpha;
const bikeWheelbase = 1.3;
const smooth = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const bikeDriveProfile = {top: 15, acceleration: 6, braking: 8.8, grip: .86} as const;
export const scooterDriveProfile = {top: 13, acceleration: 6.3, braking: 8.8, grip: .82} as const;

function drawScooter(m: Models, turn: number, spin: number, paint: number) {
  for (const end of sides) {
    const yaw = end === 1 ? turn : 0;
    const z = end * .65;
    m.part('wheel', 0, .34, z, .14, .31, .31, 0x252d2e, spin, yaw);
    m.part('wheel', 0, .34, z, .16, .15, .15, 0x72908b, spin, yaw);
  }
  m.part('box', 0, .42, -.11, .35, .13, .85, 0x364c4b);
  m.part('box', 0, .66, -.43, .42, .33, .48, paint, -.12);
  m.part('box', 0, .86, -.35, .28, .09, .39, 0x263432);
  m.part('box', 0, .65, .47, .36, .48, .21, paint, -.18, turn);
  m.part('box', 0, .91, .55, .095, .43, .11, 0x506c64, -.19, turn);
  m.part('box', 0, 1.08, .52, .58, .06, .095, 0x334a47, 0, turn);
  m.part('lamp', 0, .83, .60, .17, .08, .035, 0xe6f7cf, 0, turn);
  m.part('lamp', 0, .65, -.68, .14, .055, .028, 0xbf5c54);
}

export class Vehicle {
  x=0;z=0;yaw=0;vx=0;vz=0;speed=0;steer=0;roll=0;odometer=0;damage=0;impact=0;active=false;traffic=false;occupied=false;police=false;
  kind='Courier';color=paints[0];blink=0; cooldown=0;
  /** Equipped online cosmetics are render state. The factory color still belongs to the fleet. */
  paintOverride: number | null = null;
  decal = 0;
  /** Road night (0..1) seen by the last draw; the glb body lights its lamps from it. */
  lampNight = 0;
  bodyHeight = 0;
  airborne = false;
  pitch = 0;
  braking = false;
  reverseDrive = false;
  /** The electric step-through uses the bike contact shape and controls. */
  scooter = false;
  takenFromStreet = false;
  /** One traffic slot may represent several cars over a session. */
  placementGeneration=0;
  /** The active heist keeps the current actor and its physical position in place. */
  stealReserved=false;
  /** Authored traffic can override its default driver and passenger roster. */
  streetOccupants:number|undefined;
  /** The survey airframe identity is independent of a peer's temporary actor slot. */
  renderAircraftId:number|undefined;
  private driverExitAt = -Infinity;
  private openDoorSide:-1|1=-1;
  readonly wheelMotion = Array.from({length: 4}, () => ({
    travel: 0, angle: 0, spin: 0, lastTravel: 0, lastAngle: 0, lastSpin: 0,
  }));
  private pedal = 0;
  constructor(public readonly id:number){}
  place(kind:string,x:number,z:number,yaw:number){
    this.scooter=kind==='Scooter';
    this.kind=this.scooter?'Bike':kind;this.x=x;this.z=z;this.yaw=yaw;
    this.placementGeneration++;
    this.takenFromStreet=this.stealReserved=false;this.streetOccupants=this.renderAircraftId=undefined;
    this.clearDriverExit();
    this.airborne=false;
    this.paintOverride=null;this.decal=0;
    this.vx=this.vz=this.speed=this.steer=this.roll=this.damage=this.odometer=this.cooldown=this.impact=0;
    this.resetRideMotion();
    this.active=true;this.traffic=this.occupied=this.police=false;
    return this;
  }

  beginDriverExit(time:number,side:-1|1=-1){this.driverExitAt=time;this.openDoorSide=side}
  clearDriverExit(){this.driverExitAt=-Infinity;this.openDoorSide=-1}
  get doorSide(){return this.openDoorSide}
  doorAngle(time:number){
    if(this.driverExitAt===-Infinity)return 0;
    const elapsed=time-this.driverExitAt;
    if(elapsed<0||elapsed>=1.35)return 0;
    return 1.02*Math.min(elapsed/.16,1,(1.35-elapsed)/.40);
  }

  resetRideMotion() {
    this.pedal = this.bodyHeight = this.pitch = this.roll = this.steer = 0;
    this.braking = this.reverseDrive = false;
    for (const wheel of this.wheelMotion) {
      wheel.travel = wheel.angle = wheel.spin = wheel.lastTravel = wheel.lastAngle = wheel.lastSpin = 0;
    }
  }

  get radius(){return this.kind==='Bike'?.48:this.kind==='Bus'?transitBusHalfWidth:1.04}
  drive(dt:number,k:Input,wet:number){
    this.impact = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const {throttle, brake, steer, handbrake} = k.driving;
    const fwdX = Math.sin(this.yaw), fwdZ = Math.cos(this.yaw);
    const speed = this.vx * fwdX + this.vz * fwdZ;
    const lateral = this.vx * fwdZ - this.vz * fwdX;
    const condition = clamp(1 - this.damage / 110, 0, 1);
    const targetPedal = throttle - brake;
    this.pedal += (targetPedal - this.pedal) * smooth(13, dt);
    this.steer += (-steer - this.steer) * smooth(13, dt);

    const grip = (1 - wet * .33) * (handbrake ? .63 : 1);
    const rolling = .24 + .10 * Math.abs(speed) + .005 * speed * speed;
    const hardBrake = speed * this.pedal < -.3;
    const profile = this.scooter ? scooterDriveProfile : bikeDriveProfile;
    const maxSpeed = profile.top * (.40 + .60 * condition);
    const pedalling = (1 - .76 * clamp(speed / maxSpeed, 0, 1)) * clamp((maxSpeed - speed) / 1.4, 0, 1);
    const drive = this.damage >= 100 ? 0 : this.pedal < 0 ? this.pedal * 4.8 : this.pedal * profile.acceleration * pedalling;
    const acceleration = hardBrake ? this.pedal * profile.braking * grip : drive;
    const rollingStep = dt * (rolling + (handbrake ? 7.8 * grip : 0));
    const propelled = speed + dt * acceleration * (hardBrake ? 1 : condition);
    const forward = clamp(Math.sign(propelled) * Math.max(0, Math.abs(propelled) - rollingStep), -6.4, maxSpeed);

    const wheelAngle = this.steer * .56 / (1 + (Math.abs(forward) / 8) ** 1.55);
    const corneringLimit = gravity * grip * profile.grip / Math.max(1, Math.abs(forward));
    const turnRate = clamp(forward * Math.tan(wheelAngle) / bikeWheelbase, -corneringLimit, corneringLimit);
    const yawStep = turnRate * dt;
    this.yaw += yawStep;
    // Project the retained velocity into the turned frame before relaxing slip.
    const sinTurn = Math.sin(yawStep), cosTurn = Math.cos(yawStep);
    const across = lateral * cosTurn - forward * sinTurn;
    const sideways = across - clamp(across * smooth(12, dt), -gravity * grip * dt, gravity * grip * dt);
    this.speed = forward * cosTurn + lateral * sinTurn;
    this.reverseDrive = this.speed < 0 && drive < 0 && !hardBrake;
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    this.vx = sx * this.speed + cz * sideways;
    this.vz = cz * this.speed - sx * sideways;
    const targetLean = -clamp(Math.atan2(forward * turnRate, gravity), -.54, .54);
    this.roll += (targetLean - this.roll) * smooth(9, dt);
    this.pitch += (clamp(acceleration * -.013, -.08, .10) - this.pitch) * smooth(8, dt);
    const wheel = this.wheelMotion[0];
    wheel.lastAngle = wheel.angle;
    wheel.lastSpin = wheel.spin;
    wheel.angle = wheelAngle;
    wheel.spin = (wheel.spin + this.speed * dt / .36) % rotation;
    const d = Math.hypot(this.vx, this.vz) * dt;
    this.odometer += d;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  }

  collide(grid:SpatialHash){
    let impact = 0;
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    const length = this.kind === 'Bike' ? .65 : this.kind === 'Bus' ? transitBusHalfLength*.59 : 1.11;
    for (let pass = 0; pass < 2; pass++) {
      for (let end = -1; end <= 1; end++) {
        const px = this.x + sx * length * end, pz = this.z + cz * length * end;
        const q = grid.resolve(px, pz, this.radius);
        if (!q.hit) continue;
        // Derive the separation from this probe's correction. The shared
        // resolver's normal describes only its last obstacle in a corner.
        const dx = q.x - px, dz = q.z - pz, correction = Math.hypot(dx, dz);
        if (correction < 1e-7) continue;
        this.x += dx;
        this.z += dz;
        const nx = dx / correction, nz = dz / correction;
        const inward = this.vx * nx + this.vz * nz;
        if (inward >= 0) continue;
        impact = Math.max(impact, -inward);
        const bounce = inward < -2.5 ? 1.08 : 1;
        this.vx -= inward * nx * bounce;
        this.vz -= inward * nz * bounce;
      }
    }
    this.speed = this.vx * sx + this.vz * cz;
    this.crash(impact);
    return impact;
  }

  crash(intensity:number){if(intensity>3&&this.cooldown<=0){this.damage=Math.min(100,this.damage+(intensity-2)*1.65);this.impact=intensity;this.cooldown=.8}}
  steerTo(x:number,z:number,targetSpeed:number,dt:number){const diff=angleDelta(this.yaw,Math.atan2(x-this.x,z-this.z));this.yaw+=clamp(diff,-dt*1.8,dt*1.8);this.speed+=clamp(targetSpeed-this.speed,-dt*16,dt*9);
    this.vx=Math.sin(this.yaw)*this.speed;this.vz=Math.cos(this.yaw)*this.speed;this.x+=this.vx*dt;this.z+=this.vz*dt;this.odometer+=Math.abs(this.speed)*dt;
  }
  draw(m: Models, t: number, inside: boolean, pose: VehiclePose = this, simplified = false, fineTrim = true, cosmeticBoxReserve = 0) {
    if (!this.active) return;
    m.at(pose.x, pose.bodyHeight, pose.z, pose.yaw, pose.roll, pose.pitch);
    const alpha = pose.alpha ?? 1;
    if (this.kind === 'Plane') {
      drawAircraft(m, this.paintOverride ?? this.color, Math.abs(this.speed), t, simplified,
        this.occupied || this.airborne || this.traffic && Math.abs(this.speed)>.1, inside, this.renderAircraftId??this.id,
        this.doorAngle(t),this.doorSide);
      return;
    }
    if (this.kind === 'Bus') {
      drawTransitBus(m, this.paintOverride ?? this.color, inside, this.doorAngle(t), this.doorSide);
      return;
    }
    if (this.kind === 'Bike') {
      const wheel = this.wheelMotion[0];
      const angle=blend(wheel.lastAngle,wheel.angle,alpha),spin=blendSpin(wheel.lastSpin,wheel.spin,alpha);
      if(this.scooter)drawScooter(m,angle,spin,this.paintOverride??this.color);
      else drawBike(m,angle,spin,this.paintOverride);
      this.drawDecal(m, cosmeticBoxReserve);
      return;
    }
    const stockPatrol = this.kind === 'Patrol';
    const patrol = stockPatrol || this.police, wagon = this.kind === 'Wagon';
    const sprint = this.kind === 'Sprint', gt = this.kind === 'GT';
    const c = patrol ? wagon ? 0xe1ded2 : sprint ? 0xe4edf0 : 0xebe8db : this.paintOverride ?? this.color;
    const lower = patrol ? wagon ? 0x2a4653 : sprint ? 0x223544 : 0x263747 : c;
    const style = bodyStyles[this.kind as keyof typeof bodyStyles] ?? bodyStyles.Courier;
    const open = this.doorAngle(t), doorSide=this.doorSide;
    const bodies = m.vehicleBodies;
    if (bodies && !inside && (!open||doorSide===-1) && (!this.police || stockPatrol)) {
      this.lampNight = m.roadNight ?? 0;
      if (bodies.draw(this, pose, c, t)) {
        if (!patrol && this.decal) this.drawDecal(m, cosmeticBoxReserve, glbDecalStyle(bodies, this.kind, style));
        return;
      }
    }
    if(m.refinedActors&&!inside&&!open&&(!patrol||stockPatrol)&&!simplified&&!this.decal){
      const shellKind=isRefinedShell(this.kind)?this.kind:'Courier';
      if(m.refinedVehicle(shellKind,c,this.occupied,pose.x,pose.bodyHeight,pose.z)){
        this.drawRefined(m,pose,shellKind,c,alpha,t);
        return;
      }
    }
    if (!inside && !open && m.compactRoadBody?.(isRefinedShell(this.kind)?this.kind:'Courier',c,this.occupied)) {
      this.drawCompactRoadTrim(m, t, style, patrol, alpha, pose, cosmeticBoxReserve);
      if (!patrol) this.drawDecal(m, cosmeticBoxReserve, style);
      return;
    }
    if (simplified && !inside && !open) {
      this.drawSilhouette(m, t, style, c, lower, patrol);
      if (!patrol) this.drawDecal(m, cosmeticBoxReserve, style);
      return;
    }
    const {width, length, roof, belt, front, rear, screen, deck} = style;
    const optics = m.hasActorDetail?.(pose.x, pose.bodyHeight, pose.z, this.occupied ? 45 : 21) &&
      m.remaining('coachwork') >= 22 && m.remaining('glass') >= 8;
    const paint = optics ? 'coachwork' : 'shell', window = optics ? 'glass' : 'box';
    const trim = 0x30373a, rubber = 0x202527, alloy = 0xb9c0bf, paintGlass = optics ? 0x5f7479 : 0x47616a;
    const fineBody = optics && m.remaining('box') > cosmeticBoxReserve + 42;
    const fittings = fineTrim ? 'shell' : 'box';
    const night = m.roadNight, headlights = (night ?? 1) > .38;
    const end = length / 2, side = width / 2, midRoof = (front + rear) / 2;
    const hood = end - screen, trunk = end + deck;
    const dent = this.damage / 100;
    const hinge = front + .15, doorRear = Math.max(rear + .08, hinge - 1.02);

    m.part('shell', 0, .49, 0, width * .86, .27, length * .95, rubber);
    const panelY = (belt + .48) / 2, panelHeight = belt - .43;
    if (open && m.remaining(paint) >= 5) {
      m.part(paint, 0, panelY, (hinge + end) / 2, width, panelHeight, end - hinge, lower);
      m.part(paint, 0, panelY, (doorRear - end) / 2, width, panelHeight, doorRear + end, lower);
      m.part(paint, -doorSide*width*.13, panelY, (hinge + doorRear) / 2, width * .74, panelHeight, hinge - doorRear, lower);
      const doorLength=hinge-doorRear, sin=Math.sin(open), cos=Math.cos(open);
      const doorX=doorSide*(side+doorLength*.5*sin), doorZ=hinge-doorLength*.5*cos, doorYaw=-doorSide*open;
      m.part(paint, doorX, panelY, doorZ, .081, panelHeight, doorLength, lower, 0, doorYaw);
      m.part(window, doorX, (roof+belt)/2, doorZ, .028, (roof-belt)*.72, doorLength*.92, paintGlass, 0, doorYaw);
      m.part('box', doorX+doorSide*.041*cos, belt-.105, doorZ+.041*sin, .024, .042, .185, alloy, 0, doorYaw);
    } else m.part(paint, 0, panelY, 0, width, panelHeight, length, lower);
    m.part(paint, 0, belt - .04, screen + hood * .42 - .08 * dent, width * .94, .15, hood * .94 - .15 * dent, c, (gt || sprint ? .055 : .025) - dent * .07);
    m.part(paint, 0, belt - .005, deck - trunk * .46, width * .94, .13, trunk * 1.10, c, wagon ? -.02 : -.05);
    m.part(paint, 0, roof, midRoof, width * (wagon ? .83 : .78), .12, front - rear + .13, c);
    if (wagon) {
      for (const s of sides) m.part('shell', s * .67, roof + .091, midRoof, .092, .10, front - rear - .06, trim);
    }
    if (gt) m.part(paint, 0, belt + .089, -end + .17, width * .86, .091, .26, lower, -.10);
    if (sprint) m.part('shell', 0, belt + .094, deck - .13, width * .89, .076, .22, trim);
    m.part('shell', 0, .53, end - .04, width * .91, .16, .18, trim);
    m.part('shell', 0, .50, -end + .05, width * .94, .17, .22, trim);

    if (!inside) {
      m.segment(window, 0, belt + .018, screen - .025, 0, roof - .031, front + .015, width * .75, .034, paintGlass);
      m.segment(window, 0, belt + .024, deck + .02, 0, roof - .032, rear - .018, width * .74, .032, paintGlass);
      const angle = Math.atan2(roof - belt, rear - deck);
      m.part('box', 0, roof - .097, rear - .072, width * .65, .023, .025, 0x617b82, angle - Math.PI / 2);
    }

    for (const s of sides) {
      const x = side * s;
      const pillarTop = x * (wagon ? .82 : .77), pillarBottom = x * .91;
      m.segment(paint, pillarBottom, belt, screen, pillarTop, roof, front, .093, .10, c);
      m.segment(paint, pillarBottom, belt, deck, pillarTop, roof, rear, wagon ? .118 : .143, .10, c);
      m.segment('box', pillarBottom, belt, midRoof - .12, pillarTop, roof, midRoof - .11, .081, .076, trim);
      if (!inside) {
        const backWindow=open&&s===doorSide;
        const center=backWindow?(rear+doorRear)*.5:midRoof;
        const span=backWindow?doorRear-rear:front-rear;
        m.part(window, (pillarTop + pillarBottom) / 2 - s * .011, (roof + belt) / 2,
          center, .029, (roof - belt) * .94, span * .98, paintGlass, 0, 0, s * .22);
      }
      if(!open||s!==doorSide)m.part(fittings, x * .998, belt - .115, midRoof - .30, .036, .051, .217, alloy);
      m.part(optics ? paint : fittings, x * 1.045, belt + .083, screen - .235, .23, .115, .216, c, 0, -s * .14);
      m.part(window, x * 1.068, belt + .083, screen - .35, .16, .073, .013, 0x8dabb1, 0, -s * .14);
      m.part('box', x * .986, belt - .204, -.02, .024, .037, length * .83, patrol ? 0xeae7df : 0x849399);
      if (fineBody && (!open || s !== doorSide)) {
        m.part('box', x * 1.003, panelY + .042, doorRear, .010, panelHeight * .74, .014, trim);
        m.part('box', x * 1.003, panelY + .042, hinge, .010, panelHeight * .74, .014, trim);
      }
      if (fineBody && !inside) {
        m.part('box', s * width * .174, belt + (roof - belt) * .21, screen + (front - screen) * .18,
          width * .32, .017, .019, trim, .14, -s * .072, s * .039);
      }
      if (this.police && !stockPatrol && !inside && (!open || s !== doorSide)) {
        this.drawResponsePlacard(m, x, belt, wagon);
      }

      const lightX = x * (wagon ? .82 : .73);
      m.part('lamp', lightX, belt - .177, end - .055, .42, gt || sprint ? .070 : .108, .034,
        headlights ? 0xffecd3 : 0xc2d1cb, 0, s * .13);
      m.part('lamp', lightX + s * .20, belt - .198, end - .115, .095, .063, .023, 0xf7ad57, 0, s * .47);
      m.part(fittings, lightX, belt - .246, -end + .024, wagon ? .25 : .45, wagon ? .216 : .147, .11, trim);
      m.part('lamp', lightX, belt - .227, -end - .013, wagon ? .18 : .38, wagon ? .163 : .066, .038,
        this.braking ? 0xff4b38 : 0xa53229, 0, -s * .13);
      m.part('lamp', lightX, belt - .299, -end - .014, wagon ? .16 : .35, .033, .027,
        night === undefined ? 0xd98755 : this.reverseDrive ? 0xffefcf : 0xa2aeaa, 0, -s * .13);

      this.drawRoadWheels(m,pose,s,x,length,alpha);
    }

    m.part('shell', 0, belt - .222, end - .018, .90, .141, .089, trim);
    m.part('box', 0, belt - .220, end + .029, .75, .018, .010, alloy);
    if (gt || sprint) {
      m.part('lamp', 0, belt - .224, -end - .018, width * .69, .039, .028, this.braking ? 0xff422e : 0xb42d20);
    }
    m.part(fittings, 0, belt - .287, -end - .020, .50, .19, .043, rubber);
    m.part('box', 0, belt - .284, -end - .045, .38, .109, .012, 0xdccba4);
    m.part('box', .31, .430, -end - .032, .185, .060, .076, alloy);
    m.part('box', -.31, .430, -end - .032, .185, .060, .076, alloy);
    if (inside) {
      const wheel = this.wheelMotion[0];
      this.cockpit(m, width, belt, roof, screen, blend(wheel.lastAngle, wheel.angle, alpha));
    }
    if (patrol) {
      const on = Math.sin(t * 15 + this.id) > 0;
      const tray = stockPatrol ? .092 : wagon ? .073 : .046;
      const lampY = stockPatrol ? .157 : wagon ? .114 : .066;
      const lampHeight = stockPatrol ? .115 : wagon ? .046 : .024;
      m.part('shell', 0, roof + tray, -.12, 1.11, stockPatrol ? .075 : .037, .26, trim);
      m.part('lamp', .31, roof + lampY, -.12, .48, lampHeight, .21, on ? 0xff3d3a : 0x9d242d);
      m.part('lamp', -.31, roof + lampY, -.12, .48, lampHeight, .21, on ? 0x194dad : 0x66a8ff);
    }
    if (this.damage > 35) {
      m.part('box', .55, belt + .035, screen + .42, .34, .017, .56, 0x655952, .05, .27);
    }
    if (!inside && !patrol) this.drawDecal(m, cosmeticBoxReserve, style);
  }

  private drawRoadWheels(m:Models, pose:VehiclePose, side:number, x:number, length:number, alpha:number, refined=false) {
    for (const axle of sides) {
      const motion=this.wheelMotion[(axle===1?0:2)+(side===1?1:0)];
      const angle=blend(motion.lastAngle,motion.angle,alpha);
      const spin=this.occupied?blendSpin(motion.lastSpin,motion.spin,alpha):(pose.odometer??this.odometer)/.36;
      const wheelX=x*(refined?.944:.975),wheelY=.37+blend(motion.lastTravel,motion.travel,alpha),wheelZ=axle*length*.306;
      m.part('roadWheel',wheelX,wheelY,wheelZ,.248,.36,.36,0xffffff,spin*side,angle+(side<0?Math.PI:0));
      if(this.occupied){
        const tireX=Math.cos(angle)*side,tireZ=-Math.sin(angle)*side;
        for(let spoke=0;spoke<3;spoke++){
          m.part('box',wheelX+tireX*.154,wheelY,wheelZ+tireZ*.154,refined?.009:.015,
            refined?.306:.407,refined?.027:.036,0xb9c0bf,spin+spoke*Math.PI/3,angle);
        }
      }
    }
  }

  private drawRefined(m:Models, pose:VehiclePose, kind:VehicleShellKind, paint:number, alpha:number, time:number) {
    const {width,length,belt,roof,screen,front,rear}=bodyStyles[kind];
    const wagon=kind==='Wagon';
    const patrol=kind==='Patrol';
    const longLamp=kind==='GT'||kind==='Sprint';
    const end=length/2,half=width/2;
    const night=m.roadNight??0;
    const headlights=night>.38?0xffecd3:0xb6c1c0;
    const tail=this.braking?0xff432e:night>.38?0xd23124:0x792524;
    const reverse=this.reverseDrive?0xffebc7:0x9aa5a7;
    const dark=0x242c30, metal=0x87918f;
    for(const side of sides){
      const x=half*side;
      const mirrorZ=screen-.267;
      m.part('shell',x*.988,belt+.079,mirrorZ,.142,.083,.203,paint,0,-side*.1);
      m.part('box',x*1.003,belt+.081,mirrorZ-.103,.128,.054,.011,0x8ca1a7,0,-side*.1);
      m.part('box',x*.968,belt-.145,(front+rear)/2-.21,.014,.023,.16,metal);
      if(wagon)m.part('shell',x*.623,roof+.017,(front+rear)/2,.054,.046,front-rear-.32,0x313d3d);
      if(patrol){
        m.part('shell',x*.998,belt-.325,-.13,.024,.16,1.36,0x263747);
        m.part('box',x*1.013,belt-.259,-.13,.012,.026,1.34,0xe9dfc2);
        m.part('box',x*.983,belt-.175,-.21,.018,.055,.334,0x486078);
      }
      const lampX=x*(wagon?.725:.674);
      const faceZ=vehicleFasciaDepth(kind,lampX,true);
      m.part('shell',lampX,belt-.166,faceZ,.44,.106,.050,dark,0,side*.24);
      m.part('lamp',lampX,belt-.16,faceZ+.027,.401,.050,.025,headlights,0,side*.24);
      m.part('lamp',lampX*1.19,belt-.162,faceZ-.024,.087,.047,.023,0xd99c53,0,side*.38);
      const rearX=x*(wagon?.718:.673), rearZ=vehicleFasciaDepth(kind,rearX,false);
      m.part('shell',rearX,belt-.190,rearZ,.376,wagon?.146:.098,.064,dark,0,-side*.18);
      m.part('lamp',rearX,belt-.179,rearZ-.038,.344,wagon?.095:.047,.019,tail,0,-side*.18);
      m.part('lamp',rearX*.89,belt-.222,rearZ-.047,.136,.022,.015,reverse,0,-side*.18);
      if(longLamp)m.part('box',side*.66,.462,-end+.019,.105,.037,.077,metal);
      this.drawRoadWheels(m,pose,side,x,length,alpha,true);
    }
    if(longLamp)m.part('lamp',0,belt-.177,-end-.011,width*.47,.022,.024,tail);
    // Keep the ribs separately readable on the shaped grille and rear bumper.
    m.part('shell',0,belt-.262,end-.037,1.02,.136,.132,dark);
    for(const h of [.001,.043])m.part('box',0,belt-.298+h,end+.027,.84,.012,.012,metal);
    m.part('shell',0,belt-.420,-end+.049,width*.70,.087,.139,dark);
    m.part('box',0,belt-.275,-end-.014,.420,.118,.032,dark);
    m.part('box',0,belt-.274,-end-.033,.312,.078,.009,0xc3bdac);
    if(patrol){
      const on=Math.sin(time*15+this.id)>0;
      const barTrim=0x30373a;
      // The rounded roof sits below the stock tray at its mounting points.
      for(const side of sides)m.part('shell',side*.36,roof+.031,-.12,.108,.064,.156,barTrim);
      m.part('shell',0,roof+.092,-.12,1.11,.075,.26,barTrim);
      m.part('lamp',.31,roof+.157,-.12,.48,.115,.21,on?0xff3d3a:0x9d242d);
      m.part('lamp',-.31,roof+.157,-.12,.48,.115,.21,on?0x194dad:0x66a8ff);
    }
    if(this.damage>35)m.part('box',.4,belt+.01,screen+.155,.23,.012,.33,0x665d56);
  }

  drawBikeReduced(m: Models, cosmeticBoxReserve = 0) {
    if (!this.active || this.kind !== 'Bike') return;
    m.at(this.x, this.bodyHeight, this.z, this.yaw);
    drawBikeSilhouette(m, this.paintOverride);
    this.drawDecal(m, cosmeticBoxReserve);
  }

  private drawResponsePlacard(m:Models, x:number, belt:number, wagon:boolean) {
    const side=Math.sign(x), panel=x+side*.015, y=belt-.120, z=wagon?-.26:-.21;
    m.part('box',panel,y,z,.022,.133,wagon?.84:.69,0xe2e7df);
    m.part('box',panel+side*.012,y,z+.19,.014,.073,.073,0xc69d5a,Math.PI/4);
    m.part('box',panel+side*.012,y+.016,z-.075,.014,.022,.283,0x2c4d60);
    m.part('box',panel+side*.012,y-.020,z-.035,.014,.017,.208,0x527486);
  }

  private drawDecal(m: Models, reserve: number, style?: BodyStyle) {
    const parts = decalParts[this.decal - 1];
    if (!parts || m.remaining('box') < reserve + parts.length * sides.length) return;
    const panel = style ? style.width / 2 + .009 : .048;
    const scale = style ? 1 : .25;
    for (const side of sides) for (const [index, part] of parts.entries()) {
      const ahead = part.u * side * scale;
      const height = style ? style.belt - .152 : .56 + ahead * .13;
      m.part('box', side * (panel + .004 * index), height + part.v * scale, ahead,
        .008, part.h * scale, part.w * scale, part.tint, -part.angle * side - (style ? 0 : .13));
    }
    // The roof makes the mark visible from a chase camera when there is room in the batch.
    if (style && m.remaining('box') >= reserve + parts.length) {
      const center = (style.front + style.rear) / 2;
      for (const [index, part] of parts.entries()) {
        m.part('box', part.u, style.roof + .064 + .004 * index, center + part.v,
          part.w, .008, part.h, part.tint, 0, part.angle);
      }
    }
  }

  private drawCompactRoadTrim(m:Models, time:number, style:BodyStyle, patrol:boolean, alpha:number, pose:VehiclePose, cosmeticBoxReserve:number) {
    const {width,length,belt,roof,screen}=style;
    const kind=isRefinedShell(this.kind)?this.kind:'Courier';
    const head=(m.transportNight??0)>.38?0xffecd2:0xb7c2c1;
    const tail=this.braking?0xff4b38:0x8d2828;
    const polished=m.remaining('roadWheel')>=4;
    for(const side of sides){
      const x=width*.5*side,lampX=x*.70;
      if(polished)this.drawRoadWheels(m,pose,side,x,length,alpha,true);
      else if(m.remaining('wheel')>=2)for(const axle of sides)m.part('wheel',x*.956,.36,axle*length*.306,.24,.36,.36,0x232729);
      if(m.remaining('lamp')>=2){
        m.part('lamp',lampX,belt-.176,vehicleFasciaDepth(kind,lampX,true)+.019,.38,.066,.042,head,0,side*.16);
        m.part('lamp',lampX,belt-.178,vehicleFasciaDepth(kind,lampX,false)-.016,.37,.083,.039,tail,0,-side*.16);
      }
      if(this.occupied||m.hasActorDetail?.(pose.x,pose.bodyHeight,pose.z,22)){
        m.part('shell',x*1.004,belt+.078,screen-.24,.17,.084,.151,0x344148,0,-side*.13);
      }
    }
    if(patrol&&m.remaining('lamp')>=2){
      const pulse=Math.sin(time*15+this.id)>0;
      m.part('lamp',.28,roof+.095,-.12,.46,.109,.21,pulse?0xf52c35:0x761519);
      m.part('lamp',-.28,roof+.095,-.12,.46,.109,.21,pulse?0x324f98:0x598cff);
    }
    if(this.damage>35&&m.remaining('box')>cosmeticBoxReserve){
      m.part('box',.55,belt-.01,screen+.42,.34,.017,.39,0x655952,-.07,.27);
    }
  }

  private drawSilhouette(
    m: Models, t: number, style: BodyStyle, paint: number, lower: number, patrol:boolean,
  ) {
    const {width, length, roof, belt, front, rear} = style;
    const end = length / 2;
    const cabin = (front + rear) / 2;
    const wheels = m.remaining('wheel') >= 4;
    const lights = m.remaining('lamp') >= (patrol ? 6 : 4);
    const headlights = (m.roadNight ?? 1) > .38;
    m.part('box', 0, (belt + .43) / 2, 0, width, belt - .43, length, lower);
    m.part('box', 0, (roof + belt) / 2, cabin, width * .83, roof - belt, front - rear + .28, 0x47616a);
    m.part('box', 0, roof, cabin, width * .81, .1, front - rear, paint);
    for (const side of sides) {
      const x = side * width * .48;
      if (wheels) {
        m.part('wheel', x, .36, length * .30, .25, .36, .36, 0x202527);
        m.part('wheel', x, .36, -length * .30, .25, .36, .36, 0x202527);
      }
      if (lights) {
        m.part('lamp', x * .74, belt - .18, end, .4, .11, .03, headlights ? 0xffecd3 : 0xc2d1cb);
        m.part('lamp', x * .74, belt - .18, -end, .4, .13, .03, this.braking ? 0xff4b38 : 0xa53229);
      }
    }
    if (lights && patrol) {
      const on = Math.sin(t * 15 + this.id) > 0;
      const height=this.kind==='Patrol'?.16:this.kind==='Wagon'?.058:.038;
      const rise=this.kind==='Patrol'?.1:this.kind==='Wagon'?.109:.065;
      m.part('lamp', .28, roof + rise, -.12, .48, height, .25, on ? 0xf52c35 : 0x761519);
      m.part('lamp', -.28, roof + rise, -.12, .48, height, .25, on ? 0x324f98 : 0x598cff);
    }
  }

  private cockpit(m: Models, width: number, belt: number, roof: number, screen: number, steering: number) {
    const dash = screen - .30;
    const wheelY = belt + .16;
    m.part('shell', 0, belt + .014, dash, width * .87, .235, .65, 0x344048, .06);
    m.part('shell', 0, belt - .10, dash - .20, width * .84, .17, .44, 0x29343a);
    m.part('shell', .46, belt + .123, dash - .055, .59, .16, .28, 0x20292c, .18);
    m.part('box', .46, belt + .125, dash - .195, .45, .104, .020, 0x161c20, .14);
    m.part('lamp', .46, belt + .126, dash - .207, .35, .014, .012, 0x91bfae);
    m.part('lamp', .31 + Math.min(.26, Math.abs(this.speed) * .009), belt + .148, dash - .209, .018, .028, .012, 0xf7a758);
    m.part('shell', .02, belt + .019, dash - .321, .33, .20, .048, 0x15282c, -.18);
    m.part('lamp', .02, belt + .021, dash - .349, .233, .026, .015, 0x93bab5);
    m.part('ring', .46, wheelY, .315, .189, .189, .16, 0x171e21, -.29);
    m.part('shell', .46, wheelY, .300, .16, .13, .066, 0x323c42, -.29);
    m.part('box', .46, wheelY, .299, .316, .032, .043, 0x526069, -.29, 0, -steering);
    m.part('shell', 0, roof - .147, screen - .46, .258, .078, .062, 0x38515b);
    m.part('box', 0, roof - .145, screen - .499, .218, .057, .009, 0x829da4);
    m.part('shell', -.46, belt - .22, -.17, .49, .20, .61, 0x3c4749);
    m.part('shell', -.46, belt + .005, -.42, .43, .45, .16, 0x333d40, -.09);
    m.part('shell', 0, belt - .22, -.116, .26, .18, .57, 0x263238);
  }
}
