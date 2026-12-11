// Scene table for tools/capture-realism.mjs.
// Every scene stages through the ?verify __game API. Positions are world metres
// (x east-west, z north-south, y up); hours are game hours.
// A scene returns shots: [{name, at}] where `at` is simulation seconds after the
// scene's reference moment, or throws a SkipScene with the reason.

export class SkipScene extends Error {}

const TAU = Math.PI * 2;
const v3 = (x, y, z) => [x, y, z];

// Round-one cameras, identical to /home/claude/scripts/shoot.mjs and
// tools/verify-visual-refinement.mjs: the player sits in a parked Courier
// 6.25 m in front of the camera.
const roundOne = {
  square: { x: 10, z: 33, yaw: -Math.PI / 2, hour: 16.15 },
  residential: { x: 587, z: 257, yaw: 0, hour: 16.15 },
  night: { x: -1541.83, z: 599.57, yaw: Math.atan2(-12, -140), hour: 21.7 },
  noon: { x: 10, z: 33, yaw: Math.PI / 2, hour: 12.2 },
  golden: { x: 587, z: 257, yaw: Math.PI, hour: 17.8 },
  squarenight: { x: 10, z: 33, yaw: -Math.PI / 2, hour: 21.2 },
};

async function stageRoundOne(s, id) {
  const { x, z, yaw, hour } = roundOne[id];
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const eye = [x - sin * 6.25, 2.85, z - cos * 6.25], aim = [x + sin * 6, 1.52, z + cos * 6];
  await s.page.evaluate(a => {
    const g = window.__game; g.reset(); g.landmarkView({ eye: a.eye, aim: a.aim, hour: a.hour }); g.drive(a.x, a.z, a.yaw, 0); g.setHour(a.hour);
  }, { x, z, yaw, hour, eye, aim });
  await s.settle();
  return { camera: { eye, aim, hour, car: { x, z, yaw } }, shots: [{ name: id }] };
}

