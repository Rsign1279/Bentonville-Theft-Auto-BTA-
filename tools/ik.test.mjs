// Two-bone IK (src/characters/ik.ts): full weight reaches the target, partial
// weights blend between the incoming and the solved pose.
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export * as T from 'three';
  export {solveTwoBone} from './src/characters/ik';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {T,solveTwoBone}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

function chain(){
  const upper=new T.Bone(),lower=new T.Bone(),end=new T.Bone();
  upper.add(lower);lower.add(end);
  lower.position.set(0,-.3,0);end.position.set(0,-.28,0);
  const scene=new T.Group();scene.add(upper);upper.position.set(0,1.4,0);
  scene.updateMatrixWorld(true);
  return {upper,lower,end,scene};
}
const target=new T.Vector3(.25,1.05,.2),pole=new T.Vector3(0,1.1,1);

test('full weight puts the end on a reachable target', () => {
  const {upper,lower,end}=chain();
  solveTwoBone(upper,lower,end,target,pole,1);
  assert.ok(end.getWorldPosition(new T.Vector3()).distanceTo(target)<1e-3);
});

test('partial weight blends each bone halfway between incoming and solved', () => {
  const solved=chain();
  solveTwoBone(solved.upper,solved.lower,solved.end,target,pole,1);
  for(const w of [.25,.5,.75]){
    const c=chain();
    const startU=c.upper.quaternion.clone(),startL=c.lower.quaternion.clone();
    solveTwoBone(c.upper,c.lower,c.end,target,pole,w);
    const fullU=startU.angleTo(solved.upper.quaternion),fullL=startL.angleTo(solved.lower.quaternion);
    assert.ok(fullU>.1&&fullL>.1,'the test pose really needs solving');
    assert.ok(Math.abs(startU.angleTo(c.upper.quaternion)-w*fullU)<1e-4,`upper at weight ${w}`);
    assert.ok(Math.abs(startL.angleTo(c.lower.quaternion)-w*fullL)<1e-4,`lower at weight ${w}`);
    assert.ok(Math.abs(c.upper.quaternion.angleTo(solved.upper.quaternion)-(1-w)*fullU)<1e-4);
    // The chain's world matrices are current after the blend.
    const tip=c.end.getWorldPosition(new T.Vector3());
    c.scene.updateMatrixWorld(true);
    assert.ok(tip.distanceTo(c.end.getWorldPosition(new T.Vector3()))<1e-6);
  }
});

test('zero weight leaves the pose untouched', () => {
  const c=chain();const q=c.upper.quaternion.clone();
  solveTwoBone(c.upper,c.lower,c.end,target,pole,0);
  assert.ok(c.upper.quaternion.equals(q));
});
