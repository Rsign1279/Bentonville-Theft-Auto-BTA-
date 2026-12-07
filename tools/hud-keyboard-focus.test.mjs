import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles: [module] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/input.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { Input } = await import(`data:text/javascript;base64,${Buffer.from(module.contents).toString('base64')}`);

function playingInput(t) {
  const window = new EventTarget();
  const canvas = new EventTarget();
  const document = { pointerLockElement: null };
  for (const [name, value] of Object.entries({ window, document })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
  }
  const received = [];
  const input = new Input(canvas, code => received.push(code), () => true);
  function key(code, target = canvas, type = 'keydown') {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false });
    Object.defineProperty(event, 'target', { value: target });
    window.dispatchEvent(event);
    return event;
  }
  return { document, canvas, input, received, key };
}

test('Tab can move focus to the HUD while pointer lock is disengaged', t => {
  const { document, canvas, input, received, key } = playingInput(t);
  assert.equal(key('Tab').defaultPrevented, false);
  document.pointerLockElement = canvas;
  assert.equal(key('Tab').defaultPrevented, true);
  assert.equal(input.down('Tab'), false);
  assert.deepEqual(received, []);
});

test('a focused HUD button keeps native keyboard activation and never applies the handbrake', t => {
  const { input, received, key } = playingInput(t);
  const button = { matches: selector => selector === '.oz-hud button[data-action]' };
  for (const code of ['Space', 'Enter', 'NumpadEnter']) {
    assert.equal(key(code, button).defaultPrevented, false);
    assert.equal(input.down(code), false);
  }
  assert.equal(input.driving.handbrake, false);
  assert.deepEqual(received, []);
  assert.equal(key('ArrowDown', button).defaultPrevented, true);
  key('KeyR', button);
  assert.deepEqual(received, ['ArrowDown', 'KeyR']);
});

test('Space outside HUD controls still dispatches normal gameplay and clears on keyup', t => {
  const { canvas, input, received, key } = playingInput(t);
  assert.equal(key('Space').defaultPrevented, true);
  assert.equal(input.driving.handbrake, true);
  key('Space', canvas, 'keyup');
  assert.equal(input.driving.handbrake, false);
  assert.deepEqual(received, ['Space']);
});

test('focused game forms keep their keys even while the world is playing', t => {
  const { input, received, key } = playingInput(t);
  const control = { matches: selector => selector === 'input,select,textarea' };
  const editor = { isContentEditable: true };
  for (const target of [control, editor]) for (const code of ['ArrowUp', 'ArrowDown', 'KeyR', 'Space']) {
    assert.equal(key(code, target).defaultPrevented, false);
    assert.equal(input.down(code), false);
  }
  assert.deepEqual(received, []);
});