/** Reset, optionally clear unoccupied traffic, fix the camera and park the player out of shot. */
async function view(s, { eye, aim, hour, player, isolate = true, wet = false }) {
  await s.page.evaluate(a => {
    const g = window.__game;
    // A previous car-hit scene's brake ends here.
    if (window.__captureBrakeStep) { window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyS', key: 's' })); window.__captureBrakeStep = undefined; }
    g.reset();
    if (a.isolate && typeof g.isolateCollisionFixture === 'function') g.isolateCollisionFixture();
    g.landmarkView({ eye: a.eye, aim: a.aim, hour: a.hour });
    if (a.player) g.travel(a.player[0], a.player[1], a.player[2] ?? 0);
    g.setHour(a.hour);
    if (a.wet) {
      // rain() is the shipped weather fixture (rain plus wet pavement); setWet() is
      // the round-two hook for surface wetness when present.
      if (typeof g.rain === 'function') g.rain();
      if (typeof g.setWet === 'function') g.setWet(1);
    }
  }, { eye, aim, hour, player, isolate, wet });
}

/**
 * Makes the scene's fixed camera movable: landmarkView keeps the view object it is given,
 * so a capture-side `before` can move window.__captureView. (landmarkView also walks the
 * player to the eye; the caller puts them where the scene wants them.)
 */
async function adoptView(s, { eye, aim, hour }) {
  await s.page.evaluate(a => {
    window.__captureView = { eye: [...a.eye], aim: [...a.aim], hour: a.hour };
    window.__game.landmarkView(window.__captureView);
  }, { eye, aim, hour });
}

/**
 * A side-on camera south of the road that follows a struck person (peds()[index]) after
 * contact: eases toward them (time constant 0.2 s of simulation), keeps `lead` m to their
 * travel side, and over the first second backs off by 2.7 m and rises 0.6 m (aim 0.3 m),
 * so contact, hood ride, landing and rest stay in frame.
 */
function throwTracker({ index, contact, back, eyeY, aimY, lead }) {
  return {
    fn: a => {
      const g = window.__game, v = window.__captureView, p = g.peds()[a.index], now = g.clock();
      if (!v || !p) return;
      const last = window.__captureTrackAt ?? a.contact, dt = Math.max(0, now - last);
      window.__captureTrackAt = now;
      const k = 1 - Math.exp(-dt / .2), x = v.eye[0] + (p.x + a.lead - v.eye[0]) * k, z = v.aim[2] + (p.z - v.aim[2]) * k;
      const out = Math.min(1, Math.max(0, now - a.contact));
      v.eye[0] = v.aim[0] = x;
      v.aim[2] = z; v.eye[2] = z - a.back - 2.7 * out;
      v.eye[1] = a.eyeY + .6 * out; v.aim[1] = a.aimY + .3 * out;
      window.__captureBrakeStep?.(now);
    },
    arg: { index, contact, back, eyeY, aimY, lead },
  };
}

/** Places pedestrians each frame: pos = base + dir * speed * (clock - tShot). */
const walkers = {
  fn: a => {
    const g = window.__game, now = g.clock(), lag = a.tShot === null ? 0 : Math.max(-4, now - a.tShot);
    for (const w of a.walkers) {
      const dx = Math.sin(w.yaw), dz = Math.cos(w.yaw), d = w.speed * lag;
      g.stageStreetWalker(w.x + dx * d, w.z + dz * d, w.yaw, w.index);
    }
  },
};
const placeWalkers = (list, tShot) => ({ fn: walkers.fn, arg: { walkers: list, tShot } });

// Bentonville square: Central Avenue runs east-west on z = 36; the north
// sidewalk walkers use is z = 43.45; storefronts stand behind it.
const sidewalkZ = 43.45;

export const scenes = {
  square: { group: 'round-one', run: s => stageRoundOne(s, 'square') },
  residential: { group: 'round-one', run: s => stageRoundOne(s, 'residential') },
  night: { group: 'round-one', run: s => stageRoundOne(s, 'night') },
  noon: { group: 'round-one', run: s => stageRoundOne(s, 'noon') },
  golden: { group: 'round-one', run: s => stageRoundOne(s, 'golden') },
  squarenight: { group: 'round-one', run: s => stageRoundOne(s, 'squarenight') },

  'ped-closeup': {
    group: 'people',
    async run(s) {
      // Five pedestrians on the north sidewalk; camera 3.2 m away at eye height.
      const cx = 2.0, eye = v3(cx, 1.62, sidewalkZ - 3.2), aim = v3(cx, 1.12, sidewalkZ);
      const hour = 15.4;
      const list = [
        { index: 0, x: cx - 1.55, z: sidewalkZ + .35, yaw: Math.PI / 2, speed: 1.30 },
        { index: 1, x: cx - .35, z: sidewalkZ - .25, yaw: -Math.PI / 2, speed: 1.22 },
        { index: 2, x: cx + .70, z: sidewalkZ + .55, yaw: Math.PI / 2, speed: 1.38 },
        { index: 4, x: cx + 1.70, z: sidewalkZ - .55, yaw: Math.PI + .25, speed: 1.15 },
        { index: 5, x: cx + 2.90, z: sidewalkZ + .20, yaw: -Math.PI / 2, speed: 1.26 },
      ];
      await view(s, { eye, aim, hour, player: [cx - 6, sidewalkZ - 6.5, 0] });
      await s.settle({ before: placeWalkers(list, null) });
      const t0 = await s.clockSeconds(), tShot = t0 + 1.0;
      await s.stepSeconds(1.0, t0, placeWalkers(list, tShot), { coarse: true });
      return { camera: { eye, aim, hour, walkers: list }, before: placeWalkers(list, tShot), shots: [{ name: 'ped-closeup' }] };
    },
  },

  'walk-strip': {
    group: 'people',
    async run(s) {
      // Pedestrian 3 spawns on the north sidewalk walking east; film its natural walk
      // side-on from 2.9 m. Six frames 0.1 s apart, centred on the camera's x.
      const hour = 15.4, index = 3, distance = 2.9;
      const provisional = { eye: v3(-2, 1.15, sidewalkZ - distance), aim: v3(-2, .95, sidewalkZ) };
      await view(s, { ...provisional, hour, player: [-14, sidewalkZ - 6.5, 0] });
      await s.settle();
      const sample = async () => s.page.evaluate(i => { const g = window.__game, p = g.peds()[i]; return { x: p.x, z: p.z, t: g.clock() }; }, index);
      const a = await sample(); await s.step(3); const b = await sample();
      const dt = b.t - a.t, vx = (b.x - a.x) / dt, vz = (b.z - a.z) / dt, speed = Math.hypot(vx, vz);
      const natural = dt > 0 && speed > .6 && speed < 2.6 && Math.abs(vz) < .2 * speed && Math.abs(b.z - sidewalkZ) < .8;
      const shots = [0, 1, 2, 3, 4, 5].map(i => ({ name: `walk-strip-${i}`, at: -.25 + i * .1 }));
      if (natural) {
        const lead = 1.2, xCam = b.x + vx * lead, z = b.z;
        const eye = v3(xCam, 1.15, z - distance), aim = v3(xCam, .95, z);
        await s.page.evaluate(c => { const g = window.__game; g.landmarkView({ eye: c.eye, aim: c.aim, hour: c.hour }); g.travel(c.eye[0] - 12, c.eye[2] - 3.5, 0); g.setHour(c.hour); }, { eye, aim, hour });
        await s.step(2);
        const c = await sample();
        const reference = c.t + (xCam - c.x) / vx;
        await s.stepSeconds(reference - .25 - c.t, c.t, undefined, { coarse: true });
        return { camera: { eye, aim, hour, pedestrian: index, mode: 'natural walk', speed, frameSpacing: .1 }, reference, shots, montage: 'walk-strip' };
      }
      // Fallback: drive the walker along the sidewalk each frame.
      const x0 = 0, eye = v3(x0, 1.15, sidewalkZ - distance), aim = v3(x0, .95, sidewalkZ);
      const list = [{ index, x: x0, z: sidewalkZ, yaw: Math.PI / 2, speed: 1.33 }];
      await s.page.evaluate(c => { const g = window.__game; g.landmarkView({ eye: c.eye, aim: c.aim, hour: c.hour }); g.travel(c.eye[0] - 12, c.eye[2] - 3.5, 0); g.setHour(c.hour); }, { eye, aim, hour });
      await s.settle({ before: placeWalkers(list, null) });
      const t0 = await s.clockSeconds(), tShot = t0 + 1.0;
      await s.stepSeconds(1.0 - .25, t0, placeWalkers(list, tShot));
      return { camera: { eye, aim, hour, walkers: list, mode: 'staged walk', frameSpacing: .1 }, reference: tShot, before: placeWalkers(list, tShot), shots, montage: 'walk-strip' };
    },
  },

  'car-closeup-day': { group: 'cars', run: s => carCloseup(s, 'car-closeup-day', 15.4) },
  'car-closeup-night': { group: 'cars', run: s => carCloseup(s, 'car-closeup-night', 21.6) },

  'car-reflection': {
    group: 'cars',
    async run(s) {
      // Golden hour, car parked on Central Avenue beside the square's storefronts.
      // Camera on the north sidewalk so the car's flank faces the storefronts behind it.
      const car = { x: -6, z: 37.8, yaw: -Math.PI / 2 }, hour = 17.8;
      const eye = v3(-3.2, 1.25, 41.2), aim = v3(-6.4, .75, 37.8);
      await view(s, { eye, aim, hour, player: null });
      await s.page.evaluate(c => window.__game.drive(c.x, c.z, c.yaw, 0), car);
      await s.settle();
      return { camera: { eye, aim, hour, car }, shots: [{ name: 'car-reflection' }] };
    },
  },

  'car-hit': { group: 'impact', run: carHit },
  'car-hit-hook': { group: 'impact', run: carHitHook },

  'water-lake': {
    group: 'water',
    async run(s) {
      // Lake Bella Vista (ellipse centre -416,-1490; north shore z -1315) from the beach
      // east of the dock, looking south-west over open water with the dock at left.
      const eye = v3(-386, 3.6, -1309), aim = v3(-424, -1.2, -1400), hour = 16.15;
      await view(s, { eye, aim, hour, player: [-386, -1300, Math.PI] });
      await s.settle();
      return { camera: { eye, aim, hour }, shots: [{ name: 'water-lake' }] };
    },
  },
  'water-pond': {
    group: 'water',
    async run(s) {
      // Crystal Bridges pond (ellipse centre 329,-751; west shore x 172.5) from above its
      // west shore (camera just over the water's edge), pitched down so open water fills the
      // middle with the museum behind.
      const eye = v3(191, 5.5, -797), aim = v3(240, -2.4, -771), hour = 16.15;
      await view(s, { eye, aim, hour, player: [170, -797, Math.PI / 2] });
      await s.settle();
      return { camera: { eye, aim, hour }, shots: [{ name: 'water-pond' }] };
    },
  },
  'water-creek': {
    group: 'water',
    async run(s) {
      // Coler Creek: camera over the channel near its east end, looking west along it.
      const eye = v3(-1058, 2.4, 1023.5), aim = v3(-1098, -.2, 1053), hour = 15.4;
      await view(s, { eye, aim, hour, player: [-1052, 1015, -Math.PI / 2] });
      await s.settle();
      return { camera: { eye, aim, hour }, shots: [{ name: 'water-creek' }] };
    },
  },
  fountain: {
    group: 'water',
    async run(s) {
      // Square fountain (basin radius 3.54 m at x 0, z 2), from the north path.
      const eye = v3(0, 2.5, 10.6), aim = v3(0, .9, 2), hour = 16.15;
      await view(s, { eye, aim, hour, player: [0, 15, Math.PI] });
      await s.settle();
      return { camera: { eye, aim, hour }, shots: [{ name: 'fountain' }] };
    },
  },
  // Round three (plan section 3.1 item 5): fixed cameras on Bentonville places.
  ...roundThreeScenes(),

  'wet-road-night': {
    group: 'weather',
    dirtiesWeather: true,
    async run(s) {
      // Rain at night on Central Avenue: low camera looking west down the wet street.
      const eye = v3(30, 1.3, 33.5), aim = v3(-12, .15, 36.2), hour = 21.4;
      await view(s, { eye, aim, hour, player: [34, 28, -Math.PI / 2], wet: true });
      await s.settle();
      const wet = await s.page.evaluate(() => window.__game.debug().wet);
      return { camera: { eye, aim, hour, wet }, shots: [{ name: 'wet-road-night' }] };
    },
  },
};

async function carCloseup(s, name, hour) {
  // Courier parked on the north kerb of Central Avenue, camera 3/4 front, 3.9 m from centre.
  const car = { x: 4, z: 39.4, yaw: -Math.PI / 2 };
  const fwd = [Math.sin(car.yaw), Math.cos(car.yaw)], side = [Math.cos(car.yaw), -Math.sin(car.yaw)];
  const angle = .62, dist = 3.9; // 35 degrees off the nose toward the street side
  const dir = [fwd[0] * Math.cos(angle) - side[0] * Math.sin(angle), fwd[1] * Math.cos(angle) - side[1] * Math.sin(angle)];
  const eye = v3(car.x + dir[0] * dist, 1.35, car.z + dir[1] * dist), aim = v3(car.x + fwd[0] * .15, .7, car.z + fwd[1] * .15);
  await view(s, { eye, aim, hour, player: null });
  await s.page.evaluate(c => window.__game.drive(c.x, c.z, c.yaw, 0), car);
  await s.settle();
  return { camera: { eye, aim, hour, car }, shots: [{ name }] };
}

async function carHit(s) {
  // A Courier at 12 m/s (43 km/h) runs west along Central Avenue into a pedestrian
  // standing in its lane. Side camera from the south kerb, framed to include the
  // knock-back zone west of the impact point.
  const hour = 15.4, speed = 12, pedIndex = 6;
  const ped = { x: 2, z: 37.4 }, car = { x: ped.x + 16, z: 37.4, yaw: -Math.PI / 2 };
  // Screen right is west (-x): aim .5 m west of the pedestrian, 4.7 m back; the struck body lands near the
  // contact point and the car runs out to screen right. Low eye keeps the action mid-frame.
  const eye = v3(ped.x - .5, 1.2, ped.z - 4.7), aim = v3(ped.x - .5, .72, ped.z);
  const hooks = await s.hooks();
  const hold = { fn: a => window.__game.stageStreetWalker(a.x, a.z, a.yaw, a.index), arg: { ...ped, yaw: Math.PI, index: pedIndex } };
  const stage = async () => {
    await view(s, { eye, aim, hour, player: null });
    await adoptView(s, { eye, aim, hour });
    await s.page.evaluate(c => window.__game.drive(c.x, c.z, c.yaw, 0), car);
    await s.settle({ before: hold });
    // drive() leaves the parked settle car behind; isolateCollisionFixture() removes it.
    await s.page.evaluate(c => { const g = window.__game; g.drive(c.x, c.z, c.yaw, c.speed); g.isolateCollisionFixture(); }, { ...car, speed });
  };
  // Struck pedestrians leave trafficAround().pedestrians (it lists stun <= 0 only).
  const struck = () => s.page.evaluate(i => {
    const g = window.__game, p = g.peds()[i];
    return !g.trafficAround().pedestrians.some(q => Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.z - p.z) < 1e-6);
  }, pedIndex);

  // Dry run (coarse frames, same fixed-step simulation): estimate the time of contact.
  await stage();
  let t0 = await s.clockSeconds(), estimate = null, via = 'collision';
  for (let i = 0; i < 80 && estimate === null; i++) {
    await s.page.evaluate(hold.fn, hold.arg);
    await s.advance(48, { jump: true });
    if (await struck()) estimate = await s.clockSeconds() - t0;
  }
  if (estimate === null && !hooks.hit) throw new SkipScene('car never reached the pedestrian and __game.hit is missing');
  if (estimate === null) via = '__game.hit';
  // Real run, identical staging. Hold the pedestrian in place until contact.
  await stage();
  t0 = await s.clockSeconds();
  await s.page.evaluate(() => { window.__captureHitDone = false; });
  const planned = t0 + (estimate ?? 1.0);
  const before = {
    fn: a => {
      const g = window.__game;
      if (a.via === '__game.hit' && !window.__captureHitDone && g.clock() >= a.planned - 1e-6) { window.__captureHitDone = true; g.hit(a.index, a.speed); }
      if (!window.__captureStruck && g.clock() < a.planned + .2) g.stageStreetWalker(a.x, a.z, a.yaw, a.index);
    },
    arg: { ...hold.arg, planned, via, speed },
  };
  await s.page.evaluate(() => { window.__captureStruck = false; });
  // Approach, then the -0.1 s frame relative to the estimate.
  await s.stepSeconds(planned - .1 - t0, t0, before, { coarse: true });
  const preShot = await s.clockSeconds();
  const files = [];
  await s.shot(s.file('car-hit-m0.10')); files.push('car-hit-m0.10');
  // Exact contact: ordinary frames until the pedestrian is struck.
  let contact = null;
  for (let i = 0; i < 40 && contact === null; i++) {
    await s.step(1, before);
    if (via === '__game.hit' ? await s.page.evaluate(() => window.__captureHitDone) : await struck()) {
      contact = await s.clockSeconds();
      await s.page.evaluate(() => { window.__captureStruck = true; });
    }
  }
  if (contact === null) throw new SkipScene('no contact in the capture run although the dry run found one');
  // After contact the camera follows the throw (west, screen right). The driver reacts:
  // 0.25 s after contact they hold the brake (S) until the car stops, as a person would.
  // Without it the coasting car carries the person on its hood for the whole sequence.
  await s.page.evaluate(at => {
    window.__captureTrackAt = undefined;
    let held = false, done = false;
    // repeat: true holds the key in the game's input without its first-press handler, which would
    // end the fixed capture view (any fresh key press hands the camera back to the player).
    const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyS', key: 's', repeat: true }));
    window.__captureBrakeStep = now => {
      if (done || now < at) return;
      const speed = Math.abs(window.__padProof?.().speed ?? 0);
      if (!held && speed > .4) { key('keydown'); held = true; }
      else if (held && speed <= .4) { key('keyup'); held = false; done = true; }
      else if (!held) done = true;
    };
  }, contact + .25);
  const track = throwTracker({ index: pedIndex, contact, back: ped.z - eye[2], eyeY: eye[1], aimY: aim[1], lead: .4 });
  const shots = [[.05, 'p0.05'], [.3, 'p0.30'], [.8, 'p0.80'], [1.4, 'p1.40'], [2.6, 'p2.60']].map(([at, tag]) => ({ name: `car-hit-${tag}`, at }));
  return {
    camera: { eye, aim, hour, car, ped, speed, via, contactSeconds: contact - t0, preContactShotSeconds: preShot - contact,
      tracking: 'after contact eye/aim follow the person side-on; eye backs off 2.7 m and up 0.6 m in 1 s',
      driver: 'holds the brake from 0.25 s after contact until the car stops' },
    reference: contact, before: track, coarse: true, shots, taken: files, montage: 'car-hit',
    probeImpact: true,
  };
}

