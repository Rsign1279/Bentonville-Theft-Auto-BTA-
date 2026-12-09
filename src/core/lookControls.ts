interface Switch { value: number }
interface LookControls { ao: Switch; reflections: Switch; lock: { ao: number | null; reflections: number | null } }

/** One live switchboard across dynamically imported chunks. */
export const lookControls: LookControls = ((globalThis as { __btaLookControls?: LookControls }).__btaLookControls ??=
  { ao: { value: 0 }, reflections: { value: 0 }, lock: { ao: null, reflections: null } });
