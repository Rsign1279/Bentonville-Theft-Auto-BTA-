import {avatarChoices, FIRST_SHOP_OUTFIT} from '../entities/avatars'

/** Preset ordering is part of the protocol and stored inventory. Append future choices. */
export const cosmeticKinds = ['theme', 'paint', 'decal'] as const
export type CosmeticKind = typeof cosmeticKinds[number]
export type Currency = 'tickets' | 'stamps'
export type WalletView = {tickets: number; stamps: number; owned: number[]}
export type CosmeticItem = {sku: number; name: string; kind: CosmeticKind; preset: number; currency: Currency; cost: number}

export const lobbyThemes = [
  {name: 'Classic', accent: '#fdca6c', surface: '#172a27', highlight: '#fff0d2'},
  {name: 'Paper Lantern', accent: '#ffb77d', surface: '#382423', highlight: '#fff2d8'},
  {name: 'Trailside', accent: '#b8d791', surface: '#203329', highlight: '#f0f6d7'},
  {name: 'Blue Porch', accent: '#acd9f9', surface: '#233043', highlight: '#eef7ff'},
] as const

export const vehiclePaints = [
  {name: 'Factory', color: null},
  {name: 'Lake Blue', color: 0x4e7894},
  {name: 'Maple Gold', color: 0xc48840},
  {name: 'Plum', color: 0x815970},
] as const

export const vehicleDecals = [
  {name: 'Plain'}, {name: 'Creek Stripes'}, {name: 'Ridge Mark'}, {name: 'Sun Tile'},
] as const

export const customizationCatalog: readonly CosmeticItem[] = [
  {sku: 1, name: lobbyThemes[1].name, kind: 'theme', preset: 1, currency: 'tickets', cost: 10},
  {sku: 2, name: lobbyThemes[2].name, kind: 'theme', preset: 2, currency: 'tickets', cost: 15},
  {sku: 3, name: lobbyThemes[3].name, kind: 'theme', preset: 3, currency: 'stamps', cost: 2},
  {sku: 4, name: vehiclePaints[1].name, kind: 'paint', preset: 1, currency: 'tickets', cost: 5},
  {sku: 5, name: vehiclePaints[2].name, kind: 'paint', preset: 2, currency: 'tickets', cost: 10},
  {sku: 6, name: vehiclePaints[3].name, kind: 'paint', preset: 3, currency: 'stamps', cost: 3},
  {sku: 7, name: vehicleDecals[1].name, kind: 'decal', preset: 1, currency: 'tickets', cost: 5},
  {sku: 8, name: vehicleDecals[2].name, kind: 'decal', preset: 2, currency: 'stamps', cost: 1},
  {sku: 9, name: vehicleDecals[3].name, kind: 'decal', preset: 3, currency: 'stamps', cost: 2},
]

export const cosmeticBySku = (sku: unknown) => customizationCatalog.find(item => item.sku === sku)
export const getCosmetic = (kind: CosmeticKind, preset: number) => customizationCatalog.find(item => item.kind === kind && item.preset === preset)
export const isCosmeticPreset = (kind: CosmeticKind, value: unknown): value is number =>
  value === 0 || (typeof value === 'number' && Number.isInteger(value) && !!getCosmetic(kind, value))

/** Town Shop avatar outfits. They are not a protocol "style": they travel in the avatar ID the
 * movement packets already carry, and `preset` is the outfit index inside that ID. Skus are
 * stored inventory, so append only. Earned currency only; there is no real-money path. */
export type OutfitItem = {sku: number; name: string; kind: 'outfit'; preset: number; currency: Currency; cost: number}
const outfitPrices: readonly [Currency, number][] = [
  ['tickets', 40], ['tickets', 40], ['stamps', 4], ['tickets', 60], ['stamps', 5], ['stamps', 6],
]
export const outfitCatalog: readonly OutfitItem[] = outfitPrices.map(([currency, cost], i) => ({
  sku: 101 + i, name: avatarChoices.outfit[FIRST_SHOP_OUTFIT + i].label, kind: 'outfit' as const,
  preset: FIRST_SHOP_OUTFIT + i, currency, cost,
}))
export type ShopItem = CosmeticItem | OutfitItem
export const shopItemBySku = (sku: unknown): ShopItem | undefined => cosmeticBySku(sku) ?? outfitCatalog.find(item => item.sku === sku)
export const outfitByPreset = (preset: unknown) => outfitCatalog.find(item => item.preset === preset)
