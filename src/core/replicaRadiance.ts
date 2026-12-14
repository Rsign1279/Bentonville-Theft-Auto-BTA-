import {
  Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter,
  LinearSRGBColorSpace, MathUtils, RepeatWrapping, RGBAFormat, type Vector3,
} from 'three';

const width = 128;
const height = 64;
const planetRadius = 6371;
const atmosphereRadius = planetRadius + 80;
const rayleigh = [.0058, .0135, .0331];
const aerosol = .0042;
const ozone = [.00012, .00036, .00004];
const steps = 14;
const angularTolerance = Math.cos(2 * Math.PI / 180);
const cutTolerance = Math.cos(.18);
const bearings = Array.from({length: width}, (_, col) => {
  const azimuth = ((col + .5) / width - .5) * Math.PI * 2;
  return {x: Math.cos(azimuth), z: Math.sin(azimuth)};
});

/** Ray length through an exponentially stratified atmosphere, in kilometres. */
function column(mu: number, scaleHeight: number) {
  return 2 * scaleHeight / (mu + Math.sqrt(mu * mu + 2 * scaleHeight / planetRadius));
}

/**
 * Integrate single scattering once per direction in a small linear HDR sky.
 * The sun disk stays in the sky shader, so the coarse probe carries only the
 * broad circumsolar light. Materials and the displayed sky use the same air.
 */
export class ReplicaRadiance {
  private readonly pixels = new Uint16Array(width * height * 4);
  private readonly sun = {x: 0, y: 0, z: 0};
  private humidity = -1;
  private altitude = -1;
  private updatedAt = -Infinity;
  readonly horizon = new Color();
  readonly texture = new DataTexture(this.pixels, width, height, RGBAFormat, HalfFloatType);

  constructor() {
    this.texture.name = 'Ozark sky radiance';
    this.texture.mapping = EquirectangularReflectionMapping;
    this.texture.colorSpace = LinearSRGBColorSpace;
    this.texture.wrapS = RepeatWrapping;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
  }

  update(sun: Vector3, humidity: number, elevation: number, now: number) {
    const altitude = MathUtils.clamp(elevation / 1000, .12, 3);
    const angle = sun.x * this.sun.x + sun.y * this.sun.y + sun.z * this.sun.z;
    if (now >= this.updatedAt && now - this.updatedAt < 2.8 &&
        angle > cutTolerance && Math.abs(humidity - this.humidity) < .14) return false;
    if (angle > angularTolerance && Math.abs(humidity - this.humidity) < .04 &&
        Math.abs(altitude - this.altitude) < .08) return false;
    Object.assign(this.sun, {x: sun.x, y: sun.y, z: sun.z});
    this.humidity = humidity;
    this.altitude = altitude;
    this.updatedAt = now;
    this.generate(sun, altitude, humidity);
    this.texture.needsUpdate = true;
    return true;
  }

  private generate(sun: Vector3, altitude: number, humidity: number) {
    const eye = planetRadius + altitude;
    const turbidity = 1 + humidity * 1.2;
    const green = .065 + .035 * humidity;
    const horizon = this.horizon.setRGB(0, 0, 0);
    const rgb = new Float64Array(3);
    const path = Array.from({length: steps}, () =>
      ({distance: 0, radius: 0, densityR: 0, densityM: 0, viewR: 0, viewM: 0, horizon: 0, energy: 0}));
    for (let row = 0; row < height; row++) {
      const latitude = ((row + .5) / height - .5) * Math.PI;
      const viewY = Math.sin(latitude);
      const dy = Math.max(.004, viewY);
      const horizontal = Math.sqrt(1 - dy * dy);
      const ab = eye * dy;
      const length = Math.sqrt(ab * ab + atmosphereRadius * atmosphereRadius - eye * eye) - ab;
      // A whole scanline shares the same view density column. Put more
      // samples near the observer, where the aerosol density changes fastest.
      let viewR = 0, viewM = 0;
      for (let step = 0; step < steps; step++) {
        const segment = length * (2 * step + 1) / (steps * steps);
        const distance = length * step * step / (steps * steps) + segment * .5;
        const radius = Math.sqrt(eye * eye + 2 * ab * distance + distance * distance);
        const h = radius - planetRadius;
        const densityR = Math.exp(-h / 8);
        const densityM = Math.exp(-h / 1.25) * turbidity;
        Object.assign(path[step], {distance, radius, densityR, densityM,
          viewR: viewR + densityR * segment * .5, viewM: viewM + densityM * segment * .5,
          horizon: -Math.sqrt(2 * h / planetRadius) - .008, energy: 20 * segment});
        viewR += densityR * segment;
        viewM += densityM * segment;
      }
      const up = MathUtils.smoothstep(viewY, -.36, .008);
      const daylight = MathUtils.smoothstep(sun.y, -.15, .22);
      const cloud = humidity * daylight * .36;
      for (let col = 0; col < width; col++) {
        const {x, z} = bearings[col];
        const mu = MathUtils.clamp(horizontal * (x * sun.x + z * sun.z) + dy * sun.y, -1, 1);
        const rayPhase = .05968 * (1 + mu * mu);
        const g = .73;
        const miePhase = .07958 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5);
        rgb.fill(0);
        for (const sample of path) {
          const {densityR, densityM} = sample;
          const sunMu = (eye * sun.y + mu * sample.distance) / sample.radius;
          if (sunMu <= sample.horizon) continue;
          const visibility = MathUtils.smoothstep(sunMu, sample.horizon, .012);
          const opticalR = sample.viewR + densityR * column(Math.max(0, sunMu), 8);
          const opticalM = sample.viewM + densityM * column(Math.max(0, sunMu), 1.25);
          for (let channel = 0; channel < 3; channel++) {
            const extinction = (rayleigh[channel] + ozone[channel]) * opticalR + aerosol * opticalM;
            rgb[channel] += sample.energy * visibility * Math.exp(-extinction) *
              (rayleigh[channel] * densityR * rayPhase + aerosol * densityM * miePhase * .86);
          }
        }
        const red = MathUtils.lerp(.026 * daylight + .001, rgb[0] * (1 - cloud) + cloud * .34 + .002, up);
        const grn = MathUtils.lerp(green * daylight + .001, rgb[1] * (1 - cloud) + cloud * .36 + .004, up);
        const blue = MathUtils.lerp(.025 * daylight + .003, rgb[2] * (1 - cloud) + cloud * .38 + .009, up);
        const i = (row * width + col) * 4;
        this.pixels[i] = DataUtils.toHalfFloat(red);
        this.pixels[i + 1] = DataUtils.toHalfFloat(grn);
        this.pixels[i + 2] = DataUtils.toHalfFloat(blue);
        this.pixels[i + 3] = DataUtils.toHalfFloat(1);
        if (row === height / 2) {
          horizon.r += red / width;
          horizon.g += grn / width;
          horizon.b += blue / width;
        }
      }
    }
  }
}
