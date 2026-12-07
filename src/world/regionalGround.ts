import * as THREE from 'three'
import {rand} from './mapData'

/** A world-scaled repeat shared by the shadowed and simplified terrain. */
export function regionalGroundMap(software: boolean) {
  const size = software ? 256 : 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const random = rand(71521)
  ctx.fillStyle = '#e6e1c8'
  ctx.fillRect(0, 0, size, size)
  // Wrap deposits of reddish soil and dry grass on both edges of the tile.
  for (let i = 0; i < 50; i++) {
    const x = random() * size, y = random() * size, radius = (0.035 + random() * .16) * size
    const tint = i % 3 === 0 ? '100,75,47' : i % 3 === 1 ? '103,117,64' : '247,246,212'
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const sx = x + dx, sy = y + dy
      if (sx < -radius || sx > size + radius || sy < -radius || sy > size + radius) continue
      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius)
      gradient.addColorStop(0, `rgba(${tint},.31)`)
      gradient.addColorStop(1, `rgba(${tint},0)`)
      ctx.fillStyle = gradient
      ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2)
    }
  }
  for (let i = 0; i < size * 39; i++) {
    const x = Math.floor(random() * size), y = Math.floor(random() * size), w = random() * 3 + .5
    ctx.fillStyle = i % 3 === 0 ? '#64583e38' : i % 3 === 1 ? '#f3eecc51' : '#73914c4e'
    ctx.fillRect(x, y, w, 1)
    if (x + w > size) ctx.fillRect(x - size, y, w, 1)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'Ozark grass and clay'
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = software ? 1 : 4
  if (software) map.minFilter = THREE.LinearMipmapNearestFilter
  return map
}

export function projectRegionalGround(material: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial, software: boolean) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      // The 9.4 km ground plane and the cutout lake plane share raw metre axes.
      vMapUv = position.xy * (1.0 / 24.0);`)
    if (software) {
      shader.vertexShader = `varying float groundDepth;\n${shader.vertexShader}`.replace('#include <project_vertex>',
        '#include <project_vertex>\n groundDepth = -mvPosition.z;')
      shader.fragmentShader = `varying float groundDepth;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `
        vec3 distantGrass = vec3(.73, .71, .55);
        if (groundDepth < 30.0) {
          float detail = 1.0 - smoothstep(15.0, 30.0, groundDepth);
          diffuseColor.rgb *= mix(distantGrass, texture2D(map, vMapUv).rgb, detail);
        } else {
          diffuseColor.rgb *= distantGrass;
        }`)
    }
  }
}
