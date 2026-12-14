import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, ShaderLib, Texture } from 'three';

const { outputFiles: [bundle] } = await build({
  stdin: { contents: `
    export { prepareReplicaSoftwareMaterials, setReplicaSoftwareLight } from './src/world/replicaSoftwareMaterials';
    export { ReplicaGroundMaterials } from './src/world/replicaGroundMaterials';
    export { batchReplicaScenery } from './src/world/replicaSceneryBatches';
  `, resolveDir: new URL('..', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{ name: 'share-three', setup(bundler) {
    bundler.onResolve({ filter: /^three(?:\/.*)?$/ }, ({ path }) => ({path: import.meta.resolve(path), external: true}));
  } }],
});
const { prepareReplicaSoftwareMaterials, setReplicaSoftwareLight, ReplicaGroundMaterials, batchReplicaScenery } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

function surface(group, material = new MeshStandardMaterial()) {
  const mesh = new Mesh(new PlaneGeometry(10, 5), material);
  mesh.userData.group = group;
  return mesh;
}

function shaderFor(material) {
  const { vertexShader, fragmentShader } = ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader, {});
  return shader;
}

test('software near terrain and far skyline skip physical fragment lighting while retaining fog and textures', () => {
  for (const [group, lod] of [['terrain', 'near'], ['skyline', 'far']]) {
    const map = new Texture();
    const material = new MeshStandardMaterial({ map, color: 0x948680 });
    const tile = new Group(), mesh = surface(group, material);
    tile.add(mesh);
    prepareReplicaSoftwareMaterials(tile, lod);
    const shader = shaderFor(material);
    assert.equal(mesh.material, material);
    assert.equal(material.map, map);
    assert.equal(material.color.getHex(), 0x948680);
    assert.match(shader.vertexShader, /inverseTransformDirection\(transformedNormal, viewMatrix\)/);
    assert.match(shader.fragmentShader, /#include <map_fragment>/);
    assert.match(shader.fragmentShader, /#include <fog_fragment>/);
    assert.match(shader.fragmentShader, /diffuseColor\.rgb \* vReplicaFastLight \+ totalEmissiveRadiance/);
    assert.doesNotMatch(shader.fragmentShader, /#include <lights_fragment_(?:begin|maps|end)>/);
    const afternoon = new Color(.75, .65, .55);
    setReplicaSoftwareLight(afternoon, 0);
    assert.ok(shader.uniforms.replicaFastGround.value.equals(afternoon));
    const darkness = new Color(.11, .12, .16);
    setReplicaSoftwareLight(darkness, 1);
    assert.ok(shader.uniforms.replicaFastGround.value.equals(darkness));
    assert.equal(shader.uniforms.replicaFastDirect.value, 0);
  }
});

test('projected asphalt retains its packed ground texture, wet variation and cavity term', () => {
  const material = new MeshStandardMaterial();
  material.name = 'Street pavement';
  const tile = new Group(), mesh = surface('paving', material);
  tile.add(mesh);
  const ground = new ReplicaGroundMaterials(true);
  ground.prepare(tile, 'near');
  prepareReplicaSoftwareMaterials(tile, 'near');
  ground.update(0, .65);
  const shader = shaderFor(mesh.material);
  assert.match(shader.fragmentShader, /texture2D\(replicaGroundTexture,/);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb \*= mix\(1\.0,replicaDetail\.a,replicaMicro\*\.85\)/);
  assert.equal(shader.uniforms.replicaGroundWet.value, .65);
  const lowProgram=mesh.material.customProgramCacheKey();

  ground.setSoftwareProfile(false,[tile]);
  prepareReplicaSoftwareMaterials(tile,'near',false);
  assert.match(shaderFor(mesh.material).fragmentShader,/float repair/);
  assert.notEqual(mesh.material.customProgramCacheKey(),lowProgram);

  ground.setSoftwareProfile(true,[tile]);
  prepareReplicaSoftwareMaterials(tile,'near');
  assert.doesNotMatch(shaderFor(mesh.material).fragmentShader,/float repair/);
  assert.match(shaderFor(mesh.material).fragmentShader,/diffuseColor.rgb \* vReplicaFastLight/);
  assert.equal(mesh.material.customProgramCacheKey(),lowProgram);
});

test('opaque scene batches retain night fixtures and shared protected surfaces retain standard lighting', () => {
  const tile = new Group();
  const protectedMaterial = new MeshStandardMaterial();
  const simpleMaterials = Array.from({length: 3}, () => new MeshStandardMaterial());
  simpleMaterials[1].name = 'Warm light';
  tile.add(
    ...simpleMaterials.map(material => surface('landmarks', material)),
    surface('terrain', protectedMaterial),
    surface('water', protectedMaterial),
  );
  batchReplicaScenery(tile);
  // Batching may collapse the terrain with other non-landmarks, never with the
  // named landmark batch. Add an explicit shared pair to exercise the filter.
  tile.add(surface('paving',protectedMaterial), surface('parked',protectedMaterial));
  prepareReplicaSoftwareMaterials(tile, 'near');
  const packed = tile.children.find(child => child.name === 'Replica opaque scenery');
  assert.ok(packed);
  assert.match(shaderFor(packed.material).fragmentShader, /totalEmissiveRadiance \+= glow \* replicaNightLighting/);
  assert.match(shaderFor(protectedMaterial).fragmentShader, /#include <lights_fragment_begin>/);
});

test('preset changes are reversible and never replace the specialized physical material', () => {
  const tile = new Group();
  const regular = new MeshStandardMaterial(), physical = new MeshPhysicalMaterial({clearcoat: .5});
  const originalKey = regular.customProgramCacheKey();
  tile.add(surface('buildings', regular), surface('buildings', physical));
  prepareReplicaSoftwareMaterials(tile, 'near', false);
  assert.equal(regular.customProgramCacheKey(), originalKey);
  prepareReplicaSoftwareMaterials(tile, 'near');
  assert.match(regular.customProgramCacheKey(), /replica-vertex-lit/);
  assert.match(shaderFor(physical).fragmentShader, /#include <lights_fragment_begin>/);
  prepareReplicaSoftwareMaterials(tile, 'near', false);
  assert.equal(regular.customProgramCacheKey(), originalKey);
  assert.match(shaderFor(regular).fragmentShader, /#include <lights_fragment_begin>/);
});
