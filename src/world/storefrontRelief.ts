import * as T from 'three'
import type {Fabric} from './props'

/**
 * Street-level relief for the downtown and Central Avenue shop fronts: a plinth
 * with an overhanging cap, a cornice with a shadow-catching soffit, belts at the
 * storey lines, sills and reveal jambs around the upper windows, a door surround,
 * a shelf over the sign band and an awning underside. Every piece is a Fabric box
 * in the existing paint bucket, so a facade gains depth without a mesh, material
 * or draw call, and `withCosmetic` keeps it off the collision world.
 */

/** Shadow tone for soffits and reveal returns. */
export const facadeShade = 0x574f44

export interface FacadeFrame {
  f: Fabric
  /** Footprint centre and the yaw that puts the shop front toward +n. */
  x: number
  z: number
  yaw: number
  c: number
  s: number
  /** Outward offset of the wall plane from the footprint centre. */
  front: number
  /** Frontage width. */
  width: number
}

export const facadeFrame = (f: Fabric, x: number, z: number, yaw: number, front: number, width: number): FacadeFrame =>
  ({f, x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), front, width})

const shade = (hex: number, k: number) => new T.Color(hex).multiplyScalar(k).getHex()

function at(r: FacadeFrame, u: number, n: number, y: number, w: number, h: number, d: number, color: number) {
  r.f.box(r.x + u * r.c + n * r.s, y, r.z - u * r.s + n * r.c, w, h, d, color, 'paint', r.yaw)
}

/** Cornice ledge with an underside in shadow, so the parapet reads at 40 m. */
export function reliefCornice(r: FacadeFrame, y: number, stone: number) {
  at(r, 0, r.front + .44, y, r.width + .26, .17, .48, stone)
  at(r, 0, r.front + .22, y - .13, r.width + .22, .11, .30, facadeShade)
}

/** Base plinth cap standing proud of the skirting, plus its shadow line. */
export function reliefPlinth(r: FacadeFrame, stone: number) {
  at(r, 0, r.front + .14, .35, r.width + .04, .12, .36, stone)
  at(r, 0, r.front + .05, .44, r.width, .05, .20, facadeShade)
}

/** Piers between the bays: the vertical rhythm that reads as masonry at 80 m. */
export function reliefPiers(r: FacadeFrame, cols: number, height: number, stone: number) {
  const top = height - .42, bottom = .52
  for (let i = 0; i <= cols; i++) {
    const u = r.width * (i / cols - .5) * (1 - .06 / r.width)
    at(r, u, r.front + .07, (top + bottom) / 2, .36, top - bottom, .20, stone)
  }
}

/** Recessed soffit over the shop opening, so the storefront sits in shadow. */
export function reliefShopSoffit(r: FacadeFrame, depth: number, shade: number) {
  at(r, 0, r.front - depth / 2 + .02, 2.74, r.width - .5, .10, depth - .06, shade)
}

/** A belt course at each storey line between the upper window rows. */
export function reliefBelts(r: FacadeFrame, height: number, rows: number, stone: number) {
  for (let row = 0; row < rows - 1; row++) {
    const y = 4.13 + (height - 4.22) * (row + 1) / rows
    at(r, 0, r.front + .10, y, r.width - .16, .11, .22, stone)
    at(r, 0, r.front + .03, y - .07, r.width - .16, .05, .14, facadeShade)
  }
}

/** Sill and reveal jambs that turn a painted sash into a recessed opening. */
export function reliefWindow(r: FacadeFrame, u: number, y: number, w: number, h: number, stone: number, sillsOnly = false) {
  at(r, u, r.front + .12, y - h / 2 - .08, w + .44, .13, .34, stone)
  if (sillsOnly) return
  at(r, u, r.front + .05, y + h / 2 + .07, w + .50, .12, .24, stone)
  for (const side of [-1, 1]) at(r, u + side * (w / 2 + .11), r.front + .07, y, .13, h + .20, .24, facadeShade)
}

/** Shelf over the shop sign, with the shadow line that separates it from the masonry. */
export function reliefSignShelf(r: FacadeFrame, y: number, width: number, stone: number) {
  at(r, 0, r.front + .36, y, width, .19, .52, stone)
  at(r, 0, r.front + .16, y - .14, width - .04, .10, .32, facadeShade)
}

/** Jambs and a head around a shop door, standing clear of the threshold. */
export function reliefDoor(r: FacadeFrame, u: number, opening: number, height: number, stone: number) {
  for (const side of [-1, 1]) at(r, u + side * (opening / 2 + .11), r.front + .12, height / 2, .22, height, .26, stone)
  at(r, u, r.front + .16, height + .20, opening + .52, .24, .34, stone)
  at(r, u, r.front + .19, .07, opening + .52, .10, .24, shade(stone, .58))
}

/** Shadow-catching underside and side returns under a sloped shop awning. */
export function reliefAwning(r: FacadeFrame, y: number, width: number, reach: number, dark: number) {
  at(r, 0, r.front + .80, y - .11, width, .07, reach, facadeShade)
  for (const side of [-1, 1]) at(r, side * (width / 2 - .03), r.front + .80, y - .16, .06, .26, reach, dark)
}
