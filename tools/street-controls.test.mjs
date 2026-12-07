import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [module] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/gamepad.ts', import.meta.url))],
  platform: 'node',
  format: 'esm',
  write: false,
})
const { OzarkPad } = await import(`data:text/javascript;base64,${Buffer.from(module.contents).toString('base64')}`)

function controls(t) {
  const actions = []
  const buttons = Array.from({ length: 17 }, () => ({ value: 0 }))
  const pad = {
    id: 'Xbox Wireless Controller',
    mapping: 'standard',
    connected: true,
    index: 0,
    axes: [0, 0, 0, 0],
    buttons,
  }
  let playing = true
  const input = new OzarkPad(code => actions.push(code), () => playing)
  const originals = ['navigator', 'document'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector: () => null } })
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  return {
    actions,
    set(button, down) { buttons[button].value = Number(down); input.update() },
    menu() { playing = false },
  }
}

test('regular face buttons preserve jump, interact, radio and camera', t => {
  const { actions, set } = controls(t)
  for (const button of [0, 1, 2, 3]) {
    set(button, true)
    set(button, false)
  }
  assert.deepEqual(actions, ['Space', 'KeyF', 'KeyR', 'KeyC'])
})

test('a deliberate RB chord triggers only its chosen street action and never repeats while held', t => {
  const { actions, set } = controls(t)
  set(5, true)
  for (const button of [0, 1, 2, 3]) {
    set(button, true)
    set(button, true)
    set(button, false)
  }
  set(5, false)
  assert.deepEqual(actions, ['StreetPunch', 'StreetWallet', 'StreetShove', 'StreetPulse'])
})

test('pressing RB after a regular action begins does not retrigger it as a street chord', t => {
  const { actions, set } = controls(t)
  set(1, true)
  set(5, true)
  set(5, false)
  set(1, false)
  assert.deepEqual(actions, ['KeyF'])
})

test('street chords do not dispatch gameplay actions from menus', t => {
  const { actions, set, menu } = controls(t)
  menu()
  set(5, true)
  set(0, true)
  set(0, false)
  set(2, true)
  assert.deepEqual(actions, [])
})
