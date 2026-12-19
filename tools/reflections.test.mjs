import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export * from './src/core/skyEnvironment';
      export {LocalProbe, probeFaceOrder, probeRecentre, probeJump} from './src/core/localProbe';
      export {WorldPostFX, beforeWorld} from './src/core/worldPostFX';
      export {realismBudget} from './src/core/graphics';
      export {BoxGeometry, Color, Material, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, Object3D, PerspectiveCamera,
        Scene, ShaderChunk, Texture, RedFormat, Vector3} from 'three';`,
    resolveDir: root,
  },
  bundle: true, format: 'esm', write: false, logLevel: 'silent',
  define: {'import.meta.env.BASE_URL': '"/"'},
});
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));
const {ShaderChunk, Scene, Mesh, BoxGeometry, MeshStandardMaterial, MeshPhysicalMaterial, Material, Object3D, Texture, Vector3} = m;

const defines = material => material.defines ?? {};

test('the IBL chunk keeps the sky lookup and adds the probe path only behind LOCAL_PROBE', () => {
  const ibl = ShaderChunk.envmap_physical_pars_fragment;
  assert.match(ibl, /vec3 skyIBLRadiance\( const in vec3 viewDir, const in vec3 normal, const in float roughness \)/);
  assert.match(ibl, /envMapColor\.rgb \* envMapIntensity \* SKY_REFLECT/);
  assert.match(ibl, /#include <local_probe_radiance>\n\t#ifdef USE_ANISOTROPY/);
  const probe = ShaderChunk.local_probe_radiance;
  assert.match(probe, /#if defined\( LOCAL_PROBE \) && defined\( ENVMAP_TYPE_CUBE_UV \)/);
  // Without the define, getIBLRadiance only forwards to the stock sky lookup.
  assert.match(probe, /#else\n\s+return skyIBLRadiance\( viewDir, normal, roughness \);\n\s+#endif\n}/);
  // Rough lobes keep the sky; the probe is box projected and mip-filtered by roughness.
  assert.match(probe, /smoothstep\( \.3, \.74, probeRoughness \)/);
  assert.match(probe, /textureLod\( localProbeMap, lookup, lod \)/);
  assert.match(probe, /#ifdef LOCAL_PROBE_SURFACE[\s\S]*rmWet[\s\S]*vRmWorld/);
  // Paint and glass lift only faces turned to the viewer; vehicle panels darken downward lookups.
  assert.match(probe, /#ifdef LOCAL_PROBE_SHARP[\s\S]*dot\( probeNormal, viewDir \)/);
  assert.match(probe, /#ifdef LOCAL_PROBE_UNDER[\s\S]*reflectVec\.y/);
});

test('sky-reflective materials take the probe at their authored strength, only while it is live', () => {
  const glass = m.skyReflective(new MeshPhysicalMaterial({envMapIntensity: 1.3}));
  assert.equal(defines(glass).LOCAL_PROBE, undefined, 'no probe define before a probe exists (Low/Medium compile as before)');
  const version = glass.version;
  const cube = new Texture();
  m.setLocalProbe(cube);
  assert.equal(defines(glass).LOCAL_PROBE, '');
  assert.equal(defines(glass).LOCAL_PROBE_GAIN, '( envMapIntensity * SKY_REFLECT )');
  assert.equal(defines(glass).LOCAL_PROBE_SHARP, '0.70', 'paint and glass lift the sharp probe lobe');
  assert.ok(glass.version > version, 'the material recompiles once');
  assert.equal(m.localProbeUniforms.localProbeMap.value, cube);
  const shader = {uniforms: {}, fragmentShader: '', vertexShader: ''};
  glass.onBeforeCompile(shader, {});
  for (const name of ['localProbeMap', 'localProbeCenter', 'localProbeBox', 'localProbeScale', 'skyReflect'])
    assert.ok(shader.uniforms[name], name);
  assert.equal(shader.uniforms.localProbeMap, m.localProbeUniforms.localProbeMap, 'uniforms are shared, not copied');
  m.setLocalProbe(null);
  assert.equal(defines(glass).LOCAL_PROBE, undefined);
  assert.equal(defines(glass).LOCAL_PROBE_GAIN, undefined);
  assert.equal(defines(glass).LOCAL_PROBE_SHARP, undefined);
  assert.equal(m.localProbeUniforms.localProbeCenter.value.w, 0);
});

test('a probe budget compiles the probe term up front, so the cube going live recompiles nothing', () => {
  const paint = m.skyReflective(new MeshPhysicalMaterial({envMapIntensity: 1}));
  paint.name = 'Vehicle enamel';
  m.armLocalProbe(true);
  assert.equal(defines(paint).LOCAL_PROBE, '', 'armed before any cube exists');
  assert.equal(defines(paint).LOCAL_PROBE_UNDER, '', 'vehicle panels darken the road the probe saw without them');
  const late = m.skyReflective(new MeshPhysicalMaterial());
  assert.equal(defines(late).LOCAL_PROBE, '', 'materials made later start armed');
  assert.equal(defines(late).LOCAL_PROBE_UNDER, undefined, 'glass and other surfaces keep downward lookups');
  const version = paint.version;
  m.setLocalProbe(new Texture());
  m.setLocalProbe(null);
  assert.equal(paint.version, version, 'cube on and off only change uniforms');
  assert.equal(defines(paint).LOCAL_PROBE, '', 'the budget keeps the term while the cube is away');
  m.armLocalProbe(false);
  assert.equal(defines(paint).LOCAL_PROBE, undefined, 'Low and Medium drop it');
  assert.equal(defines(paint).LOCAL_PROBE_UNDER, undefined);
  assert.ok(paint.version > version);
});

test('adoption covers the lit world materials, marks wet ground and skips foliage', () => {
  const scene = new Scene();
  const road = new MeshStandardMaterial({roughness: .8});
  road.name = 'remaster:asphalt:pbr';
  road.onBeforeCompile = () => {};
  road.customProgramCacheKey = () => 'remaster:asphalt:pbr';
  const leaves = new MeshStandardMaterial();
  m.addDefines(leaves, {SKY_REFLECT: '0.0'});
  const metal = new MeshStandardMaterial({roughness: .25, metalness: 1});
  for (const material of [road, leaves, metal]) scene.add(new Mesh(new BoxGeometry(), material));
  const hidden = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  hidden.visible = false;
  scene.add(hidden);
  m.adoptProbeMaterials(scene);
  m.setLocalProbe(new Texture());
  assert.equal(defines(road).LOCAL_PROBE, '');
  assert.equal(defines(road).LOCAL_PROBE_SURFACE, '', 'world ground gets the standing-water lobe');
  assert.equal(defines(road).LOCAL_PROBE_GAIN, undefined, 'stock materials use the full-strength default gain');
  assert.equal(defines(road).LOCAL_PROBE_SHARP, undefined, 'world surfaces keep the plain probe lobe');
  assert.equal(defines(metal).LOCAL_PROBE, '');
  assert.equal(defines(metal).LOCAL_PROBE_SURFACE, undefined);
  assert.equal(defines(leaves).LOCAL_PROBE, undefined, 'foliage opted out of sky reflection');
  assert.equal(defines(hidden.material).LOCAL_PROBE, '', 'hidden meshes too, so they compile once when shown');
  assert.equal(road.customProgramCacheKey(), 'remaster:asphalt:pbr|local-probe', 'the previous program key is kept');
  assert.match(metal.customProgramCacheKey(), /\|local-probe$/);
  m.setLocalProbe(null);
  assert.equal(defines(road).LOCAL_PROBE, undefined);
});

/** Records what the probe asks of the renderer; enough of WebGLRenderer for the probe and the post chain. */
function fakeRenderer() {
  const calls = [];
  let target = null, face = 0;
  return {
    calls, coordinateSystem: 2000,
    extensions: {has: name => name === 'EXT_color_buffer_float'},
    shadowMap: {enabled: true, needsUpdate: true},
    info: {autoReset: true, render: {calls: 0, triangles: 0}},
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => 0,
    setRenderTarget(next, nextFace = 0) { target = next; face = nextFace; },
    getDrawingBufferSize: out => out.set(320, 180),
    getClearColor: out => out, getClearAlpha: () => 1, setClearColor() {},
    render(scene, camera) {
      calls.push({scene, camera, target, face, shadows: this.shadowMap.needsUpdate});
      this.info.render.calls = scene.children.length; this.info.render.triangles = 12;
    },
  };
}

function probeRig(budget, staggered = false) {
  const hides = [];
  const context = {scene: new Scene(), budget, baseUrl: '/', ground: () => 0, reducedMotion: () => false,
    hideActors: hidden => hides.push(hidden), staggered};
  const probe = new m.LocalProbe(context);
  return {probe, hides, context};
}

test('Ultra renders one face a frame, High one every second frame, after a full first cube', () => {
  for (const [preset, rate] of [['ultra', 1], ['high', .5]]) {
    const budget = m.realismBudget(preset, false, false);
    assert.equal(budget.probe.facesPerFrame, rate);
    const {probe, hides} = probeRig(budget);
    const renderer = fakeRenderer(), scene = new Scene();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    assert.equal(probe.texture, null, 'no cube before the first faces');
    probe.update(renderer, scene, {x: 0, y: 1.5, z: 0});
    assert.equal(renderer.calls.length, 0, 'faces wait for the world pass');
    for (const pass of m.beforeWorld) pass(renderer, scene);
    const faces = renderer.calls.filter(call => call.camera.isPerspectiveCamera);
    assert.equal(faces.length, 6, `${preset}: the first update fills all six faces`);
    assert.ok(probe.texture?.isCubeTexture && probe.texture.isRenderTargetTexture, 'a cube render target texture');
    assert.ok(probe.texture.generateMipmaps, 'mipmapped for rough lobes');
    assert.equal(probe.texture.image[0].width, budget.probe.size);
    assert.ok(faces.every(call => call.target && !call.target.isWebGLCubeRenderTarget),
      'faces draw into a 2D target, never into the cube the world samples');
    const copies = renderer.calls.filter(call => call.target?.isWebGLCubeRenderTarget);
    assert.deepEqual(copies.map(call => call.face), [...m.probeFaceOrder]);
    assert.ok(faces.every(call => call.shadows === false), 'probe faces never refresh the shadow maps');
    assert.equal(renderer.shadowMap.needsUpdate, true, 'the shadow refresh is left for the world pass');
    assert.deepEqual(hides, [true, false], 'actors hidden for the faces and restored');
    assert.equal(renderer.getRenderTarget(), null, 'the default framebuffer is restored');
    renderer.calls.length = 0;
    let frames = 0;
    for (let i = 0; i < 12; i++) {
      probe.update(renderer, scene, {x: .1 * i, y: 1.5, z: 0});
      for (const pass of m.beforeWorld) pass(renderer, scene);
      frames++;
    }
    const steady = renderer.calls.filter(call => call.camera.isPerspectiveCamera).length;
    assert.equal(steady, frames * rate, `${preset}: ${rate} face per frame`);
    assert.equal(probe.stats().facesRendered, 6 + frames * rate);
    probe.dispose();
    assert.equal(m.beforeWorld.size, 0, 'disposal unregisters the face pass');
  }
});

test('the capture point holds within its radius, follows past it and refreshes fully after a jump', () => {
  const {probe} = probeRig(m.realismBudget('ultra', false, false));
  const renderer = fakeRenderer(), scene = new Scene();
  const frame = (x, z = 0) => { probe.update(renderer, scene, {x, y: 1.5, z}); for (const pass of m.beforeWorld) pass(renderer, scene); };
  frame(0);
  frame(m.probeRecentre * .8);
  assert.deepEqual(probe.stats().center, [0, 1.5, 0], 'small moves keep the capture point');
  frame(m.probeRecentre * 1.3);
  assert.equal(probe.stats().recentres, 1);
  assert.equal(probe.stats().center[0], m.probeRecentre * 1.3);
  assert.deepEqual(m.localProbeUniforms.localProbeCenter.value.toArray(), [m.probeRecentre * 1.3, 1.5, 0, 1]);
  renderer.calls.length = 0;
  frame(200, 40);
  assert.equal(probe.stats().fullRefreshes, 1);
  assert.equal(renderer.calls.filter(call => call.camera.isPerspectiveCamera).length, 6, 'a teleport redraws the whole cube');
  probe.dispose();
});

test('software captures one face per frame and publishes a complete cube after every cut', () => {
  const base = m.realismBudget('ultra', true, false);
  const {probe} = probeRig({...base, probe: {size: 64, facesPerFrame: .5, far: 82}}, true);
  const renderer = fakeRenderer(), scene = new Scene();
  function capture(x, previous) {
    for (let frame = 0; frame < 12; frame++) {
      renderer.calls.length = 0;
      probe.update(renderer, scene, {x, y: 1.5, z: 0});
      for (const pass of m.beforeWorld) pass(renderer, scene);
      const copies = renderer.calls.filter(call => call.target?.isWebGLCubeRenderTarget);
      assert.equal(copies.length, frame % 2);
      assert.ok(copies.every(call => call.target.texture !== previous));
      if (frame < 11) assert.equal(probe.texture, previous);
    }
    assert.notEqual(probe.texture, previous);
    assert.equal(probe.texture.image[0].width, 64);
    assert.deepEqual(probe.stats().center, [x, 1.5, 0]);
  }
  try {
    capture(0, null);
    capture(200, probe.texture);
    assert.equal(probe.stats().facesRendered, 12);
  } finally {
    probe.dispose();
  }
});

test('probe faces look along the cube axes and hide planar reflectors', () => {
  const {probe} = probeRig(m.realismBudget('high', false, false));
  const renderer = fakeRenderer(), scene = new Scene();
  const mirror = new Object3D();
  mirror.isReflector = true;
  scene.add(mirror);
  const seen = [];
  renderer.render = function (drawn, camera) { if (camera.isPerspectiveCamera) seen.push([camera, mirror.visible]); };
  probe.update(renderer, scene, {x: 5, y: 2, z: -3});
  for (const pass of m.beforeWorld) pass(renderer, scene);
  assert.ok(seen.every(([, visible]) => visible === false), 'reflectors stay out of the faces');
  assert.equal(mirror.visible, true, 'and come back afterwards');
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [camera] of seen) {
    const index = camera.parent.children.indexOf(camera);
    const forward = new Vector3();
    camera.getWorldDirection(forward);
    assert.deepEqual(forward.toArray().map(v => Math.round(v) + 0), axes[index], `face ${index}`);
    assert.deepEqual(camera.getWorldPosition(new Vector3()).toArray(), [5, 2, -3]);
    assert.equal(camera.far, 90, 'High probe far plane');
    assert.ok(camera.layers.test(new Object3D().layers) && !camera.layers.isEnabled(1),
      'probe cameras skip the camera-only layer (rain, contact shadows, light pools)');
  }
  probe.dispose();
});

test('the post chain runs probe faces first and picks GTAO and the wet mirror by tier', async () => {
  const renderer = fakeRenderer();
  const post = new m.WorldPostFX(renderer);
  const scene = new Scene(), camera = new m.PerspectiveCamera(60, 16 / 9, .1, 400);
  camera.updateMatrixWorld();
  const order = [];
  const pass = () => order.push('probe');
  m.beforeWorld.add(pass);
  const original = renderer.render.bind(renderer);
  renderer.render = (drawn, cam) => { if (drawn === scene) order.push('world'); original(drawn, cam); };
  const atmosphere = {sunDirection: new Vector3(0, 1, 0), sunTint: new m.Color(), haze: new m.Color()};
  post.render(scene, camera, false);
  assert.deepEqual(order, ['probe', 'world'], 'also on the plain path');
  order.length = 0;
  post.render(scene, camera, true, active => order.push(active ? 'cull' : 'restore'));
  assert.deepEqual(order, ['probe','cull','world','restore']);
  order.length = 0;
  const normalRender = renderer.render;
  renderer.render = () => { throw Error('interrupted world'); };
  assert.throws(() => post.render(scene, camera, true, active => order.push(active)), /interrupted world/);
  assert.deepEqual(order, ['probe',true,false]);
  assert.equal(renderer.getRenderTarget(), null);
  renderer.render = normalRender;
  m.beforeWorld.delete(pass);
  const composite = () => renderer.calls.at(-1).scene.children[0].material;
  const defined = (preset, wet) => {
    post.setAtmosphere({...atmosphere, wet, realism: m.realismBudget(preset, false, false)});
    renderer.calls.length = 0;
    post.render(scene, camera, true);
    return Object.keys(composite().defines).filter(name => name === 'GTAO' || name === 'WET_SSR').sort();
  };
  const look = globalThis.__btaLookControls;
  look.ao.value = 1;
  assert.deepEqual(defined('low', 1), [], 'Low keeps the composite as it was');
  assert.equal(m.localProbeArmed(), false, 'Low: no probe term in any material');
  assert.deepEqual(defined('medium', 1), []);
  assert.equal(m.localProbeArmed(), false, 'Medium: sky only');
  assert.deepEqual(defined('high', 1), [], 'the contact AO stands in while the GTAO module loads');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(defined('high', 1), ['GTAO']);
  assert.equal(m.localProbeArmed(), true, 'High arms the probe term before its first render');
  assert.deepEqual(defined('ultra', 0), ['GTAO'], 'no mirror on a dry road');
  assert.deepEqual(defined('ultra', 1), ['GTAO', 'WET_SSR']);
  const passes = renderer.calls.map(call => call.target?.width ?? 'screen');
  assert.deepEqual(passes.slice(1, 3), [160, 160], 'GTAO and its denoise run at half resolution');
  for (const pass of renderer.calls.slice(1,3)) {
    assert.equal(pass.target.texture.format, m.RedFormat);
    assert.equal(pass.target.depthBuffer, false);
  }
  assert.equal(renderer.calls[2].scene.children[0].material.defines.SAMPLE_LUMINANCE, 'a.r');
  look.ao.value = 0;
  assert.deepEqual(defined('ultra', 1), ['WET_SSR'], 'the AO lock turns GTAO off');
  defined('low', 0);
  assert.equal(m.localProbeArmed(), false);
  post.dispose();
});

test('the sky probe gains a street horizon on Medium and up, never on Low', () => {
  const sky = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const world = new Scene();
  const env = new m.SkyEnvironment({compile() {}}, world, sky);
  const source = env.source;
  env.configure('low');
  assert.equal(source.children.length, 1, 'Low: sky only');
  env.configure('medium');
  assert.deepEqual(source.children.map(child => child.name).slice(1), ['sky probe skyline', 'sky probe ground']);
  env.configure('low');
  assert.equal(source.children.length, 1);
});

test('away from buildings the sky probe drops its street horizon, so lakes reflect open sky', () => {
  const sky = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const env = new m.SkyEnvironment({compile() {}}, new Scene(), sky);
  const probeScene = env.source;
  env.configure('high', true);
  assert.equal(probeScene.children.length, 3, 'in town: skyline and ground');
  env.configure('high', false);
  assert.equal(probeScene.children.length, 1, 'open country: sky only');
  env.configure('medium', true);
  assert.equal(probeScene.children.length, 3);
  // The game asks for the street only where buildings stand near the camera, with hysteresis.
  const game = source('src/game.ts');
  assert.match(game, /skyLight\.configure\(graphicsPreset,streetAround\(camera\.position\.x,camera\.position\.z\)\)/);
  assert.match(game, /streetHorizon=buildingNear\(x,z,streetHorizon\?140:80\)/);
});

test('game wiring hands the post chain the wetness and the budget, and the probe stays lazy', () => {
  const game = source('src/game.ts');
  assert.match(game, /antialias:1,wet:weather\.wet,realism\}\)/);
  assert.match(game, /import\('\.\/core\/localProbe'\)/);
  const post = source('src/core/worldPostFX.ts');
  assert.match(post, /import\('\.\/streetOcclusion'\)/, 'GTAO loads lazily');
  assert.doesNotMatch(post, /from 'three\/addons\/shaders\//, 'no GTAO shader in the main bundle');
  assert.doesNotMatch(game, /from '\.\/core\/localProbe'/);
  assert.match(source('src/core/remasterRendering.ts'), /material\.name = `remaster:\$\{kind\}:\$\{mode\}`/,
    'the probe recognises world ground by this material name');
});
