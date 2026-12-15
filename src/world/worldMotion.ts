import RAPIER from '@dimforge/rapier3d-compat'
import {Euler, Quaternion, Vector3} from 'three'
import {angleDelta} from '../core/time'
import {aircraftParts} from '../entities/aircraftModel'
import {bodyStyles, type Vehicle, type VehiclePose} from '../entities/vehicle'
import type {AirPose, AirStage} from '../systems/regionalAir'

type Point = {x:number; y:number; z:number}
export type CameraVehiclePose = Pick<VehiclePose, 'x' | 'z' | 'yaw' | 'bodyHeight' | 'pitch' | 'roll'>
type PoseFor = (vehicle: Vehicle) => CameraVehiclePose
type CollisionFilter = (collider: RAPIER.Collider) => boolean
type VehiclePart = {shape: RAPIER.Shape; x?: number; y: number; z: number}
const orientation = {x:0,y:0,z:0,w:1}
const stationary = {x:0,y:0,z:0}
const actorRadius = .31
const actorCenter = .87
const skin = .012
const fixed = RAPIER.QueryFilterFlags.ONLY_FIXED

// Preserve the tuned Courier and standard Patrol clearance. Other car bodies
// keep the same sweep margin and use their own rendered width and length.
const sedanSweep = new RAPIER.RoundCuboid(.99, .45, 2.15, .045)
const passiveSweeps = new Map<string, RAPIER.RoundCuboid>([
  ['Bike', new RAPIER.RoundCuboid(.31, .39, .95, .04)],
  ['Bus', new RAPIER.RoundCuboid(1.35, 1.11, 4.18, .04)],
  ...(['Wagon', 'Sprint', 'GT'] as const).map(kind => {
    const {width, length} = bodyStyles[kind]
    return [kind, new RAPIER.RoundCuboid(width / 2, .45, length / 2 - .025, .045)] as const
  }),
])

function vehicleBody(width: number, length: number, belt: number, roof: number,
  windshield: number, rearWindow: number, roofFront: number, roofRear: number, wagon = false) {
  const topWidth = width * (wagon ? .415 : .39)
  const lowerWidth = width * .455
  const topHeight = roof + (wagon ? .14 : .06)
  const lowerHeight = belt + .045
  return [
    {shape: new RAPIER.RoundCuboid(width / 2 + .055, (belt + .035) / 2, length / 2 + .042, .028),
      y: (belt + .095) / 2, z: 0},
    {shape: new RAPIER.ConvexPolyhedron(new Float32Array([
      -lowerWidth, lowerHeight, windshield, lowerWidth, lowerHeight, windshield,
      -lowerWidth, lowerHeight, rearWindow, lowerWidth, lowerHeight, rearWindow,
      -topWidth, topHeight, roofFront + .065, topWidth, topHeight, roofFront + .065,
      -topWidth, topHeight, roofRear - .065, topWidth, topHeight, roofRear - .065,
    ])), y: 0, z: 0},
  ]
}

// Chassis and cabin profiles follow the vehicle draw geometry, including the
// lower hood behind a chase camera and the thinner silhouette of a bicycle.
const vehicleParts: Record<string, readonly VehiclePart[]> = {
  Courier: vehicleBody(1.98, 4.35, .97, 1.54, 1.01, -1.57, .48, -.85),
  Wagon: vehicleBody(2.04, 4.55, 1.02, 1.68, 1.04, -2.03, .52, -1.63, true),
  Pickup: vehicleBody(2.04, 4.55, 1.02, 1.68, 1.04, -.73, .52, -.50),
  Sprint: vehicleBody(1.97, 4.25, .90, 1.39, 1.01, -1.53, .45, -.75),
  GT: vehicleBody(2.02, 4.40, .89, 1.37, .88, -1.65, .20, -.91),
  Patrol: [...vehicleBody(2.02, 4.42, .98, 1.56, 1, -1.58, .48, -.94),
    {shape: new RAPIER.Cuboid(.555, .073, .13), y: 1.70, z: -.12}],
  Bus: [{shape: new RAPIER.RoundCuboid(1.35, 1.22, 4.18, .04), y: 1.57, z: 0}],
  Plane: aircraftParts,
  Bike: [
    {shape: new RAPIER.RoundCuboid(.09, .34, .95, .035), y: .37, z: 0},
    {shape: new RAPIER.RoundCuboid(.10, .23, .46, .025), y: .84, z: .08},
    {shape: new RAPIER.Cuboid(.33, .035, .07), y: 1.13, z: .52},
  ],
}

