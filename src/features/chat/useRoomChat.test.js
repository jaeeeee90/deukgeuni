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

test('saved chat remains visible when AI fails, and retries only its saved event', async () => {
  const roomId = '00000000-0000-0000-0000-000000000002'
  const messageId = '00000000-0000-0000-0000-000000000003'
  const requests = []
  const client = fakeClient((query) => query.insert
    ? { data: { ...row(messageId), room_id: roomId }, error: null }
    : { data: [], error: null })
  client.auth = { getSession: async () => ({ data: { session: { expires_at: Date.now() / 1000 + 3600 } } }) }
  client.functions = { invoke: async (_name, options) => { requests.push(options.body); return requests.length === 1
    ? { data: { success: false, code: 'timeout' }, error: null }
    : { data: { success: true, status: 'published' }, error: null } } }
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const runner = mount(module.useRoomChat, [roomId, 'user', true])
  runner.render()
  await tick()
  assert.equal((await runner.render().actions.sendMessage('안녕')).error, null)
  await tick()
  assert.equal(runner.render().messages.at(-1).id, messageId)
  assert.equal(runner.render().aiFailedEvent.eventId, messageId)
  await runner.render().actions.retryAi()
  assert.equal(runner.render().aiFailedEvent, null)
  assert.deepEqual(requests, Array(2).fill({ action: 'chat', roomId, eventId: messageId }))
  runner.unmount()
})

test('a failed AI reply can be retried after leaving and reopening the chat', async (t) => {
  const data = new Map()
  const previousWindow = globalThis.window
  globalThis.window = { localStorage: { setItem: (key, value) => data.set(key, value), getItem: (key) => data.get(key) ?? null, removeItem: (key) => data.delete(key) } }
  t.after(() => { globalThis.window = previousWindow })
  const roomId = '123e4567-e89b-42d3-a456-426614174002'
  const messageId = '123e4567-e89b-42d3-a456-426614174003'
  const client = fakeClient(query => query.insert ? { data: { ...row(messageId), room_id: roomId }, error: null } : { data: [], error: null })
  client.auth = { getSession: async () => ({ data: { session: { expires_at: Date.now() / 1000 + 3600 } } }) }
  let calls = 0
  client.functions = { invoke: async () => ({ data: ++calls === 1 ? { success: false, code: 'timeout' } : { success: true, status: 'published' }, error: null }) }
  const { module, mount } = await loadHook(new URL('./useRoomChat.js', import.meta.url), client)
  const first = mount(module.useRoomChat, [roomId, 'user', true])
  first.render()
  await tick()
  await first.render().actions.sendMessage('운동하자')
  first.unmount()
  await tick()
  const reopened = mount(module.useRoomChat, [roomId, 'user', true])
  reopened.render()
  await tick()
  assert.equal(reopened.render().aiFailedEvent.eventId, messageId)
  await reopened.render().actions.retryAi()
  assert.equal(reopened.render().aiFailedEvent, null)
  assert.equal(calls, 2)
  reopened.unmount()
})
