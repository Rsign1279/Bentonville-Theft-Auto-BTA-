import {createOzarkRidges} from '../world/ozarkRidges';
import * as THREE from 'three';
import {mieLobe} from '../core/aerialPerspective';
import type {Quality, RealismTier} from '../core/graphics';
import {disableRoadMoistureMap, updateRoadMoistureMap} from '../core/remasterRendering';
import {ReplicaRadiance} from '../core/replicaRadiance';
import {RegionalWeather, regionalDaySeconds, type Pavement, type RegionalWeatherReading} from './regionalWeather';
import {ozarkCrest, ozarkSun} from '../world/ozarkAtmosphere';
import {replicaCloudBytes, replicaCloudVolumeBytes, replicaCloudVolumeSize} from '../world/replicaCloudAtlas';

const TAU = Math.PI * 2;
const SHADOW_SPAN = 110;
const SHADOW_SIZE = 1024;
const smooth = THREE.MathUtils.smoothstep;
const wrapHour = (hour: number) => ((hour % 24) + 24) % 24;

/**
 * Golden-hour weight from the sun's altitude (sin of its elevation angle).
 * Exactly zero above GOLDEN_TOP so the matched Classic day scene keeps its
 * look; peaks as the sun meets the horizon and fades out through dusk.
 */
export const GOLDEN_TOP = .34;
export function goldenHour(altitude: number) {
  if (altitude >= GOLDEN_TOP || altitude <= -.2) return 0;
  return (1 - smooth(altitude, .02, GOLDEN_TOP)) * smooth(altitude, -.2, -.04);
}
/** Lowest sun height for the shadow light: lower near dusk makes longer shadows. */
export function shadowSunFloor(golden: number) { return 17 - 9 * golden; }
/** Cloud texture offset per second from the regional wind (east-west component). */
export const CLOUD_WIND_DRIFT = .00011;

function generator(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function horizonArt() {
  const w = 1024, h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const rng = generator(2481);

  const cloud = (x: number, y: number, width: number, height: number, strength: number) => {
    for (const wrap of [-w, 0, w]) {
      ctx.save()
      ctx.translate(x + wrap, y)
      ctx.scale(width, height)
      const vapor = ctx.createRadialGradient(-.12, -.24, .08, 0, 0, 1)
      vapor.addColorStop(0, `rgba(0,0,255,${strength})`)
      vapor.addColorStop(.52, `rgba(0,0,255,${strength * .54})`)
      vapor.addColorStop(1, 'rgba(0,0,255,0)')
      ctx.fillStyle = vapor
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    }
  }

  // A baked panorama keeps the mixed summer clouds independent of render
  // resolution. Broad banks feather into small puffs along their upper edges.
  for (let i = 0; i < 13; i++) {
    const x = i * w / 13 + (rng() - .5) * 68
    const y = 33 + rng() * 76
    const width = 19 + rng() * 28
    const height = (1 - y / 151) * (11 + rng() * 15)
    cloud(x, y+.3*height, width, height*.58, .46)
    for (let j = 0; j < 12; j++) {
      const offset = (rng() - .5) * width * 1.8
      const shoulder = 1 - Math.abs(offset / width)
      cloud(x+offset, y-shoulder*height*.69 + (rng()-.5)*height*.43,
        width*(.15+rng()*.37), height*(.28+rng()*.58), .20+rng()*.27)
    }
  }
  for (let i = 0; i < 14; i++) {
    cloud(rng()*w, 19 + rng()*106, 16 + rng()*50, 1.0 + rng()*2.0, .08 + rng()*.11)
  }

  // Compressed banks sit low in the same panorama. Their fine edges remain in the
  // world view at street level instead of only showing when the camera tilts upward.
  for (let i = 0; i < 11; i++) {
    const x = (i + .38 + rng() * .24) * w / 11
    const y = 105 + rng() * 16
    const width = 26 + rng() * 44
    cloud(x, y, width, 3.6 + rng() * 4.8, .22 + rng() * .18)
    cloud(x - width * .28, y - 3.5, width * .52, 1.5 + rng() * 2.6, .12 + rng() * .13)
    cloud(x + width * .24, y + 1.9, width * .82, 1.2 + rng() * 1.7, .095 + rng() * .11)
  }

  // Pack independent terrain silhouettes and cloud cover into one mipmapped
  // atlas. Direct byte writes preserve color outside the alpha-channel ridge.
  const clouds = ctx.getImageData(0, 0, w, h).data;
  const pixels = new Uint8Array(w * h * 4);
  const channels = [0, 1, 3];
  for (let column = 0; column < w; column++) {
    const turn = (column + .5) / w;
    const tops = channels.map((_, layer) => ozarkCrest(turn, layer));
    for (let row = 0; row < h; row++) {
      const start = ((h - 1 - row) * w + column) * 4;
      pixels[start + 2] = clouds[(row * w + column) * 4 + 2];
      for (let layer = 0; layer < channels.length; layer++) {
        const coverage = THREE.MathUtils.clamp((row + .5 - tops[layer]) / 1.25 + .5, 0, 1);
        pixels[start + channels[layer]] = 255 * coverage;
      }
    }
  }
  const art = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat);
  art.name = 'Ozark ridge and cloud atlas';
  art.wrapS = THREE.RepeatWrapping;
  art.magFilter = THREE.LinearFilter;
  art.minFilter = THREE.LinearMipmapLinearFilter;
  art.generateMipmaps = true;
  art.needsUpdate = true;
  return art;
}

function replicaCloudArt() {
  const clouds = new THREE.DataTexture(replicaCloudBytes(), 1024, 288, THREE.RGBAFormat);
  clouds.name = 'Original Ozark cumulus and cirrus relief';
  clouds.wrapS = THREE.RepeatWrapping;
  clouds.magFilter = THREE.LinearFilter;
  clouds.minFilter = THREE.LinearMipmapLinearFilter;
  clouds.generateMipmaps = true;
  clouds.needsUpdate = true;
  return clouds;
}

