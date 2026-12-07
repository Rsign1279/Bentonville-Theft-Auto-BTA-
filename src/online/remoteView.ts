/** Draws remote players into the existing instanced actor batches (no new meshes, no new
 * draw calls) and positions lightweight DOM nameplates above them. */
import * as T from 'three'
import type {Models} from '../entities/models'
import {Ped} from '../entities/ped'
import {Vehicle, paints} from '../entities/vehicle'
import {regionalLeads} from '../systems/regionalStory'
import type {LeadAppearance} from '../entities/leadAppearance'
import {leadLooks} from '../entities/leadLooks'
import {ANIMS, LEADS, VEHICLE_KINDS} from './protocol'
import type {RemotePlayer} from './session'

class RemotePed extends Ped {
  wear(appearance: LeadAppearance) { this.hero = true; this.heroAppearance = appearance }
}

type Slot = {ped: RemotePed; car: Vehicle; plate: HTMLElement}
const NAMEPLATE_RANGE = 70
const DRAW_RANGE = 220

export class RemoteView {
  private slots = new Map<number, Slot>()
  private layer: HTMLElement
  private v = new T.Vector3()
  constructor(parent: HTMLElement = document.body) {
    this.layer = document.createElement('div')
    this.layer.className = 'bta-nameplates'
    this.layer.setAttribute('aria-hidden', 'true')
    parent.appendChild(this.layer)
  }

  private slot(p: RemotePlayer) {
    let s = this.slots.get(p.p)
    if (!s) {
      const ped = new RemotePed(p.p % 7)
      const car = new Vehicle(10000 + p.p)
      car.color = paints[p.p % paints.length]
      const plate = document.createElement('span')
      plate.className = 'bta-nameplate'
      plate.textContent = p.name
      this.layer.appendChild(plate)
      s = {ped, car, plate}
      this.slots.set(p.p, s)
    }
    return s
  }

  /** Drops slots for players who left. */
  sync(players: Map<number, RemotePlayer>) {
    for (const [p, s] of this.slots) if (!players.has(p)) { s.plate.remove(); this.slots.delete(p) }
  }

  draw(models: Models, camera: T.Camera, players: Map<number, RemotePlayer>, visible: (x: number, z: number) => boolean, muted: Set<number>, size: {w: number; h: number}) {
    this.sync(players)
    const cam = camera.position
    for (const p of players.values()) {
      const s = this.slot(p)
      const {x, y, z, r} = p.pose
      const d = Math.hypot(x - cam.x, z - cam.z)
      const shown = d < DRAW_RANGE && visible(x, z)
      const kind = VEHICLE_KINDS[p.k] || ''
      const anim = ANIMS[p.a] ?? 'idle'
      if (shown) {
        const lead = LEADS[p.l] ?? 'rowan'
        s.ped.wear(lead === 'raul' || lead === 'samantha' ? leadLooks[lead] : regionalLeads[lead])
        if (kind) {
          const car = s.car
          car.kind = kind; car.active = true; car.police = kind === 'Patrol'
          car.x = x; car.z = z; car.yaw = r; car.bodyHeight = y; car.pitch = 0; car.roll = 0; car.speed = p.speed
          car.draw(models, 0, false, car, d > 92, d <= 92)
          if (kind === 'Bike' || anim === 'ride') {
            s.ped.rider = true
            s.ped.stride = 0; s.ped.pace = 0
            s.ped.draw(models, {x, y: y + .24, z, yaw: r})
          }
        } else {
          s.ped.rider = false
          s.ped.stride = p.stride
          s.ped.pace = Math.min(1, p.speed / 2.4)
          s.ped.life += 1 / 60
          s.ped.draw(models, {x, y, z, yaw: r})
        }
      }
      // Nameplate: projected above the head, hidden when far or behind the camera.
      const plate = s.plate
      let show = shown && d < NAMEPLATE_RANGE
      if (show) {
        this.v.set(x, y + (kind && kind !== 'Bike' ? 2.3 : 2.25), z).project(camera)
        show = this.v.z > -1 && this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05
        if (show) plate.style.transform = `translate(${((this.v.x + 1) / 2 * size.w).toFixed(1)}px,${((1 - this.v.y) / 2 * size.h).toFixed(1)}px) translate(-50%,-100%)`
      }
      plate.hidden = !show
      plate.classList.toggle('bta-muted', muted.has(p.p))
    }
  }

  hideAll() { for (const s of this.slots.values()) s.plate.hidden = true }
  dispose() { this.layer.remove(); this.slots.clear() }
}
