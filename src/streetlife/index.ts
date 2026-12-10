// Round three, Package D. Street life: parked cars, riders, joggers, crowd visitors, school bus.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Stub from Package 0: draws nothing.
import type {WorldContext,WorldModule} from '../core/realismHooks';

export function createStreetLife(context:WorldContext):WorldModule{
  void context;
  return {
    update(){},
    stats:()=>({}),
    setBudget(){},
    dispose(){},
  };
}
