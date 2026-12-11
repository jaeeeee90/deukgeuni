import assert from 'node:assert/strict'
import test from 'node:test'
import { saveFailedAiEvent, readFailedAiEvent, clearFailedAiEvent } from './aiRetryStore.js'

test('failed source ID survives remount and is isolated by account/room/kind', () => {
  const data = new Map()
  const storage = { setItem: (key, value) => data.set(key, value), getItem: (key) => data.get(key) ?? null, removeItem: (key) => data.delete(key) }
  const first = { userId: 'user-1', roomId: 'room-1', kind: 'chat' }
  saveFailedAiEvent(storage, first, '123e4567-e89b-42d3-a456-426614174003')
  assert.equal(readFailedAiEvent(storage, first), '123e4567-e89b-42d3-a456-426614174003')
  assert.equal(readFailedAiEvent(storage, { ...first, userId: 'user-2' }), null)
  assert.equal(readFailedAiEvent(storage, { ...first, kind: 'set' }), null)
  clearFailedAiEvent(storage, first, 'another-id')
  assert.ok(readFailedAiEvent(storage, first))
  clearFailedAiEvent(storage, first, '123e4567-e89b-42d3-a456-426614174003')
  assert.equal(readFailedAiEvent(storage, first), null)
})

test('storage failure never interrupts an already saved chat or set', () => {
  const storage = { setItem: () => { throw new Error('denied') }, getItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') } }
  const scope = { userId: 'user', roomId: 'room', kind: 'chat' }
  assert.equal(saveFailedAiEvent(storage, scope, 'id'), false)
  assert.equal(readFailedAiEvent(storage, scope), null)
  assert.equal(clearFailedAiEvent(storage, scope, 'id'), false)
})