// The step-through's wider rear casing sits above its deck. Keep the
// narrower wheel and handlebar shapes separate for close camera sweeps.
const scooterParts: VehiclePart[] = [
  {shape: new RAPIER.RoundCuboid(.07, .15, .15, .01), y: .34, z: -.65},
  {shape: new RAPIER.RoundCuboid(.07, .15, .15, .01), y: .34, z: .65},
  {shape: new RAPIER.Cuboid(.175, .065, .425), y: .42, z: -.11},
  {shape: new RAPIER.RoundCuboid(.20, .165, .235, .012), y: .66, z: -.43},
  {shape: new RAPIER.Cuboid(.14, .045, .195), y: .86, z: -.35},
  {shape: new RAPIER.RoundCuboid(.18, .31, .14, .012), y: .73, z: .49},
  {shape: new RAPIER.Cuboid(.29, .035, .12), y: 1.08, z: .52},
]

// Collision profiles fitted to the gear in RegionalAirView. Wide parts use
// their own shape so the open space beside the harness remains clear.
const flyingParts: Record<AirStage, VehiclePart[]> = {
  freefall: [
    {shape:new RAPIER.RoundCuboid(.68,.18,.22,.06),y:.055,z:.27},
    {shape:new RAPIER.RoundCuboid(.22,.18,.70,.06),y:.025,z:.04},
  ],
  canopy: [
    {shape:new RAPIER.RoundCuboid(3.55,.40,1.54,.07),y:2.4,z:.26},
    {shape:new RAPIER.RoundCuboid(.29,.74,.16,.07),y:.35,z:.05},
  ],
  glide: [
    {shape:new RAPIER.RoundCuboid(.33,.31,2.18,.07),y:.035,z:.28},
    {shape:new RAPIER.RoundCuboid(3.87,.075,.61,.07),y:.035,z:.36},
    {shape:new RAPIER.RoundCuboid(1.24,.065,.22,.06),y:.2,z:-1.86},
    {shape:new RAPIER.RoundCuboid(.075,.34,.25,.05),y:.53,z:-1.77},
  ],
}

/** Uses the vehicle world's installed shapes for walking and camera sweeps. */
export class WorldMotion {
  private readonly capsule = new RAPIER.Capsule(.54, actorRadius)
  private readonly camera = new RAPIER.Ball(.19)
  private readonly swimmer = new RAPIER.Ball(.25)
  private readonly origin:Point = {x:0,y:0,z:0}
  private readonly delta:Point = {x:0,y:0,z:0}
  private readonly result = {x:0,y:0,z:0,blocked:false}
  private readonly vehicleEuler = new Euler(0, 0, 0, 'YXZ')
  private readonly vehicleRotation = new Quaternion()
  private readonly vehiclePartOrigin = new Vector3()

  constructor(private readonly world:RAPIER.World) {}

  private cast(shape:RAPIER.Shape, radiusPadding:number, rotation=orientation, filter?:CollisionFilter){
    return this.world.castShape(this.origin,rotation,this.delta,shape,radiusPadding,1,false,
      fixed,undefined,undefined,undefined,filter)
  }

  private contact(shape: RAPIER.Shape, vehicles?: readonly Vehicle[], ignored?: Vehicle | null, poseFor?: PoseFor,
    filter?: CollisionFilter) {
    let hit: RAPIER.ShapeCastHit | null = this.cast(shape,skin,orientation,filter)
    if (!vehicles?.length || hit?.time_of_impact === 0) return hit

    const {origin, delta, vehicleEuler, vehicleRotation, vehiclePartOrigin} = this
    const endX = origin.x + delta.x, endY = origin.y + delta.y, endZ = origin.z + delta.z
    // Include the capsule extents and the largest possible tilted vehicle.
    const minX = Math.min(origin.x, endX) - 3.5, maxX = Math.max(origin.x, endX) + 3.5
    const minY = Math.min(origin.y, endY) - 4, maxY = Math.max(origin.y, endY) + 4
    const minZ = Math.min(origin.z, endZ) - 3.5, maxZ = Math.max(origin.z, endZ) + 3.5
    for (const v of vehicles) {
      if (!v.active || v === ignored) continue
      const pose = poseFor ? poseFor(v) : v
      const {x, bodyHeight, z, yaw, pitch, roll} = pose
      const padding = v.kind === 'Plane' ? 3 : v.kind === 'Bus' ? 1.5 : 0
      if (x < minX - padding || x > maxX + padding || bodyHeight < minY - padding || bodyHeight > maxY + padding ||
          z < minZ - padding || z > maxZ + padding) continue
      vehicleRotation.setFromEuler(vehicleEuler.set(pitch, yaw, roll))
      const parts = v.kind === 'Bike' && v.scooter ? scooterParts : vehicleParts[v.kind] ?? vehicleParts.Courier
      for (const part of parts) {
        vehiclePartOrigin.set(part.x ?? 0, part.y, part.z).applyQuaternion(vehicleRotation)
        vehiclePartOrigin.x += x
        vehiclePartOrigin.y += bodyHeight
        vehiclePartOrigin.z += z
        const before = hit?.time_of_impact ?? 1
        const vehicleHit = shape.castShape(origin, orientation, delta, part.shape, vehiclePartOrigin,
          vehicleRotation, stationary, skin, before, false)
        if (vehicleHit && (!hit || vehicleHit.time_of_impact < before)) hit = vehicleHit
        if (hit?.time_of_impact === 0) return hit
      }
    }
    return hit
  }

