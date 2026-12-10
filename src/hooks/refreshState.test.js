import test from 'node:test'
import assert from 'node:assert/strict'
import { readStoredState, writeStoredState, normalizeNavigation, shouldTriggerPull, createRefreshTask } from './refreshState.js'

test('navigation restoration only accepts known screens and a room-scoped chat', () => {
  assert.deepEqual(normalizeNavigation({ screen: 'stats', roomId: null, chat: true }), { screen: 'stats', roomId: null, chat: false })
  assert.deepEqual(normalizeNavigation({ screen: 'invalid', roomId: 42 }), { screen: 'home', roomId: null, chat: false })
  assert.deepEqual(normalizeNavigation({ screen: 'home', roomId: 'room-a', chat: true }), { screen: 'home', roomId: 'room-a', chat: true })
})

test('session storage keeps per-user state and tolerates unavailable or corrupted storage', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) }
  writeStoredState(storage, 'user-a:date', '2026-12-10')
  assert.equal(readStoredState(storage, 'user-a:date', ''), '2026-12-10')
  assert.equal(readStoredState(storage, 'user-b:date', 'today'), 'today')
  values.set('broken', '{')
  assert.equal(readStoredState(storage, 'broken', 'safe'), 'safe')
  assert.equal(writeStoredState({ setItem() { throw Error('denied') } }, 'x', 'y'), false)
})

test('pull refresh only accepts deliberate downward gestures from the top', () => {
  assert.equal(shouldTriggerPull({ dx: 10, dy: 90, atTop: true }), true)
  assert.equal(shouldTriggerPull({ dx: 100, dy: 90, atTop: true }), false)
  assert.equal(shouldTriggerPull({ dx: 0, dy: 90, atTop: false }), false)
  assert.equal(shouldTriggerPull({ dx: 0, dy: 40, atTop: true }), false)
})

test('screen refresh joins concurrent calls and preserves retry after rejection', async () => {
  let calls = 0
  let finish
  const task = createRefreshTask(() => { calls++; return new Promise((resolve) => { finish = resolve }) })
  const a = task.run()
  const b = task.run()
  await Promise.resolve()
  assert.equal(calls, 1)
  finish({ error: null })
  assert.deepEqual(await a, await b)
  const failing = createRefreshTask(async () => { throw Error('offline') })
  assert.equal((await failing.run()).error, 'offline')
  assert.equal((await failing.run()).error, 'offline')
})
