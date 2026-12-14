import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const game=readFileSync(new URL('../src/game.ts',import.meta.url),'utf8');

test('regional crowds are wired into the batched actor pass',()=>{
  assert.match(game,/import \{RegionalCrowds\} from '\.\/world\/regionalCrowds'/);
  assert.match(game,/new RegionalCrowds\(\(x,z\)=>city\.walkableHeight\(x,z\),!!replica\)/);
  const begin=game.indexOf('models.begin(');
  const call=game.indexOf('crowds.draw(models,camera,renderTime,weather.hour,weather.wet,outdoor)');
  assert.ok(begin>0&&call>begin,'crowds submit through shared Models batches after begin');
});

test('scuba descends with C/Ctrl, ascends with Space, and HUD shows it',()=>{
  assert.match(game,/input\.down\('ControlLeft'\)\|\|input\.down\('ControlRight'\)\|\|input\.down\('KeyC'\)/);
  assert.match(game,/vertical:\+handbrake-\+dive/);
  assert.match(game,/water\.mode==='scuba'\?'C\/Ctrl · Descend {3}Space · Ascend/);
});
