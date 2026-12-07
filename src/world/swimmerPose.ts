import { clamp } from '../core/time'
import { drawFace } from '../entities/faces'
import { drawLeadHair, type LeadAppearance } from '../entities/leadAppearance'
import type { Models } from '../entities/models'
import { skins } from '../entities/ped'
import type { RegionalWater } from '../systems/regionalWater'

const shoe = 0x303739
const neoprene = 0x243b49
const zipper = 0x587e87
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

function wetCloth(color: number, wetness: number) {
  const shade = 1 - .24 * wetness
  const red = Math.round((color >> 16) * shade)
  const green = Math.round((color >> 8 & 255) * (shade + .025 * wetness))
  const blue = Math.round((color & 255) * (shade + .05 * wetness))
  return red << 16 | green << 8 | blue
}

/** Only fabric changes tint. Skin, hair, fit and selected outfit remain the same. */
export function wetSwimAppearance(look: LeadAppearance, wetness: number): LeadAppearance {
  if (!(wetness > 0)) return look
  const wet = clamp(wetness, 0, 1)
  return {
    ...look,
    jacket: wetCloth(look.jacket, wet), trousers: wetCloth(look.trousers, wet),
    trim: wetCloth(look.trim, wet), cap: wetCloth(look.cap, wet), pack: wetCloth(look.pack, wet),
    sleeves: look.sleeves === undefined ? undefined : wetCloth(look.sleeves, wet),
  }
}

function head(m: Models, look: LeadAppearance, skin: number, y: number, z: number, time: number, tilt: number, scuba: boolean) {
  const width = look.faceWidth ?? 1, length = look.faceLength ?? 1
  m.part('round', 0, y, z, .147 * width, .177 * length, .14, skin, 0, 0, tilt)
  if (scuba) {
    m.part('box', 0, y + .024, z + .127, .259 * width, .117, .055, 0x234957, 0, 0, tilt)
    m.part('box', 0, y + .026, z + .158, .215 * width, .079, .012, 0x6babae, 0, 0, tilt)
    m.part('box', 0, y - .066, z + .141, .089, .045, .042, 0x45585c)
  } else drawFace(m, 0, y + .024, z + .135, width, look.variant, time)
  if (look.hairStyle && look.hairStyle !== 'cap') {
    drawLeadHair(m, look, 0, y + .036, z - .034, 0, tilt, Math.sin(time * 2.2) * .12)
  } else {
    m.part('box', 0, y + .134, z - .023, .291 * width, .084, .233, look.cap, -.08, 0, tilt)
    m.part('box', 0, y + .108, z + .125, .291 * width, .028, .133, look.cap, -.08, 0, tilt)
  }
}

function paddle(m: Models, look: LeadAppearance, skin: number, stroke: number, time: number, effort: number) {
  const shift = Math.sin(stroke) * effort, lift = shift * .22
  m.part('box', 0, .44, -.17, .45, .42, .33, look.jacket, -.13)
  m.part('box', 0, .26, -.17, .36, .24, .31, look.trousers)
  m.part('box', 0, .61, -.08, .145, .16, .143, skin)
  head(m, look, skin, .81, -.079, time, -shift * .10, false)
  for (const side of [-1, 1]) {
    const handY = .53 + side * lift, handZ = .33 + side * shift * .26
    const elbowY = .45 + side * lift * .5
    m.segment('box', side * .205, .56, -.09, side * .31, elbowY, .10, .133, .139, look.sleeves ?? look.jacket)
    m.segment('box', side * .31, elbowY, .10, side * .44, handY, handZ, .103, .105, look.sleeves ?? look.jacket)
    m.part('round', side * .44, handY, handZ, .063, .057, .068, skin)
    m.segment('box', side * .114, .23, -.14, side * .17, .20, .53, .163, .175, look.trousers)
    m.part('box', side * .17, .163, .62, .17, .105, .268, shoe, -.18)
    m.segment('box', side * .88, .53 + side * lift * 2, .33 + side * shift * .52,
      side * 1.21, .53 + side * lift * 2.75, .33 + side * shift * .72, .174, .041, 0xe4af50)
  }
  m.segment('box', -.91, .53 - lift * 2, .33 - shift * .54, .91, .53 + lift * 2, .33 + shift * .54, .037, .037, 0x4c4b41)
}

