// Reads CharacterCreator CC0 output files (GLB + JSON sidecars) into plain typed arrays.
// Our own reader of the documented data contract (docs/EXPORT.md, docs/BLENDER_WORKFLOW.md); no upstream code.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const cache = new Map();

export function sourceDir() {
  return process.env.CC_OUTPUT_DIR || '/home/claude/research/CharacterCreator/output';
}

export function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(sourceDir(), name), 'utf8'));
}

function floats(acc) {
  if (!acc) return null;
  const a = acc.getArray();
  if (a instanceof Float32Array && !acc.getNormalized()) return Float32Array.from(a);
  const n = acc.getCount() * acc.getElementSize();
  const out = new Float32Array(n);
  const el = [];
  for (let i = 0; i < acc.getCount(); i++) {
    acc.getElement(i, el);
    for (let k = 0; k < el.length; k++) out[i * el.length + k] = el[k];
  }
  return out;
}

/** Loads one GLB once; returns {doc, nodesByName, skinJointNames, prims:[...]} */
export async function loadGlb(file) {
  if (cache.has(file)) return cache.get(file);
  const doc = await io.read(path.join(sourceDir(), file));
  await doc.transform(dequantize());
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const skinJointNames = skin ? skin.listJoints().map((j) => j.getName()) : [];
  const prims = [];
  for (const mesh of root.listMeshes()) {
    const targetNames = mesh.getExtras()?.targetNames || [];
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial();
      const tex = (t) => (t ? { image: Buffer.from(t.getImage()), mime: t.getMimeType(), name: t.getName() } : null);
      const extras = mat?.getExtras() || {};
      let mask = null;
      if (extras.ccMask) mask = tex(root.listTextures()[extras.ccMask.index]);
      const targets = {};
      p.listTargets().forEach((t, i) => {
        targets[targetNames[i]] = { pos: floats(t.getAttribute('POSITION')), nrm: floats(t.getAttribute('NORMAL')) };
      });
      const idx = p.getIndices().getArray();
      prims.push({
        mesh: mesh.getName(),
        material: mat?.getName(),
        pos: floats(p.getAttribute('POSITION')),
        nrm: floats(p.getAttribute('NORMAL')),
        uv: floats(p.getAttribute('TEXCOORD_0')),
        joints: Uint16Array.from(p.getAttribute('JOINTS_0').getArray()),
        weights: floats(p.getAttribute('WEIGHTS_0')),
        zone: floats(p.getAttribute('_CCZONE')),
        pin: floats(p.getAttribute('_CLOTH_PIN')),
        index: Uint32Array.from(idx),
        targets,
        mat: mat
          ? {
              name: mat.getName(),
              alphaMode: mat.getAlphaMode(),
              alphaCutoff: mat.getAlphaCutoff(),
              baseColorFactor: mat.getBaseColorFactor(),
              roughness: mat.getRoughnessFactor(),
              normalScale: mat.getNormalTexture() ? mat.getNormalTextureInfo().getScale?.() ?? mat.getNormalScale() : 0,
              tint: extras.tint || null,
              albedo: tex(mat.getBaseColorTexture()),
              normal: tex(mat.getNormalTexture()),
              mask,
            }
          : null,
      });
    }
  }
  const out = { doc, skinJointNames, prims };
  cache.set(file, out);
  return out;
}

/** Rest skeleton from base_body.glb: names, parent index, local rotation (unchanged per variant). */
export async function loadSkeleton() {
  const { doc } = await loadGlb('base_body.glb');
  const skin = doc.getRoot().listSkins()[0];
  const joints = skin.listJoints();
  const names = joints.map((j) => j.getName());
  const parent = joints.map((j) => {
    const p = j.getParentNode();
    return p ? names.indexOf(p.getName()) : -1;
  });
  const rot = joints.map((j) => j.getRotation().slice());
  const trs = joints.map((j) => j.getTranslation().slice());
  const ibm = skin.getInverseBindMatrices().getArray();
  return { names, parent, rot, trs, ibm: Float32Array.from(ibm) };
}
