/** BC1 for a square power-of-two grayscale albedo. Each 4×4 block stores 16 texels in eight bytes. */
export function encodeGrayBc1(gray: Uint8Array, size: number) {
  if (size < 1 || (size & (size - 1)) !== 0 || size * size !== gray.length) {
    throw new RangeError('BC1 surface maps require a square power-of-two pixel grid');
  }
  const mips: { data: Uint8Array; width: number; height: number }[] = [];
  let source = gray;
  let width = size;
  for (;;) {
    const blocks = Math.ceil(width / 4);
    const data = new Uint8Array(blocks * blocks * 8);
    const view = new DataView(data.buffer);
    const values = new Uint8Array(16);
    for (let blockY = 0; blockY < blocks; blockY++) {
      for (let blockX = 0; blockX < blocks; blockX++) {
        let min = 255, max = 0;
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 4; x++) {
            const sy = Math.min(width - 1, blockY * 4 + y);
            const sx = Math.min(width - 1, blockX * 4 + x);
            const value = source[sy * width + sx];
            values[y * 4 + x] = value;
            min = Math.min(min, value);
            max = Math.max(max, value);
          }
        }
        const dark = Math.floor(min * 63 / 255);
        const light = Math.ceil(max * 63 / 255);
        const offset = (blockY * blocks + blockX) * 8;
        view.setUint16(offset, neutral565(light), true);
        view.setUint16(offset + 2, neutral565(dark), true);
        let indices = 0;
        if (light !== dark) for (let pixel = 0; pixel < 16; pixel++) {
          // Palette indices are ordered light, dark, 2/3 light, and 1/3 light.
          const closest = Math.round(3 * (values[pixel] * 63 / 255 - dark) / (light - dark));
          indices |= BC1_INDICES[closest] << (pixel * 2);
        }
        view.setUint32(offset + 4, indices, true);
      }
    }
    mips.push({ data, width, height: width });
    if (width === 1) return mips;

    const half = width / 2;
    const downsample = new Uint8Array(half * half);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const top = (y * width + x) * 2;
        downsample[y * half + x] = Math.round((source[top] + source[top + 1] + source[top + width] + source[top + width + 1]) * .25);
      }
    }
    source = downsample;
    width = half;
  }
}

const BC1_INDICES = [1, 3, 2, 0] as const;

function neutral565(green: number) {
  const redBlue = Math.round(green * 31 / 63);
  return (redBlue << 11) | (green << 5) | redBlue;
}
