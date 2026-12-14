import type { GearSite } from '../systems/arcadeGear';
import type { TrainingSite } from '../systems/regionalTraining';

// Native downtown open ground. Each course connects to a surveyed walkway
// and sits outside the replica's civic safe areas.
export const REPLICA_GEAR_SITE = { x: 474, y: 45.9414, z: -958 } as const satisfies GearSite;
export const REPLICA_TRAINING_SITE = { name: 'Juniper Trail Skills', x: 530, z: -786 } as const satisfies TrainingSite;