  moveActor(x:number,y:number,z:number,toX:number,toY:number,toZ:number,
    vehicles?: readonly Vehicle[], ignored?: Vehicle | null, poseFor?: PoseFor){
    const {origin,delta,result}=this
    origin.x=x; origin.y=y+actorCenter; origin.z=z
    delta.x=toX-x; delta.y=toY-y; delta.z=toZ-z
    result.blocked=false
    for(let pass=0;pass<3;pass++){
      const length=Math.hypot(delta.x,delta.y,delta.z)
      if(length<1e-6)break
      const hit=this.contact(this.capsule,vehicles,ignored,poseFor)
      if(!hit){
        origin.x+=delta.x; origin.y+=delta.y; origin.z+=delta.z
        break
      }
      result.blocked=true
      const advance=Math.max(0,hit.time_of_impact-.001/length)
      origin.x+=delta.x*advance; origin.y+=delta.y*advance; origin.z+=delta.z*advance
      const normal=hit.normal1,along=delta.x*normal.x+delta.y*normal.y+delta.z*normal.z
      const remaining=1-hit.time_of_impact
      delta.x=(delta.x-along*normal.x)*remaining
      delta.y=(delta.y-along*normal.y)*remaining
      delta.z=(delta.z-along*normal.z)*remaining
    }
    result.x=origin.x; result.y=origin.y-actorCenter; result.z=origin.z
    return result
  }

  cameraFraction(x:number,y:number,z:number,toX:number,toY:number,toZ:number,
    vehicles?: readonly Vehicle[], ignored?: Vehicle | null, poseFor?: PoseFor, filter?:CollisionFilter){
    const {origin,delta}=this
    origin.x=x; origin.y=y; origin.z=z
    delta.x=toX-x; delta.y=toY-y; delta.z=toZ-z
    if(Math.hypot(delta.x,delta.y,delta.z)<1e-5)return 1
    const hit=this.contact(this.camera,vehicles,ignored,poseFor,filter)
    return hit?Math.max(0,hit.time_of_impact-.013):1
  }

  swimFraction(x:number,y:number,z:number,toX:number,toY:number,toZ:number,vehicles:readonly Vehicle[],filter?:CollisionFilter){
    const {origin,delta}=this
    origin.x=x; origin.y=y+.06; origin.z=z
    delta.x=toX-x; delta.y=toY-y; delta.z=toZ-z
    const length=Math.hypot(delta.x,delta.y,delta.z)
    if(length<1e-5)return 1
    const hit=this.contact(this.swimmer,vehicles,undefined,undefined,filter)
    return hit?Math.max(0,hit.time_of_impact-.001/length):1
  }

  canStand(x:number,y:number,z:number){
    const origin=this.origin
    origin.x=x; origin.y=y+actorCenter+.026; origin.z=z
    return !this.world.intersectionWithShape(origin,orientation,this.capsule,fixed)
  }

  canPark(kind:string,x:number,y:number,z:number,yaw:number){
    const rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for(const part of (kind === 'Scooter' ? scooterParts : vehicleParts[kind] ?? vehicleParts.Courier)){
      const lateral = part.x ?? 0
      this.origin.x=x+sin*part.z+cos*lateral; this.origin.y=y+part.y+.035; this.origin.z=z+cos*part.z-sin*lateral
      if(this.world.intersectionWithShape(this.origin,rotation,part.shape,fixed))return false
    }
    return true
  }

