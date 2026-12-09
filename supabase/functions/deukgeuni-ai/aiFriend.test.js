import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAiFriendReply } from './aiFriend.js'

for (const [method, set] of Object.entries({ 'weight-reps': { weight: 30, reps: 8 }, reps: { reps: 7 }, duration: { duration_seconds: 20 }, 'duration-distance': { duration_minutes: 3, distance_km: 0.4 } })) {
  test(`validates ${method} without transferring exercise identity from the model`, () => {
    assert.deepEqual(parseAiFriendReply(JSON.stringify({ message: '좋아!', set }), method), { message: '좋아!', set })
    assert.equal(parseAiFriendReply(JSON.stringify({ message: '좋아!', set: { ...set, entry_id: 'foreign' } }), method), null)
  })
}

test('rejects malformed, invalid, long or unrelated output', () => {
  assert.equal(parseAiFriendReply('```json{} ```', null), null)
  assert.equal(parseAiFriendReply('{"message":"좋아!","set":{"reps":1.5}}', 'reps'), null)
  assert.equal(parseAiFriendReply('{"message":"좋아!","set":{"reps":-1}}', 'reps'), null)
  assert.equal(parseAiFriendReply('{"message":"좋아!","set":{"weight":0,"reps":2}}', null), null)
  assert.equal(parseAiFriendReply(JSON.stringify({ message: '가'.repeat(241) }), null), null)
  assert.deepEqual(parseAiFriendReply('{"message":"같이 해 보자!"}', null), { message: '같이 해 보자!', set: null })
})
