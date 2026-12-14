import { nodes, edges, buildings, landmarks, districts, trailCenterline } from '../world/mapData'
import { registeredCenterline } from '../world/osmGraft'
import { regionalLandmarks } from '../world/regionalPlaces'
import { campusList, lakeBellaVista, stadiumParts } from '../world/campuses'
import type { StreetJobCard } from './streetJobCards'
import type { MapRoad, ReplicaMapView } from './replicaMapView'

type Point = { x: number; z: number }
type Person = Point & { yaw: number; target: Point | null; missions?: (Point & { name?: string })[]; players?: readonly Point[] }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const mapLandmarks = [...landmarks, ...regionalLandmarks]

export class Atlas {
  private sheet?: HTMLCanvasElement
  private left = 0
  private top = 0
  private span = 1
  private zoom = 1
  private center = { x: 0, z: 0 }
  private px = 1
  private waypoint: Point | null = null
  private drag: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null
  private state?: Person
  private streetJobs: readonly StreetJobCard[] = []
  private replica?: ReplicaMapView
  private replicaRoads: readonly MapRoad[] = []
  private mapRevision = -1
  private overviewRequested = false
  constructor(private full: HTMLCanvasElement, private notify: (text: string) => void) {
    const pts = [...nodes, ...mapLandmarks]
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z)
    const l = Math.min(-50, ...xs), r = Math.max(50, ...xs), t = Math.min(-50, ...zs), b = Math.max(50, ...zs)
    this.setBounds(l, t, r, b)
    this.reset()
    full.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      full.setPointerCapture(e.pointerId)
      this.drag = { x: e.clientX, y: e.clientY, cx: this.center.x, cz: this.center.z, moved: false }
    })
    full.addEventListener('pointermove', e => {
      const d = this.drag
      if (!d) return
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      if (Math.hypot(dx, dy) < 4 && !d.moved) return
      d.moved = true
      this.center = { x: clamp(d.cx - dx / this.px, this.left, this.left + this.span), z: clamp(d.cz - dy / this.px, this.top, this.top + this.span) }
      this.render()
    })
    full.addEventListener('pointerup', e => {
      const d = this.drag; this.drag = null
      if (!d || d.moved) return
      const box = full.getBoundingClientRect()
      const p = { x: this.center.x + (e.clientX - box.left - box.width / 2) / this.px, z: this.center.z + (e.clientY - box.top - box.height / 2) / this.px }
      if (p.x < this.left || p.x > this.left + this.span || p.z < this.top || p.z > this.top + this.span) return
      const clear = this.waypoint && Math.hypot(this.waypoint.x - p.x, this.waypoint.z - p.z) * this.px < 16
      this.waypoint = clear ? null : p; this.notify(clear ? 'Waypoint cleared.' : 'Waypoint marked on your map.'); this.render()
    })
    full.addEventListener('pointercancel', () => { this.drag = null })
    full.addEventListener('wheel', e => { e.preventDefault(); this.scale(e.deltaY < 0 ? 1.25 : .8) }, { passive: false })
    new ResizeObserver(() => { if (full.clientWidth) this.render() }).observe(full)
  }

  setReplicaMap(map?: ReplicaMapView) {
    if (this.replica === map) return
    this.replica = map; this.sheet = undefined; this.waypoint = null
    this.replicaRoads = []; this.overviewRequested = false; this.mapRevision = -1
    if (map) {
      const { minX, minZ, maxX, maxZ } = map.bounds
      this.setBounds(minX, minZ, maxX, maxZ)
    } else {
      const pts = [...nodes, ...mapLandmarks]
      this.setBounds(Math.min(-50, ...pts.map(p => p.x)), Math.min(-50, ...pts.map(p => p.z)),
        Math.max(50, ...pts.map(p => p.x)), Math.max(50, ...pts.map(p => p.z)))
    }
    this.reset()
  }

  private setBounds(left: number, top: number, right: number, bottom: number) {
    this.span = Math.max(right - left, bottom - top) + 140
    this.left = (left + right - this.span) / 2
    this.top = (top + bottom - this.span) / 2
  }

  private build() {
    const size = 2304
    const sheet = document.createElement('canvas')
    sheet.width = sheet.height = size
    const c = sheet.getContext('2d')!
    const k = size / this.span
    c.fillStyle = '#2c4239'; c.fillRect(0, 0, size, size)
    c.setTransform(k, 0, 0, k, -this.left * k, -this.top * k)
    if (this.replica) {
      const map = this.replica, bounds = map.bounds
      const water = new Path2D()
      for (const [a, b, d] of map.water(bounds)) {
        water.moveTo(a.x, a.z); water.lineTo(b.x, b.z); water.lineTo(d.x, d.z); water.closePath()
      }
      c.fillStyle = '#38605e'; c.fill(water)
      const roads = this.replicaRoads.length ? this.replicaRoads : map.roads(bounds)
      const paths = { street: new Path2D(), trail: new Path2D(), highway: new Path2D() }
      for (const { a, b, kind } of roads) {
        paths[kind].moveTo(a.x, a.z); paths[kind].lineTo(b.x, b.z)
      }
      c.lineCap = c.lineJoin = 'round'
      c.strokeStyle = '#a7aa90'; c.lineWidth = .75 / k; c.stroke(paths.street)
      c.strokeStyle = '#8bb778'; c.lineWidth = .8 / k; c.stroke(paths.trail)
      c.strokeStyle = '#ddaa73'; c.lineWidth = 1.4 / k; c.stroke(paths.highway)
      return sheet
    }
    c.strokeStyle = '#384d41'; c.lineWidth = 1.5 / k;c.beginPath()
    for (let i = Math.floor(this.left / 150) * 150; i <= this.left + this.span; i += 150) { c.moveTo(i, this.top); c.lineTo(i, this.top + this.span) }
    for (let i = Math.floor(this.top / 150) * 150; i <= this.top + this.span; i += 150) { c.moveTo(this.left, i); c.lineTo(this.left + this.span, i) }
    c.stroke()
    for (const region of districts.filter(d => /preserve|gardens|crystal bridges/i.test(d.name))) {
      c.beginPath(); region.poly.forEach((p, i) => i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)); c.closePath()
      c.fillStyle = '#344e3d'; c.fill(); c.strokeStyle = '#4a634c'; c.lineWidth = 2; c.stroke()
    }
    for (const [wx, wz, rx, rz] of [[329,-751,156.5,108.5],[-416,-1490,198.5,175],[0,2,3.73,3.73]]) {
      c.beginPath(); c.ellipse(wx, wz, rx, rz, 0, 0, Math.PI * 2); c.fillStyle = '#38605e'; c.fill(); c.strokeStyle = '#75908a'; c.lineWidth = 2; c.stroke()
    }
    for (const b of buildings) {
      c.fillStyle = b.h >= 8 ? '#637464' : '#465b4d'; c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d)
    }
    for (const k of campusList) {
      c.fillStyle = '#4f6d5a'; c.fillRect(k.lot.x0, k.lot.z0, k.lot.x1 - k.lot.x0, k.lot.z1 - k.lot.z0)
      c.fillStyle = '#a7aa90'; for (const r of [k.drive, ...k.parking]) c.fillRect(r.x - r.w / 2, r.z - r.d / 2, r.w, r.d)
      if (k.stadium) { const t = stadiumParts(k.stadium).track; c.fillStyle = '#a4553d'; c.fillRect(t.x - t.w / 2, t.z - t.d / 2, t.w, t.d); c.fillStyle = '#5f9a48'; c.fillRect(t.x - 55, t.z - 24.5, 110, 49) }
      const tint: Record<string, string> = {field: '#5f9a48', pool: '#3f9fc6', splash: '#7fc6e6', courts: '#3f6f9f', runway: '#3a3d40', taxiway: '#4a4d50', apron: '#6d7073', playground: '#b5643f'}
      for (const g of k.grounds ?? []) if (tint[g.kind]) { c.fillStyle = tint[g.kind]; c.fillRect(g.x - g.w / 2, g.z - g.d / 2, g.w, g.d) }
      c.fillStyle = '#7a8f7c'; for (const b of k.blocks) c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d)
    }
    c.fillStyle = '#a7aa90'; for (const r of [lakeBellaVista.drive, lakeBellaVista.parking]) c.fillRect(r.x - r.w / 2, r.z - r.d / 2, r.w, r.d)
    const byId = new Map(nodes.map(n => [n.id, n]))
    c.lineCap = c.lineJoin = 'round'
    for (const kind of ['street', 'trail', 'highway'] as const) {
      c.strokeStyle = { street: '#a7aa90', trail: '#8bb778', highway: '#ddaa73' }[kind]
      c.setLineDash(kind === 'trail' ? [10, 5] : [])
      for (const e of edges) {
        if (e.kind !== kind) continue
        const a = byId.get(e.a), b = byId.get(e.b)
        if (!a || !b) continue
        const line=(kind==='street'?registeredCenterline(e.a,e.b):kind==='trail'?trailCenterline(e):null)??[a,b]
        c.lineWidth = Math.max(kind === 'trail' ? 3 : 5, e.width * .8); c.beginPath(); c.moveTo(line[0].x,line[0].z)
        for(const p of line.slice(1))c.lineTo(p.x,p.z)
        c.stroke()
      }
    }
    return sheet
  }
  reset() { this.zoom = 1; this.center = { x: this.left + this.span / 2, z: this.top + this.span / 2 } }
  scale(v: number) { this.zoom = clamp(this.zoom * v, .85, 12); this.render() }
  locate() { if (this.state) { this.center = { x: this.state.x, z: this.state.z }; this.zoom = 4; this.render() } }
  markContract(p: Point & {name: string}) {
    this.center = { x: p.x, z: p.z }; this.waypoint = { ...this.center }; this.zoom = 4
    this.notify(`${p.name} marked on your map.`); this.render()
  }
  get marked(): Point | null { return this.waypoint ? { ...this.waypoint } : null }
  setStreetJobs(jobs: readonly StreetJobCard[]) { this.streetJobs = jobs }
  update(s: Person) { this.state = s; this.render() }
  render() {
    const el = this.full, w = el.clientWidth, h = el.clientHeight
    if (!w || !h) return
    if (this.replica) {
      const map = this.replica, revision = map.revision
      if (revision !== this.mapRevision) { this.mapRevision = revision; this.sheet = undefined }
      if (!this.overviewRequested) {
        this.overviewRequested = true
        void map.overviewRoads().then(roads => {
          if (this.replica !== map || !roads.length) return
          this.replicaRoads = roads; this.sheet = undefined; this.render()
        })
      }
    }
    const sheet = this.sheet ??= this.build()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resized = el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)
    if (resized) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr) }
    const c = el.getContext('2d')!, s = this.state, { x: cx, z: cz } = this.center
    const k = (Math.min(w, h) / this.span) * this.zoom
    this.px = k
    const x = (worldX: number) => w / 2 + (worldX - cx) * k
    const y = (worldZ: number) => h / 2 + (worldZ - cz) * k
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#273d34'; c.fillRect(0, 0, w, h)
    c.drawImage(sheet, x(this.left), y(this.top), this.span * k, this.span * k)
    const used: { l: number; t: number; r: number; b: number }[] = []
    c.font = '600 11px Arial'; c.textBaseline = 'middle'
    for (const p of this.replica?.landmarks ?? mapLandmarks) {
      const ax = x(p.x), ay = y(p.z)
      if (ax < 0 || ax > w || ay < 0 || ay > h) continue
      const tw = c.measureText(p.name).width
      c.fillStyle = '#ddd9b6'; c.fillRect(ax - 1.5, ay - 1.5, 3, 3)
      const tx = ax + tw + 12 < w ? ax + 6 : ax - tw - 8
      if (used.some(r => tx < r.r && tx + tw > r.l && ay - 7 < r.b && ay + 7 > r.t)) continue
      c.fillStyle = '#233a31e8'; c.fillRect(tx - 3, ay - 8, tw + 6, 16)
      c.fillStyle = '#f1edcf'; c.fillText(p.name, tx, ay); used.push({ l: tx - 5, r: tx + tw + 6, t: ay - 10, b: ay + 10 })
    }
    const mark = (p: Point, color: string, r: number) => {
      c.save(); c.translate(x(p.x), y(p.z)); c.rotate(Math.PI / 4); c.fillStyle = color; c.strokeStyle = '#172f28'; c.lineWidth = 2; c.fillRect(-r, -r, r * 2, r * 2); c.strokeRect(-r, -r, r * 2, r * 2); c.restore()
    }
    for (const p of s?.missions ?? []) mark(p, '#ffad68', 3.5)
    for (const job of this.streetJobs) {
      const ax = x(job.location.x), ay = y(job.location.z)
      if (ax < -8 || ax > w + 8 || ay < -8 || ay > h + 8) continue
      c.beginPath(); c.arc(ax, ay, job.status === 'active' ? 7 : 5, 0, Math.PI * 2)
      c.fillStyle = job.status === 'completed' ? '#899c99' : '#ded3ff'
      c.strokeStyle = '#172f28'; c.lineWidth = 2
      c.fill(); c.stroke()
    }
    if (this.waypoint) mark(this.waypoint, '#85dfd5', 4)
    if (s?.target) mark(s.target, '#ffad68', 5)
    // Online friends: small teal dots (only present while in an online lobby).
    if (s?.players?.length) {
      c.fillStyle = '#5fe0c8'; c.strokeStyle = '#123029'; c.lineWidth = 1.5
      for (const p of s.players) { c.beginPath(); c.arc(x(p.x), y(p.z), 5, 0, Math.PI * 2); c.fill(); c.stroke() }
    }
    if (s) {
      c.save(); c.translate(x(s.x), y(s.z)); c.rotate(Math.PI - s.yaw)
      c.fillStyle = '#fff5ce'; c.strokeStyle = '#1b302a'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 4); c.lineTo(-6, 7); c.closePath(); c.fill(); c.stroke(); c.restore()
    }
    c.fillStyle = '#e1dfc1'; c.textAlign = 'right'; c.font = '11px Consolas, monospace'; c.fillText('↑ N', w - 13, 19)
    const meters = 100 * k < w / 10 ? 250 : 100, len = meters * k, right = w - 13
    c.fillRect(right - len, h - 11, len, 2); c.fillText(`${meters} m`, right, h - 21); c.textAlign = 'left'
  }
}
