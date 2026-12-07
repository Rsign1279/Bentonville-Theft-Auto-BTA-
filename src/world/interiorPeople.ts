import type {Models} from '../entities/models'
import {jackets, skins} from '../entities/ped'
import type {InteriorPerson} from './interiorPlan'

const trousers = 0x364450
const shoes = 0x413a35
const hair = [0x42332e, 0x613e2a, 0x27292b, 0x71665c]

/** Small everyday poses use the player's existing box batch, without separate meshes or AI. */
export function drawInteriorPeople(models: Models, people: readonly InteriorPerson[], originX: number, originZ: number,
  time: number, visible: (x: number, z: number) => boolean) {
  for (const [index, person] of people.entries()) {
    let x = person.x, z = person.z, yaw = person.yaw ?? Math.PI
    const beat = time + index * 2.39
    const walking = person.action === 'walk' && person.to
    let moving = 0
    if (walking) {
      const dx = walking[0] - x, dz = walking[1] - z
      const step = beat * 2.1 / Math.max(1, Math.hypot(dx, dz))
      const offset = .5 - .5 * Math.cos(step)
      x += dx * offset
      z += dz * offset
      const forward = Math.sin(step) >= 0 ? 1 : -1
      moving = Math.abs(Math.sin(step))
      yaw = Math.atan2(dx * forward, dz * forward)
    }
    x += originX
    z += originZ
    if (!visible(x, z)) continue

    const seated = person.action === 'read'
    const size = .94 + index % 5 * .025
    const hip = seated ? .51 : .94
    const shoulder = hip + .49
    const skin = skins[(index + 2) % skins.length]
    const shirt = jackets[(index + 1) % jackets.length]
    const swing = Math.sin(beat * 5) * .23 * moving
    const turn = .07 * Math.sin(beat * 1.15)
    const writing = person.action === 'desk'
    const reaching = person.action === 'work' || writing
    const stretch = person.action === 'stretch' ? .62 + .20 * Math.sin(beat) : 0
    const talk = person.action === 'chat' ? Math.max(0, Math.sin(beat * 1.5)) : 0
    models.at(x, 0, z, yaw, turn * .15, 0, size, size)
    models.part('box', 0, hip, 0, .35, .22, .25, trousers)
    models.part('box', 0, hip + .285, 0, .43, .45, .28, shirt)
    models.part('box', 0, shoulder + .075, .02, .115, .13, .11, skin)
    models.part('box', 0, shoulder + .232, .02, .26, .27, .25, skin, seated ? .16 : 0, turn)
    models.part('box', 0, shoulder + .363, -.006, .275, .093, .264, hair[index % hair.length], 0, turn)
    for (const side of [-1, 1]) {
      const footZ = seated ? .29 : swing * side
      const footY = Math.max(0, swing * side) * .3
      const kneeY = seated ? .46 : .46 + Math.max(0, swing * side) * .23
      const kneeZ = seated ? .28 : footZ * .65
      const legX = side * .105
      models.segment('box', legX, hip - .035, 0, legX, kneeY, kneeZ, .15, .18, trousers)
      models.segment('box', legX, kneeY, kneeZ, legX, .116 + footY, footZ, .14, .145, trousers)
      models.part('box', legX, .064 + footY, footZ + .064, .156, .116, .264, shoes)

      const shoulderX = side * .256
      const gesture = side === 1 ? talk : 0
      const handX = shoulderX + side * (.028 + stretch * .67 + gesture * .11)
      const handY = shoulder - .47 + stretch + gesture * .29 + (seated || reaching ? .16 : 0)
      const handZ = (seated || reaching ? .34 : .08) + side * swing + gesture * .11
      const elbowY = shoulder - .25 + stretch * .54
      const elbowZ = handZ * .37
      models.segment('box', shoulderX, shoulder, 0, shoulderX + side * stretch * .3, elbowY, elbowZ, .132, .145, shirt)
      models.segment('box', shoulderX + side * stretch * .3, elbowY, elbowZ, handX, handY, handZ, .108, .113, shirt)
      models.part('box', handX, handY, handZ, .094, .104, .098, skin)
    }
    if (seated) {
      models.part('box', -.089, shoulder - .285, .366, .176, .024, .22, 0xd8b470, .21, .04, -.12)
      models.part('box', .089, shoulder - .285, .366, .176, .024, .22, 0xf1dcab, .21, -.04, .12)
    }
  }
}
