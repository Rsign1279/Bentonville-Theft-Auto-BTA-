const TAU = Math.PI * 2
const TO_RADIANS = Math.PI / 180
const latitude = 36.37 * TO_RADIANS
// A late-summer sun path suits the valley's green canopy through the playable day.
const declination = 8.5 * TO_RADIANS
const sinLatitude = Math.sin(latitude)
const cosLatitude = Math.cos(latitude)
const sinDeclination = Math.sin(declination)
const cosDeclination = Math.cos(declination)

/** Solar position in the map's east/up/south coordinate system. */
export function ozarkSun(hour: number, direction: {set(x: number, y: number, z: number): unknown}) {
  const angle = (hour - 12) * TAU / 24
  const meridian = cosDeclination * Math.cos(angle)
  direction.set(
    -cosDeclination * Math.sin(angle),
    cosLatitude * meridian + sinLatitude * sinDeclination,
    sinLatitude * meridian - cosLatitude * sinDeclination,
  )
}

// Relative crests from hand-shaped strata. Gentle summits, scalloped bluffs and
// low tree crowns keep the horizon characteristic of the Ozark Plateau.
const ridges = [
  {floor: 126, swell: 4.0, phase: .9, distance: 6},
  {floor: 130, swell: 4.9, phase: 2.7, distance: 3.6},
  {floor: 133, swell: 6.2, phase: 4.8, distance: 2.4},
]

/** Pixel-space crest at a longitude in the 256-pixel-high atmosphere atlas. */
export function ozarkCrest(turn: number, layer: number) {
  const {floor, swell, phase, distance} = ridges[layer]
  const angle = turn * TAU
  const south = .48 + .52 * Math.cos(angle - .63)
  const plateau = Math.sin(angle * 3 + phase) * .58 + Math.cos(angle * 5 - phase) * .42
  const bluff = Math.max(0, Math.sin(angle * 8 - phase)) ** 2.2
  const hollows = Math.sin(angle * 13 + phase) * .96 + Math.sin(angle * 23 - phase) * .42
  const crowns = Math.sin(angle * 57 + phase) * .46 + Math.cos(angle * 101 - phase) * .24
  return floor - south * (3.0 + layer * 1.2) - plateau * swell - bluff * (4.1 - layer * .52) - hollows - crowns / (distance * .35)
}
