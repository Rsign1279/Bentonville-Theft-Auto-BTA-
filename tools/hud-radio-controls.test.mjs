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
