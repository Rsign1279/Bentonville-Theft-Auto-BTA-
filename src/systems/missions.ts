import * as THREE from 'three'
import { doors, greenwayPoints } from '../world/mapData'
import { Interiors, isRoom, placard, roomIds, spaces, type Room, type Point } from '../world/interiors'
import { isRegionalVenue, regionalVenues, type RegionalVenue } from '../world/regionalVenues'
import { Economy } from './economy'
import { campusStations, type StationId } from '../world/campuses'
import type {Models} from '../entities/models'

export interface ActivityAPI {
  readonly x: number; readonly z: number; readonly yaw: number; readonly vehicle: string
  readonly speed: number; readonly stars: number; readonly cash: number; readonly sneaking: boolean
  teleport(x: number, z: number, yaw?: number): void
  offerVehicle(kind: string, x: number, z: number, yaw: number): void
  changeCash(delta: number): void
  wanted(stars: number): void
  toast(text: string): void
  result(title: string, body: string, success: boolean): void
  garage(): void
  autosave(): void
  venue?(room: RegionalVenue, station?: StationId): void
  /** True while the player stands on a campus safe zone (no contracts start). */
  safeZone?(): boolean
  contractEvent?(kind:Job,outcome:'start'|'complete'|'fail',reason?:string):void
}

type Job = 'delivery' | 'race' | 'heist'
type Phase = 'mount' | 'route' | 'enter' | 'collect' | 'leave' | 'escape'
const jobs: Job[] = ['delivery', 'race', 'heist']
const color = { delivery: '#ffbc6d', race: '#80e3ac', heist: '#d89de2' }
const names = { delivery: 'Market Express', race: 'Greenway Sprint', heist: 'After the Closing Bell' }
const starts: Record<Job, Point> = {
  delivery: { x: 8, z: 27 },
  race: { x: greenwayPoints[6].x + 1.7, z: greenwayPoints[6].z + 1.5 },
  heist: { x: doors.museum.x - 8, z: doors.museum.z + 7 },
}
export const missionPins = jobs.map(k => ({ name: names[k], ...starts[k], color: color[k] }))
const anchors = {
  shop: { x: doors.shop.x + 1.5, z: doors.shop.z },
  garage: { x: doors.garage.x, z: doors.garage.z - 1.5 },
  museum: { x: doors.museum.x, z: doors.museum.z + 1.5 },
}
const roomName = { shop: 'Five & Dime', garage: 'Motor Works', museum: 'Crystal Bridges' }
const labelFor = (room: Room) => isRegionalVenue(room) ? regionalVenues[room].name : roomName[room]
const doorFor = (room: Room) => isRegionalVenue(room) ? regionalVenues[room].door : doors[room]
const board = { x: -3, z: 26 }
const carPark = { x: 12, z: 32.8 }, bikePark = { x: greenwayPoints[6].x, z: greenwayPoints[6].z - 2 }
const market = { x: 447, z: 555.5 }, receiver = { x: 147, z: 169 }
const getawayPark = { x: doors.museum.x + 1.5, z: doors.museum.z + 7 }
const museumServiceRoute = [
  {x: 526, z: -725}, {x: 535, z: -736}, {x: 547, z: -737}, {x: 560, z: -728},
  {x: 565, z: -711}, {x: 565, z: -673}, {x: 551, z: -646}, {x: 528, z: -631},
  {x: 500, z: -618}, {x: 482, z: -615}, {x: 467, z: -620}, {x: 450, z: -622},
  {x: 429, z: -615}, {x: 428, z: -594},
]
const gates = greenwayPoints.slice(7, 11)
export interface ActivityMap {
  starts:Readonly<Record<Job,Point>>
  board:Point
  carPark:Point
  bikePark:Point
  market:Point
  receiver:Point
  getawayPark:Point
  gates:readonly Point[]
  parking:Point
  doors:Partial<Record<Room,Point>>
  ground:(x:number,z:number)=>number
  survey?:(point:Point)=>Point
}
const originalMap={starts,board,carPark,bikePark,market,receiver,getawayPark,gates,
  parking:{x:doors.garage.x+3,z:169},ground:()=>0,
  doors:Object.fromEntries(roomIds.map(room=>[room,doorFor(room)])) as ActivityMap['doors']
} satisfies ActivityMap

