import test from 'node:test'
import assert from 'node:assert/strict'
import { createReadSync, subscribeScopedChanges } from './readSync.js'

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('read sync serializes forced invalidations into one post-commit trailing read', async () => {
  const sync = createReadSync()
  sync.activate()
  const gate = deferred()
  let calls = 0
  const read = async () => { calls += 1; if (calls === 1) await gate.promise; return { value: calls, error: null } }
  const first = sync.load(read)
  const second = sync.load(read, true)
  const third = sync.load(read, true)
  assert.equal(calls, 1)
  gate.resolve()
  assert.equal((await second).value, 2)
  assert.equal((await third).value, 2)
  await first
  assert.equal(calls, 2)
})

test('duplicate non-invalidating reads share work', async () => {
  const sync = createReadSync()
  sync.activate()
  const gate = deferred()
  let calls = 0
  const read = async () => { calls += 1; await gate.promise; return { error: null } }
  const first = sync.load(read)
  const second = sync.load(read)
  gate.resolve()
  await Promise.all([first, second])
  assert.equal(calls, 1)
})

test('disposed reads cannot commit, including after strict-mode reactivation', async () => {
  const sync = createReadSync()
  sync.activate()
  const gate = deferred()
  let committed = false
  const pending = sync.load(async (isCurrent) => {
    await gate.promise
    if (isCurrent()) committed = true
    return { error: null }
  })
  sync.dispose()
  sync.activate()
  gate.resolve()
  assert.equal((await pending).stale, true)
  assert.equal(committed, false)
})

test('scoped subscriptions ignore unrelated deletes and debounce relevant events', async () => {
  const handlers = []
  let removed = false
  const channel = { on(_type, config, callback) { handlers.push({ config, callback }); return this }, subscribe() { return this } }
  const client = { channel: () => channel, removeChannel: () => { removed = true } }
  let calls = 0
  const cleanup = subscribeScopedChanges(client, 'test', [{ table: 'workout_sets', column: 'entry_id', ids: ['entry'], knownIds: ['set'] }], () => { calls += 1 }, 0)
  assert.equal(handlers[0].config.filter, 'entry_id=in.(entry)')
  const deletion = handlers.find(({ config }) => config.event === 'DELETE')
  assert.ok(deletion, 'DELETE needs its own unfiltered listener: server DELETE filters are unsupported')
  assert.equal(deletion.config.filter, undefined)
  deletion.callback({ eventType: 'DELETE', old: { id: 'other' } })
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(calls, 0)
  deletion.callback({ eventType: 'DELETE', old: { id: 'set' } })
  handlers[0].callback({ new: { entry_id: 'entry' } })
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(calls, 1)
  cleanup()
  assert.equal(removed, true)
  handlers[0].callback({ new: { entry_id: 'entry' } })
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(calls, 1)
})

test('large scopes split IN filters and reconnect invalidation is cancelled on cleanup', async () => {
  const handlers = []
  let status
  const channel = { on(_type, config, callback) { handlers.push({ config, callback }); return this }, subscribe(callback) { status = callback; return this } }
  const client = { channel: () => channel, removeChannel() {} }
  const ids = Array.from({ length: 201 }, (_, index) => `entry-${index}`)
  let calls = 0
  const cleanup = subscribeScopedChanges(client, 'large', [{ table: 'workout_sets', column: 'entry_id', ids }], () => { calls += 1 }, 0)
  assert.equal(handlers.filter(({ config }) => config.event === 'INSERT').length, 3)
  assert.equal(handlers.filter(({ config }) => config.event === 'DELETE').length, 1)
  status('SUBSCRIBED')
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(calls, 1)
  status('SUBSCRIBED')
  cleanup()
  await new Promise((done) => setTimeout(done, 5))
  assert.equal(calls, 1)
})
