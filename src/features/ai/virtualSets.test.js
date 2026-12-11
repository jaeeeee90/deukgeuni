import assert from 'node:assert/strict'
import test from 'node:test'
import { virtualSetsByEntry } from './virtualSets.js'

test('published virtual sets are mapped by source entry and date only', () => {
  const events = [
    { kind: 'set', room_id: 'room', entry_id: 'entry', workout_date: '2026-12-12', source_id: 'source', recording_method: 'reps', virtual_set: { reps: 8 }, claimed_at: '2026-12-12T10:00:00Z' },
    { kind: 'set', room_id: 'room', entry_id: 'other', workout_date: '2026-12-11', source_id: 'old', recording_method: 'reps', virtual_set: { reps: 2 } },
    { kind: 'chat', room_id: 'room', entry_id: 'entry', workout_date: '2026-12-12', source_id: 'chat', virtual_set: null },
  ]
  const result = virtualSetsByEntry(events, 'room', '2026-12-12')
  assert.deepEqual(result.get('entry'), [{ id: 'virtual-source', entryId: 'entry', userId: 'ai-deukgeuni', order: 1, recordingMethod: 'reps', reps: 8 }])
  assert.equal(result.has('other'), false)
})

test('virtual duration and distance use the display model field names', () => {
  const rows = [{ kind: 'set', room_id: 'room', entry_id: 'entry', workout_date: '2026-12-12', source_id: 'source', recording_method: 'duration-distance', virtual_set: { duration_minutes: 25, distance_km: 3.2 } }]
  assert.deepEqual(virtualSetsByEntry(rows, 'room', '2026-12-12').get('entry'), [{
    id: 'virtual-source', entryId: 'entry', userId: 'ai-deukgeuni', order: 1, recordingMethod: 'duration-distance', durationMinutes: 25, distanceKm: 3.2,
  }])
})
