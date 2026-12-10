import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, fakeClient, loadHook, tick } from '../rooms/hookTestHarness.js'

test('ai refresh preserves joined state on failure and ignores unmounted reads', async () => {
  let fail = false
  let delayed = false
  const gate = deferred()
  const client = fakeClient(() => delayed ? gate.promise : { data: { enabled_since: 'date' }, error: fail ? new Error('offline') : null })
  const { module, mount } = await loadHook(new URL('./useRoomAiFriend.js', import.meta.url), client)
  const runner = mount(module.useRoomAiFriend, ['room', 'user'])
  runner.render()
  await tick()
  let result = runner.render()
  assert.equal(result.joined, true)
  fail = true
  assert.ok((await result.refresh()).error)
  result = runner.render()
  assert.equal(result.joined, true)
  delayed = true
  const pending = result.refresh()
  runner.unmount()
  gate.resolve({ data: null, error: null })
  assert.equal((await pending).stale, true)
  assert.ok(client.channels.every((channel) => channel.removed))
})