function replicaCloudVolume() {
  const clouds = new THREE.Data3DTexture(replicaCloudVolumeBytes(), ...replicaCloudVolumeSize);
  clouds.name = 'Original Ozark cloud density and erosion';
  clouds.format = THREE.RGFormat;
  clouds.wrapS = THREE.RepeatWrapping;
  clouds.wrapT = THREE.RepeatWrapping;
  clouds.wrapR = THREE.RepeatWrapping;
  clouds.magFilter = THREE.LinearFilter;
  clouds.minFilter = THREE.LinearMipmapLinearFilter;
  clouds.generateMipmaps = true;
  clouds.needsUpdate = true;
  return clouds;
}

/**
 * Keep a distant LOD ring legible from flight while fading its last edge into
 * the humid Ozark horizon. Ground cameras retain more local contrast.
 */
export function replicaAtmosphere(reach: number, clearance: number, cloud: number, airborne: boolean) {
  const humidity = THREE.MathUtils.clamp(cloud, 0, 1);
  const loft = airborne ? smooth(clearance, 12, 240) : 0;
  if (!airborne) return {near: 185 - 116 * humidity, far: 1240 - 770 * humidity, loft};
  const radius = Math.max(420, reach);
  return {near: radius * (.22 + .12 * loft - .17 * humidity),
    far: radius * (.97 - .25 * humidity), loft};
}

