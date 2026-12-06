export const table = {width: 2.5, height: 1.25, radius: .031} as const
export const pockets = [0, table.width / 2, table.width].flatMap(x =>
  [0, table.height].map(y => ({x, y})))

type Ball = {x: number; y: number; vx: number; vy: number; sunk: boolean; color: string}
const ball = (x: number, y: number, color: string): Ball => ({x, y, vx: 0, vy: 0, sunk: false, color})
const step = 1 / 120
const damping = Math.exp(-1.05 * step)
const pocketRadius = .074
const diameter = table.radius * 2

export class RegionalPool {
  readonly balls = [
    ball(.48, .625, '#fff1d0'),
    ball(1.94, .625, '#dc745a'),
    ball(1.8, .28, '#f5bb58'),
    ball(1.66, .91, '#78bcb1'),
  ]
  shots = 0
  scratches = 0
  rolling = false
  private elapsed = 0
  private pending = 0

  get left() { return this.balls.slice(1).filter(b => !b.sunk).length }
  get complete() { return !this.rolling && this.left === 0 }

  strike(angle: number, power: number) {
    if (!Number.isFinite(angle) || !Number.isFinite(power) || this.rolling || this.complete) return false
    const speed = 1.4 + 5.5 * Math.max(0, Math.min(1, power))
    const cue = this.balls[0]
    cue.vx = Math.cos(angle) * speed
    cue.vy = Math.sin(angle) * speed
    this.elapsed = this.pending = 0
    this.shots++
    this.rolling = true
    return true
  }

  advance(dt: number) {
    if (!this.rolling || !Number.isFinite(dt) || dt <= 0) return
    this.pending += Math.min(dt, .25)
    while (this.pending + 1e-9 >= step && this.rolling) {
      this.pending = Math.max(0, this.pending - step)
      this.tick()
    }
  }

  private tick() {
    for (const b of this.balls) {
      if (b.sunk) continue
      b.x += b.vx * step
      b.y += b.vy * step
      if (pockets.some(p => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < pocketRadius ** 2)) {
        b.sunk = true
        b.vx = b.vy = 0
        continue
      }
      if (b.x < table.radius || b.x > table.width - table.radius) {
        b.x = Math.max(table.radius, Math.min(table.width - table.radius, b.x))
        b.vx *= -.86
      }
      if (b.y < table.radius || b.y > table.height - table.radius) {
        b.y = Math.max(table.radius, Math.min(table.height - table.radius, b.y))
        b.vy *= -.86
      }
      b.vx *= damping
      b.vy *= damping
      if (b.vx * b.vx + b.vy * b.vy < .0004) b.vx = b.vy = 0
    }
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i]
      if (a.sunk) continue
      for (let j = i + 1; j < this.balls.length; j++) {
        const b = this.balls[j]
        if (b.sunk) continue
        const x = b.x - a.x, y = b.y - a.y, distance = Math.hypot(x, y)
        if (distance >= diameter) continue
        const nx = distance ? x / distance : 1, ny = distance ? y / distance : 0
        const separation = (diameter - distance) / 2
        a.x -= nx * separation; a.y -= ny * separation
        b.x += nx * separation; b.y += ny * separation
        const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
        if (speed <= 0) continue
        const impulse = speed * .965
        a.vx -= impulse * nx; a.vy -= impulse * ny
        b.vx += impulse * nx; b.vy += impulse * ny
      }
    }
    this.elapsed += step
    if (this.elapsed < 12 && this.balls.some(b => b.vx || b.vy)) return
    this.rolling = false
    for (const b of this.balls) b.vx = b.vy = 0
    const cue = this.balls[0]
    if (!cue.sunk) return
    this.scratches++
    const choices = [.625, .31, .94, .17, 1.07]
    cue.y = choices.find(y => this.balls.slice(1).every(b => b.sunk || Math.hypot(b.x - .48, b.y - y) > diameter)) ?? .625
    cue.x = .48
    cue.sunk = false
  }
}
