/** Draws remote players into the existing instanced actor batches (no new meshes, no new
 * draw calls) and positions lightweight DOM nameplates above them. */
import * as T from 'three'
import {localActorFallbackRoundReserve, localActorRoundReserve, type Models} from '../entities/models'
import {detailedHeroRoundParts, fallbackHeroRoundParts, Ped} from '../entities/ped'
import {Vehicle, paints} from '../entities/vehicle'
import {vehiclePaints} from '../core/customization'
import {regionalLeads} from '../systems/regionalStory'
import type {LeadAppearance} from '../entities/leadAppearance'
import {leadLooks} from '../entities/leadLooks'
import {avatarAppearance} from '../entities/avatars'
import {REPLICA_ROOM_ORIGIN, type OnlineMapId} from './mapIdentity'
import {ANIMS, LEADS, vehicleKindsForMap} from './protocol'
import type {RemotePlayer} from './session'

class RemotePed extends Ped {
  wear(appearance: LeadAppearance) { this.hero = true; this.heroAppearance = appearance }
}

type Slot = {ped: RemotePed; car: Vehicle; plate: HTMLElement}
const NAMEPLATE_RANGE = 70
const DRAW_RANGE = 220
// The local player draws after the online actors; leave space for their own model.
const LOCAL_BOX_RESERVE = 30

export function drawRemoteVehicle(models: Models, car: Vehicle, distance: number, time = 0) {
  const boxes = models.remaining('box') - LOCAL_BOX_RESERVE
  if (car.kind === 'Bike') {
    if (boxes < 6) return
    if (boxes >= 12 && models.remaining('ring') >= 4 && models.remaining('wheel') >= 2) {
      car.draw(models, time, false, car, false, true, LOCAL_BOX_RESERVE)
    } else {
      car.drawBikeReduced(models, LOCAL_BOX_RESERVE)
    }
    return
  }
  if (boxes < 3) return
  const detail = distance <= 92 && boxes >= 16 && models.remaining('roadWheel') >= 4
    && models.remaining('shell') >= 21 && models.remaining('lamp') >= 10
  car.draw(models, time, false, car, !detail, detail, LOCAL_BOX_RESERVE)
}

export function remotePlayerLook({l, av}: Pick<RemotePlayer, 'l' | 'av'>): LeadAppearance {
  const lead = LEADS[l] ?? 'rowan'
  if (lead === 'raul' || lead === 'samantha') return leadLooks[lead]
  return avatarAppearance(av) ?? regionalLeads[lead]
}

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

  draw(models: Models, camera: T.Camera, players: Map<number, RemotePlayer>, visible: (x: number, z: number, y?: number) => boolean, muted: Set<number>,
    size: {w: number; h: number}, map?: OnlineMapId, room = 0,
    theftStyle?: (pid: number, kind: number) => {paint?: number; police: boolean; airframeId?: number} | undefined) {
    this.sync(players)
    const cam = camera.position
    const localRounds = models.refinedActors ? localActorRoundReserve : localActorFallbackRoundReserve
    const kinds = vehicleKindsForMap(map)
    const offset = room ? REPLICA_ROOM_ORIGIN : 0
    for (const p of players.values()) {
      if ((p.b ?? 0) !== room) {
        const otherRoom = this.slots.get(p.p)
        if (otherRoom) otherRoom.plate.hidden = true
        continue
      }
      const s = this.slot(p)
      if (s.plate.textContent !== p.name) s.plate.textContent = p.name
      const {y, r} = p.pose
      const x = p.pose.x + offset, z = p.pose.z + offset
      const d = Math.hypot(x - cam.x, z - cam.z)
      const shown = d < DRAW_RANGE && visible(x, z, y + 1)
      const kind = kinds[p.k] || ''
      const anim = ANIMS[p.a] ?? 'idle'
      const stolen = theftStyle?.(p.p, p.k)
      if (shown) {
        s.ped.wear(remotePlayerLook(p))
        if (kind) {
          const car = s.car
          car.kind = kind === 'Scooter' ? 'Bike' : kind; car.scooter = kind === 'Scooter'; car.active = true; car.police = stolen?.police ?? (kind === 'Patrol')
          const story = p.l >= 2
          car.color = stolen?.paint ?? (story && kind === 'Wagon' ? 0x557c86 : paints[p.p % paints.length])
          car.paintOverride = story || stolen?.paint !== undefined ? null : vehiclePaints[p.paint]?.color ?? null
          car.renderAircraftId = stolen?.airframeId
          car.decal = story || stolen ? 0 : p.decal
          car.x = x; car.z = z; car.yaw = r; car.bodyHeight = y; car.pitch = 0; car.roll = 0; car.speed = p.speed
          drawRemoteVehicle(models, car, d)
        }
        if (!kind || kind === 'Bike' || kind === 'Scooter' || anim === 'ride') {
          const rounds = models.remaining('round')
          if (models.remaining('box') >= LOCAL_BOX_RESERVE + 30 && rounds >= localRounds + fallbackHeroRoundParts) {
            const rider = !!kind
            s.ped.rider = rider
            s.ped.stride = rider ? 0 : p.stride
            s.ped.pace = rider ? 0 : Math.min(1, p.speed / 2.4)
            if (!rider) s.ped.life += 1 / 60
            s.ped.draw(models, {x, y: rider ? y + .24 : y, z, yaw: r,
              detail: rounds >= localRounds + detailedHeroRoundParts})
          }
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
