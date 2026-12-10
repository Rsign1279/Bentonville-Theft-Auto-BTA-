// Round three, Package B. Light and sky: arterial street lights, light pools, headlight spills, windows, sky.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Stub from Package 0: draws nothing.
import type {WorldContext,WorldModule} from '../core/realismHooks';

export function createNightLights(context:WorldContext):WorldModule{
  void context;
  return {
    update(){},
    stats:()=>({}),
    setBudget(){},
    dispose(){},
  };
}
