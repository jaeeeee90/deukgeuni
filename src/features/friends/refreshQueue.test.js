import test from 'node:test'
import { setImmediate } from 'node:timers'
import assert from 'node:assert/strict'
import { createRefreshQueue } from './refreshQueue.js'

const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('coalesces overlapping reads and queues one invalidation after the active read', async () => {
  const first = deferred()
  const second = deferred()
  let calls = 0
  const queue = createRefreshQueue(async () => (++calls === 1 ? first.promise : second.promise))
  const initial = queue.run()
  const duplicate = queue.run()
  const invalidated = queue.run({ invalidate: true })
  queue.run({ invalidate: true })
  assert.equal(calls, 1)
  first.resolve({ value: 'old' })
  await new Promise((done) => setImmediate(done))
  assert.equal(calls, 2)
  second.resolve({ value: 'new' })
  assert.deepEqual(await initial, { value: 'new' })
  assert.deepEqual(await duplicate, { value: 'new' })
  assert.deepEqual(await invalidated, { value: 'new' })
})

test('disposed scopes cannot publish pending results or launch queued reads', async () => {
  const pending = deferred()
  let calls = 0
  const published = []
  const queue = createRefreshQueue(async (isCurrent) => {
    calls += 1
    await pending.promise
    if (isCurrent()) published.push('result')
    return { error: null }
  })
  const result = queue.run()
  queue.run({ invalidate: true })
  queue.dispose()
  pending.resolve()
  assert.deepEqual(await result, { stale: true, error: null })
  assert.deepEqual(published, [])
  assert.equal(calls, 1)
})

test('a restarted effect scope rejects results from its previous lifetime', async () => {
  const pending = deferred()
  const published = []
  let calls = 0
  const queue = createRefreshQueue(async (isCurrent) => {
    const call = ++calls
    if (call === 1) await pending.promise
    if (isCurrent()) published.push(call)
    return { error: null }
  })
  const old = queue.run()
  queue.dispose()
  queue.activate()
  await queue.run()
  pending.resolve()
  assert.deepEqual(await old, { stale: true, error: null })
  assert.deepEqual(published, [2])
})

test('failed refresh can be retried without leaving a stuck active request', async () => {
  let attempts = 0
  const queue = createRefreshQueue(async () => {
    if (++attempts === 1) throw new Error('offline')
    return { error: null }
  })
  await assert.rejects(queue.run(), /offline/)
  assert.deepEqual(await queue.run(), { error: null })
})
