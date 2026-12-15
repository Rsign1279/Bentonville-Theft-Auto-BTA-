/** Draws the host's ambient puppets (traffic, police, pedestrians) into the existing instanced
 * actor batches. Visual only: puppets are not in any collision, pursuit or encounter list, so
 * no game rule can touch them. Pools are preallocated; drawing allocates nothing. */
import type * as T from 'three'
import type {Models} from '../entities/models'
import {Ped} from '../entities/ped'
import {Vehicle, paints} from '../entities/vehicle'
import {AMBIENT_CAPS, POLICE_FORMS, VEHICLE_KINDS} from './protocol'
import type {Puppet} from './ambient'
import type {AmbientPuppets} from './ambient'
import {drawRemoteVehicle} from './remoteView'

const DRAW_RANGE = 150
const PED_RANGE = 110
/** Same reserve remote players use, so the local player and online actors always fit. */
const BOX_RESERVE = 60

type PoliceSlot = {car: Vehicle; foot: Ped}

export class AmbientView {
  private readonly cars = Array.from({length: AMBIENT_CAPS.cars}, (_, i) => new Vehicle(20000 + i))
  private readonly police: PoliceSlot[] = Array.from({length: AMBIENT_CAPS.police}, (_, i) => {
    const foot = new Ped(3); foot.cop = true
    return {car: new Vehicle(20100 + i), foot}
  })
  private readonly peds = Array.from({length: AMBIENT_CAPS.peds}, (_, i) => new Ped(i))
  private readonly used = {car: new Array<boolean>(AMBIENT_CAPS.cars).fill(false), police: new Array<boolean>(AMBIENT_CAPS.police).fill(false),
    ped: new Array<boolean>(AMBIENT_CAPS.peds).fill(false)}

  /** Pass to AmbientPuppets so a removed puppet frees its pool slot. */
  readonly release = (p: Puppet) => { if (p.slot >= 0) this.used[p.group][p.slot] = false; p.slot = -1 }

  private claim(p: Puppet) {
    if (p.slot >= 0) return true
    const used = this.used[p.group]
    for (let i = 0; i < used.length; i++) if (!used[i]) { used[i] = true; p.slot = i; return true }
    return false
  }

  draw(models: Models, camera: T.Camera, puppets: AmbientPuppets, ground: (x: number, z: number) => number,
    visible: (x: number, z: number, y?: number) => boolean, time: number) {
    const cam = camera.position
    for (let i = 0; i < puppets.cars.length; i++) {
      const p = puppets.cars[i], {x, z, r} = p.pose
      const d = Math.hypot(x - cam.x, z - cam.z)
      if (d > DRAW_RANGE || !this.claim(p)) continue
      const y = p.sceneHeight ? p.pose.y : ground(x, z)
      if (!visible(x, z, y + 1)) continue
      const car = this.cars[p.slot]
      car.kind = VEHICLE_KINDS[p.form] || 'Courier'; car.active = true; car.police = false
      car.color = p.paint ?? paints[p.id % paints.length]
      car.x = x; car.z = z; car.yaw = r; car.bodyHeight = y; car.pitch = car.roll = 0; car.speed = p.speed
      drawRemoteVehicle(models, car, d, time)
    }
    for (let i = 0; i < puppets.police.length; i++) {
      const p = puppets.police[i], {x, z, r} = p.pose
      const d = Math.hypot(x - cam.x, z - cam.z)
      if (d > DRAW_RANGE || !this.claim(p)) continue
      const y = p.sceneHeight ? p.pose.y : ground(x, z)
      if (!visible(x, z, y + 1)) continue
      const form = POLICE_FORMS[p.form] ?? 'Patrol', slot = this.police[p.slot]
      if (form === 'foot') {
        if (d <= PED_RANGE) this.drawPed(models, slot.foot, p, x, y, z, r)
        continue
      }
      const car = slot.car
      car.kind = form; car.active = true; car.police = true
      if (p.paint !== undefined) car.color = p.paint
      car.x = x; car.z = z; car.yaw = r; car.bodyHeight = y; car.pitch = car.roll = 0; car.speed = p.speed
      drawRemoteVehicle(models, car, d, time)
    }
    for (let i = 0; i < puppets.peds.length; i++) {
      const p = puppets.peds[i], {x, z, r} = p.pose
      const d = Math.hypot(x - cam.x, z - cam.z)
      if (d > PED_RANGE || !this.claim(p)) continue
      const y = ground(x, z)
      if (!visible(x, z, y + 1)) continue
      const ped = this.peds[p.slot]
      ped.variant = p.id
      this.drawPed(models, ped, p, x, y, z, r)
    }
  }

  private readonly pose = {x: 0, y: 0, z: 0, yaw: 0}

  private drawPed(models: Models, ped: Ped, p: Puppet, x: number, y: number, z: number, r: number) {
    if (models.remaining('box') < BOX_RESERVE) return
    ped.active = true
    ped.pace = Math.min(1, p.speed / 2.4)
    ped.stride += p.speed * .065
    ped.life += 1 / 60
    const pose = this.pose
    pose.x = x; pose.y = y; pose.z = z; pose.yaw = r
    ped.draw(models, pose)
  }
}