export const sceneOrder = Object.keys(scenes);

/**
 * Round-three scenes: a fixed camera (eye -> aim, game hour), traffic cleared,
 * the player on foot 8 m behind the eye (out of shot). Cameras come from the
 * round-three planner survey.
 */
function roundThreeScenes() {
  const day = 16.15, night = 21.3;
  const table = {
    'momentary-day': [[395, 5, 548], [450, 5, 480], day],
    'momentary-night': [[395, 5, 548], [450, 5, 480], night],
    'market-8th': [[400, 2.2, 552], [447, 3, 520], day],
    'museum-grounds': [[201, 17, -652], [332, 5, -752], day],
    'museum-arrival': [[428, 2.2, -600], [429, 3, -660], day],
    greenway: [[150, 1.7, -327], [175, 1.4, -485], day],
    'coler-trail': [[-963, 1.7, 965], [-1030, 1.2, 984], day],
    'walton-day': [[-357, 2.6, 20], [-362, 1.6, 140], day],
    'walton-night': [[-357, 2.6, 20], [-362, 1.6, 140], night],
    'main-street-south': [[36, 2.2, 110], [36, 2, 300], day],
    'residential-walk': [[596, 1.7, 232], [640, 1.6, 262], day],
    compton: [[98, 1.8, -282], [113, 1.4, -325], day],
    'heist-corner': [[176, 6, 150], [168, .5, 161], day],
    'five-dime': [[-22, 1.75, 2], [-49, 3.2, 5], day],
    'ozark-edge': [[-1541, 3, 560], [-1540, 2, 700], day],
    'region-aerial': [[300, 120, 720], [450, 0, 490], day],
  };
  return Object.fromEntries(Object.entries(table).map(([id, [eye, aim, hour]]) => [id, {
    group: 'round-three',
    async run(s) {
      const dx = aim[0] - eye[0], dz = aim[2] - eye[2], length = Math.hypot(dx, dz) || 1;
      const player = [eye[0] - dx / length * 8, eye[2] - dz / length * 8, Math.atan2(dx, dz)];
      await view(s, { eye, aim, hour, player });
      await s.settle();
      return { camera: { eye, aim, hour, player }, shots: [{ name: id }] };
    },
  }]));
}
export { TAU };

