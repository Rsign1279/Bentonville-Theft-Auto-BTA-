import {sunInscatter} from '../core/aerialPerspective'
import * as THREE from 'three'
import {rand} from './mapData'
import {foliageTiles, photographicTile} from './foliageTiles'

/** A world-scaled repeat shared by the shadowed and simplified terrain. */
export function regionalGroundMap(software: boolean) {
  const size = software ? 256 : 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const random = rand(71521)
  ctx.fillStyle = '#e6e1c8'
  ctx.fillRect(0, 0, size, size)
  // Wrap low grass, iron-rich clay and weathered chert on both tile axes.
  const substrate = ['126,88,58', '108,122,63', '247,246,212', '167,153,113', '111,132,77']
  for (let i = 0; i < 64; i++) {
    const x = random() * size, y = random() * size, radius = (0.031 + random() * .14) * size
    const tint = substrate[i % substrate.length]
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const sx = x + dx, sy = y + dy
      if (sx < -radius || sx > size + radius || sy < -radius || sy > size + radius) continue
      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius)
      gradient.addColorStop(0, `rgba(${tint},.31)`)
      gradient.addColorStop(.44, `rgba(${tint},.21)`)
      gradient.addColorStop(1, `rgba(${tint},0)`)
      ctx.fillStyle = gradient
      ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2)
    }
  }
  for (let i = 0; i < size * 38; i++) {
    const x = Math.floor(random() * size), y = Math.floor(random() * size), w = random() * (size / 170) + .35
    ctx.fillStyle = i % 3 === 0 ? '#64583e38' : i % 3 === 1 ? '#f3eecc51' : '#73914c4e'
    ctx.fillRect(x, y, w, 1)
    if (x + w > size) ctx.fillRect(x - size, y, w, 1)
  }
  // Small chert fragments catch the light at one edge. The fragments stay
  // inside their deposits so their random distribution remains tileable.
  for (let patch = 0; patch < 36; patch++) {
    const spread = size * (.009 + random() * .018)
    const x = spread + random() * (size - 2 * spread), y = spread + random() * (size - 2 * spread)
    for (let chip = 0; chip < 8; chip++) {
      const dx = (random() - .5) * 2 * spread, dy = (random() - .5) * 2 * spread
      const w = size * (.0012 + random() * .0042), h = w * (.45 + random() * .45)
      ctx.fillStyle = '#6e644049'
      ctx.fillRect(x + dx, y + dy, w, h)
      ctx.fillStyle = '#fcf5d572'
      ctx.fillRect(x + dx, y + dy, w * .63, h * .41)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'Ozark grass and clay'
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = software ? 1 : 4
  if (software) map.minFilter = THREE.LinearMipmapNearestFilter
  // The CC0 lawn photograph replaces the painted grain once it decodes.
  return software ? map : photographicTile(foliageTiles.lawn, map)
}

/**
 * Round three (Package A): 1 while the canopy module runs (Medium and up), which
 * swaps the regular two-sine grain for broad value-noise meadow patches so the
 * plane shows no checker from the air. 0 keeps the original output exactly.
 */
const groundDetail = {value: 0}
export function setRegionalGroundDetail(value: number) {
  groundDetail.value = value
}

export function projectRegionalGround(material: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial, software: boolean) {
  material.onBeforeCompile = shader => {
    if (!software) shader.uniforms.regionalGroundDetail = groundDetail
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      // The 9.4 km ground plane and the cutout lake plane share raw metre axes.
      // Hardware: a 3.4 m tile keeps grass blades near their real size, with a broad
      // second sample for variation. Software keeps its one fetch at the old 24 m
      // tile, whose broad patches read better than a uniform fine grain.
      vMapUv = position.xy * (1.0 / ${software ? '24.0' : '3.4'});`)
    shader.vertexShader = `varying float groundDepth;\n${shader.vertexShader}`.replace('#include <project_vertex>',
      '#include <project_vertex>\n groundDepth = -mvPosition.z;')
    shader.fragmentShader = `varying float groundDepth;\nconst vec3 LAWN_MEAN = vec3(.67, .67, .50);\n${software ? '' : `uniform float regionalGroundDetail;
float groundHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float groundNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), u.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`}${shader.fragmentShader}`.replace('#include <map_fragment>', software ? `
        vec3 distantGrass = vec3(.73, .71, .55);
        if (groundDepth < 30.0) {
          float detail = 1.0 - smoothstep(15.0, 30.0, groundDepth);
          diffuseColor.rgb *= mix(distantGrass, mix(LAWN_MEAN, texture2D(map, vMapUv).rgb, .5), detail);
        } else {
          diffuseColor.rgb *= distantGrass;
        }` : `
        // Broad grass and chert bands carry to the horizon without sampling
        // the fine turf texture where its grain falls below a screen pixel.
        float grain = sin(dot(vMapUv, vec2(.84, .49))) * sin(dot(vMapUv, vec2(-.37, .71)));
        vec3 distantGrass = vec3(.73, .71, .55);
        vec3 groundColor = distantGrass;
        if (groundDepth < 104.0) {
          float detail = 1.0 - smoothstep(53.0, 104.0, groundDepth);
          // Softened speckle, varied by a broad second sample so the 3.4 m
          // repeat never lines up into a visible grid.
          vec3 turf = mix(LAWN_MEAN, texture2D(map, vMapUv).rgb, .8);
          float broad = texture2D(map, vMapUv * (3.4 / 24.0)).g / LAWN_MEAN.g;
          groundColor = mix(distantGrass, turf * mix(.72, 1.28, clamp(broad - .5, 0.0, 1.0)), detail);
        }
        if (regionalGroundDetail > .5) {
          // Meadow patches at three broad scales and drier, sun-bleached swales:
          // irregular, so the air view shows fields rather than a checkerboard.
          vec2 groundWorld = vMapUv * 3.4;
          float patches = groundNoise(groundWorld / 170.0) * .5 + groundNoise(groundWorld / 63.0 + 7.3) * .32 + groundNoise(groundWorld / 21.0 + 3.1) * .18;
          float dry = smoothstep(.5, .82, groundNoise(groundWorld / 330.0 + 1.7));
          grain = clamp((patches - .5) * 2.4, -1.0, 1.0);
          groundColor *= mix(vec3(1.0), vec3(1.1, 1.03, .84), dry * .55);
        }
        diffuseColor.rgb *= groundColor * mix(vec3(.92, .97, .91), vec3(1.11, 1.04, .96), .5 + grain * .5);`)
    // Round three: past the town fog's far edge the meadow keeps a blue-green
    // haze that meets the scenery hills (canopy FAR_FOG), not a cream wall.
    if (!software) shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
      #else
        float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
      #endif
      vec3 groundFogColor = fogColor;
      if (regionalGroundDetail > .5) {
        float farFog = smoothstep( fogNear, fogFar * 1.9, vFogDepth ) * .82;
        float reach = smoothstep( fogNear + ( fogFar - fogNear ) * .45, fogFar, vFogDepth );
        fogFactor = mix( fogFactor, farFog, reach );
        groundFogColor = mix( fogColor, vec3( dot( fogColor, vec3( .3, .59, .11 ) ) ) * vec3( .64, .76, .80 ), .7 * reach );
      }
      ${sunInscatter('groundFogColor')}
      gl_FragColor.rgb = mix( gl_FragColor.rgb, groundFogColor, fogFactor );
      #endif`)
  }
  material.customProgramCacheKey = () => `regional-ground-${software ? 'software' : 'hardware'}-r3`
}
