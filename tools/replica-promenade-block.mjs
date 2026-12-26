// The four surveyed volumes on A Street Promenade between Central and SE 2nd.
// All apertures, service courts and roof monitors are cut inside the archive
// planes. The original entrances, navigation and collision are untouched.
const frontage = new Map([
  [2565, { key: 'w912478090', promenade: 'department store', bodyColor: 0x936751,
    trim: 0xc8b89d, frames: 0x414b47, glassTone: 0x526970, bay: 4.08,
    groundHeight: 4.04, inset: .37, coping: .51, roof: 'membrane', roofColor: 0x6a6f68,
    roofTreatment: 'planted courts', roofCourts: 3 }],
  [2566, { key: 'w912478091', promenade: 'showroom', bodyColor: 0x827064,
    trim: 0xb9ae99, frames: 0x435859, glassTone: 0x698489, bay: 3.72,
    groundHeight: 3.87, inset: .31, coping: .30, roof: 'standing', roofColor: 0x637b7c,
    roofTreatment: 'sawtooth monitors', roofCourts: 2 }],
  [2567, { key: 'w912478092', promenade: 'cafe', bodyColor: 0xa69b83,
    trim: 0xc5b086, frames: 0x596653, glassTone: 0x536f69, bay: 3.17,
    groundHeight: 3.67, inset: .23, coping: .25, roof: 'membrane', roofColor: 0x98917d,
    roofTreatment: 'gravel terrace', roofCourts: 1 }],
  [2892, { key: 'w1442169780', promenade: 'workrooms', bodyColor: 0x8c6150,
    trim: 0xb4ad99, frames: 0x4a534b, glassTone: 0x60797a, bay: 3.43,
    groundHeight: 3.63, inset: .29, coping: .40, roof: 'standing', roofColor: 0x657c71,
    roofTreatment: 'sawtooth monitors', roofCourts: 1 }],
]);

export function promenadeKit(kit) {
  const treatment = frontage.get(kit.id);
  return treatment?.key === kit.key ? { ...kit, ...treatment } : kit;
}

// Use world-space stations so an exporter seam cannot restart the repeats.
// The deep continuous first-floor sections contrast with the paired masonry
// above, the low cafe strip, and the north-light workshop windows.
export function promenadeWindow(kind, station, floor) {
  const phase = ((station % 5) + 5) % 5;
  if (kind === 'department store') {
    if (floor === 0) return { width: phase === 3 ? .69 : 1.02, offset: 0, sill: .13, height: .66, bars: [.29, .66] };
    return { width: phase === 2 ? .61 : .91, offset: phase % 2 ? -.26 : .23, sill: .29, height: .47, bars: [.51] };
  }
  if (kind === 'showroom') return {
    width: floor === 0 ? 1.12 : .81, offset: 0, sill: floor === 0 ? .087 : .25,
    height: floor === 0 ? .71 : .56, bars: [.34, .68],
  };
  if (kind === 'cafe') return {
    width: phase === 4 ? .60 : 1.07, offset: phase === 4 ? .28 : 0, sill: .19, height: .51, bars: [.38, .72],
  };
  return { width: phase % 2 ? 1.04 : .74, offset: phase % 2 ? 0 : -.30,
    sill: floor === 0 ? .25 : .47, height: floor === 0 ? .51 : .35, bars: [.48] };
}

// The rim is the surveyed roof plane. Terraces, roof drainage, and monitors
// sit below it, using the tile's existing opaque finish and glazing buckets.
export function emitPromenadeCourt(batch, treatment, plan, rect, project, halfW, halfD) {
  const wall = (l, r, b, t, depth, color, shade) => batch.emit(rect(l, r, b, t, depth), 'flat', color, shade);
  if (treatment === 'planted courts' || treatment === 'gravel terrace') {
    const planted = treatment === 'planted courts';
    const strip = halfD * .22;
    const path = 0xada18b;
    wall(-halfW + .16, halfW - .16, -strip, strip, .545, path, .86);
    for (const side of [-1, 1]) {
      const b = side < 0 ? -halfD + .16 : strip + .20;
      const t = side < 0 ? -strip - .20 : halfD - .16;
      if (t <= b) continue;
      wall(-halfW + .16, halfW - .16, b, t, .542, planted ? 0x827b64 : 0xaa9d89, .96);
      if (!planted) continue;
      const columns = halfW > 3 ? 3 : 2;
      const period = (2 * halfW - .32) / columns;
      for (let column = 0; column < columns; column++) {
        const l = -halfW + .16 + period * column;
        wall(l + .16, l + period - .16, b + .12, t - .12, .412, 0x73794c, .93 + .09 * (side + column));
      }
    }
    return;
  }

  const monitors = batch.far ? 2 : 3;
  for (let i = 0; i < monitors; i++) {
    const l = (2 * i / monitors - 1) * halfW + .20;
    const r = (2 * (i + 1) / monitors - 1) * halfW - .20;
    if (r - l < .46) continue;
    const a = project(l, -halfD * .66, .46), b = project(r, -halfD * .66, .46);
    const c = project(r, halfD * .25, .078), d = project(l, halfD * .25, .078);
    const e = project(l, halfD * .68, .45), f = project(r, halfD * .68, .45);
    batch.emit([b, a, d, c], 'flat', plan.trim, .91);
    batch.emit([c, d, e, f], batch.far ? 'far-glass' : 'glass', plan.glassTone, 1.03);
    batch.emit([a, e, d], 'flat', plan.frames, .81);
    batch.emit([f, b, c], 'flat', plan.frames, .85);
  }
}