  flightContact(from:Readonly<AirPose>,to:Readonly<AirPose>,stage:AirStage,supports:(collider:RAPIER.Collider)=>boolean){
    const {origin,delta,vehicleEuler,vehicleRotation,vehiclePartOrigin}=this
    vehicleRotation.setFromEuler(vehicleEuler.set(-from.pitch,from.yaw,from.roll))
    delta.x=to.x-from.x; delta.y=to.y-from.y; delta.z=to.z-from.z
    const turn=Math.abs(angleDelta(from.yaw,to.yaw))+Math.abs(from.pitch-to.pitch)+Math.abs(from.roll-to.roll)
    let earliest:RAPIER.ColliderShapeCastHit|null=null
    for(const part of flyingParts[stage]){
      vehiclePartOrigin.set(0,part.y,part.z).applyQuaternion(vehicleRotation)
      origin.x=from.x+vehiclePartOrigin.x; origin.y=from.y+vehiclePartOrigin.y; origin.z=from.z+vehiclePartOrigin.z
      const contact=this.cast(part.shape,skin+4.25*turn,vehicleRotation)
      if(contact&&(!earliest||contact.time_of_impact<earliest.time_of_impact))earliest=contact
    }
    return earliest?{fraction:Math.max(0,earliest.time_of_impact-.008),
      landable:earliest.normal1.y>.65&&supports(earliest.collider)}:null
  }

  /** Non-remastered rides and lane traffic use the same continuous static sweep. */
  vehicleFraction(vehicle:Pick<Vehicle,'kind'|'yaw'>,x:number,y:number,z:number,toX:number,toY:number,toZ:number,toYaw=vehicle.yaw){
    const {origin,delta}=this
    const dx=toX-x,dy=toY-y,dz=toZ-z
    const moving = Math.hypot(dx,dy,dz) >= 1e-6
    const turn = angleDelta(vehicle.yaw, toYaw)
    if (!moving && Math.abs(turn) < 1e-6) return 1

    // Rapier's cast is linear. Bound each angular segment at its midpoint
    // so a turning corner cannot slip past a pole between sampled poses.
    const segments = Math.ceil(Math.abs(turn) / .08) || 1
    if (vehicle.kind === 'Plane') {
      const {vehicleRotation, vehicleEuler, vehiclePartOrigin} = this
      delta.x=dx/segments; delta.y=dy/segments; delta.z=dz/segments
      for (let segment=0; segment<segments; segment++) {
        const start = segment / segments
        vehicleRotation.setFromEuler(vehicleEuler.set(0,vehicle.yaw+turn*(start+.5/segments),0))
        let earliest = 1
        for (const part of aircraftParts) {
          vehiclePartOrigin.set(part.x,part.y,part.z).applyQuaternion(vehicleRotation)
          origin.x=x+dx*start+vehiclePartOrigin.x
          origin.y=y+dy*start+vehiclePartOrigin.y
          origin.z=z+dz*start+vehiclePartOrigin.z
          const margin = skin + 5.7 * Math.abs(turn) / (2 * segments)
          if (moving) {
            const hit = this.cast(part.shape,margin,vehicleRotation)
            if (hit) earliest = Math.min(earliest,hit.time_of_impact)
          } else if (this.world.intersectionWithShape(origin,vehicleRotation,part.shape,fixed)) {
            return Math.max(0,start-.004)
          }
        }
        if (earliest < 1) return Math.max(0,(segment+earliest)/segments-.004)
      }
      return 1
    }
    const hull = passiveSweeps.get(vehicle.kind) ?? sedanSweep
    const {x:halfWidth, y:halfHeight, z:halfLength} = hull.halfExtents
    const turnMargin = Math.hypot(halfWidth, halfLength) * Math.abs(turn) / (2 * segments)
    const envelope = turnMargin < 1e-6 ? hull :
      new RAPIER.RoundCuboid(halfWidth + turnMargin, halfHeight, halfLength + turnMargin, hull.borderRadius)
    delta.x=dx/segments; delta.y=dy/segments; delta.z=dz/segments
    for (let segment=0; segment<segments; segment++) {
      const start = segment / segments
      const yaw = (vehicle.yaw + turn * (start + .5 / segments)) / 2
      const rotation = {x:0,y:Math.sin(yaw),z:0,w:Math.cos(yaw)}
      origin.x=x+dx*start; origin.y=y+(vehicle.kind === 'Bus' ? 1.48 : .55)+dy*start; origin.z=z+dz*start
      if (moving) {
        const hit = this.cast(envelope, skin, rotation)
        if (hit) return Math.max(0, (segment + hit.time_of_impact) / segments - .004)
      } else if (this.world.intersectionWithShape(origin, rotation, envelope, fixed)) {
        return Math.max(0, start - .004)
      }
    }
    return 1
  }

  cameraHit(x:number,y:number,z:number,dirX:number,dirZ:number,length:number){
    const ray=new RAPIER.Ray({x,y,z},{x:dirX,y:0,z:dirZ})
    return this.world.castRayAndGetNormal(ray,length,true,fixed)
  }

  sightBlocked(x:number,y:number,z:number,toX:number,toY:number,toZ:number){
    const ray=new RAPIER.Ray({x,y,z},{x:toX-x,y:toY-y,z:toZ-z})
    return this.world.castRay(ray,.995,true,fixed)!==null
  }
}
