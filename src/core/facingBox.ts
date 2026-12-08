import { BoxGeometry } from 'three'

/** Three's box index orders the faces +X, -X, +Y, -Y, +Z, -Z. */
export function facingBoxGeometry() {
  const geometry = new BoxGeometry()
  const indices = Array.from(geometry.index!.array)
  geometry.setIndex([...indices.slice(0, 6), ...indices.slice(12, 18), ...indices.slice(24, 30)])
  geometry.clearGroups()
  return geometry
}

export function boxFacing(matrix: ArrayLike<number>, x: number, y: number, z: number) {
  return Number(matrix[0]*x+matrix[1]*y+matrix[2]*z<0) |
    Number(matrix[4]*x+matrix[5]*y+matrix[6]*z<0) << 1 |
    Number(matrix[8]*x+matrix[9]*y+matrix[10]*z<0) << 2
}

/** Exchange axes on odd flips to keep the remaining faces' outward winding. */
export function orientBox(matrix: number[] | Float32Array, index: number, facing: number) {
  const sx = facing & 1 ? -1 : 1, sy = facing & 2 ? -1 : 1, sz = facing & 4 ? -1 : 1
  const exchange = sx*sy*sz<0
  for(let i=index;i<index+3;i++) {
    const columnX=matrix[i]*sx,columnY=matrix[i+4]*sy
    matrix[i]=exchange?columnY:columnX
    matrix[i+4]=exchange?columnX:columnY
    matrix[i+8]*=sz
  }
}
