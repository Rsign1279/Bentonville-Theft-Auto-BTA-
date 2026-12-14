import type { GearSite } from '../systems/arcadeGear';
import type { TrainingSite } from '../systems/regionalTraining';

// Native downtown open ground. The gear clearing sits next to sidewalk 12451,
// and the rover clearing is farther west, outside the civic safe areas.
export const REPLICA_GEAR_SITE = { x: 522, y: 46.21, z: -1054 } as const satisfies GearSite;
export const REPLICA_TRAINING_SITE = { name: 'Juniper Trail Skills', x: 482, z: -1050 } as const satisfies TrainingSite;
