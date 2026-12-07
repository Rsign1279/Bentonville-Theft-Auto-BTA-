import type {LeadAppearance} from '../../entities/leadAppearance'
import type {PedPalette} from '../../entities/ped'
import {DETOUR_NAMES as names} from './dialogue'

export const detourMayaLook = {
  variant: 2, height: 1, skin: 0xae7b56, hair: 0x272522, hairStyle: 'short',
  jacket: 0x8a6048, sleeves: 0x8a6048, trousers: 0x444946, trim: 0x514039,
  cap: 0x272522, pack: 0x494138, backpack: false,
} as const satisfies LeadAppearance

const festivalCast = new Map<string, PedPalette>([
  [names.maya, detourMayaLook],
  [names.organizer, {jacket: 0x756287, sleeves: 0x665676, trousers: 0x4c4557, trim: 0xd4a384, skin: 0xbf876a, hair: 0x433131}],
  [names.dispatcher, {jacket: 0x457796, sleeves: 0x365e7a, trousers: 0x354553, trim: 0xadbdc0, skin: 0xd4a582, hair: 0x312a29}],
  [names.formerDispatcher, {jacket: 0xc1924b, sleeves: 0xa87a40, trousers: 0x454954, trim: 0x6e503d, skin: 0xc78d72, hair: 0x543529}],
  [names.eli, {jacket: 0x63536f, sleeves: 0x52455f, trousers: 0x343d4b, trim: 0xa9a0ad, skin: 0xd1a78c, hair: 0x4d3c39}],
  [names.rosa, {jacket: 0xb86551, sleeves: 0xc97a60, trousers: 0x534746, trim: 0xe7c6a5, skin: 0xa97454, hair: 0x392d2a}],
  [names.ada, {jacket: 0xc99e41, sleeves: 0xa68035, trousers: 0x484d54, trim: 0xf1d77b, skin: 0xd9a985, hair: 0x857066}],
  [names.wes, {jacket: 0x568256, sleeves: 0x456c4b, trousers: 0x555749, trim: 0xdaa75f, skin: 0xb88661, hair: 0x4b3628}],
  [names.pickupVolunteer, {jacket: 0x4b9095, sleeves: 0x397983, trousers: 0x434f61, trim: 0xc6d4bb, skin: 0xdcb099, hair: 0x795846}],
  [names.loadingAttendant, {jacket: 0xa77650, sleeves: 0x8c603d, trousers: 0x465257, trim: 0xe3bd79, skin: 0xb98460, hair: 0x4c3227}],
  [names.deskVolunteer, {jacket: 0x6b79a6, sleeves: 0x58658c, trousers: 0x4b5367, trim: 0xc7b9d3, skin: 0xe0b595, hair: 0x6a4d40}],
  [names.plazaVolunteer, {jacket: 0x647743, sleeves: 0x52663c, trousers: 0x46564e, trim: 0xd3bc77, skin: 0xac7758, hair: 0x42352c}],
  [names.squareVolunteer, {jacket: 0x9f6082, sleeves: 0x845371, trousers: 0x574557, trim: 0xd5a595, skin: 0xa06d53, hair: 0x342827}],
  [names.lotAttendant, {jacket: 0x71815e, sleeves: 0x5e6d50, trousers: 0x4c574d, trim: 0xc7b882, skin: 0x8d614a, hair: 0x382c28}],
  [names.boardChair, {jacket: 0x456e71, sleeves: 0x3b5e63, trousers: 0x3f5357, trim: 0xd5ac71, skin: 0xb98261, hair: 0x60534a}],
  [names.stageVolunteer, {jacket: 0x96665e, sleeves: 0x81544c, trousers: 0x4a4f5d, trim: 0xc5a2ad, skin: 0xa16b50, hair: 0x40312e}],
  [names.trailSteward, {jacket: 0x5f8580, sleeves: 0x4e726d, trousers: 0x4f5749, trim: 0xc6b575, skin: 0xbe805d, hair: 0x544234}],
])

/** Color the existing crowd silhouette without adding another part or batch. */
export function detourCastLook(name?: string): PedPalette | undefined {
  return name === undefined ? undefined : festivalCast.get(name)
}