async function carHitHook(s) {
  // Deterministic variant through the round-two verify hook __game.hit(index, speed):
  // the game spawns a Courier 1.2 m behind the pedestrian along its heading and runs the
  // ordinary pedestrianContact path; the car keeps driving 1 s, then brakes. The pedestrian
  // faces east so the car arrives from screen right (driving east keeps the throw clear of
  // Central Avenue west of x 0, where SwiftShader's renderer memory blow-up is triggered on
  // Medium and up). The camera starts side-on south of the contact (both car and person in
  // frame) and then tracks the person east along the throw,
  // pulling back a little, so contact, hood ride, landing and rest are all framed.
  // Skipped on builds without the hook.
  const hooks = await s.hooks();
  if (!hooks.hit) throw new SkipScene('__game.hit is missing on this build (r2-p0 adds it)');
  const hour = 15.4, speed = 12, pedIndex = 6, ped = { x: 2, z: 37.4 };
  // Start framing: centred between the car's spawn (1.2 m west) and the person.
  const start = { x: ped.x - .6, back: 5.8, eyeY: 1.35, aimY: .8 };
  const eye = v3(start.x, start.eyeY, ped.z - start.back), aim = v3(start.x, start.aimY, ped.z);
  const hold = { fn: a => { if (!window.__captureHitDone) window.__game.stageStreetWalker(a.x, a.z, a.yaw, a.index); },
    arg: { ...ped, yaw: Math.PI / 2, index: pedIndex } };
  await s.page.evaluate(() => { window.__captureHitDone = false; });
  await view(s, { eye, aim, hour, player: [ped.x + 14, ped.z - 9, 0] });
  await adoptView(s, { eye, aim, hour });
  await s.page.evaluate(a => window.__game.travel(a[0], a[1], 0), [ped.x + 14, ped.z - 9]);
  await s.settle({ before: hold });
  const t0 = await s.clockSeconds();
  await s.stepSeconds(.1, t0, hold);
  const files = [];
  await s.shot(s.file('car-hit-hook-m0.10')); files.push('car-hit-hook-m0.10');
  await s.step(5, hold);
  const result = await s.page.evaluate(a => {
    const out = window.__game.hit(a.index, a.speed); window.__captureHitDone = true; return out;
  }, { index: pedIndex, speed });
  if (!result || !result.hit) throw new SkipScene(`__game.hit(${pedIndex}, ${speed}) returned ${JSON.stringify(result)}`);
  const contact = await s.clockSeconds();
  const impact = await s.page.evaluate(() => { try { return window.__game.realism?.().impact ?? null; } catch { return null; } });
  const track = throwTracker({ index: pedIndex, contact, back: start.back, eyeY: start.eyeY, aimY: start.aimY, lead: -.4 });
  await s.page.evaluate(() => { window.__captureTrackAt = undefined; });
  const shots = [[.05, 'p0.05'], [.3, 'p0.30'], [.8, 'p0.80'], [1.4, 'p1.40'], [2.6, 'p2.60']]
    .map(([at, tag]) => ({ name: `car-hit-hook-${tag}`, at }));
  return {
    camera: { eye, aim, hour, ped, speed, via: '__game.hit', tracking: 'after contact eye/aim follow the person side-on; eye backs off 5.8 -> 8.5 m and up 0.6 m in 1 s', hitResult: result, impactAtContact: impact },
    reference: contact, before: track, coarse: true, shots, taken: files, montage: 'car-hit-hook',
    probeImpact: true,
  };
}
