// Round three, Package D: the synthesised ambient bed (src/ambience). A mock
// AudioContext counts every node: the bus stays at or under its ceiling, no
// more than 40 nodes live at once, dispose releases them all, and Low (tier 0)
// creates nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'

const root = new URL('..', import.meta.url).pathname
const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export * from './src/ambience/bed'; export {createAmbience} from './src/ambience/index'; export {streetBeacon} from './src/streetlife/beacon'`, resolveDir: root},
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const {AmbientBed, busLevel, busCeiling, maxNodes, layerLevels, bellStrikes, bellLevel, createAmbience} = m

class Param {
  constructor(v) { this.value = v; this.events = 0 }
  setValueAtTime(v) { this.value = v; this.events++; return this }
  setTargetAtTime(v) { this.value = v; this.events++; return this }
  linearRampToValueAtTime(v) { this.value = v; this.events++; return this }
  exponentialRampToValueAtTime(v) { this.value = v; this.events++; return this }
  cancelScheduledValues() { return this }
}
class Node {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.out = []; this.connected = false; ctx.nodes.push(this) }
  connect(n) { this.out.push(n); this.connected = true; return n }
  disconnect() { this.out = []; this.connected = false; this.ctx.disconnects++ }
}
class Source extends Node {
  constructor(ctx, kind) { super(ctx, kind); this.started = false; this.stopped = false }
  start() { this.started = true }
  stop() { if (this.stopped) throw new Error('InvalidStateError'); this.stopped = true }
}
class FakeContext {
  constructor() { this.nodes = []; this.disconnects = 0; this.currentTime = 0; this.sampleRate = 8000 }
  createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n }
  createBiquadFilter() { const n = new Node(this, 'biquad'); n.frequency = new Param(350); n.Q = new Param(1); n.type = 'lowpass'; return n }
  createOscillator() { const n = new Source(this, 'osc'); n.frequency = new Param(440); n.type = 'sine'; return n }
  createBufferSource() { const n = new Source(this, 'source'); n.buffer = null; n.loop = false; return n }
  createBuffer(_c, length) { const data = new Float32Array(length); return {length, getChannelData: () => data} }
}
const live = ctx => ctx.nodes.filter(n => n.connected || (n.started && !n.stopped)).length
const inputs = over => ({hour: 12, x: 0, z: 0, inCar: false, outdoor: true, muted: false, wet: 0, trees: 12, freewheel: Infinity, ...over})

test('bus level: at most the ceiling, halved in a car, silent indoors and when muted', () => {
  assert.ok(busCeiling <= .22)
  assert.equal(busLevel({inCar: false, outdoor: true, muted: false}), busCeiling)
  assert.equal(busLevel({inCar: true, outdoor: true, muted: false}), busCeiling / 2)
  assert.equal(busLevel({inCar: false, outdoor: false, muted: false}), 0)
  assert.equal(busLevel({inCar: false, outdoor: true, muted: true}), 0)
  const ctx = new FakeContext(), master = ctx.createGain()
  const bed = new AmbientBed(ctx, master, 7)
  const bus = ctx.nodes.find(n => n.kind === 'gain' && n.out.includes(master))
  for (const over of [{}, {inCar: true}, {outdoor: false}, {muted: true}]) {
    ctx.currentTime += .1
    bed.update(inputs(over), 1 / 60)
    assert.ok(bus.gain.value <= busCeiling + 1e-9)
  }
  bed.dispose()
})

test('layers follow the clock and the place', () => {
  const noon = layerLevels(inputs({hour: 15}))
  const night = layerLevels(inputs({hour: 23}))
  const dawn = layerLevels(inputs({hour: 6.6}))
  assert.ok(noon.cicadas > .5 && noon.crickets === 0)
  assert.ok(night.crickets > .5 && night.cicadas === 0 && night.katydids > .3)
  assert.ok(dawn.birds > .5 && dawn.birds > noon.birds)
  assert.ok(layerLevels(inputs({x: 0, z: 10})).fountain > .5)
  assert.equal(layerLevels(inputs({x: 0, z: 60})).fountain, 0)
  assert.ok(layerLevels(inputs({x: 447, z: 520, hour: 14})).market > .5)
  assert.equal(layerLevels(inputs({x: 447, z: 520, hour: 22})).market, 0)
  assert.ok(layerLevels(inputs({x: -1560, z: 600})).highway > .8)
  assert.equal(layerLevels(inputs({x: 0, z: 0})).highway, 0)
  assert.ok(layerLevels(inputs({freewheel: 3})).freewheel > .5)
  assert.ok(layerLevels(inputs({hour: 15, wet: 1})).cicadas < noon.cicadas * .5)
  assert.equal(bellStrikes(15.01), 3)
  assert.equal(bellStrikes(12.5), 12)
  assert.equal(bellStrikes(3.2), 0)
  assert.ok(bellLevel(10) > bellLevel(200) && bellLevel(200) > 0 && bellLevel(401) === 0)
})

test('no more than 40 nodes live through dawn, the hourly bell and a coasting rider; dispose releases all', () => {
  const ctx = new FakeContext(), master = ctx.createGain()
  const before = ctx.nodes.length
  const bed = new AmbientBed(ctx, master, 3)
  let peak = 0, peakBed = 0
  // 06:57 to 07:24 over 30 real seconds, beside the church: dawn birds, seven strikes, a rider coasting by.
  for (let f = 0; f < 60 * 30; f++) {
    ctx.currentTime += 1 / 60
    bed.update(inputs({hour: 6.95 + f / 4000, x: -139, z: -120, freewheel: f % 200 < 80 ? 4 : Infinity}), 1 / 60)
    peak = Math.max(peak, live(ctx) - 1)
    peakBed = Math.max(peakBed, bed.alive)
  }
  assert.ok(bed.bellStruck >= 6, `bell struck ${bed.bellStruck}`)
  assert.ok(bed.birdsSung > 4, `birds ${bed.birdsSung}`)
  assert.ok(peak <= maxNodes && peakBed <= maxNodes, `peak ${peak} / ${peakBed}`)
  bed.dispose()
  bed.dispose()
  const mine = ctx.nodes.slice(before)
  assert.equal(mine.filter(n => n.connected).length, 0, 'every node disconnected')
  assert.equal(mine.filter(n => n.started && !n.stopped).length, 0, 'every source stopped')
  assert.equal(bed.alive, 0)
})

function context(tier, ctx) {
  return {
    budget: {tier, world: {ambience: tier > 0}},
    audio: {output: () => ctx ? {context: ctx, master: ctx.createGain()} : null, muted: false},
    treeSites: () => [{x: 5, z: 5}, {x: 20, z: 0}],
  }
}
const frame = (over = {}) => ({dt: 1 / 60, time: 0, hour: 14, night: 0, wet: 0, outdoor: true, interior: null,
  camera: {getWorldPosition: v => v.set(0, 2, 0)}, player: {x: 0, y: 0, z: 0, yaw: 0, speed: 0, vehicle: null},
  mission: {contract: null, exhibitionRace: false, stars: 0, online: false}, ...over})

test('the module creates nothing on Low, waits for unlocked audio, and stops on a drop to Low', () => {
  const ctx = new FakeContext()
  const low = createAmbience(context(0, ctx))
  low.update(frame())
  assert.equal(ctx.nodes.length, 0, 'Low creates no audio node')
  const locked = createAmbience(context(2, null))
  locked.update(frame())
  assert.equal(locked.stats().on, false)
  const on = createAmbience(context(2, ctx))
  for (let i = 0; i < 30; i++) { ctx.currentTime += 1 / 60; on.update(frame()) }
  assert.equal(on.stats().on, true)
  assert.ok(on.stats().nodes <= maxNodes)
  assert.equal(on.stats().trees, 2)
  on.setBudget({tier: 0, world: {ambience: false}})
  assert.equal(on.stats().on, false)
  assert.equal(ctx.nodes.filter(n => n.connected && n.kind !== 'gain' || (n.started && !n.stopped)).length, 0)
  on.dispose()
})