const total = { delivery: 180, race: 100, heist: 300 }
const reward = { delivery: 360, race: 460, heist: 920 }
const exits = {} as Record<Room, Point>, counters = {} as Record<Room, Point>
for (const k of roomIds) {
  const r = spaces[k]
  exits[k] = { x: r.x, z: r.z + r.d / 2 - .6 }
  counters[k] = { x: r.x + r.counter.x, z: r.z + (k === 'museum' ? -14.5 : r.counter.z) }
}
const xyDistance = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
const validJob = (s: unknown): s is Job => s === 'delivery' || s === 'race' || s === 'heist'
const finite = (n: unknown, fallback: number, lo: number, hi: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback

function museumEgress({x, z}: Point): Point | null {
  if (x < 413 || x > 575 || z < -751 || z >= -595) return null
  let nearest = Infinity
  let marker: Point | null = null
  // Join the service track before directing the driver around the hill.
  for (let i = 1; i < museumServiceRoute.length; i++) {
    const a = museumServiceRoute[i - 1], b = museumServiceRoute[i]
    const dx = b.x - a.x, dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    const join = {x: a.x + t * dx, z: a.z + t * dz}
    const distance = xyDistance({x, z}, join)
    if (distance <= nearest) {
      nearest = distance
      marker = distance > 36 ? join : museumServiceRoute[t > .9 ? Math.min(i + 1, museumServiceRoute.length - 1) : i]
    }
  }
  return marker
}
const box = new THREE.BoxGeometry(1, 1, 1)
const ring = new THREE.RingGeometry(.84, 1, 32)
const basic = (color: string | number) => new THREE.MeshBasicMaterial({ color, toneMapped: false })
function station(scene: THREE.Scene, p: Point, head: string, title: string, ink: string) {
  const g = new THREE.Group()
  const stake = new THREE.Mesh(box, basic(0x304642)); stake.scale.set(.12, 1.8, .12); stake.position.y = .9
  const sign = placard(head, title, ink, 1.95, .71); sign.position.y = 1.68; sign.material.side = THREE.DoubleSide
  const base = new THREE.Mesh(ring, basic(ink)); base.rotation.x = -Math.PI / 2; base.position.y = .07; base.scale.setScalar(1.15)
  g.add(stake, sign, base); g.position.set(p.x, 0, p.z); scene.add(g); return g
}

export class Activities {
  objective = ''
  prompt = ''
  target: Point | null = null
  interior: Room | '' = ''
  private api: ActivityAPI
  private rooms: Interiors
  private economy: Economy
  private job: Job | null = null
  private phase: Phase = 'mount'
  private previous: Job | null = null
  private pending = false
  private step = 0
  private left = 0
  private offRide = 0
  private exposure = 0
  private time = 0
  private tracked = 0
  private taken = false
  private markers: THREE.Group[]
  private pin = new THREE.Group()
  private pinMat = basic('#ffe286')
  private pointer: THREE.Mesh
  private posts: THREE.Group
  private displayTick = -1
  private action = ''
  private layout:ActivityMap
  get pins(){return jobs.map(job=>({name:names[job],...this.layout.starts[job],color:color[job]}))}
  constructor(scene: THREE.Scene, api: ActivityAPI, software = false,layout:ActivityMap=originalMap) {
    this.layout=layout
    this.api = api; this.rooms = new Interiors(scene, software); this.economy = new Economy(scene, api,layout.survey,layout.ground)
    this.markers = jobs.map((k, i) => station(scene, this.layout.starts[k], `DISPATCH   /   0${i + 1}`, ['Market Express', 'Greenway Sprint', 'Closing Bell'][i], color[k]))
    this.markers.push(station(scene, this.layout.board, 'SQUARE   /   JOB BOARD', 'Dispatch routes', '#cee3d8'))
    const landing = new THREE.Mesh(ring, this.pinMat)
    landing.rotation.x = -Math.PI / 2; landing.position.y = .12
    this.pointer = new THREE.Mesh(new THREE.OctahedronGeometry(.37), this.pinMat)
    this.pointer.scale.y = 1.4
    this.posts = new THREE.Group()
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(box, this.pinMat)
      post.scale.set(.21, 2.5, .21); post.position.set(s * 2.9, 1.25, 0); this.posts.add(post)
      const flag = new THREE.Mesh(box, basic('#173e39'))
      flag.position.set(s * 2.62, 2.25, 0); flag.scale.set(.45, .42, .07); this.posts.add(flag)
    }
    this.pin.add(landing, this.pointer, this.posts); scene.add(this.pin); this.reset()
  }
  private in(p: Point, r: number) { return xyDistance(this.api, p) <= r * r }
  moveInterior(x: number, z: number, toX: number, toZ: number) { return this.rooms.move(x, z, toX, toZ) }
  clipInteriorCamera(x: number, z: number, toX: number, toZ: number) { return this.rooms.clipCamera(x, z, toX, toZ) }
  clipSwimCamera(x: number, z: number, toX: number, toZ: number) { return this.rooms.clipCamera(x, z, toX, toZ, true) }
  prepareInteriorView(models: Models, camera: THREE.Camera, time: number, visible: (x: number, z: number) => boolean) {
    this.rooms.prepareView(models, camera, time, visible)
  }
  private setInterior(k: Room | '') { this.interior = k; this.rooms.show(k) }
  private goIn(k: Room) {
    this.setInterior(k)
    this.api.teleport(spaces[k].x, exits[k].z - 2.9, Math.PI)
    if (this.job === 'heist' && k === 'museum' && this.phase === 'enter') {
      this.phase = 'collect'; this.api.toast('Gallery handling drill · Stay outside amber sightlines. Hold Ctrl to sneak.')
    } else this.api.toast(labelFor(k))
    this.displayTick = -1
  }
  private goOut() {
    const k = this.interior
    if (!k) return
    this.setInterior('')
    const p = this.layout===originalMap?(isRegionalVenue(k) ? regionalVenues[k].door : anchors[k]):this.layout.doors[k]!
    const yaw = isRegionalVenue(k) ? regionalVenues[k].yaw : k === 'shop' ? Math.PI / 2 : k === 'garage' ? Math.PI : 0
    this.api.teleport(p.x, p.z, yaw)
    if (k === 'museum' && this.job === 'heist') {
      if (this.phase === 'collect') this.phase = 'enter'
      else if (this.phase === 'leave') {
        this.phase = 'escape'; this.api.wanted(2)
        this.api.offerVehicle('Wagon', this.layout.getawayPark.x, this.layout.getawayPark.z, 0)
        this.api.toast('Scheduled alarm drill · Let patrol clear and meet the gallery courier at Motor Works.')
        this.api.autosave()
      }
    }
    this.displayTick = -1
  }
  private begin(k: Job, retry: boolean) {
    if (retry) {
      this.setInterior(''); this.api.teleport(this.layout.starts[k].x, this.layout.starts[k].z, k === 'delivery' ? Math.PI / 2 : Math.PI)
    }
    this.job = k; this.previous = k; this.pending = false; this.phase = k === 'heist' ? 'enter' : 'mount'
    this.left = total[k]; this.step = 0; this.offRide = 0; this.exposure = 0; this.taken = false
    if (k === 'delivery') { this.api.offerVehicle('Courier', this.layout.carPark.x, this.layout.carPark.z, Math.PI / 2); this.api.toast('Dispatch 01 • Take the Courier to the 8th Street Market loading zone.') }
    if (k === 'race') { this.api.offerVehicle('Bike', this.layout.bikePark.x, this.layout.bikePark.z, Math.PI); this.api.toast('Dispatch 02 • Four trail gates. Follow the green marker north.') }
    if (k === 'heist') this.api.toast('Dispatch 03 · Authorized gallery drill. Collect the Pond at Dusk training copy in Gallery 02.')
    this.displayTick = -1; this.refresh(); this.api.contractEvent?.(k,'start'); this.api.autosave()
  }
  private finish(won: boolean, reason: string) {
    const k = this.job
    if (!k) return
    this.job = null; this.previous = k; this.pending = true; this.taken = false; this.target = null
    if (!won && this.interior) this.goOut()
    let body: string
    if (won) {
      this.api.changeCash(reward[k]); body = `${reason}  +$${reward[k]}  ·  ${Math.ceil(total[k] - this.left)}s elapsed.`
      this.tracked = (jobs.indexOf(k) + 1) % jobs.length
    } else body = `${reason} ${this.economy.claim()}`
    this.refresh(); this.api.contractEvent?.(k,won?'complete':'fail',reason); this.api.autosave(); this.api.result(won ? `${names[k]} complete` : `${names[k]} failed`, body, won)
  }
  fail(reason: string) { if (this.job) this.finish(false, reason) }
  get active() { return this.job!==null }
  leaveForRecovery() { this.setInterior(''); this.refresh() }
  retry() { if (this.pending && this.previous) this.begin(this.previous, true) }
  dismiss() { if (this.pending) { this.pending = false; this.refresh() } }
  buy(index: number) {
    if (this.interior !== 'garage' || !this.in(counters.garage, 3.5)) { this.api.toast('Visit the counter inside Motor Works.'); return }
    const kind = this.economy.order(index)
    if (!kind) return
    this.goOut(); this.api.offerVehicle(kind,this.layout.parking.x,this.layout.parking.z,Math.PI / 2); this.api.autosave(); this.refresh()
  }
  interact() {
    if (this.pending) return false
    this.getAction()
    const a = this.action
    if (!a) return false
    if (a === 'exit') this.goOut()
    else if (a === 'policy') this.economy.policy()
    else if (a === 'garage-desk') this.api.garage()
    else if (a === 'art') {
      if (!this.api.sneaking) this.api.toast('Hold Ctrl to sneak, then carefully lift the training copy.')
      else if (this.rooms.spotted(this.api.x, this.api.z, true)) this.api.toast('Wait for the patrol to look away.')
      else {
        this.phase = 'leave'; this.taken = true; this.api.toast('Training copy secured · Reach the street exit.'); this.api.autosave()
      }
    } else if (a === 'exhibit') this.api.toast('Pond at Dusk • No. 02, Ozark Studies. A screen print of the North Forest.')
    else if (a === 'board') {
      this.tracked = (this.tracked + 1) % jobs.length; this.api.toast(`Route marked: ${names[jobs[this.tracked]]}`)
    } else if (a === 'venue-counter' && isRegionalVenue(this.interior)) this.api.venue?.(this.interior)
    else if (a.startsWith('station:') && isRegionalVenue(this.interior)) this.api.venue?.(this.interior, a.slice(8) as StationId)
    else if (isRoom(a)) {
      if (isRegionalVenue(a) && this.api.stars) this.api.toast('Return after patrol has cleared.')
      else this.goIn(a)
    }
    else if (validJob(a)) {
      if (this.api.stars > 0) this.api.toast('Let patrol clear before taking a contract.')
      else if (this.api.safeZone?.()) this.api.toast('Contracts cannot start on a campus.')
      else this.begin(a, false)
    }
    this.refresh(); return true
  }
  private getAction() {
    this.action = ''; this.prompt = ''
    if (this.pending || this.api.vehicle) return
    const k = this.interior
    if (k) {
      const station = (campusStations[k] ?? []).find(p => this.in({x: spaces[k].x + p.x, z: spaces[k].z + p.z}, 2.2))
      if (this.in(exits[k], 2.15)) { this.action = 'exit'; this.prompt = 'Return to the street' }
      else if (station) { this.action = `station:${station.id}`; this.prompt = station.service }
      else if (this.in(counters[k], k === 'museum' ? 3 : 2.8)) {
        if (isRegionalVenue(k)) { this.action = 'venue-counter'; this.prompt = regionalVenues[k].service }
        if (k === 'shop') { this.action = 'policy'; this.prompt = this.economy.insured ? 'Contract cover active' : 'Buy contract cover · $40' }
        if (k === 'garage') { this.action = 'garage-desk'; this.prompt = 'Browse the motor pool' }
        if (k === 'museum' && !this.taken) {
          this.action = this.job === 'heist' && this.phase === 'collect' ? 'art' : 'exhibit'
          this.prompt = this.action === 'art' ? 'Lift Pond at Dusk · hold Ctrl · Training copy' : 'Read the exhibit label'
        }
      }
      return
    }
    for (const r of roomIds) {
      const at=this.layout.doors[r]
      if(at&&this.in(at,3.25)){this.action=r;this.prompt=`Enter ${labelFor(r)}`;return}
    }
    if (!this.job) {
      for (const id of jobs) if (this.in(this.layout.starts[id], 3.25)) { this.action = id; this.prompt = `Start ${names[id]}`; return }
      if (this.in(this.layout.board, 3.25)) { this.action = 'board'; this.prompt = `Mark ${names[jobs[(this.tracked + 1) % jobs.length]]}` }
    }
  }
  private refresh() {
    this.getAction()
    const k = this.job, p = this.phase
    let text = '', target: Point | null = null
    if (this.pending) text = ''
    else if (!k) {
      if (this.interior) {
        const room = this.interior
        target = counters[room]
        text = isRegionalVenue(room) ? `${regionalVenues[room].name} · ${regionalVenues[room].service}` :
          room === 'shop' ? 'Five & Dime · Ask about contract cover' : room === 'garage' ? 'Motor Works · Visit the sales desk' : 'Gallery 02 · View the Ozark Studies'
      } else { target = this.layout.starts[jobs[this.tracked]]; text = `${names[jobs[this.tracked]]} · Visit the dispatch marker` }
    } else {
      if (k === 'delivery') {
        if (p === 'mount') { target = this.layout.carPark; text = 'Collect the marked Courier' }
        else { target = this.layout.market; text = this.api.vehicle !== 'Courier' ? 'Return to a Courier' : this.in(this.layout.market, 9) ? 'Brake to unload the delivery' : 'Deliver to 8th Street Market' }
      } else if (k === 'race') {
        if (p === 'mount') { target = this.layout.bikePark; text = 'Mount the trail bike' }
        else { target = this.layout.gates[this.step]; text = this.api.vehicle !== 'Bike' ? 'Remount your bike' : this.step===0 ? `Greenway · Follow the marked trail past the courthouse · Gate 1/${this.layout.gates.length}` : `Greenway · Gate ${this.step + 1}/${this.layout.gates.length}` }
      } else if (p === 'enter') { target = this.layout.doors.museum??null; text = 'Enter Crystal Bridges on foot · Authorized handling drill' }
      else if (p === 'collect') {
        target = counters.museum; text = this.exposure > .1 ? 'You are in sight! Move out of the amber cone' : 'Sneak to Pond at Dusk · Training copy · Avoid amber sightlines'
      } else if (p === 'leave') { target = exits.museum; text = 'Carry the training print to the street exit' }
      else if (this.api.stars > 0) { target = this.layout.receiver; text = 'Let patrol clear before meeting the gallery courier · Scheduled drill' }
      else {
        const egress = this.layout===originalMap?museumEgress(this.api):null
        target = egress ?? this.layout.receiver
        text = egress ? 'Rejoin Museum Way for Motor Works' : 'Meet the gallery courier at Motor Works'
      }
      if (this.interior && !(k === 'heist' && this.interior === 'museum' && (p === 'collect' || p === 'leave'))) {
        target = exits[this.interior]; text = 'Return to the street to resume your contract'
      }
      const time = Math.ceil(this.left), seconds = time % 60
      text += `  ·  ${Math.floor(time / 60)}:${seconds < 10 ? '0' : ''}${seconds}`
    }
    this.target = target; this.objective = text
    this.pin.visible = Boolean(target && (k || this.interior))
    if (target && this.pin.visible) {
      this.pin.position.set(target.x,this.interior?0:this.layout.ground(target.x,target.z),target.z)
      this.pinMat.color.set(k ? color[k] : '#f3cf88')
      this.posts.visible = k === 'race' && p === 'route' && !this.interior
      const radius = this.posts.visible ? 2.75 : k === 'delivery' && p === 'route' ? 3.4 : 1.25
      this.pin.children[0].scale.setScalar(radius)
    }
  }
  update(dt: number) {
    this.time += dt
    const k = this.job, p = this.phase
    this.rooms.update(this.time, this.api.sneaking, this.taken)
    this.economy.update(this.time, !!this.interior)
    if (k && !this.pending) {
      this.left = Math.max(0, this.left - dt)
      if (!this.left) this.fail('Time ran out.')
      else if (k === 'race' || k === 'delivery') {
        const kind = k === 'race' ? 'Bike' : 'Courier'
        const correct = this.api.vehicle === kind
        if (p === 'mount' && correct) {
          this.phase = 'route'; this.api.toast(k === 'race' ? 'Clock running • Follow the four trail gates.' : 'Load secured • Follow the amber delivery marker.')
        } else if (p === 'route') {
          this.offRide = correct ? 0 : this.offRide + dt
          if (this.offRide >= 18) this.fail(`The ${kind} was abandoned.`)
          else if (correct && !this.interior) {
            if (k === 'race' && this.in(this.layout.gates[this.step], 6.5)) {
              this.step++
              if (this.step === this.layout.gates.length) this.finish(true, 'All four trail gates cleared.')
              else this.api.toast(`Gate ${this.step}/${this.layout.gates.length} • Keep north.`)
            } else if (k === 'delivery' && this.in(this.layout.market, 7) && Math.abs(this.api.speed) < 2) this.finish(true, 'Market order delivered intact.')
          }
        }
      } else if ((p === 'collect' || p === 'leave') && this.interior === 'museum') {
        this.exposure = this.rooms.spotted(this.api.x, this.api.z, this.api.sneaking) ? this.exposure + dt : Math.max(0, this.exposure - dt * 2)
        if (this.exposure >= .85) this.fail('The gallery patrol identified you.')
      } else if (p === 'escape' && !this.interior && this.api.stars === 0 && this.in(this.layout.receiver, 7) && Math.abs(this.api.speed) < 2)
        this.finish(true, 'The gallery courier signed for the print. Drill complete.')
    }
    const tick = Math.floor(this.time * 8)
    if (tick !== this.displayTick || k !== this.job || p !== this.phase) {
      this.displayTick = tick; this.refresh()
      for (let i = 0; i < this.markers.length; i++) {
        const m = this.markers[i], pos = i === 3 ? this.layout.board : this.layout.starts[jobs[i]]
        m.visible = !this.interior && !this.job && this.in(pos, 120)
        if(m.visible)m.position.y=this.layout.ground(pos.x,pos.z)
        if (m.visible) m.rotation.y = Math.atan2(this.api.x - pos.x, this.api.z - pos.z)
      }
    }
    if (this.pin.visible) {
      this.pointer.position.y = (this.posts.visible ? 3.2 : 2.5) + Math.sin(this.time * 2.8) * .16
      this.pointer.rotation.y = this.time * 1.2
    }
  }
  reset() {
    this.job = this.previous = null; this.phase = 'mount'; this.pending = this.taken = false
    this.step = this.time = this.exposure = this.left = this.offRide = this.tracked = 0
    this.displayTick = -1; this.setInterior(''); this.economy.load(); this.refresh()
  }
  save(): unknown {
    return { job: this.job, phase: this.phase, step: this.step, left: this.left, interior: this.interior, taken: this.taken,
      tracked: this.tracked, offRide: this.offRide, exposure: this.exposure, time: this.time, economy: this.economy.save() }
  }
  load(v: unknown, hasSavedVehicle = false) {
    this.reset()
    if (!v || typeof v !== 'object') return
    const d = v as Record<string, unknown>, k = d.job
    this.economy.load(d.economy); this.tracked = Math.floor(finite(d.tracked, 0, 0, jobs.length - 1))
    this.time = finite(d.time, 0, 0, 1e9)
    if (isRoom(d.interior)) this.setInterior(d.interior)
    if (validJob(k)) {
      this.previous = this.job = k
      this.phase = k === 'heist' ? (d.phase === 'escape' || d.phase === 'collect' || d.phase === 'leave' ? d.phase : 'enter') : d.phase === 'route' ? 'route' : 'mount'
      this.left = finite(d.left, total[k], 0, total[k]); this.step = Math.floor(finite(d.step, 0, 0, this.layout.gates.length - 1))
      this.offRide = finite(d.offRide, 0, 0, 18); this.exposure = finite(d.exposure, 0, 0, .85)
      this.taken = k === 'heist' && (this.phase === 'leave' || this.phase === 'escape')
      if (this.phase === 'mount') {
        const point = k === 'race' ? this.layout.bikePark : this.layout.carPark
        this.api.offerVehicle(k === 'race' ? 'Bike' : 'Courier', point.x, point.z, k === 'race' ? Math.PI : Math.PI / 2)
      } else if (k === 'heist' && this.phase === 'escape' && !this.interior && !hasSavedVehicle && this.in(this.layout.getawayPark, 30)) {
        this.api.offerVehicle('Wagon', this.layout.getawayPark.x, this.layout.getawayPark.z, 0)
      }
    }
    this.rooms.update(this.time, this.api.sneaking, this.taken); this.refresh()
  }
}
