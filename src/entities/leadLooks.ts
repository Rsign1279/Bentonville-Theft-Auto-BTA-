import type {LeadAppearance} from './leadAppearance';

/** Original campaign outfits, shared by the local gait and remote character renderer. */
export const leadLooks = {
  raul: {
    id: 'raul', name: 'Raul', variant: 4, height: 1.06,
    skin: 0xa16c4e, hair: 0x1b1715, hairStyle: 'short',
    jacket: 0x3f5a78, trousers: 0x6b6250, trim: 0x31465c, sleeves: 0x3f5a78,
    cap: 0x1b1715, pack: 0x434a44, backpack: false,
  },
  samantha: {
    id: 'samantha', name: 'Samantha', variant: 0, height: .93,
    skin: 0xb98260, hair: 0x34241a, hairStyle: 'long',
    jacket: 0x407d77, trousers: 0x354c61, trim: 0x2a5e61, sleeves: 0x86796c,
    cap: 0x34241a, pack: 0x45534f, backpack: false,
  },
} as const satisfies Record<'raul' | 'samantha', LeadAppearance & {id: string; name: string}>;
