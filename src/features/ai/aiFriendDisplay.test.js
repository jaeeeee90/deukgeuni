import assert from 'node:assert/strict'
import test from 'node:test'
import * as display from './aiFriendDisplay.js'

test('김제미 기록은 날짜와 종목별로 나뉘며 저장 순서대로 세트 번호가 붙는다', () => {
  assert.equal(typeof display.groupAiSetsByEntry, 'function')
  const date = '2026-12-09'
  const rows = [
    { source_id: 's1', entry_id: 'bench', workout_date: date, recording_method: 'weight-reps', virtual_set: { weight: 0, reps: 8 } },
    { source_id: 's2', entry_id: 'plank', workout_date: date, recording_method: 'duration', virtual_set: { duration_seconds: 45 } },
    { source_id: 's3', entry_id: 'bench', workout_date: date, recording_method: 'weight-reps', virtual_set: { weight: 10, reps: 7 } },
    { source_id: 's4', entry_id: 'bench', workout_date: '2026-12-08', recording_method: 'weight-reps', virtual_set: { weight: 15, reps: 6 } },
    { source_id: 's5', entry_id: 'run', workout_date: date, recording_method: 'duration-distance', virtual_set: { duration_minutes: 8, distance_km: 0.5 } },
    { source_id: 's6', entry_id: 'pushup', workout_date: date, recording_method: 'reps', virtual_set: { reps: 9 } },
    { source_id: 'pending', entry_id: 'bench', workout_date: date, virtual_set: null },
  ]
  const original = structuredClone(rows)
  const groups = display.groupAiSetsByEntry(rows, date)
  assert.deepEqual(groups.get('bench').map(({ id, order, weight, reps }) => [id, order, weight, reps]), [['s1', 1, 0, 8], ['s3', 2, 10, 7]])
  assert.equal(groups.get('plank')[0].durationSeconds, 45)
  assert.equal(groups.get('run')[0].durationMinutes, 8)
  assert.equal(groups.get('run')[0].distanceKm, 0.5)
  assert.equal(groups.get('pushup')[0].reps, 9)
  assert.deepEqual(rows, original)
})

test('표시 이름과 읽기 전용 속성만 추가하고 AI 식별자는 유지한다', () => {
  assert.deepEqual(display.AI_FRIEND_MEMBER, { id: 'ai-deukgeuni', name: '김제미', readOnly: true })
})

test('김제미가 참여하면 기존 회원 목록 순서와 스타일을 공유하도록 정렬한다', () => {
  const humans = [{ id: 'a', name: '한민수' }, { id: 'b', name: '강민수' }]
  assert.deepEqual(display.getWorkoutDisplayMembers(humans, true).map(({ name }) => name), ['강민수', '김제미', '한민수'])
  assert.deepEqual(display.getWorkoutDisplayMembers(humans, false).map(({ name }) => name), ['강민수', '한민수'])
  assert.equal(humans.length, 2)
})

test('방장 여부나 로컬 AI 참여 상태와 무관하게 성공한 본인 세트만 이벤트로 넘긴다', () => {
  const room = { source: 'remote', creatorId: 'owner', members: [{ id: 'owner', status: 'active' }, { id: 'member', status: 'active' }] }
  for (const id of ['owner', 'member']) {
    assert.equal(display.getSavedSetEventId(room, id, { enabled: true, joined: false }, { data: [{ id: 'set' }] }), 'set')
  }
  assert.equal(display.getSavedSetEventId(room, 'outsider', { enabled: true }, { data: { id: 'set' } }), null)
  assert.equal(display.getSavedSetEventId(room, 'member', { enabled: true }, { error: 'failed', data: { id: 'set' } }), null)
  assert.equal(display.getSavedSetEventId(room, 'member', { enabled: false }, { data: { id: 'set' } }), null)
})
