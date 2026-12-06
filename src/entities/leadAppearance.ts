export interface LeadAppearance {
  readonly variant: number;
  readonly jacket: number;
  readonly trousers: number;
  readonly trim: number;
  readonly cap: number;
  readonly pack: number;
}

export const defaultLeadAppearance = {
  variant: 1,
  jacket: 0xc57236,
  trousers: 0x333f42,
  trim: 0xa95a34,
  cap: 0x31565a,
  pack: 0x31494b,
} as const satisfies LeadAppearance;