function makeSky(software: boolean, replica: boolean) {
  const uniforms = {
    art: { value: horizonArt() }, upper: { value: new THREE.Color() },
    lower: { value: new THREE.Color() }, distant: { value: new THREE.Color() },
    ridge: { value: new THREE.Color() }, middleRidge: { value: new THREE.Color() }, cloud: { value: new THREE.Color() },
    cloudBase: { value: new THREE.Color() },
    solar: { value: new THREE.Vector3() }, sunlight: { value: new THREE.Color() },
    moonlight: { value: new THREE.Color('#ddebf3') },
    sunBlend: { value: 1 }, moonBlend: { value: 0 }, horizonBlend: { value: .18 },
    cloudSun: { value: .53 }, cloudOpacity: { value: .93 }, drift: { value: 0 },
    observer: {value: new THREE.Vector3()},
    aerialLoft: {value: 0}, aerialHaze: {value: new THREE.Color()},
    cloudRelief: {value: null as THREE.Texture | null}, canopyHumidity: {value: 0},
    cloudVolume: {value: null as THREE.Data3DTexture | null},
    atmosphere: {value: null as THREE.Texture | null},
    // The sky probe keeps the painted crests; the visible sky hands them to the ridge mesh.
    ridgePaint: {value: 1},
  };
  if (software) uniforms.art.value.minFilter = THREE.LinearMipmapNearestFilter;
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: `
      uniform vec3 observer;
      varying vec3 ray;
      varying vec2 st;
      varying vec2 terrainSt;
      void main() {
        ray = position;
        st = uv;
        vec3 tangent = vec3(position.z,0.,-position.x);
        terrainSt = uv+vec2(dot(tangent,observer),observer.y);
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      uniform sampler2D art;
      uniform vec3 upper, lower, distant, middleRidge, ridge, cloud, cloudBase, solar, sunlight, moonlight;
      uniform float sunBlend, moonBlend, horizonBlend, cloudSun, cloudOpacity, drift, ridgePaint;
      #ifdef REPLICA_CLOUD_VOLUME
        uniform sampler3D cloudVolume;
        uniform sampler2D atmosphere;
        uniform float canopyHumidity;
      #elif defined(REPLICA_CLOUD_RELIEF)
        uniform sampler2D cloudRelief;
        uniform float canopyHumidity;
      #endif
      ${replica ? 'uniform float aerialLoft; uniform vec3 aerialHaze;' : ''}
      varying vec3 ray;
      varying vec2 st;
      varying vec2 terrainSt;
      ${mieLobe}

      #ifdef REPLICA_CLOUD_VOLUME
      // The volume is in world metres so a banking aircraft sees parallax.
      // View-ray extinction and sun-ray extinction share the same density.
      const float cloudFloor = 315.;
      const float cloudCeiling = 602.;
      float cloudDensity(vec3 p, float level, bool billows) {
        float layer = (p.y - cloudFloor) / (cloudCeiling - cloudFloor);
        if (layer <= 0. || layer >= 1.) return 0.;
        vec2 location = p.xz + vec2(drift * 1400., -drift * 130.);
        // The rotated macro grid selects independent detached banks, with
        // clear air between them. Cell edges always sample zero density.
        vec2 bankSpace = mat2(.81, -.59, .59, .81) * location / 620.;
        vec2 base = floor(bankSpace);
        vec2 character = textureLod(cloudVolume, vec3(base.x * .073 + .17, .19, base.y * .067 + .21), 0.).rg;
        float selection = fract(dot(character, vec2(14.57, 12.31)));
        if (selection < .42 - .40 * canopyHumidity) return 0.;
        vec2 shift = (character - .5) * .30;
        vec2 radius = vec2(.25,.21) + character * .17;
        vec2 within = fract(bankSpace);
        vec2 shear = vec2(.09, -.055) * (layer - .30);
        vec2 displacement = (within - .5 - shift - shear) / radius;
        float horizontal = dot(displacement, displacement);
        if (horizontal > 2.1) return 0.;
        vec3 texturePoint = vec3(location.x * .0019, .13 + layer * .49 + character.y * .31, location.y * .0019);
        vec2 field = textureLod(cloudVolume, texturePoint, level).rg;
        float shell = (layer - (.30 + character.y * .19)) / (.31 + character.x * .17);
        vec2 branch = displacement * 1.73 - vec2(selection > .69 ? .98 : -.99, character.x - .35);
        float lobe = .89 - dot(branch, branch) - (shell-.27) * (shell-.27) * 1.26;
        vec2 shoulder = displacement * 1.96 + vec2(.67 - character.y * 1.34, -.63);
        float upperPuff = .62 - dot(shoulder, shoulder) - (shell-.48) * (shell-.48) * 1.82;
        float profile = max(max(lobe, upperPuff), 1. - horizontal - shell * shell) + (field.x - .57) * 2.09;
        profile -= (.52 - field.y) * .43;
        // A finer octave breaks the soft outline into cauliflower billows.
        // Only the fraying edge pays for the lookup; cores and sun rays skip it.
        if (billows && profile > -.2 && profile < .9) {
          vec2 lumps = textureLod(cloudVolume, texturePoint * 3.3 + .37, level).rg;
          profile += (lumps.r + lumps.g - 1.) * .62 * (1. - smoothstep(.45, .9, profile));
        }
        float edge = smoothstep(.02, .58, profile);
        vec2 seam = min(within, 1. - within);
        return edge * smoothstep(.015,.095,min(seam.x,seam.y)) * smoothstep(.025, .18, layer) * (1. - smoothstep(.72, 1., layer));
      }

      vec3 integrateReplicaClouds(vec3 clearSky, vec3 dir, float sunDot) {
        float vertical = dir.y;
        if (abs(vertical) < .018) return clearSky;
        float start = (cloudFloor - cameraPosition.y) / vertical;
        float end = (cloudCeiling - cameraPosition.y) / vertical;
        float first = max(0., min(start, end)), last = min(3300., max(start, end));
        if (last <= first) return clearSky;
        float segment = (last - first) / 20.;
        // Shift the integration grid by a stable sub-pixel phase so oblique
        // rays cannot resolve the fixed sample planes as cloud stripes.
        float phase = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 p = cameraPosition + dir * (first + mix(.09,.91,phase) * segment);
        vec3 color = vec3(0.);
        float transmission = 1.;
        // A broad forward lobe lights the silver rim while the back of the
        // cloud receives blue atmospheric light and a small ground bounce.
        float spread = 1.38 - 1.22 * sunDot;
        float forward = .49 * inversesqrt(spread * spread * spread);
        vec3 blueSky = texture2D(atmosphere, vec2(.5, .84)).rgb;
        vec3 skylight = mix(cloudBase * .47, blueSky, .31) + cloud * .18;
        float silver = .85 * mieLobe(sunDot);
        float distanceDensity = 1. - smoothstep(1300.,3300.,first);
        float level = min(1.35, log2(1. + first * .00065));
        for (int i = 0; i < 20; i++) {
          float density = cloudDensity(p, level, first < 1500.);
          if (density > .03) {
            float opticalDepth = density * .034 * segment * distanceDensity;
            float sunDepth = cloudDensity(p + solar * 68., level + .22, false) * 2.4;
            // Light that has bounced inside the cloud reaches deeper than the
            // direct beam, so shadowed flanks stay luminous rather than black.
            float transmittedSun = max(exp(-sunDepth), .3 * exp(-sunDepth * .25)) * sunBlend;
            float extinction = exp(-opticalDepth);
            float haze = smoothstep(470., 3500., first + float(i) * segment);
            float elevationLight=smoothstep(.15,.71,(p.y-cloudFloor)/(cloudCeiling-cloudFloor));
            vec3 shadedBase=skylight*mix(vec3(.71,.79,.93),vec3(1.12,1.08,1.03),elevationLight);
            // Heavy weather greys the undersides.
            shadedBase *= 1. - .34 * canopyHumidity * (1. - elevationLight);
            vec3 lit = shadedBase + sunlight * transmittedSun * (.29 + .2*elevationLight + min(1.1, forward) * .47);
            // Silver lining: thin edges between the eye and the sun throw the
            // light forward.
            lit += sunlight * transmittedSun * silver * (1. - smoothstep(.08, .62, density));
            lit /= 1. + .17*max(0.,max(max(lit.r,lit.g),lit.b)-.61);
            // Distant banks take on the air's colour, blue first.
            color += transmission * (1. - extinction) * mix(lit, clearSky, 1. - pow(vec3(1. - haze * .74), vec3(.8, 1., 1.3)));
            transmission *= extinction;
            if (transmission < .06) { transmission = 0.; break; }
          }
          p += dir * segment;
        }
        return clearSky * transmission + color;
      }

      // Thin wind-combed ice high above the cumulus, two lookups per sky pixel.
      vec3 highCirrus(vec3 sky, vec3 dir, float sunDot) {
        if (dir.y < .08) return sky;
        vec2 plane = mat2(.83, -.56, .56, .83) * (dir.xz / (dir.y + .16)) + vec2(drift * 1.7, 0.);
        float sheet = textureLod(cloudVolume, vec3(plane.x * .13, .41, plane.y * .44), 0.).r;
        float strands = textureLod(cloudVolume, vec3(plane.x * .41, .77, plane.y * 1.45), 0.).g;
        float cover = smoothstep(.5, .76, sheet * .72 + strands * .34) * smoothstep(.08, .34, dir.y)
          * (1. - .75 * canopyHumidity);
        vec3 ice = cloud * .9 + sunlight * (.08 + .6 * mieLobe(sunDot)) * sunBlend;
        return mix(sky, ice, cover * .32);
      }

      // A far cumulus bank rolling behind the Ozark ridges: flat undersides,
      // billowed tops, lit from the sun's side. It has no parallax, so it stays
      // out of the raymarch and fades away in flight.
      vec3 horizonBank(vec3 sky, vec3 dir, float sunDot) {
        if (dir.y < .05 || dir.y > .3) return sky;
        // Whole repeats around the compass keep the join invisible.
        float turn = atan(dir.z, dir.x) * .159154943;
        vec3 at = vec3(turn * 3. + drift * 1.6, dir.y * 2.1, .37);
        float mass = textureLod(cloudVolume, at, 0.).r;
        float detail = textureLod(cloudVolume, vec3(turn * 9. + drift * 4.8, dir.y * 6.5, .71), 0.).g;
        float body = mass + (detail - .5) * .3 - max(0., dir.y - .13) * 2.3 + canopyHumidity * .2;
        float cover = smoothstep(.49, .62, body) * smoothstep(.066, .096, dir.y) * (1. - smoothstep(.22, .3, dir.y));
        if (cover <= 0.) return sky;
        // Density a little way toward the sun: less there means a lit face.
        vec2 lean = vec2(dir.z * solar.x - dir.x * solar.z, max(.15, solar.y));
        float ahead = textureLod(cloudVolume, at + vec3(lean.x * .022, lean.y * .075, 0.), 0.).r;
        float lit = clamp(.45 + (mass - ahead) * 3.2 + (dir.y - .135) * 3.5, 0., 1.);
        vec3 bank = mix(cloudBase * (.86 - .2 * canopyHumidity), cloud * .96, lit);
        bank += sunlight * sunBlend * (lit * .1 + mieLobe(sunDot) * (.16 + .9 * (1. - smoothstep(.2, .9, cover))));
        bank = mix(bank, sky, .34);
        return mix(sky, bank, cover * .92 * (1. - smoothstep(.04, .2, aerialLoft)));
      }

      #endif

      vec3 shadeSky() {
        // The atlas is four times wider than tall. Guard the band limits by
        // the bilinear footprint of the larger trilinear mip before branching.
        vec2 dx = dFdx(st);
        vec2 dy = dFdy(st);
        vec2 footprint = abs(dx)+abs(dy);
        float bandPad = .004 + 2.*(4.*footprint.x+footprint.y);
        float lo = terrainSt.y-bandPad;
        float hi = st.y+bandPad;
        if (terrainSt.y+bandPad < .455) {
          ${replica ? `
          // Beyond the streamed seam, a humid horizon turns into the same
          // warm/cool dust as the geometry fog, even under a banking camera.
          float below = 1.-smoothstep(.28,.454,terrainSt.y);
          vec3 air = aerialHaze * (1. + (sunlight*1.3 - .35) * mieLobe(dot(normalize(ray), solar)) * .34 * sunBlend);
          return mix(air, ridge, below*(1.-.86*aerialLoft));
          ` : 'return ridge;'}
        }

        ${software ? `
        // The interpolated sphere ray is already close to unit length.
        vec3 dir = ray * (1.5 - 0.5 * dot(ray, ray));
        ` : 'vec3 dir = normalize(ray);'}
        float height = max(0., dir.y);
        float sunlightDot = dot(dir, solar);
        ${software ? 'if (abs(sunlightDot) > .99) sunlightDot = dot(normalize(ray), solar);' : ''}
        float altitude = min(height*1.46,1.);
        vec3 ink = mix(lower, upper, mix(sqrt(altitude),altitude,.45));
        #ifdef REPLICA_CLOUD_VOLUME
        vec3 direction = normalize(ray);
        vec2 airUv = vec2(.5 + atan(direction.z, direction.x) * .159154943,
          .5 + asin(clamp(direction.y, -.015, 1.)) * .318309886);
        vec3 radiance = texture2D(atmosphere, airUv).rgb;
        // Compress the visible solar halo without clipping its channels. The
        // uncompressed values still light the scene through the environment.
        ink = radiance / (1. + .48 * max(max(radiance.r, radiance.g), radiance.b));
        // At flight height, the line of sight grazes the hazy boundary layer.
        // Match its lower sky tint to the haze used by the distant ridges.
        float flightHorizon = smoothstep(.02, .15, aerialLoft) *
          (1. - smoothstep(.008, .15, direction.y));
        ink = mix(ink, mix(lower, aerialHaze, .28), flightHorizon * .85);
        #endif
        float horizonGlow = 0.;
        if (sunBlend > 0.) {
          float glow = max(0.,sunlightDot);
          float glow2 = glow*glow;
          float glow4 = glow2*glow2;
          horizonGlow = glow4 * (1.-smoothstep(.01,.47,height));
          // The solar disc, limb darkened and reddened by the longer air path
          // as it sinks. No HDR textures or raymarches.
          float disc = smoothstep(.999975,.999992,sunlightDot);
          float limb = 1. - .3 * clamp((1.-sunlightDot) * 60000., 0., 1.);
          vec3 discColor = sunlight * mix(vec3(1.,.66,.42), vec3(1.2), smoothstep(.02,.3,solar.y)) * limb;
          #ifndef REPLICA_CLOUD_VOLUME
          // Rayleigh phase: the blue is brightest toward and away from the sun
          // and deepest at right angles to it. Mie forward scattering adds the
          // aureole, pooling along the horizon where the air path is longest.
          ink *= 1. + (sunlightDot*sunlightDot - .42) * .17 * sunBlend;
          ink = mix(ink,sunlight,min(1., mieLobe(sunlightDot)*.22 + horizonGlow*horizonBlend)*sunBlend);
          #endif
          ink = mix(ink,discColor,disc * sunBlend);
        }
        if (moonBlend > 0.) {
          float moon = smoothstep(.99994,.999976,-sunlightDot);
          ink = mix(ink,moonlight,moon*moonBlend);
        }
        // Shifted clouds and fixed ridges only share a narrow horizon band.
        #ifdef REPLICA_CLOUD_VOLUME
        ink = highCirrus(ink, dir, sunlightDot);
        ink = horizonBank(ink, dir, sunlightDot);
        ink = integrateReplicaClouds(ink, dir, sunlightDot);
        #elif defined(REPLICA_CLOUD_RELIEF)
        if (height > .007) {
          // Cloud banks are painted into angular elevation bands. Their
          // packed slopes change from sunny silver edges to blue ambient
          // bowls with the same sun that lights the terrain.
          vec2 uv = vec2(st.x + drift * .53, clamp(height / .61, 0., 1.));
          vec4 body = texture2D(cloudRelief, uv);
          vec2 slope = (body.gb - .5) * 1.9;
          vec3 tangent = vec3(dir.z, 0., -dir.x);
          vec2 sunward = uv + vec2(dot(tangent, solar)*.004, max(.019,solar.y*.043));
          float ceiling = texture2D(cloudRelief,sunward).r;
          float incidence = clamp(.65 + slope.x * dot(tangent, solar) * .46 + slope.y * solar.y * .29
            + (body.r - ceiling) * .39,.28,1.);
          float cover = smoothstep(.044,.91, body.r);
          float scatter = smoothstep(.12,.59,body.r) * (1. - smoothstep(.65,.95,body.r)) * pow(max(0.,sunlightDot), 6.);
          vec3 shaded = mix(cloudBase * .73, cloud * .92, incidence * (1. - canopyHumidity*.38));
          shaded = mix(shaded, sunlight, scatter * sunBlend * .20);
          float cloudRim = smoothstep(.013,.104,height);
          ink = mix(ink, mix(cloudBase, cloud, .73), body.a * cloudRim * .19);
          ink = mix(ink, shaded, cover * cloudRim * (.92 + .06 * canopyHumidity));
        }
        #else
        if (hi > .493) {
          float cloudInk = texture2DGradEXT(art,vec2(st.x+drift,st.y),dx,dy).b;
          vec3 cloudColor = mix(cloudBase,mix(cloud,sunlight,horizonGlow*cloudSun),smoothstep(.10,.64,cloudInk));
          ink = mix(ink,cloudColor,cloudInk*cloudOpacity);
        }
        #endif
        if (lo < .564) {
          vec4 marks = texture2DGradEXT(art,terrainSt,dx,dy) * ridgePaint;
          ${replica ? `
          ink = mix(ink,mix(distant,aerialHaze,.42+.44*aerialLoft),marks.r);
          ink = mix(ink,mix(middleRidge,aerialHaze,.35+.52*aerialLoft),marks.g);
          ink = mix(ink,mix(ridge,aerialHaze,.27+.65*aerialLoft),marks.a);
          ` : `
          ink = mix(ink,distant,marks.r);
          ink = mix(ink,middleRidge,marks.g);
          ink = mix(ink,ridge,marks.a);
          `}
        }
        return ink;
      }
      void main() {
        gl_FragColor = vec4(shadeSky(),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9000;
  return { mesh, uniforms };
}

const rainProfile = {
  software: {segments: 88, width: 28, brightness: .37},
  performance: {segments: 144, width: 32, brightness: .36},
  balanced: {segments: 216, width: 37, brightness: .34},
  cinematic: {segments: 288, width: 42, brightness: .33},
};

function makeRain() {
  const rng = generator(169);
  const count = rainProfile.cinematic.segments;
  const coords = new Float32Array(count * 6), tips = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = rng(), y = rng(), z = rng();
    coords.set([x, y, z, x, y, z], i * 6);
    tips[i * 2 + 1] = .30 + rng() * .52;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  geo.setAttribute('tip', new THREE.BufferAttribute(tips, 1));
  const uniforms = {
    phase: {value: new THREE.Vector2()}, focus: {value: new THREE.Vector3()},
    width: {value: rainProfile.balanced.width}, alpha: {value: 0}, lean: {value: new THREE.Vector2()},
  };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms, toneMapped: false,
    vertexShader: `
      uniform vec2 phase;
      uniform vec3 focus;
      uniform float width;
      uniform vec2 lean;
      attribute float tip;
      varying float edge;
      void main() {
        vec3 cell = fract(position + vec3(phase.x,-phase.y,0.) - focus/vec3(width,22.,width))-.5;
        float distanceSq = max(dot(cell.xz,cell.xz),cell.y*cell.y);
        // Both ends share this value. A fully faded streak can be clipped
        // before its fragments reach the transparent framebuffer blend.
        if (distanceSq >= .26) {
          edge = 0.;
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        vec3 world = focus + cell*vec3(width,22.,width);
        world += vec3(-.14+lean.x,1.,.04+lean.y)*tip;
        vec4 view = viewMatrix*vec4(world,1.);
        edge = (1.-smoothstep(.17,.26,distanceSq))
          * smoothstep(.7,2.,-view.z);
        gl_Position = projectionMatrix*view;
      }`,
    fragmentShader: `
      uniform float alpha;
      varying float edge;
      void main() {
        gl_FragColor = vec4(.50,.65,.73,alpha*edge);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.LineSegments(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, uniforms };
}

function swatches(day: string, dusk: string, night: string, rain: string) {
  return [day, dusk, night, rain].map(s => new THREE.Color(s));
}

const top = swatches('#2f6fc0', '#315e9d', '#0b1630', '#58697f');
const bottom = swatches('#bcd6ee', '#f5bd98', '#2a3850', '#a5b4c1');
const far = swatches('#a3bcd3', '#b0a2b4', '#2b3a50', '#96a4b2');
const middle = swatches('#8da8b4', '#8d889a', '#263345', '#84939e');
const near = swatches('#708b84', '#746d7a', '#1c2836', '#738087');
const vapor = swatches('#fffaf1', '#f9d5bf', '#3b4860', '#cfd6d7');
const direct = swatches('#fff4e6', '#ffc18e', '#b4c6ea', '#ccd8e2');
const dome = swatches('#bcd4ff', '#b9cdf0', '#a6b6dc', '#d2dfe9');
const ground = swatches('#cdbb9d', '#bc9b81', '#4c5a76', '#939fa5');
const goldenSun = new THREE.Color('#ffa65e');
const goldenHorizon = new THREE.Color('#ffa77a');
const goldenCloud = new THREE.Color('#ffc39a');
const stormCloudBase = new THREE.Color('#647285');
const replicaZenith = new THREE.Color('#2b609e');
const replicaHorizon = new THREE.Color('#cbdce9');
const replicaSkylight = new THREE.Color('#dbe6ef');

export class Weather {
  hour = 16.15;
  wet = 0;
  night = 0;
  readonly groundLight = new THREE.Color();
  private elapsed = 0;
  private readonly regional = new RegionalWeather();
  private useRegionalWeather = false;
  private regionalBlend = 0;
  private fixtureWeather = false;
  private airCover = 0;
  private hemiLoft = 0;
  private rainRate = 0;
  private roadMoistureEnabled = false;
  private readonly pavementAt = (x: number, z: number) => this.regional.sample(x, z).pavement;
  regionalReading: RegionalWeatherReading | null = null;
  private readonly sky: ReturnType<typeof makeSky>;
  private readonly ridges: ReturnType<typeof createOzarkRidges>;
  private readonly rain = makeRain();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight();
  private readonly fog = new THREE.Fog(0xe6d2b2, 175, 1350);
  private readonly solar = new THREE.Vector3();
  private readonly lightRight = new THREE.Vector3();
  private readonly lightUp = new THREE.Vector3();
  private readonly daySun = new THREE.Color('#fff3cf');
  private readonly duskSun = new THREE.Color('#ffe1ae');
  private twilight = 0;
  golden = 0;
  private windDrift = 0;
  private daylight = 1;
  private activeRainSegments = 0;
  private replicaTier: RealismTier = 0;
  private radiance?: ReplicaRadiance;
  private shortSunMap = false;

  constructor(scene: THREE.Scene, cameraLayer: number, software = false, private readonly replica = false) {
    this.sky = makeSky(software, replica);
    const ridges = this.ridges = createOzarkRidges(this.sky.uniforms, {software, haze: replica,
      // The Square: the replica's surveyed frame, or the original map's origin.
      anchor: replica ? [553, -905] : [0, 0]});
    const paint = (value: number) => () => {
      this.sky.uniforms.ridgePaint.value = ridges.visible ? value : 1;
      this.sky.mesh.material.uniformsNeedUpdate = true;
    };
    this.sky.mesh.onBeforeRender = paint(0);
    this.sky.mesh.onAfterRender = paint(1);
    this.rain.mesh.layers.set(cameraLayer);
    scene.add(this.sky.mesh, ridges, this.rain.mesh, this.hemi, this.sun, this.sun.target);
    scene.fog = this.fog;
    this.sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    const half = SHADOW_SPAN / 2;
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 275 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -.00045;
    this.sun.shadow.normalBias = .048;
    this.shadows(true);
    this.update(0, 0, 0);
  }

  shadows(enabled: boolean) {
    this.sun.castShadow = enabled;
  }

  /** One small, cached map for the explicit High and Ultra software presets. */
  softwareReplicaShadows(enabled: boolean) {
    const small = this.replica && enabled;
    if (small === this.shortSunMap) return;
    this.shortSunMap = small;
    const sun = this.sun.shadow;
    const size = small ? 768 : SHADOW_SIZE;
    const half = (small ? 110 : SHADOW_SPAN) * .5;
    sun.map?.dispose();
    sun.map = null;
    sun.mapSize.set(size, size);
    Object.assign(sun.camera, {left: -half, right: half, top: half, bottom: -half});
    sun.camera.updateProjectionMatrix();
    sun.normalBias = small ? .035 : .048;
    sun.bias = small ? -.00055 : -.00045;
    sun.radius = small ? 1.38 : 1;
    sun.intensity = small ? .95 : 1;
  }

  setReplicaArtTier(tier: RealismTier) {
    if (!this.replica || tier === this.replicaTier) return;
    const changed = Math.min(tier, 2) !== Math.min(this.replicaTier, 2);
    this.replicaTier = tier;
    if (!changed) return;
    const mat = this.sky.mesh.material;
    delete mat.defines.REPLICA_CLOUD_VOLUME;
    delete mat.defines.REPLICA_CLOUD_RELIEF;
    if (tier >= 2) {
      this.sky.uniforms.cloudVolume.value ??= replicaCloudVolume();
      this.radiance ??= new ReplicaRadiance();
      this.sky.uniforms.atmosphere.value = this.radiance.texture;
      mat.defines.REPLICA_CLOUD_VOLUME = 1;
    } else if (tier === 1) {
      this.sky.uniforms.cloudRelief.value ??= replicaCloudArt();
      mat.defines.REPLICA_CLOUD_RELIEF = 1;
    }
    mat.needsUpdate = true;
  }

  get directionalSun() { return this.sun; }

  /** The visible sky sphere, shared so an environment probe can render it alone. */
  get skyMesh() { return this.sky.mesh; }
  get sunDirection() { return this.solar; }
  get sunColor() { return this.sun.color; }
  get replicaRadianceTexture() { return this.replicaTier >= 2 ? this.radiance?.texture : undefined; }
  get horizonColor() { return this.sky.uniforms.lower.value; }
  get zenithColor() { return this.sky.uniforms.upper.value; }
  get hazeColor() { return this.sky.uniforms.distant.value; }
  get fogRange() { return { near: this.fog.near, far: this.fog.far }; }
  get fogColor() { return this.fog.color; }

  captureRain(x:number,z:number) {
    this.fixtureWeather = true;
    this.regionalBlend = 0;
    this.elapsed=150;
    this.update(0,x,z);
  }

  get regionalWeatherEnabled() { return this.useRegionalWeather; }

  setRegionalWeather(enabled: boolean) {
    this.useRegionalWeather = enabled;
    this.fixtureWeather = false;
  }

  resetRegionalWeather() {
    this.regional.reset();
    this.regionalBlend = 0;
    this.fixtureWeather = false;
    this.regionalReading = null;
    this.windDrift = 0;
    this.clearRoadMoisture();
  }

  saveRegionalWeather() { return this.regional.snapshot(); }

  restoreRegionalWeather(value: unknown) {
    if (!this.regional.restore(value)) return false;
    this.regionalBlend = this.useRegionalWeather && !this.fixtureWeather ? 1 : 0;
    this.clearRoadMoisture();
    return true;
  }

  forecastAt(x: number, z: number, secondsAhead = 0, pavement: Pavement = 'ordinary') {
    return this.regional.sample(x, z, pavement, secondsAhead);
  }

  windAt(x: number, z: number) {
    if (!this.regionalBlend) return {x: 0, z: 0};
    const wind = this.regional.sample(x, z);
    return {x: wind.windX * this.regionalBlend, z: wind.windZ * this.regionalBlend};
  }

  get rainSegments() { return this.activeRainSegments; }

  private clearRoadMoisture() {
    if (!this.roadMoistureEnabled) return;
    this.roadMoistureEnabled = false;
    disableRoadMoistureMap();
  }

  prepareFrame(camera: THREE.Camera, quality: Quality, software: boolean, outdoor: boolean, history: number) {
    const {x, y, z} = camera.position;
    // The original map's Low preset keeps its painted crests and draw budget.
    this.ridges.visible = this.replica || quality !== 'performance';
    const parallaxRadius = TAU * 9200;
    this.sky.uniforms.observer.value.set(x / parallaxRadius, THREE.MathUtils.clamp(y - 3, -20, 360) / 18800, z / parallaxRadius);
    if (outdoor && this.regionalBlend > 0) {
      this.roadMoistureEnabled = true;
      updateRoadMoistureMap(camera.position.x, camera.position.z, this.regional.seconds, this.regionalBlend, this.pavementAt);
    } else if (this.regionalBlend === 0) this.clearRoadMoisture();
    const profile = rainProfile[software ? 'software' : quality];
    const visible = outdoor && this.rainRate > .035;
    this.rain.mesh.visible = visible;
    const segments = visible ? Math.round(profile.segments * (.46 + .54 * this.rainRate)) : 0;
    if (segments !== this.activeRainSegments) {
      this.activeRainSegments = segments;
      this.rain.mesh.geometry.setDrawRange(0, segments * 2);
    }
    if (!visible) return;
    const time = Math.max(0,this.elapsed - history);
    const uniforms = this.rain.uniforms;
    const view = camera.matrixWorld.elements;
    uniforms.width.value = profile.width;
    uniforms.phase.value.set((time * 2.1 / profile.width) % 1, (time * 17 / 22) % 1);
    uniforms.focus.value.set(camera.position.x-view[8]*6, Math.max(2,camera.position.y), camera.position.z-view[10]*6);
    uniforms.alpha.value = smooth(this.rainRate,.035,.82) * profile.brightness;
    uniforms.lean.value.set(
      -(this.regionalReading?.windX ?? 0) * this.regionalBlend * .038,
      -(this.regionalReading?.windZ ?? 0) * this.regionalBlend * .038,
    );
  }

  /** Match the weather sightline to the active flyover ring, independently of physics streaming. */
  prepareReplicaFrame(camera: THREE.Camera, reach: number, airborne: boolean, groundY = 38, outdoor = true, time = this.elapsed) {
    if (!this.replica) return;
    if (this.replicaTier >= 2 && this.radiance && (outdoor || this.radiance.texture.version === 0)) {
      this.radiance.update(this.solar, this.airCover, (outdoor ? camera.position.y : groundY) + 260, time);
    }
    if (!outdoor) return;
    const {near, far, loft} = replicaAtmosphere(reach, camera.position.y - groundY, this.airCover, airborne);
    this.fog.near = near;
    this.fog.far = far;
    if (this.replicaTier >= 2 && this.radiance) {
      this.fog.color.copy(this.sky.uniforms.lower.value).lerp(this.sky.uniforms.distant.value, .55 + this.night * .10);
      this.fog.color.lerp(this.radiance.horizon, .33 - .22 * this.night);
    }
    this.sky.uniforms.aerialLoft.value = loft;
    // Pass 36: the sun/sky contrast boost (.765 vs the street-level .80 fill) applies only at aerial camera height.
    if (this.replicaTier < 2 && loft !== this.hemiLoft) {
      this.hemi.intensity += (this.hemiLoft - loft) * .035;
      this.hemiLoft = loft;
    }
    this.sky.uniforms.aerialHaze.value.copy(this.fog.color);
    if (this.shortSunMap && this.replicaTier >= 2) {
      // A small orthographic shadow map still covers visible rooftops on a
      // flyover. Quantize the footprint so banking does not resize the map.
      const clearance = Math.max(0,camera.position.y-groundY);
      const span = airborne ? Math.min(450,110+Math.round(clearance/24)*34) : 110;
      const shadowCamera = this.sun.shadow.camera;
      const half = span*.5;
      if(shadowCamera.right!==half){
        Object.assign(shadowCamera,{left:-half,right:half,top:half,bottom:-half});
        shadowCamera.updateProjectionMatrix();
      }
      const view=camera.matrixWorld.elements;
      const ahead=airborne&&view[9]>.16?Math.min(310,clearance/view[9]):0;
      const texel=span/this.sun.shadow.mapSize.x;
      const x=Math.round((camera.position.x-view[8]*ahead)/texel)*texel;
      const z=Math.round((camera.position.z-view[10]*ahead)/texel)*texel;
      const target=this.sun.target.position;
      this.sun.position.x+=x-target.x;
      this.sun.position.y+=groundY-target.y;
      this.sun.position.z+=z-target.z;
      target.set(x,groundY,z);
    }
  }

  private tint(target: THREE.Color, palette: THREE.Color[]) {
    target.copy(palette[0]).lerp(palette[1], this.twilight).lerp(palette[2], this.night)
      .lerp(palette[3], this.airCover * (.65 * this.daylight + .065));
  }

  update(dt: number, x: number, z: number) {
    this.elapsed += dt;
    this.regional.advance(dt);
    const targetBlend = this.useRegionalWeather && !this.fixtureWeather ? 1 : 0;
    if (targetBlend !== this.regionalBlend) {
      const blend = THREE.MathUtils.lerp(this.regionalBlend, targetBlend, -Math.expm1(-dt * .85));
      this.regionalBlend = Math.abs(blend - targetBlend) < .0001 ? targetBlend : blend;
    }
    const ordinaryHours = dt / 33;
    const hours = this.regionalBlend ? THREE.MathUtils.lerp(ordinaryHours, dt * 24 / regionalDaySeconds, this.regionalBlend) : ordinaryHours;
    this.hour = wrapHour(this.hour + hours);
    ozarkSun(this.hour, this.solar);
    const altitude = this.replica ? this.solar.y : Math.sin((this.hour - 6) * TAU / 24);
    this.night = 1 - smooth(altitude, -.26, .08);
    this.twilight = 1 - smooth(altitude, .04, .48);
    this.daylight = 1 - this.night;
    this.golden = goldenHour(altitude);
    const front = Math.sin(this.elapsed / 61 - 1.2) * .73 + Math.sin(this.elapsed / 42 - 1.8) * .27;
    const ordinaryWet = smooth(front, .46, .77);
    const local = this.regionalBlend ? this.regional.sample(x, z) : null;
    this.regionalReading = local;
    this.wet = local ? THREE.MathUtils.lerp(ordinaryWet, local.pavement, this.regionalBlend) : ordinaryWet;
    this.rainRate = local ? THREE.MathUtils.lerp(ordinaryWet, local.rain, this.regionalBlend) : ordinaryWet;
    this.airCover = local ? THREE.MathUtils.lerp(ordinaryWet, local.cloud, this.regionalBlend) : ordinaryWet;

    const s = this.sky.uniforms;
    const detailed = this.replicaTier >= 2;
    this.tint(s.upper.value, top);
    this.tint(s.lower.value, bottom);
    this.tint(s.distant.value, far);
    this.tint(s.middleRidge.value, middle);
    this.tint(s.ridge.value, near);
    this.tint(s.cloud.value, vapor);
    if (this.replicaTier > 0) s.canopyHumidity.value = this.airCover;
    if (detailed) {
      s.upper.value.lerp(replicaZenith, .26 * this.daylight * (1 - this.airCover));
      s.lower.value.lerp(replicaHorizon, .25 * this.daylight * (1 - this.airCover));
    }
    s.cloudBase.value.copy(s.upper.value).lerp(s.lower.value,.66)
      .lerp(stormCloudBase, this.airCover * (.27 + .20 * this.daylight));
    s.solar.value.copy(this.solar);
    s.sunlight.value.copy(this.daySun).lerp(this.duskSun, this.twilight);
    const fade = 1-this.airCover*.86;
    s.sunBlend.value = this.daylight > .001 ? this.daylight*fade : 0;
    s.moonBlend.value = this.daylight < .999 ? this.night*fade : 0;
    s.horizonBlend.value = .18+.35*this.twilight;
    s.cloudSun.value = .53*this.daylight;
    s.cloudOpacity.value = .93+.06*this.airCover;
    if (this.regionalBlend > 0 && local) this.windDrift = (this.windDrift + dt * local.windX * this.regionalBlend * CLOUD_WIND_DRIFT) % 1;
    s.drift.value = (this.elapsed * .00036 + this.windDrift) % 1;
    const glow = this.golden * (1 - this.airCover * .8);
    if (glow > 0) {
      s.sunlight.value.lerp(goldenSun, glow * .6);
      s.lower.value.lerp(goldenHorizon, glow * .38);
      s.cloud.value.lerp(goldenCloud, glow * .45);
      s.horizonBlend.value += glow * .22;
      s.cloudSun.value += glow * .3;
    }

    this.fog.color.copy(s.lower.value).lerp(s.distant.value, .55 + this.night * .10);
    this.fog.near = 140 - this.airCover * 85;
    this.fog.far = 1500 - this.airCover * 980;
    this.tint(this.hemi.color, dome);
    this.tint(this.hemi.groundColor, ground);
    if (detailed) this.hemi.color.lerp(replicaSkylight, this.daylight * .71);
    this.hemi.intensity = this.replica
      ? (detailed ? .66 : .80) - this.night * (detailed ? .28 : .36) + this.airCover * .48
      : 1.00 + this.night * .30 + this.airCover * .25;
    if (this.replica && !detailed) this.hemi.intensity -= this.hemiLoft * .035;
    this.tint(this.sun.color, direct);
    if (glow > 0) this.sun.color.lerp(goldenSun, glow * .42);
    const horizonFade = smooth(Math.abs(altitude + .16), .012, .14);
    let solarEnergy = (3.60 - this.night * 3.15) * horizonFade;
    if (this.replica) {
      // Lower sunlight travels through a longer column of air. The softened
      // horizon cutoff covers the last of the visible disc through twilight.
      const airmass = 1 / (.11 + Math.max(0, altitude));
      const transmittance = Math.exp(-.20 * (airmass - 1));
      solarEnergy = .22 * this.night + (detailed ? 4.55 : 3.58) * transmittance * smooth(altitude, -.022, .068);
    }
    this.sun.intensity = solarEnergy * (1 - this.airCover * .80);
    const side = altitude < -.16 ? -1 : 1;
    this.sun.position.copy(this.solar).multiplyScalar(side * 123);
    this.sun.position.y = Math.max(this.sun.position.y, shadowSunFloor(this.golden));
    // Keep the moving shadow projection aligned to its own texels.
    const texel = this.shortSunMap ? 110 / 768 : SHADOW_SPAN / SHADOW_SIZE;
    const target = this.sun.target.position.set(x, 0, z);
    this.lightRight.crossVectors(this.sun.up, this.sun.position).normalize();
    this.lightUp.crossVectors(this.sun.position, this.lightRight).normalize();
    const across = target.dot(this.lightRight), vertical = target.dot(this.lightUp);
    target.addScaledVector(this.lightRight, Math.round(across / texel) * texel - across);
    target.addScaledVector(this.lightUp, Math.round(vertical / texel) * texel - vertical);
    const directWeight=this.sun.intensity*this.sun.position.y/this.sun.position.length();
    this.groundLight.setRGB(
      (this.hemi.color.r*this.hemi.intensity+this.sun.color.r*directWeight)/Math.PI,
      (this.hemi.color.g*this.hemi.intensity+this.sun.color.g*directWeight)/Math.PI,
      (this.hemi.color.b*this.hemi.intensity+this.sun.color.b*directWeight)/Math.PI
    );
    this.sun.position.add(target);
  }
}
