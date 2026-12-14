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
