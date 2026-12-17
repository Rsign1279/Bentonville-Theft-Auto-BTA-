import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { architectureKits, fittedArchitectureKit } from './replica-architectural-kits.mjs';
import { commercialWindow, emitCommercialRoof } from './replica-commercial-blocks.mjs';

test('commercial blocks carry distinct profiles and preserve keyed landmark exclusions', () => {
  const kits = [2891, 2966, 368, 369, 371, 1158, 1161, 1601, 1602].map(id => architectureKits.get(id));
  assert.ok(kits.every(kit => kit.roofFields.length === 3 && kit.commercialBays));
  assert.ok(new Set(kits.map(kit => kit.roofFields)).size >= 5);
  const {id, key} = kits[3];
  assert.equal(fittedArchitectureKit({id, key, layer:'buildings'}), kits[3]);
  assert.equal(fittedArchitectureKit({id, key:'different', layer:'buildings'}), undefined);
  assert.equal(fittedArchitectureKit({id, key, layer:'buildings', protected:true}), undefined);
  assert.deepEqual(commercialWindow('office', -1, 1), commercialWindow('office', 6, 1));
  assert.notDeepEqual(commercialWindow('office', 1, 1), commercialWindow('stalls', 1, 1));
});

test('roof finish cuts keep the surveyed plane and cover its entire triangle once', () => {
  const points = [new Vector3(-24,5,-16), new Vector3(-24,7,-3), new Vector3(-14,7,-3)];
  const site = {rings:[[[-24,-16],[-24,-3],[-14,-3],[-24,-16]]]};
  const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
  const area = vertices => vertices.slice(1,-1).reduce((sum,a,i) =>
    sum + a.clone().sub(vertices[0]).cross(vertices[i+2].clone().sub(vertices[0])).length()*.5, 0);
  const patches = [];
  const batch = {emit:(vertices, style, color, shade, uv) => patches.push({vertices, style, color, shade, uv})};
  const roof = {style:'far-roof', tint:.97, project:({x,z})=>[x*.2,z*.2]};
  assert.ok(emitCommercialRoof(batch,points,normal,site,[[.31,0x535453],[.72,0x5c6261],[1,0x676456]],roof,1,0));
  assert.equal(patches.length, 3);
  assert.ok(Math.abs(area(points)-patches.reduce((sum,{vertices})=>sum+area(vertices),0))<1e-9);
  assert.ok(patches.every(({vertices, style, shade, uv})=>style==='far-roof'&&shade===.97&&uv.length===vertices.length&&
    vertices.every(point=>Math.abs(point.clone().sub(points[0]).dot(normal))<1e-9)));
});

test('the six West Main volumes differ in storefront rhythm, eave and roof finish', async () => {
  const {westMainKits} = await import('./replica-west-main-block.mjs');
  assert.equal(westMainKits.length, 6);
  const keys = key => new Set(westMainKits.map(kit => kit[key]));
  assert.ok(keys('bay').size >= 6 && keys('coping').size >= 5 && keys('groundHeight').size >= 5);
  assert.ok(keys('finish').size >= 5 && keys('bodyColor').size === 6);
  for (const kit of westMainKits) assert.equal(architectureKits.get(kit.id).key, kit.key);
});

test('the fourteen northwest houses each carry their own body, trim and roof colour', async () => {
  const {neighborhoodKits}=await import('./replica-neighborhood-kits.mjs');
  assert.equal(neighborhoodKits.length,14);
  assert.equal(new Set(neighborhoodKits.map(kit=>kit.id)).size,14);
  assert.ok(new Set(neighborhoodKits.map(kit=>kit.bodyColor)).size>=12);
  assert.ok(new Set(neighborhoodKits.map(kit=>kit.roofColor)).size>=11);
  assert.ok(new Set(neighborhoodKits.map(kit=>kit.body)).size>=3);
});
