import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/gamepad.ts', import.meta.url))],
  platform: 'node', format: 'esm', write: false,
});
const { OzarkPad } = await import(`data:text/javascript;base64,${Buffer.from(module.contents).toString('base64')}`);

function controller(t, playing) {
  const actions = [];
  const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
  const pad = {
    id: 'Xbox Wireless Controller', mapping: 'standard', connected: true, index: 0,
    axes: [0, 0, 0, 0], buttons,
  };
  const input = new OzarkPad(code => actions.push(code), () => playing);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
  const press = (index, value = 1) => {
    buttons[index].value = value;
    input.update();
  };
  return { actions, press };
}

test('D-pad Down tunes back once per press while X keeps its radio binding and Up opens the phone', t => {
  const { actions, press } = controller(t, true);
  press(13);
  press(13);
  press(13, 0);
  press(13);
  press(13, 0);
  press(2);
  press(2, 0);
  press(12);
  assert.deepEqual(actions, ['ArrowDown', 'ArrowDown', 'KeyR', 'KeyU']);
});

test('D-pad Down and Up navigate the paused menu without dispatching radio or phone actions', t => {
  const { actions, press } = controller(t, false);
  const elements = [button(), button()];
  const menu = { activeElement: null, querySelector: () => ({ querySelectorAll: () => elements }) };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: menu });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else delete globalThis.document;
  });

  function button() {
    return { getClientRects: () => [1], focus() { menu.activeElement = this; } };
  }

  press(13);
  assert.equal(menu.activeElement, elements[0]);
  press(13, 0);
  press(13);
  assert.equal(menu.activeElement, elements[1]);
  press(13, 0);
  press(12);
  assert.equal(menu.activeElement, elements[0]);
  assert.deepEqual(actions, []);
});

test('D-pad Left and Right adjust the focused graphics select without firing driving actions', t => {
  const { actions, press } = controller(t, false);
  const changes = [];
  class Select {
    options = [{disabled: false}, {disabled: false}, {disabled: true}, {disabled: false}];
    selectedIndex = 0;
    getClientRects() { return [1]; }
    dispatchEvent(event) { changes.push([event.type, event.bubbles, this.selectedIndex]); }
  }
  const graphics = new Select();
  const back = {getClientRects: () => [1]};
  const menu = {activeElement: graphics, querySelector: () => ({querySelectorAll: () => [graphics, back]})};
  for (const [key, value] of [['document', menu], ['HTMLSelectElement', Select]]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : Reflect.deleteProperty(globalThis, key));
  }

  press(14);
  press(14, 0);
  press(15);
  press(15);
  press(15, 0);
  press(15);
  press(15, 0);
  press(15);
  press(15, 0);
  press(14);
  press(14, 0);
  menu.activeElement = back;
  press(14);
  assert.equal(graphics.selectedIndex, 1);
  assert.deepEqual(changes, [['change', true, 1], ['change', true, 3], ['change', true, 1]]);
  assert.deepEqual(actions, []);
});

test('D-pad Left still sounds the horn during play', t => {
  const { actions, press } = controller(t, true);
  press(14);
  press(14);
  press(14, 0);
  press(14);
  assert.deepEqual(actions, ['KeyV', 'KeyV']);
});

test('B steps back from a menu sub-page like Esc, and still pauses or resumes from the top page', t => {
  const { actions, press } = controller(t, false);
  const sent = [];
  const back = { getClientRects: () => [1], focus() {}, dispatchEvent(e) { sent.push(e.key); return false; } };
  const menu = {
    dataset: { page: 'settings' }, matches: s => s === '.oz-menu', contains: el => el === back,
    querySelectorAll: () => [back], dispatchEvent(e) { sent.push('root:' + e.key); return false; },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalEvent = globalThis.KeyboardEvent;
  globalThis.KeyboardEvent = class { constructor(type, init) { Object.assign(this, { type }, init); } };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { activeElement: back, querySelector: s => (s.includes('oz-phone') ? null : menu) } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original); else delete globalThis.document;
    globalThis.KeyboardEvent = originalEvent;
  });
  press(1); press(1, 0);
  assert.deepEqual(sent, ['Escape']);
  assert.deepEqual(actions, []);
  menu.dataset.page = 'home';
  press(1); press(1, 0);
  assert.deepEqual(actions, ['KeyP']);
  assert.deepEqual(sent, ['Escape']);
});
