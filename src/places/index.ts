// Round three, Package C. Bentonville places: Momentary, 8th Street Market, museum grounds, Coler trailhead, Greenway, Walton strip, Main Street.
// Lazy chunk: game.ts imports it only when the realism tier is 1 or more
// (Medium, High, Ultra on hardware). Stub from Package 0: draws nothing.
import type {WorldContext,WorldModule} from '../core/realismHooks';

export function createPlaces(context:WorldContext):WorldModule{
  void context;
  return {
    update(){},
    stats:()=>({}),
    setBudget(){},
    dispose(){},
  };
}
