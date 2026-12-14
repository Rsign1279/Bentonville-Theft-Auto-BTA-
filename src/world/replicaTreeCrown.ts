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

// The close and directional models share these open-grown branch layouts.
// Each arm supports discrete leaf packets with exposed wood between them.
const sampleForms: readonly CrownForm[] = [
  {spread:.92,base:.47,height:1.03,trunk:.109,power:.51,count:12},
  {spread:.76,base:.39,height:1.05,trunk:.082,power:.73,count:14},
  {spread:.86,base:.34,height:.92,trunk:.071,power:.52,count:12},
  {spread:.66,base:.25,height:1.04,trunk:.063,power:.69,count:16},
  {spread:.75,base:.63,height:1.06,trunk:.078,power:.61,count:11},
];

function openGrownSpecimen(species: number): WoodlandSpecimen {
  const form=sampleForms[species], rng=treeRandom(71627+species*2089);
  const phase=rng()*tau, leanX=(rng()-.5)*.15, leanZ=(rng()-.5)*.21;
  const crown: Bough[] = [];
  for(let i=0;i<form.count;i++){
    const t=(i+.55)/form.count;
    const azimuth=phase+i*goldenAngle+(rng()-.5)*.62;
    const conifer=species>=3;
    const fullness=species===3 ? 1-t*.91 :
      Math.sin(Math.PI*(.22+t*.71))**form.power*(1-t*.29);
    const asymmetry=.83+.21*Math.sin(azimuth+phase)+.17*Math.cos(azimuth*2.0-phase);
    const length=form.spread*fullness*asymmetry*(.74+rng()*.42);
    // Dogwood spreads near-horizontal tiers. Pine has long clear trunks and
    // whorls. Oak drops several heavy arms away from its higher fork.
    const layer=species===2||species===4 ? Math.floor(t*4)/3 : t;
    const rise=layer*(form.height-form.base);
    const y=form.base+rise+(rng()-.48)*(conifer?.047:.086);
    const span=(conifer?.24:.26)*(1-.24*t)*(.77+.5*rng());
    const spread=species===3 ? span*(1-.53*t) : span;
    const forkDrop=(species===0?.21:species===1?.18:species===2?.11:species===3?.063:.085);
    crown.push({x:Math.cos(azimuth)*length+leanX*t,z:Math.sin(azimuth)*length+leanZ*t,
      y,spread,depth:spread*(species===2?.4:species===4?.47:.73),azimuth,
      collar:Math.max(.19,y-forkDrop*(.64+rng()*.63))});
  }
  // A small terminal shoot keeps the leader silhouette without filling the
  // open interior of the crown with overlapping center cards.
  const top=form.height-.038;
  crown.push({x:leanX,y:top,z:leanZ,spread:.116,depth:.09,azimuth:phase,collar:top-.12});
  return {form,crown,leanX,leanZ};
}

export const openWoodlandSpecimens = treeSpecies.map((_,index)=>openGrownSpecimen(index));
