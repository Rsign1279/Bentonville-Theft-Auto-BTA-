/** Zero-based forward display stage, shared with the engine sound. */
export function forwardGearIndex(speedMetresPerSecond: number) {
  return Math.min(4, Math.floor(Math.max(0, speedMetresPerSecond) / 9))
}
