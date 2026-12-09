import {Color, Vector3} from 'three';

interface SunState { direction: { value: Vector3 }; color: { value: Color } }

/** One solar vector across dynamically imported chunks. */
export const sunState: SunState = ((globalThis as { __btaSunState?: SunState }).__btaSunState ??=
  { direction: { value: new Vector3(0, 1, 0) }, color: { value: new Color(1, 1, 1) } });

export function setSunState(direction: Vector3, color: Color) {
  sunState.direction.value.copy(direction);
  sunState.color.value.copy(color);
}
