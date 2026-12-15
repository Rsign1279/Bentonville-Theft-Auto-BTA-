import type {LeadAppearance} from './leadAppearanceType';

/** Option order is part of the numeric wire format. Add new presets at the end. */
export const avatarChoices = {
  body: [
    {label: 'Compact', height: .94, bodyWidth: 1.07},
    {label: 'Classic', height: 1, bodyWidth: 1},
    {label: 'Tall', height: 1.07, bodyWidth: .95},
  ],
  face: [
    {label: 'Round', faceWidth: 1.06, faceLength: .94},
    {label: 'Oval', faceWidth: .97, faceLength: 1.07},
    {label: 'Defined', faceWidth: 1.10, faceLength: 1.03},
  ],
  hair: [
    {label: 'Trail cap', hairStyle: 'cap', hair: 0x443127},
    {label: 'Short part', hairStyle: 'short', hair: 0x221d1b},
    {label: 'Long waves', hairStyle: 'long', hair: 0x553623},
    {label: 'Rounded curls', hairStyle: 'curly', hair: 0x302321},
    {label: 'Tied back', hairStyle: 'tied', hair: 0x654632},
  ],
  skin: [
    {label: 'Peach', skin: 0xe6b695},
    {label: 'Sand', skin: 0xd4a07d},
    {label: 'Golden brown', skin: 0xb68260},
    {label: 'Copper brown', skin: 0x9d674e},
    {label: 'Umber', skin: 0x784d3b},
    {label: 'Deep brown', skin: 0x58362a},
  ],
  outfit: [
    {label: 'Creekside Layers', jacket: 0x777e4e, trousers: 0x403c38, trim: 0x546345,
      sleeves: 0x938a6f, cap: 0x536653, pack: 0x62543c, backpack: true},
    {label: 'Square Weekend', jacket: 0x385968, trousers: 0x314259, trim: 0x27404c,
      sleeves: 0x385968, cap: 0x627b8a, pack: 0x4d5362, backpack: false},
    {label: 'Market Morning', jacket: 0xa46b44, trousers: 0x444b59, trim: 0x774c39,
      sleeves: 0x8d654e, cap: 0x675d53, pack: 0x534238, backpack: false},
    {label: 'Park Volunteer', jacket: 0x44776a, trousers: 0x6f6551, trim: 0x355c54,
      sleeves: 0x749385, cap: 0x445e50, pack: 0x484c39, backpack: true},
    {label: 'Library Day', jacket: 0x76576f, trousers: 0x454652, trim: 0x594558,
      sleeves: 0xa69783, cap: 0x60425b, pack: 0x474650, backpack: false},
    // Indices from FIRST_SHOP_OUTFIT on are Town Shop sets: the server only accepts them from an owner.
    {label: 'Lantern Festival', jacket: 0xb4472f, trousers: 0x2f3440, trim: 0xe0a63c,
      sleeves: 0xd9b36a, cap: 0xe0a63c, pack: 0x5a2f2a, backpack: false},
    {label: 'Tailgate Night', jacket: 0x9d2f3a, trousers: 0x23262e, trim: 0xe8e2d2,
      sleeves: 0xe8e2d2, cap: 0x9d2f3a, pack: 0x23262e, backpack: false},
    {label: 'Trailhead Ranger', jacket: 0x3f5b3a, trousers: 0x6b5a3f, trim: 0xb9a35d,
      sleeves: 0x56704d, cap: 0x6b5a3f, pack: 0x7a6a45, backpack: true},
    {label: 'Orchard Gold', jacket: 0xcf9a2e, trousers: 0x4a4038, trim: 0x8c5f22,
      sleeves: 0xe3c377, cap: 0x8c5f22, pack: 0x5b4630, backpack: false},
    {label: 'Lakeshore Regatta', jacket: 0xf0eee6, trousers: 0x25406b, trim: 0x25406b,
      sleeves: 0xf0eee6, cap: 0x2d5b8f, pack: 0x3b4d66, backpack: false},
    {label: 'Moonlit Bridge', jacket: 0x34305a, trousers: 0x1f2233, trim: 0x8f8ac9,
      sleeves: 0x4a4580, cap: 0x8f8ac9, pack: 0x2b2a44, backpack: true},
  ],
} as const;

