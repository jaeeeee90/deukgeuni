import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, fakeClient, loadHook, tick } from './chatHookTestHarness.js'

const row = (id, created_at = '2026-01-01T00:00:00Z') => ({ id, content: id, created_at, sender_user_id: 'friend', room_id: 'room' })

test('manual refresh preserves loaded history, pagination and INSERTs arriving during its query', async () => {
  let response = { data: Array.from({ length: 30 }, (_, i) => row(`id-${String(i).padStart(2, '0')}`)), error: null }
  const queries = []
  const client = fakeClient((query) => { queries.push(query); return response })
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const runner = mount(module.useRoomChat, ['room', 'user'])
  runner.render()
  await tick()
  let chat = runner.render()
  assert.equal(chat.hasMore, true)
  response = { data: [row('older', '2025-01-01T00:00:00Z')], error: null }
  await chat.actions.loadOlder()
  chat = runner.render()
  assert.equal(chat.hasMore, false)
  assert.match(queries[1].cursor, /and\(created_at.eq.*id.lt.id-00\)/)
  const gate = deferred()
  response = gate.promise
  const pending = chat.actions.loadMessages()
  await tick()
  client.channels[0].handlers[0].callback({ new: row('live', '2027-01-01T00:00:00Z') })
  gate.resolve({ data: [row('latest', '2026-02-01T00:00:00Z')], error: null })
  await pending
  chat = runner.render()
  assert.equal(chat.messages.length, 33)
  assert.equal(chat.messages[0].id, 'older')
  assert.equal(chat.messages.at(-1).id, 'live')
  assert.equal(chat.hasMore, false)
  assert.equal(chat.loading, false)
  assert.equal(chat.changeKind, 'latest')
  runner.unmount()
  assert.ok(client.channels.every((channel) => channel.removed))
})

test('scope changes discard old reads/errors/status and prevent queued reconnect queries', async () => {
  const oldRead = deferred()
  let calls = 0
  const client = fakeClient(() => ++calls === 1 ? oldRead.promise : { data: [row('new-room')], error: null })
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const runner = mount(module.useRoomChat, ['room', 'user'])
  runner.render()
  await tick()
  const oldChannel = client.channels[0]
  oldChannel.onStatus('SUBSCRIBED')
  const switched = runner.render(['other-room', 'other-user'])
  assert.deepEqual(switched.messages, [])
  await tick()
  oldChannel.handlers[0].callback({ new: row('stale-insert') })
  oldChannel.onStatus('CHANNEL_ERROR')
  oldRead.resolve({ data: null, error: new Error('old error') })
  await tick()
  const chat = runner.render()
  assert.deepEqual(chat.messages.map((message) => message.id), ['new-room'])
  assert.equal(chat.error, '')
  assert.equal(chat.realtimeError, '')
  assert.equal(calls, 2)
  runner.unmount()
})

test('reconnect waits for older query and coalesces a trailing latest read', async () => {
  const history = deferred()
  let calls = 0
  const client = fakeClient(() => ++calls === 2 ? history.promise : { data: [row(`page-${calls}`)], error: null })
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const runner = mount(module.useRoomChat, ['room', 'user'])
  runner.render()
  await tick()
  const older = runner.render().actions.loadOlder()
  await tick()
  client.channels[0].onStatus('SUBSCRIBED')
  client.channels[0].onStatus('SUBSCRIBED')
  const manual = runner.render().actions.loadMessages()
  assert.equal(calls, 2)
  history.resolve({ data: [row('history', '2025-01-01T00:00:00Z')], error: null })
  await older
  await manual
  assert.equal(calls, 3)
  assert.deepEqual(runner.render().messages.map((message) => message.id), ['history', 'page-1', 'page-3'])
  runner.unmount()
})

test('refresh errors retain messages and permit retry, send completion uses own-send scroll intent', async () => {
  let fail = false
  const client = fakeClient((query) => query.insert ? { data: row('sent'), error: null } : { data: [row('kept')], error: fail ? new Error('offline') : null })
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const runner = mount(module.useRoomChat, ['room', 'user'])
  runner.render()
  await tick()
  let chat = runner.render()
  fail = true
  assert.ok((await chat.actions.loadMessages()).error)
  chat = runner.render()
  assert.equal(chat.messages[0].id, 'kept')
  fail = false
  assert.equal((await chat.actions.loadMessages()).error, null)
  assert.equal((await chat.actions.sendMessage('hello')).error, null)
  chat = runner.render()
  assert.equal(chat.changeKind, 'send')
  assert.equal(chat.error, '')
  assert.equal(chat.sending, false)
  assert.deepEqual(runner.render(['different', 'user']).messages, [])
  await tick()
  runner.unmount()
})
