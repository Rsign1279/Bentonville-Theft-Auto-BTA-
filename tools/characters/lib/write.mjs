// GLB writers: bodies (all variants on one shared 23-joint hierarchy) and the shared animation clips.
import { Document, NodeIO, Accessor } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { mat4FromRT, invRigid, qmul } from './math.mjs';

async function io() {
  await MeshoptEncoder.ready;
  return new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
}

/** Creates the joint node hierarchy; returns nodes in joint order. */
function makeJoints(doc, joints) {
  const nodes = joints.map((j) => doc.createNode(j.name).setRotation(j.rotation).setTranslation(j.translation));
  joints.forEach((j, i) => { if (j.parent >= 0) nodes[j.parent].addChild(nodes[i]); });
  return nodes;
}

/** World matrices of joints (column-major) from local rotation + translation. */
export function jointWorld(joints) {
  const W = new Array(joints.length);
  const done = new Array(joints.length).fill(false);
  const visit = (i) => {
    if (done[i]) return W[i];
    const local = mat4FromRT(joints[i].rotation, joints[i].translation);
    if (joints[i].parent < 0) W[i] = local;
    else {
      const P = visit(joints[i].parent);
      const M = new Float64Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        let s = 0; for (let k = 0; k < 4; k++) s += P[k * 4 + r] * local[c * 4 + k];
        M[c * 4 + r] = s;
      }
      W[i] = M;
    }
    done[i] = true;
    return W[i];
  };
  joints.forEach((_, i) => visit(i));
  return W;
}

/**
 * variants: [{ id, joints:[{name,parent,rotation,translation}], mesh:{pos,nrm,uv,joints,weights,region,index} }]
 * sharedJoints: the hierarchy written as nodes (neutral rest); every variant's IBMs come from its own joints.
 */
export async function writeBodies(file, variants, sharedJoints, extras) {
  const doc = new Document();
  doc.createBuffer();
  const root = doc.getRoot();
  root.setExtras(extras);
  const scene = doc.createScene('Characters');
  const jointNodes = makeJoints(doc, sharedJoints);
  const armature = doc.createNode('Armature').addChild(jointNodes[0]);
  scene.addChild(armature);
  const material = doc.createMaterial('Character').setRoughnessFactor(0.8).setMetallicFactor(0).setDoubleSided(true)
    .setAlphaMode('MASK').setAlphaCutoff(0.5);
  for (const v of variants) {
    const m = v.mesh;
    const n = m.pos.length / 3;
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', acc('VEC3', Float32Array.from(m.pos)))
      .setAttribute('NORMAL', acc('VEC3', Float32Array.from(m.nrm)))
      .setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(m.uv)))
      .setAttribute('JOINTS_0', acc('VEC4', Uint8Array.from(m.joints)))
      .setAttribute('WEIGHTS_0', acc('VEC4', Float32Array.from(m.weights)))
      .setAttribute('_REGION', acc('SCALAR', Uint8Array.from(m.region)))
      .setIndices(acc('SCALAR', n > 65535 ? Uint32Array.from(m.index) : Uint16Array.from(m.index)))
      .setMaterial(material);
    const mesh = doc.createMesh(`variant_${v.id}`).addPrimitive(prim).setExtras({ variant: v.id });
    const W = jointWorld(v.joints);
    const ibm = new Float32Array(16 * v.joints.length);
    W.forEach((w, i) => ibm.set(invRigid(w), i * 16));
    const skin = doc.createSkin(`skin_${v.id}`).setSkeleton(jointNodes[0])
      .setInverseBindMatrices(acc('MAT4', ibm));
    jointNodes.forEach((j) => skin.addJoint(j));
    const node = doc.createNode(`variant_${v.id}`).setMesh(mesh).setSkin(skin).setExtras({ variant: v.id });
    scene.addChild(node);
  }
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_0|WEIGHTS_0)$/, quantizationVolume: 'scene', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeWeight: 8, quantizeGeneric: 8 }),
  );
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bytes = await (await io()).writeBinary(doc);
  return bytes;
}

/**
 * clips: [{ name, times: Float32Array, rot: { joint: Float32Array(4n) }, rootT: Float32Array(3n), loop, extras }]
 */
export async function writeAnim(joints, clips, extras) {
  const doc = new Document();
  doc.createBuffer();
  doc.getRoot().setExtras(extras);
  const scene = doc.createScene('Rig');
  const nodes = makeJoints(doc, joints);
  scene.addChild(doc.createNode('Armature').addChild(nodes[0]));
  const byName = Object.fromEntries(joints.map((j, i) => [j.name, nodes[i]]));
  for (const c of clips) {
    const anim = doc.createAnimation(c.name).setExtras(c.extras);
    const input = doc.createAccessor().setType('SCALAR').setArray(c.times);
    const add = (node, path, type, arr) => {
      const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType(type).setArray(arr)).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    };
    for (const [j, arr] of Object.entries(c.rot)) add(byName[j], 'rotation', 'VEC4', arr);
    add(byName.Root, 'translation', 'VEC3', c.rootT);
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  return (await io()).writeBinary(doc);
}
