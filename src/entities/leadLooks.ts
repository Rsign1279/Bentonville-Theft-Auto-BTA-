import type {LeadAppearance} from './leadAppearance';

/** Original looks used by the multiplayer roster and its stable avatar descriptors. */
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

/** Story silhouettes and everyday outfits for the in-engine cast. */
export const campaignLeadLooks = {
  raul: {
    ...leadLooks.raul, height: 1.09, bodyWidth: 1.045, faceWidth: 1.04, faceLength: 1.025,
    hair: 0x181616, jacket: 0x425574, trousers: 0x695948, sleeves: 0x425574,
  },
  samantha: {
    ...leadLooks.samantha, height: .925, bodyWidth: .94, faceWidth: .94, faceLength: .96,
    hair: 0x2a1e19, hairLength: 1.24, jacket: 0x567d73, trim: 0x355d58,
  },
} as const satisfies Record<'raul' | 'samantha', LeadAppearance & {id: string; name: string}>;
