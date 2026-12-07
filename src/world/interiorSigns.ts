import * as THREE from 'three'
import type {InteriorSign} from './interiorPlan'

type Sign = InteriorSign & {header?: string}
const tileWidth = 384
const tileHeight = 128
const gap = 4

// One map and one draw for all of a room's labels. Each cell has an empty border.
export function roomSigns(signs: readonly Sign[]) {
  const columns = Math.min(4, signs.length)
  const rows = Math.ceil(signs.length / columns)
  const sheet = document.createElement('canvas')
  sheet.width = columns * tileWidth
  sheet.height = rows * tileHeight
  const ctx = sheet.getContext('2d')!
  const geometry = new THREE.PlaneGeometry(1, 1)
  const regions = new Float32Array(signs.length * 4)
  const texture = new THREE.CanvasTexture(sheet)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false

  const material = new THREE.MeshBasicMaterial({map: texture, toneMapped: false})
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 signRegion;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv = mix(signRegion.xy, signRegion.zw, uv);',
    )
  }
  material.customProgramCacheKey = () => 'interior-signs'
  const mesh = new THREE.InstancedMesh(geometry, material, signs.length)
  mesh.name = 'Interior / wayfinding'
  const transform = new THREE.Object3D()
  for (const [index, {x, y, z, w, h, yaw = 0, ink = '#e1bf83', label, header}] of signs.entries()) {
    const left = index % columns * tileWidth + gap
    const top = Math.floor(index / columns) * tileHeight + gap
    const width = tileWidth - 2 * gap
    const height = tileHeight - 2 * gap
    ctx.fillStyle = '#213439'
    ctx.fillRect(left, top, width, height)
    ctx.fillStyle = ink
    ctx.fillRect(left, top, 7, height)
    if (header) {
      ctx.font = '600 16px monospace'
      ctx.fillText(header, left + 21, top + 40, width - 34)
    }
    ctx.fillStyle = '#fff1d8'
    ctx.font = header ? 'bold 43px sans-serif' : '600 49px sans-serif'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(label, left + 20, top + (header ? 90 : 76), width - 34)
    regions.set([(left + .5) / sheet.width, 1 - (top + height - .5) / sheet.height,
      (left + width - .5) / sheet.width, 1 - (top + .5) / sheet.height], index * 4)
    transform.position.set(x, y, z)
    transform.rotation.y = yaw
    transform.scale.set(w, h, 1)
    transform.updateMatrix()
    mesh.setMatrixAt(index, transform.matrix)
  }
  geometry.setAttribute('signRegion', new THREE.InstancedBufferAttribute(regions, 4))
  mesh.computeBoundingSphere()
  return mesh
}
