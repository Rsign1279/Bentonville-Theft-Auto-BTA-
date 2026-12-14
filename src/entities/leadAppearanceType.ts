/** Shared with the Worker to validate appearance presets without renderer types. */
export interface LeadAppearance {
  readonly variant: number;
  readonly jacket: number;
  readonly trousers: number;
  readonly trim: number;
  readonly cap: number;
  readonly pack: number;
  readonly skin?: number;
  readonly hair?: number;
  readonly hairStyle?: 'cap' | 'short' | 'long' | 'curly' | 'tied';
  readonly hairLength?: number;
  readonly height?: number;
  readonly bodyWidth?: number;
  readonly faceWidth?: number;
  readonly faceLength?: number;
  readonly sleeves?: number;
  readonly backpack?: boolean;
}
