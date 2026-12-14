import {planningSites, type PlanningSites} from '../systems/regionalPlanning';

// Fictional crew stops sit on the verified Pass 6 public sidewalks instead of
// civic grounds. Motor Works' exchange point leaves the shop entry lane clear.
export const replicaPlanningSites = {
  casing: {...planningSites.casing, x: 553.025, z: -870.6875}, // Sidewalk 12258, South Main Street
  panel: {...planningSites.panel, x: 574.61, z: -1194.17}, // Sidewalk 14584, North Main Street
  pickup: {...planningSites.pickup, x: 750.655, z: -1890.8}, // Sidewalk 15776, Northeast A Street
  exchange: {...planningSites.exchange, x: 945.295, z: -617.24}, // Sidewalk 14089, Southeast 3rd Street
} satisfies PlanningSites;