export type AvatarOptions = Readonly<{[K in keyof typeof avatarChoices]: number}>;
export const defaultAvatarOptions: AvatarOptions = Object.freeze({body: 1, face: 0, hair: 0, skin: 2, outfit: 0});

// 0 is the original appearance. For any other ID subtract 1, then read this layout:
// bits 0–1 body, 2–3 face, 4–6 hair, 7–9 skin, 10–13 outfit.
const ID_LIMIT = 1 << 14;
/** Outfits below this index are free; the rest are Town Shop purchases (see core/customization). */
export const FIRST_SHOP_OUTFIT = 5;
export const isShopOutfit = (outfit: number) => outfit >= FIRST_SHOP_OUTFIT;
const indexValid = (index: number, choices: readonly unknown[]) =>
  Number.isInteger(index) && index >= 0 && index < choices.length;

export function encodeAvatar(options: AvatarOptions): number | null {
  if (!options || typeof options !== 'object') return null;
  const {body, face, hair, skin, outfit} = options;
  if (!indexValid(body, avatarChoices.body) || !indexValid(face, avatarChoices.face) ||
      !indexValid(hair, avatarChoices.hair) || !indexValid(skin, avatarChoices.skin) ||
      !indexValid(outfit, avatarChoices.outfit)) return null;
  return 1 + (body | face << 2 | hair << 4 | skin << 7 | outfit << 10);
}

export function decodeAvatar(id: unknown): AvatarOptions | null {
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > ID_LIMIT) return null;
  const value = id - 1;
  const options = {body: value & 3, face: (value >> 2) & 3, hair: (value >> 4) & 7,
    skin: (value >> 7) & 7, outfit: (value >> 10) & 15};
  return encodeAvatar(options) === id ? options : null;
}

export function isAvatarId(id: unknown): id is number {
  return id === 0 || decodeAvatar(id) !== null;
}

/** The outfit index inside an avatar ID (0 for the original look). */
export function avatarOutfit(id: unknown): number {
  return decodeAvatar(id)?.outfit ?? 0;
}

/** Same body, face, hair and skin with another outfit. Null when the ID or outfit is invalid. */
export function withAvatarOutfit(id: number, outfit: number): number | null {
  const options = decodeAvatar(id) ?? defaultAvatarOptions;
  return encodeAvatar({...options, outfit});
}

/** What a player without the right to a Town Shop outfit wears instead: the free default outfit. */
export function freeAvatar(id: unknown): number {
  const options = decodeAvatar(id);
  if (!options || !isShopOutfit(options.outfit)) return typeof id === 'number' && isAvatarId(id) ? id : 0;
  return encodeAvatar({...options, outfit: 0}) ?? 0;
}

const looks = new Map<number, LeadAppearance>();

/** Only valid combinations enter the cache, so every preset has a stable render object. */
export function avatarAppearance(id: unknown): LeadAppearance | null {
  if (typeof id !== 'number' || id === 0) return null;
  const cached = looks.get(id);
  if (cached) return cached;
  const options = decodeAvatar(id);
  if (!options) return null;

  const {body, face, hair, skin, outfit} = options;
  const {height, bodyWidth} = avatarChoices.body[body];
  const {faceWidth, faceLength} = avatarChoices.face[face];
  const {hairStyle, hair: hairColor} = avatarChoices.hair[hair];
  const {jacket, trousers, trim, sleeves, cap, pack, backpack} = avatarChoices.outfit[outfit];
  const look: LeadAppearance = Object.freeze({variant: 0, height, bodyWidth, faceWidth, faceLength,
    hairStyle, hair: hairColor, skin: avatarChoices.skin[skin].skin, jacket, trousers, trim, sleeves, cap, pack, backpack});
  looks.set(id, look);
  return look;
}
