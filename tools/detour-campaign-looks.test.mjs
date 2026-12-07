import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles: [bundle]} = await build({
  stdin: {contents: `export {campaignLeadLooks, leadLooks} from './src/entities/leadLooks';
    export {drawLeadHair} from './src/entities/leadAppearance';`,
  resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {campaignLeadLooks, leadLooks, drawLeadHair} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'));

test('story leads have distinct silhouettes and dark hair with the requested skin tone ordering', () => {
  const {raul, samantha} = campaignLeadLooks;
  assert.ok(raul.height - samantha.height > .15);
  assert.ok(raul.bodyWidth > samantha.bodyWidth);
  assert.ok(raul.skin < samantha.skin);
  assert.equal(raul.hairStyle, 'short');
  assert.ok(raul.hair >> 16 < 40);
  assert.equal(samantha.hairStyle, 'long');
  assert.ok(samantha.hair >> 16 < 50);
});

function hairParts(look, flow) {
  const parts = [];
  const models = {part: (type, x, y, z, width, height, depth, tint, pitch, yaw, roll) => {
    parts.push({type, x, y, z, width, height, depth, tint, pitch, yaw, roll});
  }};
  drawLeadHair(models, look, 0, 0, 0, 0, 0, flow);
  return parts;
}

test('Samantha’s extended tresses move behind the shoulders within the original actor batch', () => {
  const classic = hairParts(leadLooks.samantha, 0);
  const settled = hairParts(campaignLeadLooks.samantha, 0);
  const leanLeft = hairParts(campaignLeadLooks.samantha, -.3);
  const leanRight = hairParts(campaignLeadLooks.samantha, .3);
  assert.equal(settled.length, classic.length);
  assert.equal(settled.length, 4);
  assert.ok(settled.every(part => part.type === 'round'));
  for (const i of [2, 3]) {
    assert.ok(settled[i].y - settled[i].height < classic[i].y - classic[i].height - .09);
    assert.ok(settled[i].z + settled[i].depth < -.07);
    assert.ok(leanLeft[i].x < settled[i].x && settled[i].x < leanRight[i].x);
    assert.ok(leanRight[i].x - leanLeft[i].x < .04);
  }
});