/** The local swimmer uses the standard actor batches and alpha-blended water pose. */
export function drawSwimmer(m: Models, water: RegionalWater, appearance: LeadAppearance, time: number, alpha: number) {
  const mode = water.mode
  if (!mode || m.remaining('box') < 30 || m.remaining('round') < 12) return
  const pose = water.sample(alpha)
  const kayak = mode === 'kayak', scuba = mode === 'scuba'
  const look = wetSwimAppearance(appearance, water.wetness)
  const skin = look.skin ?? skins[look.variant % skins.length]
  const wave = water.wave(pose.x, pose.z, time)
  const effort = clamp(pose.speed / (kayak ? 4.1 : 1.88), 0, 1)
  const depth = Math.max(0, water.surface - pose.y)
  const climb = water.climbProgress
  const upright = clamp(climb * 2.4, 0, 1)
  const afloat = 1 - clamp(depth * 2.7, 0, 1)
  const bottom = water.bottom(pose.x, pose.z)
  const wading = clamp((1.08 - (water.surface - bottom)) / .81, 0, 1) * afloat * (1 - upright)
  const flat = Math.max(effort, 1 - afloat) * (1 - upright) * (1 - wading)
  const stroke = pose.stroke
  const breast = scuba ? 0 : flat * afloat * (1 - pose.freestyle)
  // A shared sweep and a delayed, bilateral kick distinguish breaststroke from the crawl.
  const pull = Math.max(0, Math.sin(stroke))
  const recovery = Math.max(0, Math.sin(stroke - 1.12))
  const glide = .5 + .5 * Math.cos(stroke)
  const tuck = .5 - .5 * Math.cos(stroke - .32)
  const whip = Math.max(0, Math.sin(stroke - 2.81))
  const bob = (.027 * Math.sin(stroke * .74) + .026 * Math.cos(stroke * 2) * effort) * afloat + .036 * breast * pull
  const y = pose.y + wave * afloat + bob - .08 * upright
  m.at(pose.x, y, pose.z, pose.yaw, pose.roll * (1 - upright), kayak ? wave * .25 : 0, look.height ?? 1, look.bodyWidth ?? 1)
  if (kayak) {
    paddle(m, look, skin, stroke, time, effort)
    return
  }

  const shirt = scuba ? neoprene : look.jacket, sleeve = scuba ? neoprene : look.sleeves ?? shirt
  const pants = scuba ? 0x263f50 : look.trousers
  const shoulderY = .034 - flat * .087 + upright * .68 + wading * .72
  const shoulderZ = flat * .294
  const hipY = -.411 + flat * .229 + upright * .76 + wading * .84
  const hipZ = -.047 - flat * .307
  m.segment('box', 0, shoulderY + .045, shoulderZ, 0, hipY + .084, hipZ + .082, .434, .293, shirt)
  m.part('box', 0, hipY, hipZ, .353, .211, .246, pants, flat * .91)
  const headY = shoulderY + .213 + flat * .028 + Math.sin(stroke) * .047 * effort * afloat + .06 * breast * pull
  const headZ = shoulderZ + .074 + flat * .156
  m.segment('box', 0, shoulderY, shoulderZ, 0, headY - .094, headZ, .136, .14, skin)
  head(m, look, skin, headY, headZ, time, -pose.roll * .54, scuba)

  if (scuba) {
    m.part('round', 0, (shoulderY + hipY) * .5 + .152, (shoulderZ + hipZ) * .5 - .09,
      .114, .119, .329, 0xd1a55f, (1 - flat) * .97)
    m.part('box', 0, shoulderY + .104, shoulderZ - .093, .346, .046, .116, zipper)
  }

  for (const side of [-1, 1]) {
    const cycle = stroke + (side < 0 ? Math.PI : 0)
    const reach = Math.cos(cycle), lift = Math.sin(cycle), kick = Math.sin(cycle * 1.56)
    const tread = (1 - flat) * (1 - upright) * (1 - wading)
    const step = lift * wading * effort
    const elbowX = side * mix(.315 + .071 * (1 - flat) + tread * reach * .035, .20 + .33 * pull + .10 * recovery, breast)
    const elbowY = shoulderY + mix(-.045 + (flat * Math.max(0, lift) * .255 + upright * .22 + tread * lift * .04) * afloat,
      -.055 - .075 * recovery, breast)
    const elbowZ = shoulderZ + mix(-.04 + reach * (flat * .18 + tread * .068), .035 + .28 * glide, breast)
    const palmX = side * mix(.428 - flat * .105 - upright * .078 + tread * reach * .076, .095 + .49 * pull, breast)
    const palmY = shoulderY + mix(-.06 + lift * (.241 * flat + .048 * tread) * afloat + upright * (.33 + .05 * lift),
      -.11 + .064 * recovery, breast)
    const palmZ = shoulderZ + mix(.151 + reach * (.49 * flat + .12 * tread) + upright * .24, .13 + .53 * glide, breast)
    m.segment('box', side * .191, shoulderY, shoulderZ, elbowX, elbowY, elbowZ, .144, .153, sleeve)
    m.segment('box', elbowX, elbowY, elbowZ, palmX, palmY, palmZ, .113, .113, sleeve)
    m.part('round', palmX, palmY, palmZ, .065, .055, .084, skin)

    const kneeX = side * mix(.117 + .075 * (1 - flat), .12 + .16 * tuck, breast)
    const kneeY = hipY + mix(-.317 * (1 - flat) + kick * (.068 * flat + .067 * tread) + upright * .096,
      -.03 - .11 * tuck, breast)
    const kneeZ = hipZ + mix(-.33 * flat + .136 * (1 - flat) + upright * .12 + .085 * tread * kick + .17 * step,
      -.32 + .16 * tuck, breast)
    const floor = bottom - y + .057 + Math.max(0, .128 * step)
    const footX = side * mix(.13, .13 + .38 * whip, breast)
    const footY = Math.max(floor, hipY + mix(-.694 * (1 - flat) + kick * (.142 * flat + .081 * tread) + upright * .18,
      -.06 + .19 * tuck, breast))
    const footZ = mix(kneeZ - .319 * flat - .169 * (1 - flat) + upright * .18 + .12 * tread * kick + .18 * step,
      hipZ - .68 + .36 * tuck, breast)
    m.segment('box', side * .107, hipY, hipZ, kneeX, kneeY, kneeZ, .164, .184, pants)
    m.segment('box', kneeX, kneeY, kneeZ, footX, footY, footZ, .139, .154, pants)
    m.part('box', footX, footY - .036, footZ - flat * .055, scuba ? .19 : .17, .102, scuba ? .37 : .253, shoe,
      flat * mix(.23 + kick * .18, .08 + .48 * tuck, breast), side * .54 * breast * whip, side * .08 * (1 - flat))
  }
}
