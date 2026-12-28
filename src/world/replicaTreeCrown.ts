export const treeSpecies = ['white oak', 'red maple', 'flowering dogwood', 'eastern red cedar', 'shortleaf pine'] as const;
const tau = Math.PI * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

export function treeRandom(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

type CrownForm = {
  spread: number;
  base: number;
  height: number;
  trunk: number;
  power: number;
  count: number;
};
const profiles: readonly CrownForm[] = [
  { spread: .95, base: .52, height: .98, trunk: .104, power: .55, count: 17 },
  { spread: .76, base: .46, height: 1.04, trunk: .082, power: .88, count: 17 },
  { spread: .94, base: .47, height: .89, trunk: .066, power: .42, count: 15 },
  { spread: .68, base: .24, height: 1.04, trunk: .078, power: .64, count: 19 },
  { spread: .66, base: .56, height: 1.07, trunk: .077, power: .56, count: 15 },
];

type Bough = {
  x: number;
  y: number;
  z: number;
  spread: number;
  depth: number;
  azimuth: number;
  collar: number;
};
type WoodlandSpecimen = {
  form: CrownForm;
  crown: readonly Bough[];
  leanX: number;
  leanZ: number;
};

function generateSpecimen(species: number): WoodlandSpecimen {
  const rng = treeRandom(52539 + species * 1187), form = profiles[species];
  const leanX = .075 * (rng() - .5), leanZ = .16 * (rng() - .5);
  const phase = rng() * tau;
  const crown: Bough[] = [];
  for (let i = 0; i < form.count; i++) {
    const t = (i + .5) / form.count;
    const azimuth = phase + i * goldenAngle + (rng() - .5) * .31;
    const fullness = species === 3
      ? .97 - .85 * t
      : Math.sin(Math.PI * t) ** form.power * (1 - t * .26);
    const radius = form.spread * fullness * (.66 + rng() * .22);
    const asymmetry = 1 + .18 * Math.sin(azimuth + phase) + .09 * Math.cos(azimuth * 3 - phase);
    const span = species === 3 ? .27 * (1 - t * .57) : (.24 + rng() * .11) * (1 - t * .36);
    const y = form.base + (form.height - form.base) * t + (rng() - .5) * (species === 3 ? .017 : .087);
    crown.push({
      x: Math.cos(azimuth) * radius * asymmetry + leanX * t,
      z: Math.sin(azimuth) * radius * asymmetry + leanZ * t,
      y,
      spread: span * (species === 2 ? 1.08 : 1),
      depth: span * (species === 3 ? .51 : species === 2 ? .50 : .68),
      azimuth,
      collar: Math.max(.23, y - Math.min(.20, radius * .29)),
    });
  }
  // Interior clumps close the holes around the trunk without extending the
  // measured crown. Separate interior and outer layers keep the edges uneven.
  for (let i = 0; i < 4; i++) {
    const azimuth = phase + i * goldenAngle;
    const y = form.base + (form.height - form.base) * (.26 + i * .20);
    const radius = .12 + (1 - i / 4) * form.spread * .23;
    const span = .20 + .03 * rng();
    crown.push({
      x: Math.cos(azimuth) * radius + leanX,
      y,
      z: Math.sin(azimuth) * radius + leanZ,
      spread: span,
      depth: span * .60,
      azimuth,
      collar: y - .10,
    });
  }
  return { form, crown, leanX, leanZ };
}

export const woodlandSpecimens = treeSpecies.map((_, index) => generateSpecimen(index));

// Each tier describes the height, reach, fork height, foliage spread, and
// count of the main scaffold limbs. Broadleaf species break into overlapping
// crowns while cedar and pine retain separate skirts around a central leader.
const scaffoldTiers: readonly (readonly (readonly [number, number, number, number, number])[])[] = [
  [[.48,.80,.29,.27,4],[.62,.94,.38,.30,5],[.76,.84,.46,.28,5],[.91,.49,.62,.27,4]],
  [[.49,.66,.28,.24,4],[.66,.81,.39,.27,5],[.83,.70,.50,.26,5],[.96,.40,.67,.24,4]],
  [[.40,.80,.24,.25,4],[.54,.97,.31,.26,5],[.68,.84,.40,.25,5],[.82,.56,.49,.24,4]],
  [[.25,.69,.21,.22,5],[.43,.60,.33,.21,5],[.60,.49,.47,.20,4],[.77,.34,.63,.17,4],[.95,.17,.76,.15,3]],
  [[.57,.65,.47,.23,5],[.69,.77,.56,.25,5],[.81,.63,.68,.23,5],[.95,.41,.77,.23,4]],
];

/**
 * Lifts and settles neighbouring boughs into separate leaf masses, so crowns
 * read in layers. Plan positions, branch counts and triangle budgets stay.
 */
function clumpCrown(crown: Bough[], species: number, phase: number) {
  const masses = species >= 3 ? 2 : 3, strength = species >= 3 ? .45 : 1
  for (const bough of crown) {
    // Upper and lower masses alternate so the gaps do not line up vertically.
    const offset = phase + (bough.y > .7 ? Math.PI / masses : 0)
    const lift = Math.cos((bough.azimuth - offset) * masses) * .06 * strength
    bough.y += lift
    bough.collar += lift * .5
  }
}

function scaffoldSpecimen(species: number): WoodlandSpecimen {
  const rng = treeRandom(20539 + species * 1301), form = profiles[species];
  const phase = rng() * tau, leanX = Math.cos(phase) * .15, leanZ = Math.sin(phase) * .15;
  const crown: Bough[] = [];
  for (const [tier, [level, reach, collar, spread, count]] of scaffoldTiers[species].entries()) {
    for (let i = 0; i < count; i++) {
      const azimuth = phase + tier * goldenAngle * .75 + i * tau / count + (rng() - .5) * .48;
      const radius = reach * (.83 + .25 * rng() + .13 * Math.cos(azimuth - phase));
      const y = level + (rng() - .5) * (species >= 3 ? .053 : .092);
      const lobe = spread * (.91 + rng() * .18);
      crown.push({x: Math.cos(azimuth) * radius + leanX * y, y,
        z: Math.sin(azimuth) * radius + leanZ * y, spread: lobe,
        depth: lobe * (species === 2 ? .37 : species >= 3 ? .42 : .62), azimuth,
        collar: collar + (rng() - .5) * .04});
    }
  }
  clumpCrown(crown, species, phase);
  for (const [i, [height, radius]] of [[.47,.26],[.64,.34],[.82,.25],[.96,.12]].entries()) {
    const azimuth = phase + i * goldenAngle, y = Math.min(height, form.height);
    crown.push({x: leanX * y + Math.cos(azimuth) * radius, y,
      z: leanZ * y + Math.sin(azimuth) * radius, spread: .24, depth: .14, azimuth, collar: y - .17});
  }
  return {form, crown, leanX, leanZ};
}

export const woodlandScaffolds = treeSpecies.map((_, index) => scaffoldSpecimen(index));
