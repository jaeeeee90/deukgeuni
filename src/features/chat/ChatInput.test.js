import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, loadHook } from './chatHookTestHarness.js'

const input = (form) => form.props.children[0].props.children[0]
const event = { preventDefault() {} }

test('draft survives refresh/remount per user+room and clears only after successful send', async () => {
  const values = new Map()
  globalThis.window = { sessionStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } }
  try {
    const { module, mount } = await loadHook(new URL('./ChatInput.jsx', import.meta.url), null)
    const gate = deferred()
    let response = { error: 'offline' }
    const props = { draftKey: 'user:room', disabled: false, onSend: () => response }
    let runner = mount(module.default, [props])
    input(runner.render()).props.onChange({ target: { value: 'unsent draft' } })
    assert.equal(input(runner.render([{ ...props, disabled: true }])).props.value, 'unsent draft')
    runner.unmount()
    runner = mount(module.default, [props])
    let form = runner.render()
    assert.equal(input(form).props.value, 'unsent draft')
    await form.props.onSubmit(event)
    assert.equal(input(runner.render()).props.value, 'unsent draft')
    response = gate.promise
    form = runner.render()
    const pending = form.props.onSubmit(event)
    input(runner.render()).props.onChange({ target: { value: 'newer draft while sending' } })
    gate.resolve({ error: null })
    await pending
    assert.equal(input(runner.render()).props.value, 'newer draft while sending')
    response = { error: null }
    await runner.render().props.onSubmit(event)
    assert.equal(input(runner.render()).props.value, '')
    runner.unmount()
    const other = mount(module.default, [{ ...props, draftKey: 'other-user:room' }])
    assert.equal(input(other.render()).props.value, '')
    other.unmount()
  } finally {
    delete globalThis.window
  }
})
